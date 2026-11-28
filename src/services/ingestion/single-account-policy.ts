import type { Account } from "../../db/schema";
import type { AccountResolutionResult } from "./types";

export const SINGLE_ACCOUNT_TYPES = {
  MPESA: "MOBILE_MONEY",
  MSHWARI: "SAVINGS",
  ZIIDI: "INVESTMENT",
  FULIZA: "OVERDRAFT",
} as const;

export type SingleAccountProvider = keyof typeof SINGLE_ACCOUNT_TYPES;

type AccountIdentity = Pick<Account, "id" | "provider" | "type" | "currency" | "isArchived">;

export function isSingleAccountProvider(provider: string): provider is SingleAccountProvider {
  return Object.prototype.hasOwnProperty.call(SINGLE_ACCOUNT_TYPES, provider);
}

export type SingleAccountState<A extends AccountIdentity> =
  | { status: "MISSING" }
  | { status: "READY"; account: A }
  | { status: "BLOCKED"; reason: "MULTIPLE" | "ARCHIVED" | "INCOMPATIBLE"; message: string };

/** Always supply ALL accounts, including archived and incompatible rows. */
export function getSingleAccountState<A extends AccountIdentity>(
  rows: readonly A[], provider: SingleAccountProvider,
): SingleAccountState<A> {
  const matching = rows.filter(a => a.provider === provider);
  if (matching.length === 0) return { status: "MISSING" };
  if (matching.length > 1) return { status: "BLOCKED", reason: "MULTIPLE", message: `Multiple ${provider} accounts exist. Import is blocked until the account conflict is resolved.` };
  const account = matching[0]!;
  if (account.isArchived) return { status: "BLOCKED", reason: "ARCHIVED", message: `The existing ${provider} account is archived. A second account cannot be created.` };
  if (account.type !== SINGLE_ACCOUNT_TYPES[provider] || account.currency !== "KES") {
    return { status: "BLOCKED", reason: "INCOMPATIBLE", message: `The existing ${provider} account has an incompatible type or currency.` };
  }
  return { status: "READY", account };
}

/** Never override an unresolved identifier or explicit-selection conflict. */
export function enforceSingleAccountResolution(
  rows: readonly Account[], result: AccountResolutionResult,
): AccountResolutionResult {
  if (result.status !== "RESOLVED" && result.status !== "CREATION_REQUIRED") return result;
  const candidate = result.status === "RESOLVED" ? result.account : result.draft;
  if (!isSingleAccountProvider(candidate.provider)) return result;
  const state = getSingleAccountState(rows, candidate.provider);
  if (state.status === "BLOCKED") return { status: "INVALID_ACCOUNT", message: state.message };
  if (result.status === "CREATION_REQUIRED") {
    if (state.status !== "MISSING" || candidate.type !== SINGLE_ACCOUNT_TYPES[candidate.provider] || candidate.currency !== "KES") {
      return { status: "INVALID_ACCOUNT", message: `Cannot discover another or incompatible ${candidate.provider} account.` };
    }
    return result;
  }
  if (state.status !== "READY" || state.account.id !== result.account.id) {
    return { status: "INVALID_ACCOUNT", message: `The selected ${candidate.provider} account does not match the existing account.` };
  }
  return result;
}
