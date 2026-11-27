import * as Crypto from "expo-crypto";

import type { DatabaseReader } from "../../db/client";
import type { MessageImportSource, ParsedTransaction } from "../../parsers/types";

import {
  getFacilityAccountsForImport,
  getFacilityImportsByReference,
  getFacilityWalletAccountsForImport,
  getImportRecordByFingerprint,
  getTransactionAccountsForImport,
  getTransactionsByAccountReference,
} from "../../db/queries/import-records";

import { createMessageFingerprint } from "./fingerprint";

import {
  checkDeduplication,
  getResolvedAccountId,
  normalizeTransactionReference,
} from "./deduplication";

import { isAccountResolutionReady } from "./account-resolver";

import type {
  DeduplicationEvidence,
  DeduplicationResult,
  FingerprintMatch,
  ReadyTransactionAccounts,
  TransactionAccountResolution,
} from "./types";

/**
 * Retrieve duplicate evidence from SQLite.
 *
 * Kept synchronous so it can also be used
 * during atomic transaction persistence.
 */
export function getDeduplicationEvidence(
  db: DatabaseReader,
  fingerprint: string,
  parsed: ParsedTransaction,
  accounts: ReadyTransactionAccounts,
): DeduplicationEvidence {
  const existingImport = getImportRecordByFingerprint(db, fingerprint);

  const fingerprintMatch: FingerprintMatch | null = existingImport
    ? {
        importRecord: existingImport,

        transactionAccountIds: getTransactionAccountsForImport(
          db,
          existingImport.id,
        ),

        facilityAccountIds: getFacilityAccountsForImport(db, existingImport.id),
        facilityWalletAccountIds: getFacilityWalletAccountsForImport(
          db,
          existingImport.id,
        ),
      }
    : null;

  // Exact fingerprint matches take priority.
  if (fingerprintMatch) {
    return {
      fingerprintMatch,
      referenceTransactions: [],
      referenceFacilityImportIds: [],
    };
  }

  const reference = normalizeTransactionReference(parsed.reference);

  if (!reference) {
    return {
      fingerprintMatch: null,
      referenceTransactions: [],
      referenceFacilityImportIds: [],
    };
  }

  const primaryId = getResolvedAccountId(accounts.primary);

  const relatedId = getResolvedAccountId(accounts.related);

  const accountIds = [
    ...new Set(
      [primaryId, relatedId].filter((id): id is string => id !== null),
    ),
  ];

  const referenceTransactions = getTransactionsByAccountReference(
    db,
    accountIds,
    reference,
  );

  const referenceFacilityImportIds =
    accounts.relatedRole === "CREDIT_FACILITY" && relatedId
      ? getFacilityImportsByReference(db, relatedId, reference)
      : [];

  return {
    fingerprintMatch: null,
    referenceTransactions,
    referenceFacilityImportIds,
  };
}

/**
 * Convert completed account resolution into
 * a deduplication-ready account plan.
 */
export function requireReadyAccounts(
  resolution: TransactionAccountResolution,
): ReadyTransactionAccounts {
  const { primary, related, relatedRole } = resolution;

  if (!isAccountResolutionReady(primary)) {
    throw new Error("Primary account resolution is incomplete");
  }

  if (related !== null && !isAccountResolutionReady(related)) {
    throw new Error("Related account resolution is incomplete");
  }

  if ((relatedRole === null) !== (related === null)) {
    throw new Error("Invalid related account resolution");
  }

  return {
    primary,
    related,
    relatedRole,
  };
}

/**
 * Generate a fingerprint and check whether an
 * incoming message has already been imported.
 */
export async function deduplicateImport(
  db: DatabaseReader,
  content: string,
  parsed: ParsedTransaction,
  resolution: TransactionAccountResolution,
  source: MessageImportSource = "SMS",
): Promise<DeduplicationResult> {
  const accounts = requireReadyAccounts(resolution);

  const fingerprint = await createMessageFingerprint(content, (value) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
      encoding: Crypto.CryptoEncoding.HEX,
    }),
  );

  const evidence = getDeduplicationEvidence(db, fingerprint, parsed, accounts);

  return checkDeduplication({
    fingerprint,
    parsed,
    accounts,
    evidence,
    source,
  });
}
