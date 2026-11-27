import type { ParsedTransaction } from "../../types";

import type { NormalizedStatementTransaction } from "../types";

import { classifyMPesaStatementDescription } from "./classify-description";

export const MPESA_STATEMENT_PARSER_VERSION = 1;

export type StatementMappingResult =
  | {
      status: "MAPPED";
      transaction: ParsedTransaction;
      source: NormalizedStatementTransaction;
    }
  | {
      status: "REVIEW_REQUIRED";
      reason: "UNRECOGNIZED_DESCRIPTION" | "DIRECTION_MISMATCH";
      message: string;
      source: NormalizedStatementTransaction;
    };

export function mapMPesaStatementTransaction(
  source: NormalizedStatementTransaction,
): StatementMappingResult {
  const classification = classifyMPesaStatementDescription(source.description);

  if (!classification) {
    return {
      status: "REVIEW_REQUIRED",

      reason: "UNRECOGNIZED_DESCRIPTION",

      message: "The statement transaction description is not supported.",

      source,
    };
  }

  // Verify that the operation agrees with the
  // actual direction of money movement.
  if (classification.expectedDirection !== source.direction) {
    return {
      status: "REVIEW_REQUIRED",

      reason: "DIRECTION_MISMATCH",

      message:
        "The transaction description contradicts its financial direction.",

      source,
    };
  }

  const warnings = [...classification.warnings];

  if (classification.suggestedType === "UNKNOWN") {
    warnings.push("The financial purpose requires classification.");
  }

  if (source.fee === null) {
    warnings.push("The transaction fee could not be established.");
  }

  if (
    classification.relatedAccount &&
    classification.relatedAccount.balanceAfter === null
  ) {
    warnings.push("The related account balance is unavailable.");
  }

  const transaction: ParsedTransaction = {
    provider: "MPESA",

    reference: source.reference,

    operation: classification.operation,
    direction: source.direction,
    suggestedType: classification.suggestedType,

    amount: source.amount,
    fee: source.fee,

    currency: "KES",

    counterparty: classification.counterparty,
    counterpartyIdentifier: classification.counterpartyIdentifier,

    paymentAccountReference: classification.paymentAccountReference,

    // Resolved during wallet selection and ingestion.
    accountIdentifier: null,

    balanceAfter: source.balanceAfter,

    transactedAt: source.transactedAt,
    isTimestampEstimated: false,

    description: source.description,

    needsReview: warnings.length > 0,
    warnings,

    parserVersion: MPESA_STATEMENT_PARSER_VERSION,

    ...(classification.relatedAccount
      ? {
          relatedAccount: classification.relatedAccount,
        }
      : {}),
  };

  return {
    status: "MAPPED",
    transaction,
    source,
  };
}

export type MappedStatementItem = Extract<
  StatementMappingResult,
  { status: "MAPPED" }
>;

export type StatementMappingIssue = Extract<
  StatementMappingResult,
  { status: "REVIEW_REQUIRED" }
>;

export interface StatementMappingReport {
  total: number;

  mapped: MappedStatementItem[];
  issues: StatementMappingIssue[];

  mappedNeedsReview: number;
}

export function mapMPesaStatementTransactions(
  transactions: NormalizedStatementTransaction[],
): StatementMappingReport {
  const mapped: MappedStatementItem[] = [];

  const issues: StatementMappingIssue[] = [];

  for (const source of transactions) {
    const result = mapMPesaStatementTransaction(source);

    if (result.status === "MAPPED") {
      mapped.push(result);
    } else {
      issues.push(result);
    }
  }

  return {
    total: transactions.length,

    mapped,
    issues,

    mappedNeedsReview: mapped.filter((item) => item.transaction.needsReview)
      .length,
  };
}
