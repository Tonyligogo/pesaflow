import { useQuery } from "@tanstack/react-query";

import { useDatabase } from "@/db/provider";

import {
    getFinancialSummary,
    getSpendingByCategory,
} from "@/db/queries/analytics";

import { queryKeys } from "@/lib/query-keys";

import type { AnalyticsFilters } from "@/types/analytics";

export function useFinancialSummary(filters: AnalyticsFilters) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.analytics.summary(filters),

    queryFn: () => getFinancialSummary(db, filters),
  });
}

export function useSpendingByCategory(filters: AnalyticsFilters) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.analytics.spending(filters),

    queryFn: () => getSpendingByCategory(db, filters),
  });
}
