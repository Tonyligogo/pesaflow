import { and, desc, eq, gte, isNotNull, lt } from "drizzle-orm";
import {
  latestLedgerRecordedValue,
  latestRecordedValue,
  type RecordedValue,
} from "../../services/accounts/account-activity";
import { periodBounds } from "../../services/accounts/account-date-filter";
import type { DatabaseReader } from "../client";
import {
  accounts,
  creditFacilityObservations,
  transactions
} from "../schema";

/** Home requires the last reported balance (regardless of date) and today's
 * activity only. Do not materialize the full account ledger here. */
export function getHomeAccountOverview(
  db: DatabaseReader,
  accountId: string,
  day: string,
) {
  const bounds = periodBounds({ kind: "TODAY" }, day);
  if (
    !bounds ||
    !Number.isFinite(bounds.start) ||
    !Number.isFinite(bounds.endExclusive)
  ) {
    throw new Error("Invalid Home activity date");
  }
  const start = new Date(bounds.start);
  const end = new Date(bounds.endExclusive);

  const account = db
    .select({
      id: accounts.id,
      provider: accounts.provider,
      type: accounts.type,
      reportedBalance: accounts.reportedBalance,
      reportedBalanceAt: accounts.reportedBalanceAt,
    })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .get();
  if (!account) return null;

  if (account.provider === "FULIZA" && account.type === "OVERDRAFT") {
    // Preserve generic observation conflict semantics. No ledger movements
    // are inferred from Fuliza observations.
    const latest = db
      .select({ at: creditFacilityObservations.observedAt })
      .from(creditFacilityObservations)
      .where(
        and(
          eq(creditFacilityObservations.accountId, accountId),
          isNotNull(creditFacilityObservations.outstandingAmount),
        ),
      )
      .orderBy(desc(creditFacilityObservations.observedAt))
      .limit(1)
      .get();
    const evidence = latest
      ? db
          .select({
            amount: creditFacilityObservations.outstandingAmount,
            at: creditFacilityObservations.observedAt,
            estimated: creditFacilityObservations.isTimestampEstimated,
          })
          .from(creditFacilityObservations)
          .where(
            and(
              eq(creditFacilityObservations.accountId, accountId),
              eq(creditFacilityObservations.observedAt, latest.at),
            ),
          )
          .all()
      : [];
    const outstanding = latestRecordedValue(evidence);
    const observations = db
      .select({
        id: creditFacilityObservations.id,
        operation: creditFacilityObservations.operation,
        observedAt: creditFacilityObservations.observedAt,
        amount: creditFacilityObservations.amount,
      })
      .from(creditFacilityObservations)
      .where(
        and(
          eq(creditFacilityObservations.accountId, accountId),
          gte(creditFacilityObservations.observedAt, start),
          lt(creditFacilityObservations.observedAt, end),
        ),
      )
      .orderBy(
        desc(creditFacilityObservations.observedAt),
        desc(creditFacilityObservations.id),
      )
      .all();
    return {
      kind: "FACILITY" as const,
      accountId,
      day,
      outstanding,
      observations,
    };
  }

  const snapshot: RecordedValue | undefined =
    account.reportedBalanceAt && account.reportedBalance !== null
      ? {
          amount: account.reportedBalance,
          at: account.reportedBalanceAt,
          estimated: false,
        }
      : undefined;

  // Find the latest timestamp containing an actual reported balance.
  const latest = db
    .select({ at: transactions.transactedAt })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, accountId),
        isNotNull(transactions.balanceAfter),
      ),
    )
    .orderBy(desc(transactions.transactedAt))
    .limit(1)
    .get();

  // Include every ledger entry at the tied timestamp, even entries without
  // a reported balance: the resolver must not falsely resolve a conflict by
  // silently omitting evidence. A newer independent snapshot wins normally.
  const evidence =
    latest && (!snapshot || latest.at.getTime() >= snapshot.at.getTime())
      ? db
          .select({
            direction: transactions.direction,
            amount: transactions.amount,
            fee: transactions.fee,
            isFeeKnown: transactions.isFeeKnown,
            balanceAfter: transactions.balanceAfter,
            transactedAt: transactions.transactedAt,
            isTimestampEstimated: transactions.isTimestampEstimated,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.accountId, accountId),
              eq(transactions.transactedAt, latest.at),
            ),
          )
          .all()
      : [];
  const reported = latestLedgerRecordedValue(evidence, snapshot);

  const todayTransactions = db
    .select({
      id: transactions.id,
      counterparty: transactions.counterparty,
      description: transactions.description,
      operation: transactions.operation,
      transactedAt: transactions.transactedAt,
      amount: transactions.amount,
      direction: transactions.direction,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, accountId),
        gte(transactions.transactedAt, start),
        lt(transactions.transactedAt, end),
      ),
    )
    .orderBy(desc(transactions.transactedAt), desc(transactions.id))
    .all();

  return {
    kind: "LEDGER" as const,
    accountId,
    day,
    reported,
    todayTransactions,
  };
}

export type HomeAccountOverview = NonNullable<
  ReturnType<typeof getHomeAccountOverview>
>;
