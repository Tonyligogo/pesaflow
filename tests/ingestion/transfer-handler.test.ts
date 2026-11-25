import { describe, expect, it } from "vitest";

import type { Account } from "../../src/db/schema";
import type { ParsedTransaction } from "../../src/parsers/types";
import type { AccountProvider } from "../../src/types/finance";

import { resolveAccount } from "../../src/services/ingestion/account-resolver";

import { prepareInternalTransfer } from "../../src/services/ingestion/transfer-handler";

import type {
    ClassifiedImportSuccess,
    ReadyTransactionAccounts,
    TransactionEntryDraft,
} from "../../src/services/ingestion/types";

const DATE = new Date("2026-11-23T11:46:00Z");

function makeDraft(provider: AccountProvider) {
  const result = resolveAccount([], { provider });

  if (result.status !== "CREATION_REQUIRED") {
    throw new Error("Expected account draft");
  }

  return result;
}

function makeAccounts(
  provider: "MSHWARI" | "ZIIDI" = "MSHWARI",
): ReadyTransactionAccounts {
  return {
    primary: makeDraft("MPESA"),
    related: makeDraft(provider),
    relatedRole: "TRANSFER",
  };
}

function makeClassification(
  overrides: Partial<ClassifiedImportSuccess> = {},
): ClassifiedImportSuccess {
  return {
    status: "CLASSIFIED",
    type: "TRANSFER",
    matchedBy: "STRUCTURAL",
    suggestedCategorySlug: null,
    categoryId: null,
    categoryMatchedBy: "NOT_APPLICABLE",
    merchant: {
      status: "NOT_APPLICABLE",
    },
    needsReview: false,
    warnings: [],
    ...overrides,
  };
}

function makeParsed(
  provider: "MSHWARI" | "ZIIDI" = "MSHWARI",
  direction: "DEBIT" | "CREDIT" = "DEBIT",
  overrides: Partial<ParsedTransaction> = {},
): ParsedTransaction {
  return {
    provider: "MPESA",
    reference: "TEST000001",

    operation:
      direction === "DEBIT" ? "TRANSFER_TO_ACCOUNT" : "TRANSFER_FROM_ACCOUNT",

    direction,
    suggestedType: "TRANSFER",

    amount: 450000,
    fee: 1000,
    currency: "KES",

    counterparty: provider === "MSHWARI" ? "M-Shwari" : "ZIIDI",

    counterpartyIdentifier: null,
    accountIdentifier: null,
    paymentAccountReference: null,

    balanceAfter: 549000,
    transactedAt: DATE,
    description: null,

    relatedAccount: {
      provider,
      accountIdentifier: null,
      direction: direction === "DEBIT" ? "CREDIT" : "DEBIT",
      balanceAfter: 650000,
    },

    needsReview: false,
    warnings: [],
    parserVersion: 5,
    isTimestampEstimated: false,

    ...overrides,
  };
}

type TransferInput = Parameters<typeof prepareInternalTransfer>[0];

function makeInput(overrides: Partial<TransferInput> = {}): TransferInput {
  const parsed = overrides.parsed ?? makeParsed();

  const provider =
    parsed.relatedAccount?.provider === "ZIIDI" ? "ZIIDI" : "MSHWARI";

  return {
    parsed,
    accounts: makeAccounts(provider),
    classification: makeClassification(),
    source: "PASTED_MESSAGE",
    ...overrides,
  };
}

function prepare(input = makeInput()) {
  const result = prepareInternalTransfer(input);

  if (result.status !== "PREPARED") {
    throw new Error(result.message);
  }

  return result;
}

function movement(entry: TransactionEntryDraft) {
  return entry.direction === "CREDIT"
    ? entry.amount - entry.fee
    : -entry.amount - entry.fee;
}

describe("prepareInternalTransfer", () => {
  const scenarios = [
    ["MSHWARI", "DEBIT", "CREDIT"],
    ["MSHWARI", "CREDIT", "DEBIT"],
    ["ZIIDI", "DEBIT", "CREDIT"],
    ["ZIIDI", "CREDIT", "DEBIT"],
  ] as const;

  it.each(scenarios)(
    "prepares a %s transfer with primary %s",
    (provider, primaryDirection, relatedDirection) => {
      const result = prepare(
        makeInput({
          parsed: makeParsed(provider, primaryDirection),
        }),
      );

      expect(result.entries).toHaveLength(2);

      expect(result.entries[0]).toMatchObject({
        accountRole: "PRIMARY",
        direction: primaryDirection,
        type: "TRANSFER",
        amount: 450000,
      });

      expect(result.entries[1]).toMatchObject({
        accountRole: "RELATED",
        direction: relatedDirection,
        type: "TRANSFER",
        amount: 450000,
      });
    },
  );

  it("allocates the fee only to the M-Pesa entry", () => {
    const { entries } = prepare();

    expect(entries[0]).toMatchObject({
      fee: 1000,
      isFeeKnown: true,
    });

    expect(entries[1]).toMatchObject({
      fee: 0,
      isFeeKnown: true,
    });
  });

  it("produces a net asset change equal to the fee", () => {
    const { entries } = prepare();

    const netMovement = movement(entries[0]) + movement(entries[1]);

    expect(netMovement).toBe(-1000);
  });

  it("preserves the fee on a credit-side M-Pesa entry", () => {
    const { entries } = prepare(
      makeInput({
        parsed: makeParsed("MSHWARI", "CREDIT"),
      }),
    );

    expect(movement(entries[0])).toBe(449000);
    expect(movement(entries[1])).toBe(-450000);

    expect(movement(entries[0]) + movement(entries[1])).toBe(-1000);
  });

  it("preserves total assets when no fee is charged", () => {
    const { entries } = prepare(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", { fee: 0 }),
      }),
    );

    expect(movement(entries[0]) + movement(entries[1])).toBe(0);
  });

  it("preserves unknown fees and requires review", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed("ZIIDI", "CREDIT", { fee: null }),
      }),
    );

    expect(result.entries[0]).toMatchObject({
      fee: 0,
      isFeeKnown: false,
      needsReview: true,
    });

    expect(result.needsReview).toBe(true);

    expect(result.warnings).toContain("The transfer fee is unknown.");
  });

  it("uses inverse account operations", () => {
    const { entries } = prepare();

    expect(entries[0].operation).toBe("TRANSFER_TO_ACCOUNT");

    expect(entries[1].operation).toBe("TRANSFER_FROM_ACCOUNT");
  });

  it("requires a shared transfer group", () => {
    const result = prepare();

    expect(result.requiresTransferGroup).toBe(true);

    expect(result.entries[0].reference).toBe(result.entries[1].reference);
  });

  it("does not assign categories or merchants", () => {
    const { entries } = prepare();

    for (const entry of entries) {
      expect(entry.categoryId).toBeNull();
      expect(entry.merchantId).toBeNull();
    }
  });

  it("preserves independent reported balances", () => {
    const { entries } = prepare();

    expect(entries[0].balanceAfter).toBe(549000);
    expect(entries[1].balanceAfter).toBe(650000);
  });

  it("does not invent missing Ziidi balances", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed("ZIIDI", "DEBIT", {
          relatedAccount: {
            provider: "ZIIDI",
            accountIdentifier: null,
            direction: "CREDIT",
            balanceAfter: null,
          },
        }),
      }),
    );

    expect(result.entries[1].balanceAfter).toBeNull();
  });

  it("preserves timestamps and import source", () => {
    const { entries } = prepare(
      makeInput({
        source: "SHARED_MESSAGE",
      }),
    );

    for (const entry of entries) {
      expect(entry.transactedAt).toEqual(DATE);
      expect(entry.source).toBe("SHARED_MESSAGE");
    }
  });

  it("preserves parser warnings", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", {
          warnings: ["Example parser warning."],
        }),
      }),
    );

    expect(result.needsReview).toBe(true);

    expect(result.warnings).toContain("Example parser warning.");
  });

  it("marks estimated timestamps for review", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", {
          isTimestampEstimated: true,
        }),
      }),
    );

    expect(result.needsReview).toBe(true);

    for (const entry of result.entries) {
      expect(entry.isTimestampEstimated).toBe(true);
    }
  });
});

describe("invalid internal transfers", () => {
  it("rejects non-transfer classifications", () => {
    const result = prepareInternalTransfer(
      makeInput({
        classification: makeClassification({
          type: "EXPENSE",
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects missing related accounts", () => {
    const result = prepareInternalTransfer(
      makeInput({
        accounts: {
          primary: makeDraft("MPESA"),
          related: null,
          relatedRole: null,
        },
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects incompatible related providers", () => {
    const result = prepareInternalTransfer(
      makeInput({
        parsed: makeParsed("MSHWARI"),
        accounts: makeAccounts("ZIIDI"),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects inconsistent directions", () => {
    const result = prepareInternalTransfer(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", {
          relatedAccount: {
            provider: "MSHWARI",
            accountIdentifier: null,
            direction: "DEBIT",
            balanceAfter: null,
          },
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects archived accounts", () => {
    const account: Account = {
      ...makeDraft("MPESA").draft,

      id: "mpesa-1",
      openingBalance: 0,
      openingBalanceAt: null,
      reportedBalance: null,
      reportedBalanceAt: null,
      isArchived: true,
      createdAt: DATE,
      updatedAt: DATE,
    };

    const result = prepareInternalTransfer(
      makeInput({
        accounts: {
          ...makeAccounts(),
          primary: {
            status: "RESOLVED",
            matchedBy: "EXPLICIT_ID",
            account,
          },
        },
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it.each([0, -100, 12.5, NaN, Infinity])(
    "rejects invalid transfer amount %s",
    (amount) => {
      const result = prepareInternalTransfer(
        makeInput({
          parsed: makeParsed("MSHWARI", "DEBIT", { amount }),
        }),
      );

      expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
    },
  );

  it("rejects negative transaction fees", () => {
    const result = prepareInternalTransfer(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", { fee: -100 }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects missing transaction references", () => {
    const result = prepareInternalTransfer(
      makeInput({
        parsed: makeParsed("MSHWARI", "DEBIT", { reference: null }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });
});
