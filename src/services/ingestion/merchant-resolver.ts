import type { Merchant } from "../../db/schema";
import type { ParsedTransaction } from "../../parsers/types";
import type { TransactionType } from "../../types/finance";
import type { MerchantIdentity, MerchantResolution } from "./types";

export type MerchantInput = Pick<
  ParsedTransaction,
  "provider" | "operation" | "counterparty"
>;

export function cleanMerchantName(value?: string | null): string {
  return (
    value
      ?.normalize("NFKC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim() ?? ""
  );
}

export function normalizeMerchantName(value?: string | null): string {
  return cleanMerchantName(value).toLowerCase();
}

/** Resolve ordinary M-Pesa expense counterparties by exact normalized name. */
export function getMerchantIdentity(
  parsed: MerchantInput,
  type: TransactionType,
): MerchantIdentity | null {
  if (parsed.provider !== "MPESA" || type !== "EXPENSE") return null;

  if (
    parsed.operation !== "BUY_GOODS" &&
    parsed.operation !== "PAY_BILL" &&
    parsed.operation !== "SEND_MONEY"
  ) {
    return null;
  }

  // The parsed counterparty is the name, not the masked phone number.
  const name = cleanMerchantName(parsed.counterparty);
  if (!name || !/\p{L}/u.test(name)) return null;

  return { name, normalizedName: normalizeMerchantName(name) };
}

/** Resolve an existing merchant or prepare a draft without writing. */
export function resolveMerchant(
  identity: MerchantIdentity | null,
  existingMerchant: Merchant | null = null,
): MerchantResolution {
  if (!identity) return { status: "NOT_APPLICABLE" };

  if (existingMerchant) {
    if (existingMerchant.normalizedName !== identity.normalizedName) {
      throw new Error("Merchant identity does not match the existing merchant");
    }
    return { status: "RESOLVED", merchant: existingMerchant };
  }

  return {
    status: "CREATION_REQUIRED",
    draft: { ...identity, defaultCategoryId: null },
  };
}
