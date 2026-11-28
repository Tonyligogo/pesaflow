import { eq } from "drizzle-orm";
import {
  summarizeContributionMonths,
  summarizeFacilityMonths,
} from "../../services/accounts/account-trends";
import { getSingleAccountState } from "../../services/ingestion/single-account-policy";
import type { DatabaseReader } from "../client";
import { accounts, creditFacilityObservations, transactions } from "../schema";

export function getAccountTrends(
  db: DatabaseReader,
  selected: string,
  now: Date,
) {
  const existing = db.select().from(accounts).all();
  const wallet = getSingleAccountState(existing, "MPESA");
  const savings = (["MSHWARI", "ZIIDI"] as const).flatMap((provider) => {
    const state = getSingleAccountState(existing, provider);
    if (state.status !== "READY") return [];
    const account = state.account;
    const rows = db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, account.id))
      .all();
    return [
      {
        provider,
        account,
        months: summarizeContributionMonths(rows, selected, now),
      },
    ];
  });
  const facilityState = getSingleAccountState(existing, "FULIZA");
  const facility =
    facilityState.status === "READY"
      ? (() => {
          const account = facilityState.account;
          const observations = db
            .select()
            .from(creditFacilityObservations)
            .where(eq(creditFacilityObservations.accountId, account.id))
            .all();
          return {
            account,
            months: summarizeFacilityMonths(observations, selected, now),
          };
        })()
      : null;
  const blocked = (["MSHWARI", "ZIIDI", "FULIZA"] as const).filter(
    (provider) =>
      getSingleAccountState(existing, provider).status === "BLOCKED",
  );
  return {
    savings,
    facility,
    blocked,
    walletConflict: wallet.status === "BLOCKED",
  };
}
