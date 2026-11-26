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

    fee: null,
    feeEvidence: "UNKNOWN",

    balanceAfter: principal.balance,

    sourceRows: rows,
  };

  // No explicit charge row.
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

  if (
    !Number.isSafeInteger(principalBefore) ||
    !Number.isSafeInteger(feeBefore) ||
    !Number.isSafeInteger(transaction.amount + fee.withdrawn) ||
    principalFirst === feeFirst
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

      balanceAfter: principalFirst ? fee.balance : principal.balance,
    },
  };
}

function inferZeroFees(transactions: NormalizedStatementTransaction[]): void {
  // Transactions must already be sorted oldest first.
  const timestampCounts = new Map<number, number>();

  for (const transaction of transactions) {
    const time = transaction.transactedAt.getTime();

    timestampCounts.set(time, (timestampCounts.get(time) ?? 0) + 1);
  }

  for (let i = 1; i < transactions.length; i++) {
    const previous = transactions[i - 1];
    const current = transactions[i];

    if (current.fee !== null || current.sourceRows.length !== 1) {
      continue;
    }

    // Transactions sharing a timestamp may have
    // ambiguous accounting order.
    if (
      timestampCounts.get(previous.transactedAt.getTime()) !== 1 ||
      timestampCounts.get(current.transactedAt.getTime()) !== 1
    ) {
      continue;
    }

    const before = beforeBalance(current.sourceRows[0]);

    if (Number.isSafeInteger(before) && previous.balanceAfter === before) {
      current.fee = 0;
      current.feeEvidence = "BALANCE_RECONCILED";
    }
  }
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

  // Oldest first for balance reconciliation.
  normalized.sort(
    (a, b) => a.transactedAt.getTime() - b.transactedAt.getTime(),
  );

  // Only infer zero fees when the entire document
  // was processed without extraction or group issues.
  if (
    options.completeDocument &&
    extractionIssues.length === 0 &&
    issues.length === 0
  ) {
    inferZeroFees(normalized);
  }

  // Apply the import window after grouping and reconciliation.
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
