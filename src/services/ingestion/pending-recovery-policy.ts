import type { PartialTransaction } from "../../parsers/types";
import type { PendingRetryState } from "./pending-retry";

type Failure =
  | { status: "FAILED"; code: string; partialTransaction?: PartialTransaction }
  | {
      status: "REVIEW_REQUIRED";
      reason: string;
      parsedTransaction: {
        provider: string;
        reference: string | null;
        creditFacility?: unknown;
      };
    };

export type RecoveryAction =
  | { kind: "REPAIR"; reference: string }
  | { kind: "REVIEW_CONFLICT"; reference: string }
  | { kind: "NONE" };

export function normalizeReceipt(value: string | null): string | null {
  const normalized = value?.trim().toUpperCase();
  return normalized && /^[A-Z0-9]{10}$/.test(normalized) ? normalized : null;
}

export function receiptFromMessage(content: string): string | null {
  return normalizeReceipt(
    /^\s*([A-Z0-9]{10})(?=\s|[.,:]|$)/i.exec(content)?.[1] ?? null,
  );
}

type RecoveryItem = {
  state: PendingRetryState;
  phase: "IMPORT" | "ACK";
  message: { content: string };
  failure: Failure | null;
};

/** Read only the partial result from an actionable blocked original import */
export function getAssistedRecoveryDraft(
  item: RecoveryItem,
): PartialTransaction | null {
  if (
    item.state !== "BLOCKED" ||
    item.phase !== "IMPORT" ||
    item.failure?.status !== "FAILED" ||
    item.message.content.startsWith("PESAFLOW-TEST") ||
    ![
      "INVALID_DATE",
      "INVALID_AMOUNT",
      "MISSING_REQUIRED_FIELD",
      "UNSUPPORTED_MESSAGE",
    ].includes(item.failure.code)
  )
    return null;
  const draft = item.failure.partialTransaction;
  if (
    !draft ||
    draft.provider !== "MPESA" ||
    draft.currency !== "KES" ||
    normalizeReceipt(draft.reference) !==
      receiptFromMessage(item.message.content) ||
    ![
      "SEND_MONEY",
      "RECEIVE_MONEY",
      "BUY_GOODS",
      "PAY_BILL",
      "BUY_AIRTIME",
    ].includes(draft.operation)
  )
    return null;
  return draft;
}

export function getRecoveryAction(item: RecoveryItem): RecoveryAction {
  if (
    item.state !== "BLOCKED" ||
    item.phase !== "IMPORT" ||
    !item.failure ||
    item.message.content.startsWith("PESAFLOW-TEST")
  )
    return { kind: "NONE" };
  const reference = receiptFromMessage(item.message.content);
  if (!reference) return { kind: "NONE" };
  const failure = item.failure;
  if (getAssistedRecoveryDraft(item)) return { kind: "REPAIR", reference };
  if (
    failure.status === "FAILED" &&
    ["MISSING_REQUIRED_FIELD", "INVALID_AMOUNT", "INVALID_DATE"].includes(
      failure.code,
    )
  ) {
    return { kind: "REPAIR", reference };
  }
  if (
    failure.status === "REVIEW_REQUIRED" &&
    failure.reason === "REFERENCE_CONFLICT" &&
    failure.parsedTransaction.provider === "MPESA" &&
    !failure.parsedTransaction.creditFacility &&
    normalizeReceipt(failure.parsedTransaction.reference) === reference
  ) {
    return { kind: "REVIEW_CONFLICT", reference };
  }
  return { kind: "NONE" };
}

const canonical = (text: string) => text.trim().replace(/\s+/g, " ");

/** Only complete a captured prefix. Do not let users rewrite existing financial evidence. */
export function validateCompletion(
  original: string,
  replacement: string,
  reference: string,
): string | null {
  if (!replacement.trim() || replacement.length > 8192)
    return "Paste the complete original message (up to 8,192 characters).";
  if (receiptFromMessage(replacement) !== reference)
    return "The receipt number must match the captured message.";
  const before = canonical(original);
  const after = canonical(replacement);
  if (before === after)
    return "Paste the complete message, not the same captured text.";
  if (!after.startsWith(before))
    return "The complete message must preserve the captured text. Copy the original SMS without editing it.";
  return null;
}
