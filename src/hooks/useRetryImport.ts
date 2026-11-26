import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "../db/provider";

import { retryTransactionMessage } from "../services/ingestion/import-messages";

import type {
    BatchImportItemResult,
    ImportMessageInput,
    ImportMessageOptions,
    ImportResult,
} from "../services/ingestion/types";

import { ingestionMutationKeys } from "../lib/query-keys";

import { invalidateFinancialData } from "../lib/invalidate-financial-data";

export interface RetryImportVariables {
  originalInputs: readonly ImportMessageInput[];

  item: BatchImportItemResult;

  overrides?: ImportMessageOptions;
}

export function useRetryImport() {
  const { db } = useDatabase();

  const queryClient = useQueryClient();

  return useMutation<ImportResult, Error, RetryImportVariables>({
    mutationKey: ingestionMutationKeys.retry,

    networkMode: "always",
    retry: false,
    gcTime: 0,

    scope: {
      id: "financial-ingestion",
    },

    mutationFn: ({ originalInputs, item, overrides }) =>
      retryTransactionMessage(db, originalInputs, item, overrides),

    onSuccess: async (result) => {
      if (result.status === "IMPORTED") {
        await invalidateFinancialData(queryClient);
      }
    },
  });
}
