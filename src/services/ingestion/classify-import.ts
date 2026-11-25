import type { DrizzleDatabase } from "../../db/client";
import type { ParsedTransaction } from "../../parsers/types";

import { getCategories, getCategoryById } from "../../db/queries/categories";

import { categorizeTransaction } from "./categorizer";
import { classifyTransaction } from "./classifier";

import { resolveMerchantForImport } from "./resolve-merchant";

import type { ClassifiedImportResult, ImportMessageOptions } from "./types";

/**
 * Classify a transaction, resolve its merchant,
 * and determine the appropriate category.
 *
 * This service performs no database writes.
 */
export async function classifyImport(
  db: DrizzleDatabase,
  parsed: ParsedTransaction,
  options: ImportMessageOptions = {},
): Promise<ClassifiedImportResult> {
  // 1. Determine the financial transaction type.
  const classification = classifyTransaction(
    parsed,
    options.classificationOverride,
  );

  if (classification.status === "INVALID_CLASSIFICATION") {
    return classification;
  }

  // 2. Identify the associated merchant.
  const merchant = resolveMerchantForImport(db, parsed, classification.type);

  // 3. Retrieve a saved merchant category.
  const merchantDefaultCategoryId =
    merchant.status === "RESOLVED" ? merchant.merchant.defaultCategoryId : null;

  // 4. Load available categories.
  let categories = await getCategories(db);

  // Retrieve an explicitly selected category
  // even if it is absent from the active list.
  if (
    options.categoryId !== undefined &&
    !categories.some((category) => category.id === options.categoryId)
  ) {
    const selectedCategory = await getCategoryById(db, options.categoryId);

    if (selectedCategory) {
      categories = [...categories, selectedCategory];
    }
  }

  // 5. Apply categorization priorities.
  const categorization = categorizeTransaction(
    classification,
    categories,
    options.categoryId,
    merchantDefaultCategoryId,
  );

  if (categorization.status === "INVALID_CLASSIFICATION") {
    return categorization;
  }

  // 6. Return the complete preparation result.
  return {
    ...categorization,
    merchant,
  };
}
