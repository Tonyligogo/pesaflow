import type {
    BatchImportItemResult,
    BatchImportOptions,
    BatchImportProgress,
    BatchImportResult,
    ImportMessageInput,
    ImportResult,
    MessageImporter,
} from "./types";

/**
 * Determine whether a successfully imported message
 * contains persisted records requiring review.
 */
export function requiresSavedReview(result: ImportResult): boolean {
  return (
    result.status === "IMPORTED" &&
    (result.transactions.some((transaction) => transaction.needsReview) ||
      result.observations.some((observation) => observation.needsReview))
  );
}

/**
 * Protect batch processing against unexpected
 * exceptions from an individual importer.
 */
export async function importOneSafely(
  importer: MessageImporter,
  input: ImportMessageInput,
): Promise<ImportResult> {
  try {
    return await importer(input);
  } catch {
    return {
      status: "FAILED",
      code: "IMPORT_FAILED",
      message: "An unexpected error occurred while processing this message.",
    };
  }
}

/**
 * Give the JavaScript event loop an opportunity
 * to process UI updates and cancellation requests.
 */
function yieldToHost(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Process messages sequentially.
 *
 * The supplied importer is responsible for
 * atomic persistence of each individual message.
 */
export async function runBatchImport(
  inputs: readonly ImportMessageInput[],
  importer: MessageImporter,
  options: BatchImportOptions = {},
): Promise<BatchImportResult> {
  const results: BatchImportItemResult[] = [];

  const total = inputs.length;

  let imported = 0;
  let duplicates = 0;
  let reviewRequired = 0;
  let failed = 0;
  let importedNeedsReview = 0;

  function getProgress(): BatchImportProgress {
    return {
      total,

      processed: results.length,
      remaining: total - results.length,

      imported,
      duplicates,
      reviewRequired,
      failed,
      importedNeedsReview,
    };
  }

  function notifyProgress(): void {
    try {
      options.onProgress?.(getProgress());
    } catch {
      // A UI callback must not interrupt financial
      // processing or invalidate a committed import.
    }
  }

  // Report the initial state.
  notifyProgress();

  for (let index = 0; index < total; index++) {
    // Cancel before starting another import.
    if (options.signal?.aborted) {
      break;
    }

    const result = await importOneSafely(importer, inputs[index]);

    results.push({
      index,
      result,
    });

    switch (result.status) {
      case "IMPORTED":
        imported++;

        if (requiresSavedReview(result)) {
          importedNeedsReview++;
        }
        break;

      case "DUPLICATE":
        duplicates++;
        break;

      case "REVIEW_REQUIRED":
        reviewRequired++;
        break;

      case "FAILED":
        failed++;
        break;
    }

    notifyProgress();

    // Cancellation is cooperative: the current
    // message finishes before we stop.
    if (index + 1 < total && !options.signal?.aborted) {
      await yieldToHost();
    }
  }

  return {
    ...getProgress(),

    status: results.length === total ? "COMPLETED" : "CANCELLED",

    results,
  };
}
