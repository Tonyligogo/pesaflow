import type {
    Account,
    CreditFacilityObservation,
    Transaction,
} from "../../db/schema";

import type {
    AccountBalance,
    BalanceIssue,
    BalanceSummary,
} from "../../types/analytics";
import { summarizeLiability } from "./liability-summary";

export type BalanceTransaction = Pick<
  Transaction,
  | "direction"
  | "amount"
  | "fee"
  | "isFeeKnown"
  | "balanceAfter"
  | "transactedAt"
  | "isTimestampEstimated"
>;

export type BalanceObservation = Pick<
  CreditFacilityObservation,
  | "accountId"
  | "walletAccountId"
  | "outstandingAmount"
  | "availableLimit"
  | "walletBalanceAfter"
  | "dueDate"
  | "observedAt"
  | "createdAt"
  | "isTimestampEstimated"
>;

interface ProjectBalanceInput {
  account: Account;
  transactions: readonly BalanceTransaction[];
  observations?: readonly BalanceObservation[];
  asOf?: Date;
}

interface ReportedSnapshot {
  amount: number;
  at: Date;
  source: "TRANSACTION" | "CREDIT_FACILITY";
}

/**
 * Opening fields for automatically discovered accounts.
 *
 * Zero is only a database storage placeholder.
 */
export function getDiscoveredAccountOpeningFields() {
  return {
    openingBalance: 0,
    openingBalanceIsKnown: false,
    openingBalanceAt: null,
    reportedBalance: null,
    reportedBalanceAt: null,
  };
}

/**
 * Return the signed financial movement.
 *
 * An unknown fee means the exact movement
 * cannot be calculated.
 */
export function getTransactionMovement(
  transaction: BalanceTransaction,
): number | null {
  if (
    !Number.isSafeInteger(transaction.amount) ||
    transaction.amount <= 0 ||
    !Number.isSafeInteger(transaction.fee) ||
    transaction.fee < 0 ||
    !transaction.isFeeKnown
  ) {
    return null;
  }

  if (transaction.direction !== "CREDIT" && transaction.direction !== "DEBIT") {
    return null;
  }

  const movement =
    transaction.direction === "CREDIT"
      ? transaction.amount - transaction.fee
      : -transaction.amount - transaction.fee;

  return Number.isSafeInteger(movement) ? movement : null;
}

function validDate(date: Date): boolean {
  return Number.isFinite(date.getTime());
}

function safeAdd(a: number, b: number): number | null {
  const result = a + b;

  return Number.isSafeInteger(result) ? result : null;
}

function isLiabilityAccount(account: Account): boolean {
  return (
    account.type === "OVERDRAFT" ||
    account.type === "LOAN" ||
    account.type === "CREDIT_CARD"
  );
}

function createEmptyBalance(account: Account): AccountBalance {
  return {
    account,

    calculatedBalance: null,
    reportedBalance: null,
    reportedBalanceAt: null,
    reconciledBalance: null,
    balanceDifference: null,
    effectiveBalance: null,

    balanceSource: "UNKNOWN",

    inferredOpeningBalance: null,
    inferredOpeningBalanceAt: null,

    isLiability: isLiabilityAccount(account),
    isProvisional: true,

    liability: null,
    issues: [],
  };
}

/**
 * Apply a collection of known financial movements
 * to a starting balance.
 */
function applyMovements(
  startingBalance: number,
  transactions: readonly BalanceTransaction[],
  issues: Set<BalanceIssue>,
): number | null {
  if (!Number.isSafeInteger(startingBalance)) {
    issues.add("INVALID_FINANCIAL_DATA");
    return null;
  }

  let balance = startingBalance;

  for (const transaction of transactions) {
    const movement = getTransactionMovement(transaction);

    if (movement === null) {
      issues.add(
        transaction.isFeeKnown
          ? "INVALID_FINANCIAL_DATA"
          : "UNKNOWN_TRANSACTION_FEE",
      );

      return null;
    }

    const next = safeAdd(balance, movement);

    if (next === null) {
      issues.add("INVALID_FINANCIAL_DATA");
      return null;
    }

    balance = next;
  }

  return balance;
}

/**
 * Infer the balance immediately before a reliably
 * dated transaction with a known financial movement.
 */
function inferOpeningBalance(
  transactions: readonly BalanceTransaction[],
  observations: readonly BalanceObservation[],
): {
  amount: number;
  at: Date;
} | null {
  const sorted = [...transactions].sort(
    (a, b) => a.transactedAt.getTime() - b.transactedAt.getTime(),
  );

  for (const transaction of sorted) {
    if (
      transaction.isTimestampEstimated ||
      transaction.balanceAfter === null ||
      !Number.isSafeInteger(transaction.balanceAfter)
    ) {
      continue;
    }

    const movement = getTransactionMovement(transaction);

    if (movement === null) {
      continue;
    }

    const timestamp = transaction.transactedAt.getTime();

    // Multiple events at the same time make
    // the opening position ambiguous.
    const transactionsAtTimestamp = sorted.filter(
      (item) => item.transactedAt.getTime() === timestamp,
    );

    if (
      transactionsAtTimestamp.length !== 1 ||
      observations.some((item) => item.observedAt.getTime() === timestamp)
    ) {
      continue;
    }

    const openingBalance = safeAdd(transaction.balanceAfter, -movement);

    if (openingBalance !== null) {
      return {
        amount: openingBalance,
        at: transaction.transactedAt,
      };
    }
  }

  return null;
}

/**
 * Find the most recent reliable balance snapshot.
 *
 * Import timestamps are not used to determine
 * financial chronology.
 */
function getLatestReportedSnapshot(
  transactions: readonly BalanceTransaction[],
  observations: readonly BalanceObservation[],
  issues: Set<BalanceIssue>,
): {
  snapshot: ReportedSnapshot | null;
  at: Date | null;
  hasConflict: boolean;
} {
  const snapshots: ReportedSnapshot[] = [];

  for (const transaction of transactions) {
    if (transaction.isTimestampEstimated || transaction.balanceAfter === null) {
      continue;
    }

    if (!Number.isSafeInteger(transaction.balanceAfter)) {
      issues.add("INVALID_FINANCIAL_DATA");
      continue;
    }

    snapshots.push({
      amount: transaction.balanceAfter,
      at: transaction.transactedAt,
      source: "TRANSACTION",
    });
  }

  for (const observation of observations) {
    if (
      observation.isTimestampEstimated ||
      observation.walletBalanceAfter === null
    ) {
      continue;
    }

    if (!Number.isSafeInteger(observation.walletBalanceAfter)) {
      issues.add("INVALID_FINANCIAL_DATA");
      continue;
    }

    snapshots.push({
      amount: observation.walletBalanceAfter,
      at: observation.observedAt,
      source: "CREDIT_FACILITY",
    });
  }

  snapshots.sort((a, b) => b.at.getTime() - a.at.getTime());

  const latest = snapshots[0];

  if (!latest) {
    return {
      snapshot: null,
      at: null,
      hasConflict: false,
    };
  }

  const simultaneous = snapshots.filter(
    (item) => item.at.getTime() === latest.at.getTime(),
  );

  const hasConflict = simultaneous.some(
    (item) => item.amount !== latest.amount,
  );

  if (hasConflict) {
    issues.add("CONFLICTING_REPORTED_BALANCES");

    return {
      snapshot: null,
      at: latest.at,
      hasConflict: true,
    };
  }

  return {
    snapshot: latest,
    at: latest.at,
    hasConflict: false,
  };
}

function projectLiabilityBalance(
  account: Account,
  observations: readonly BalanceObservation[],
  asOf: Date,
): AccountBalance {
  const result = createEmptyBalance(account);

  // Fuliza is the only liability account
  // currently supported by our ingestion engine.
  if (account.provider !== "FULIZA" || account.type !== "OVERDRAFT") {
    return {
      ...result,
      issues: ["UNSUPPORTED_LIABILITY"],
    };
  }

  const relevantObservations = observations.filter(
    (observation) =>
      observation.accountId === account.id &&
      (!validDate(observation.observedAt) ||
        observation.observedAt.getTime() <= asOf.getTime()),
  );

  const liability = summarizeLiability(relevantObservations);

  const outstanding = liability.outstandingAmount;

  if (
    outstanding !== null &&
    (!Number.isSafeInteger(outstanding) || outstanding < 0)
  ) {
    return {
      ...result,
      liability,
      issues: ["INVALID_FINANCIAL_DATA"],
    };
  }

  const issues: BalanceIssue[] = [];

  if (liability.isProvisional) {
    issues.push("PROVISIONAL_LIABILITY");
  }

  if (liability.status === "CONFLICT") {
    issues.push("CONFLICTING_REPORTED_BALANCES");
  }

  return {
    ...result,

    liability,

    // The raw reported debt remains positive.
    reportedBalance: outstanding,
    reportedBalanceAt: liability.observedAt,

    // Its contribution to net worth is negative.
    effectiveBalance:
      outstanding === null ? null : outstanding === 0 ? 0 : -outstanding,

    balanceSource: outstanding === null ? "UNKNOWN" : "REPORTED",

    isProvisional: liability.isProvisional || outstanding === null,

    issues,
  };
}

/**
 * Calculate the balance of a single financial account.
 *
 * This function performs no database writes.
 */
export function projectAccountBalance({
  account,
  transactions,
  observations = [],
  asOf = new Date(),
}: ProjectBalanceInput): AccountBalance {
  const result = createEmptyBalance(account);

  if (!validDate(asOf) || account.currency !== "KES") {
    return {
      ...result,
      issues: ["INVALID_FINANCIAL_DATA"],
    };
  }

  if (result.isLiability) {
    return projectLiabilityBalance(account, observations, asOf);
  }

  const issues = new Set<BalanceIssue>();

  // 1. Identify reliably dated ledger entries.
  const hasInvalidTransactions = transactions.some(
    (transaction) => !validDate(transaction.transactedAt),
  );

  const hasEstimatedTransactions = transactions.some(
    (transaction) => transaction.isTimestampEstimated,
  );

  if (hasInvalidTransactions) {
    issues.add("INVALID_FINANCIAL_DATA");
  }

  if (hasEstimatedTransactions) {
    issues.add("ESTIMATED_TRANSACTION_TIMESTAMP");
  }

  const reliableTransactions = transactions
    .filter(
      (transaction) =>
        validDate(transaction.transactedAt) &&
        !transaction.isTimestampEstimated &&
        transaction.transactedAt.getTime() <= asOf.getTime(),
    )
    .sort((a, b) => a.transactedAt.getTime() - b.transactedAt.getTime());

  const hasUncertainLedger = hasInvalidTransactions || hasEstimatedTransactions;

  // 2. Select observations associated with this wallet.
  const walletObservations = observations.filter(
    (observation) =>
      observation.walletAccountId === account.id &&
      (!validDate(observation.observedAt) ||
        observation.isTimestampEstimated ||
        observation.observedAt.getTime() <= asOf.getTime()),
  );

  const reliableObservations = walletObservations.filter(
    (observation) =>
      validDate(observation.observedAt) && !observation.isTimestampEstimated,
  );

  // 3. Establish the opening balance.
  let openingBalance: number | null = null;
  let openingAt: Date | null = null;

  if (account.openingBalanceIsKnown) {
    if (account.openingBalanceAt && !validDate(account.openingBalanceAt)) {
      issues.add("INVALID_FINANCIAL_DATA");
    } else if (
      !account.openingBalanceAt ||
      account.openingBalanceAt.getTime() <= asOf.getTime()
    ) {
      openingBalance = account.openingBalance;
      openingAt = account.openingBalanceAt;
    }
  } else {
    const inferred = inferOpeningBalance(
      reliableTransactions,
      reliableObservations,
    );

    if (inferred) {
      openingBalance = inferred.amount;
      openingAt = inferred.at;

      result.inferredOpeningBalance = inferred.amount;

      result.inferredOpeningBalanceAt = inferred.at;
    }
  }

  if (openingBalance === null) {
    issues.add("OPENING_BALANCE_UNKNOWN");
  }

  // 4. Calculate the balance from the opening anchor.
  if (openingBalance !== null && !hasUncertainLedger) {
    const applicableTransactions = reliableTransactions.filter(
      (transaction) =>
        openingAt === null ||
        transaction.transactedAt.getTime() >= openingAt.getTime(),
    );

    result.calculatedBalance = applyMovements(
      openingBalance,
      applicableTransactions,
      issues,
    );
  }

  // 5. Select the latest reliable provider snapshot.
  const reported = getLatestReportedSnapshot(
    reliableTransactions,
    reliableObservations,
    issues,
  );

  result.reportedBalanceAt = reported.at;

  if (reported.snapshot) {
    const snapshot = reported.snapshot;
    const timestamp = snapshot.at.getTime();

    result.reportedBalance = snapshot.amount;

    const simultaneousTransactions = reliableTransactions.filter(
      (transaction) => transaction.transactedAt.getTime() === timestamp,
    );

    const simultaneousFacilityReports = reliableObservations.some(
      (observation) =>
        observation.observedAt.getTime() === timestamp &&
        observation.walletBalanceAfter !== null,
    );

    // We cannot establish which movements are
    // included in a snapshot when ordering is ambiguous.
    const hasAmbiguousOrder =
      simultaneousTransactions.length > 1 ||
      (simultaneousTransactions.length > 0 &&
        snapshot.source === "CREDIT_FACILITY") ||
      (simultaneousTransactions.length > 0 && simultaneousFacilityReports);

    if (hasAmbiguousOrder) {
      issues.add("AMBIGUOUS_TRANSACTION_ORDER");
    }

    if (!hasAmbiguousOrder && !hasUncertainLedger) {
      // The transaction that reported the snapshot
      // is already included in that balance.
      //
      // Only apply strictly subsequent movements.
      const subsequentTransactions = reliableTransactions.filter(
        (transaction) => transaction.transactedAt.getTime() > timestamp,
      );

      result.reconciledBalance = applyMovements(
        snapshot.amount,
        subsequentTransactions,
        issues,
      );
    }
  }

  // 6. Detect unresolved Fuliza wallet movements.
  const hasUnreconciledFulizaEvents = walletObservations.some((observation) => {
    if (
      observation.isTimestampEstimated ||
      !validDate(observation.observedAt)
    ) {
      return true;
    }

    if (!reported.snapshot) {
      return true;
    }

    const observedAt = observation.observedAt.getTime();

    const reportedAt = reported.snapshot.at.getTime();

    return (
      observedAt > reportedAt ||
      (observedAt === reportedAt && observation.walletBalanceAfter === null)
    );
  });

  if (hasUnreconciledFulizaEvents) {
    issues.add("UNRECONCILED_FULIZA_EVENT");
  }

  // 7. Compare calculated and reconciled balances.
  if (result.calculatedBalance !== null && result.reconciledBalance !== null) {
    result.balanceDifference = safeAdd(
      result.reconciledBalance,
      -result.calculatedBalance,
    );

    if (result.balanceDifference === null) {
      issues.add("INVALID_FINANCIAL_DATA");
    } else if (result.balanceDifference !== 0) {
      issues.add("BALANCE_DISCREPANCY");
    }
  }

  const reportPredatesKnownOpening =
    account.openingBalanceIsKnown &&
    openingAt !== null &&
    reported.at !== null &&
    reported.at.getTime() < openingAt.getTime();

  if (reportPredatesKnownOpening) {
    result.effectiveBalance = result.calculatedBalance;

    result.balanceSource =
      result.calculatedBalance === null ? "UNKNOWN" : "CALCULATED";
  } else if (reported.hasConflict) {
    result.effectiveBalance = null;
    result.balanceSource = "UNKNOWN";
  } else if (reported.snapshot) {
    // Do not silently fall back to a calculated
    // balance when a reported snapshot cannot
    // be reconciled reliably.
    result.effectiveBalance = result.reconciledBalance;

    result.balanceSource =
      result.reconciledBalance === null ? "UNKNOWN" : "REPORTED";
  } else {
    result.effectiveBalance = result.calculatedBalance;

    result.balanceSource =
      result.calculatedBalance === null ? "UNKNOWN" : "CALCULATED";
  }

  result.issues = [...issues];

  result.isProvisional = result.effectiveBalance === null || issues.size > 0;

  return result;
}

/**
 * Aggregate the projected balances of tracked accounts.
 *
 * Unknown balances are never silently treated
 * as confirmed zero balances.
 */
export function summarizeAccountBalances(
  accounts: readonly AccountBalance[],
): BalanceSummary {
  let knownAssets = 0;
  let knownLiabilities = 0;

  let unknownAccountCount = 0;
  let provisionalAccountCount = 0;

  for (const accountBalance of accounts) {
    if (accountBalance.isProvisional) {
      provisionalAccountCount++;
    }

    const balance = accountBalance.effectiveBalance;

    if (balance === null) {
      unknownAccountCount++;
      continue;
    }

    if (!Number.isSafeInteger(balance)) {
      throw new Error("Invalid account balance");
    }

    if (balance >= 0) {
      const next = safeAdd(knownAssets, balance);

      if (next === null) {
        throw new Error("Total assets exceed the supported range");
      }

      knownAssets = next;
    } else {
      const next = safeAdd(knownLiabilities, -balance);

      if (next === null) {
        throw new Error("Total liabilities exceed the supported range");
      }

      knownLiabilities = next;
    }
  }

  const hasUnknownBalances = unknownAccountCount > 0;

  const netWorth = hasUnknownBalances ? null : knownAssets - knownLiabilities;

  return {
    currency: "KES",

    totalBalance: netWorth,

    totalAssets: hasUnknownBalances ? null : knownAssets,

    totalLiabilities: hasUnknownBalances ? null : knownLiabilities,

    netWorth,

    knownAssets,
    knownLiabilities,

    unknownAccountCount,
    provisionalAccountCount,

    isProvisional: hasUnknownBalances || provisionalAccountCount > 0,

    accounts: [...accounts],
  };
}
