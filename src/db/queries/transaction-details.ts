import { and, eq, ne } from "drizzle-orm";

import type { DatabaseReader } from "../client";

import { accounts, categories, merchants, transactions } from "../schema";

export function getTransactionDetails(
  db: DatabaseReader,
  transactionId: string,
) {
  const details = db
    .select({
      transaction: transactions,
      account: accounts,
      category: categories,
      merchant: merchants,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(merchants, eq(transactions.merchantId, merchants.id))
    .where(eq(transactions.id, transactionId))
    .get();

  if (!details) {
    return null;
  }

  const transferGroupId = details.transaction.transferGroupId;

  const linkedTransactions = transferGroupId
    ? db
        .select({
          transaction: transactions,
          account: accounts,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.transferGroupId, transferGroupId),
            ne(transactions.id, transactionId),
          ),
        )
        .all()
    : [];

  return {
    ...details,
    linkedTransactions,
  };
}

export type TransactionDetails = NonNullable<
  ReturnType<typeof getTransactionDetails>
>;
