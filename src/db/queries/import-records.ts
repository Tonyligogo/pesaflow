import { and, eq, inArray } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";

import {
    creditFacilityObservations,
    importRecords,
    transactions,
} from "../schema";

export function getImportRecordByFingerprint(
  db: DrizzleDatabase,
  fingerprint: string,
) {
  return (
    db
      .select()
      .from(importRecords)
      .where(eq(importRecords.fingerprint, fingerprint))
      .get() ?? null
  );
}

export function getImportRecordById(db: DrizzleDatabase, id: string) {
  return (
    db.select().from(importRecords).where(eq(importRecords.id, id)).get() ??
    null
  );
}

export function getTransactionAccountsForImport(
  db: DrizzleDatabase,
  importRecordId: string,
): string[] {
  const rows = db
    .select({
      accountId: transactions.accountId,
    })
    .from(transactions)
    .where(eq(transactions.importRecordId, importRecordId))
    .all();

  return [...new Set(rows.map((row) => row.accountId))];
}

export function getFacilityAccountsForImport(
  db: DrizzleDatabase,
  importRecordId: string,
): string[] {
  const rows = db
    .select({
      accountId: creditFacilityObservations.accountId,
    })
    .from(creditFacilityObservations)
    .where(eq(creditFacilityObservations.importRecordId, importRecordId))
    .all();

  return [...new Set(rows.map((row) => row.accountId))];
}

/**
 * Find transactions with the same confirmation code
 * across the resolved financial accounts.
 */
export function getTransactionsByAccountReference(
  db: DrizzleDatabase,
  accountIds: string[],
  reference: string,
) {
  if (accountIds.length === 0) {
    return [];
  }

  return db
    .select()
    .from(transactions)
    .where(
      and(
        inArray(transactions.accountId, accountIds),
        eq(transactions.reference, reference),
      ),
    )
    .all();
}

/**
 * Find previously imported credit facility observations
 * with the same reference.
 */
export function getFacilityImportsByReference(
  db: DrizzleDatabase,
  accountId: string,
  reference: string,
): string[] {
  const rows = db
    .select({
      importRecordId: creditFacilityObservations.importRecordId,
    })
    .from(creditFacilityObservations)
    .innerJoin(
      importRecords,
      eq(creditFacilityObservations.importRecordId, importRecords.id),
    )
    .where(
      and(
        eq(creditFacilityObservations.accountId, accountId),
        eq(importRecords.reference, reference),
      ),
    )
    .all();

  return [...new Set(rows.map((row) => row.importRecordId))];
}

export function getFacilityWalletAccountsForImport(
  db: DrizzleDatabase,
  importRecordId: string,
): string[] {
  const rows = db
    .select({
      walletAccountId: creditFacilityObservations.walletAccountId,
    })
    .from(creditFacilityObservations)
    .where(eq(creditFacilityObservations.importRecordId, importRecordId))
    .all();

  return [
    ...new Set(
      rows
        .map((row) => row.walletAccountId)
        .filter((id): id is string => id !== null),
    ),
  ];
}
