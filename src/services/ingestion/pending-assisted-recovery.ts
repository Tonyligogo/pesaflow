import * as Crypto from "expo-crypto";
import type { DrizzleDatabase } from "../../db/client";
import { parseTransactionMessage } from "../../parsers";
import {
  completePartialTransaction,
  type CompletionInput,
} from "./complete-partial-transaction";
import { createMessageFingerprint } from "./fingerprint";
import {
  getPendingMessages,
  removePendingMessage,
} from "./pending-message-source";
import type { RepairResult } from "./pending-recovery";
import { getAssistedRecoveryDraft } from "./pending-recovery-policy";
import { persistParsedImport } from "./persistence";
import { pendingRetry } from "./process-pending-messages";
import type { ImportMessageInput, ImportResult } from "./types";

/** Call only via the provider's shared queue lock. Never accept a draft from UI. */
export async function completePendingMessage(
  db: DrizzleDatabase,
  id: string,
  values: CompletionInput,
): Promise<RepairResult> {
  const pending = await getPendingMessages();
  const item = pending.messages.find((message) => message.id === id);
  if (!item)
    return {
      ok: false,
      message: "This pending message is no longer available.",
    };
  const snapshot = pendingRetry.getSnapshot(id);
  const last = snapshot.lastResult;
  const failure =
    last?.status === "FAILED" || last?.status === "REVIEW_REQUIRED"
      ? last
      : null;
  const previous = getAssistedRecoveryDraft({
    ...snapshot,
    message: item,
    failure,
  });
  if (!previous)
    return {
      ok: false,
      message: "This message is no longer eligible for assisted recovery.",
    };
  const capturedAt = new Date(item.capturedAt);
  const input: ImportMessageInput = {
    message: {
      content: item.content,
      source: "SMS",
      sourceIdentifier: item.id,
      receivedAt: Number.isFinite(capturedAt.getTime())
        ? capturedAt
        : undefined,
    },
    options: { provider: "MPESA", allowAccountCreation: true },
  };
  const parsed = parseTransactionMessage(input.message, "MPESA");
  if (
    parsed.success ||
    !parsed.partialTransaction ||
    JSON.stringify(parsed.partialTransaction) !== JSON.stringify(previous)
  ) {
    return {
      ok: false,
      message:
        "The extracted information has changed. Check pending messages and reopen the recovery form.",
    };
  }
  const completed = completePartialTransaction(
    parsed.partialTransaction,
    values,
    capturedAt,
  );
  if (!completed.ok) return { ok: false, message: completed.message };
  const outcome = await pendingRetry.repair({
    id,
    importOne: async (): Promise<ImportResult> => {
      const fingerprint = await createMessageFingerprint(
        item.content,
        (value) =>
          Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
            encoding: Crypto.CryptoEncoding.HEX,
          }),
      );
      try {
        return persistParsedImport(db, {
          input,
          parsed: completed.transaction,
          fingerprint,
        });
      } catch {
        return {
          status: "FAILED",
          code: "DATABASE_ERROR",
          message: "Could not save the transaction. Please try again.",
        };
      }
    },
    acknowledge: async () => {
      const removed: unknown = await removePendingMessage(id);
      if (removed === false) throw new Error("Queue removal failed");
    },
  });
  if (outcome.kind !== "IMPORT")
    return {
      ok: false,
      message: "Could not complete this import. Please try again.",
    };
  if (
    outcome.result.status !== "IMPORTED" &&
    outcome.result.status !== "DUPLICATE"
  )
    return { ok: false, message: outcome.result.message };
  const cleanupPending = outcome.acknowledgement === "FAILED";
  return {
    ok: true,
    cleanupPending,
    message: cleanupPending
      ? "Transaction handled. Queue cleanup will retry automatically."
      : outcome.result.status === "IMPORTED"
        ? "Transaction imported."
        : "Transaction already recorded.",
  };
}
