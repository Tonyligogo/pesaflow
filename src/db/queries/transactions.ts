import { and, desc, eq, gte, like, lt, or, type SQL } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";

import {
    accounts,
    categories,
    merchants,
    transactions,
    type NewTransaction,
} from "../schema";

import type { TransactionDirection, TransactionType } from "@/types/finance";

export interface TransactionFilters {
  accountId?: string;
  categoryId?: string;
  type?: TransactionType;
  direction?: TransactionDirection;
  startDate?: Date;
  endDate?: Date;
  search?: string;
  needsReview?: boolean;
  limit?: number;
  offset?: number;
}

export async function getTransactions(
  db: DrizzleDatabase,
  filters: TransactionFilters = {},
) {
  const conditions: SQL[] = [];

  if (filters.accountId) {
    conditions.push(eq(transactions.accountId, filters.accountId));
  }

  if (filters.categoryId) {
    conditions.push(eq(transactions.categoryId, filters.categoryId));
  }

  if (filters.type) {
    conditions.push(eq(transactions.type, filters.type));
  }

  if (filters.direction) {
    conditions.push(eq(transactions.direction, filters.direction));
  }

  if (filters.startDate) {
    conditions.push(gte(transactions.transactedAt, filters.startDate));
  }

  if (filters.endDate) {
    conditions.push(lt(transactions.transactedAt, filters.endDate));
  }

  if (filters.needsReview !== undefined) {
    conditions.push(eq(transactions.needsReview, filters.needsReview));
  }

  const search = filters.search?.trim();

  if (search) {
    const pattern = `%${search}%`;

    conditions.push(
      or(
        like(transactions.counterparty, pattern),
        like(transactions.description, pattern),
        like(transactions.reference, pattern),
        like(transactions.notes, pattern),
        like(merchants.name, pattern),
      )!,
    );
  }

  return db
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
    .where(and(...conditions))
    .orderBy(desc(transactions.transactedAt), desc(transactions.id))
    .limit(filters.limit ?? 50)
    .offset(filters.offset ?? 0);
}

export async function getTransactionById(db: DrizzleDatabase, id: string) {
  const [transaction] = await db
    .select()
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  return transaction ?? null;
}

export async function insertTransaction(
  db: DrizzleDatabase,
  data: NewTransaction,
) {
  const [transaction] = await db.insert(transactions).values(data).returning();

  return transaction;
}

export async function getTransactionByReference(
  db: DrizzleDatabase,
  accountId: string,
  reference: string,
) {
  const [transaction] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, accountId),
        eq(transactions.reference, reference),
      ),
    )
    .limit(1);

  return transaction ?? null;
}

export type TransactionListItem = Awaited<
  ReturnType<typeof getTransactions>
>[number];
