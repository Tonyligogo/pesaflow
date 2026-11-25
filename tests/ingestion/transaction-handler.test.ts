import { describe, expect, it } from "vitest";

import type { ParsedTransaction } from "../../src/parsers/types";

import { resolveAccount } from "../../src/services/ingestion/account-resolver";

import { prepareOrdinaryTransaction } from "../../src/services/ingestion/transaction-handler";

import type { ClassifiedImportSuccess } from "../../src/services/ingestion/types";

const DATE = new Date("2026-11-23T11:46:00Z");

function makeParsed(
  overrides: Partial<ParsedTransaction> = {},
): ParsedTransaction {
  return {
    provider: "MPESA",
    reference: "TEST000001",

    operation: "BUY_GOODS",
    direction: "DEBIT",
    suggestedType: "EXPENSE",

    amount: 50000,
    fee: 1000,
    currency: "KES",

    counterparty: "Example Supermarket",
    counterpartyIdentifier: null,
    accountIdentifier: null,
    paymentAccountReference: null,

    balanceAfter: 100000,
    transactedAt: DATE,

    description: "Payment via M-Pesa",

    needsReview: false,
    warnings: [],
    parserVersion: 5,
    isTimestampEstimated: false,

    ...overrides,
  };
}

function makeClassification(
  overrides: Partial<ClassifiedImportSuccess> = {},
): ClassifiedImportSuccess {
  return {
    status: "CLASSIFIED",

    type: "EXPENSE",
    matchedBy: "RULE",

    suggestedCategorySlug: null,
    categoryId: "system-expense-groceries",
    categoryMatchedBy: "USER_OVERRIDE",

    merchant: {
      status: "NOT_APPLICABLE",
    },

    needsReview: false,
    warnings: [],

    ...overrides,
  };
}

function makeInput(
  parsed = makeParsed(),
  classification = makeClassification(),
) {
  const primary = resolveAccount([], {
    provider: "MPESA",
  });

  if (primary.status !== "CREATION_REQUIRED") {
    throw new Error("Expected account draft");
  }

  return {
    parsed,

    accounts: {
      primary,
      related: null,
      relatedRole: null,
    },

    classification,

    source: "PASTED_MESSAGE" as const,
  };
}

describe("prepareOrdinaryTransaction", () => {
  it("prepares a single expense entry", () => {
    const result = prepareOrdinaryTransaction(makeInput());

    expect(result).toMatchObject({
      status: "PREPARED",
      requiresTransferGroup: false,

      entries: [
        {
          accountRole: "PRIMARY",
          type: "EXPENSE",
          direction: "DEBIT",
          amount: 50000,
          fee: 1000,
          isFeeKnown: true,
          categoryId: "system-expense-groceries",
          reference: "TEST000001",
          balanceAfter: 100000,
        },
      ],
    });
  });

  it("prepares an incoming payment", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          operation: "RECEIVE_MONEY",
          direction: "CREDIT",
        }),

        makeClassification({
          type: "INCOME",
          categoryId: "system-income-salary",
        }),
      ),
    );

    expect(result).toMatchObject({
      status: "PREPARED",

      entries: [
        {
          type: "INCOME",
          direction: "CREDIT",
        },
      ],
    });
  });

  it("preserves unknown transaction fees", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          fee: null,
        }),
      ),
    );

    expect(result).toMatchObject({
      status: "PREPARED",
      needsReview: true,

      entries: [
        {
          fee: 0,
          isFeeKnown: false,
          needsReview: true,
        },
      ],
    });
  });

  it("preserves Paybill account references", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          operation: "PAY_BILL",
          counterparty: "Example Utility",
          paymentAccountReference: "EXAMPLE123",
        }),
      ),
    );

    expect(result).toMatchObject({
      status: "PREPARED",

      entries: [
        {
          operation: "PAY_BILL",
          paymentAccountReference: "EXAMPLE123",
        },
      ],
    });
  });

  it("allows unclassified transactions to be saved for review", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          operation: "SEND_MONEY",
        }),

        makeClassification({
          type: "UNKNOWN",
          categoryId: null,
        }),
      ),
    );

    expect(result).toMatchObject({
      status: "PREPARED",
      needsReview: true,

      entries: [
        {
          type: "UNKNOWN",
          needsReview: true,
        },
      ],
    });
  });

  it("rejects inconsistent directions", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          direction: "CREDIT",
        }),
      ),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects invalid financial amounts", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          amount: -100,
        }),
      ),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects incomplete reversal processing", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          operation: "REVERSAL",
        }),

        makeClassification({
          type: "REVERSAL",
          categoryId: null,
        }),
      ),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("does not process internal transfers as ordinary transactions", () => {
    const result = prepareOrdinaryTransaction(
      makeInput(
        makeParsed({
          operation: "TRANSFER_TO_ACCOUNT",

          relatedAccount: {
            provider: "MSHWARI",
            accountIdentifier: null,
            direction: "CREDIT",
            balanceAfter: null,
          },
        }),
      ),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });
});
