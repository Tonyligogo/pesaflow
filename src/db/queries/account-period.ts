import { and, eq, gte, lt, type SQL } from "drizzle-orm";
import type { periodBounds } from "../../services/accounts/account-date-filter";
import { transactions, creditFacilityObservations } from "../schema";

/** Absolute Kenya civil-date bounds from periodBounds(period, today).
 * null represents All time, never a missing/invalid date filter. */
export type AccountBounds = ReturnType<typeof periodBounds>;
export function validateAccountBounds(bounds: AccountBounds): void {
  if (bounds !== null && (!Number.isFinite(bounds.start) || !Number.isFinite(bounds.endExclusive) ||
      !Number.isFinite(new Date(bounds.start).getTime()) || !Number.isFinite(new Date(bounds.endExclusive).getTime()) ||
      bounds.start >= bounds.endExclusive)) {
    throw new Error("Invalid account period bounds");
  }
}

export function ledgerPeriodWhere(accountId: string, bounds: AccountBounds): SQL {
  validateAccountBounds(bounds);
  const t = transactions;
  return and(eq(t.accountId, accountId), ...(bounds === null ? [] : [
    gte(t.transactedAt, new Date(bounds.start)), lt(t.transactedAt, new Date(bounds.endExclusive)),
  ]))!;
}

export function facilityPeriodWhere(accountId: string, bounds: AccountBounds): SQL {
  validateAccountBounds(bounds);
  const o = creditFacilityObservations;
  return and(eq(o.accountId, accountId), ...(bounds === null ? [] : [
    gte(o.observedAt, new Date(bounds.start)), lt(o.observedAt, new Date(bounds.endExclusive)),
  ]))!;
}
