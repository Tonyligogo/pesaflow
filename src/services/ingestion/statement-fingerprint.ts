import type { ImportStatementInput } from "./types";

type Digest = (value: string) => Promise<string>;

export async function createStatementFingerprint(input: ImportStatementInput, digest: Digest): Promise<string> {
  const { transaction, options } = input;
  const reference = transaction.reference?.trim().toUpperCase();
  if (!reference || !/^[A-Z0-9]{10}$/.test(reference)) throw new Error("Invalid statement receipt number.");
  if (!options.accountId.trim()) throw new Error("A statement account is required.");
  if (transaction.provider !== "MPESA" || transaction.currency !== "KES" || transaction.creditFacility) throw new Error("Unsupported statement transaction.");
  const timestamp = transaction.transactedAt.getTime();
  if (!Number.isFinite(timestamp) || transaction.isTimestampEstimated) throw new Error("Invalid statement timestamp.");
  if (!Number.isSafeInteger(transaction.amount) || transaction.amount <= 0 ||
      (transaction.fee !== null && (!Number.isSafeInteger(transaction.fee) || transaction.fee < 0)) ||
      (transaction.balanceAfter !== null && !Number.isSafeInteger(transaction.balanceAfter))) throw new Error("Invalid statement financial values.");
  const related = transaction.relatedAccount;
  if (related && related.balanceAfter !== null && !Number.isSafeInteger(related.balanceAfter)) throw new Error("Invalid related balance.");
  // Same v1 serialization as the previous phase.
  const payload = JSON.stringify([
    transaction.provider, options.accountId, options.relatedAccountId ?? null,
    reference, transaction.operation, transaction.direction, transaction.currency,
    transaction.amount, transaction.fee, transaction.balanceAfter, timestamp,
    transaction.accountIdentifier, transaction.counterparty, transaction.counterpartyIdentifier,
    transaction.paymentAccountReference, transaction.description,
    related?.provider ?? null, related?.accountIdentifier ?? null,
    related?.direction ?? null, related?.balanceAfter ?? null,
  ]);
  const fingerprint = await digest(`pesaflow:statement:v1\n${payload}`);
  if (!/^[a-f0-9]{64}$/i.test(fingerprint)) throw new Error("Invalid statement fingerprint.");
  return fingerprint.toLowerCase();
}
