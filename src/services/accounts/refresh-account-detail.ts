import type { QueryClient } from "@tanstack/react-query";
import type { AccountHistoryKind } from "../../db/queries/account-balance";
import type { AccountBounds } from "../../db/queries/account-period";
import { accountHistoryKey, accountPeriodSummaryKey, accountSummaryKey, latestAccountMessageKey } from "./account-detail-query-policy";

/** Explicit pull-to-refresh only: no other account or historical filter is
 * refetched. Existing in-flight requests are joined rather than restarted.
 * A history refetch may refresh all loaded pages to rebuild their cursors. */
export async function refreshAccountDetail(client: QueryClient, options: {
  id: string;
  kind?: AccountHistoryKind;
  bounds?: AccountBounds;
  includeLatestMessage?: boolean;
}) {
  const { id, kind, bounds, includeLatestMessage } = options;
  const keys: readonly (readonly unknown[])[] = [
    accountSummaryKey(id),
    ...(kind && bounds !== undefined ? [accountPeriodSummaryKey(id, kind, bounds), accountHistoryKey(id, kind, bounds)] : []),
    ...(includeLatestMessage ? [latestAccountMessageKey(id)] : []),
  ];
  const results = await Promise.allSettled(keys.map(queryKey => client.refetchQueries(
    { queryKey, exact: true, type: "active" },
    { cancelRefetch: false, throwOnError: true },
  )));
  return { ok: results.every(result => result.status === "fulfilled") };
}
