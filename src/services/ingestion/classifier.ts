import type { ParsedTransaction } from "../../parsers/types";

import type {
    TransactionDirection,
    TransactionType,
} from "../../types/finance";

import type {
    ClassificationFailure,
    ClassificationResult,
    ClassificationSource,
    ClassificationSuccess,
} from "./types";

import { findClassificationRule } from "./classification-rules";

export type ClassificationInput = Pick<
  ParsedTransaction,
  | "provider"
  | "operation"
  | "direction"
  | "counterparty"
  | "relatedAccount"
  | "creditFacility"
  | "needsReview"
  | "warnings"
>;

function invalid(message: string): ClassificationFailure {
  return {
    status: "INVALID_CLASSIFICATION",
    message,
  };
}

/**
 * Validate the direction of a financial classification.
 */
export function isClassificationDirectionValid(
  type: TransactionType,
  direction: TransactionDirection,
): boolean {
  switch (type) {
    case "INCOME":
    case "REFUND":
    case "LOAN_DISBURSEMENT":
      return direction === "CREDIT";

    case "EXPENSE":
    case "LOAN_REPAYMENT":
      return direction === "DEBIT";

    case "TRANSFER":
    case "REVERSAL":
    case "ADJUSTMENT":
    case "UNKNOWN":
      return direction === "CREDIT" || direction === "DEBIT";

    default:
      return false;
  }
}

export function classifyTransaction(
  parsed: ClassificationInput,
  override?: TransactionType,
): ClassificationResult {
  const warnings = [...parsed.warnings];

  function finish(
    type: TransactionType,
    matchedBy: ClassificationSource,
    suggestedCategorySlug: string | null = null,
    forceReview = false,
  ): ClassificationSuccess {
    return {
      status: "CLASSIFIED",
      type,
      matchedBy,
      suggestedCategorySlug,
      needsReview:
        parsed.needsReview ||
        warnings.length > 0 ||
        type === "UNKNOWN" ||
        forceReview,
      warnings: [...new Set(warnings)],
    };
  }

  function structural(
    type: TransactionType,
    forceReview = false,
  ): ClassificationResult {
    if (override !== undefined && override !== type) {
      return invalid(`This operation must be classified as ${type}.`);
    }

    if (!isClassificationDirectionValid(type, parsed.direction)) {
      return invalid(
        "The transaction direction is incompatible with its operation.",
      );
    }

    return finish(type, "STRUCTURAL", null, forceReview);
  }

  // 1. Reject contradictory account metadata.
  if (parsed.relatedAccount && parsed.creditFacility) {
    return invalid(
      "A transaction cannot contain both transfer and credit facility metadata.",
    );
  }

  // 2. Protect internal transfers.
  const isTransferOperation =
    parsed.operation === "TRANSFER_FROM_ACCOUNT" ||
    parsed.operation === "TRANSFER_TO_ACCOUNT";

  if (parsed.relatedAccount || isTransferOperation) {
    if (!parsed.relatedAccount || !isTransferOperation) {
      return invalid(
        "Internal transfer information is incomplete or inconsistent.",
      );
    }

    const expectedDirection =
      parsed.operation === "TRANSFER_FROM_ACCOUNT" ? "CREDIT" : "DEBIT";

    if (
      parsed.direction !== expectedDirection ||
      parsed.relatedAccount.direction === parsed.direction
    ) {
      return invalid("The transfer directions are inconsistent.");
    }

    return structural("TRANSFER");
  }

  // 3. Protect Fuliza credit facility operations.
  const isOverdraftOperation =
    parsed.operation === "OVERDRAFT_BORROWING" ||
    parsed.operation === "OVERDRAFT_REPAYMENT";

  if (parsed.creditFacility || isOverdraftOperation) {
    if (
      !isOverdraftOperation ||
      parsed.creditFacility?.provider !== "FULIZA" ||
      (parsed.provider !== "MPESA" && parsed.provider !== "FULIZA")
    ) {
      return invalid(
        "Credit facility information is incomplete or unsupported.",
      );
    }

    return structural(
      parsed.operation === "OVERDRAFT_BORROWING"
        ? "LOAN_DISBURSEMENT"
        : "LOAN_REPAYMENT",
    );
  }

  // 4. Protect other explicit loan operations.
  if (parsed.operation === "LOAN_DISBURSEMENT") {
    return structural("LOAN_DISBURSEMENT");
  }

  if (parsed.operation === "LOAN_REPAYMENT") {
    return structural("LOAN_REPAYMENT");
  }

  // 5. Reversals require a separate linking process.
  if (parsed.operation === "REVERSAL") {
    warnings.push(
      "The original transaction must be identified before applying the reversal.",
    );

    return structural("REVERSAL", true);
  }

  // 6. Validate known ordinary operation directions.
  switch (parsed.operation) {
    case "SEND_MONEY":
    case "BUY_GOODS":
    case "PAY_BILL":
    case "BUY_AIRTIME":
      if (parsed.direction !== "DEBIT") {
        return invalid("This operation requires a debit transaction.");
      }
      break;

    case "RECEIVE_MONEY":
      if (parsed.direction !== "CREDIT") {
        return invalid("Receiving money requires a credit transaction.");
      }
      break;
  }

  const rule = findClassificationRule(parsed);

  // 7. Respect explicit user classification.
  if (override !== undefined) {
    if (override === "REVERSAL") {
      return invalid("A reversal must be linked to an original transaction.");
    }

    if (!isClassificationDirectionValid(override, parsed.direction)) {
      return invalid(
        `${override} is incompatible with a ${parsed.direction} transaction.`,
      );
    }

    return finish(
      override,
      "USER_OVERRIDE",
      rule?.type === override ? (rule.categorySlug ?? null) : null,
    );
  }

  // 8. Apply deterministic rules.
  if (rule) {
    if (!isClassificationDirectionValid(rule.type, parsed.direction)) {
      return invalid(
        "The classification rule conflicts with the transaction direction.",
      );
    }

    return finish(rule.type, "RULE", rule.categorySlug ?? null);
  }

  // 9. Do not guess uncertain transaction purposes.
  return finish("UNKNOWN", "FALLBACK");
}
