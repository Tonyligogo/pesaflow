import type { QueryClient } from "@tanstack/react-query";
import { accountTrendsPrefix, monthlyInsightsPrefix } from "./query-policy";

export type InsightChange = "ledger" | "category" | "account" | "facility";

/** Call after committed writes. Use prefixes, not exact month/day keys.
 * This helper is Insights-only; other affected screens still need invalidation.
 * A backdated write can affect up to six chart windows, so invalidate the
 * entire relevant family rather than only the transaction's own month.
 */
export async function invalidateInsights(client: QueryClient, change: InsightChange) {
  const tasks: Promise<void>[] = [];
  if (change === "ledger" || change === "category") {
    tasks.push(client.invalidateQueries({ queryKey: monthlyInsightsPrefix }));
  }
  if (change === "ledger" || change === "account" || change === "facility") {
    tasks.push(client.invalidateQueries({ queryKey: accountTrendsPrefix }));
  }
  await Promise.all(tasks);
}

/** Pull-to-refresh is explicit, even if both cached results are fresh. */
export async function refreshActiveInsights(client: QueryClient) {
  await Promise.allSettled([
    client.refetchQueries({ queryKey: monthlyInsightsPrefix, type: "active" }, { cancelRefetch: false }),
    client.refetchQueries({ queryKey: accountTrendsPrefix, type: "active" }, { cancelRefetch: false }),
  ]);
}
