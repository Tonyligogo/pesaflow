import type { Category } from "../../db/schema";

import type { CategoryType, TransactionType } from "../../types/finance";

import type {
    CategorizationResult,
    CategorizationSource,
    CategorizationSuccess,
    ClassificationSuccess,
} from "./types";

export type CategoryCandidate = Pick<
  Category,
  "id" | "slug" | "type" | "isArchived"
>;

export function getAllowedCategoryType(
  transactionType: TransactionType,
): CategoryType | null {
  switch (transactionType) {
    case "INCOME":
      return "INCOME";

    case "EXPENSE":
    case "REFUND":
      return "EXPENSE";

    default:
      return null;
  }
}

export function categorizeTransaction(
  classification: ClassificationSuccess,
  categories: readonly CategoryCandidate[],
  explicitCategoryId?: string,
  merchantDefaultCategoryId?: string | null,
): CategorizationResult {
  const allowedType = getAllowedCategoryType(classification.type);

  const warnings = [...classification.warnings];

  function finish(
    categoryId: string | null,
    categoryMatchedBy: CategorizationSource,
    forceReview = false,
  ): CategorizationSuccess {
    return {
      ...classification,
      categoryId,
      categoryMatchedBy,
      needsReview: classification.needsReview || forceReview,
      warnings: [...new Set(warnings)],
    };
  }

  // 1. Reject categories for transaction types
  // that should not have categories.
  if (!allowedType) {
    if (explicitCategoryId !== undefined) {
      return {
        status: "INVALID_CLASSIFICATION",
        message: `${classification.type} transactions cannot have a category.`,
      };
    }

    return finish(null, "NOT_APPLICABLE");
  }

  // 2. Validate an explicitly selected category.
  if (explicitCategoryId !== undefined) {
    const category = categories.find((item) => item.id === explicitCategoryId);

    if (!category) {
      return {
        status: "INVALID_CLASSIFICATION",
        message: "The selected category was not found.",
      };
    }

    if (category.isArchived) {
      return {
        status: "INVALID_CLASSIFICATION",
        message: "The selected category is archived.",
      };
    }

    if (category.type !== allowedType) {
      return {
        status: "INVALID_CLASSIFICATION",
        message: `The selected category must be an ${allowedType} category.`,
      };
    }

    return finish(category.id, "USER_OVERRIDE");
  }

  if (merchantDefaultCategoryId) {
    const merchantCategory = categories.find(
      (category) =>
        category.id === merchantDefaultCategoryId &&
        category.type === allowedType &&
        !category.isArchived,
    );

    if (merchantCategory) {
      return finish(merchantCategory.id, "MERCHANT_DEFAULT");
    }
  }

  // 3. Apply the classifier's suggested category.
  if (classification.suggestedCategorySlug) {
    const category = categories.find(
      (item) =>
        item.slug === classification.suggestedCategorySlug &&
        item.type === allowedType &&
        !item.isArchived,
    );

    if (category) {
      return finish(category.id, "RULE");
    }

    warnings.push("The suggested category is unavailable.");
  }

  // 4. Leave uncategorized transactions unassigned.
  // Refund categories are optional.
  const requiresCategory =
    classification.type === "INCOME" || classification.type === "EXPENSE";

  if (requiresCategory) {
    warnings.push("This transaction requires a category.");
  }

  return finish(
    null,
    "UNASSIGNED",
    requiresCategory || classification.suggestedCategorySlug !== null,
  );
}
