import { eq } from "drizzle-orm";

import type { DrizzleDatabase } from "../../db/client";

import { categories, transactions, type Transaction } from "../../db/schema";

import { generateId } from "../../utils/id";
import { applyMerchantCategoryPreferences } from "./merchant-category-preferences";
import type { MerchantCategoryPreferenceOptions } from "./merchant-preference-policy";

export type AssignableCategoryType = "INCOME" | "EXPENSE";

export type CategorySelection =
  | {
      kind: "EXISTING";
      categoryId: string;
    }
  | {
      kind: "NEW";
      name: string;
    };

export interface AssignCategoryInput extends MerchantCategoryPreferenceOptions {
  transactionId: string;
  selection: CategorySelection;
}

export class CategoryAssignmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CategoryAssignmentError";
  }
}

const ordinaryOperations = new Set<Transaction["operation"]>([
  "BUY_GOODS",
  "PAY_BILL",
  "BUY_AIRTIME",
  "CARD_PAYMENT",
  "SEND_MONEY",
  "RECEIVE_MONEY",
]);

/**
 * Determine which category type is compatible
 * with the financial transaction.
 */
export function getAssignableCategoryType(
  transaction: Transaction,
): AssignableCategoryType | null {
  if (transaction.transferGroupId || transaction.reversalOfId) {
    return null;
  }

  const supportedOperation =
    ordinaryOperations.has(transaction.operation) ||
    (transaction.source === "MANUAL" && transaction.operation === "UNKNOWN");

  if (!supportedOperation) {
    return null;
  }

  if (transaction.type === "EXPENSE" && transaction.direction === "DEBIT") {
    return "EXPENSE";
  }

  if (transaction.type === "INCOME" && transaction.direction === "CREDIT") {
    return "INCOME";
  }

  if (transaction.type === "UNKNOWN") {
    return transaction.direction === "DEBIT" ? "EXPENSE" : "INCOME";
  }

  return null;
}

export function normalizeCategoryName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ");
}

function createCategorySlug(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "category"
  );
}

export function assignTransactionCategory(
  db: DrizzleDatabase,
  input: AssignCategoryInput,
): Transaction {
  return db.transaction(
    (tx) => {
      const transaction = tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, input.transactionId))
        .get();

      if (!transaction) {
        throw new CategoryAssignmentError("Transaction not found.");
      }

      const categoryType = getAssignableCategoryType(transaction);

      if (!categoryType) {
        throw new CategoryAssignmentError(
          "Categories are not applicable to this transaction.",
        );
      }

      const now = new Date(
        Math.max(Date.now(), transaction.updatedAt.getTime() + 1),
      );

      let categoryId: string;

      // 1. Assign an existing category.
      if (input.selection.kind === "EXISTING") {
        const category = tx
          .select()
          .from(categories)
          .where(eq(categories.id, input.selection.categoryId))
          .get();

        if (
          !category ||
          category.isArchived ||
          category.type !== categoryType
        ) {
          throw new CategoryAssignmentError(
            "The selected category is unavailable or incompatible.",
          );
        }

        categoryId = category.id;
      } else {
        // 2. Create a category on the fly.
        const name = normalizeCategoryName(input.selection.name);

        if (!name || name.length > 60) {
          throw new CategoryAssignmentError(
            "Category names must contain 1–60 characters.",
          );
        }

        const existingCategories = tx
          .select()
          .from(categories)
          .where(eq(categories.type, categoryType))
          .all();

        const existing = existingCategories.find(
          (category) =>
            normalizeCategoryName(category.name).toLowerCase() ===
            name.toLowerCase(),
        );

        if (existing?.isArchived) {
          throw new CategoryAssignmentError(
            "A category with this name has been archived.",
          );
        }

        if (existing) {
          // Reuse a category with the same name.
          categoryId = existing.id;
        } else {
          const baseSlug = createCategorySlug(name);

          const usedSlugs = new Set(
            existingCategories.map((category) => category.slug),
          );

          let slug = baseSlug;
          let suffix = 2;

          while (usedSlugs.has(slug)) {
            slug = `${baseSlug}-${suffix++}`;
          }

          const sortOrder =
            Math.max(
              0,
              ...existingCategories.map((category) => category.sortOrder),
            ) + 1;

          const category = tx
            .insert(categories)
            .values({
              id: generateId(),

              name,
              slug,
              type: categoryType,

              icon: "tag",
              color: categoryType === "EXPENSE" ? "#B91C1C" : "#15803D",

              isSystem: false,
              isArchived: false,

              sortOrder,
              createdAt: now,
              updatedAt: now,
            })
            .returning()
            .get();

          if (!category) {
            throw new Error("Category creation failed.");
          }

          categoryId = category.id;
        }
      }

      // 3. Classify an unknown ordinary transaction
      // through its assigned category.
      const type =
        transaction.type === "UNKNOWN" ? categoryType : transaction.type;

      // Resolve classification uncertainty automatically
      // when the available financial evidence permits it.
      const classificationResolved =
        transaction.type === "UNKNOWN" &&
        ordinaryOperations.has(transaction.operation) &&
        transaction.isFeeKnown &&
        !transaction.isTimestampEstimated &&
        transaction.balanceAfter !== null;

      // 4. Assign the category.
      const updated = tx
        .update(transactions)
        .set({
          categoryId,
          type,

          needsReview: classificationResolved ? false : transaction.needsReview,

          updatedAt: now,
        })
        .where(eq(transactions.id, transaction.id))
        .returning()
        .get();

      if (!updated) {
        throw new Error("Category assignment failed.");
      }

      applyMerchantCategoryPreferences(tx, updated, input);

      return updated;
    },
    {
      behavior: "immediate",
    },
  );
}
