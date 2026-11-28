import { eq } from "drizzle-orm";

import type { DatabaseReader } from "../../db/client";
import type { ParsedTransaction } from "../../parsers/types";

import { accounts, creditFacilityObservations } from "../../db/schema";

import { getWalletIdsForFacility } from "../../db/queries/credit-facility-observations";

import { resolveTransactionAccounts } from "./account-resolver";
import { enforceSingleAccountResolution } from "./single-account-policy";

import type { ParsedImportInput, TransactionAccountResolution } from "./types";

/**
 * Resolve accounts using the current database state.
 *
 * This function is synchronous so it can run
 * inside an atomic database transaction.
 */
export function resolveAccountsForImport(
  db: DatabaseReader,
  parsed: ParsedTransaction,
  input: ParsedImportInput,
): TransactionAccountResolution {
  // Include archived accounts.
  const existingAccounts = db.select().from(accounts).all();

  const proposed = resolveTransactionAccounts(
    existingAccounts,
    parsed,
    "message" in input
      ? input.options
      : { ...input.options, provider: "MPESA", allowAccountCreation: false },
    "message" in input ? input.message.accountId : undefined,
  );

  const resolution: TransactionAccountResolution = {
    ...proposed,
    primary: enforceSingleAccountResolution(existingAccounts, proposed.primary),
    related: proposed.related
      ? enforceSingleAccountResolution(existingAccounts, proposed.related)
      : null,
  };

  if (resolution.relatedRole !== "CREDIT_FACILITY" || !resolution.related) {
    return resolution;
  }

  const primaryId =
    resolution.primary.status === "RESOLVED"
      ? resolution.primary.account.id
      : null;

  const related = resolution.related;

  if (related.status !== "RESOLVED" && related.status !== "CREATION_REQUIRED") {
    return resolution;
  }

  // Prevent an existing Fuliza facility from
  // being associated with a different wallet.
  if (related.status === "RESOLVED") {
    const walletIds = getWalletIdsForFacility(db, related.account.id);

    if (
      walletIds.length > 0 &&
      (!primaryId || walletIds.length !== 1 || walletIds[0] !== primaryId)
    ) {
      return {
        ...resolution,
        related: {
          status: "INVALID_ACCOUNT",
          message: "This Fuliza account belongs to a different wallet.",
        },
      };
    }
  }

  // Prevent a wallet that already has a Fuliza
  // association from receiving a second facility.
  if (primaryId) {
    const linkedFacilities = db
      .selectDistinct({
        accountId: creditFacilityObservations.accountId,
      })
      .from(creditFacilityObservations)
      .where(eq(creditFacilityObservations.walletAccountId, primaryId))
      .all();

    if (
      linkedFacilities.length > 0 &&
      (related.status === "CREATION_REQUIRED" ||
        (related.status === "RESOLVED" &&
          (linkedFacilities.length !== 1 ||
            linkedFacilities[0].accountId !== related.account.id)))
    ) {
      return {
        ...resolution,
        related: {
          status: "INVALID_ACCOUNT",
          message: "This wallet already has a different Fuliza association.",
        },
      };
    }
  }

  return resolution;
}
