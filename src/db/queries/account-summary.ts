import { eq } from "drizzle-orm";
import type { DatabaseReader } from "../client";
import { accounts } from "../schema";
import { accountHistoryKind, getAccountBalance } from "./account-balance";

/** Archived accounts remain readable by ID, just as on the existing detail route. */
export function getAccountSummary(db: DatabaseReader, accountId: string) {
  const a = accounts;
  const row = db.select({
    id: a.id, name: a.name, provider: a.provider, type: a.type,
    currency: a.currency, isArchived: a.isArchived,
    reportedBalance: a.reportedBalance, reportedBalanceAt: a.reportedBalanceAt,
  }).from(a).where(eq(a.id, accountId)).get();
  if (!row) return null;
  const { reportedBalance, reportedBalanceAt, ...account } = row;
  return { account, kind: accountHistoryKind(row), balance: getAccountBalance(db, row) };
}
export type AccountSummary = NonNullable<ReturnType<typeof getAccountSummary>>;
