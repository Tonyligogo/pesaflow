import type { ParsedTransaction } from "../../parsers/types";

import type {
    ClassifiedImportSuccess,
    FulizaPreparationFailure,
    FulizaPreparationResult,
    ReadyAccountResolution,
    ReadyTransactionAccounts,
} from "./types";

import { normalizeTransactionReference } from "./deduplication";

interface PrepareFulizaInput {
  parsed: ParsedTransaction;
  accounts: ReadyTransactionAccounts;
  classification: ClassifiedImportSuccess;
}

function invalid(message: string): FulizaPreparationFailure {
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

function isValidOptionalMoney(value: number | null): boolean {
  return value === null || (Number.isSafeInteger(value) && value >= 0);
}

function isValidDueDate(value: string | null): boolean {
  if (value === null) {
    return true;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/**
 * Prepare a Fuliza borrowing or repayment observation.
 *
 * This function does not generate wallet transactions
 * or perform database writes.
 */
export function prepareFulizaEvent({
  parsed,
  accounts,
  classification,
}: PrepareFulizaInput): FulizaPreparationResult {
  // 1. Validate the provider and operation.
  if (parsed.provider !== "MPESA" && parsed.provider !== "FULIZA") {
    return invalid("Unsupported credit facility provider.");
  }

  if (
    parsed.operation !== "OVERDRAFT_BORROWING" &&
    parsed.operation !== "OVERDRAFT_REPAYMENT"
  ) {
    return invalid("Unsupported Fuliza operation.");
  }

  const facility = parsed.creditFacility;

  if (!facility || facility.provider !== "FULIZA" || parsed.relatedAccount) {
    return invalid("Fuliza credit facility information is incomplete.");
  }

  const isBorrowing = parsed.operation === "OVERDRAFT_BORROWING";

  const expectedType = isBorrowing ? "LOAN_DISBURSEMENT" : "LOAN_REPAYMENT";

  const expectedDirection = isBorrowing ? "CREDIT" : "DEBIT";

  // 2. Validate classification.
  if (
    classification.type !== expectedType ||
    classification.categoryId !== null ||
    classification.merchant.status !== "NOT_APPLICABLE" ||
    parsed.direction !== expectedDirection
  ) {
    return invalid("Invalid classification for this Fuliza event.");
  }

  // 3. Validate the account resolution.
  if (accounts.relatedRole !== "CREDIT_FACILITY" || !accounts.related) {
    return invalid("The Fuliza liability account is missing.");
  }

  const wallet = getAccountDetails(accounts.primary);

  const liability = getAccountDetails(accounts.related);

  if (
    wallet.provider !== "MPESA" ||
    wallet.type !== "MOBILE_MONEY" ||
    liability.provider !== "FULIZA" ||
    liability.type !== "OVERDRAFT" ||
    wallet.currency !== parsed.currency ||
    liability.currency !== parsed.currency
  ) {
    return invalid("The resolved accounts are incompatible with Fuliza.");
  }

  if (
    (accounts.primary.status === "RESOLVED" &&
      accounts.primary.account.isArchived) ||
    (accounts.related.status === "RESOLVED" &&
      accounts.related.account.isArchived)
  ) {
    return invalid("Archived accounts cannot be used for this import.");
  }

  if (
    accounts.primary.status === "RESOLVED" &&
    accounts.related.status === "RESOLVED" &&
    accounts.primary.account.id === accounts.related.account.id
  ) {
    return invalid("The wallet and liability must be separate accounts.");
  }

  // 4. Validate financial values.
  if (!Number.isSafeInteger(parsed.amount) || parsed.amount <= 0) {
    return invalid("Invalid Fuliza event amount.");
  }

  if (
    !isValidOptionalMoney(facility.outstandingAmount) ||
    !isValidOptionalMoney(facility.availableLimit) ||
    !isValidOptionalMoney(facility.accessFee)
  ) {
    return invalid("Invalid reported credit facility amount.");
  }

  if (
    parsed.balanceAfter !== null &&
    !Number.isSafeInteger(parsed.balanceAfter)
  ) {
    return invalid("Invalid reported wallet balance.");
  }

  // 5. Validate timestamps and references.
  if (!Number.isFinite(parsed.transactedAt.getTime())) {
    return invalid("Invalid Fuliza event timestamp.");
  }

  if (!isValidDueDate(facility.dueDate)) {
    return invalid("Invalid Fuliza due date.");
  }

  if (!normalizeTransactionReference(parsed.reference)) {
    return invalid("A Fuliza event requires a reference.");
  }

  // 6. Collect warnings.
  const warnings = new Set([...parsed.warnings, ...classification.warnings]);

  if (facility.outstandingAmount === null) {
    warnings.add("The outstanding Fuliza balance is unknown.");
  }

  if (facility.availableLimit === null) {
    warnings.add("The available Fuliza limit is unknown.");
  }

  if (isBorrowing && facility.accessFee === null) {
    warnings.add("The Fuliza access fee is unknown.");
  }

  if (parsed.isTimestampEstimated) {
    warnings.add("The Fuliza event timestamp is estimated.");
  }

  if (parsed.fee !== null) {
    warnings.add(
      "A separately reported transaction fee requires reconciliation.",
    );
  }

  warnings.add(
    "Wallet movements associated with this Fuliza event require reconciliation.",
  );

  // 7. Prepare the credit facility observation.
  return {
    status: "PREPARED",

    observation: {
      accountRole: "RELATED",
      walletAccountRole: "PRIMARY",

      operation: parsed.operation,
      amount: parsed.amount,

      outstandingAmount: facility.outstandingAmount,

      availableLimit: facility.availableLimit,

      accessFee: facility.accessFee,

      walletBalanceAfter: parsed.balanceAfter,

      dueDate: facility.dueDate,

      observedAt: parsed.transactedAt,

      isTimestampEstimated: parsed.isTimestampEstimated ?? false,

      needsReview: true,
    },

    // Deliberately avoid speculative wallet entries.
    entries: [],

    requiresTransferGroup: false,

    needsReview: true,
    warnings: [...warnings],
  };
}
