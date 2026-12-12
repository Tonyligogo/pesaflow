import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getAccountSummary } from "../db/queries/account-summary";
import { accountDetailQueryPolicy, accountSummaryKey, requireAccountId } from "../services/accounts/account-detail-query-policy";

export function useAccountSummary(id: string | undefined, active: boolean) {
  return useQuery({
    queryKey: accountSummaryKey(id),
    queryFn: async () => {
      const accountId = requireAccountId(id);
      const { db } = await getDatabase();
      return getAccountSummary(db, accountId);
    },
    ...accountDetailQueryPolicy(active && Boolean(id)),
  });
}
