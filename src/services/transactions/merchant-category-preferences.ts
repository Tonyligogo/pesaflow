import { eq } from "drizzle-orm";
import type { DatabaseWriter } from "../../db/client";
import { categories, merchants, transactions, type Transaction } from "../../db/schema";
import {
  canRememberMerchantCategory,
  canApplyMerchantCategoryToHistory,
  type MerchantCategoryPreferenceOptions,
} from "./merchant-preference-policy";

/** Call inside the same write transaction as the individual category assignment. */
export function applyMerchantCategoryPreferences(
  db: DatabaseWriter,
  transaction: Transaction,
  options: MerchantCategoryPreferenceOptions = {},
): void {
  if (!options.rememberForFuture && !options.applyToUncategorized) return;

  if (!canRememberMerchantCategory(transaction) || !transaction.merchantId || !transaction.categoryId) {
    throw new Error("Merchant preferences are unavailable for this transaction.");
  }

  const merchantId = transaction.merchantId;
  const categoryId = transaction.categoryId;
  const merchant = db.select().from(merchants).where(eq(merchants.id, merchantId)).get();
  const category = db.select().from(categories).where(eq(categories.id, categoryId)).get();

  if (!merchant || !category || category.isArchived || category.type !== "EXPENSE") {
    throw new Error("The merchant or category is unavailable.");
  }

  if (options.rememberForFuture && merchant.defaultCategoryId !== categoryId) {
    db.update(merchants).set({
      defaultCategoryId: categoryId,
      updatedAt: new Date(Math.max(Date.now(), merchant.updatedAt.getTime() + 1)),
    }).where(eq(merchants.id, merchantId)).run();
  }

  if (!options.applyToUncategorized) return;

  // Explicit bulk action includes previously categorized payments.
  const candidates = db.select().from(transactions)
    .where(eq(transactions.merchantId, merchantId)).all();

  for (const row of candidates) {
    if (!canApplyMerchantCategoryToHistory(row, merchantId) ||
        row.categoryId === categoryId) continue;

    db.update(transactions).set({
      categoryId,
      updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
    }).where(eq(transactions.id, row.id)).run();
  }
  // Do not clear needsReview, alter classifications, or modify imported evidence.
}
