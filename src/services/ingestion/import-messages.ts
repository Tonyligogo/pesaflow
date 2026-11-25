import type { DrizzleDatabase } from "../../db/client";

import { importTransactionMessage } from "./import";

import { runBatchImport } from "./batch-import";

import { retryBatchImportItem } from "./review-handler";

import type {
    BatchImportItemResult,
    BatchImportOptions,
    BatchImportResult,
    ImportMessageInput,
    ImportMessageOptions,
    ImportResult,
} from "./types";

/**
 * Import multiple transaction messages into the
 * encrypted local database.
 */
export function importTransactionMessages(
  db: DrizzleDatabase,
  inputs: readonly ImportMessageInput[],
  options: BatchImportOptions = {},
): Promise<BatchImportResult> {
  return runBatchImport(
    inputs,

    (input) => importTransactionMessage(db, input),

    options,
  );
}

/**
 * Retry one previously unresolved or failed message.
 */
export function retryTransactionMessage(
  db: DrizzleDatabase,
  originalInputs: readonly ImportMessageInput[],
  item: BatchImportItemResult,
  overrides: ImportMessageOptions = {},
): Promise<ImportResult> {
  return retryBatchImportItem(
    originalInputs,

    item,

    (input) => importTransactionMessage(db, input),

    overrides,
  );
}
