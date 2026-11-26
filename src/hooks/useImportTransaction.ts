import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "../db/provider";

import { importTransactionMessage } from "../services/ingestion/import";

import type {
    ImportMessageInput,
    ImportResult,
} from "../services/ingestion/types";

import { ingestionMutationKeys } from "../lib/query-keys";

import { invalidateFinancialData } from "../lib/invalidate-financial-data";

export function useImportTransaction() {
  const { db } = useDatabase();

  const queryClient = useQueryClient();

  return useMutation<ImportResult, Error, ImportMessageInput>({
    mutationKey: ingestionMutationKeys.single,

    networkMode: "always",
    retry: false,
    gcTime: 0,

    scope: {
      id: "financial-ingestion",
    },

    mutationFn: (input) => importTransactionMessage(db, input),

    onSuccess: async (result) => {
      if (result.status === "IMPORTED") {
        await invalidateFinancialData(queryClient);
      }
    },
  });
}
