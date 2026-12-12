import { and, count, eq, gt, gte, inArray, isNotNull, lt, lte, not, or, sql } from "drizzle-orm";
import { latestRecordedValue, type RecordedValue } from "../../services/accounts/account-activity";
import { type ContributionMonth, type FacilityMonth } from "../../services/accounts/account-trends";
import { getSingleAccountState } from "../../services/ingestion/single-account-policy";
import type { DatabaseReader } from "../client";
import { accounts, creditFacilityObservations, transactions } from "../schema";
import { insightWindows, monthBucket, safeInteger, sumWhen, type InsightWindow } from "./insight-aggregation";

export function getContributionTrendMonths(db: DatabaseReader, accountIds: string[], windows: InsightWindow[], now: Date) {
  const result = new Map<string, ContributionMonth[]>();
  if (!accountIds.length) return result;
  const t = transactions;
  const month = monthBucket(windows, w => and(gte(t.transactedAt, w.start), lt(t.transactedAt, w.end))!);
  const deposit = and(eq(t.direction, "CREDIT"), eq(t.operation, "TRANSFER_FROM_ACCOUNT"))!;
  const withdrawal = and(eq(t.direction, "DEBIT"), eq(t.operation, "TRANSFER_TO_ACCOUNT"))!;
  const rows = db.select({
    accountId: t.accountId, month,
    deposits: sumWhen(deposit, t.amount), withdrawals: sumWhen(withdrawal, t.amount), count: count(),
  }).from(t).where(and(
    inArray(t.accountId, accountIds), eq(t.type, "TRANSFER"), isNotNull(t.transferGroupId),
    sql`${t.transferGroupId} <> ''`, safeInteger(t.amount), gt(t.amount, 0), or(deposit, withdrawal),
    gte(t.transactedAt, windows[0]!.start), lt(t.transactedAt, windows[windows.length - 1]!.end), lte(t.transactedAt, now),
  )).groupBy(t.accountId, month).all();
  for (const id of accountIds) result.set(id, windows.map(w => ({ month: w.month, deposits: 0, withdrawals: 0, net: 0, count: 0 })));
  for (const row of rows) {
    const bucket = result.get(row.accountId)?.find(m => m.month === row.month);
    if (bucket) Object.assign(bucket, { deposits: row.deposits, withdrawals: row.withdrawals, count: row.count, net: row.deposits - row.withdrawals });
  }
  return result;
}

export function getFacilityTrendMonths(db: DatabaseReader, accountId: string, windows: InsightWindow[], now: Date): FacilityMonth[] {
  const o = creditFacilityObservations;
  const month = monthBucket(windows, w => and(gte(o.observedAt, w.start), lt(o.observedAt, w.end))!);
  const range = and(eq(o.accountId, accountId), gte(o.observedAt, windows[0]!.start), lt(o.observedAt, windows[windows.length - 1]!.end), lte(o.observedAt, now));
  const borrowing = eq(o.operation, "OVERDRAFT_BORROWING");
  const repayment = eq(o.operation, "OVERDRAFT_REPAYMENT");
  const validAmount = and(isNotNull(o.amount), safeInteger(o.amount), gte(o.amount, 0))!;
  const rows = db.select({
    month,
    borrowedKnown: sumWhen(and(borrowing, validAmount)!, o.amount),
    borrowedCount: sumWhen(borrowing),
    borrowedMissing: sumWhen(and(borrowing, not(validAmount))!),
    repaidKnown: sumWhen(and(repayment, validAmount)!, o.amount),
    repaidCount: sumWhen(repayment),
    repaidMissing: sumWhen(and(repayment, not(validAmount))!),
    observations: count(), estimated: sumWhen(eq(o.isTimestampEstimated, true)),
    // Decode the aggregate with the timestamp column, not a guessed epoch unit.
    latestAt: sql<Date | null>`max(case when ${o.outstandingAmount} is not null then ${o.observedAt} end)`.mapWith(o.observedAt),
  }).from(o).where(range).groupBy(month).all();
  const latestTimes = rows.flatMap(row => row.latestAt === null ? [] : [row.latestAt]);
  // Only tied latest reports are needed. Group them by time so the original
  // resolver retains its conflict/estimated semantics. No carry-forward.
  const evidence = latestTimes.length ? db.select({
    amount: o.outstandingAmount, at: o.observedAt, estimated: o.isTimestampEstimated,
  }).from(o).where(and(eq(o.accountId, accountId), inArray(o.observedAt, latestTimes), isNotNull(o.outstandingAmount))).all() : [];
  const byTime = new Map<number, RecordedValue[]>();
  for (const row of evidence) {
    const key = row.at.getTime();
    const group = byTime.get(key) ?? [];
    group.push(row); byTime.set(key, group);
  }
  const byMonth = new Map(rows.map(row => [row.month, row]));
  return windows.map(w => {
    const row = byMonth.get(w.month);
    return {
      month: w.month,
      borrowed: { known: row?.borrowedKnown ?? 0, count: row?.borrowedCount ?? 0, missing: row?.borrowedMissing ?? 0 },
      repaid: { known: row?.repaidKnown ?? 0, count: row?.repaidCount ?? 0, missing: row?.repaidMissing ?? 0 },
      observations: row?.observations ?? 0, estimated: row?.estimated ?? 0,
      outstanding: latestRecordedValue(row?.latestAt ? byTime.get(row.latestAt.getTime()) ?? [] : []),
    };
  });
}

export type AccountTrendScope = "all" | "savings" | "borrowing";

export function getAccountTrends(db: DatabaseReader, selected: string, now: Date, scope: AccountTrendScope = "all") {
  const windows = insightWindows(selected);
  // Preserve the single-account policy, including archived/incompatible accounts.
  const existing = db.select().from(accounts).all();
  const wallet = getSingleAccountState(existing, "MPESA");
  const states = (["MSHWARI", "ZIIDI"] as const).map(provider => ({ provider, state: getSingleAccountState(existing, provider) }));
  const ready = (scope === "borrowing" ? [] : states).flatMap(({ provider, state }) => state.status === "READY" ? [{ provider, account: state.account }] : []);
  const monthsByAccount = getContributionTrendMonths(db, ready.map(r => r.account.id), windows, now);
  const savings = ready.map(r => ({ ...r, months: monthsByAccount.get(r.account.id)! }));
  const facilityState = getSingleAccountState(existing, "FULIZA");
  const facility = scope !== "savings" && facilityState.status === "READY" ? {
    account: facilityState.account, months: getFacilityTrendMonths(db, facilityState.account.id, windows, now),
  } : null;
  const blocked = (["MSHWARI", "ZIIDI", "FULIZA"] as const).filter(provider => (scope === "all" || (scope === "borrowing" ? provider === "FULIZA" : provider !== "FULIZA")) && getSingleAccountState(existing, provider).status === "BLOCKED");
  return { savings, facility, blocked, walletConflict: wallet.status === "BLOCKED" };
}
