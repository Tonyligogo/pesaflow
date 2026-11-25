import { describe, expect, it } from "vitest";

import type { Account } from "../../src/db/schema";

import {
    getDiscoveredAccountOpeningFields,
    getTransactionMovement,
    projectAccountBalance,
    summarizeAccountBalances,
} from "../../src/services/ingestion/balance-sync";

import type {
    BalanceObservation,
    BalanceTransaction,
} from "../../src/services/ingestion/balance-sync";

const DAY_1 = new Date("2026-11-17T08:00:00Z");
const DAY_2 = new Date("2026-11-18T08:00:00Z");
const DAY_3 = new Date("2026-11-23T08:00:00Z");
const AS_OF = new Date("2026-11-25T08:00:00Z");

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "mpesa-1",
    name: "M-Pesa",
    provider: "MPESA",
    type: "MOBILE_MONEY",
    currency: "KES",

    accountIdentifier: null,

    openingBalance: 0,
    openingBalanceIsKnown: true,
    openingBalanceAt: null,

    reportedBalance: null,
    reportedBalanceAt: null,

    color: null,
    icon: null,
    isArchived: false,

    createdAt: DAY_1,
    updatedAt: DAY_1,

    ...overrides,
  };
}

function makeDiscoveredAccount(overrides: Partial<Account> = {}): Account {
  return makeAccount({
    ...getDiscoveredAccountOpeningFields(),
    ...overrides,
  });
}

function makeTransaction(
  overrides: Partial<BalanceTransaction> = {},
): BalanceTransaction {
  return {
    direction: "DEBIT",
    amount: 150000,
    fee: 2500,
    isFeeKnown: true,

    balanceAfter: 847500,
    transactedAt: DAY_1,
    isTimestampEstimated: false,

    ...overrides,
  };
}

function makeObservation(
  overrides: Partial<BalanceObservation> = {},
): BalanceObservation {
  return {
    accountId: "fuliza-1",
    walletAccountId: "mpesa-1",

    outstandingAmount: 50500,
    availableLimit: 99500,
    walletBalanceAfter: null,

    dueDate: null,

    observedAt: DAY_2,
    createdAt: DAY_2,

    isTimestampEstimated: false,

    ...overrides,
  };
}

function project(
  account: Account,
  transactions: BalanceTransaction[] = [],
  observations: BalanceObservation[] = [],
) {
  return projectAccountBalance({
    account,
    transactions,
    observations,
    asOf: AS_OF,
  });
}

describe("transaction movements", () => {
  it("deducts the principal and fee for debits", () => {
    expect(getTransactionMovement(makeTransaction())).toBe(-152500);
  });

  it("deducts the fee from credits", () => {
    expect(
      getTransactionMovement(
        makeTransaction({
          direction: "CREDIT",
        }),
      ),
    ).toBe(147500);
  });

  it("returns unknown when the fee is unknown", () => {
    expect(
      getTransactionMovement(
        makeTransaction({
          fee: 0,
          isFeeKnown: false,
        }),
      ),
    ).toBeNull();
  });

  it("rejects invalid financial values", () => {
    expect(
      getTransactionMovement(
        makeTransaction({
          amount: -100,
        }),
      ),
    ).toBeNull();
  });
});

describe("opening balances", () => {
  it("distinguishes a confirmed zero balance", () => {
    const result = project(makeAccount());

    expect(result).toMatchObject({
      effectiveBalance: 0,
      balanceSource: "CALCULATED",
      isProvisional: false,
    });
  });

  it("preserves unknown discovered balances", () => {
    const result = project(makeDiscoveredAccount());

    expect(result).toMatchObject({
      effectiveBalance: null,
      balanceSource: "UNKNOWN",
      isProvisional: true,
    });
  });

  it("infers an opening balance from a debit", () => {
    const result = project(makeDiscoveredAccount(), [makeTransaction()]);

    expect(result).toMatchObject({
      inferredOpeningBalance: 1000000,
      inferredOpeningBalanceAt: DAY_1,

      calculatedBalance: 847500,
      reportedBalance: 847500,
      effectiveBalance: 847500,

      balanceDifference: 0,
    });
  });

  it("infers an opening balance from a credit", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction({
        direction: "CREDIT",
      }),
    ]);

    expect(result.inferredOpeningBalance).toBe(700000);
  });

  it("does not overwrite a known opening balance", () => {
    const result = project(
      makeAccount({
        openingBalance: 900000,
        openingBalanceAt: DAY_1,
      }),
      [makeTransaction()],
    );

    expect(result.inferredOpeningBalance).toBeNull();

    expect(result.calculatedBalance).toBe(747500);

    expect(result.effectiveBalance).toBe(847500);
  });

  it("does not invent a balance without a snapshot", () => {
    const result = project(
      makeDiscoveredAccount({
        provider: "ZIIDI",
        type: "INVESTMENT",
      }),
      [
        makeTransaction({
          direction: "CREDIT",
          balanceAfter: null,
        }),
      ],
    );

    expect(result.effectiveBalance).toBeNull();

    expect(result.issues).toContain("OPENING_BALANCE_UNKNOWN");
  });

  it("does not infer an opening balance from an unknown fee", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction({
        fee: 0,
        isFeeKnown: false,
      }),
    ]);

    expect(result.inferredOpeningBalance).toBeNull();

    // The provider's reported balance is still usable.
    expect(result.effectiveBalance).toBe(847500);
  });
});

describe("reported balance reconciliation", () => {
  it("uses the latest snapshot regardless of import order", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction({
        transactedAt: DAY_3,
        balanceAfter: 950000,
      }),
      makeTransaction({
        transactedAt: DAY_1,
        balanceAfter: 847500,
      }),
    ]);

    expect(result.reportedBalance).toBe(950000);

    expect(result.reportedBalanceAt).toEqual(DAY_3);
  });

  it("applies subsequent transactions to a snapshot", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction(),

      makeTransaction({
        direction: "CREDIT",
        amount: 100000,
        fee: 0,
        balanceAfter: null,
        transactedAt: DAY_2,
      }),
    ]);

    expect(result.reportedBalance).toBe(847500);
    expect(result.effectiveBalance).toBe(947500);
  });

  it("does not apply the snapshot transaction twice", () => {
    const result = project(makeDiscoveredAccount(), [makeTransaction()]);

    expect(result.reconciledBalance).toBe(847500);
  });

  it("detects missing transaction history", () => {
    const result = project(
      makeAccount({
        openingBalance: 900000,
        openingBalanceAt: DAY_1,
      }),
      [makeTransaction()],
    );

    expect(result.balanceDifference).toBe(100000);

    expect(result.issues).toContain("BALANCE_DISCREPANCY");
  });

  it("excludes transactions before the opening anchor", () => {
    const result = project(
      makeAccount({
        openingBalance: 500000,
        openingBalanceAt: DAY_2,
      }),
      [
        makeTransaction({
          balanceAfter: null,
          transactedAt: DAY_1,
        }),

        makeTransaction({
          balanceAfter: null,
          transactedAt: DAY_3,
        }),
      ],
    );

    expect(result.calculatedBalance).toBe(347500);
  });

  it("prefers a newer confirmed opening balance over an older report", () => {
    const result = project(
      makeAccount({
        openingBalance: 600000,
        openingBalanceAt: DAY_2,
      }),
      [makeTransaction()],
    );

    expect(result.reportedBalance).toBe(847500);

    expect(result.effectiveBalance).toBe(600000);

    expect(result.balanceSource).toBe("CALCULATED");
  });

  it("withholds an exact balance when subsequent fees are unknown", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction(),

      makeTransaction({
        fee: 0,
        isFeeKnown: false,
        balanceAfter: null,
        transactedAt: DAY_2,
      }),
    ]);

    expect(result.reportedBalance).toBe(847500);
    expect(result.effectiveBalance).toBeNull();

    expect(result.issues).toContain("UNKNOWN_TRANSACTION_FEE");
  });

  it("detects contradictory simultaneous snapshots", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction({
        balanceAfter: 100000,
      }),
      makeTransaction({
        balanceAfter: 200000,
      }),
    ]);

    expect(result.effectiveBalance).toBeNull();

    expect(result.issues).toContain("CONFLICTING_REPORTED_BALANCES");
  });

  it("detects ambiguous same-minute transaction ordering", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction(),

      makeTransaction({
        balanceAfter: null,
      }),
    ]);

    expect(result.effectiveBalance).toBeNull();

    expect(result.issues).toContain("AMBIGUOUS_TRANSACTION_ORDER");
  });

  it("does not use estimated timestamps as reliable anchors", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction(),

      makeTransaction({
        balanceAfter: 999999,
        transactedAt: DAY_3,
        isTimestampEstimated: true,
      }),
    ]);

    expect(result.reportedBalance).toBe(847500);

    expect(result.effectiveBalance).toBeNull();

    expect(result.issues).toContain("ESTIMATED_TRANSACTION_TIMESTAMP");
  });

  it("excludes reliably dated future transactions", () => {
    const result = project(makeDiscoveredAccount(), [
      makeTransaction(),

      makeTransaction({
        balanceAfter: 999999,
        transactedAt: new Date("2026-12-01T08:00:00Z"),
      }),
    ]);

    expect(result.effectiveBalance).toBe(847500);
  });
});

describe("Fuliza liability balances", () => {
  const fuliza = makeDiscoveredAccount({
    id: "fuliza-1",
    name: "Fuliza",
    provider: "FULIZA",
    type: "OVERDRAFT",
  });

  it("represents outstanding debt as a negative balance", () => {
    const result = project(fuliza, [], [makeObservation()]);

    expect(result).toMatchObject({
      isLiability: true,
      reportedBalance: 50500,
      effectiveBalance: -50500,
      balanceSource: "REPORTED",
    });
  });

  it("excludes available credit from the effective balance", () => {
    const result = project(
      fuliza,
      [],
      [
        makeObservation({
          outstandingAmount: 50500,
          availableLimit: 500000,
        }),
      ],
    );

    expect(result.effectiveBalance).toBe(-50500);
  });

  it("recognizes fully repaid debt", () => {
    const result = project(
      fuliza,
      [],
      [
        makeObservation({
          outstandingAmount: 0,
        }),
      ],
    );

    expect(result.effectiveBalance).toBe(0);
  });

  it("preserves unknown outstanding debt", () => {
    const result = project(fuliza);

    expect(result.effectiveBalance).toBeNull();
    expect(result.isProvisional).toBe(true);
  });

  it("marks estimated debt observations as provisional", () => {
    const result = project(
      fuliza,
      [],
      [
        makeObservation({
          isTimestampEstimated: true,
        }),
      ],
    );

    expect(result.effectiveBalance).toBe(-50500);
    expect(result.isProvisional).toBe(true);

    expect(result.issues).toContain("PROVISIONAL_LIABILITY");
  });

  it("does not invent wallet movements for Fuliza events", () => {
    const result = project(
      makeDiscoveredAccount(),
      [makeTransaction()],
      [makeObservation()],
    );

    expect(result.effectiveBalance).toBe(847500);
    expect(result.isProvisional).toBe(true);

    expect(result.issues).toContain("UNRECONCILED_FULIZA_EVENT");
  });

  it("uses a reliably reported wallet balance from Fuliza", () => {
    const result = project(
      makeDiscoveredAccount(),
      [makeTransaction()],
      [
        makeObservation({
          walletBalanceAfter: 500000,
        }),
      ],
    );

    expect(result.reportedBalance).toBe(500000);
    expect(result.effectiveBalance).toBe(500000);

    expect(result.reportedBalanceAt).toEqual(DAY_2);
  });

  it("does not use estimated Fuliza wallet snapshots as reliable balances", () => {
    const result = project(
      makeDiscoveredAccount(),
      [makeTransaction()],
      [
        makeObservation({
          walletBalanceAfter: 500000,
          isTimestampEstimated: true,
        }),
      ],
    );

    expect(result.reportedBalance).toBe(847500);
    expect(result.isProvisional).toBe(true);
  });
});

describe("financial position", () => {
  const wallet = project(
    makeAccount({
      openingBalance: 500000,
    }),
  );

  const savings = project(
    makeAccount({
      id: "savings-1",
      provider: "MSHWARI",
      type: "SAVINGS",
      openingBalance: 1000000,
    }),
  );

  const fuliza = project(
    makeDiscoveredAccount({
      id: "fuliza-1",
      provider: "FULIZA",
      type: "OVERDRAFT",
    }),
    [],
    [
      makeObservation({
        outstandingAmount: 150000,
        availableLimit: 200000,
      }),
    ],
  );

  it("separates assets and liabilities", () => {
    const result = summarizeAccountBalances([wallet, savings, fuliza]);

    expect(result).toMatchObject({
      totalAssets: 1500000,
      totalLiabilities: 150000,
      netWorth: 1350000,
      totalBalance: 1350000,
      unknownAccountCount: 0,
    });
  });

  it("does not silently treat unknown balances as zero", () => {
    const ziidi = project(
      makeDiscoveredAccount({
        id: "ziidi-1",
        provider: "ZIIDI",
        type: "INVESTMENT",
      }),
    );

    const result = summarizeAccountBalances([wallet, savings, fuliza, ziidi]);

    expect(result).toMatchObject({
      knownAssets: 1500000,
      knownLiabilities: 150000,
      netWorth: null,
      totalBalance: null,
      unknownAccountCount: 1,
      isProvisional: true,
    });
  });

  it("does not calculate exact net worth with unknown debt", () => {
    const unknownDebt = project(
      makeDiscoveredAccount({
        id: "fuliza-1",
        provider: "FULIZA",
        type: "OVERDRAFT",
      }),
    );

    const result = summarizeAccountBalances([wallet, unknownDebt]);

    expect(result.netWorth).toBeNull();
    expect(result.isProvisional).toBe(true);
  });

  it("propagates provisional account balances", () => {
    const result = summarizeAccountBalances([
      wallet,
      {
        ...fuliza,
        isProvisional: true,
      },
    ]);

    expect(result.netWorth).toBe(350000);
    expect(result.isProvisional).toBe(true);

    expect(result.provisionalAccountCount).toBe(1);
  });

  it("handles negative ordinary account balances", () => {
    const negativeWallet = project(
      makeAccount({
        openingBalance: -10000,
      }),
    );

    const result = summarizeAccountBalances([savings, negativeWallet]);

    expect(result).toMatchObject({
      totalAssets: 1000000,
      totalLiabilities: 10000,
      netWorth: 990000,
    });
  });

  it("returns zero for an empty collection of accounts", () => {
    expect(summarizeAccountBalances([])).toMatchObject({
      totalAssets: 0,
      totalLiabilities: 0,
      netWorth: 0,
      unknownAccountCount: 0,
      isProvisional: false,
    });
  });
});
