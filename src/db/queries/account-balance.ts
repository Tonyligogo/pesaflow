import { and, desc, eq, isNotNull } from "drizzle-orm";
import {
  latestLedgerRecordedValue,
  latestRecordedValue,
  type LatestRecordedValue,
  type RecordedValue,
} from "../../services/accounts/account-activity";
import type { DatabaseReader } from "../client";
import { creditFacilityObservations, transactions } from "../schema";

export type AccountHistoryKind = "LEDGER" | "FACILITY";
export function accountHistoryKind(account: { provider: string; type: string }): AccountHistoryKind {
  return account.provider === "FULIZA" && account.type === "OVERDRAFT"
    ? "FACILITY" : "LEDGER";
}

interface BalanceAccount {
  id: string;
  provider: string;
  type: string;
  reportedBalance: number | null;
  reportedBalanceAt: Date | null;
}

/** Single-account counterpart to the batched Accounts overview. No history
 * or selected-period filter: balance means the latest recorded report. */
export function getAccountBalance(db: DatabaseReader, account: BalanceAccount): LatestRecordedValue {
  const accountId = account.id;
  if (accountHistoryKind(account) === "FACILITY") {
    const o = creditFacilityObservations;
    const latest = db.select({ at: o.observedAt }).from(o)
      .where(and(eq(o.accountId, accountId), isNotNull(o.outstandingAmount)))
      .orderBy(desc(o.observedAt)).limit(1).get();
    const evidence = latest ? db.select({
      amount: o.outstandingAmount, at: o.observedAt, estimated: o.isTimestampEstimated,
    }).from(o).where(and(eq(o.accountId, accountId), eq(o.observedAt, latest.at))).all() : [];
    return latestRecordedValue(evidence);
  }

  const t = transactions;
  const snapshot: RecordedValue | undefined = account.reportedBalanceAt && account.reportedBalance !== null
    ? { amount: account.reportedBalance, at: account.reportedBalanceAt, estimated: false }
    : undefined;
  const latest = db.select({ at: t.transactedAt }).from(t)
    .where(and(eq(t.accountId, accountId), isNotNull(t.balanceAfter)))
    .orderBy(desc(t.transactedAt)).limit(1).get();
  // Include null-balance rows at the same timestamp, as in the Home query.
  // Dropping one could incorrectly turn a conflict into a valid chain.
  const evidence = latest && (!snapshot || latest.at.getTime() >= snapshot.at.getTime())
    ? db.select({
      direction: t.direction, amount: t.amount, fee: t.fee, isFeeKnown: t.isFeeKnown,
      balanceAfter: t.balanceAfter, transactedAt: t.transactedAt,
      isTimestampEstimated: t.isTimestampEstimated,
    }).from(t).where(and(eq(t.accountId, accountId), eq(t.transactedAt, latest.at))).all()
    : [];
  return latestLedgerRecordedValue(evidence, snapshot);
}
