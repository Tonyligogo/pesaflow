import type { Category } from "../../db/schema";
import type { CategoryType, TransactionType } from "../../types/finance";
import type { CategorizationResult, CategorizationSource, CategorizationSuccess, ClassificationSuccess } from "./types";

export type CategoryCandidate = Pick<Category, "id" | "slug" | "type" | "isArchived">;

export function getAllowedCategoryType(transactionType: TransactionType): CategoryType | null {
  switch (transactionType) {
    case "INCOME": return "INCOME";
    case "EXPENSE": case "REFUND": return "EXPENSE";
    default: return null;
  }
}

export function categorizeTransaction(
  classification: ClassificationSuccess,
  categories: readonly CategoryCandidate[],
  explicitCategoryId?: string,
  merchantDefaultCategoryId?: string | null,
  operationDefaultSlug?: string | null,
): CategorizationResult {
  const allowedType = getAllowedCategoryType(classification.type);
  const warnings = [...classification.warnings];
  function finish(categoryId: string | null, categoryMatchedBy: CategorizationSource, forceReview = false): CategorizationSuccess {
    return { ...classification, categoryId, categoryMatchedBy, needsReview: classification.needsReview || forceReview, warnings: [...new Set(warnings)] };
  }
  if (!allowedType) {
    if (explicitCategoryId !== undefined) return { status: "INVALID_CLASSIFICATION", message: `${classification.type} transactions cannot have a category.` };
    return finish(null, "NOT_APPLICABLE");
  }
  if (explicitCategoryId !== undefined) {
    const category = categories.find((item) => item.id === explicitCategoryId);
    if (!category) return { status: "INVALID_CLASSIFICATION", message: "The selected category was not found." };
    if (category.isArchived) return { status: "INVALID_CLASSIFICATION", message: "The selected category is archived." };
    if (category.type !== allowedType) return { status: "INVALID_CLASSIFICATION", message: `The selected category must be an ${allowedType} category.` };
    return finish(category.id, "USER_OVERRIDE");
  }
  const eligible = (category: CategoryCandidate) => category.type === allowedType && !category.isArchived;
  if (merchantDefaultCategoryId) {
    const merchantCategory = categories.find((category) => category.id === merchantDefaultCategoryId && eligible(category));
    if (merchantCategory) return finish(merchantCategory.id, "MERCHANT_DEFAULT");
  }
  let missingSuggestion = false;
  if (classification.suggestedCategorySlug) {
    const category = categories.find((item) => item.slug === classification.suggestedCategorySlug && eligible(item));
    if (category) return finish(category.id, "RULE");
    warnings.push("The suggested category is unavailable.");
    missingSuggestion = true;
  }
  // Refunds retain the existing optional-category behavior.
  const requiresCategory = classification.type === "INCOME" || classification.type === "EXPENSE";
  if (!requiresCategory) return finish(null, "UNASSIGNED", missingSuggestion);

  // Broad operation categories are valid assignments, not unresolved items.
  if (operationDefaultSlug) {
    const category = categories.find((item) => item.slug === operationDefaultSlug && eligible(item));
    if (category) return finish(category.id, "DEFAULT", missingSuggestion);
    warnings.push("The operation's default category is unavailable.");
  }
  const generalSlug = allowedType === "EXPENSE" ? "other-expenses" : "other-income";
  const general = categories.find((item) => item.slug === generalSlug && eligible(item));
  if (general) return finish(general.id, "DEFAULT", missingSuggestion || !!operationDefaultSlug);
  warnings.push("No compatible default category is available.");
  return finish(null, "UNASSIGNED", true);
}
