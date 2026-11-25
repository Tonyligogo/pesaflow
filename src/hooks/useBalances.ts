import { useQuery } from "@tanstack/react-query";

import { useDatabase } from "@/db/provider";

import { getBalanceSummary } from "@/db/queries/balances";

import { queryKeys } from "@/lib/query-keys";

export function useBalances() {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.accounts.balances(),

    queryFn: () => getBalanceSummary(db),
  });
}
