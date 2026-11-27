import type {
  BatchImportOptions,
  BatchImportProgress,
  BatchImportResult,
  BatchImportItemResult,
  ImportStatementInput,
  ImportResult,
} from "./types";

export interface StatementAccountSelection {
  accountId: string;
  mShwariAccountId?: string;
  ziidiAccountId?: string;
}

// MappedStatementItem satisfies this structural type. No parser dependency.
export type StatementBatchItem = Pick<ImportStatementInput, "transaction">;

export interface StatementBatchOptions extends BatchImportOptions {
  now?: Date;
}

export type StatementImporter = (
  input: ImportStatementInput,
  now: Date,
) => Promise<ImportResult>;

export function buildStatementInputs(
  items: readonly StatementBatchItem[],
  selection: StatementAccountSelection,
): ImportStatementInput[] {
  if (!selection.accountId.trim()) {
    throw new Error("Select the M-Pesa wallet for this statement.");
  }

  return items.map(({ transaction }) => {
    const provider = transaction.relatedAccount?.provider;
    const relatedAccountId = provider === "MSHWARI"
      ? selection.mShwariAccountId
      : provider === "ZIIDI"
        ? selection.ziidiAccountId
        : undefined;

    return {
      transaction,
      options: {
        accountId: selection.accountId,
        ...(relatedAccountId?.trim() ? { relatedAccountId } : {}),
      },
    };
  });
}

function snapshotInput(input: ImportStatementInput): ImportStatementInput {
  const transaction = input.transaction;
  return {
    options: { ...input.options },
    transaction: {
      ...transaction,
      transactedAt: new Date(transaction.transactedAt.getTime()),
      warnings: [...transaction.warnings],
      ...(transaction.relatedAccount
        ? { relatedAccount: { ...transaction.relatedAccount } }
        : {}),
      ...(transaction.creditFacility
        ? { creditFacility: { ...transaction.creditFacility } }
        : {}),
    },
  };
}

/** Sequential, cancellable, source-independent runner. No database or native imports. */
export async function runStatementBatch(
  inputs: readonly ImportStatementInput[],
  importOne: StatementImporter,
  options: StatementBatchOptions = {},
): Promise<BatchImportResult> {
  const timestamp = (options.now ?? new Date()).getTime();
  if (!Number.isFinite(timestamp)) {
    throw new Error("Invalid statement import date.");
  }
  const snapshot = inputs.map(snapshotInput);
  const progress: BatchImportProgress = {
    total: snapshot.length,
    processed: 0,
    remaining: snapshot.length,
    imported: 0,
    duplicates: 0,
    reviewRequired: 0,
    failed: 0,
    importedNeedsReview: 0,
  };
  const results: BatchImportItemResult[] = [];

  function notify() {
    // A faulty progress observer must not interrupt persistence.
    try { options.onProgress?.({ ...progress }); } catch { /* ignore observer error */ }
  }

  notify();
  for (let index = 0; index < snapshot.length; index++) {
    if (options.signal?.aborted) break;

    let result: ImportResult;
    try {
      result = await importOne(snapshot[index], new Date(timestamp));
    } catch {
      result = {
        status: "FAILED",
        code: "IMPORT_FAILED",
        message: "The statement transaction could not be processed. Retry the import.",
      };
    }

    results.push({ index, result });
    switch (result.status) {
      case "IMPORTED":
        progress.imported++;
        if (result.transactions.some(t => t.needsReview) ||
            result.observations.some(o => o.needsReview)) {
          progress.importedNeedsReview++;
        }
        break;
      case "DUPLICATE": progress.duplicates++; break;
      case "REVIEW_REQUIRED": progress.reviewRequired++; break;
      case "FAILED": progress.failed++; break;
    }
    progress.processed++;
    progress.remaining = progress.total - progress.processed;
    notify();

    // Yield so React Native can render progress and receive a cancel tap.
    if (progress.remaining > 0 && !options.signal?.aborted) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  }

  return {
    ...progress,
    status: progress.remaining === 0 ? "COMPLETED" : "CANCELLED",
    results,
  };
}
