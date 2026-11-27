import type { ParsedTransaction } from "../../parsers/types";
import { compareCrossSourceTransactions } from "./compare-cross-source";

import type {
    IngestionSource,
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
  source?: IngestionSource;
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
  source?: IngestionSource,
): boolean {
  // The calling branch already verified the resolved account and reference.
  if (source && existing.source) {
    const comparison = compareCrossSourceTransactions({
      accountId: existing.accountId,
      source: existing.source,
      reference: existing.reference,
      operation: existing.operation,
      direction: existing.direction,
      amount: existing.amount,
      fee: existing.isFeeKnown ? existing.fee : null,
      currency: existing.currency,
      balanceAfter: existing.balanceAfter,
      transactedAt: existing.transactedAt,
      isTimestampEstimated: existing.isTimestampEstimated,
      counterpartyIdentifier: existing.counterpartyIdentifier ?? null,
      paymentAccountReference: existing.paymentAccountReference ?? null,
    }, {
      accountId: existing.accountId,
      source,
      reference: parsed.reference,
      operation: parsed.operation,
      direction: parsed.direction,
      amount: parsed.amount,
      fee: parsed.fee,
      currency: parsed.currency,
      balanceAfter: parsed.balanceAfter,
      transactedAt: parsed.transactedAt,
      isTimestampEstimated: parsed.isTimestampEstimated ?? false,
      counterpartyIdentifier: parsed.counterpartyIdentifier,
      paymentAccountReference: parsed.paymentAccountReference,
    });
    if (comparison.status !== "NOT_APPLICABLE") {
      return comparison.status === "MATCH";
    }
  }
  // Existing strict rules for all other source pairs.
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
  source?: IngestionSource,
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
    primary.importRecordId !== secondary.importRecordId ||
    (primary.source && secondary.source && primary.source !== secondary.source) ||
    !secondary.isFeeKnown || secondary.fee !== 0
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

  if (!referenceTransactionMatches(primary, parsed, source)) {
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
    counterpartyIdentifier: null,
    paymentAccountReference: null,
  };

  if (!referenceTransactionMatches(secondary, expectedRelated, source)) {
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
  source,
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
        source,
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
      existing.transferGroupId === null &&
      normalizeTransactionReference(existing.reference) === reference &&
      referenceTransactionMatches(existing, parsed, source)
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
