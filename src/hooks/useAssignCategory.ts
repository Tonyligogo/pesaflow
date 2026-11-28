import { useMutation, useQueryClient } from "@tanstack/react-query";

import { getDatabase } from "../db/client";

import {
    assignTransactionCategory,
    type AssignCategoryInput,
} from "../services/transactions/assign-category";

export function useAssignCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["transactions", "assign-category"],

    networkMode: "always",
    retry: false,

    mutationFn: async (input: AssignCategoryInput) => {
      const { db } = await getDatabase();

      return assignTransactionCategory(db, input);
    },

    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });
}
