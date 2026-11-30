import type { ParsedTransaction } from "../../parsers/types";

import type {
  ClassifiedImportSuccess,
  IngestionSource,
  ReadyTransactionAccounts,
  TransactionPreparationResult,
  TransferPreparationFailure,
} from "./types";

import { normalizeTransactionReference } from "./deduplication";

import { isClassificationDirectionValid } from "./classifier";

interface PrepareTransactionInput {
  parsed: ParsedTransaction;
  accounts: ReadyTransactionAccounts;
  classification: ClassifiedImportSuccess;
  source: IngestionSource;
}

function invalid(message: string): TransferPreparationFailure {
  return {
    status: "UNSUPPORTED_ACCOUNTING_OPERATION",
    message,
  };
}

/**
 * Prepare an ordinary single-account transaction.
 */
export function prepareOrdinaryTransaction({
  parsed,
  accounts,
  classification,
  source,
}: PrepareTransactionInput): TransactionPreparationResult {
  // 1. Ensure this is a single-account operation.
  if (
    parsed.relatedAccount ||
    parsed.creditFacility ||
    accounts.related !== null ||
    accounts.relatedRole !== null
  ) {
    return invalid(
      "This transaction requires a specialized accounting handler.",
    );
  }

  // Reversals require original transaction linking.
  if (parsed.operation === "REVERSAL" || classification.type === "REVERSAL") {
    return invalid("Reversal processing is not yet supported.");
  }

  // 2. Validate the provider and operation.
  if (parsed.provider !== "MPESA") {
    return invalid("Unsupported transaction provider.");
  }

  switch (parsed.operation) {
    case "SEND_MONEY":
    case "RECEIVE_MONEY":
    case "BUY_GOODS":
    case "PAY_BILL":
    case "BUY_AIRTIME":
      break;

    case "WITHDRAW_CASH":
      // Statement MVP: record the wallet debit, not an invented cash asset
      // or an automatically classified expense.
      if (source !== "STATEMENT" || classification.type !== "UNKNOWN") {
        return invalid("Cash withdrawals require explicit accounting review.");
      }
      break;

    default:
      return invalid("Unsupported ordinary transaction operation.");
  }

  // 3. Validate the resolved financial account.
  const account =
    accounts.primary.status === "RESOLVED"
      ? accounts.primary.account
      : accounts.primary.draft;

  if (
    account.provider !== parsed.provider ||
    account.type !== "MOBILE_MONEY" ||
    account.currency !== parsed.currency
  ) {
    return invalid(
      "The resolved account is incompatible with the transaction.",
    );
  }

  if (
    accounts.primary.status === "RESOLVED" &&
    accounts.primary.account.isArchived
  ) {
    return invalid("Cannot import into an archived account.");
  }

  // 4. Validate the transaction direction.
  const expectedDirection =
    parsed.operation === "RECEIVE_MONEY" ? "CREDIT" : "DEBIT";

  if (
    parsed.direction !== expectedDirection ||
    !isClassificationDirectionValid(classification.type, parsed.direction)
  ) {
    return invalid("Invalid transaction direction.");
  }

  // 5. Validate financial amounts.
  if (!Number.isSafeInteger(parsed.amount) || parsed.amount <= 0) {
    return invalid("Invalid transaction amount.");
  }

  if (
    parsed.fee !== null &&
    (!Number.isSafeInteger(parsed.fee) || parsed.fee < 0)
  ) {
    return invalid("Invalid transaction fee.");
  }

  const fee = parsed.fee ?? 0;

  if (!Number.isSafeInteger(parsed.amount + fee)) {
    return invalid("Transaction amount exceeds the supported range.");
  }

  if (
    parsed.balanceAfter !== null &&
    !Number.isSafeInteger(parsed.balanceAfter)
  ) {
    return invalid("Invalid reported account balance.");
  }

  // 6. Validate the timestamp and reference.
  if (!Number.isFinite(parsed.transactedAt.getTime())) {
    return invalid("Invalid transaction timestamp.");
  }

  const reference = normalizeTransactionReference(parsed.reference);

  if (!reference) {
    return invalid("An M-Pesa transaction requires a reference.");
  }

  // 7. Preserve uncertainty.
  const warnings = new Set([...parsed.warnings, ...classification.warnings]);

  if (parsed.fee === null) {
    warnings.add("The transaction fee is unknown.");
  }

  if (parsed.isTimestampEstimated) {
    warnings.add("The transaction timestamp is estimated.");
  }

  if (
    classification.type === "LOAN_DISBURSEMENT" ||
    classification.type === "LOAN_REPAYMENT"
  ) {
    warnings.add(
      "This wallet movement does not establish an associated liability balance.",
    );
  }

  const needsReview =
    parsed.needsReview ||
    classification.needsReview ||
    classification.type === "UNKNOWN" ||
    warnings.size > 0;

  // 8. Prepare the financial entry.
  return {
    status: "PREPARED",

    entries: [
      {
        accountRole: "PRIMARY",

        reference,
        amount: parsed.amount,

        fee,
        isFeeKnown: parsed.fee !== null,

        currency: parsed.currency,
        direction: parsed.direction,

        type: classification.type,
        operation: parsed.operation,
        source,

        categoryId: classification.categoryId,

        // The persistence service will supply
        // the final merchant ID.
        merchantId: null,

        counterparty: parsed.counterparty,
        counterpartyIdentifier: parsed.counterpartyIdentifier,

        paymentAccountReference: parsed.paymentAccountReference,

        description: parsed.description,

        notes:
          parsed.assistedRecoveryFields === undefined
            ? null
            : `Assisted import. Supplied fields: ${
                parsed.assistedRecoveryFields.join(", ") || "none"
              }.${
                parsed.isTimestampEstimated
                  ? " Time estimated from message capture."
                  : ""
              }`,
        balanceAfter: parsed.balanceAfter,
        reversalOfId: null,

        transactedAt: parsed.transactedAt,

        isTimestampEstimated: parsed.isTimestampEstimated ?? false,

        needsReview,
      },
    ],

    requiresTransferGroup: false,

    needsReview,
    warnings: [...warnings],
  };
}
