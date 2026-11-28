import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getAccountTrends } from "../db/queries/account-trends";

export function useAccountTrends(month: string, today: string) {
  return useQuery({
    queryKey: ["accounts", "trends", month, today] as const,
    queryFn: async () => {
      const { db } = await getDatabase();
      const now = new Date();
      return getAccountTrends(db, month, now);
    },
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
}
