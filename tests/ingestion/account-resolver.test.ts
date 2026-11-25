import { describe, expect, it } from "vitest";

import type { Account } from "../../src/db/schema";

import {
    isAccountResolutionReady,
    normalizeAccountIdentifier,
    resolveAccount,
    resolveTransactionAccounts,
} from "../../src/services/ingestion/account-resolver";

/**
 * Create a fictional account for unit testing.
 */
function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "account-1",
    name: "M-Pesa",
    provider: "MPESA",
    type: "MOBILE_MONEY",
    currency: "KES",
    accountIdentifier: null,
    openingBalance: 0,
    openingBalanceAt: null,
    reportedBalance: null,
    reportedBalanceAt: null,
    color: "#16A34A",
    icon: "smartphone",
    isArchived: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("normalizeAccountIdentifier", () => {
  it("normalizes Kenyan mobile numbers consistently", () => {
    expect(normalizeAccountIdentifier("MPESA", "0700000001")).toBe(
      "+254700000001",
    );

    expect(normalizeAccountIdentifier("MPESA", "254700000001")).toBe(
      "+254700000001",
    );

    expect(normalizeAccountIdentifier("MPESA", "+254 700 000 001")).toBe(
      "+254700000001",
    );
  });

  it("rejects masked identifiers", () => {
    expect(normalizeAccountIdentifier("MPESA", "070****001")).toBeNull();
  });
});

describe("resolveAccount", () => {
  it("prepares an account when none exists", () => {
    const result = resolveAccount([], {
      provider: "MPESA",
    });

    expect(result).toMatchObject({
      status: "CREATION_REQUIRED",
      draft: {
        name: "M-Pesa",
        provider: "MPESA",
        type: "MOBILE_MONEY",
        currency: "KES",
        accountIdentifier: null,
      },
    });
  });

  it("reuses a single compatible account", () => {
    const account = makeAccount();

    const result = resolveAccount([account], {
      provider: "MPESA",
    });

    expect(result).toEqual({
      status: "RESOLVED",
      account,
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",
    });
  });

  it("requires selection when multiple accounts exist", () => {
    const accounts = [
      makeAccount({ id: "personal" }),
      makeAccount({ id: "business" }),
    ];

    const result = resolveAccount(accounts, {
      provider: "MPESA",
    });

    expect(result).toMatchObject({
      status: "AMBIGUOUS",
      candidates: accounts,
    });
  });

  it("matches an exact normalized identifier", () => {
    const personal = makeAccount({
      id: "personal",
      accountIdentifier: "+254700000001",
    });

    const business = makeAccount({
      id: "business",
      accountIdentifier: "+254700000002",
    });

    const result = resolveAccount([personal, business], {
      provider: "MPESA",
      accountIdentifier: "0700000002",
    });

    expect(result).toEqual({
      status: "RESOLVED",
      account: business,
      matchedBy: "ACCOUNT_IDENTIFIER",
    });
  });

  it("accepts explicit account selection", () => {
    const account = makeAccount();

    const result = resolveAccount([account], {
      provider: "MPESA",
      explicitAccountId: account.id,
    });

    expect(result).toEqual({
      status: "RESOLVED",
      account,
      matchedBy: "EXPLICIT_ID",
    });
  });

  it("rejects an incompatible explicit account", () => {
    const account = makeAccount({
      provider: "MSHWARI",
      type: "SAVINGS",
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
      explicitAccountId: account.id,
    });

    expect(result.status).toBe("INVALID_ACCOUNT");
  });

  it("rejects conflicting explicit identifiers", () => {
    const account = makeAccount({
      accountIdentifier: "+254700000001",
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
      explicitAccountId: account.id,
      accountIdentifier: "+254700000002",
    });

    expect(result.status).toBe("INVALID_ACCOUNT");
  });

  it("does not recreate an archived account", () => {
    const account = makeAccount({
      isArchived: true,
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
    });

    expect(result.status).toBe("ACCOUNT_ARCHIVED");
  });

  it("respects disabled automatic account creation", () => {
    const result = resolveAccount([], {
      provider: "MPESA",
      allowAccountCreation: false,
    });

    expect(result.status).toBe("NOT_FOUND");
  });

  it("prepares a new account for a different identifier", () => {
    const account = makeAccount({
      accountIdentifier: "+254700000001",
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
      accountIdentifier: "+254700000002",
    });

    expect(result).toMatchObject({
      status: "CREATION_REQUIRED",
      draft: {
        accountIdentifier: "+254700000002",
      },
    });
  });

  it("requires confirmation for an unidentified account", () => {
    const account = makeAccount({
      accountIdentifier: null,
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
      accountIdentifier: "+254700000001",
    });

    expect(result.status).toBe("AMBIGUOUS");
  });

  it("does not automatically match masked identifiers", () => {
    const account = makeAccount({
      accountIdentifier: "+254700000001",
    });

    const result = resolveAccount([account], {
      provider: "MPESA",
      accountIdentifier: "070****001",
    });

    expect(result.status).toBe("AMBIGUOUS");
  });

  it("recognizes resolutions that are ready", () => {
    const result = resolveAccount([], {
      provider: "MPESA",
    });

    expect(isAccountResolutionReady(result)).toBe(true);
  });
});

describe("resolveTransactionAccounts", () => {
  it("resolves an ordinary M-Pesa transaction", () => {
    const account = makeAccount();

    const result = resolveTransactionAccounts([account], {
      provider: "MPESA",
      accountIdentifier: null,
    });

    expect(result.primary.status).toBe("RESOLVED");
    expect(result.related).toBeNull();
    expect(result.relatedRole).toBeNull();
  });

  it("prepares both accounts for an M-Shwari transfer", () => {
    const result = resolveTransactionAccounts([], {
      provider: "MPESA",
      accountIdentifier: null,
      relatedAccount: {
        provider: "MSHWARI",
        accountIdentifier: null,
        direction: "CREDIT",
        balanceAfter: null,
      },
    });

    expect(result.primary.status).toBe("CREATION_REQUIRED");

    expect(result.related).toMatchObject({
      status: "CREATION_REQUIRED",
      draft: {
        provider: "MSHWARI",
        type: "SAVINGS",
      },
    });

    expect(result.relatedRole).toBe("TRANSFER");
  });

  it("prepares a Ziidi investment account", () => {
    const result = resolveTransactionAccounts([makeAccount()], {
      provider: "MPESA",
      accountIdentifier: null,
      relatedAccount: {
        provider: "ZIIDI",
        accountIdentifier: null,
        direction: "CREDIT",
        balanceAfter: null,
      },
    });

    expect(result.related).toMatchObject({
      status: "CREATION_REQUIRED",
      draft: {
        provider: "ZIIDI",
        type: "INVESTMENT",
      },
    });
  });

  it("identifies Fuliza as a credit facility", () => {
    const result = resolveTransactionAccounts([makeAccount()], {
      provider: "MPESA",
      accountIdentifier: null,
      creditFacility: {
        provider: "FULIZA",
        outstandingAmount: 50000,
        availableLimit: 100000,
        accessFee: 200,
        dueDate: null,
      },
    });

    expect(result.related).toMatchObject({
      status: "CREATION_REQUIRED",
      draft: {
        provider: "FULIZA",
        type: "OVERDRAFT",
      },
    });

    expect(result.relatedRole).toBe("CREDIT_FACILITY");
  });

  it("stops if the primary account is ambiguous", () => {
    const result = resolveTransactionAccounts(
      [makeAccount({ id: "personal" }), makeAccount({ id: "business" })],
      {
        provider: "MPESA",
        accountIdentifier: null,
        relatedAccount: {
          provider: "MSHWARI",
          accountIdentifier: null,
          direction: "CREDIT",
          balanceAfter: null,
        },
      },
    );

    expect(result.primary.status).toBe("AMBIGUOUS");
    expect(result.related).toBeNull();
  });

  it("requires related selection for multiple wallets", () => {
    const accounts = [
      makeAccount({ id: "personal" }),
      makeAccount({ id: "business" }),
      makeAccount({
        id: "savings",
        provider: "MSHWARI",
        type: "SAVINGS",
        name: "M-Shwari",
      }),
    ];

    const result = resolveTransactionAccounts(
      accounts,
      {
        provider: "MPESA",
        accountIdentifier: null,
        relatedAccount: {
          provider: "MSHWARI",
          accountIdentifier: null,
          direction: "CREDIT",
          balanceAfter: null,
        },
      },
      {
        accountId: "personal",
      },
    );

    expect(result.primary.status).toBe("RESOLVED");
    expect(result.related?.status).toBe("AMBIGUOUS");
  });

  it("rejects conflicting primary account selections", () => {
    const result = resolveTransactionAccounts(
      [],
      {
        provider: "MPESA",
        accountIdentifier: null,
      },
      {
        accountId: "personal",
      },
      "business",
    );

    expect(result.primary.status).toBe("INVALID_ACCOUNT");
  });
});
