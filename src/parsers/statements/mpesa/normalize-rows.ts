import type {
    NormalizedStatementTransaction,
    StatementExtractionResult,
    StatementNormalizationErrorCode,
    StatementNormalizationIssue,
    StatementNormalizationOptions,
    StatementNormalizationResult,
    StatementRow,
} from "../types";

import {
    getStatementImportWindow,
    isWithinStatementImportWindow,
} from "../import-window";

type FeeKind = "PAY_BILL" | "CUSTOMER_TRANSFER" | "WITHDRAWAL";

function getFeeKind(details: string): FeeKind | null {
  if (/^Pay Bill Charge$/i.test(details)) {
    return "PAY_BILL";
  }

  if (/^Customer Transfer of Funds Charge$/i.test(details)) {
    return "CUSTOMER_TRANSFER";
  }

  if (/^Withdrawal Charge$/i.test(details)) {
    return "WITHDRAWAL";
  }

  return null;
}

function isCompatibleFee(principal: StatementRow, kind: FeeKind): boolean {
  if (principal.withdrawn === null) {
    return false;
  }

  switch (kind) {
    case "PAY_BILL":
      return /^(?:Card )?Pay Bill(?: Online)? to\b/i.test(principal.details);

    case "CUSTOMER_TRANSFER":
      return /^(?:Customer Transfer to|Customer Payment to Small Business)\b/i.test(
        principal.details,
      );

    case "WITHDRAWAL":
      return /^Customer Withdrawal At Agent Till\b/i.test(principal.details);
  }
}

function movement(row: StatementRow): number {
  return row.paidIn ?? -(row.withdrawn ?? 0);
}

function beforeBalance(row: StatementRow): number {
  return row.balance - movement(row);
}

type GroupResult =
  | {
      ok: true;
      transaction: NormalizedStatementTransaction;
    }
  | {
      ok: false;
      issue: StatementNormalizationIssue;
    };

function normalizeGroup(
  rows: StatementRow[],
  blockedReferences: Set<string>,
): GroupResult {
  const reference = rows[0].reference;

  function fail(
    code: StatementNormalizationErrorCode,
    message: string,
  ): GroupResult {
    return {
      ok: false,
      issue: {
        code,
        reference,
        message,
        rows,
      },
    };
  }

  // Do not normalize a receipt if some of its rows
  // failed during extraction.
  if (blockedReferences.has(reference)) {
    return fail(
      "INCOMPLETE_REFERENCE",
      "At least one row for this receipt failed extraction.",
    );
  }

  // Related statement rows must have compatible timestamps.
  if (
    rows.some(
      (row) => row.completedAt.getTime() !== rows[0].completedAt.getTime(),
    )
  ) {
    return fail(
      "TIMESTAMP_CONFLICT",
      "Rows sharing this receipt have different timestamps.",
    );
  }

  // Defer unsupported accounting events.
  if (rows.some((row) => /\b(?:Fuliza|reversals?)\b/i.test(row.details))) {
    return fail(
      "UNSUPPORTED_EVENT",
      "Fuliza and reversal rows require manual review.",
    );
  }

  // Do not accidentally treat an unfamiliar charge
  // as an ordinary principal transaction.
  if (
    rows.some(
      (row) =>
        getFeeKind(row.details) === null &&
        /\b(?:charges?|fees?|commission)\b/i.test(row.details),
    )
  ) {
    return fail(
      "UNSUPPORTED_FEE",
      "An unrecognized charge or fee description requires review.",
    );
  }

  const principals = rows.filter((row) => getFeeKind(row.details) === null);

  const fees = rows.filter((row) => getFeeKind(row.details) !== null);

  if (principals.length === 0) {
    return fail(
      "ORPHAN_FEE",
      "No principal transaction was found for this charge.",
    );
  }

  if (principals.length !== 1 || fees.length > 1) {
    return fail(
      "AMBIGUOUS_GROUP",
      "Expected one principal and at most one recognized fee.",
    );
  }

  const principal = principals[0];

  const transaction: NormalizedStatementTransaction = {
    reference,

    transactedAt: principal.completedAt,

    description: principal.details,

    direction: principal.paidIn !== null ? "CREDIT" : "DEBIT",

    amount: Math.abs(movement(principal)),

    fee: 0,
    feeEvidence: "NO_CHARGE_ROW",

    balanceAfter: principal.balance,

    sourceRows: rows,
  };

  // A receipt with no explicit charge row has a known zero fee.
  if (fees.length === 0) {
    return {
      ok: true,
      transaction,
    };
  }

  const fee = fees[0];

  if (
    fee.withdrawn === null ||
    !isCompatibleFee(principal, getFeeKind(fee.details)!)
  ) {
    return fail(
      "INCOMPATIBLE_FEE",
      "The charge does not match the principal transaction.",
    );
  }

  // Reconstruct the accounting sequence.
  const principalBefore = beforeBalance(principal);
  const feeBefore = beforeBalance(fee);

  const principalFirst = principal.balance === feeBefore;

  const feeFirst = fee.balance === principalBefore;

  // Some M-Pesa statements repeat the receipt's final balance on both
  // the principal and charge rows instead of reporting intermediate balances.
  // Accept that representation only for a valid, explicit debit/charge pair.
  const totalWithdrawn = transaction.amount + fee.withdrawn;
  const sharedFinalBalance =
    principal.balance === fee.balance &&
    principal.paidIn === null &&
    fee.paidIn === null &&
    principal.withdrawn !== null &&
    Number.isSafeInteger(principal.withdrawn) &&
    principal.withdrawn > 0 &&
    Number.isSafeInteger(fee.withdrawn) &&
    fee.withdrawn > 0 &&
    Number.isSafeInteger(principal.balance) &&
    Number.isSafeInteger(totalWithdrawn) &&
    Number.isSafeInteger(principal.balance + totalWithdrawn);

  if (
    !Number.isSafeInteger(principalBefore) ||
    !Number.isSafeInteger(feeBefore) ||
    !Number.isSafeInteger(totalWithdrawn) ||
    (!sharedFinalBalance && principalFirst === feeFirst)
  ) {
    return fail(
      "BALANCE_CONFLICT",
      "The principal and fee do not form one unambiguous balance sequence.",
    );
  }

  return {
    ok: true,

    transaction: {
      ...transaction,

      fee: fee.withdrawn,

      feeEvidence: "EXPLICIT_CHARGE",

      balanceAfter: sharedFinalBalance
        ? principal.balance
        : principalFirst
          ? fee.balance
          : principal.balance,
    },
  };
}

export function normalizeMPesaStatementRows(
  pages: StatementExtractionResult[],
  options: StatementNormalizationOptions = {},
): StatementNormalizationResult {
  const window = getStatementImportWindow(options.now);

  const extractionIssues = pages.flatMap((page) => page.issues);

  const blockedReferences = new Set(
    extractionIssues.flatMap((issue) =>
      issue.reference ? [issue.reference.toUpperCase()] : [],
    ),
  );

  // Group rows from every page before normalization.
  const groups = new Map<string, StatementRow[]>();

  for (const page of pages) {
    for (const row of page.rows) {
      const existing = groups.get(row.reference);

      if (existing) {
        existing.push(row);
      } else {
        groups.set(row.reference, [row]);
      }
    }
  }

  const issues: StatementNormalizationIssue[] = [];

  const normalized: NormalizedStatementTransaction[] = [];

  for (const rows of groups.values()) {
    const result = normalizeGroup(rows, blockedReferences);

    if (result.ok) {
      normalized.push(result.transaction);
    } else {
      issues.push(result.issue);
    }
  }

  // Preserve chronological sorting before applying the import window.
  normalized.sort(
    (a, b) => a.transactedAt.getTime() - b.transactedAt.getTime(),
  );

  // Apply the import window after grouping and normalization.
  const transactions = normalized
    .filter((transaction) =>
      isWithinStatementImportWindow(transaction.transactedAt, window),
    )
    .reverse();

  return {
    transactions,

    issues,
    extractionIssues,

    totalReferences: groups.size,

    skippedOutsideWindow: normalized.length - transactions.length,

    window,
  };
}
