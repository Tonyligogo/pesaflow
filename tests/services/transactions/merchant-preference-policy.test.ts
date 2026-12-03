import { describe, expect, it } from "vitest";
import {
  canApplyMerchantCategoryToHistory,
  canRememberMerchantCategory,
  getValidMerchantDefaultCategoryId,
  type MerchantPreferenceTransaction,
} from "../../../src/services/transactions/merchant-preference-policy";

const payment: MerchantPreferenceTransaction = {
  merchantId: "merchant-example",
  type: "EXPENSE",
  direction: "DEBIT",
  operation: "BUY_GOODS",
  transferGroupId: null,
  reversalOfId: null,
  categoryId: null,
};
const merchant = { defaultCategoryId: "groceries" };
const category = { id: "groceries", type: "EXPENSE", isArchived: false };

describe("merchant category preferences", () => {
  it("supports merchant payments, pay bills and send money", () => {
    expect(canRememberMerchantCategory(payment)).toBe(true);
    expect(
      canRememberMerchantCategory({ ...payment, operation: "PAY_BILL" }),
    ).toBe(true);
    expect(
      canRememberMerchantCategory({ ...payment, operation: "SEND_MONEY" }),
    ).toBe(true);
  });
  it("requires a persisted merchant ID", () => {
    expect(canRememberMerchantCategory({ ...payment, merchantId: null })).toBe(
      false,
    );
  });
  it("rejects incoming payments and airtime", () => {
    for (const operation of [
      "RECEIVE_MONEY",
      "BUY_AIRTIME",
      "WITHDRAW_CASH",
    ] as const) {
      expect(canRememberMerchantCategory({ ...payment, operation })).toBe(
        false,
      );
    }
  });
  it("rejects unknown classifications and credit direction", () => {
    expect(canRememberMerchantCategory({ ...payment, type: "UNKNOWN" })).toBe(
      false,
    );
    expect(
      canRememberMerchantCategory({ ...payment, direction: "CREDIT" }),
    ).toBe(false);
  });
  it("rejects transfer and reversal relationships", () => {
    expect(
      canRememberMerchantCategory({ ...payment, transferGroupId: "transfer" }),
    ).toBe(false);
    expect(
      canRememberMerchantCategory({ ...payment, reversalOfId: "original" }),
    ).toBe(false);
  });
  it("only backfills the same merchant", () => {
    expect(canApplyMerchantCategoryToHistory(payment, "merchant-example")).toBe(
      true,
    );
    expect(canApplyMerchantCategoryToHistory(payment, "different")).toBe(false);
  });
  it("allows explicit bulk replacement of an assigned category", () => {
    expect(
      canApplyMerchantCategoryToHistory(
        { ...payment, categoryId: "existing" },
        "merchant-example",
      ),
    ).toBe(true);
  });
  it("recognizes an active compatible default", () => {
    expect(
      getValidMerchantDefaultCategoryId(merchant, category, "EXPENSE"),
    ).toBe("groceries");
  });
  it("rejects archived, missing or mismatched defaults", () => {
    expect(
      getValidMerchantDefaultCategoryId(
        merchant,
        { ...category, isArchived: true },
        "EXPENSE",
      ),
    ).toBe(null);
    expect(getValidMerchantDefaultCategoryId(merchant, null, "EXPENSE")).toBe(
      null,
    );
    expect(
      getValidMerchantDefaultCategoryId(
        merchant,
        { ...category, id: "wrong" },
        "EXPENSE",
      ),
    ).toBe(null);
    expect(
      getValidMerchantDefaultCategoryId(
        { defaultCategoryId: null },
        category,
        "EXPENSE",
      ),
    ).toBe(null);
  });
  it("rejects an incompatible category or classification", () => {
    expect(
      getValidMerchantDefaultCategoryId(
        merchant,
        { ...category, type: "INCOME" },
        "EXPENSE",
      ),
    ).toBe(null);
    expect(
      getValidMerchantDefaultCategoryId(merchant, category, "TRANSFER"),
    ).toBe(null);
  });
});

import {
  getMerchantIdentity,
  resolveMerchant,
} from "../../../src/services/ingestion/merchant-resolver";

describe("recipient name identity", () => {
  const recipient = {
    provider: "MPESA",
    operation: "SEND_MONEY",
    counterparty: "  JOHN   KAMAU ",
  } as const;
  it("normalizes send money recipients without a phone number", () => {
    expect(getMerchantIdentity(recipient, "EXPENSE")).toEqual({
      name: "JOHN KAMAU",
      normalizedName: "john kamau",
    });
    expect(
      getMerchantIdentity(
        { ...recipient, counterparty: "John Kamau" },
        "EXPENSE",
      )?.normalizedName,
    ).toBe("john kamau");
  });
  it("does not guess at similar spellings or nameless recipients", () => {
    expect(
      getMerchantIdentity(
        { ...recipient, counterparty: "John Kama" },
        "EXPENSE",
      )?.normalizedName,
    ).toBe("john kama");
    expect(
      getMerchantIdentity(
        { ...recipient, counterparty: "07****123" },
        "EXPENSE",
      ),
    ).toBe(null);
    expect(
      getMerchantIdentity({ ...recipient, counterparty: null }, "EXPENSE"),
    ).toBe(null);
  });
  it("does not resolve incoming, transfer or non-expense operations", () => {
    expect(
      getMerchantIdentity(
        { ...recipient, operation: "RECEIVE_MONEY" },
        "INCOME",
      ),
    ).toBe(null);
    expect(getMerchantIdentity(recipient, "TRANSFER")).toBe(null);
    expect(
      getMerchantIdentity(
        { ...recipient, operation: "TRANSFER_TO_ACCOUNT" },
        "EXPENSE",
      ),
    ).toBe(null);
  });
  it("creates a draft for a new recipient", () => {
    expect(resolveMerchant(getMerchantIdentity(recipient, "EXPENSE"))).toEqual({
      status: "CREATION_REQUIRED",
      draft: {
        name: "JOHN KAMAU",
        normalizedName: "john kamau",
        defaultCategoryId: null,
      },
    });
  });
});
