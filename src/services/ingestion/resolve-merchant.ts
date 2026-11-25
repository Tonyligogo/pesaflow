import type { DrizzleDatabase } from "../../db/client";
import type { ParsedTransaction } from "../../parsers/types";
import type { TransactionType } from "../../types/finance";

import { getMerchantByNormalizedName } from "../../db/queries/merchants";

import { getMerchantIdentity, resolveMerchant } from "./merchant-resolver";

import type { MerchantResolution } from "./types";

/**
 * Resolve the merchant associated with an import.
 *
 * New merchants are returned as drafts rather
 * than being inserted immediately.
 */
export function resolveMerchantForImport(
  db: DrizzleDatabase,
  parsed: ParsedTransaction,
  type: TransactionType,
): MerchantResolution {
  const identity = getMerchantIdentity(parsed, type);

  if (!identity) {
    return {
      status: "NOT_APPLICABLE",
    };
  }

  const existingMerchant = getMerchantByNormalizedName(
    db,
    identity.normalizedName,
  );

  return resolveMerchant(identity, existingMerchant);
}
