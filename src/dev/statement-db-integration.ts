import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "../db/schema";
import type { DrizzleDatabase } from "../db/client";
import type { ParsedTransaction } from "../parsers/types";
import { extractMPesaStatementRows } from "../parsers/statements/mpesa/extract-rows";
import { normalizeMPesaStatementRows } from "../parsers/statements/mpesa/normalize-rows";
import { mapMPesaStatementTransactions } from "../parsers/statements/mpesa";
import { importStatementTransaction, importTransactionMessage } from "../services/ingestion/import";
import { importStatementTransactions } from "../services/ingestion/import-statement-transactions";
import { persistParsedImport } from "../services/ingestion/persistence";
import type { ImportResult, ImportStatementOptions } from "../services/ingestion/types";

const { accounts, transactions, importRecords, merchants, creditFacilityObservations } = schema;
const NOW = new Date("2026-11-27T09:00:00Z");
const WALLET = "test-wallet";
const MSHWARI = "test-mshwari";
const ZIIDI = "test-ziidi";
const SELECTION = { accountId: WALLET, mShwariAccountId: MSHWARI, ziidiAccountId: ZIIDI };

export interface StatementDBCheck {
  name: string;
  status: "PASSED" | "FAILED";
  message?: string;
}
export interface StatementDBReport {
  status: "PASSED" | "FAILED";
  checks: StatementDBCheck[];
  total: number;
  passed: number;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, label: string) {
  assert(actual === expected, `${label}: expected ${String(expected)}, got ${String(actual)}`);
}
function imported(result: ImportResult): Extract<ImportResult, { status: "IMPORTED" }> {
  assert(result.status === "IMPORTED", `Expected IMPORTED; got ${result.status}${result.status === "FAILED" ? ` (${result.code}: ${result.message})` : result.status === "REVIEW_REQUIRED" ? ` (${result.reason}: ${result.message})` : ""}`);
  return result;
}
function review(result: ImportResult, reason: string) {
  assert(result.status === "REVIEW_REQUIRED", `Expected REVIEW_REQUIRED; got ${result.status}`);
  equal(result.reason, reason, "Review reason");
}
function receipt(n: number) { return `TEST${String(n).padStart(6, "0")}`; }
function base(n: number, overrides: Partial<ParsedTransaction> = {}): ParsedTransaction {
  return {
    provider: "MPESA", reference: receipt(n), operation: "BUY_GOODS", direction: "DEBIT", suggestedType: "EXPENSE",
    amount: 43000, fee: 700, currency: "KES", counterparty: "EXAMPLE SHOP", counterpartyIdentifier: "1234567",
    paymentAccountReference: null, accountIdentifier: null, balanceAfter: 100000,
    transactedAt: new Date("2026-11-22T12:00:14Z"), isTimestampEstimated: false,
    description: "Merchant Payment to 1234567 - EXAMPLE SHOP", needsReview: false, warnings: [], parserVersion: 1,
    ...overrides,
  };
}
function airtime(n: number): ParsedTransaction {
  return base(n, { operation: "BUY_AIRTIME", amount: 400, fee: 0, balanceAfter: 192588, counterparty: null,
    counterpartyIdentifier: null, description: "Airtime Purchase", transactedAt: new Date("2026-11-26T14:07:44Z") });
}
function sms(n: number) {
  return `${receipt(n)} confirmed.You bought Ksh4.00 of airtime for 0700000123 on 26/11/26 at 5:07 PM.New  balance is Ksh1,925.88. Transaction cost, Ksh0.00.`;
}
function transfer(n: number, provider: "MSHWARI" | "ZIIDI", direction: "CREDIT" | "DEBIT"): ParsedTransaction {
  return base(n, { operation: direction === "DEBIT" ? "TRANSFER_TO_ACCOUNT" : "TRANSFER_FROM_ACCOUNT", suggestedType: "TRANSFER",
    direction, amount: 50000, fee: 0, counterparty: provider === "MSHWARI" ? "M-Shwari" : "Ziidi", counterpartyIdentifier: null,
    description: "Synthetic internal transfer", needsReview: true,
    relatedAccount: { provider, accountIdentifier: null, direction: direction === "DEBIT" ? "CREDIT" : "DEBIT", balanceAfter: null } });
}
function rowsFor(db: DrizzleDatabase, reference: string) {
  return db.select().from(transactions).where(eq(transactions.reference, reference)).all();
}
function importsFor(db: DrizzleDatabase, reference: string) {
  return db.select().from(importRecords).where(eq(importRecords.reference, reference)).all();
}
function snapshot(db: DrizzleDatabase) {
  return JSON.stringify({ accounts: db.select().from(accounts).all().length,
    transactions: db.select().from(transactions).all().length,
    imports: db.select().from(importRecords).all().length,
    merchants: db.select().from(merchants).all().length,
    observations: db.select().from(creditFacilityObservations).all().length });
}
function assertNoWrites(db: DrizzleDatabase, before: string) { equal(snapshot(db), before, "Database row counts"); }
function seedAccounts(db: DrizzleDatabase) {
  // Migrations and category seeds should not create test wallets implicitly.
  equal(db.select().from(accounts).all().length, 0, "Initial account count");
  equal(db.select().from(transactions).all().length, 0, "Initial transaction count");
  equal(db.select().from(importRecords).all().length, 0, "Initial import count");
  equal(db.select().from(creditFacilityObservations).all().length, 0, "Initial facility observation count");
  db.insert(accounts).values([
    { id: WALLET, name: "Test M-Pesa", provider: "MPESA", type: "MOBILE_MONEY", currency: "KES", accountIdentifier: null, openingBalance: 0, openingBalanceIsKnown: false, isArchived: false },
    { id: MSHWARI, name: "Test M-Shwari", provider: "MSHWARI", type: "SAVINGS", currency: "KES", accountIdentifier: null, openingBalance: 0, openingBalanceIsKnown: false, isArchived: false },
    { id: ZIIDI, name: "Test Ziidi", provider: "ZIIDI", type: "INVESTMENT", currency: "KES", accountIdentifier: null, openingBalance: 0, openingBalanceIsKnown: false, isArchived: false },
  ]).run();
}
function verifyTransfer(db: DrizzleDatabase, tx: ParsedTransaction, relatedId: string) {
  const rows = rowsFor(db, tx.reference!);
  equal(rows.length, 2, "Transfer leg count");
  const primary = rows.find(row => row.accountId === WALLET);
  const secondary = rows.find(row => row.accountId === relatedId);
  assert(primary && secondary, "Missing transfer account leg");
  assert(primary.transferGroupId && primary.transferGroupId === secondary.transferGroupId, "Missing or mismatched transfer group");
  assert(primary.importRecordId && primary.importRecordId === secondary.importRecordId, "Mismatched import record");
  equal(primary.type, "TRANSFER", "Primary type"); equal(secondary.type, "TRANSFER", "Related type");
  equal(primary.source, "STATEMENT", "Primary source"); equal(secondary.source, "STATEMENT", "Related source");
  equal(primary.amount, tx.amount, "Primary principal"); equal(secondary.amount, tx.amount, "Related principal");
  equal(primary.direction, tx.direction, "Primary direction"); equal(secondary.direction, tx.relatedAccount!.direction, "Related direction");
  equal(primary.operation, tx.operation, "Primary operation");
  equal(secondary.operation, tx.operation === "TRANSFER_TO_ACCOUNT" ? "TRANSFER_FROM_ACCOUNT" : "TRANSFER_TO_ACCOUNT", "Related operation");
  equal(primary.fee, tx.fee, "Primary fee"); equal(secondary.fee, 0, "Related fee"); equal(secondary.isFeeKnown, true, "Related fee known");
  equal(secondary.balanceAfter, null, "Related balance must remain unknown");
  equal(importsFor(db, tx.reference!).length, 1, "Transfer import record count");
}

function checksFor(db: DrizzleDatabase): [string, () => Promise<void>][] {
  const one = (transaction: ParsedTransaction, options: Partial<ImportStatementOptions> = {}) => importStatementTransaction(db, { transaction, options: { accountId: WALLET, ...options } }, NOW);
  const message = (n: number, content = sms(n)) => importTransactionMessage(db, { message: { source: "SMS", content }, options: { accountId: WALLET, provider: "MPESA", allowAccountCreation: false } });
  return [
    ["Raw statement through parser and SQLite", async () => {
      const page = extractMPesaStatementRows({ pageNumber: 1, text: `${receipt(1)} 2026-11-22 15:00:14 Customer Payment to Small Business to - 254700***123 EXAMPLE SHOP\nCompleted -430.00 1,007.00\n${receipt(1)} 2026-11-22 15:00:14 Customer Transfer of Funds Charge\nCompleted -7.00 1,000.00` });
      equal(page.issues.length, 0, "Extraction issues"); equal(page.rows.length, 2, "Extracted rows");
      const normalized = normalizeMPesaStatementRows([page], { now: NOW, completeDocument: true });
      equal(normalized.issues.length, 0, "Normalization issues");
      const report = mapMPesaStatementTransactions(normalized.transactions);
      equal(report.issues.length, 0, "Mapping issues"); equal(report.mapped.length, 1, "Mapped transaction count");
      const batch = await importStatementTransactions(db, report.mapped, SELECTION, { now: NOW });
      equal(batch.imported, 1, "Imported items");
      equal(rowsFor(db, receipt(1)).length, 1, "Transaction row count");
      equal(importsFor(db, receipt(1)).length, 1, "Import row count");
      const [row] = rowsFor(db, receipt(1)); assert(row, "Missing transaction");
      equal(row.accountId, WALLET, "Wallet"); equal(row.amount, 43000, "Amount"); equal(row.fee, 700, "Fee"); equal(row.isFeeKnown, true, "Fee known");
      equal(row.balanceAfter, 100000, "Balance"); equal(row.source, "STATEMENT", "Source"); equal(row.type, "EXPENSE", "Type");
      const [record] = importsFor(db, receipt(1)); assert(record && row.importRecordId === record.id, "Missing linked import record"); equal(record.source, "STATEMENT", "Import source");
      // Same mapped item, including its original parser evidence.
      const before = snapshot(db);
      const repeat = await importStatementTransactions(db, report.mapped, SELECTION, { now: NOW });
      equal(repeat.duplicates, 1, "Repeat duplicates"); assertNoWrites(db, before);
    }],
    ["Repeated statement and conflicting reference", async () => {
      const tx = base(2); const saved = imported(await one(tx));
      const before = snapshot(db);
      const duplicate = await one(tx); equal(duplicate.status, "DUPLICATE", "Exact replay");
      review(await one({ ...tx, amount: tx.amount + 100 }), "REFERENCE_CONFLICT");
      review(await one({ ...tx, fee: 0 }), "REFERENCE_CONFLICT");
      assertNoWrites(db, before); equal(rowsFor(db, receipt(2))[0].id, saved.transactions[0].id, "Original record retained");
    }],
    ["SMS first, statement second", async () => {
      const original = imported(await message(3));
      db.update(transactions).set({ notes: "Preserve this synthetic user note" }).where(eq(transactions.id, original.transactions[0].id)).run();
      const before = snapshot(db); const result = await one(airtime(3));
      equal(result.status, "DUPLICATE", "Cross-source replay"); assertNoWrites(db, before);
      const [row] = rowsFor(db, receipt(3)); equal(row.id, original.transactions[0].id, "Original ID"); equal(row.source, "SMS", "Original source"); equal(row.notes, "Preserve this synthetic user note", "Original notes");
    }],
    ["Statement first, SMS second", async () => {
      const original = imported(await one(airtime(4)));
      const before = snapshot(db); equal((await message(4)).status, "DUPLICATE", "Cross-source replay"); assertNoWrites(db, before);
      const [row] = rowsFor(db, receipt(4)); equal(row.id, original.transactions[0].id, "Original ID"); equal(row.source, "STATEMENT", "Original source");
    }],
    ["M-Shwari and Ziidi linked transfers", async () => {
      for (const [tx, related] of [[transfer(5, "MSHWARI", "DEBIT"), MSHWARI], [transfer(6, "MSHWARI", "CREDIT"), MSHWARI], [{ ...transfer(7, "ZIIDI", "DEBIT"), fee: 700 }, ZIIDI], [transfer(8, "ZIIDI", "CREDIT"), ZIIDI]] as const) {
        imported(await one(tx, { relatedAccountId: related })); verifyTransfer(db, tx, related);
        const before = snapshot(db); equal((await one(tx, { relatedAccountId: related })).status, "DUPLICATE", "Transfer replay"); assertNoWrites(db, before);
      }
    }],
    ["Missing and incompatible account selection", async () => {
      const before = snapshot(db); review(await one(transfer(9, "ZIIDI", "DEBIT")), "RELATED_ACCOUNT_NOT_FOUND");
      const bad = await one(transfer(10, "ZIIDI", "DEBIT"), { relatedAccountId: MSHWARI });
      assert(bad.status === "FAILED" || bad.status === "REVIEW_REQUIRED", "Wrong related account was accepted");
      const wallet = await one(base(11), { accountId: ZIIDI });
      assert(wallet.status === "FAILED" || wallet.status === "REVIEW_REQUIRED", "Wrong wallet was accepted"); assertNoWrites(db, before);
    }],
    ["Agent withdrawal and unknown fee", async () => {
      const withdrawal = base(12, { operation: "WITHDRAW_CASH", suggestedType: "UNKNOWN", amount: 25000, fee: 2900, needsReview: true, counterparty: "EXAMPLE AGENT", description: "Customer Withdrawal At Agent Till 123456 - EXAMPLE AGENT" });
      const [row] = imported(await one(withdrawal)).transactions;
      equal(row.direction, "DEBIT", "Withdrawal direction"); equal(row.type, "UNKNOWN", "Withdrawal classification"); equal(row.fee, 2900, "Withdrawal fee"); equal(row.needsReview, true, "Withdrawal review"); equal(rowsFor(db, receipt(12)).length, 1, "Withdrawal leg count");
      const unknown = imported(await one(base(13, { fee: null, needsReview: true }))).transactions[0];
      equal(unknown.fee, 0, "Unknown fee storage placeholder"); equal(unknown.isFeeKnown, false, "Unknown fee flag"); equal(unknown.needsReview, true, "Unknown fee review");
    }],
    ["Atomic rollback after first transfer leg", async () => {
      const before = snapshot(db); const tx = transfer(14, "ZIIDI", "DEBIT"); let generated = 0; const sentinel = "Synthetic failure before second transfer leg";
      let caught = false;
      try {
        persistParsedImport(db, { input: { source: "STATEMENT", options: { accountId: WALLET, relatedAccountId: ZIIDI } }, parsed: tx, fingerprint: "b".repeat(64) }, () => {
          generated++;
          // With pre-existing accounts and no merchant: import ID, transfer group, first leg, second leg.
          if (generated === 4) throw new Error(sentinel);
          return `rollback-test-${generated}`;
        });
      } catch (error) { caught = error instanceof Error && error.message === sentinel; }
      assert(caught, "Did not reach injected second-leg failure"); equal(generated, 4, "ID factory calls");
      equal(rowsFor(db, receipt(14)).length, 0, "Rolled back transfer legs"); equal(importsFor(db, receipt(14)).length, 0, "Rolled back import record"); assertNoWrites(db, before);
      imported(await one(tx, { relatedAccountId: ZIIDI })); verifyTransfer(db, tx, ZIIDI);
    }],
    ["Historical import preserves latest stored balance anchor", async () => {
      const latest = () => db.select().from(transactions).where(eq(transactions.accountId, WALLET)).all().filter(row => row.balanceAfter !== null).sort((a, b) => b.transactedAt.getTime() - a.transactedAt.getTime())[0];
      const current = imported(await message(15, sms(15).replace("26/11/26 at 5:07 PM", "27/11/26 at 11:00 AM").replace("1,925.88", "6,543.21"))).transactions[0];
      const account = () => db.select().from(accounts).where(eq(accounts.id, WALLET)).get();
      const before = account(); assert(before, "Missing wallet");
      imported(await one(base(16, { transactedAt: new Date("2026-10-01T00:00:00+03:00"), balanceAfter: 11111 })));
      equal(latest().id, current.id, "Latest stored balance anchor"); equal(latest().balanceAfter, 654321, "Latest balance value");
      const after = account(); assert(after, "Missing wallet"); equal(after.reportedBalance, before.reportedBalance, "Account reported balance"); equal(after.reportedBalanceAt?.getTime(), before.reportedBalanceAt?.getTime(), "Account reported balance time");
      const count = snapshot(db); equal((await one(base(17, { transactedAt: new Date("2026-09-30T23:59:59+03:00") }))).status, "FAILED", "Outside window"); assertNoWrites(db, count);
    }],
    ["Batch isolates blocked and failed items", async () => {
      const inputs = [base(18), transfer(19, "ZIIDI", "DEBIT"), base(20, { amount: -100 }), base(21)].map(transaction => ({ transaction }));
      const result = await importStatementTransactions(db, inputs, { accountId: WALLET }, { now: NOW });
      equal(result.status, "COMPLETED", "Batch status"); equal(result.imported, 2, "Imported items"); equal(result.reviewRequired + result.failed, 2, "Unresolved items");
      equal(result.results.map(item => item.index).join(","), "0,1,2,3", "Original indices");
      equal(rowsFor(db, receipt(18)).length, 1, "First saved item"); equal(rowsFor(db, receipt(19)).length, 0, "Blocked transfer"); equal(rowsFor(db, receipt(20)).length, 0, "Invalid item"); equal(rowsFor(db, receipt(21)).length, 1, "Last saved item");
    }],
    ["Batch cancellation and safe retry", async () => {
      const controller = new AbortController(); const items = [base(22), base(23), base(24)].map(transaction => ({ transaction }));
      const result = await importStatementTransactions(db, items, SELECTION, { now: NOW, signal: controller.signal, onProgress: p => { if (p.processed === 1) controller.abort(); } });
      equal(result.status, "CANCELLED", "Cancelled status"); equal(result.imported, 1, "Imported before cancellation"); equal(result.remaining, 2, "Remaining items");
      equal(rowsFor(db, receipt(22)).length, 1, "Committed item"); equal(rowsFor(db, receipt(23)).length, 0, "Unprocessed item");
      const retry = await importStatementTransactions(db, items, SELECTION, { now: NOW }); equal(retry.imported, 2, "Retry imported"); equal(retry.duplicates, 1, "Retry duplicates");
      for (let n = 22; n <= 24; n++) equal(rowsFor(db, receipt(n)).length, 1, "Final row count");
    }],
  ];
}

/** Development only. The migration callback must operate on the provided scratch db. */
export async function runStatementDBIntegration(
  initializeScratch: (db: DrizzleDatabase, sqlite: SQLiteDatabase) => Promise<void> | void,
  onCheck?: (check: StatementDBCheck) => void,
): Promise<StatementDBReport> {
  if (!__DEV__) throw new Error("Database integration tests are development-only.");
  const sqlite = await openDatabaseAsync(":memory:", { useNewConnection: true });
  try {
    await sqlite.execAsync("PRAGMA foreign_keys = ON;");
    const db: DrizzleDatabase = drizzle(sqlite, { schema });
    await initializeScratch(db, sqlite);
    seedAccounts(db);
    const suite = checksFor(db);
    const checks: StatementDBCheck[] = [];
    for (const [name, run] of suite) {
      let check: StatementDBCheck;
      try { await run(); check = { name, status: "PASSED" }; }
      catch (error) { check = { name, status: "FAILED", message: error instanceof Error ? error.message : "Unknown test failure" }; }
      checks.push(check);
      try { onCheck?.(check); } catch { /* progress observers cannot change results */ }
      if (check.status === "FAILED") break; // avoid misleading dependent checks
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    const passed = checks.filter(check => check.status === "PASSED").length;
    return { status: passed === suite.length ? "PASSED" : "FAILED", checks, passed, total: suite.length };
  } finally { await sqlite.closeAsync(); }
}
