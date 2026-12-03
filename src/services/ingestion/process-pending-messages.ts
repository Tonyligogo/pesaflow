import {
  getPendingMessages,
  removePendingMessage,
  type PendingMessage,
} from "../../../modules/pesaflow-shortcuts";
import type { DrizzleDatabase } from "../../db/client";
import { importTransactionMessage } from "./import";
import {
  PendingRetryController,
  type PendingRetryState,
  type RetryMode,
} from "./pending-retry";
import type { ImportResult } from "./types";

export const pendingRetry = new PendingRetryController<ImportResult>();
export interface PendingImportIssue {
  message: PendingMessage;
  status: "FAILED" | "REVIEW_REQUIRED" | "ACKNOWLEDGEMENT_FAILED";
  reason: string;
}
export interface PendingImportItem {
  message: PendingMessage;
  state: PendingRetryState;
  phase: "IMPORT" | "ACK";
  nextRetryAt: number | null;
  reason: string | null;
  failure: Extract<
    ImportResult,
    { status: "FAILED" | "REVIEW_REQUIRED" }
  > | null;
}
export interface PendingImportReport {
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  failed: number;
  reviewRequired: number;
  acknowledgementFailed: number;
  diagnosticSkipped: number;
  deferred: number;
  unreadableIds: string[];
  issues: PendingImportIssue[];
  pendingItems: PendingImportItem[];
}
export async function processPendingMessages(
  db: DrizzleDatabase,
  canContinue: () => boolean = () => true,
  mode: RetryMode = "automatic",
): Promise<PendingImportReport> {
  const pending = await getPendingMessages();
  pendingRetry.retainOnly(
    pending.messages.map((item) => item.id),
    pending.unreadableIds,
  );
  const remaining = new Map(
    pending.messages
      .filter((item) => !item.content.startsWith("PESAFLOW-TEST"))
      .map((item) => [item.id, item] as const),
  );
  const report: PendingImportReport = {
    total: pending.messages.length,
    processed: 0,
    imported: 0,
    duplicates: 0,
    failed: 0,
    reviewRequired: 0,
    acknowledgementFailed: 0,
    diagnosticSkipped: 0,
    deferred: 0,
    unreadableIds: pending.unreadableIds,
    issues: [],
    pendingItems: [],
  };
  function ackFailure(item: PendingMessage) {
    report.acknowledgementFailed++;
    report.issues.push({
      message: item,
      status: "ACKNOWLEDGEMENT_FAILED",
      reason:
        "The message was handled but could not be removed from the queue.",
    });
  }
  for (const item of pending.messages) {
    if (!canContinue()) break;
    if (item.content.startsWith("PESAFLOW-TEST")) {
      report.processed++;
      report.diagnosticSkipped++;
      continue;
    }
    const capturedAt = new Date(item.capturedAt);
    const outcome = await pendingRetry.process({
      id: item.id,
      mode,
      importOne: () =>
        importTransactionMessage(db, {
          message: {
            content: item.content,
            source: "SMS",
            sourceIdentifier: item.id,
            receivedAt: Number.isNaN(capturedAt.getTime())
              ? undefined
              : capturedAt,
          },
          options: { provider: "MPESA", allowAccountCreation: true },
        }),
      acknowledge: async () => {
        const removed: unknown = await removePendingMessage(item.id);
        if (removed === false) throw new Error("Queue removal failed");
      },
    });
    if (outcome.kind === "DEFERRED") {
      const last = outcome.lastResult;
      if (last?.status === "FAILED" || last?.status === "REVIEW_REQUIRED")
        report.issues.push({
          message: item,
          status: last.status,
          reason: last.message,
        });
      continue;
    }
    report.processed++;
    if (outcome.kind === "THREW") {
      report.failed++;
      report.issues.push({
        message: item,
        status: "FAILED",
        reason: "An unexpected import error occurred.",
      });
      continue;
    }
    if (outcome.kind === "ACK_ONLY") {
      if (outcome.acknowledgement === "REMOVED") remaining.delete(item.id);
      else ackFailure(item);
      continue;
    }
    const result = outcome.result;
    if (result.status === "IMPORTED") report.imported++;
    else if (result.status === "DUPLICATE") report.duplicates++;
    else {
      if (result.status === "FAILED") report.failed++;
      else report.reviewRequired++;
      report.issues.push({
        message: item,
        status: result.status,
        reason: result.message,
      });
    }
    if (outcome.acknowledgement === "REMOVED") remaining.delete(item.id);
    else if (outcome.acknowledgement === "FAILED") ackFailure(item);
  }
  report.deferred = report.total - report.processed;
  report.pendingItems = Array.from(remaining.values()).map((message) => {
    const { state, phase, nextRetryAt, lastResult } = pendingRetry.getSnapshot(
      message.id,
    );
    const failure =
      lastResult?.status === "FAILED" ||
      lastResult?.status === "REVIEW_REQUIRED"
        ? lastResult
        : null;
    return {
      message,
      state,
      phase,
      nextRetryAt,
      failure,
      reason:
        phase === "ACK"
          ? "The transaction has already been handled."
          : (failure?.message ??
            (state === "WAITING" || state === "EXHAUSTED"
              ? "The previous import attempt was unsuccessful."
              : null)),
    };
  });
  return report;
}
