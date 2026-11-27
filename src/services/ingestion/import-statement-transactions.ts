import type { DrizzleDatabase } from "../../db/client";
import type { BatchImportResult } from "./types";
import { importStatementTransaction } from "./import";
import {
  buildStatementInputs,
  runStatementBatch,
  type StatementAccountSelection,
  type StatementBatchItem,
  type StatementBatchOptions,
} from "./statement-batch";

export type { StatementAccountSelection, StatementBatchOptions } from "./statement-batch";

/** Only mapped transactions enter this function. Confirm wallet ownership before calling. */
export async function importStatementTransactions(
  db: DrizzleDatabase,
  items: readonly StatementBatchItem[],
  selection: StatementAccountSelection,
  options: StatementBatchOptions = {},
): Promise<BatchImportResult> {
  const inputs = buildStatementInputs(items, selection);
  return runStatementBatch(
    inputs,
    (input, now) => importStatementTransaction(db, input, now),
    options,
  );
}
