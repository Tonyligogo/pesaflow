import type { ParsedTransaction } from "../../parsers/types";
import type { Transaction } from "../../db/schema";

type TransactionOrigin = Transaction["source"];

export interface CrossSourceEvidence extends Pick<ParsedTransaction,
  "reference" | "operation" | "direction" | "amount" | "fee" |
  "balanceAfter" | "transactedAt" | "counterpartyIdentifier" | "paymentAccountReference"
> {
  accountId: string;
  source: TransactionOrigin;
  currency: string;
  isTimestampEstimated: boolean;
}

export type CrossSourceComparison =
  | { status: "MATCH" }
  | { status: "NOT_APPLICABLE" }
  | { status: "CONFLICT"; reason: string };

const MESSAGE_SOURCES = new Set<TransactionOrigin>(["SMS", "PASTED_MESSAGE", "SHARED_MESSAGE"]);

function normalizePhonePattern(value: string | null): string | null {
  if (!value) return null;
  return /^(?:\+?254|0)([17][0-9*]{8})$/.exec(value.replace(/[\s()-]/g, ""))?.[1] ?? null;
}

function phonePatternsCompatible(a: string, b: string): boolean {
  return a.length === b.length && [...a].every((digit, i) => digit === "*" || b[i] === "*" || digit === b[i]);
}

function conflict(reason: string): CrossSourceComparison {
  return { status: "CONFLICT", reason };
}

export function compareCrossSourceTransactions(
  existing: CrossSourceEvidence,
  incoming: CrossSourceEvidence,
): CrossSourceComparison {
  if (!((existing.source === "STATEMENT" && MESSAGE_SOURCES.has(incoming.source)) ||
        (incoming.source === "STATEMENT" && MESSAGE_SOURCES.has(existing.source)))) {
    return { status: "NOT_APPLICABLE" };
  }
  if (existing.accountId !== incoming.accountId) return conflict("Account mismatch.");
  const reference = existing.reference?.trim().toUpperCase();
  if (!reference || reference !== incoming.reference?.trim().toUpperCase()) return conflict("Receipt number mismatch.");
  if (existing.amount !== incoming.amount) return conflict("Principal amount mismatch.");
  if (existing.direction !== incoming.direction) return conflict("Transaction direction mismatch.");
  if (existing.currency !== incoming.currency) return conflict("Currency mismatch.");
  if (existing.operation !== incoming.operation || existing.operation === "UNKNOWN") return conflict("Transaction operation mismatch.");
  if (existing.fee !== null && incoming.fee !== null && existing.fee !== incoming.fee) return conflict("Transaction fee mismatch.");
  if (existing.balanceAfter !== null && incoming.balanceAfter !== null && existing.balanceAfter !== incoming.balanceAfter) return conflict("Reported balance mismatch.");
  if (existing.isTimestampEstimated || incoming.isTimestampEstimated) return conflict("Transaction timestamp is estimated.");
  const a = existing.transactedAt.getTime(), b = incoming.transactedAt.getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.floor(a / 60000) !== Math.floor(b / 60000)) return conflict("Transaction timestamp mismatch.");
  const left = normalizePhonePattern(existing.counterpartyIdentifier);
  const right = normalizePhonePattern(incoming.counterpartyIdentifier);
  if (left && right && !phonePatternsCompatible(left, right)) return conflict("Counterparty phone number mismatch.");
  if (existing.operation === "PAY_BILL" || existing.operation === "BUY_GOODS") {
    const x = existing.counterpartyIdentifier, y = incoming.counterpartyIdentifier;
    if (!left && !right && x && y && /^\d+$/.test(x) && /^\d+$/.test(y) && x !== y) return conflict("Business identifier mismatch.");
  }
  return { status: "MATCH" };
}
