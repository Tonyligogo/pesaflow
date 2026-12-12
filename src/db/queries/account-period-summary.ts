import { and, count, eq, isNotNull, isNull, ne, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { DatabaseReader } from "../client";
import { transactions, creditFacilityObservations } from "../schema";
import type { summarizeAccountActivity } from "../../services/accounts/account-activity";
import { ledgerPeriodWhere, facilityPeriodWhere, type AccountBounds } from "./account-period";
import type { AccountHistoryKind } from "./account-balance";

function sumWhen(predicate: SQL, value: SQLWrapper | number = 1) {
  return sql<number>`coalesce(sum(case when ${predicate} then ${value} else 0 end), 0)`.mapWith(Number);
}

/** Exact summarizeAccountActivity semantics, including transfers and known fees.
 * Independent of the number of history pages loaded. */
export function getLedgerPeriodSummary(db: DatabaseReader, accountId: string, bounds: AccountBounds): ReturnType<typeof summarizeAccountActivity> {
  const t = transactions;
  const credit = eq(t.direction, "CREDIT");
  const debit = ne(t.direction, "CREDIT");
  const linked = and(eq(t.type, "TRANSFER"), isNotNull(t.transferGroupId), ne(t.transferGroupId, ""))!;
  const row = db.select({
    moneyIn: sumWhen(credit, t.amount), moneyOut: sumWhen(debit, t.amount),
    knownFees: sumWhen(eq(t.isFeeKnown, true), t.fee),
    unknownFeeCount: sumWhen(eq(t.isFeeKnown, false)),
    contributions: sumWhen(and(linked, credit)!, t.amount),
    withdrawals: sumWhen(and(linked, debit)!, t.amount),
    linkedTransferCount: sumWhen(linked), count: count(),
  }).from(t).where(ledgerPeriodWhere(accountId, bounds)).get()!;
  return { ...row, netContributions: row.contributions - row.withdrawals };
}

/** Preserve FacilityHistory's policy: no matching operation or any missing
 * amount -> null, not zero. An explicit recorded zero remains zero. */
export function getFacilityPeriodSummary(db: DatabaseReader, accountId: string, bounds: AccountBounds) {
  const o = creditFacilityObservations;
  const borrowing = eq(o.operation, "OVERDRAFT_BORROWING");
  const repayment = eq(o.operation, "OVERDRAFT_REPAYMENT");
  const row = db.select({
    count: count(),
    borrowedCount: sumWhen(borrowing), borrowedMissing: sumWhen(and(borrowing, isNull(o.amount))!),
    borrowedKnown: sumWhen(and(borrowing, isNotNull(o.amount))!, o.amount),
    repaidCount: sumWhen(repayment), repaidMissing: sumWhen(and(repayment, isNull(o.amount))!),
    repaidKnown: sumWhen(and(repayment, isNotNull(o.amount))!, o.amount),
  }).from(o).where(facilityPeriodWhere(accountId, bounds)).get()!;
  return { ...row,
    borrowed: row.borrowedCount > 0 && row.borrowedMissing === 0 ? row.borrowedKnown : null,
    repaid: row.repaidCount > 0 && row.repaidMissing === 0 ? row.repaidKnown : null,
  };
}

export function getAccountPeriodSummary(db: DatabaseReader, accountId: string, kind: AccountHistoryKind, bounds: AccountBounds) {
  return kind === "FACILITY"
    ? { kind: "FACILITY" as const, ...getFacilityPeriodSummary(db, accountId, bounds) }
    : { kind: "LEDGER" as const, ...getLedgerPeriodSummary(db, accountId, bounds) };
}
export type AccountPeriodSummary = ReturnType<typeof getAccountPeriodSummary>;
