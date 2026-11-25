import * as SQLite from "expo-sqlite";

import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";

import * as schema from "../schema";

import migrations from "../../../drizzle/migrations";

import { seedCategories } from "../seed/categories";

import { importTransactionMessage } from "../../services/ingestion/import";

import { persistParsedImport } from "../../services/ingestion/persistence";

import { parseTransactionMessage } from "../../parsers";

import { getBalanceSummary } from "../queries/balances";

import { generateId } from "../../utils/id";

import {
  applyBatchRetryResult,
  importTransactionMessages,
  retryTransactionMessage,
} from "@/services/ingestion";
import type { ImportMessageInput } from "../../services/ingestion/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

const PURCHASE_MESSAGE =
  "TEST000001 Confirmed. " +
  "Ksh500.00 paid to Example Supermarket " +
  "on 23/11/26 at 2:46 PM. " +
  "New M-PESA balance is Ksh1,000.00. " +
  "Transaction cost, Ksh0.00.";

const TRANSFER_MESSAGE =
  "TEST000002 Confirmed. " +
  "Ksh450.00 transferred to M-Shwari account " +
  "on 23/11/26 at 2:47 PM. " +
  "New M-PESA balance is Ksh550.00. " +
  "M-Shwari balance is Ksh450.00. " +
  "Transaction cost, Ksh0.00.";

export async function runIngestionSmokeTest() {
  if (!__DEV__) {
    throw new Error("Development-only diagnostic");
  }

  const sqlite = await SQLite.openDatabaseAsync(":memory:", {
    useNewConnection: true,
  });

  try {
    // This is an isolated, ephemeral test database.
    // It never opens the real PesaFlow database.
    const db = drizzle(sqlite, { schema });

    await sqlite.execAsync("PRAGMA foreign_keys = OFF;");

    try {
      await migrate(db, migrations);
    } finally {
      await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    }

    await seedCategories(db);

    const passed: string[] = [];

    function getCounts() {
      return {
        accounts: db.select().from(schema.accounts).all().length,

        merchants: db.select().from(schema.merchants).all().length,

        imports: db.select().from(schema.importRecords).all().length,

        transactions: db.select().from(schema.transactions).all().length,

        observations: db.select().from(schema.creditFacilityObservations).all()
          .length,
      };
    }

    // 1. First ordinary transaction.
    const first = await importTransactionMessage(db, {
      message: {
        content: PURCHASE_MESSAGE,
        source: "PASTED_MESSAGE",
      },
    });

    assert(first.status === "IMPORTED", `First import failed: ${first.status}`);

    assert(
      first.transactions.length === 1,
      "Expected one ordinary transaction",
    );

    const initial = getCounts();

    assert(initial.accounts === 1, "Expected one account");
    assert(initial.merchants === 1, "Expected one merchant");
    assert(initial.imports === 1, "Expected one import");
    assert(initial.transactions === 1, "Expected one transaction");

    passed.push("Ordinary transaction and automatic account creation");

    // 2. Import the same message from another channel.
    const duplicate = await importTransactionMessage(db, {
      message: {
        content: PURCHASE_MESSAGE.replace("Confirmed. ", "Confirmed.\n\n"),

        source: "SHARED_MESSAGE",
      },
    });

    assert(duplicate.status === "DUPLICATE", "Expected duplicate detection");

    assert(
      JSON.stringify(getCounts()) === JSON.stringify(initial),
      "Duplicate import changed the database",
    );

    passed.push("Cross-channel duplicate detection");

    // 3. Prepare a transfer for the rollback test.
    const transferInput: ImportMessageInput = {
      message: {
        content: TRANSFER_MESSAGE,
        source: "PASTED_MESSAGE",
      },
    };

    const parsed = parseTransactionMessage(transferInput.message);

    assert(parsed.success, "Transfer fixture could not be parsed");

    assert(
      parsed.transaction.relatedAccount?.provider === "MSHWARI",
      "Expected an M-Shwari transfer",
    );

    let idCalls = 0;
    let rollbackTriggered = false;

    // 4. Simulate failure while creating the
    // second transfer entry.
    try {
      persistParsedImport(
        db,
        {
          input: transferInput,
          parsed: parsed.transaction,

          // Test-only fingerprint.
          fingerprint: "b".repeat(64),
        },
        () => {
          idCalls++;

          if (idCalls === 5) {
            throw new Error("SIMULATED_PERSISTENCE_FAILURE");
          }

          return generateId();
        },
      );
    } catch (error) {
      rollbackTriggered =
        error instanceof Error &&
        error.message === "SIMULATED_PERSISTENCE_FAILURE";
    }

    assert(rollbackTriggered, "Expected the simulated failure");

    assert(
      JSON.stringify(getCounts()) === JSON.stringify(initial),
      "Rollback left partial records in SQLite",
    );

    passed.push("Atomic rollback of partially inserted transfer");

    // 5. Import the same transfer successfully.
    const transfer = await importTransactionMessage(db, transferInput);

    assert(
      transfer.status === "IMPORTED",
      `Transfer import failed: ${transfer.status}`,
    );

    assert(transfer.transactions.length === 2, "Expected two transfer entries");

    const [primary, related] = transfer.transactions;

    assert(
      primary.transferGroupId !== null &&
        primary.transferGroupId === related.transferGroupId,
      "Transfer group IDs do not match",
    );

    assert(
      primary.importRecordId === related.importRecordId,
      "Transfer import IDs do not match",
    );

    const finalCounts = getCounts();

    assert(
      finalCounts.accounts === 2 &&
        finalCounts.imports === 2 &&
        finalCounts.transactions === 3,
      "Unexpected final database counts",
    );

    passed.push("Successful paired transfer persistence");

    // 6. Verify our Phase 5.8 balance engine.
    const summary = await getBalanceSummary(
      db,
      false,
      new Date("2026-11-25T12:00:00Z"),
    );

    assert(summary.totalAssets === 100000, "Unexpected total asset balance");

    assert(summary.netWorth === 100000, "Unexpected net worth");

    passed.push("Balance projection from persisted entries");

    // 7. Verify foreign key integrity.
    const foreignKeys = await sqlite.getFirstAsync<{
      foreign_keys: number;
    }>("PRAGMA foreign_keys;");

    assert(
      foreignKeys?.foreign_keys === 1,
      "Foreign key enforcement is disabled",
    );

    const violations = await sqlite.getAllAsync("PRAGMA foreign_key_check;");

    assert(violations.length === 0, "Foreign key violations detected");

    passed.push("Database foreign key integrity");

    // 8. Verify mixed batch import outcomes.
    const newPurchaseMessage = PURCHASE_MESSAGE.replace(
      "TEST000001",
      "TEST000003",
    )
      .replace("2:46 PM", "2:48 PM")
      .replace("Ksh1,000.00", "Ksh50.00");

    const ziidiMessage =
      "TEST000004 Confirmed. " +
      "Ksh20.00 sent to ZIIDI " +
      "on 23/11/26 at 2:49 PM. " +
      "New M-PESA balance is Ksh30.00. " +
      "Transaction cost, Ksh0.00.";

    const batchInputs: ImportMessageInput[] = [
      {
        message: {
          content: PURCHASE_MESSAGE,
          source: "SHARED_MESSAGE",
        },
      },
      {
        message: {
          content: newPurchaseMessage,
          source: "PASTED_MESSAGE",
        },
      },
      {
        message: {
          content: "An unsupported test message.",
          source: "SMS",
        },
      },
      {
        message: {
          content: ziidiMessage,
          source: "PASTED_MESSAGE",
        },

        options: {
          allowAccountCreation: false,
        },
      },
      {
        message: {
          content: TRANSFER_MESSAGE,
          source: "PASTED_MESSAGE",
        },
      },
    ];

    const batch = await importTransactionMessages(db, batchInputs);

    assert(batch.status === "COMPLETED", "Batch did not complete");

    assert(
      batch.processed === 5 &&
        batch.imported === 1 &&
        batch.duplicates === 2 &&
        batch.reviewRequired === 1 &&
        batch.failed === 1,
      "Unexpected batch import results",
    );

    const batchCounts = getCounts();

    assert(
      batchCounts.accounts === 2 &&
        batchCounts.merchants === 1 &&
        batchCounts.imports === 3 &&
        batchCounts.transactions === 4,
      "Unexpected records after batch processing",
    );

    passed.push("Mixed batch import outcomes");

    // 9. Retry the blocked Ziidi transfer.
    const blockedItem = batch.results.find(
      (item) => item.result.status === "REVIEW_REQUIRED",
    );

    assert(blockedItem, "Expected a blocked Ziidi import");

    const retry = await retryTransactionMessage(
      db,
      batchInputs,
      blockedItem,

      {
        allowAccountCreation: true,
      },
    );

    assert(retry.status === "IMPORTED", `Retry failed: ${retry.status}`);

    assert(
      retry.transactions.length === 2,
      "Expected two Ziidi transfer entries",
    );

    const updatedBatch = applyBatchRetryResult(batch, blockedItem.index, retry);

    assert(
      updatedBatch.imported === 2 &&
        updatedBatch.reviewRequired === 0 &&
        updatedBatch.duplicates === 2 &&
        updatedBatch.failed === 1,
      "Unexpected retry report",
    );

    passed.push("Successful review resolution and retry");

    // 10. Confirm that the unknown Ziidi balance
    // is not treated as zero.
    const latestSummary = await getBalanceSummary(
      db,
      false,
      new Date("2026-11-25T12:00:00Z"),
    );

    assert(
      latestSummary.unknownAccountCount === 1 &&
        latestSummary.netWorth === null &&
        latestSummary.knownAssets === 48000,
      "Unexpected balance after Ziidi import",
    );

    passed.push("Unknown investment balance preservation");

    const latestViolations = await sqlite.getAllAsync(
      "PRAGMA foreign_key_check;",
    );

    assert(
      latestViolations.length === 0,
      "Foreign key violations after batch import",
    );

    return {
      success: true,
      passed,

      counts: getCounts(),

      totalAssets: latestSummary.totalAssets,
      knownAssets: latestSummary.knownAssets,
      netWorth: latestSummary.netWorth,

      batch: {
        processed: updatedBatch.processed,
        imported: updatedBatch.imported,
        duplicates: updatedBatch.duplicates,
        reviewRequired: updatedBatch.reviewRequired,
        failed: updatedBatch.failed,
      },
    };
  } finally {
    await sqlite.closeAsync();
  }
}
