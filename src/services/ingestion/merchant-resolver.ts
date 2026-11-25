import type { Merchant } from "../../db/schema";
import type { ParsedTransaction } from "../../parsers/types";
import type { TransactionType } from "../../types/finance";

import type { MerchantIdentity, MerchantResolution } from "./types";

export type MerchantInput = Pick<
  ParsedTransaction,
  "provider" | "operation" | "counterparty"
>;

/**
 * Clean the merchant name for display purposes.
 */
export function cleanMerchantName(value?: string | null): string {
  return (
    value
      ?.normalize("NFKC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim() ?? ""
  );
}

/**
 * Generate the stable merchant lookup key.
 */
export function normalizeMerchantName(value?: string | null): string {
  return cleanMerchantName(value).toLowerCase();
}

/**
 * Determine whether a parsed transaction contains
 * an eligible merchant identity.
 */
export function getMerchantIdentity(
  parsed: MerchantInput,
  type: TransactionType,
): MerchantIdentity | null {
  // Bank merchant resolution will be added later.
  if (parsed.provider !== "MPESA") {
    return null;
  }

  // Only recognized expenses are eligible.
  if (type !== "EXPENSE") {
    return null;
  }

  // Avoid converting personal contacts and financial
  // accounts into merchants.
  if (parsed.operation !== "BUY_GOODS" && parsed.operation !== "PAY_BILL") {
    return null;
  }

  const name = cleanMerchantName(parsed.counterparty);

  // Reject empty names, phone-only counterparties
  // and identifiers that contain no letters.
  if (!name || !/\p{L}/u.test(name)) {
    return null;
  }

  return {
    name,
    normalizedName: normalizeMerchantName(name),
  };
}

/**
 * Resolve an existing merchant or prepare a draft.
 *
 * This function does not modify the database.
 */
export function resolveMerchant(
  identity: MerchantIdentity | null,
  existingMerchant: Merchant | null = null,
): MerchantResolution {
  if (!identity) {
    return {
      status: "NOT_APPLICABLE",
    };
  }

  if (existingMerchant) {
    if (existingMerchant.normalizedName !== identity.normalizedName) {
      throw new Error("Merchant identity does not match the existing merchant");
    }

    return {
      status: "RESOLVED",
      merchant: existingMerchant,
    };
  }

  return {
    status: "CREATION_REQUIRED",
    draft: {
      ...identity,
      defaultCategoryId: null,
    },
  };
}
