import type {
  AccountProvider,
  TransactionDirection,
  TransactionOperation,
  TransactionSource,
  TransactionType,
} from "../types/finance";

export type MessageImportSource = Extract<
  TransactionSource,
  "SMS" | "PASTED_MESSAGE" | "SHARED_MESSAGE"
>;

export interface MessageInput {
  content: string;

  source: MessageImportSource;

  sender?: string;

  receivedAt?: Date;

  sourceIdentifier?: string;

  accountId?: string;
}

export interface ParsedTransaction {
  provider: AccountProvider;
  reference: string | null;
  operation: TransactionOperation;
  direction: TransactionDirection;
  suggestedType: TransactionType;

  amount: number;
  fee: number | null;
  currency: "KES";

  counterparty: string | null;
  counterpartyIdentifier: string | null;
  accountIdentifier: string | null;
  paymentAccountReference: string | null;

  balanceAfter: number | null;

  transactedAt: Date;
  isTimestampEstimated?: boolean;

  description: string | null;

  relatedAccount?: RelatedAccount;
  creditFacility?: CreditFacilityDetails;

  needsReview: boolean;
  warnings: string[];
  parserVersion: number;
}

export type ParseErrorCode =
  | "UNSUPPORTED_PROVIDER"
  | "UNSUPPORTED_MESSAGE"
  | "INVALID_AMOUNT"
  | "INVALID_DATE"
  | "MISSING_REQUIRED_FIELD"
  | "PARSE_FAILED";

export interface RelatedAccount {
  provider: AccountProvider;

  accountIdentifier: string | null;

  direction: TransactionDirection;

  balanceAfter: number | null;
}

export interface ParseSuccess {
  success: true;

  transaction: ParsedTransaction;
}

export interface ParseFailure {
  success: false;

  code: ParseErrorCode;

  message: string;
}

export type ParseResult = ParseSuccess | ParseFailure;

export interface TransactionParser {
  provider: AccountProvider;

  version: number;

  canParse(input: MessageInput): boolean;

  parse(input: MessageInput): ParseResult;
}

export interface CreditFacilityDetails {
  provider: AccountProvider;
  outstandingAmount: number | null;
  availableLimit: number | null;
  accessFee: number | null;
  dueDate: string | null;
}
