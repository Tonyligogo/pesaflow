import { and, desc, eq, isNotNull } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";

import { creditFacilityObservations } from "../schema";

export function getCreditFacilityObservations(
  db: DrizzleDatabase,
  accountId: string,
) {
  return db
    .select()
    .from(creditFacilityObservations)
    .where(eq(creditFacilityObservations.accountId, accountId))
    .orderBy(
      desc(creditFacilityObservations.observedAt),
      desc(creditFacilityObservations.createdAt),
    )
    .all();
}

export function getCreditFacilityObservationsByImport(
  db: DrizzleDatabase,
  importRecordId: string,
) {
  return db
    .select()
    .from(creditFacilityObservations)
    .where(eq(creditFacilityObservations.importRecordId, importRecordId))
    .all();
}

/**
 * Find wallets previously associated with a
 * particular Fuliza account.
 */
export function getWalletIdsForFacility(
  db: DrizzleDatabase,
  accountId: string,
): string[] {
  const rows = db
    .selectDistinct({
      walletAccountId: creditFacilityObservations.walletAccountId,
    })
    .from(creditFacilityObservations)
    .where(
      and(
        eq(creditFacilityObservations.accountId, accountId),
        isNotNull(creditFacilityObservations.walletAccountId),
      ),
    )
    .all();

  return rows
    .map((row) => row.walletAccountId)
    .filter((id): id is string => id !== null);
}
