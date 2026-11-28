import { useQuery } from "@tanstack/react-query";

import { getDatabase } from "../db/client";

import { getTransactionDetails } from "../db/queries/transaction-details";

export const transactionDetailKey = (transactionId: string) =>
  ["transactions", "detail", transactionId] as const;

export function useTransactionDetails(transactionId?: string) {
  return useQuery({
    queryKey: transactionDetailKey(transactionId ?? ""),

    queryFn: async () => {
      if (!transactionId) {
        throw new Error("Transaction ID is required.");
      }

      const { db } = await getDatabase();

      return getTransactionDetails(db, transactionId);
    },

    enabled: Boolean(transactionId),

    networkMode: "always",

    retry: false,

    staleTime: 0,
  });
}
