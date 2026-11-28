import { and, eq, isNull } from "drizzle-orm";
import type { DatabaseWriter } from "../../db/client";
import {
  categories,
  merchants,
  transactions,
  type Transaction,
} from "../../db/schema";
import {
  canApplyMerchantCategoryToHistory,
  canRememberMerchantCategory,
  type MerchantCategoryPreferenceOptions,
} from "./merchant-preference-policy";

export function applyMerchantCategoryPreferences(
  db: DatabaseWriter,
  transaction: Transaction,
  options: MerchantCategoryPreferenceOptions = {},
): void {
  if (!options.rememberForFuture && !options.applyToUncategorized) return;

  if (
    !canRememberMerchantCategory(transaction) ||
    !transaction.merchantId ||
    !transaction.categoryId
  ) {
    throw new Error(
      "Merchant preferences are unavailable for this transaction.",
    );
  }

  const merchantId = transaction.merchantId;
  const categoryId = transaction.categoryId;
  const merchant = db
    .select()
    .from(merchants)
    .where(eq(merchants.id, merchantId))
    .get();
  const category = db
    .select()
    .from(categories)
    .where(eq(categories.id, categoryId))
    .get();

  if (
    !merchant ||
    !category ||
    category.isArchived ||
    category.type !== "EXPENSE"
  ) {
    throw new Error("The merchant or category is unavailable.");
  }

  if (options.rememberForFuture && merchant.defaultCategoryId !== categoryId) {
    db.update(merchants)
      .set({
        defaultCategoryId: categoryId,
        updatedAt: new Date(
          Math.max(Date.now(), merchant.updatedAt.getTime() + 1),
        ),
      })
      .where(eq(merchants.id, merchantId))
      .run();
  }

  if (!options.applyToUncategorized) return;

  const candidates = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.merchantId, merchantId),
        isNull(transactions.categoryId),
      ),
    )
    .all();

  for (const row of candidates) {
    if (!canApplyMerchantCategoryToHistory(row, merchantId)) continue;

    db.update(transactions)
      .set({
        categoryId,
        updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
      })
      .where(and(eq(transactions.id, row.id), isNull(transactions.categoryId)))
      .run();
  }
  // Do not clear needsReview, alter classifications, or modify imported evidence.
}
