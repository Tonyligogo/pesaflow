import type {
  MessageInput,
  ParsedTransaction,
  ParseErrorCode,
  PartialTransaction,
} from "../../parsers/types";

import type {
  Account,
  CreditFacilityObservation,
  CreditFacilityOperation,
  ImportRecord,
  Merchant,
  Transaction,
} from "../../db/schema";

import type {
  AccountProvider,
  AccountType,
  TransactionType,
} from "../../types/finance";

export interface ImportMessageOptions {
  accountId?: string;

  relatedAccountId?: string;

  provider?: AccountProvider;

  allowAccountCreation?: boolean;

  classificationOverride?: TransactionType;

  categoryId?: string;
}

export interface ImportMessageInput {
  message: MessageInput;

  options?: ImportMessageOptions;
}

/** Sources handled by the shared import engine (not manual entries). */
export type IngestionSource = Exclude<Transaction["source"], "MANUAL">;

export type ImportStatementOptions = Omit<
  ImportMessageOptions,
  "accountId" | "provider" | "allowAccountCreation"
> & { accountId: string };

export interface ImportStatementInput {
  transaction: ParsedTransaction;
  options: ImportStatementOptions;
}

export interface StatementPersistenceInput {
  source: "STATEMENT";
  options: ImportStatementOptions;
}

// Preserve the original message input contract for existing callers.
export type ParsedImportInput = ImportMessageInput | StatementPersistenceInput;

export interface ImportSuccess {
  status: "IMPORTED";

  importRecord: ImportRecord;

  transactions: Transaction[];

  observations: CreditFacilityObservation[];

  warnings: string[];
}

export interface ImportDuplicate {
  status: "DUPLICATE";

  reference: string | null;

  existingImportId: string | null;

  message: string;
}

export interface ImportReviewRequired {
  status: "REVIEW_REQUIRED";

  reason:
    | "ACCOUNT_NOT_FOUND"
    | "AMBIGUOUS_ACCOUNT"
    | "RELATED_ACCOUNT_NOT_FOUND"
    | "AMBIGUOUS_RELATED_ACCOUNT"
    | "REFERENCE_CONFLICT"
    | "FINGERPRINT_CONFLICT"
    | "UNSUPPORTED_ACCOUNTING_OPERATION";

  parsedTransaction: ParsedTransaction;

  candidateAccounts?: Account[];

  message: string;
}

export type ImportErrorCode =
  | ParseErrorCode
  | "INVALID_ACCOUNT"
  | "ACCOUNT_ARCHIVED"
  | "INVALID_CLASSIFICATION"
  | "DATABASE_ERROR"
  | "IMPORT_FAILED";

export interface ImportFailure {
  status: "FAILED";

  code: ImportErrorCode;

  message: string;

  partialTransaction?: PartialTransaction;
}

export type ImportResult =
  | ImportSuccess
  | ImportDuplicate
  | ImportReviewRequired
  | ImportFailure;

export interface BatchImportItemResult {
  /**
   * Position of the message in the original input array.
   */
  index: number;

  result: ImportResult;
}

export interface BatchImportProgress {
  total: number;
  processed: number;
  remaining: number;

  imported: number;
  duplicates: number;
  reviewRequired: number;
  failed: number;

  /**
   * Subset of imported messages containing saved
   * transactions or observations requiring review.
   */
  importedNeedsReview: number;
}

export interface BatchImportOptions {
  signal?: Pick<AbortSignal, "aborted">;

  onProgress?: (progress: BatchImportProgress) => void;
}

export interface BatchImportResult extends BatchImportProgress {
  status: "COMPLETED" | "CANCELLED";

  results: BatchImportItemResult[];
}

export type MessageImporter = (
  input: ImportMessageInput,
) => Promise<ImportResult>;

export interface AccountResolutionRequest {
  provider: AccountProvider;
  accountIdentifier?: string | null;
  explicitAccountId?: string;
  allowAccountCreation?: boolean;

  /**
   * Require an explicit selection or reliable
   * identifier instead of matching by provider alone.
   */
  requireExplicitMatch?: boolean;
}

/**
 * A proposed account that has not yet been persisted.
 */
export interface AccountDraft {
  name: string;
  provider: AccountProvider;
  type: AccountType;
  currency: "KES";
  accountIdentifier: string | null;
  icon: string;
  color: string;
}

export interface AccountResolved {
  status: "RESOLVED";
  account: Account;
  matchedBy: "EXPLICIT_ID" | "ACCOUNT_IDENTIFIER" | "SINGLE_PROVIDER_ACCOUNT";
}

export interface AccountCreationRequired {
  status: "CREATION_REQUIRED";
  draft: AccountDraft;
}

export interface AccountAmbiguous {
  status: "AMBIGUOUS";
  candidates: Account[];
  message: string;
}

export interface AccountNotFound {
  status: "NOT_FOUND";
  message: string;
}

export interface AccountInvalid {
  status: "INVALID_ACCOUNT";
  message: string;
}

export interface AccountArchived {
  status: "ACCOUNT_ARCHIVED";
  account: Account;
  message: string;
}

export type AccountResolutionResult =
  | AccountResolved
  | AccountCreationRequired
  | AccountAmbiguous
  | AccountNotFound
  | AccountInvalid
  | AccountArchived;

export type ReadyAccountResolution = AccountResolved | AccountCreationRequired;

export interface TransactionAccountResolution {
  primary: AccountResolutionResult;
  related: AccountResolutionResult | null;
  relatedRole: "TRANSFER" | "CREDIT_FACILITY" | null;
}

export interface ReadyTransactionAccounts {
  primary: ReadyAccountResolution;
  related: ReadyAccountResolution | null;
  relatedRole: TransactionAccountResolution["relatedRole"];
}

/**
 * Only the fields required for duplicate detection.
 */

export type ReferenceTransaction = Pick<
  Transaction,
  | "id"
  | "accountId"
  | "importRecordId"
  | "reference"
  | "amount"
  | "fee"
  | "isFeeKnown"
  | "direction"
  | "type"
  | "operation"
  | "currency"
  | "counterparty"
  | "balanceAfter"
  | "transactedAt"
  | "isTimestampEstimated"
  | "transferGroupId"
> &
  Partial<
    Pick<
      Transaction,
      "source" | "counterpartyIdentifier" | "paymentAccountReference"
    >
  >;
// Optional only for older pure-deduplication fixtures. The production query
// selects full Transaction rows and supplies all three fields.

export interface FingerprintMatch {
  importRecord: ImportRecord;
  transactionAccountIds: string[];
  facilityAccountIds: string[];
  facilityWalletAccountIds: string[];
}

export interface DeduplicationEvidence {
  fingerprintMatch: FingerprintMatch | null;
  referenceTransactions: ReferenceTransaction[];
  referenceFacilityImportIds: string[];
}

export interface DeduplicationNew {
  status: "NEW";
  fingerprint: string;
}

export interface DeduplicationDuplicate {
  status: "DUPLICATE";
  fingerprint: string;
  reference: string | null;
  existingImportId: string | null;
  matchedBy: "FINGERPRINT" | "REFERENCE";
  message: string;
}

export interface DeduplicationConflict {
  status: "CONFLICT";
  fingerprint: string;
  reference: string | null;
  existingImportId: string | null;
  reason: "FINGERPRINT_CONFLICT" | "REFERENCE_CONFLICT";
  message: string;
}

export type DeduplicationResult =
  | DeduplicationNew
  | DeduplicationDuplicate
  | DeduplicationConflict;

export type ClassificationSource =
  | "USER_OVERRIDE"
  | "STRUCTURAL"
  | "RULE"
  | "FALLBACK";

export type CategorizationSource =
  | "USER_OVERRIDE"
  | "MERCHANT_DEFAULT"
  | "RULE"
  | "DEFAULT"
  | "UNASSIGNED"
  | "NOT_APPLICABLE";

export interface ClassificationSuccess {
  status: "CLASSIFIED";
  type: TransactionType;
  matchedBy: ClassificationSource;
  suggestedCategorySlug: string | null;
  needsReview: boolean;
  warnings: string[];
  message: string;
}

export interface ClassificationFailure {
  status: "INVALID_CLASSIFICATION";
  message: string;
}

export type ClassificationResult =
  | ClassificationSuccess
  | ClassificationFailure;

export interface CategorizationSuccess extends ClassificationSuccess {
  categoryId: string | null;
  categoryMatchedBy: CategorizationSource;
}

export type CategorizationResult =
  | CategorizationSuccess
  | ClassificationFailure;

export interface MerchantIdentity {
  name: string;
  normalizedName: string;
}

export interface MerchantDraft extends MerchantIdentity {
  defaultCategoryId: string | null;
}

export interface MerchantResolved {
  status: "RESOLVED";
  merchant: Merchant;
}

export interface MerchantCreationRequired {
  status: "CREATION_REQUIRED";
  draft: MerchantDraft;
}

export interface MerchantNotApplicable {
  status: "NOT_APPLICABLE";
}

export type MerchantResolution =
  | MerchantResolved
  | MerchantCreationRequired
  | MerchantNotApplicable;

export interface ClassifiedImportSuccess extends CategorizationSuccess {
  merchant: MerchantResolution;
}

export type ClassifiedImportResult =
  | ClassifiedImportSuccess
  | ClassificationFailure;

/**
 * Identifies which resolved account should receive
 * a prepared financial entry.
 */
export type TransactionAccountRole = "PRIMARY" | "RELATED";

/**
 * A financial entry that is ready for persistence,
 * but has not yet been inserted into the database.
 */
export type TransactionEntryDraft = Pick<
  Transaction,
  | "reference"
  | "amount"
  | "fee"
  | "isFeeKnown"
  | "currency"
  | "direction"
  | "type"
  | "operation"
  | "source"
  | "categoryId"
  | "merchantId"
  | "counterparty"
  | "counterpartyIdentifier"
  | "paymentAccountReference"
  | "description"
  | "notes"
  | "balanceAfter"
  | "reversalOfId"
  | "needsReview"
  | "transactedAt"
  | "isTimestampEstimated"
> & {
  accountRole: TransactionAccountRole;
};

export interface TransferPreparationSuccess {
  status: "PREPARED";

  entries: [
    TransactionEntryDraft & {
      accountRole: "PRIMARY";
    },
    TransactionEntryDraft & {
      accountRole: "RELATED";
    },
  ];

  requiresTransferGroup: true;
  needsReview: boolean;
  warnings: string[];
}

export interface TransferPreparationFailure {
  status: "UNSUPPORTED_ACCOUNTING_OPERATION";
  message: string;
}

export type TransferPreparationResult =
  | TransferPreparationSuccess
  | TransferPreparationFailure;

export type CreditFacilityObservationDraft = Pick<
  CreditFacilityObservation,
  | "outstandingAmount"
  | "availableLimit"
  | "accessFee"
  | "walletBalanceAfter"
  | "dueDate"
  | "observedAt"
  | "isTimestampEstimated"
  | "needsReview"
> & {
  accountRole: "RELATED";
  walletAccountRole: "PRIMARY";

  operation: CreditFacilityOperation;
  amount: number;
};

export interface FulizaPreparationSuccess {
  status: "PREPARED";

  observation: CreditFacilityObservationDraft;

  /**
   * Fuliza observations do not independently
   * generate wallet ledger entries.
   */
  entries: [];

  requiresTransferGroup: false;
  needsReview: boolean;
  warnings: string[];
}

export interface FulizaPreparationFailure {
  status: "UNSUPPORTED_ACCOUNTING_OPERATION";
  message: string;
}

export type FulizaPreparationResult =
  | FulizaPreparationSuccess
  | FulizaPreparationFailure;

export interface TransactionPreparationSuccess {
  status: "PREPARED";

  entries: [
    TransactionEntryDraft & {
      accountRole: "PRIMARY";
    },
  ];

  requiresTransferGroup: false;

  needsReview: boolean;
  warnings: string[];
}

export type TransactionPreparationResult =
  | TransactionPreparationSuccess
  | TransferPreparationFailure;

export type FinancialPreparationResult =
  | TransactionPreparationResult
  | TransferPreparationResult
  | FulizaPreparationResult;
