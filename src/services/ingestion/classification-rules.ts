import type { ParsedTransaction } from "../../parsers/types";

import type {
    AccountProvider,
    TransactionOperation,
    TransactionType,
} from "../../types/finance";

export interface ClassificationRule {
  id: string;
  provider: AccountProvider;
  operation: TransactionOperation;
  counterparties?: readonly string[];
  type: TransactionType;
  categorySlug?: string;
}

export const CLASSIFICATION_RULES: readonly ClassificationRule[] = [
  {
    id: "mpesa-airtime",
    provider: "MPESA",
    operation: "BUY_AIRTIME",
    type: "EXPENSE",
    categorySlug: "airtime-data",
  },
  {
    id: "mpesa-electricity",
    provider: "MPESA",
    operation: "PAY_BILL",
    counterparties: ["KPLC PREPAID", "KPLC POSTPAID", "KENYA POWER"],
    type: "EXPENSE",
    categorySlug: "utilities",
  },
  {
    id: "mpesa-buy-goods",
    provider: "MPESA",
    operation: "BUY_GOODS",
    type: "EXPENSE",
  },
];

/**
 * Normalize counterparty names for exact rule matching.
 */
export function normalizeRuleCounterparty(value?: string | null): string {
  return (
    value
      ?.normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ")
      .replace(/[.,;]+$/, "")
      .trim()
      .toUpperCase() ?? ""
  );
}

type RuleInput = Pick<
  ParsedTransaction,
  "provider" | "operation" | "counterparty"
>;

/**
 * Return the first matching classification rule.
 * More specific rules should appear before generic ones.
 */
export function findClassificationRule(
  parsed: RuleInput,
): ClassificationRule | null {
  const counterparty = normalizeRuleCounterparty(parsed.counterparty);

  return (
    CLASSIFICATION_RULES.find((rule) => {
      if (
        rule.provider !== parsed.provider ||
        rule.operation !== parsed.operation
      ) {
        return false;
      }

      if (!rule.counterparties) {
        return true;
      }

      return rule.counterparties.some(
        (name) => normalizeRuleCounterparty(name) === counterparty,
      );
    }) ?? null
  );
}
