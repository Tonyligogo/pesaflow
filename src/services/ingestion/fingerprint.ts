import { normalizeMessage } from "../../parsers/utils/text";

export type Sha256Digest = (value: string) => Promise<string>;

/**
 * Generate a stable fingerprint for a transaction message.
 *
 * The fingerprint must not depend on:
 * - Import source
 * - Import timestamp
 * - SMS device identifier
 * - Parser version
 * - Selected financial account
 */
export async function createMessageFingerprint(
  content: string,
  digest: Sha256Digest,
): Promise<string> {
  const normalized = normalizeMessage(content);

  if (!normalized) {
    throw new Error("Cannot fingerprint an empty message");
  }

  const fingerprint = await digest(`pesaflow:message:v1\n${normalized}`);

  if (!/^[a-f0-9]{64}$/i.test(fingerprint)) {
    throw new Error("Invalid SHA-256 fingerprint");
  }

  return fingerprint.toLowerCase();
}
