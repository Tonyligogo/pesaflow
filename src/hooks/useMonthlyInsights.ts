import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getMonthlyInsights } from "../db/queries/monthly-insights";
import { kenyaDay } from "../services/accounts/account-date-filter";
import { insightsQueryPolicy, monthlyInsightsKey } from "../services/insights/query-policy";

export function useMonthlyInsights(month: string, today = kenyaDay(new Date()), enabled = true) {
  return useQuery({
    queryKey: monthlyInsightsKey(month, today),
    queryFn: async () => {
      const { db } = await getDatabase();
      return getMonthlyInsights(db, month, new Date());
    },
    ...insightsQueryPolicy(month, today, enabled),
  });
}
