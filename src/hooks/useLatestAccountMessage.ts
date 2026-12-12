import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import { getLatestAccountMessage } from "../db/queries/latest-account-message";
import { accountDetailQueryPolicy, latestAccountMessageKey, requireAccountId } from "../services/accounts/account-detail-query-policy";

/** enabled must include sheet visibility and screen activity. */
export function useLatestAccountMessage(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: latestAccountMessageKey(id),
    queryFn: async () => {
      const accountId = requireAccountId(id);
      const { db } = await getDatabase();
      return getLatestAccountMessage(db, accountId);
    },
    ...accountDetailQueryPolicy(enabled && Boolean(id), 30_000),
  });
}
