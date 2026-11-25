import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "@/db/provider";

import {
    getTransactionById,
    getTransactions,
    type TransactionFilters,
} from "@/db/queries/transactions";

import { createTransaction } from "@/services/transactions";

import { queryKeys } from "@/lib/query-keys";

import type { CreateTransactionInput } from "@/validators/transactions";

export function useTransactions(filters: TransactionFilters = {}) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.transactions.list(filters),
    queryFn: () => getTransactions(db, filters),
  });
}

export function useTransaction(id: string) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.transactions.detail(id),
    queryFn: () => getTransactionById(db, id),
    enabled: !!id,
  });
}

export function useCreateTransaction() {
  const { db } = useDatabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateTransactionInput) => createTransaction(db, input),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.transactions.all,
        }),

        queryClient.invalidateQueries({
          queryKey: queryKeys.accounts.balances(),
        }),

        queryClient.invalidateQueries({
          queryKey: queryKeys.analytics.all,
        }),
      ]);
    },
  });
}
