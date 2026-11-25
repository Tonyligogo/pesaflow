import { describe, expect, it } from "vitest";

import type { ParsedTransaction } from "../../src/parsers/types";

import { resolveAccount } from "../../src/services/ingestion/account-resolver";

import { prepareFulizaEvent } from "../../src/services/ingestion/fuliza-handler";

import type {
    ClassifiedImportSuccess,
    ReadyTransactionAccounts,
} from "../../src/services/ingestion/types";

const DATE = new Date("2026-11-23T11:46:00Z");

function makeDraft(provider: "MPESA" | "FULIZA" | "MSHWARI") {
  const result = resolveAccount([], {
    provider,
  });

  if (result.status !== "CREATION_REQUIRED") {
    throw new Error("Expected account draft");
  }

  return result;
}

function makeAccounts(): ReadyTransactionAccounts {
  return {
    primary: makeDraft("MPESA"),
    related: makeDraft("FULIZA"),
    relatedRole: "CREDIT_FACILITY",
  };
}

function makeClassification(
  type: "LOAN_DISBURSEMENT" | "LOAN_REPAYMENT" = "LOAN_DISBURSEMENT",
): ClassifiedImportSuccess {
  return {
    status: "CLASSIFIED",
    type,
    matchedBy: "STRUCTURAL",
    suggestedCategorySlug: null,
    categoryId: null,
    categoryMatchedBy: "NOT_APPLICABLE",
    merchant: {
      status: "NOT_APPLICABLE",
    },
    needsReview: false,
    warnings: [],
  };
}

function makeParsed(
  overrides: Partial<ParsedTransaction> = {},
): ParsedTransaction {
  return {
    provider: "MPESA",
    reference: "TEST000001",

    operation: "OVERDRAFT_BORROWING",
    direction: "CREDIT",
    suggestedType: "LOAN_DISBURSEMENT",

    amount: 50000,
    fee: null,
    currency: "KES",

    counterparty: "Fuliza",
    counterpartyIdentifier: null,
    accountIdentifier: null,
    paymentAccountReference: null,

    balanceAfter: null,
    transactedAt: DATE,
    description: "Fuliza borrowing",

    creditFacility: {
      provider: "FULIZA",
      outstandingAmount: 50500,
      availableLimit: 99500,
      accessFee: 500,
      dueDate: "2026-12-23",
    },

    needsReview: false,
    warnings: [],
    parserVersion: 3,
    isTimestampEstimated: true,

    ...overrides,
  };
}

type PrepareInput = Parameters<typeof prepareFulizaEvent>[0];

function makeInput(overrides: Partial<PrepareInput> = {}): PrepareInput {
  return {
    parsed: makeParsed(),
    accounts: makeAccounts(),
    classification: makeClassification(),
    ...overrides,
  };
}

function prepare(input = makeInput()) {
  const result = prepareFulizaEvent(input);

  if (result.status !== "PREPARED") {
    throw new Error(result.message);
  }

  return result;
}

describe("Fuliza borrowing", () => {
  it("prepares a credit facility observation", () => {
    const result = prepare();

    expect(result.observation).toMatchObject({
      accountRole: "RELATED",
      walletAccountRole: "PRIMARY",

      operation: "OVERDRAFT_BORROWING",
      amount: 50000,

      outstandingAmount: 50500,
      availableLimit: 99500,
      accessFee: 500,

      dueDate: "2026-12-23",
    });
  });

  it("does not create a wallet credit", () => {
    const result = prepare();

    expect(result.entries).toEqual([]);

    expect(result.requiresTransferGroup).toBe(false);
  });

  it("preserves the estimated timestamp", () => {
    const result = prepare();

    expect(result.observation).toMatchObject({
      observedAt: DATE,
      isTimestampEstimated: true,
    });
  });

  it("preserves an explicitly reported wallet balance", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          balanceAfter: 10000,
        }),
      }),
    );

    expect(result.observation.walletBalanceAfter).toBe(10000);

    expect(result.entries).toHaveLength(0);
  });

  it("preserves unknown financial values", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: null,
            availableLimit: null,
            accessFee: null,
            dueDate: null,
          },
        }),
      }),
    );

    expect(result.observation).toMatchObject({
      outstandingAmount: null,
      availableLimit: null,
      accessFee: null,
      dueDate: null,
    });

    expect(result.needsReview).toBe(true);
  });

  it("preserves existing parser warnings", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          warnings: ["Example parser warning."],
        }),
      }),
    );

    expect(result.warnings).toContain("Example parser warning.");
  });

  it("does not infer debt from principal and access fee", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: 150000,
            availableLimit: 50000,
            accessFee: 500,
            dueDate: null,
          },
        }),
      }),
    );

    expect(result.observation.outstandingAmount).toBe(150000);
  });
});

describe("Fuliza repayments", () => {
  it("preserves a partial repayment", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          operation: "OVERDRAFT_REPAYMENT",
          direction: "DEBIT",
          suggestedType: "LOAN_REPAYMENT",

          amount: 20000,

          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: 30500,
            availableLimit: 119500,
            accessFee: null,
            dueDate: null,
          },
        }),

        classification: makeClassification("LOAN_REPAYMENT"),
      }),
    );

    expect(result.observation).toMatchObject({
      operation: "OVERDRAFT_REPAYMENT",
      amount: 20000,
      outstandingAmount: 30500,
    });

    expect(result.entries).toEqual([]);
  });

  it("preserves a reported zero outstanding balance", () => {
    const result = prepare(
      makeInput({
        parsed: makeParsed({
          operation: "OVERDRAFT_REPAYMENT",
          direction: "DEBIT",
          suggestedType: "LOAN_REPAYMENT",

          amount: 50500,

          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: 0,
            availableLimit: 150000,
            accessFee: null,
            dueDate: null,
          },
        }),

        classification: makeClassification("LOAN_REPAYMENT"),
      }),
    );

    expect(result.observation.outstandingAmount).toBe(0);
  });
});

describe("invalid Fuliza events", () => {
  it("rejects missing credit facility information", () => {
    const result = prepareFulizaEvent(
      makeInput({
        parsed: makeParsed({
          creditFacility: undefined,
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects incompatible account types", () => {
    const result = prepareFulizaEvent(
      makeInput({
        accounts: {
          primary: makeDraft("MPESA"),
          related: makeDraft("MSHWARI"),
          relatedRole: "CREDIT_FACILITY",
        },
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects incompatible classifications", () => {
    const result = prepareFulizaEvent(
      makeInput({
        classification: makeClassification("LOAN_REPAYMENT"),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects inconsistent directions", () => {
    const result = prepareFulizaEvent(
      makeInput({
        parsed: makeParsed({
          direction: "DEBIT",
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it.each([0, -100, 10.5, NaN, Infinity])(
    "rejects invalid event amount %s",
    (amount) => {
      const result = prepareFulizaEvent(
        makeInput({
          parsed: makeParsed({ amount }),
        }),
      );

      expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
    },
  );

  it("rejects negative outstanding debt", () => {
    const result = prepareFulizaEvent(
      makeInput({
        parsed: makeParsed({
          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: -100,
            availableLimit: 50000,
            accessFee: null,
            dueDate: null,
          },
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects invalid due dates", () => {
    const result = prepareFulizaEvent(
      makeInput({
        parsed: makeParsed({
          creditFacility: {
            provider: "FULIZA",
            outstandingAmount: 50000,
            availableLimit: 100000,
            accessFee: null,
            dueDate: "2026-02-30",
          },
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });

  it("rejects missing transaction references", () => {
    const result = prepareFulizaEvent(
      makeInput({
        parsed: makeParsed({
          reference: null,
        }),
      }),
    );

    expect(result.status).toBe("UNSUPPORTED_ACCOUNTING_OPERATION");
  });
});
