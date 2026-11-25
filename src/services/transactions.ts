import type { DrizzleDatabase } from "@/db/client";

import { getAccountById } from "@/db/queries/accounts";

import { getCategoryById } from "@/db/queries/categories";

import {
  getTransactionByReference,
  insertTransaction,
} from "@/db/queries/transactions";

import {
  createTransactionSchema,
  type CreateTransactionInput,
} from "@/validators/transactions";

import { generateId } from "@/utils/id";

export async function createTransaction(
  db: DrizzleDatabase,
  input: CreateTransactionInput,
) {
  const data = createTransactionSchema.parse(input);

  const account = await getAccountById(db, data.accountId);

  if (!account) {
    throw new Error("Account not found");
  }

  if (account.isArchived) {
    throw new Error("Cannot create a transaction in an archived account");
  }

  if (data.type === "INCOME" && data.direction !== "CREDIT") {
    throw new Error("Income must be a credit");
  }

  if (data.type === "EXPENSE" && data.direction !== "DEBIT") {
    throw new Error("Expenses must be a debit");
  }

  if (data.categoryId) {
    const category = await getCategoryById(db, data.categoryId);

    if (!category || category.isArchived) {
      throw new Error("Invalid category");
    }

    if (data.type === "INCOME" && category.type !== "INCOME") {
      throw new Error("Invalid income category");
    }

    if (data.type === "EXPENSE" && category.type !== "EXPENSE") {
      throw new Error("Invalid expense category");
    }
  }

  if (data.reference) {
    const existing = await getTransactionByReference(
      db,
      data.accountId,
      data.reference,
    );

    if (existing) {
      throw new Error("Transaction already exists");
    }
  }

  return insertTransaction(db, {
    ...data,
    id: generateId(),
    currency: account.currency,
    source: "MANUAL",
    needsReview: data.type === "UNKNOWN",
    isFeeKnown: true,
    operation: "UNKNOWN",
    isTimestampEstimated: false,
  });
}
