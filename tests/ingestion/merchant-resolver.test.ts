import { describe, expect, it } from "vitest";

import type { Merchant } from "../../src/db/schema";

import {
    cleanMerchantName,
    getMerchantIdentity,
    normalizeMerchantName,
    resolveMerchant,
    type MerchantInput,
} from "../../src/services/ingestion/merchant-resolver";

function makeParsed(overrides: Partial<MerchantInput> = {}): MerchantInput {
  return {
    provider: "MPESA",
    operation: "BUY_GOODS",
    counterparty: "Example Supermarket",
    ...overrides,
  };
}

function makeMerchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: "merchant-1",
    name: "Example Supermarket",
    normalizedName: "example supermarket",
    defaultCategoryId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("merchant name normalization", () => {
  it("removes unnecessary whitespace", () => {
    expect(cleanMerchantName("  Example   Supermarket  ")).toBe(
      "Example Supermarket",
    );
  });

  it("normalizes capitalization", () => {
    expect(normalizeMerchantName("EXAMPLE SUPERMARKET")).toBe(
      normalizeMerchantName("Example Supermarket"),
    );
  });

  it("removes invisible characters", () => {
    expect(normalizeMerchantName("Example\u200B Supermarket")).toBe(
      "example supermarket",
    );
  });

  it("preserves meaningful name differences", () => {
    expect(normalizeMerchantName("Example Westlands")).not.toBe(
      normalizeMerchantName("Example Kilimani"),
    );
  });
});

describe("getMerchantIdentity", () => {
  it("recognizes buy-goods merchants", () => {
    expect(getMerchantIdentity(makeParsed(), "EXPENSE")).toEqual({
      name: "Example Supermarket",
      normalizedName: "example supermarket",
    });
  });

  it("recognizes Paybill expenses", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "PAY_BILL",
          counterparty: "KPLC PREPAID",
        }),
        "EXPENSE",
      ),
    ).toEqual({
      name: "KPLC PREPAID",
      normalizedName: "kplc prepaid",
    });
  });

  it("ignores unclassified Paybill payments", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "PAY_BILL",
        }),
        "UNKNOWN",
      ),
    ).toBeNull();
  });

  it("does not treat personal recipients as merchants", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "SEND_MONEY",
          counterparty: "Example Person",
        }),
        "EXPENSE",
      ),
    ).toBeNull();
  });

  it("does not treat incoming payments as merchant transactions", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "RECEIVE_MONEY",
        }),
        "INCOME",
      ),
    ).toBeNull();
  });

  it("ignores internal transfers", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "TRANSFER_TO_ACCOUNT",
          counterparty: "M-Shwari",
        }),
        "TRANSFER",
      ),
    ).toBeNull();
  });

  it("ignores Fuliza borrowing", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          operation: "OVERDRAFT_BORROWING",
          counterparty: "Fuliza",
        }),
        "LOAN_DISBURSEMENT",
      ),
    ).toBeNull();
  });

  it("ignores transactions without merchant names", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          counterparty: null,
        }),
        "EXPENSE",
      ),
    ).toBeNull();
  });

  it("ignores phone-only counterparties", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          counterparty: "+254700000001",
        }),
        "EXPENSE",
      ),
    ).toBeNull();
  });

  it("does not resolve bank merchants yet", () => {
    expect(
      getMerchantIdentity(
        makeParsed({
          provider: "KCB",
        }),
        "EXPENSE",
      ),
    ).toBeNull();
  });
});

describe("resolveMerchant", () => {
  const identity = {
    name: "Example Supermarket",
    normalizedName: "example supermarket",
  };

  it("prepares a new merchant draft", () => {
    expect(resolveMerchant(identity)).toEqual({
      status: "CREATION_REQUIRED",
      draft: {
        ...identity,
        defaultCategoryId: null,
      },
    });
  });

  it("reuses an existing merchant", () => {
    const merchant = makeMerchant();

    expect(resolveMerchant(identity, merchant)).toEqual({
      status: "RESOLVED",
      merchant,
    });
  });

  it("preserves an existing merchant category preference", () => {
    const merchant = makeMerchant({
      defaultCategoryId: "category-groceries",
    });

    expect(resolveMerchant(identity, merchant)).toMatchObject({
      status: "RESOLVED",
      merchant: {
        defaultCategoryId: "category-groceries",
      },
    });
  });

  it("rejects mismatched merchant identities", () => {
    const merchant = makeMerchant({
      normalizedName: "different supermarket",
    });

    expect(() => resolveMerchant(identity, merchant)).toThrow(
      "Merchant identity does not match",
    );
  });

  it("handles transactions without eligible merchants", () => {
    expect(resolveMerchant(null)).toEqual({
      status: "NOT_APPLICABLE",
    });
  });
});
