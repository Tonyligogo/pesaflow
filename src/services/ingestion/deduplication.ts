import type { ParsedTransaction } from "../../parsers/types";

import type {
    DeduplicationEvidence,
    DeduplicationResult,
    FingerprintMatch,
    ReadyAccountResolution,
    ReadyTransactionAccounts,
    ReferenceTransaction,
} from "./types";

interface DeduplicationInput {
  fingerprint: string;
  parsed: ParsedTransaction;
  accounts: ReadyTransactionAccounts;
  evidence: DeduplicationEvidence;
}

export function normalizeTransactionReference(
  reference?: string | null,
): string | null {
  return reference?.trim().toUpperCase() || null;
}

export function getResolvedAccountId(
  resolution: ReadyAccountResolution | null,
): string | null {
  return resolution?.status === "RESOLVED" ? resolution.account.id : null;
}

/**
 * Confirm that an existing fingerprint belongs
 * to the currently resolved financial accounts.
 */

function fingerprintAccountsMatch(
  match: FingerprintMatch,
  accounts: ReadyTransactionAccounts,
): boolean {
  const primaryId = getResolvedAccountId(accounts.primary);

  const relatedId = getResolvedAccountId(accounts.related);

  if (!primaryId) {
    return false;
  }

  if (accounts.related && !relatedId) {
    return false;
  }

  if (accounts.relatedRole === "CREDIT_FACILITY") {
    return (
      relatedId !== null &&
      relatedId !== primaryId &&
      match.facilityAccountIds.length === 1 &&
      match.facilityAccountIds[0] === relatedId &&
      match.facilityWalletAccountIds.length === 1 &&
      match.facilityWalletAccountIds[0] === primaryId &&
      // Our current Fuliza handler prepares
      // observations, not transaction entries.
      match.transactionAccountIds.length === 0
    );
  }

  if (
    match.facilityAccountIds.length > 0 ||
    match.facilityWalletAccountIds.length > 0
  ) {
    return false;
  }

  const expectedIds = new Set([primaryId]);

  if (relatedId) {
    expectedIds.add(relatedId);
  }

  const storedIds = match.transactionAccountIds;

  if (storedIds.length === 0 || storedIds.some((id) => !expectedIds.has(id))) {
    return false;
  }

  if (!storedIds.includes(primaryId)) {
    return false;
  }

  if (accounts.relatedRole === "TRANSFER") {
    return relatedId !== null && storedIds.includes(relatedId);
  }

  return accounts.relatedRole === null && accounts.related === null;
}

function normalizeParty(value: string | null): string | null {
  return value?.trim().replace(/\s+/g, " ").toLowerCase() || null;
}

/**
 * Determine whether an existing ordinary transaction
 * agrees with the important parsed financial fields.
 *
 * Category, notes and user classification are
 * intentionally excluded.
 */
function referenceTransactionMatches(
  existing: ReferenceTransaction,
  parsed: ParsedTransaction,
): boolean {
  if (
    existing.amount !== parsed.amount ||
    existing.direction !== parsed.direction ||
    existing.currency !== parsed.currency ||
    existing.operation !== parsed.operation ||
    existing.operation === "UNKNOWN"
  ) {
    return false;
  }

  // Unknown and zero fees are not equivalent.
  const parsedFeeKnown = parsed.fee !== null;

  if (existing.isFeeKnown !== parsedFeeKnown) {
    return false;
  }

  if (parsedFeeKnown && existing.fee !== parsed.fee) {
    return false;
  }

  // Do not use estimated timestamps to establish
  // a strong reference-based match.
  if (existing.isTimestampEstimated || parsed.isTimestampEstimated) {
    return false;
  }

  if (existing.transactedAt.getTime() !== parsed.transactedAt.getTime()) {
    return false;
  }

  if (
    existing.balanceAfter !== null &&
    parsed.balanceAfter !== null &&
    existing.balanceAfter !== parsed.balanceAfter
  ) {
    return false;
  }

  const existingParty = normalizeParty(existing.counterparty);

  const parsedParty = normalizeParty(parsed.counterparty);

  if (existingParty && parsedParty && existingParty !== parsedParty) {
    return false;
  }

  return true;
}

/**
 * Confirm that both persisted entries correspond
 * to the incoming internal transfer.
 */
function findMatchingTransfer(
  parsed: ParsedTransaction,
  accounts: ReadyTransactionAccounts,
  existingTransactions: ReferenceTransaction[],
): ReferenceTransaction | null {
  const related = parsed.relatedAccount;

  if (
    accounts.relatedRole !== "TRANSFER" ||
    !accounts.related ||
    !related ||
    parsed.creditFacility ||
    parsed.provider !== "MPESA" ||
    (related.provider !== "MSHWARI" && related.provider !== "ZIIDI") ||
    existingTransactions.length !== 2 ||
    (parsed.operation !== "TRANSFER_TO_ACCOUNT" &&
      parsed.operation !== "TRANSFER_FROM_ACCOUNT")
  ) {
    return null;
  }

  const primaryId = getResolvedAccountId(accounts.primary);

  const relatedId = getResolvedAccountId(accounts.related);

  if (!primaryId || !relatedId || primaryId === relatedId) {
    return null;
  }

  const primary = existingTransactions.find(
    (entry) => entry.accountId === primaryId,
  );

  const secondary = existingTransactions.find(
    (entry) => entry.accountId === relatedId,
  );

  if (!primary || !secondary) {
    return null;
  }

  if (
    primary.type !== "TRANSFER" ||
    secondary.type !== "TRANSFER" ||
    !primary.transferGroupId ||
    primary.transferGroupId !== secondary.transferGroupId ||
    !primary.importRecordId ||
    primary.importRecordId !== secondary.importRecordId
  ) {
    return null;
  }

  const reference = normalizeTransactionReference(parsed.reference);

  if (
    !reference ||
    normalizeTransactionReference(primary.reference) !== reference ||
    normalizeTransactionReference(secondary.reference) !== reference
  ) {
    return null;
  }

  const expectedPrimaryDirection =
    parsed.operation === "TRANSFER_TO_ACCOUNT" ? "DEBIT" : "CREDIT";

  const expectedRelatedDirection =
    expectedPrimaryDirection === "DEBIT" ? "CREDIT" : "DEBIT";

  if (
    parsed.direction !== expectedPrimaryDirection ||
    related.direction !== expectedRelatedDirection
  ) {
    return null;
  }

  if (!referenceTransactionMatches(primary, parsed)) {
    return null;
  }

  // Compare the related entry from its own
  // account perspective.
  const relatedOperation =
    parsed.operation === "TRANSFER_TO_ACCOUNT"
      ? "TRANSFER_FROM_ACCOUNT"
      : "TRANSFER_TO_ACCOUNT";

  const expectedRelated: ParsedTransaction = {
    ...parsed,

    operation: relatedOperation,
    direction: expectedRelatedDirection,

    fee: 0,
    balanceAfter: related.balanceAfter,

    // Account display names may have been edited
    // since the original import.
    counterparty: null,
  };

  if (!referenceTransactionMatches(secondary, expectedRelated)) {
    return null;
  }

  return primary;
}

/**
 * Evaluate duplicate evidence without modifying
 * any database records.
 */
export function checkDeduplication({
  fingerprint,
  parsed,
  accounts,
  evidence,
}: DeduplicationInput): DeduplicationResult {
  const reference = normalizeTransactionReference(parsed.reference);

  // 1. Exact normalized message fingerprint.
  if (evidence.fingerprintMatch) {
    const match = evidence.fingerprintMatch;

    if (!fingerprintAccountsMatch(match, accounts)) {
      return {
        status: "CONFLICT",
        fingerprint,
        reference,
        existingImportId: match.importRecord.id,
        reason: "FINGERPRINT_CONFLICT",
        message:
          "This message has already been imported, but its account associations differ.",
      };
    }

    return {
      status: "DUPLICATE",
      fingerprint,
      reference,
      existingImportId: match.importRecord.id,
      matchedBy: "FINGERPRINT",
      message: "This message has already been imported.",
    };
  }

  // 2. Account-scoped transaction reference.
  const { referenceTransactions, referenceFacilityImportIds } = evidence;

  if (
    reference &&
    (referenceTransactions.length > 0 || referenceFacilityImportIds.length > 0)
  ) {
    const existingImportId =
      referenceTransactions[0]?.importRecordId ??
      referenceFacilityImportIds[0] ??
      null;

    const primaryId = getResolvedAccountId(accounts.primary);

    // Confirm properly linked internal transfer duplicates.
    if (referenceFacilityImportIds.length === 0) {
      const matchingTransfer = findMatchingTransfer(
        parsed,
        accounts,
        referenceTransactions,
      );

      if (matchingTransfer) {
        return {
          status: "DUPLICATE",
          fingerprint,
          reference,
          existingImportId: matchingTransfer.importRecordId,
          matchedBy: "REFERENCE",
          message: "A matching internal transfer already exists.",
        };
      }
    }

    // At this stage, automatically confirm reference
    // duplicates only for ordinary transactions.
    const existing =
      referenceTransactions.length === 1 ? referenceTransactions[0] : null;

    if (
      accounts.relatedRole === null &&
      accounts.related === null &&
      referenceFacilityImportIds.length === 0 &&
      existing &&
      existing.accountId === primaryId &&
      normalizeTransactionReference(existing.reference) === reference &&
      referenceTransactionMatches(existing, parsed)
    ) {
      return {
        status: "DUPLICATE",
        fingerprint,
        reference,
        existingImportId: existing.importRecordId,
        matchedBy: "REFERENCE",
        message: "A matching transaction reference already exists.",
      };
    }

    return {
      status: "CONFLICT",
      fingerprint,
      reference,
      existingImportId,
      reason: "REFERENCE_CONFLICT",
      message:
        "An existing record uses this reference, but the import requires further review.",
    };
  }

  // 3. No duplicate evidence.
  return {
    status: "NEW",
    fingerprint,
  };
}
