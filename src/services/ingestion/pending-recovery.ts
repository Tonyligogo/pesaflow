import {
  getPendingMessages,
  removePendingMessage,
} from "../../../modules/pesaflow-shortcuts";
import type { DrizzleDatabase } from "../../db/client";
import { parseTransactionMessage } from "../../parsers";
import { importTransactionMessage } from "./import";
import {
  getRecoveryAction,
  normalizeReceipt,
  validateCompletion,
} from "./pending-recovery-policy";
import { pendingRetry } from "./process-pending-messages";
import type { ImportMessageInput } from "./types";

export interface RepairResult {
  ok: boolean;
  message: string;
  cleanupPending?: boolean;
}

/** Caller must hold the provider's queue-wide processing lock */
export async function repairPendingMessage(
  db: DrizzleDatabase,
  id: string,
  replacement: string,
): Promise<RepairResult> {
  const pending = await getPendingMessages();
  const item = pending.messages.find((message) => message.id === id);
  if (!item)
    return { ok: false, message: "This message is no longer available." };
  const snapshot = pendingRetry.getSnapshot(id);
  const last = snapshot.lastResult;
  const failure =
    last?.status === "FAILED" || last?.status === "REVIEW_REQUIRED"
      ? last
      : null;
  const action = getRecoveryAction({ ...snapshot, message: item, failure });
  if (action.kind !== "REPAIR")
    return { ok: false, message: "This message is not eligible for repair." };
  const validation = validateCompletion(
    item.content,
    replacement,
    action.reference,
  );
  if (validation) return { ok: false, message: validation };
  const capturedAt = new Date(item.capturedAt);
  const input: ImportMessageInput = {
    message: {
      content: replacement.trim(),
      source: "PASTED_MESSAGE",
      sourceIdentifier: item.id,
      receivedAt: Number.isNaN(capturedAt.getTime()) ? undefined : capturedAt,
    },
    options: { provider: "MPESA", allowAccountCreation: true },
  };
  const parsed = parseTransactionMessage(input.message, "MPESA");
  if (!parsed.success) return { ok: false, message: parsed.message };
  if (
    parsed.transaction.provider !== "MPESA" ||
    parsed.transaction.creditFacility ||
    normalizeReceipt(parsed.transaction.reference) !== action.reference
  ) {
    return {
      ok: false,
      message:
        "The replacement must be the same supported M-Pesa wallet transaction.",
    };
  }
  const outcome = await pendingRetry.repair({
    id,
    importOne: () => importTransactionMessage(db, input),
    acknowledge: async () => {
      const removed: unknown = await removePendingMessage(id);
      if (removed === false) throw new Error("Queue removal failed");
    },
  });
  if (outcome.kind !== "IMPORT")
    return {
      ok: false,
      message: "Could not process this correction. Please try again.",
    };
  const result = outcome.result;
  if (result.status !== "IMPORTED" && result.status !== "DUPLICATE")
    return { ok: false, message: result.message };
  const cleanupPending = outcome.acknowledgement === "FAILED";
  return {
    ok: true,
    cleanupPending,
    message: cleanupPending
      ? "Transaction handled. Queue cleanup will retry automatically."
      : result.status === "IMPORTED"
        ? "Transaction imported."
        : "Transaction already recorded.",
  };
}
