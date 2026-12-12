import { useInfiniteQuery } from "@tanstack/react-query";
import { getDatabase } from "../db/client";
import type { AccountHistoryKind } from "../db/queries/account-balance";
import type { AccountBounds } from "../db/queries/account-period";
import { getFacilityHistoryPage, getLedgerHistoryPage, type AccountHistoryCursor } from "../db/queries/account-history";
import { accountDetailQueryPolicy, accountHistoryKey, accountPeriodReady, requireAccountPeriod } from "../services/accounts/account-detail-query-policy";

export type AccountHistoryResultPage =
  | ({ kind: "LEDGER" } & ReturnType<typeof getLedgerHistoryPage>)
  | ({ kind: "FACILITY" } & ReturnType<typeof getFacilityHistoryPage>);

export function useAccountHistory(id: string | undefined, kind: AccountHistoryKind | undefined, bounds: AccountBounds | undefined, active: boolean) {
  return useInfiniteQuery({
    queryKey: accountHistoryKey(id, kind, bounds),
    initialPageParam: null as AccountHistoryCursor | null,
    queryFn: async ({ pageParam }): Promise<AccountHistoryResultPage> => {
      const args = requireAccountPeriod(id, kind, bounds);
      const { db } = await getDatabase();
      return args.kind === "FACILITY"
        ? { kind: "FACILITY", ...getFacilityHistoryPage(db, args.accountId, args.bounds, pageParam) }
        : { kind: "LEDGER", ...getLedgerHistoryPage(db, args.accountId, args.bounds, pageParam) };
    },
    getNextPageParam: lastPage => lastPage.nextCursor,
    // Keep loaded pages so the user can scroll back. Shorter unused-cache
    // lifetime for large history results; no forced eviction while observed.
    ...accountDetailQueryPolicy(active && accountPeriodReady(id, kind, bounds), 30_000),
  });
}
