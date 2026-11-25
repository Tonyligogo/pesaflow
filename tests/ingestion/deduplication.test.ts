import { describe, expect, it } from "vitest";

import type { Account, ImportRecord } from "../../src/db/schema";

import type { ParsedTransaction } from "../../src/parsers/types";

import type {
    DeduplicationEvidence,
    FingerprintMatch,
    ReadyTransactionAccounts,
    ReferenceTransaction,
} from "../../src/services/ingestion/types";

import { checkDeduplication } from "../../src/services/ingestion/deduplication";

const DATE = new Date("2026-11-23T11:46:00Z");
const FINGERPRINT = "a".repeat(64);

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "mpesa-1",
    name: "M-Pesa",
    provider: "MPESA",
    type: "MOBILE_MONEY",
    currency: "KES",
    accountIdentifier: null,
    openingBalance: 0,
    openingBalanceAt: null,
    reportedBalance: null,
    reportedBalanceAt: null,
    color: null,
    icon: null,
    isArchived: false,
    createdAt: DATE,
    updatedAt: DATE,
    ...overrides,
  };
}

function makeParsed(
  overrides: Partial<ParsedTransaction> = {},
): ParsedTransaction {
  return {
    provider: "MPESA",
    reference: "TEST000001",
    operation: "SEND_MONEY",
    direction: "DEBIT",
    suggestedType: "UNKNOWN",
    amount: 50000,
    fee: 1000,
    currency: "KES",
    counterparty: "Example Recipient",
    counterpartyIdentifier: null,
    accountIdentifier: null,
    paymentAccountReference: null,
    balanceAfter: 100000,
    transactedAt: DATE,
    description: "Money sent via M-Pesa",
    needsReview: true,
    warnings: [],
    parserVersion: 1,
    isTimestampEstimated: false,
    ...overrides,
  };
}

function makeImportRecord(): ImportRecord {
  return {
    id: "import-1",
    source: "PASTED_MESSAGE",
    provider: "MPESA",
    sourceIdentifier: null,
    reference: "TEST000001",
    fingerprint: FINGERPRINT,
    parserVersion: 1,
    importedAt: DATE,
  };
}

function makeTransaction(
  overrides: Partial<ReferenceTransaction> = {},
): ReferenceTransaction {
  return {
    id: "transaction-1",
    accountId: "mpesa-1",
    importRecordId: "import-1",
    reference: "TEST000001",
    amount: 50000,
    fee: 1000,
    isFeeKnown: true,
    direction: "DEBIT",
    operation: "SEND_MONEY",
    currency: "KES",
    counterparty: "Example Recipient",
    balanceAfter: 100000,
    transactedAt: DATE,
    isTimestampEstimated: false,
    type: "UNKNOWN",
    transferGroupId: null,
    ...overrides,
  };
}

function makeAccounts(
  overrides: Partial<ReadyTransactionAccounts> = {},
): ReadyTransactionAccounts {
  return {
    primary: {
      status: "RESOLVED",
      account: makeAccount(),
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",
    },
    related: null,
    relatedRole: null,
    ...overrides,
  };
}

function makeEvidence(
  overrides: Partial<DeduplicationEvidence> = {},
): DeduplicationEvidence {
  return {
    fingerprintMatch: null,
    referenceTransactions: [],
    referenceFacilityImportIds: [],
    ...overrides,
  };
}

function makeFingerprintMatch(
  overrides: Partial<FingerprintMatch> = {},
): FingerprintMatch {
  return {
    importRecord: makeImportRecord(),
    transactionAccountIds: ["mpesa-1"],
    facilityAccountIds: [],
    facilityWalletAccountIds: [],
    ...overrides,
  };
}

function check(
  overrides: Partial<Parameters<typeof checkDeduplication>[0]> = {},
) {
  return checkDeduplication({
    fingerprint: FINGERPRINT,
    parsed: makeParsed(),
    accounts: makeAccounts(),
    evidence: makeEvidence(),
    ...overrides,
  });
}

describe("checkDeduplication", () => {
  it("accepts a new transaction", () => {
    expect(check()).toEqual({
      status: "NEW",
      fingerprint: FINGERPRINT,
    });
  });

  it("detects an identical message fingerprint", () => {
    const result = check({
      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch(),
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "FINGERPRINT",
      existingImportId: "import-1",
    });
  });

  it("detects a fingerprint assigned to another account", () => {
    const result = check({
      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: ["mpesa-2"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "FINGERPRINT_CONFLICT",
    });
  });

  it("rejects assigning an existing message to a new account", () => {
    const result = check({
      accounts: makeAccounts({
        primary: {
          status: "CREATION_REQUIRED",
          draft: {
            name: "M-Pesa",
            provider: "MPESA",
            type: "MOBILE_MONEY",
            currency: "KES",
            accountIdentifier: null,
            icon: "smartphone",
            color: "#16A34A",
          },
        },
      }),

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch(),
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "FINGERPRINT_CONFLICT",
    });
  });

  it("detects a matching transaction reference", () => {
    const result = check({
      evidence: makeEvidence({
        referenceTransactions: [makeTransaction()],
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "REFERENCE",
      existingImportId: "import-1",
    });
  });

  it("detects conflicting transaction amounts", () => {
    const result = check({
      parsed: makeParsed({
        amount: 75000,
      }),

      evidence: makeEvidence({
        referenceTransactions: [makeTransaction()],
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "REFERENCE_CONFLICT",
    });
  });

  it("distinguishes an unknown fee from a known zero fee", () => {
    const result = check({
      parsed: makeParsed({
        fee: null,
      }),

      evidence: makeEvidence({
        referenceTransactions: [
          makeTransaction({
            fee: 0,
            isFeeKnown: true,
          }),
        ],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("does not confirm a reference match using an estimated timestamp", () => {
    const result = check({
      parsed: makeParsed({
        isTimestampEstimated: true,
      }),

      evidence: makeEvidence({
        referenceTransactions: [makeTransaction()],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("does not confirm a reference match belonging to another account", () => {
    const result = check({
      evidence: makeEvidence({
        referenceTransactions: [
          makeTransaction({
            accountId: "mpesa-2",
          }),
        ],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("supports messages without transaction references", () => {
    const result = check({
      parsed: makeParsed({
        reference: null,
      }),
    });

    expect(result.status).toBe("NEW");
  });
});

describe("transfer deduplication", () => {
  const transferAccounts = makeAccounts({
    related: {
      status: "RESOLVED",
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",
      account: makeAccount({
        id: "mshwari-1",
        name: "M-Shwari",
        provider: "MSHWARI",
        type: "SAVINGS",
      }),
    },
    relatedRole: "TRANSFER",
  });

  it("detects an already imported transfer", () => {
    const result = check({
      accounts: transferAccounts,

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: ["mpesa-1", "mshwari-1"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "FINGERPRINT",
    });
  });

  it("requires review when a transfer leg is missing", () => {
    const result = check({
      accounts: transferAccounts,

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: ["mpesa-1"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "FINGERPRINT_CONFLICT",
    });
  });

  it("requires review for a non-identical transfer message with the same reference", () => {
    const result = check({
      accounts: transferAccounts,

      evidence: makeEvidence({
        referenceTransactions: [
          makeTransaction(),
          makeTransaction({
            id: "transaction-2",
            accountId: "mshwari-1",
            direction: "CREDIT",
          }),
        ],
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "REFERENCE_CONFLICT",
    });
  });
});

describe("credit facility deduplication", () => {
  const facilityAccounts = makeAccounts({
    related: {
      status: "RESOLVED",
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",
      account: makeAccount({
        id: "fuliza-1",
        name: "Fuliza",
        provider: "FULIZA",
        type: "OVERDRAFT",
      }),
    },
    relatedRole: "CREDIT_FACILITY",
  });

  it("detects an already imported credit observation without a wallet transaction", () => {
    const result = check({
      accounts: facilityAccounts,

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: [],
          facilityAccountIds: ["fuliza-1"],
          facilityWalletAccountIds: ["mpesa-1"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "FINGERPRINT",
    });
  });

  it("requires review for overlapping credit facility references", () => {
    const result = check({
      accounts: facilityAccounts,

      evidence: makeEvidence({
        referenceFacilityImportIds: ["import-1"],
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "REFERENCE_CONFLICT",
    });
  });
});

describe("linked transfer reference deduplication", () => {
  const accounts = makeAccounts({
    related: {
      status: "RESOLVED",
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",

      account: makeAccount({
        id: "mshwari-1",
        name: "M-Shwari",
        provider: "MSHWARI",
        type: "SAVINGS",
      }),
    },

    relatedRole: "TRANSFER",
  });

  const parsed = makeParsed({
    operation: "TRANSFER_TO_ACCOUNT",
    suggestedType: "TRANSFER",
    direction: "DEBIT",
    counterparty: "M-Shwari",

    relatedAccount: {
      provider: "MSHWARI",
      accountIdentifier: null,
      direction: "CREDIT",
      balanceAfter: 500000,
    },
  });

  const primary = makeTransaction({
    type: "TRANSFER",
    operation: "TRANSFER_TO_ACCOUNT",
    counterparty: "M-Shwari",
    transferGroupId: "transfer-group-1",
  });

  const secondary = makeTransaction({
    id: "transaction-2",
    accountId: "mshwari-1",

    type: "TRANSFER",
    operation: "TRANSFER_FROM_ACCOUNT",
    direction: "CREDIT",

    fee: 0,
    isFeeKnown: true,

    counterparty: "M-Pesa",
    balanceAfter: 500000,

    transferGroupId: "transfer-group-1",
  });

  it("confirms a matching linked transfer", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [primary, secondary],
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "REFERENCE",
      existingImportId: "import-1",
    });
  });

  it("rejects mismatched transfer groups", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [
          primary,
          {
            ...secondary,
            transferGroupId: "different-group",
          },
        ],
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "REFERENCE_CONFLICT",
    });
  });

  it("rejects mismatched import records", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [
          primary,
          {
            ...secondary,
            importRecordId: "different-import",
          },
        ],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("rejects different transfer amounts", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [
          primary,
          {
            ...secondary,
            amount: 90000,
          },
        ],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("rejects an incomplete transfer", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [primary],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });

  it("rejects incorrectly duplicated fees", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [
          primary,
          {
            ...secondary,
            fee: primary.fee,
          },
        ],
      }),
    });

    expect(result.status).toBe("CONFLICT");
  });
});

describe("Fuliza wallet association and deduplication", () => {
  const accounts = makeAccounts({
    related: {
      status: "RESOLVED",
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",

      account: makeAccount({
        id: "fuliza-1",
        name: "Fuliza",
        provider: "FULIZA",
        type: "OVERDRAFT",
      }),
    },

    relatedRole: "CREDIT_FACILITY",
  });

  const parsed = makeParsed({
    operation: "OVERDRAFT_BORROWING",
    direction: "CREDIT",
    suggestedType: "LOAN_DISBURSEMENT",
    fee: null,
    isTimestampEstimated: true,

    creditFacility: {
      provider: "FULIZA",
      outstandingAmount: 50500,
      availableLimit: 99500,
      accessFee: 500,
      dueDate: null,
    },
  });

  it("allows a Fuliza observation alongside a matching wallet payment", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [makeTransaction()],
      }),
    });

    expect(result.status).toBe("NEW");
  });

  it("rejects an existing observation assigned to a different wallet", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: [],
          facilityAccountIds: ["fuliza-1"],
          facilityWalletAccountIds: ["mpesa-2"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "FINGERPRINT_CONFLICT",
    });
  });

  it("detects an identical Fuliza observation with matching accounts", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        fingerprintMatch: makeFingerprintMatch({
          transactionAccountIds: [],
          facilityAccountIds: ["fuliza-1"],
          facilityWalletAccountIds: ["mpesa-1"],
        }),
      }),
    });

    expect(result).toMatchObject({
      status: "DUPLICATE",
      matchedBy: "FINGERPRINT",
    });
  });

  it("requires review for overlapping facility references", () => {
    const result = check({
      parsed,
      accounts,

      evidence: makeEvidence({
        referenceTransactions: [makeTransaction()],

        referenceFacilityImportIds: ["import-1"],
      }),
    });

    expect(result).toMatchObject({
      status: "CONFLICT",
      reason: "REFERENCE_CONFLICT",
    });
  });
});
