import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getAccountTrends, type AccountTrendScope } from "../db/queries/account-trends";
import { accountTrendsKey, insightsQueryPolicy } from "../services/insights/query-policy";

export function useAccountTrends(month: string, today: string, enabled = true, scope: AccountTrendScope = "all") {
  return useQuery({
    queryKey: accountTrendsKey(month, today, scope),
    queryFn: async () => {
      const { db } = await getDatabase();
      return getAccountTrends(db, month, new Date(), scope);
    },
    ...insightsQueryPolicy(month, today, enabled),
  });
}
