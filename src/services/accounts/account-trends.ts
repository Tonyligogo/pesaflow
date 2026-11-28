import { kenyaDay, monthStart, moveMonth } from "./account-date-filter";
import { latestRecordedValue } from "./account-activity";

export interface ContributionEntry {
  direction: "CREDIT" | "DEBIT";
  amount: number;
  type: string;
  operation: string;
  transferGroupId: string | null;
  transactedAt: Date;
}
export interface FacilityEntry {
  operation: string | null;
  amount: number | null;
  outstandingAmount: number | null;
  observedAt: Date;
  isTimestampEstimated: boolean;
}
export interface ContributionMonth {
  month: string;
  deposits: number;
  withdrawals: number;
  net: number;
  count: number;
}
export interface ObservedFlow {
  known: number;
  count: number;
  missing: number;
}
export interface FacilityMonth {
  month: string;
  borrowed: ObservedFlow;
  repaid: ObservedFlow;
  observations: number;
  estimated: number;
  outstanding: ReturnType<typeof latestRecordedValue>;
}
export function trendMonths(selected: string): string[] {
  return Array.from({ length: 6 }, (_, i) => moveMonth(monthStart(selected), i - 5));
}
function eventMonth(date: Date, now: Date): string | null {
  const t = date.getTime();
  return Number.isFinite(t) && t <= now.getTime() ? monthStart(kenyaDay(date)) : null;
}
export function summarizeContributionMonths(rows: readonly ContributionEntry[], selected: string, now = new Date()): ContributionMonth[] {
  const buckets = trendMonths(selected).map(month => ({ month, deposits: 0, withdrawals: 0, net: 0, count: 0 }));
  const byMonth = new Map(buckets.map(b => [b.month, b]));
  for (const row of rows) {
    if (row.type !== "TRANSFER" || !row.transferGroupId || !Number.isSafeInteger(row.amount) || row.amount <= 0) continue;
    // On the savings/investment side, incoming principal is a deposit.
    const deposit = row.direction === "CREDIT" && row.operation === "TRANSFER_FROM_ACCOUNT";
    const withdrawal = row.direction === "DEBIT" && row.operation === "TRANSFER_TO_ACCOUNT";
    if (!deposit && !withdrawal) continue;
    const month = eventMonth(row.transactedAt, now);
    const bucket = month ? byMonth.get(month) : undefined;
    if (!bucket) continue;
    if (deposit) bucket.deposits += row.amount;
    else bucket.withdrawals += row.amount;
    bucket.count++;
    bucket.net = bucket.deposits - bucket.withdrawals;
  }
  return buckets;
}
function emptyFlow(): ObservedFlow { return { known: 0, count: 0, missing: 0 }; }
export function summarizeFacilityMonths(rows: readonly FacilityEntry[], selected: string, now = new Date()): FacilityMonth[] {
  const buckets: FacilityMonth[] = trendMonths(selected).map(month => ({ month, borrowed: emptyFlow(), repaid: emptyFlow(), observations: 0, estimated: 0, outstanding: { status: "UNAVAILABLE" } }));
  const byMonth = new Map(buckets.map(b => [b.month, b]));
  const snapshots = new Map<string, Parameters<typeof latestRecordedValue>[0][number][]>();
  for (const row of rows) {
    const month = eventMonth(row.observedAt, now);
    const bucket = month ? byMonth.get(month) : undefined;
    if (!bucket || !month) continue;
    bucket.observations++;
    if (row.isTimestampEstimated) bucket.estimated++;
    const flow = row.operation === "OVERDRAFT_BORROWING" ? bucket.borrowed : row.operation === "OVERDRAFT_REPAYMENT" ? bucket.repaid : null;
    if (flow) {
      flow.count++;
      if (row.amount === null || !Number.isSafeInteger(row.amount) || row.amount < 0) flow.missing++;
      else flow.known += row.amount;
    }
    const values = snapshots.get(month) ?? [];
    values.push({ amount: row.outstandingAmount, at: row.observedAt, estimated: row.isTimestampEstimated });
    snapshots.set(month, values);
  }
  for (const b of buckets) b.outstanding = latestRecordedValue(snapshots.get(b.month) ?? []);
  return buckets;
}
