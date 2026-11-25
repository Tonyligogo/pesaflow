import type { DrizzleDatabase } from "../../db/client";
import type { ParsedTransaction } from "../../parsers/types";

import { getAccounts } from "../../db/queries/accounts";

import { getWalletIdsForFacility } from "../../db/queries/credit-facility-observations";

import { resolveTransactionAccounts } from "./account-resolver";

import type { ImportMessageInput, TransactionAccountResolution } from "./types";

export async function resolveAccountsForImport(
  db: DrizzleDatabase,
  parsed: ParsedTransaction,
  input: ImportMessageInput,
): Promise<TransactionAccountResolution> {
  const accounts = await getAccounts(db, true);

  const resolution = resolveTransactionAccounts(
    accounts,
    parsed,
    input.options,
    input.message.accountId,
  );

  if (
    resolution.relatedRole !== "CREDIT_FACILITY" ||
    resolution.related?.status !== "RESOLVED"
  ) {
    return resolution;
  }

  const associatedWalletIds = getWalletIdsForFacility(
    db,
    resolution.related.account.id,
  );

  // The facility has not yet been associated
  // with a wallet.
  if (associatedWalletIds.length === 0) {
    return resolution;
  }

  const primaryId =
    resolution.primary.status === "RESOLVED"
      ? resolution.primary.account.id
      : null;

  // Prevent an existing facility from being
  // associated with a different wallet.
  if (
    !primaryId ||
    associatedWalletIds.length !== 1 ||
    associatedWalletIds[0] !== primaryId
  ) {
    return {
      ...resolution,

      related: {
        status: "INVALID_ACCOUNT",
        message:
          "This credit facility is already associated with a different wallet or has conflicting wallet associations.",
      },
    };
  }

  return resolution;
}
