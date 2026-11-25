import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createMessageFingerprint } from "../../src/services/ingestion/fingerprint";

async function sha256(value: string): Promise<string> {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

const fingerprint = (content: string) =>
  createMessageFingerprint(content, sha256);

describe("createMessageFingerprint", () => {
  it("generates a valid SHA-256 fingerprint", async () => {
    const result = await fingerprint("TEST000001 Confirmed. Ksh500.00 sent.");

    expect(result).toMatch(/^[a-f0-9]{64}$/);
  });

  it("generates the same fingerprint for identical messages", async () => {
    const message = "TEST000001 Confirmed. Ksh500.00 sent.";

    expect(await fingerprint(message)).toBe(await fingerprint(message));
  });

  it("ignores differences in whitespace", async () => {
    const first = "TEST000001 Confirmed. Ksh500.00 sent.";

    const second = "  TEST000001 Confirmed.\n\nKsh500.00   sent.  ";

    expect(await fingerprint(first)).toBe(await fingerprint(second));
  });

  it("ignores invisible zero-width characters", async () => {
    expect(await fingerprint("TEST000001 Confirmed.")).toBe(
      await fingerprint("TEST000001\u200B Confirmed."),
    );
  });

  it("distinguishes different amounts", async () => {
    expect(await fingerprint("Ksh500.00 sent.")).not.toBe(
      await fingerprint("Ksh750.00 sent."),
    );
  });

  it("distinguishes different confirmation codes", async () => {
    expect(await fingerprint("TEST000001 Confirmed. Ksh500.00 sent.")).not.toBe(
      await fingerprint("TEST000002 Confirmed. Ksh500.00 sent."),
    );
  });

  it("rejects empty messages", async () => {
    await expect(fingerprint("   ")).rejects.toThrow(
      "Cannot fingerprint an empty message",
    );
  });

  it("rejects an invalid hash implementation", async () => {
    await expect(
      createMessageFingerprint("Example message", async () => "invalid"),
    ).rejects.toThrow("Invalid SHA-256 fingerprint");
  });
});
