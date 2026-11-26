import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "../db/provider";

import { importTransactionMessages } from "../services/ingestion/import-messages";

import type {
    BatchImportOptions,
    BatchImportResult,
    ImportMessageInput,
} from "../services/ingestion/types";

import { ingestionMutationKeys } from "../lib/query-keys";

import { invalidateFinancialData } from "../lib/invalidate-financial-data";

export interface BatchImportVariables {
  inputs: readonly ImportMessageInput[];
  options?: BatchImportOptions;
}

export function useBatchImport() {
  const { db } = useDatabase();

  const queryClient = useQueryClient();

  return useMutation<BatchImportResult, Error, BatchImportVariables>({
    mutationKey: ingestionMutationKeys.batch,

    networkMode: "always",
    retry: false,
    gcTime: 0,

    scope: {
      id: "financial-ingestion",
    },

    mutationFn: ({ inputs, options }) =>
      importTransactionMessages(db, inputs, options),

    onSuccess: async (result) => {
      // A cancelled batch may still contain
      // successfully committed imports.
      if (result.imported > 0) {
        await invalidateFinancialData(queryClient);
      }
    },

    onError: async () => {
      // An unexpected batch-level exception could
      // occur after earlier messages were committed.
      await invalidateFinancialData(queryClient);
    },
  });
}
