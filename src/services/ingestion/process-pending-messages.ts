import {
    getPendingMessages,
    removePendingMessage,
    type PendingMessage,
} from "../../../modules/pesaflow-shortcuts";

import type { DrizzleDatabase } from "../../db/client";

import { importTransactionMessage } from "./import";

import type { ImportResult } from "./types";

export interface PendingImportIssue {
  message: PendingMessage;

  status: "FAILED" | "REVIEW_REQUIRED" | "ACKNOWLEDGEMENT_FAILED";

  reason: string;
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
}

export async function processPendingMessages(
  db: DrizzleDatabase,
  canContinue: () => boolean = () => true,
): Promise<PendingImportReport> {
  const pending = await getPendingMessages();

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
  };

  for (const item of pending.messages) {
    // Stop starting new imports if the app
    // is no longer active.
    if (!canContinue()) {
      break;
    }

    report.processed++;

    // Never import fictional diagnostic messages
    // into the actual financial database.
    if (item.content.startsWith("PESAFLOW-TEST")) {
      report.diagnosticSkipped++;
      continue;
    }

    const capturedAt = new Date(item.capturedAt);

    let result: ImportResult;

    try {
      result = await importTransactionMessage(db, {
        message: {
          content: item.content,

          source: "SMS",

          sourceIdentifier: item.id,

          receivedAt: Number.isNaN(capturedAt.getTime())
            ? undefined
            : capturedAt,
        },

        options: {
          provider: "MPESA",
          allowAccountCreation: true,
        },
      });
    } catch {
      report.failed++;

      report.issues.push({
        message: item,
        status: "FAILED",
        reason: "An unexpected import error occurred.",
      });

      continue;
    }

    switch (result.status) {
      case "IMPORTED":
      case "DUPLICATE": {
        if (result.status === "IMPORTED") {
          report.imported++;
        } else {
          report.duplicates++;
        }

        // Only acknowledge the native message
        // after persistence or duplicate detection.
        try {
          await removePendingMessage(item.id);
        } catch {
          report.acknowledgementFailed++;

          report.issues.push({
            message: item,
            status: "ACKNOWLEDGEMENT_FAILED",
            reason:
              "The message was handled but could not be removed from the queue.",
          });
        }

        break;
      }

      case "REVIEW_REQUIRED": {
        report.reviewRequired++;

        report.issues.push({
          message: item,
          status: "REVIEW_REQUIRED",
          reason: result.message,
        });

        break;
      }

      case "FAILED": {
        report.failed++;

        report.issues.push({
          message: item,
          status: "FAILED",
          reason: result.message,
        });

        break;
      }
    }
  }

  report.deferred = report.total - report.processed;

  return report;
}
