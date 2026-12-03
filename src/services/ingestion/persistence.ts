import type { DatabaseWriter, DrizzleDatabase } from "../../db/client";

import {
  accounts,
  creditFacilityObservations,
  importRecords,
  merchants,
  transactions,
} from "../../db/schema";

import type {
  Account,
  CreditFacilityObservation,
  Merchant,
  Transaction,
} from "../../db/schema";

import type { ParsedTransaction } from "../../parsers/types";

import { generateId } from "../../utils/id";

import { resolveAccountsForImport } from "./resolve-accounts";

import { isAccountResolutionReady } from "./account-resolver";

import {
  getDeduplicationEvidence,
  requireReadyAccounts,
} from "./deduplicate-import";

import {
  checkDeduplication,
  normalizeTransactionReference,
} from "./deduplication";

import { classifyImport } from "./classify-import";

import { prepareOrdinaryTransaction } from "./transaction-handler";

import { prepareInternalTransfer } from "./transfer-handler";

import { prepareFulizaEvent } from "./fuliza-handler";

import { getDiscoveredAccountOpeningFields } from "./balance-sync";

import type {
  AccountResolutionResult,
  ClassifiedImportSuccess,
  FinancialPreparationResult,
  ImportFailure,
  ImportResult,
  ImportReviewRequired,
  IngestionSource,
  MerchantResolution,
  ParsedImportInput,
  ReadyAccountResolution,
  ReadyTransactionAccounts,
} from "./types";

type CreateId = () => string;

export interface PersistenceInput {
  input: ParsedImportInput;
  parsed: ParsedTransaction;
  fingerprint: string;
}

function failure(code: ImportFailure["code"], message: string): ImportFailure {
  return {
    status: "FAILED",
    code,
    message,
  };
}

function reviewRequired(
  parsed: ParsedTransaction,
  reason: ImportReviewRequired["reason"],
  message: string,
): ImportReviewRequired {
  return {
    status: "REVIEW_REQUIRED",
    reason,
    parsedTransaction: parsed,
    message,
  };
}

/**
 * Convert an unresolved account result into
 * an ingestion result.
 */
function accountResolutionFailure(
  resolution: Exclude<AccountResolutionResult, ReadyAccountResolution>,
  parsed: ParsedTransaction,
  related: boolean,
): ImportFailure | ImportReviewRequired {
  switch (resolution.status) {
    case "INVALID_ACCOUNT":
      return failure("INVALID_ACCOUNT", resolution.message);

    case "ACCOUNT_ARCHIVED":
      return failure("ACCOUNT_ARCHIVED", resolution.message);

    case "AMBIGUOUS":
      return {
        ...reviewRequired(
          parsed,
          related ? "AMBIGUOUS_RELATED_ACCOUNT" : "AMBIGUOUS_ACCOUNT",
          resolution.message,
        ),
        candidateAccounts: resolution.candidates,
      };

    case "NOT_FOUND":
      return reviewRequired(
        parsed,
        related ? "RELATED_ACCOUNT_NOT_FOUND" : "ACCOUNT_NOT_FOUND",
        resolution.message,
      );
  }
}

/**
 * Route a parsed message to its appropriate
 * financial preparation handler.
 */
function prepareFinancialEntries(
  parsed: ParsedTransaction,
  accounts: ReadyTransactionAccounts,
  classification: ClassifiedImportSuccess,
  source: IngestionSource,
): FinancialPreparationResult {
  if (accounts.relatedRole === "CREDIT_FACILITY") {
    return prepareFulizaEvent({
      parsed,
      accounts,
      classification,
    });
  }

  if (accounts.relatedRole === "TRANSFER") {
    return prepareInternalTransfer({
      parsed,
      accounts,
      classification,
      source,
    });
  }

  return prepareOrdinaryTransaction({
    parsed,
    accounts,
    classification,
    source,
  });
}

/**
 * Reuse an existing account or insert a new one.
 *
 * Must only be called inside the write transaction.
 */
function materializeAccount(
  db: DatabaseWriter,
  resolution: ReadyAccountResolution,
  createId: CreateId,
): Account {
  if (resolution.status === "RESOLVED") {
    return resolution.account;
  }

  const account = db
    .insert(accounts)
    .values({
      ...resolution.draft,

      id: createId(),

      ...getDiscoveredAccountOpeningFields(),

      isArchived: false,
    })
    .returning()
    .get();

  if (!account) {
    throw new Error("Account creation failed");
  }

  return account;
}

/**
 * Reuse an existing merchant or insert a new one.
 */
function materializeMerchant(
  db: DatabaseWriter,
  resolution: MerchantResolution,
  createId: CreateId,
): Merchant | null {
  if (resolution.status === "NOT_APPLICABLE") {
    return null;
  }

  if (resolution.status === "RESOLVED") {
    return resolution.merchant;
  }

  const merchant = db
    .insert(merchants)
    .values({
      ...resolution.draft,
      id: createId(),
    })
    .returning()
    .get();

  if (!merchant) {
    throw new Error("Merchant creation failed");
  }

  return merchant;
}

function persistWithinTransaction(
  db: DatabaseWriter,
  { input, parsed, fingerprint }: PersistenceInput,
  createId: CreateId,
): ImportResult {
  const source: IngestionSource =
    "message" in input ? input.message.source : input.source;
  const sourceIdentifier =
    "message" in input ? (input.message.sourceIdentifier ?? null) : null;

  if (!("message" in input)) {
    if (!input.options.accountId.trim() || parsed.provider !== "MPESA") {
      return failure(
        "INVALID_ACCOUNT",
        "Select the M-Pesa wallet for this statement.",
      );
    }
    if (parsed.creditFacility) {
      return reviewRequired(
        parsed,
        "UNSUPPORTED_ACCOUNTING_OPERATION",
        "Credit facility statement imports are deferred.",
      );
    }
    if (parsed.relatedAccount && !input.options.relatedAccountId?.trim()) {
      return reviewRequired(
        parsed,
        "RELATED_ACCOUNT_NOT_FOUND",
        "Select the related savings or investment account.",
      );
    }
    if (
      !parsed.relatedAccount &&
      input.options.relatedAccountId !== undefined
    ) {
      return failure(
        "INVALID_ACCOUNT",
        "An ordinary statement transaction does not use a related account.",
      );
    }
  }

  // 1. Resolve financial accounts using the
  // latest state of the database.
  const resolution = resolveAccountsForImport(db, parsed, input);

  if (!isAccountResolutionReady(resolution.primary)) {
    return accountResolutionFailure(resolution.primary, parsed, false);
  }

  if (
    resolution.related !== null &&
    !isAccountResolutionReady(resolution.related)
  ) {
    return accountResolutionFailure(resolution.related, parsed, true);
  }

  if (resolution.relatedRole !== null && resolution.related === null) {
    return reviewRequired(
      parsed,
      "RELATED_ACCOUNT_NOT_FOUND",
      "The related financial account could not be resolved.",
    );
  }

  const readyAccounts = requireReadyAccounts(resolution);

  // Never materialize an implicitly discovered statement account.
  if (!("message" in input)) {
    if (
      readyAccounts.primary.status !== "RESOLVED" ||
      readyAccounts.primary.account.id !== input.options.accountId ||
      readyAccounts.primary.account.provider !== "MPESA" ||
      readyAccounts.primary.account.type !== "MOBILE_MONEY" ||
      readyAccounts.primary.account.isArchived ||
      readyAccounts.primary.account.currency !== parsed.currency
    ) {
      return failure(
        "INVALID_ACCOUNT",
        "The selected statement wallet is incompatible.",
      );
    }
    if (
      parsed.relatedAccount &&
      (readyAccounts.related?.status !== "RESOLVED" ||
        readyAccounts.related.account.id !== input.options.relatedAccountId ||
        readyAccounts.related.account.id === readyAccounts.primary.account.id ||
        readyAccounts.related.account.provider !==
          parsed.relatedAccount.provider ||
        readyAccounts.related.account.isArchived ||
        readyAccounts.related.account.currency !== parsed.currency)
    ) {
      return failure(
        "INVALID_ACCOUNT",
        "The selected related statement account is incompatible.",
      );
    }
  }

  // 2. Check duplicate evidence inside the
  // same database transaction.
  const evidence = getDeduplicationEvidence(
    db,
    fingerprint,
    parsed,
    readyAccounts,
  );

  const deduplication = checkDeduplication({
    fingerprint,
    parsed,
    accounts: readyAccounts,
    evidence,
    source,
  });

  if (deduplication.status === "DUPLICATE") {
    return {
      status: "DUPLICATE",

      reference: deduplication.reference,

      existingImportId: deduplication.existingImportId,

      message: deduplication.message,
    };
  }

  if (deduplication.status === "CONFLICT") {
    return reviewRequired(parsed, deduplication.reason, deduplication.message);
  }

  // 3. Classify, resolve merchant and categorize.
  const classification = classifyImport(db, parsed, input.options);

  if (classification.status === "INVALID_CLASSIFICATION") {
    return failure("INVALID_CLASSIFICATION", classification.message);
  }

  // 4. Prepare the appropriate financial entries.
  const preparation = prepareFinancialEntries(
    parsed,
    readyAccounts,
    classification,
    source,
  );

  if (preparation.status === "UNSUPPORTED_ACCOUNTING_OPERATION") {
    return reviewRequired(
      parsed,
      "UNSUPPORTED_ACCOUNTING_OPERATION",
      preparation.message,
    );
  }

  // All validation is complete.
  // Database writes begin below.

  // 5. Materialize financial accounts.
  const primaryAccount = materializeAccount(
    db,
    readyAccounts.primary,
    createId,
  );

  const relatedAccount = readyAccounts.related
    ? materializeAccount(db, readyAccounts.related, createId)
    : null;

  if (relatedAccount && relatedAccount.id === primaryAccount.id) {
    throw new Error("Primary and related accounts must be distinct");
  }

  // 6. Materialize the merchant, if applicable.
  const merchant = materializeMerchant(db, classification.merchant, createId);

  console.log("[Merchant persistence]", {
    resolution: classification.merchant,
    materializedMerchant: merchant,
  });

  // 7. Insert the import record.
  const importRecord = db
    .insert(importRecords)
    .values({
      id: createId(),

      source,
      provider: parsed.provider,

      sourceIdentifier,

      reference: normalizeTransactionReference(parsed.reference),

      fingerprint,

      parserVersion: parsed.parserVersion,
      importedAt: new Date(),
    })
    .returning()
    .get();

  if (!importRecord) {
    throw new Error("Import record creation failed");
  }

  // 8. Generate a common transfer group ID.
  const transferGroupId = preparation.requiresTransferGroup ? createId() : null;

  // 9. Insert financial transaction entries.
  const savedTransactions: Transaction[] = [];

  for (const draft of preparation.entries) {
    const { accountRole, ...entry } = draft;

    const targetAccount =
      accountRole === "PRIMARY" ? primaryAccount : relatedAccount;

    if (!targetAccount) {
      throw new Error("Missing transaction account");
    }

    const transaction = db
      .insert(transactions)
      .values({
        ...entry,

        id: createId(),
        accountId: targetAccount.id,

        importRecordId: importRecord.id,

        transferGroupId,

        merchantId:
          accountRole === "PRIMARY" && entry.type === "EXPENSE"
            ? (merchant?.id ?? null)
            : null,
      })
      .returning()
      .get();

    if (!transaction) {
      throw new Error("Transaction creation failed");
    }
    console.log("[Transaction persistence]", {
      type: transaction.type,
      operation: transaction.operation,
      merchantId: transaction.merchantId,
    });

    savedTransactions.push(transaction);
  }

  // 10. Insert a credit facility observation.
  const savedObservations: CreditFacilityObservation[] = [];

  if ("observation" in preparation) {
    if (!relatedAccount) {
      throw new Error("Missing credit facility account");
    }

    const { accountRole, walletAccountRole, ...observation } =
      preparation.observation;

    if (accountRole !== "RELATED" || walletAccountRole !== "PRIMARY") {
      throw new Error("Invalid credit facility account roles");
    }

    const savedObservation = db
      .insert(creditFacilityObservations)
      .values({
        ...observation,

        id: createId(),

        accountId: relatedAccount.id,
        walletAccountId: primaryAccount.id,

        importRecordId: importRecord.id,
      })
      .returning()
      .get();

    if (!savedObservation) {
      throw new Error("Credit facility observation creation failed");
    }

    savedObservations.push(savedObservation);
  }

  // 11. Return the persisted result.
  return {
    status: "IMPORTED",

    importRecord,

    transactions: savedTransactions,
    observations: savedObservations,

    warnings: preparation.warnings,
  };
}

/**
 * Persist an already parsed and fingerprinted message.
 *
 * Any thrown error rolls back all database writes.
 *
 * The ID factory can be replaced in integration
 * tests to simulate persistence failures.
 */
export function persistParsedImport(
  db: DrizzleDatabase,
  preparation: PersistenceInput,
  createId: CreateId = generateId,
): ImportResult {
  return db.transaction(
    (tx): ImportResult => {
      return persistWithinTransaction(tx, preparation, createId);
    },
    {
      behavior: "immediate",
    },
  );
}
