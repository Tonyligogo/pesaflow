import { useQuery } from "@tanstack/react-query";

import { getDatabase } from "../db/client";

import { getUncategorizedTransactions } from "../db/queries/uncategorized-transactions";

export const uncategorizedTransactionsKey = [
  "transactions",
  "uncategorized",
] as const;

export function useUncategorizedTransactions() {
  return useQuery({
    queryKey: uncategorizedTransactionsKey,

    queryFn: async () => {
      const { db } = await getDatabase();

      return getUncategorizedTransactions(db);
    },

    networkMode: "always",

    retry: false,

    staleTime: 0,
  });
}
