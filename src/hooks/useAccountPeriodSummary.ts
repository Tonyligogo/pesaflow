import { useQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import type { AccountHistoryKind } from "../db/queries/account-balance";
import type { AccountBounds } from "../db/queries/account-period";
import { getAccountPeriodSummary } from "../db/queries/account-period-summary";
import { accountDetailQueryPolicy, accountPeriodReady, accountPeriodSummaryKey, requireAccountPeriod } from "../services/accounts/account-detail-query-policy";

export function useAccountPeriodSummary(id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined, active: boolean) {
  return useQuery({
    queryKey: accountPeriodSummaryKey(id, kind, bounds),
    queryFn: async () => {
      const args = requireAccountPeriod(id, kind, bounds);
      const { db } = await getDatabase();
      return getAccountPeriodSummary(db, args.accountId, args.kind, args.bounds);
    },
    ...accountDetailQueryPolicy(active && accountPeriodReady(id, kind, bounds)),
  });
}
