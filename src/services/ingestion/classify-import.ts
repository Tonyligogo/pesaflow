import type { DatabaseReader } from "../../db/client";
import type { ParsedTransaction } from "../../parsers/types";

import { categories } from "../../db/schema";

import { categorizeTransaction } from "./categorizer";
import { classifyTransaction } from "./classifier";
import { resolveMerchantForImport } from "./resolve-merchant";

import type { ClassifiedImportResult, ImportMessageOptions } from "./types";

/**
 * Prepare classification, merchant resolution,
 * and categorization without writing to SQLite.
 */
export function classifyImport(
  db: DatabaseReader,
  parsed: ParsedTransaction,
  options: ImportMessageOptions = {},
): ClassifiedImportResult {
  const classification = classifyTransaction(
    parsed,
    options.classificationOverride,
  );

  if (classification.status === "INVALID_CLASSIFICATION") {
    return classification;
  }

  const merchant = resolveMerchantForImport(db, parsed, classification.type);

  const merchantDefaultCategoryId =
    merchant.status === "RESOLVED" ? merchant.merchant.defaultCategoryId : null;

  // Include archived categories so explicit
  // selections can be validated accurately.
  const availableCategories = db.select().from(categories).all();

  const categorization = categorizeTransaction(
    classification,
    availableCategories,
    options.categoryId,
    merchantDefaultCategoryId,
  );

  if (categorization.status === "INVALID_CLASSIFICATION") {
    return categorization;
  }

  return {
    ...categorization,
    merchant,
  };
}
