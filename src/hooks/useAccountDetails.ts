import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getAccountDetails } from "../db/queries/account-details";

export const accountDetailKey = (id: string) => ["accounts", "detail", id] as const;
export function useAccountDetails(accountId?: string) {
  return useQuery({
    queryKey: accountDetailKey(accountId ?? ""),
    queryFn: async () => {
      if (!accountId) throw new Error("Account ID is required");
      const { db } = await getDatabase();
      return getAccountDetails(db, accountId);
    },
    enabled: Boolean(accountId), networkMode: "always", retry: false, staleTime: 0,
  });
}
