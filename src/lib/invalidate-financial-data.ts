import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "./query-keys";

export const FINANCIAL_QUERY_KEYS = [
  queryKeys.accounts.all,
  queryKeys.transactions.all,
  queryKeys.analytics.all,
  queryKeys.merchants.all,
  queryKeys.imports.all,
  queryKeys.creditFacilities.all,
] as const;

/**
 * Invalidate financial queries after committed imports.
 *
 * A cache refresh failure must not turn a successful
 * database import into a reported import failure.
 */
export async function invalidateFinancialData(
  queryClient: QueryClient,
): Promise<void> {
  const results = await Promise.allSettled(
    FINANCIAL_QUERY_KEYS.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }, { throwOnError: true }),
    ),
  );

  const refreshFailed = results.some((result) => result.status === "rejected");

  if (refreshFailed) {
    console.warn("[Ingestion] Some financial queries could not refresh.");
  }
}
