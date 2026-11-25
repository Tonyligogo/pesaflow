import type {
    MessageImportSource,
    ParsedTransaction,
} from "../../parsers/types";

import type {
    ClassifiedImportSuccess,
    ReadyAccountResolution,
    ReadyTransactionAccounts,
    TransactionEntryDraft,
    TransferPreparationFailure,
    TransferPreparationResult,
} from "./types";

import { normalizeTransactionReference } from "./deduplication";

interface PrepareTransferInput {
  parsed: ParsedTransaction;
  accounts: ReadyTransactionAccounts;
  classification: ClassifiedImportSuccess;
  source: MessageImportSource;
}

function invalid(message: string): TransferPreparationFailure {
  return {
    status: "UNSUPPORTED_ACCOUNTING_OPERATION",
    message,
  };
}

function getAccountDetails(resolution: ReadyAccountResolution) {
  return resolution.status === "RESOLVED"
    ? resolution.account
    : resolution.draft;
}

/**
 * Prepare both financial entries for a supported
 * internal transfer.
 *
 * No database records are created or updated here.
 */
export function prepareInternalTransfer({
  parsed,
  accounts,
  classification,
  source,
}: PrepareTransferInput): TransferPreparationResult {
  // 1. Validate the financial classification.
  if (
    classification.type !== "TRANSFER" ||
    classification.categoryId !== null ||
    classification.merchant.status !== "NOT_APPLICABLE"
  ) {
    return invalid("Invalid classification for an internal transfer.");
  }

  // 2. Validate the operation and related metadata.
  if (
    parsed.operation !== "TRANSFER_TO_ACCOUNT" &&
    parsed.operation !== "TRANSFER_FROM_ACCOUNT"
  ) {
    return invalid("This operation is not a supported internal transfer.");
  }

  if (
    !parsed.relatedAccount ||
    parsed.creditFacility ||
    accounts.relatedRole !== "TRANSFER" ||
    !accounts.related
  ) {
    return invalid("Internal transfer account information is incomplete.");
  }

  const related = parsed.relatedAccount;

  // 3. Restrict processing to supported providers.
  if (
    parsed.provider !== "MPESA" ||
    (related.provider !== "MSHWARI" && related.provider !== "ZIIDI")
  ) {
    return invalid("This transfer provider is not currently supported.");
  }

  // 4. Validate the resolved accounts.
  const primaryAccount = getAccountDetails(accounts.primary);

  const relatedAccount = getAccountDetails(accounts.related);

  const expectedRelatedType =
    related.provider === "MSHWARI" ? "SAVINGS" : "INVESTMENT";

  if (
    primaryAccount.provider !== "MPESA" ||
    primaryAccount.type !== "MOBILE_MONEY" ||
    relatedAccount.provider !== related.provider ||
    relatedAccount.type !== expectedRelatedType ||
    primaryAccount.currency !== parsed.currency ||
    relatedAccount.currency !== parsed.currency
  ) {
    return invalid(
      "The resolved accounts are incompatible with this transfer.",
    );
  }

  if (
    (accounts.primary.status === "RESOLVED" &&
      accounts.primary.account.isArchived) ||
    (accounts.related.status === "RESOLVED" &&
      accounts.related.account.isArchived)
  ) {
    return invalid("An archived account cannot receive a transfer.");
  }

  if (
    accounts.primary.status === "RESOLVED" &&
    accounts.related.status === "RESOLVED" &&
    accounts.primary.account.id === accounts.related.account.id
  ) {
    return invalid("A transfer requires two different accounts.");
  }

  // 5. Validate transfer directions.
  const primaryDirection =
    parsed.operation === "TRANSFER_TO_ACCOUNT" ? "DEBIT" : "CREDIT";

  const relatedDirection = primaryDirection === "DEBIT" ? "CREDIT" : "DEBIT";

  if (
    parsed.direction !== primaryDirection ||
    related.direction !== relatedDirection
  ) {
    return invalid("The transfer directions are inconsistent.");
  }

  // 6. Validate financial amounts.
  if (!Number.isSafeInteger(parsed.amount) || parsed.amount <= 0) {
    return invalid("Invalid transfer amount.");
  }

  if (
    parsed.fee !== null &&
    (!Number.isSafeInteger(parsed.fee) || parsed.fee < 0)
  ) {
    return invalid("Invalid transfer fee.");
  }

  const primaryFee = parsed.fee ?? 0;

  if (!Number.isSafeInteger(parsed.amount + primaryFee)) {
    return invalid("Transfer amount exceeds the supported range.");
  }

  // Balance observations must remain integer
  // minor-unit values when provided.
  for (const balance of [parsed.balanceAfter, related.balanceAfter]) {
    if (balance !== null && !Number.isSafeInteger(balance)) {
      return invalid("Invalid reported account balance.");
    }
  }

  // 7. Validate the timestamp and reference.
  if (!Number.isFinite(parsed.transactedAt.getTime())) {
    return invalid("Invalid transfer timestamp.");
  }

  const reference = normalizeTransactionReference(parsed.reference);

  if (!reference) {
    return invalid("A supported M-Pesa transfer requires a reference.");
  }

  // 8. Preserve existing warnings.
  const warnings = new Set([...parsed.warnings, ...classification.warnings]);

  if (parsed.fee === null) {
    warnings.add("The transfer fee is unknown.");
  }

  if (parsed.isTimestampEstimated) {
    warnings.add("The transfer timestamp is estimated.");
  }

  const needsReview =
    parsed.needsReview || classification.needsReview || warnings.size > 0;

  // 9. Prepare shared financial information.
  const fromName =
    primaryDirection === "DEBIT" ? primaryAccount.name : relatedAccount.name;

  const toName =
    primaryDirection === "DEBIT" ? relatedAccount.name : primaryAccount.name;

  const description = `Transfer from ${fromName} to ${toName}`;

  const sharedEntry: Omit<
    TransactionEntryDraft,
    | "accountRole"
    | "direction"
    | "operation"
    | "fee"
    | "isFeeKnown"
    | "counterparty"
    | "balanceAfter"
  > = {
    reference,
    amount: parsed.amount,
    currency: parsed.currency,
    type: "TRANSFER",
    source,

    categoryId: null,
    merchantId: null,

    counterpartyIdentifier: null,
    paymentAccountReference: null,

    description,
    notes: null,
    reversalOfId: null,

    needsReview,
    transactedAt: parsed.transactedAt,
    isTimestampEstimated: parsed.isTimestampEstimated ?? false,
  };

  // 10. Prepare the M-Pesa entry.
  const primaryEntry: TransactionEntryDraft & {
    accountRole: "PRIMARY";
  } = {
    ...sharedEntry,

    accountRole: "PRIMARY",

    direction: primaryDirection,
    operation: parsed.operation,

    fee: primaryFee,
    isFeeKnown: parsed.fee !== null,

    counterparty: parsed.counterparty ?? relatedAccount.name,

    balanceAfter: parsed.balanceAfter,
  };

  // 11. Prepare the related account entry.
  const relatedEntry: TransactionEntryDraft & {
    accountRole: "RELATED";
  } = {
    ...sharedEntry,

    accountRole: "RELATED",

    direction: relatedDirection,

    operation:
      parsed.operation === "TRANSFER_TO_ACCOUNT"
        ? "TRANSFER_FROM_ACCOUNT"
        : "TRANSFER_TO_ACCOUNT",

    // The parsed fee is allocated only to M-Pesa.
    fee: 0,
    isFeeKnown: true,

    counterparty: primaryAccount.name,

    balanceAfter: related.balanceAfter,
  };

  return {
    status: "PREPARED",

    entries: [primaryEntry, relatedEntry],

    requiresTransferGroup: true,
    needsReview,
    warnings: [...warnings],
  };
}
