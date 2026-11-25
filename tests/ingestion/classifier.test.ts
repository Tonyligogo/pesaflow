import { describe, expect, it } from "vitest";

import {
    classifyTransaction,
    type ClassificationInput,
} from "../../src/services/ingestion/classifier";

function makeParsed(
  overrides: Partial<ClassificationInput> = {},
): ClassificationInput {
  return {
    provider: "MPESA",
    operation: "SEND_MONEY",
    direction: "DEBIT",
    counterparty: null,
    needsReview: false,
    warnings: [],
    ...overrides,
  };
}

describe("classifyTransaction", () => {
  it("classifies airtime as an expense", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "BUY_AIRTIME",
      }),
    );

    expect(result).toMatchObject({
      status: "CLASSIFIED",
      type: "EXPENSE",
      matchedBy: "RULE",
      suggestedCategorySlug: "airtime-data",
      needsReview: false,
    });
  });

  it("classifies buy goods as an expense", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "BUY_GOODS",
      }),
    );

    expect(result).toMatchObject({
      type: "EXPENSE",
      suggestedCategorySlug: null,
    });
  });

  it("recognizes electricity payments", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "PAY_BILL",
        counterparty: "KPLC PREPAID",
      }),
    );

    expect(result).toMatchObject({
      type: "EXPENSE",
      suggestedCategorySlug: "utilities",
    });
  });

  it("normalizes counterparty names", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "PAY_BILL",
        counterparty: "  kplc   prepaid. ",
      }),
    );

    expect(result).toMatchObject({
      type: "EXPENSE",
      suggestedCategorySlug: "utilities",
    });
  });

  it("does not match unrelated businesses", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "PAY_BILL",
        counterparty: "KPLC ELECTRONICS",
      }),
    );

    expect(result).toMatchObject({
      type: "UNKNOWN",
      needsReview: true,
    });
  });

  it("leaves unrecognized Paybill payments unknown", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "PAY_BILL",
        counterparty: "Example Business",
      }),
    );

    expect(result).toMatchObject({
      type: "UNKNOWN",
      matchedBy: "FALLBACK",
      needsReview: true,
    });
  });

  it("does not assume money sent is an expense", () => {
    expect(classifyTransaction(makeParsed())).toMatchObject({
      type: "UNKNOWN",
      needsReview: true,
    });
  });

  it("does not assume received money is income", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "RECEIVE_MONEY",
        direction: "CREDIT",
      }),
    );

    expect(result).toMatchObject({
      type: "UNKNOWN",
      needsReview: true,
    });
  });

  it("accepts an income override for a credit", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "RECEIVE_MONEY",
        direction: "CREDIT",
      }),
      "INCOME",
    );

    expect(result).toMatchObject({
      type: "INCOME",
      matchedBy: "USER_OVERRIDE",
    });
  });

  it("rejects an income override for a debit", () => {
    expect(classifyTransaction(makeParsed(), "INCOME")).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("rejects an expense override for a credit", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "RECEIVE_MONEY",
          direction: "CREDIT",
        }),
        "EXPENSE",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("supports external transfer classification", () => {
    expect(classifyTransaction(makeParsed(), "TRANSFER")).toMatchObject({
      type: "TRANSFER",
      matchedBy: "USER_OVERRIDE",
      suggestedCategorySlug: null,
    });
  });

  it("accepts a refund override for received money", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "RECEIVE_MONEY",
          direction: "CREDIT",
        }),
        "REFUND",
      ),
    ).toMatchObject({
      type: "REFUND",
      matchedBy: "USER_OVERRIDE",
    });
  });

  it("rejects contradictory operation directions", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "BUY_GOODS",
          direction: "CREDIT",
        }),
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("preserves parser warnings and review flags", () => {
    const result = classifyTransaction(
      makeParsed({
        operation: "BUY_AIRTIME",
        needsReview: true,
        warnings: ["Transaction fee is missing."],
      }),
    );

    expect(result).toMatchObject({
      type: "EXPENSE",
      needsReview: true,
      warnings: ["Transaction fee is missing."],
    });
  });
});

describe("structural classifications", () => {
  const savingsTransfer = makeParsed({
    operation: "TRANSFER_TO_ACCOUNT",
    direction: "DEBIT",
    relatedAccount: {
      provider: "MSHWARI",
      accountIdentifier: null,
      direction: "CREDIT",
      balanceAfter: null,
    },
  });

  it("classifies an M-Shwari deposit as a transfer", () => {
    expect(classifyTransaction(savingsTransfer)).toMatchObject({
      type: "TRANSFER",
      matchedBy: "STRUCTURAL",
      suggestedCategorySlug: null,
    });
  });

  it("classifies a Ziidi withdrawal as a transfer", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "TRANSFER_FROM_ACCOUNT",
          direction: "CREDIT",
          relatedAccount: {
            provider: "ZIIDI",
            accountIdentifier: null,
            direction: "DEBIT",
            balanceAfter: null,
          },
        }),
      ),
    ).toMatchObject({
      type: "TRANSFER",
      matchedBy: "STRUCTURAL",
    });
  });

  it("prevents overriding an internal transfer", () => {
    expect(classifyTransaction(savingsTransfer, "EXPENSE")).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("rejects incomplete transfer metadata", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "TRANSFER_TO_ACCOUNT",
        }),
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("rejects transfers with matching directions", () => {
    expect(
      classifyTransaction({
        ...savingsTransfer,
        relatedAccount: {
          provider: "MSHWARI",
          accountIdentifier: null,
          direction: "DEBIT",
          balanceAfter: null,
        },
      }),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  const facility = {
    provider: "FULIZA" as const,
    outstandingAmount: 50000,
    availableLimit: 100000,
    accessFee: 200,
    dueDate: null,
  };

  it("classifies Fuliza borrowing as loan disbursement", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "OVERDRAFT_BORROWING",
          direction: "CREDIT",
          creditFacility: facility,
        }),
      ),
    ).toMatchObject({
      type: "LOAN_DISBURSEMENT",
      matchedBy: "STRUCTURAL",
      suggestedCategorySlug: null,
    });
  });

  it("classifies Fuliza repayment as loan repayment", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "OVERDRAFT_REPAYMENT",
          direction: "DEBIT",
          creditFacility: facility,
        }),
      ),
    ).toMatchObject({
      type: "LOAN_REPAYMENT",
      matchedBy: "STRUCTURAL",
    });
  });

  it("prevents classifying Fuliza borrowing as income", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "OVERDRAFT_BORROWING",
          direction: "CREDIT",
          creditFacility: facility,
        }),
        "INCOME",
      ),
    ).toMatchObject({
      status: "INVALID_CLASSIFICATION",
    });
  });

  it("requires review for reversals", () => {
    expect(
      classifyTransaction(
        makeParsed({
          operation: "REVERSAL",
          direction: "CREDIT",
        }),
      ),
    ).toMatchObject({
      type: "REVERSAL",
      needsReview: true,
    });
  });
});
