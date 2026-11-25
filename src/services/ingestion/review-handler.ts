import { importOneSafely, requiresSavedReview } from "./batch-import";

import type {
    BatchImportItemResult,
    BatchImportResult,
    ImportMessageInput,
    ImportMessageOptions,
    ImportResult,
    MessageImporter,
} from "./types";

/**
 * Separate saved records requiring review from
 * messages that have not yet been persisted.
 */
export function getBatchReviewItems(batch: BatchImportResult) {
  return {
    blocked: batch.results.filter(
      (item) => item.result.status === "REVIEW_REQUIRED",
    ),

    saved: batch.results.filter((item) => requiresSavedReview(item.result)),

    failed: batch.results.filter((item) => item.result.status === "FAILED"),
  };
}

/**
 * Preserve the original message and import metadata
 * while applying newly selected import options.
 */
export function createRetryInput(
  original: ImportMessageInput,
  overrides: ImportMessageOptions = {},
): ImportMessageInput {
  return {
    message: {
      ...original.message,
    },

    options: {
      ...original.options,
      ...overrides,
    },
  };
}

/**
 * Retry an unresolved or failed batch item.
 *
 * originalInputs must be the same ordered collection
 * used when producing the batch result.
 */
export async function retryBatchImportItem(
  originalInputs: readonly ImportMessageInput[],
  item: BatchImportItemResult,
  importer: MessageImporter,
  overrides: ImportMessageOptions = {},
): Promise<ImportResult> {
  if (
    item.result.status !== "REVIEW_REQUIRED" &&
    item.result.status !== "FAILED"
  ) {
    throw new Error("Only unresolved or failed imports can be retried.");
  }

  if (
    !Number.isInteger(item.index) ||
    item.index < 0 ||
    item.index >= originalInputs.length
  ) {
    throw new Error("The original import message is unavailable.");
  }

  const original = originalInputs[item.index];

  const input = createRetryInput(original, overrides);

  return importOneSafely(importer, input);
}

/**
 * Replace a previously unresolved result with
 * the outcome of its retry.
 *
 * The original report remains unchanged.
 */
export function applyBatchRetryResult(
  batch: BatchImportResult,
  index: number,
  result: ImportResult,
): BatchImportResult {
  const previous = batch.results.find((item) => item.index === index);

  if (!previous) {
    throw new Error("The batch item does not exist.");
  }

  if (
    previous.result.status !== "REVIEW_REQUIRED" &&
    previous.result.status !== "FAILED"
  ) {
    throw new Error("This batch item is already resolved.");
  }

  const results = batch.results.map((item) =>
    item.index === index ? { index, result } : item,
  );

  return {
    ...batch,

    results,

    imported: results.filter((item) => item.result.status === "IMPORTED")
      .length,

    duplicates: results.filter((item) => item.result.status === "DUPLICATE")
      .length,

    reviewRequired: results.filter(
      (item) => item.result.status === "REVIEW_REQUIRED",
    ).length,

    failed: results.filter((item) => item.result.status === "FAILED").length,

    importedNeedsReview: results.filter((item) =>
      requiresSavedReview(item.result),
    ).length,
  };
}
