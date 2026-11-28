import { desc, eq } from "drizzle-orm";
import {
  latestRecordedValue,
  summarizeAccountActivity,
} from "../../services/accounts/account-activity";
import type { DatabaseReader } from "../client";
import {
  accounts,
  categories,
  creditFacilityObservations,
  transactions,
} from "../schema";

export function getAccountDetails(db: DatabaseReader, accountId: string) {
  const account = db
    .select()
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .get();
  if (!account) return null;

  if (account.provider === "FULIZA" && account.type === "OVERDRAFT") {
    const observations = db
      .select()
      .from(creditFacilityObservations)
      .where(eq(creditFacilityObservations.accountId, accountId))
      .orderBy(
        desc(creditFacilityObservations.observedAt),
        desc(creditFacilityObservations.id),
      )
      .all();
    const outstanding = latestRecordedValue(
      observations.map((o) => ({
        amount: o.outstandingAmount,
        at: o.observedAt,
        estimated: o.isTimestampEstimated,
      })),
    );
    return { kind: "FACILITY" as const, account, observations, outstanding };
  }

  const history = db
    .select({ transaction: transactions, category: categories })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(eq(transactions.accountId, accountId))
    .orderBy(desc(transactions.transactedAt), desc(transactions.id))
    .all();
  const rows = history.map((item) => item.transaction);
  const activity = summarizeAccountActivity(rows);
  const recordedValues = rows.map((t) => ({
    amount: t.balanceAfter,
    at: t.transactedAt,
    estimated: t.isTimestampEstimated,
  }));
  if (account.reportedBalanceAt && account.reportedBalance !== null) {
    recordedValues.push({
      amount: account.reportedBalance,
      at: account.reportedBalanceAt,
      estimated: false,
    });
  }
  const reported = latestRecordedValue(recordedValues);
  return { kind: "LEDGER" as const, account, history, activity, reported };
}
export type AccountDetails = NonNullable<ReturnType<typeof getAccountDetails>>;
