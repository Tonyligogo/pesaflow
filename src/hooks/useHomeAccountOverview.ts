import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getHomeAccountOverview } from "../db/queries/home-account-overview";
import { accountDetailKey } from "./useAccountDetails";

// Keep the existing account-detail prefix for non-exact invalidations,
// but never share a cache entry with the full account details query.
export const homeAccountOverviewKey = (id: string, day: string) =>
  [...accountDetailKey(id), "home-overview", day] as const;

export function useHomeAccountOverview(accountId: string | undefined, day: string) {
  return useQuery({
    queryKey: homeAccountOverviewKey(accountId ?? "", day),
    queryFn: async () => {
      if (!accountId) throw new Error("Account ID is required");
      const { db } = await getDatabase();
      return getHomeAccountOverview(db, accountId, day);
    },
    enabled: Boolean(accountId),
    networkMode: "always",
    retry: false,
    staleTime: 0,
    gcTime: 60_000,
  });
}
