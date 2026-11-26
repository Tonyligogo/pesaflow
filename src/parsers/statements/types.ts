export interface StatementRow {
  reference: string;

  completedAt: Date;

  details: string;

  status: "COMPLETED";

  // All financial values are in minor units.
  // Both paidIn and withdrawn use positive magnitudes.
  paidIn: number | null;
  withdrawn: number | null;

  balance: number;

  pageNumber: number;
  rowIndex: number;
}

export type StatementExtractionErrorCode =
  | "NO_TRANSACTION_ROWS"
  | "INVALID_ROW"
  | "INVALID_TIMESTAMP"
  | "INVALID_AMOUNT"
  | "INVALID_BALANCE";

export interface StatementExtractionIssue {
  code: StatementExtractionErrorCode;

  message: string;

  pageNumber: number;

  rowIndex: number | null;

  reference: string | null;

  rawText: string;
}

export interface StatementExtractionResult {
  pageNumber: number;

  detectedRowCount: number;

  rows: StatementRow[];

  issues: StatementExtractionIssue[];
}

export interface StatementPageInput {
  pageNumber: number;
  text: string;
}

export type StatementFeeEvidence =
  | "EXPLICIT_CHARGE"
  | "BALANCE_RECONCILED"
  | "UNKNOWN";

export interface NormalizedStatementTransaction {
  reference: string;
  transactedAt: Date;
  description: string;

  direction: "CREDIT" | "DEBIT";

  // Positive principal amount in minor units.
  amount: number;

  // Null means the fee is unknown.
  fee: number | null;
  feeEvidence: StatementFeeEvidence;

  balanceAfter: number;

  // Keep original rows for diagnostics and review.
  sourceRows: StatementRow[];
}

export type StatementNormalizationErrorCode =
  | "INCOMPLETE_REFERENCE"
  | "TIMESTAMP_CONFLICT"
  | "UNSUPPORTED_EVENT"
  | "UNSUPPORTED_FEE"
  | "ORPHAN_FEE"
  | "AMBIGUOUS_GROUP"
  | "INCOMPATIBLE_FEE"
  | "BALANCE_CONFLICT";

export interface StatementNormalizationIssue {
  code: StatementNormalizationErrorCode;
  reference: string;
  message: string;
  rows: StatementRow[];
}

export interface StatementImportWindow {
  startDate: Date;
  endDateExclusive: Date;
  asOf: Date;
}

export interface StatementNormalizationOptions {
  now?: Date;

  // True only when all PDF pages have been processed.
  completeDocument?: boolean;
}

export interface StatementNormalizationResult {
  transactions: NormalizedStatementTransaction[];

  issues: StatementNormalizationIssue[];
  extractionIssues: StatementExtractionIssue[];

  totalReferences: number;
  skippedOutsideWindow: number;

  window: StatementImportWindow;
}
