import type { AccountHistoryKind } from "../../db/queries/account-balance";
import type { AccountBounds } from "../../db/queries/account-period";
import { queryKeys } from "../../lib/query-keys";

// Preserve the existing detail prefix, but never reuse its exact key for
// a different result shape. undefined means not ready; null means All time.
function boundsKey(bounds: AccountBounds | undefined) {
  return bounds === undefined ? "NOT_READY" as const
    : bounds === null ? null
    : [bounds.start, bounds.endExclusive] as const;
}
export const accountSummaryKey = (id?: string) =>
  [...queryKeys.accounts.detail(id ?? ""), "summary"] as const;
export const accountPeriodSummaryKey = (id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined) =>
  [...queryKeys.accounts.detail(id ?? ""), "period-summary", kind ?? "NOT_READY", boundsKey(bounds)] as const;
export const accountHistoryKey = (id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined) =>
  [...queryKeys.accounts.detail(id ?? ""), "history", kind ?? "NOT_READY", boundsKey(bounds)] as const;
export const latestAccountMessageKey = (id?: string) =>
  [...queryKeys.accounts.detail(id ?? ""), "latest-message"] as const;

export function accountDetailQueryPolicy(enabled: boolean, gcTime = 60_000) {
  return {
    enabled,
    networkMode: "always" as const,
    retry: false as const,
    staleTime: 30_000,
    gcTime,
    refetchOnMount: true as const,
    refetchOnWindowFocus: false as const,
    refetchOnReconnect: false as const,
    refetchInterval: false as const,
    placeholderData: () => undefined,
  };
}

export function requireAccountId(id?: string): string {
  if (!id) throw new Error("Account ID is required");
  return id;
}
export function requireAccountPeriod(id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined) {
  const accountId = requireAccountId(id);
  if (!kind || bounds === undefined) throw new Error("Account period is not ready");
  return { accountId, kind, bounds };
}
export function accountPeriodReady(id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined) {
  return Boolean(id && kind && bounds !== undefined);
}
