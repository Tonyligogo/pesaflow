import type { ParsedTransaction } from "../../parsers/types";
import type { AccountProvider, TransactionOperation, TransactionType } from "../../types/finance";

export interface ClassificationRule {
  id: string;
  provider: AccountProvider;
  operation: TransactionOperation;
  counterparties?: readonly string[];
  type: TransactionType;
  categorySlug?: string;
}

export const CLASSIFICATION_RULES: readonly ClassificationRule[] = [
  { id: "mpesa-airtime", provider: "MPESA", operation: "BUY_AIRTIME", type: "EXPENSE", categorySlug: "airtime-data" },
  { id: "mpesa-electricity", provider: "MPESA", operation: "PAY_BILL", counterparties: ["KPLC PREPAID", "KPLC POSTPAID", "KENYA POWER"], type: "EXPENSE", categorySlug: "utilities" },
];

export function normalizeRuleCounterparty(value?: string | null): string {
  return value?.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.,;]+$/, "").trim().toUpperCase() ?? "";
}

type RuleInput = Pick<ParsedTransaction, "provider" | "operation" | "counterparty">;

export function findClassificationRule(parsed: RuleInput): ClassificationRule | null {
  const counterparty = normalizeRuleCounterparty(parsed.counterparty);
  return CLASSIFICATION_RULES.find((rule) => {
    if (rule.provider !== parsed.provider || rule.operation !== parsed.operation) return false;
    return !rule.counterparties || rule.counterparties.some((name) => normalizeRuleCounterparty(name) === counterparty);
  }) ?? null;
}

export interface OperationDefault {
  type: "EXPENSE" | "INCOME";
  categorySlug: string;
}

/** General categories, separate from specific merchant rules. */
export function getOperationDefault(parsed: Pick<ParsedTransaction, "provider" | "operation">): OperationDefault | null {
  if (parsed.provider !== "MPESA") return null;
  switch (parsed.operation) {
    case "SEND_MONEY": return { type: "EXPENSE", categorySlug: "money-sent" };
    case "RECEIVE_MONEY": return { type: "INCOME", categorySlug: "money-received" };
    case "PAY_BILL": return { type: "EXPENSE", categorySlug: "bill-payments" };
    case "BUY_GOODS": return { type: "EXPENSE", categorySlug: "merchant-payments" };
    case "BUY_AIRTIME": return { type: "EXPENSE", categorySlug: "airtime-data" };
    default: return null;
  }
}
