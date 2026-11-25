import type { Account } from "../../db/schema";
import type { AccountProvider } from "../../types/finance";

import type { ParsedTransaction } from "../../parsers/types";
import { getAccountDefaults } from "./account-defaults";

import type {
    AccountResolutionRequest,
    AccountResolutionResult,
    ImportMessageOptions,
    ReadyAccountResolution,
    TransactionAccountResolution,
} from "./types";

/**
 * Normalize a reliable account identifier.
 *
 * Masked identifiers must not be used as unique
 * account identifiers.
 */
export function normalizeAccountIdentifier(
  provider: AccountProvider,
  identifier?: string | null,
): string | null {
  const value = identifier?.trim();

  if (!value || /[*•●…]|x{2,}/i.test(value)) {
    return null;
  }

  if (provider === "MPESA") {
    const phone = value.replace(/[\s()-]/g, "");

    if (/^0[17]\d{8}$/.test(phone)) {
      return `+254${phone.slice(1)}`;
    }

    if (/^254[17]\d{8}$/.test(phone)) {
      return `+${phone}`;
    }

    if (/^\+254[17]\d{8}$/.test(phone)) {
      return phone;
    }

    return null;
  }

  return value;
}

/**
 * Determine whether resolution can proceed
 * without additional user input.
 */
export function isAccountResolutionReady(
  result: AccountResolutionResult,
): result is ReadyAccountResolution {
  return result.status === "RESOLVED" || result.status === "CREATION_REQUIRED";
}

function archivedResult(account: Account): AccountResolutionResult {
  return {
    status: "ACCOUNT_ARCHIVED",
    account,
    message: "Restore this account before importing transactions.",
  };
}

function reviewCandidates(
  candidates: Account[],
  message: string,
): AccountResolutionResult {
  if (candidates.length === 1 && candidates[0].isArchived) {
    return archivedResult(candidates[0]);
  }

  return {
    status: "AMBIGUOUS",
    candidates,
    message,
  };
}

/**
 * Resolve an existing account or prepare a new account.
 *
 * This function never modifies the database.
 */
export function resolveAccount(
  accounts: readonly Account[],
  request: AccountResolutionRequest,
): AccountResolutionResult {
  const {
    provider,
    accountIdentifier,
    explicitAccountId,
    allowAccountCreation = true,
    requireExplicitMatch = false,
  } = request;

  const defaults = getAccountDefaults(provider);

  if (!defaults) {
    return {
      status: "INVALID_ACCOUNT",
      message: `Unsupported account provider: ${provider}`,
    };
  }

  const identifier = normalizeAccountIdentifier(provider, accountIdentifier);

  // An identifier was supplied, but it is not reliable.
  const hasUnreliableIdentifier =
    Boolean(accountIdentifier?.trim()) && identifier === null;

  const compatibleAccounts = accounts.filter(
    (account) =>
      account.provider === provider &&
      account.type === defaults.type &&
      account.currency === defaults.currency,
  );

  // 1. Explicit account selection.
  if (explicitAccountId !== undefined) {
    const account = accounts.find((item) => item.id === explicitAccountId);

    if (!account) {
      return {
        status: "INVALID_ACCOUNT",
        message: "The selected account does not exist.",
      };
    }

    if (!compatibleAccounts.some((item) => item.id === account.id)) {
      return {
        status: "INVALID_ACCOUNT",
        message: "The selected account is incompatible with this transaction.",
      };
    }

    if (account.isArchived) {
      return archivedResult(account);
    }

    const existingIdentifier = normalizeAccountIdentifier(
      provider,
      account.accountIdentifier,
    );

    if (identifier && existingIdentifier && identifier !== existingIdentifier) {
      return {
        status: "INVALID_ACCOUNT",
        message:
          "The selected account identifier does not match the transaction.",
      };
    }

    return {
      status: "RESOLVED",
      account,
      matchedBy: "EXPLICIT_ID",
    };
  }

  // 2. Match a reliable account identifier.
  if (identifier) {
    const exactMatches = compatibleAccounts.filter(
      (account) =>
        normalizeAccountIdentifier(provider, account.accountIdentifier) ===
        identifier,
    );

    if (exactMatches.length > 1) {
      return reviewCandidates(
        exactMatches,
        "Multiple accounts have the same identifier.",
      );
    }

    if (exactMatches.length === 1) {
      const account = exactMatches[0];

      if (account.isArchived) {
        return archivedResult(account);
      }

      return {
        status: "RESOLVED",
        account,
        matchedBy: "ACCOUNT_IDENTIFIER",
      };
    }

    // An unidentified account might already belong
    // to this identifier. Avoid creating a duplicate.
    const unidentifiedAccounts = compatibleAccounts.filter(
      (account) =>
        normalizeAccountIdentifier(provider, account.accountIdentifier) ===
        null,
    );

    if (unidentifiedAccounts.length > 0) {
      return reviewCandidates(
        unidentifiedAccounts,
        "An existing account has no reliable identifier. Confirm whether it belongs to this transaction.",
      );
    }
  }

  // 3. Fall back to provider-based matching only
  // when no account identifier was supplied.
  if (!identifier && compatibleAccounts.length > 0) {
    if (
      requireExplicitMatch ||
      hasUnreliableIdentifier ||
      compatibleAccounts.length > 1
    ) {
      return reviewCandidates(
        compatibleAccounts,
        "Select the account that belongs to this transaction.",
      );
    }

    const account = compatibleAccounts[0];

    if (account.isArchived) {
      return archivedResult(account);
    }

    return {
      status: "RESOLVED",
      account,
      matchedBy: "SINGLE_PROVIDER_ACCOUNT",
    };
  }

  // 4. Prevent anonymous account creation when
  // explicit identification is required.
  if (requireExplicitMatch && !identifier) {
    return {
      status: "NOT_FOUND",
      message: "An explicitly identified account is required.",
    };
  }

  // 5. Prepare a new account.
  if (!allowAccountCreation) {
    return {
      status: "NOT_FOUND",
      message: `No matching ${defaults.name} account was found.`,
    };
  }

  return {
    status: "CREATION_REQUIRED",
    draft: {
      name: defaults.name,
      provider,
      type: defaults.type,
      currency: defaults.currency,
      accountIdentifier: identifier,
      icon: defaults.icon,
      color: defaults.color,
    },
  };
}

type ParsedAccountInformation = Pick<
  ParsedTransaction,
  "provider" | "accountIdentifier" | "relatedAccount" | "creditFacility"
>;

/**
 * Resolve all accounts affected by a parsed message.
 */
export function resolveTransactionAccounts(
  accounts: readonly Account[],
  parsed: ParsedAccountInformation,
  options: ImportMessageOptions = {},
  messageAccountId?: string,
): TransactionAccountResolution {
  const allowAccountCreation = options.allowAccountCreation ?? true;

  // Fuliza is associated with an M-Pesa wallet,
  // rather than being an independent cash wallet.
  const primaryProvider =
    parsed.provider === "FULIZA" && parsed.creditFacility?.provider === "FULIZA"
      ? "MPESA"
      : parsed.provider;

  const relatedRole: TransactionAccountResolution["relatedRole"] =
    parsed.relatedAccount
      ? "TRANSFER"
      : parsed.creditFacility
        ? "CREDIT_FACILITY"
        : null;

  // Avoid silently accepting conflicting selections.
  if (
    options.accountId !== undefined &&
    messageAccountId !== undefined &&
    options.accountId !== messageAccountId
  ) {
    return {
      primary: {
        status: "INVALID_ACCOUNT",
        message: "Conflicting primary account selections were supplied.",
      },
      related: null,
      relatedRole,
    };
  }

  // Resolve the primary account.
  const primary = resolveAccount(accounts, {
    provider: primaryProvider,
    accountIdentifier: parsed.accountIdentifier,
    explicitAccountId: options.accountId ?? messageAccountId,
    allowAccountCreation,
  });

  // Do not continue until primary resolution succeeds.
  if (!isAccountResolutionReady(primary)) {
    return {
      primary,
      related: null,
      relatedRole,
    };
  }

  // Determine the related provider.
  const relatedProvider =
    parsed.relatedAccount?.provider ?? parsed.creditFacility?.provider;

  if (!relatedProvider) {
    return {
      primary,
      related: null,
      relatedRole: null,
    };
  }

  // Our current internal transfer handlers expect
  // two different account providers.
  if (relatedProvider === primaryProvider) {
    return {
      primary,
      related: {
        status: "INVALID_ACCOUNT",
        message: "Same-provider related accounts are not currently supported.",
      },
      relatedRole,
    };
  }

  /*
   * Multiple M-Pesa wallets may have separate
   * M-Shwari, Ziidi or Fuliza accounts.
   *
   * Until we introduce persistent account linking,
   * avoid automatically choosing an unidentified
   * related account in this situation.
   */
  const primaryDefaults = getAccountDefaults(primaryProvider);

  const primaryAccountCount =
    accounts.filter(
      (account) =>
        account.provider === primaryProvider &&
        account.type === primaryDefaults?.type &&
        account.currency === primaryDefaults?.currency,
    ).length + (primary.status === "CREATION_REQUIRED" ? 1 : 0);

  const requiresRelatedSelection =
    primaryProvider === "MPESA" && primaryAccountCount > 1;

  const related = resolveAccount(accounts, {
    provider: relatedProvider,
    accountIdentifier: parsed.relatedAccount?.accountIdentifier ?? null,
    explicitAccountId: options.relatedAccountId,
    allowAccountCreation,
    requireExplicitMatch: requiresRelatedSelection,
  });

  return {
    primary,
    related,
    relatedRole,
  };
}
