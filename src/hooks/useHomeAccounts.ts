import { useQuery } from "@tanstack/react-query";
import { eq } from "drizzle-orm";
import { getDatabase } from "../db/client";
import { accounts } from "../db/schema";

const order: Record<string, number> = { MPESA: 0, MSHWARI: 1, ZIIDI: 2, FULIZA: 3 };

export function useHomeAccounts() {
  return useQuery({
    queryKey: ["accounts", "home", "active"] as const,
    queryFn: async () => {
      const { db } = await getDatabase();
      const rows = db.select().from(accounts).where(eq(accounts.isArchived, false)).all();
      return rows.sort((a, b) => (order[a.provider] ?? 99) - (order[b.provider] ?? 99) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    },
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
}
export type HomeAccount = NonNullable<ReturnType<typeof useHomeAccounts>["data"]>[number];
