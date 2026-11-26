import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";

import * as schema from "../schema";

import { generateId } from "../../utils/id";

import { importTransactionMessage } from "../../services/ingestion/import";

import { importTransactionMessages } from "../../services/ingestion/import-messages";

import { parseTransactionMessage } from "../../parsers";

import { getBalanceSummary } from "../queries/balances";

import { getFinancialSummary } from "../queries/analytics";

import type { DrizzleDatabase } from "../client";

import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";
import migrations from "../../../drizzle/migrations";
import type {
    ImportMessageInput,
    ImportMessageOptions,
} from "../../services/ingestion/types";
import { seedCategories } from "../seed/categories";

const AS_OF = new Date("2026-11-25T12:00:00Z");

const PURCHASE =
  "TEST000001 Confirmed. " +
  "Ksh500.00 paid to Example Supermarket " +
  "on 23/11/26 at 10:00 AM. " +
  "New M-PESA balance is Ksh1,490.00. " +
  "Transaction cost, Ksh10.00.";

const INCOME =
  "TEST000002 Confirmed. " +
  "You have received Ksh1,000.00 " +
  "from Example Sender " +
  "on 23/11/26 at 10:01 AM. " +
  "New M-PESA balance is Ksh2,490.00. " +
  "Transaction cost, Ksh0.00.";

const TRANSFER =
  "TEST000003 Confirmed. " +
  "Ksh400.00 transferred to M-Shwari account " +
  "on 23/11/26 at 10:02 AM. " +
  "New M-PESA balance is Ksh2,090.00. " +
  "M-Shwari balance is Ksh400.00. " +
  "Transaction cost, Ksh0.00.";

// The borrowing notification intentionally shares
// a reference with the earlier purchase.
const FULIZA_BORROWING =
  "TEST000009 Confirmed. " +
  "Fuliza M-PESA amount is Ksh500.00. " +
  "Access Fee charged Ksh5.00. " +
  "Total Fuliza M-PESA outstanding amount is Ksh505.00 " +
  "due on 24/12/26. " +
  "Your available Fuliza M-PESA limit is Ksh995.00.";

const FULIZA_REPAYMENT =
  "TEST000004 Confirmed. " +
  "Ksh200.00 from your M-PESA has been used " +
  "to partially pay your outstanding Fuliza M-PESA. " +
  "Total Fuliza M-PESA outstanding amount is Ksh305.00. " +
  "Your available Fuliza M-PESA limit is Ksh1,195.00.";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function makeInput(
  content: string,
  options?: ImportMessageOptions,
  receivedAt?: Date,
): ImportMessageInput {
  return {
    message: {
      content,
      source: "PASTED_MESSAGE",
      receivedAt,
    },

    options,
  };
}

function getCounts(db: DrizzleDatabase) {
  return {
    accounts: db.select().from(schema.accounts).all().length,

    merchants: db.select().from(schema.merchants).all().length,

    imports: db.select().from(schema.importRecords).all().length,

    transactions: db.select().from(schema.transactions).all().length,

    observations: db.select().from(schema.creditFacilityObservations).all()
      .length,
  };
}

async function generateTestKey(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(32);

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function applyEncryptionKey(
  sqlite: SQLite.SQLiteDatabase,
  key: string,
): Promise<void> {
  assert(/^[a-f0-9]{64}$/.test(key), "Invalid test encryption key");

  await sqlite.execAsync(`PRAGMA key = "x'${key}'";`);
}

async function openEncryptedDatabase(
  name: string,
  key: string,
): Promise<SQLite.SQLiteDatabase> {
  const sqlite = await SQLite.openDatabaseAsync(name, {
    useNewConnection: true,
  });

  try {
    await applyEncryptionKey(sqlite, key);

    const cipher = await sqlite.getFirstAsync<{
      cipher_version: string;
    }>("PRAGMA cipher_version;");

    assert(cipher?.cipher_version, "SQLCipher is not available");

    // Force SQLite to access the database contents.
    await sqlite.getFirstAsync("SELECT count(*) FROM sqlite_master;");

    await sqlite.execAsync(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
    `);

    return sqlite;
  } catch (error) {
    await sqlite.closeAsync();
    throw error;
  }
}

async function testFinancialHistory(db: DrizzleDatabase, passed: string[]) {
  // 1. Import the newest transaction first.
  const transfer = await importTransactionMessage(db, makeInput(TRANSFER));

  assert(transfer.status === "IMPORTED", "Initial transfer import failed");

  assert(transfer.transactions.length === 2, "Expected two transfer entries");

  // 2. Import an older transaction.
  const purchase = await importTransactionMessage(db, makeInput(PURCHASE));

  assert(purchase.status === "IMPORTED", "Historical purchase import failed");

  // The older purchase must not overwrite
  // the newer M-Pesa reported balance.
  let summary = await getBalanceSummary(db, false, AS_OF);

  const walletBeforeIncome = summary.accounts.find(
    (item) => item.account.provider === "MPESA",
  );

  assert(
    walletBeforeIncome?.reportedBalance === 209000,
    "Historical import overwrote a newer balance",
  );

  passed.push("Out-of-order historical imports");

  // 3. Attempt two concurrent imports of the
  // same incoming payment.
  const incomeInput = makeInput(INCOME, {
    classificationOverride: "INCOME",
  });

  const concurrent = await Promise.all([
    importTransactionMessage(db, incomeInput),
    importTransactionMessage(db, incomeInput),
  ]);

  assert(
    concurrent.filter((item) => item.status === "IMPORTED").length === 1,
    "Expected exactly one committed income import",
  );

  assert(
    concurrent.filter((item) => item.status === "DUPLICATE").length === 1,
    "Expected exactly one duplicate",
  );

  const counts = getCounts(db);

  assert(
    counts.accounts === 2 &&
      counts.merchants === 1 &&
      counts.imports === 3 &&
      counts.transactions === 4 &&
      counts.observations === 0,
    "Unexpected records after concurrent imports",
  );

  passed.push("Concurrent duplicate prevention");

  // 4. Verify final financial balances.
  summary = await getBalanceSummary(db, false, AS_OF);

  const wallet = summary.accounts.find(
    (item) => item.account.provider === "MPESA",
  );

  const savings = summary.accounts.find(
    (item) => item.account.provider === "MSHWARI",
  );

  assert(wallet, "M-Pesa account not found");
  assert(savings, "M-Shwari account not found");

  assert(
    wallet.inferredOpeningBalance === 200000,
    "Incorrect inferred M-Pesa opening balance",
  );

  assert(wallet.effectiveBalance === 209000, "Incorrect M-Pesa balance");

  assert(savings.effectiveBalance === 40000, "Incorrect M-Shwari balance");

  assert(
    wallet.balanceDifference === 0 && savings.balanceDifference === 0,
    "Unexpected balance discrepancy",
  );

  assert(
    summary.totalAssets === 249000 && summary.netWorth === 249000,
    "Incorrect total financial position",
  );

  passed.push("Historical balance reconciliation");

  // 5. Verify income and expense analytics.
  const analytics = await getFinancialSummary(db, {
    startDate: new Date("2026-11-01T00:00:00+03:00"),

    endDate: new Date("2026-12-01T00:00:00+03:00"),
  });

  assert(analytics.income === 100000, "Incorrect income total");

  assert(analytics.grossExpenses === 50000, "Incorrect principal expenses");

  assert(analytics.fees === 1000, "Incorrect transaction fees");

  assert(analytics.expenses === 51000, "Incorrect total expenses");

  assert(
    analytics.transfersIn === 40000 && analytics.transfersOut === 40000,
    "Incorrect internal transfer totals",
  );

  assert(
    analytics.netIncome === 49000 && analytics.netCashFlow === 49000,
    "Incorrect net income or cash flow",
  );

  assert(analytics.transactionCount === 4, "Incorrect transaction count");

  passed.push("Financial analytics accuracy");

  // 6. Import a contradictory message
  // using an existing reference.
  const conflictingPurchase = PURCHASE.replace("Ksh500.00", "Ksh750.00");

  const conflict = await importTransactionMessage(
    db,
    makeInput(conflictingPurchase),
  );

  assert(
    conflict.status === "REVIEW_REQUIRED" &&
      conflict.reason === "REFERENCE_CONFLICT",
    "Reference conflict was not detected",
  );

  assert(
    JSON.stringify(getCounts(db)) === JSON.stringify(counts),
    "Reference conflict modified the database",
  );

  passed.push("Conflicting reference protection");

  return {
    walletId: wallet.account.id,
    savingsId: savings.account.id,
  };
}

async function testFulizaPersistence(
  db: DrizzleDatabase,
  walletId: string,
  passed: string[],
) {
  const before = getCounts(db);

  const borrowingInput = makeInput(
    FULIZA_BORROWING,

    {
      accountId: walletId,
    },

    new Date("2026-11-23T10:00:00+03:00"),
  );

  // Validate that the fixture matches our
  // supported Fuliza parser format.
  const parsedBorrowing = parseTransactionMessage(borrowingInput.message);

  assert(
    parsedBorrowing.success,
    "Fuliza borrowing fixture could not be parsed",
  );

  assert(
    parsedBorrowing.transaction.creditFacility?.outstandingAmount === 50500,
    "Fuliza borrowing fixture did not parse the expected debt",
  );

  // The reference already belongs to an ordinary
  // M-Pesa payment. The observation must coexist.
  const borrowing = await importTransactionMessage(db, borrowingInput);

  if (borrowing.status !== "IMPORTED") {
    console.log("Fuliza borrowing result:", JSON.stringify(borrowing, null, 2));

    throw new Error(
      `Fuliza borrowing import failed: ${JSON.stringify(borrowing)}`,
    );
  }

  assert(
    borrowing.transactions.length === 0 && borrowing.observations.length === 1,
    "Fuliza borrowing created unexpected wallet entries",
  );

  const observation = borrowing.observations[0];

  assert(
    observation.operation === "OVERDRAFT_BORROWING" &&
      observation.amount === 50000 &&
      observation.outstandingAmount === 50500 &&
      observation.walletAccountId === walletId,
    "Incorrect Fuliza borrowing observation",
  );

  const afterBorrowing = getCounts(db);

  assert(
    afterBorrowing.accounts === before.accounts + 1 &&
      afterBorrowing.imports === before.imports + 1 &&
      afterBorrowing.observations === before.observations + 1 &&
      afterBorrowing.transactions === before.transactions,
    "Unexpected database changes after borrowing",
  );

  passed.push("Fuliza persistence with shared payment reference");

  // Confirm an identical notification is skipped.
  const duplicate = await importTransactionMessage(db, borrowingInput);

  assert(duplicate.status === "DUPLICATE", "Fuliza duplicate was not detected");

  assert(
    JSON.stringify(getCounts(db)) === JSON.stringify(afterBorrowing),
    "Duplicate Fuliza import modified the database",
  );

  passed.push("Fuliza duplicate prevention");

  // 2. Import a partial repayment.
  const repaymentInput = makeInput(
    FULIZA_REPAYMENT,

    {
      accountId: walletId,
    },

    new Date("2026-11-24T10:00:00+03:00"),
  );

  const parsedRepayment = parseTransactionMessage(repaymentInput.message);

  assert(
    parsedRepayment.success,
    "Fuliza repayment fixture could not be parsed",
  );

  assert(
    parsedRepayment.transaction.creditFacility?.outstandingAmount === 30500,
    "Fuliza repayment fixture did not parse the expected debt",
  );

  const repayment = await importTransactionMessage(db, repaymentInput);

  assert(repayment.status === "IMPORTED", "Fuliza repayment import failed");

  assert(
    repayment.transactions.length === 0 && repayment.observations.length === 1,
    "Unexpected repayment financial entries",
  );

  const repaymentObservation = repayment.observations[0];

  assert(
    repaymentObservation.operation === "OVERDRAFT_REPAYMENT" &&
      repaymentObservation.amount === 20000 &&
      repaymentObservation.outstandingAmount === 30500,
    "Incorrect Fuliza repayment observation",
  );

  assert(
    repaymentObservation.accountId === observation.accountId,
    "Repayment was assigned to a different facility",
  );

  passed.push("Fuliza repayment persistence");

  // 3. Verify liability-aware financial position.
  const summary = await getBalanceSummary(db, false, AS_OF);

  const liability = summary.accounts.find(
    (item) => item.account.provider === "FULIZA",
  );

  assert(
    liability?.effectiveBalance === -30500,
    "Incorrect effective Fuliza debt",
  );

  assert(
    summary.totalAssets === 249000 &&
      summary.totalLiabilities === 30500 &&
      summary.netWorth === 218500,
    "Incorrect liability-aware financial position",
  );

  assert(
    summary.isProvisional,
    "Unreconciled Fuliza events must remain provisional",
  );

  // Fuliza notifications should not introduce
  // fictitious entries into our wallet ledger.
  assert(
    getCounts(db).transactions === before.transactions,
    "Fuliza events changed the wallet ledger",
  );

  passed.push("Liability-aware net worth");

  return {
    facilityId: observation.accountId,
  };
}

async function testBatchCancellation(
  db: DrizzleDatabase,
  walletId: string,
  passed: string[],
) {
  const before = getCounts(db);

  const firstMessage =
    "TEST000005 Confirmed. " +
    "Ksh100.00 paid to Example Supermarket " +
    "on 23/11/26 at 10:03 AM. " +
    "New M-PESA balance is Ksh1,990.00. " +
    "Transaction cost, Ksh0.00.";

  const secondMessage =
    "TEST000006 Confirmed. " +
    "Ksh100.00 paid to Example Supermarket " +
    "on 23/11/26 at 10:04 AM. " +
    "New M-PESA balance is Ksh1,890.00. " +
    "Transaction cost, Ksh0.00.";

  const controller = new AbortController();

  const batch = await importTransactionMessages(
    db,
    [
      makeInput(firstMessage, {
        accountId: walletId,
      }),

      makeInput(secondMessage, {
        accountId: walletId,
      }),
    ],

    {
      signal: controller.signal,

      onProgress: (progress) => {
        if (progress.processed === 1) {
          controller.abort();
        }
      },
    },
  );

  assert(
    batch.status === "CANCELLED" &&
      batch.processed === 1 &&
      batch.remaining === 1 &&
      batch.imported === 1,
    "Batch cancellation did not behave as expected",
  );

  const after = getCounts(db);

  assert(
    after.imports === before.imports + 1 &&
      after.transactions === before.transactions + 1,
    "Cancellation lost committed records or saved extra records",
  );

  // Reimport the committed message.
  const duplicate = await importTransactionMessage(
    db,
    makeInput(firstMessage, {
      accountId: walletId,
    }),
  );

  assert(
    duplicate.status === "DUPLICATE",
    "Committed message was lost after cancellation",
  );

  passed.push("Batch cancellation preserves committed imports");
}

async function testAccountOwnership(
  db: DrizzleDatabase,
  walletId: string,
  facilityId: string,
  passed: string[],
) {
  // Create a second M-Pesa account to simulate
  // someone who tracks multiple wallets.
  const secondAccountId = generateId();

  db.insert(schema.accounts)
    .values({
      id: secondAccountId,
      name: "Second M-Pesa Wallet",
      provider: "MPESA",
      type: "MOBILE_MONEY",
      currency: "KES",

      openingBalance: 0,
      openingBalanceIsKnown: false,
      openingBalanceAt: null,

      isArchived: false,
    })
    .run();

  const before = getCounts(db);

  const newMessage =
    "TEST000007 Confirmed. " +
    "Ksh100.00 paid to Example Supermarket " +
    "on 23/11/26 at 10:05 AM. " +
    "New M-PESA balance is Ksh1,890.00. " +
    "Transaction cost, Ksh0.00.";

  // 1. An ordinary SMS cannot distinguish
  // between the two wallets automatically.
  const ambiguous = await importTransactionMessage(db, makeInput(newMessage));

  assert(
    ambiguous.status === "REVIEW_REQUIRED" &&
      ambiguous.reason === "AMBIGUOUS_ACCOUNT",
    "Multiple wallets did not require account selection",
  );

  assert(
    ambiguous.candidateAccounts?.length === 2,
    "Incorrect candidate account list",
  );

  passed.push("Ambiguous account protection");

  // 2. Attempt to associate a previously imported
  // message with the wrong financial account.
  const reassignment = await importTransactionMessage(
    db,
    makeInput(PURCHASE, {
      accountId: secondAccountId,
    }),
  );

  assert(
    reassignment.status === "REVIEW_REQUIRED" &&
      reassignment.reason === "FINGERPRINT_CONFLICT",
    "Previously imported message was assigned to another wallet",
  );

  passed.push("Fingerprint account ownership protection");

  // 3. Attempt to associate the existing Fuliza
  // facility with the other wallet.
  const wrongFacility = await importTransactionMessage(
    db,

    makeInput(
      FULIZA_BORROWING.replace("TEST000009", "TEST000008"),

      {
        accountId: secondAccountId,
        relatedAccountId: facilityId,
      },
    ),
  );

  assert(
    wrongFacility.status === "FAILED" &&
      wrongFacility.code === "INVALID_ACCOUNT",
    "Fuliza facility ownership validation failed",
  );

  assert(
    JSON.stringify(getCounts(db)) === JSON.stringify(before),
    "Rejected account imports modified the database",
  );

  passed.push("Fuliza wallet ownership protection");

  // 4. Resolve the previously ambiguous message.
  const resolved = await importTransactionMessage(
    db,
    makeInput(newMessage, {
      accountId: walletId,
      allowAccountCreation: false,
    }),
  );

  assert(
    resolved.status === "IMPORTED" &&
      resolved.transactions.length === 1 &&
      resolved.transactions[0].accountId === walletId,
    "Explicit account selection failed",
  );

  passed.push("Explicit account resolution");
}

async function testIncorrectEncryptionKey(
  name: string,
  correctKey: string,
): Promise<void> {
  // Guarantee that the test key differs
  // from the correct encryption key.
  const incorrectKey =
    (correctKey[0] === "0" ? "1" : "0") + correctKey.slice(1);

  const sqlite = await SQLite.openDatabaseAsync(name, {
    useNewConnection: true,
  });

  let rejected = false;

  try {
    await applyEncryptionKey(sqlite, incorrectKey);

    try {
      // SQLCipher generally detects an incorrect
      // key when the first database page is read.
      await sqlite.getFirstAsync("SELECT count(*) FROM sqlite_master;");
    } catch {
      rejected = true;
    }
  } finally {
    await sqlite.closeAsync();
  }

  assert(
    rejected,
    "SECURITY FAILURE: Database was readable using an incorrect encryption key",
  );
}

async function verifyDatabaseIntegrity(
  sqlite: SQLite.SQLiteDatabase,
): Promise<void> {
  const foreignKeys = await sqlite.getFirstAsync<{
    foreign_keys: number;
  }>("PRAGMA foreign_keys;");

  assert(
    foreignKeys?.foreign_keys === 1,
    "Foreign key enforcement is disabled",
  );

  const violations = await sqlite.getAllAsync("PRAGMA foreign_key_check;");

  assert(violations.length === 0, "Foreign key violations detected");

  const integrity = await sqlite.getAllAsync<{
    integrity_check: string;
  }>("PRAGMA integrity_check;");

  assert(
    integrity.length === 1 && integrity[0].integrity_check === "ok",
    "SQLite integrity check failed",
  );
}

export async function runIngestionEndToEndTest() {
  if (!__DEV__) {
    throw new Error("Development-only diagnostic");
  }

  // Always use a unique diagnostic database.
  // Never use pesaflow.db here.
  const databaseName = `pesaflow-e2e-${generateId()}.db`;

  const key = await generateTestKey();

  const passed: string[] = [];

  let sqlite: SQLite.SQLiteDatabase | null = null;

  try {
    // 1. Initialize the encrypted test database.
    sqlite = await openEncryptedDatabase(databaseName, key);

    const db = drizzle(sqlite, { schema });

    await sqlite.execAsync("PRAGMA foreign_keys = OFF;");

    try {
      await migrate(db, migrations);
    } finally {
      await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    }

    await seedCategories(db);

    await verifyDatabaseIntegrity(sqlite);

    passed.push("Encrypted database initialization and migrations");

    // 2. Verify financial history and analytics.
    const { walletId } = await testFinancialHistory(db, passed);

    // 3. Verify Fuliza observations and debt.
    const { facilityId } = await testFulizaPersistence(db, walletId, passed);

    // 4. Verify cooperative cancellation.
    await testBatchCancellation(db, walletId, passed);

    // 5. Verify multi-account ownership.
    await testAccountOwnership(db, walletId, facilityId, passed);

    await verifyDatabaseIntegrity(sqlite);

    passed.push("Database integrity before reopening");

    // 6. Capture the expected persisted state.
    const expectedCounts = getCounts(db);

    const expectedBalances = await getBalanceSummary(db, false, AS_OF);

    assert(
      expectedCounts.accounts === 4 &&
        expectedCounts.merchants === 1 &&
        expectedCounts.imports === 7 &&
        expectedCounts.transactions === 6 &&
        expectedCounts.observations === 2,
      "Unexpected final record counts",
    );

    // 7. Close the database.
    await sqlite.closeAsync();
    sqlite = null;

    // 8. Verify that the incorrect key cannot
    // read the persisted database.
    await testIncorrectEncryptionKey(databaseName, key);

    passed.push("SQLCipher rejects an incorrect encryption key");

    // 9. Reopen using the correct key.
    sqlite = await openEncryptedDatabase(databaseName, key);

    const reopenedDb = drizzle(sqlite, { schema });

    // Running our migrations again must not
    // destroy or duplicate existing records.
    await sqlite.execAsync("PRAGMA foreign_keys = OFF;");

    try {
      await migrate(reopenedDb, migrations);
    } finally {
      await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    }

    const actualCounts = getCounts(reopenedDb);

    assert(
      JSON.stringify(actualCounts) === JSON.stringify(expectedCounts),
      "Persisted records changed after reopening",
    );

    passed.push("Database reopening preserves financial records");

    // 10. Verify balance persistence.
    const actualBalances = await getBalanceSummary(reopenedDb, false, AS_OF);

    assert(
      actualBalances.knownAssets === expectedBalances.knownAssets &&
        actualBalances.knownLiabilities === expectedBalances.knownLiabilities &&
        actualBalances.netWorth === expectedBalances.netWorth &&
        actualBalances.unknownAccountCount ===
          expectedBalances.unknownAccountCount,
      "Financial position changed after reopening",
    );

    passed.push("Financial position preserved after reopening");

    // 11. Verify deduplication survives reopening.
    const duplicate = await importTransactionMessage(
      reopenedDb,
      makeInput(PURCHASE, {
        accountId: walletId,
      }),
    );

    assert(
      duplicate.status === "DUPLICATE",
      "Duplicate detection failed after reopening",
    );

    assert(
      JSON.stringify(getCounts(reopenedDb)) === JSON.stringify(expectedCounts),
      "Duplicate import changed reopened database",
    );

    passed.push("Duplicate protection survives database reopening");

    // 12. Perform final database checks.
    await verifyDatabaseIntegrity(sqlite);

    passed.push("Final database integrity");

    return {
      success: true,

      passed,
      passedCount: passed.length,

      counts: actualCounts,

      financialPosition: {
        knownAssets: actualBalances.knownAssets,
        knownLiabilities: actualBalances.knownLiabilities,

        netWorth: actualBalances.netWorth,

        unknownAccountCount: actualBalances.unknownAccountCount,

        isProvisional: actualBalances.isProvisional,
      },
    };
  } finally {
    // Always close and remove the temporary
    // database, even when an assertion fails.
    try {
      if (sqlite) {
        await sqlite.closeAsync();
      }
    } finally {
      await SQLite.deleteDatabaseAsync(databaseName);
    }
  }
}
