import { desc, eq, isNull } from "drizzle-orm";

import type { DatabaseReader } from "../client";

import { accounts, transactions } from "../schema";

import { getAssignableCategoryType } from "../../services/transactions/assign-category";

export function getUncategorizedTransactions(db: DatabaseReader) {
  const rows = db
    .select({
      transaction: transactions,

      account: {
        id: accounts.id,
        name: accounts.name,
        provider: accounts.provider,
      },
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(isNull(transactions.categoryId))
    .orderBy(desc(transactions.transactedAt), desc(transactions.id))
    .all();

  // Exclude transfers and other transactions
  // that cannot receive ordinary categories.
  return rows.filter(
    ({ transaction }) => getAssignableCategoryType(transaction) !== null,
  );
}

export type UncategorizedTransaction = ReturnType<
  typeof getUncategorizedTransactions
>[number];
