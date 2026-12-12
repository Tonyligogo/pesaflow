import { and, eq, isNotNull, not, sql } from "drizzle-orm";
import {
  latestLedgerRecordedValue,
  latestRecordedValue,
  type LedgerBalanceEntry,
  type LatestRecordedValue,
  type RecordedValue,
} from "../../services/accounts/account-activity";
import type { DatabaseReader } from "../client";
import { accounts, creditFacilityObservations, transactions } from "../schema";

export interface AccountOverview {
  id: string;
  name: string;
  provider: string;
  type: string;
  currency: string;
  kind: "LEDGER" | "FACILITY";
  balance: LatestRecordedValue;
}

function append<T>(map: Map<string, T[]>, id: string, value: T) {
  const rows = map.get(id);
  if (rows) rows.push(value);
  else map.set(id, [value]);
}

/** Return one compact row per active account. Only latest balance evidence
 * crosses the SQLite/JS boundary, never the account's transaction history.
 * Preserve the same balance semantics as the Home and detail queries. */
export function getAccountsOverview(db: DatabaseReader): AccountOverview[] {
  const a = accounts, t = transactions, o = creditFacilityObservations;
  const active = eq(a.isArchived, false);
  const isFacility = and(eq(a.provider, "FULIZA"), eq(a.type, "OVERDRAFT"))!;
  const rows = db.select({
    id: a.id, name: a.name, provider: a.provider, type: a.type,
    currency: a.currency, reportedBalance: a.reportedBalance,
    reportedBalanceAt: a.reportedBalanceAt,
  }).from(a).where(active).all();
  if (!rows.length) return [];

  const ledgerEvidence = new Map<string, LedgerBalanceEntry[]>();
  const facilityEvidence = new Map<string, RecordedValue[]>();
  const facility = (row: { provider: string; type: string }) =>
    row.provider === "FULIZA" && row.type === "OVERDRAFT";

  if (rows.some(row => !facility(row))) {
    // The SQL aggregate stays inside SQLite. Join all ties, including null
    // balances, so the resolver never infers a chain from incomplete evidence.
    const latest = db.select({
      accountId: t.accountId,
      at: sql<number>`max(${t.transactedAt})`.as("latest_at"),
    }).from(t).innerJoin(a, eq(a.id, t.accountId))
      .where(and(active, not(isFacility), isNotNull(t.balanceAfter)))
      .groupBy(t.accountId).as("latest_ledger");
    const evidence = db.select({
      accountId: t.accountId, direction: t.direction, amount: t.amount,
      fee: t.fee, isFeeKnown: t.isFeeKnown, balanceAfter: t.balanceAfter,
      transactedAt: t.transactedAt, isTimestampEstimated: t.isTimestampEstimated,
    }).from(t).innerJoin(latest, and(
      eq(t.accountId, latest.accountId), eq(t.transactedAt, latest.at),
    )).all();
    for (const { accountId, ...entry } of evidence) append(ledgerEvidence, accountId, entry);
  }

  if (rows.some(facility)) {
    const latest = db.select({
      accountId: o.accountId,
      at: sql<number>`max(${o.observedAt})`.as("latest_at"),
    }).from(o).innerJoin(a, eq(a.id, o.accountId))
      .where(and(active, isFacility, isNotNull(o.outstandingAmount)))
      .groupBy(o.accountId).as("latest_facility");
    const evidence = db.select({
      accountId: o.accountId, amount: o.outstandingAmount,
      at: o.observedAt, estimated: o.isTimestampEstimated,
    }).from(o).innerJoin(latest, and(
      eq(o.accountId, latest.accountId), eq(o.observedAt, latest.at),
    )).all();
    for (const { accountId, ...entry } of evidence) append(facilityEvidence, accountId, entry);
  }

  return rows.map(row => {
    const { id, name, provider, type, currency, reportedBalance, reportedBalanceAt } = row;
    const common = { id, name, provider, type, currency };
    if (facility(row)) {
      return { ...common, kind: "FACILITY" as const,
        balance: latestRecordedValue(facilityEvidence.get(id) ?? []) };
    }
    const snapshot: RecordedValue | undefined = reportedBalanceAt && reportedBalance !== null
      ? { amount: reportedBalance, at: reportedBalanceAt, estimated: false } : undefined;
    return { ...common, kind: "LEDGER" as const,
      balance: latestLedgerRecordedValue(ledgerEvidence.get(id) ?? [], snapshot) };
  });
}
