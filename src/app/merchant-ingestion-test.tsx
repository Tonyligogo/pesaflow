import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";
import * as Crypto from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { useRef, useState } from "react";
import { Button, ScrollView, Text, View } from "react-native";

import migrations from "../../drizzle/migrations";
import type { DrizzleDatabase } from "../db/client";
import * as schema from "../db/schema";
import { seedCategories } from "../db/seed/categories";
import { parseTransactionMessage } from "../parsers";
import { classifyImport } from "../services/ingestion/classify-import";
import { createMessageFingerprint } from "../services/ingestion/fingerprint";
import { importTransactionMessage } from "../services/ingestion/import";
import { getMerchantIdentity } from "../services/ingestion/merchant-resolver";
import { persistParsedImport } from "../services/ingestion/persistence";
import type {
  ImportMessageInput,
  ImportResult,
} from "../services/ingestion/types";
import { canRememberMerchantCategory } from "../services/transactions/merchant-preference-policy";

// Temporary local development fixture. Remove this route before distribution.
const MESSAGE =
  "UL12G46PVS Confirmed. Ksh1,500.00 sent to ATTIC WIFI & NETWORK SYSTEMS for account ATKE00191 on 1/12/26 at 8:47 AM New M-PESA balance is Ksh269.88. Transaction cost, Ksh15.00.Amount you can transact within the day is 498,140.00. See all your balances now https://saf.cx/kWQpy...";
const REFERENCE = "UL12G46PVS";
const MERCHANT_NAME = "ATTIC WIFI & NETWORK SYSTEMS";
const NORMALIZED_NAME = "attic wifi & network systems";
const WALLET_ID = "merchant-test-wallet";
const { accounts, merchants, transactions, importRecords } = schema;

type Check = { stage: string; passed: boolean; details: unknown };
type RecordCheck = (stage: string, passed: boolean, details: unknown) => void;

function input(): ImportMessageInput {
  return {
    message: { source: "SMS", content: MESSAGE },
    options: { provider: "MPESA", allowAccountCreation: true },
  };
}

// Never use getDatabase() or the production database initializer here.
// Each run creates a separate in-memory connection with real migrations.
async function withScratch<T>(
  run: (db: DrizzleDatabase) => Promise<T>,
): Promise<T> {
  if (!__DEV__) throw new Error("Development-only test");
  const sqlite = await openDatabaseAsync(":memory:", {
    useNewConnection: true,
  });
  try {
    const db: DrizzleDatabase = drizzle(sqlite, { schema });
    await sqlite.execAsync(
      "PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF;",
    );
    try {
      await migrate(db, migrations);
    } finally {
      await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    }
    const fk = await sqlite.getFirstAsync<{ foreign_keys: number }>(
      "PRAGMA foreign_keys;",
    );
    if (fk?.foreign_keys !== 1) throw new Error("Foreign keys not enabled");
    await seedCategories(db);
    if (
      db.select().from(transactions).all().length ||
      db.select().from(importRecords).all().length ||
      db.select().from(accounts).all().length ||
      db.select().from(merchants).all().length
    ) {
      throw new Error("Expected an empty scratch database");
    }
    // Mirror the original situation: an existing single M-Pesa wallet.
    db.insert(accounts)
      .values({
        id: WALLET_ID,
        name: "Test M-Pesa",
        provider: "MPESA",
        type: "MOBILE_MONEY",
        currency: "KES",
        accountIdentifier: null,
        openingBalance: 0,
        openingBalanceIsKnown: false,
        isArchived: false,
      })
      .run();
    const result = await run(db);
    const violations = await sqlite.getAllAsync("PRAGMA foreign_key_check;");
    if (violations.length)
      throw new Error("Scratch database has foreign key violations");
    return result;
  } finally {
    await sqlite.closeAsync();
  }
}

function counts(db: DrizzleDatabase) {
  return {
    transactions: db.select().from(transactions).all().length,
    merchants: db.select().from(merchants).all().length,
    imports: db.select().from(importRecords).all().length,
  };
}

function inspectSaved(
  db: DrizzleDatabase,
  result: ImportResult,
  label: string,
  check: RecordCheck,
) {
  check(
    `${label}: import result`,
    result.status === "IMPORTED",
    result.status === "IMPORTED"
      ? {
          status: result.status,
          warnings: result.warnings,
          transactionCount: result.transactions.length,
          returnedMerchantId: result.transactions[0]?.merchantId,
        }
      : { status: result.status, message: result.message },
  );
  const rows = db
    .select()
    .from(transactions)
    .where(eq(transactions.reference, REFERENCE))
    .all();
  const savedMerchant = db
    .select()
    .from(merchants)
    .where(eq(merchants.normalizedName, NORMALIZED_NAME))
    .get();
  const row = rows[0];
  check(
    `${label}: merchant row`,
    !!savedMerchant && savedMerchant.name === MERCHANT_NAME,
    savedMerchant ?? null,
  );
  check(
    `${label}: transaction row`,
    rows.length === 1 &&
      !!row &&
      row.accountId === WALLET_ID &&
      row.type === "EXPENSE" &&
      row.operation === "PAY_BILL" &&
      row.direction === "DEBIT" &&
      row.counterparty === MERCHANT_NAME &&
      row.amount === 150000 &&
      row.fee === 1500 &&
      row.isFeeKnown &&
      row.balanceAfter === 26988,
    row
      ? {
          count: rows.length,
          type: row.type,
          operation: row.operation,
          direction: row.direction,
          counterparty: row.counterparty,
          amount: row.amount,
          fee: row.fee,
          isFeeKnown: row.isFeeKnown,
          balanceAfter: row.balanceAfter,
          categoryId: row.categoryId,
          merchantId: row.merchantId,
        }
      : { count: rows.length },
  );
  check(
    `${label}: merchant association`,
    !!row && !!savedMerchant && row.merchantId === savedMerchant.id,
    {
      transactionMerchantId: row?.merchantId ?? null,
      expectedMerchantId: savedMerchant?.id ?? null,
    },
  );
  check(
    `${label}: CategorySheet eligibility`,
    !!row && canRememberMerchantCategory(row),
    {
      eligible: !!row && canRememberMerchantCategory(row),
      merchantId: row?.merchantId ?? null,
    },
  );
  check(
    `${label}: row counts`,
    JSON.stringify(counts(db)) ===
      JSON.stringify({ transactions: 1, merchants: 1, imports: 1 }),
    counts(db),
  );
}

async function runMerchantTest(check: RecordCheck) {
  // Test 1: direct parser -> classifier -> persistence. Allow persistence
  // to run even if classification/merchant checks fail, to expose the actual result.
  try {
    await withScratch(async (db) => {
      const request = input();
      const parsed = parseTransactionMessage(
        request.message,
        request.options?.provider,
      );
      if (!parsed.success) {
        check("Direct: parser", false, {
          code: parsed.code,
          message: parsed.message,
        });
        return;
      }
      const p = parsed.transaction;
      check(
        "Direct: parser",
        p.provider === "MPESA" &&
          p.operation === "PAY_BILL" &&
          p.direction === "DEBIT" &&
          p.counterparty === MERCHANT_NAME &&
          p.reference === REFERENCE &&
          p.amount === 150000 &&
          p.fee === 1500 &&
          p.balanceAfter === 26988 &&
          p.paymentAccountReference === "ATKE00191" &&
          p.transactedAt.toISOString() === "2026-12-01T05:47:00.000Z",
        {
          provider: p.provider,
          operation: p.operation,
          direction: p.direction,
          suggestedType: p.suggestedType,
          counterparty: p.counterparty,
          reference: p.reference,
          amount: p.amount,
          fee: p.fee,
          balanceAfter: p.balanceAfter,
          paymentAccountReference: p.paymentAccountReference,
          transactedAt: p.transactedAt,
          warnings: p.warnings,
        },
      );
      const classified = classifyImport(db, p, request.options);
      check(
        "Direct: classifyImport",
        classified.status === "CLASSIFIED" && classified.type === "EXPENSE",
        classified,
      );
      if (classified.status === "CLASSIFIED") {
        const identity = getMerchantIdentity(p, classified.type);
        check(
          "Direct: merchant identity",
          identity?.name === MERCHANT_NAME &&
            identity.normalizedName === NORMALIZED_NAME,
          identity,
        );
        check(
          "Direct: merchant resolution",
          classified.merchant.status === "CREATION_REQUIRED" &&
            classified.merchant.draft.normalizedName === NORMALIZED_NAME,
          classified.merchant,
        );
      }
      const fingerprint = await createMessageFingerprint(
        request.message.content,
        (value) =>
          Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
            encoding: Crypto.CryptoEncoding.HEX,
          }),
      );
      // Call persistence directly so thrown errors are visible rather than
      // being converted to the public import wrapper's generic error.
      const result = persistParsedImport(db, {
        input: request,
        parsed: p,
        fingerprint,
      });
      inspectSaved(db, result, "Direct", check);
    });
  } catch (error) {
    check(
      "Direct: exception",
      false,
      error instanceof Error ? error.message : String(error),
    );
  }
  // Test 2: normal SMS import path in a DIFFERENT empty database.
  // No duplicate from the direct test can short-circuit this path.
  try {
    await withScratch(async (db) => {
      const result = await importTransactionMessage(db, input());
      inspectSaved(db, result, "Normal SMS", check);
      if (result.status === "IMPORTED") {
        const before = counts(db);
        const duplicate = await importTransactionMessage(db, input());
        const after = counts(db);
        check(
          "Normal SMS: duplicate",
          duplicate.status === "DUPLICATE" &&
            JSON.stringify(before) === JSON.stringify(after),
          { status: duplicate.status, before, after },
        );
      }
    });
  } catch (error) {
    check(
      "Normal SMS: exception",
      false,
      error instanceof Error ? error.message : String(error),
    );
  }
}

export default function MerchantIngestionTestScreen() {
  const busy = useRef(false);
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<Check[]>([]);
  async function run() {
    if (busy.current || !__DEV__) return;
    busy.current = true;
    setRunning(true);
    setChecks([]);
    try {
      await runMerchantTest((stage, passed, details) => {
        // Display results locally only. No console or telemetry output.
        setChecks((previous) => [...previous, { stage, passed, details }]);
      });
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }
  if (!__DEV__) return null;
  const failed = checks.filter((c) => !c.passed).length;
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        padding: 16,
        gap: 12,
        backgroundColor: "#F8F9F3",
      }}
    >
      <Text style={{ color: "#20271A", fontSize: 22, fontWeight: "700" }}>
        Merchant ingestion test
      </Text>
      <Text style={{ color: "#626B57" }}>
        Two isolated in-memory databases. Your existing data is not accessed or
        modified.
      </Text>
      <Button
        title={running ? "Running…" : "Run merchant test"}
        onPress={() => void run()}
        disabled={running}
      />
      {checks.map((c, index) => (
        <View
          key={`${index}-${c.stage}`}
          style={{
            padding: 12,
            gap: 6,
            backgroundColor: "#FFFFFF",
            borderRadius: 12,
          }}
        >
          <Text
            style={{
              fontWeight: "600",
              color: c.passed ? "#344B12" : "#A12A27",
            }}
          >
            {c.passed ? "PASS" : "FAIL"}: {c.stage}
          </Text>
          <Text selectable style={{ color: "#20271A", fontSize: 12 }}>
            {JSON.stringify(c.details, null, 2)}
          </Text>
        </View>
      ))}
      {!running && checks.length > 0 && (
        <Text style={{ color: "#20271A", fontWeight: "600" }}>
          {checks.length - failed}/{checks.length} executed checks passed.{" "}
          {failed} failed.
        </Text>
      )}
    </ScrollView>
  );
}
