import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "@/db/provider";

import {
    archiveAccount,
    getAccountById,
    getAccounts,
    updateAccount,
    type AccountUpdate,
} from "@/db/queries/accounts";

import { createAccount } from "@/services/accounts";

import { queryKeys } from "@/lib/query-keys";

import type { CreateAccountInput } from "@/validators/accounts";

export function useAccounts(includeArchived = false) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.accounts.list(includeArchived),
    queryFn: () => getAccounts(db, includeArchived),
  });
}

export function useAccount(id: string) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.accounts.detail(id),
    queryFn: () => getAccountById(db, id),
    enabled: !!id,
  });
}

export function useCreateAccount() {
  const { db } = useDatabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateAccountInput) => createAccount(db, input),

    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.accounts.all,
      });
    },
  });
}

export function useUpdateAccount() {
  const { db } = useDatabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AccountUpdate }) =>
      updateAccount(db, id, data),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.accounts.all,
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.transactions.all,
        }),
      ]);
    },
  });
}

export function useArchiveAccount() {
  const { db } = useDatabase();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => archiveAccount(db, id),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.accounts.all,
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.transactions.all,
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.analytics.all,
        }),
      ]);
    },
  });
}
