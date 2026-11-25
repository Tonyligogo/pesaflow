import { parseTransactionMessage } from "../../../src/parsers";

import type {
    ImportDuplicate,
    ImportFailure,
    ImportMessageInput,
    ImportReviewRequired,
    ImportSuccess,
} from "../../../src/services/ingestion/types";

const DATE = new Date("2026-11-23T11:46:00Z");

export function makeInput(index = 1): ImportMessageInput {
  const reference = `TEST${String(index).padStart(6, "0")}`;

  return {
    message: {
      content:
        `${reference} Confirmed. ` +
        "Ksh500.00 paid to Example Supermarket " +
        "on 23/11/26 at 2:46 PM. " +
        "New M-PESA balance is Ksh1,000.00. " +
        "Transaction cost, Ksh0.00.",

      source: "PASTED_MESSAGE",
      receivedAt: DATE,
    },
  };
}

export function makeImported(needsReview = false): ImportSuccess {
  return {
    status: "IMPORTED",

    importRecord: {
      id: "import-1",
      source: "PASTED_MESSAGE",
      provider: "MPESA",
      sourceIdentifier: null,
      reference: "TEST000001",
      fingerprint: "a".repeat(64),
      parserVersion: 5,
      importedAt: DATE,
    },

    transactions: [
      {
        id: "transaction-1",
        accountId: "mpesa-1",
        importRecordId: "import-1",
        categoryId: "system-expense-groceries",
        merchantId: null,

        reference: "TEST000001",
        amount: 50000,
        fee: 0,
        isFeeKnown: true,
        currency: "KES",

        direction: "DEBIT",
        type: "EXPENSE",
        operation: "BUY_GOODS",
        source: "PASTED_MESSAGE",

        counterparty: "Example Supermarket",
        counterpartyIdentifier: null,
        paymentAccountReference: null,
        description: null,
        notes: null,

        balanceAfter: 100000,
        transferGroupId: null,
        reversalOfId: null,

        needsReview,
        transactedAt: DATE,
        isTimestampEstimated: false,

        createdAt: DATE,
        updatedAt: DATE,
      },
    ],

    observations: [],
    warnings: [],
  };
}

export function makeDuplicate(): ImportDuplicate {
  return {
    status: "DUPLICATE",
    reference: "TEST000001",
    existingImportId: "import-1",
    message: "Already imported.",
  };
}

export function makeFailed(): ImportFailure {
  return {
    status: "FAILED",
    code: "DATABASE_ERROR",
    message: "Database import failed.",
  };
}

export function makeReviewRequired(): ImportReviewRequired {
  const parsed = parseTransactionMessage(makeInput().message);

  if (!parsed.success) {
    throw new Error("The test message could not be parsed.");
  }

  return {
    status: "REVIEW_REQUIRED",

    reason: "AMBIGUOUS_ACCOUNT",
    parsedTransaction: parsed.transaction,

    message: "Select a financial account.",
  };
}
