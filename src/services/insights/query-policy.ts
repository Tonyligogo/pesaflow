import type { AccountTrendScope } from "../../db/queries/account-trends";
import { kenyaDay, monthStart, periodBounds } from "../accounts/account-date-filter";

export const monthlyInsightsPrefix = ["transactions", "insights"] as const;
export const accountTrendsPrefix = ["accounts", "trends"] as const;

// Historical months are stable across calendar days. The current month's
// cutoff is refreshed on the next Kenya day, including a midnight rollover.
function periodKey(month: string, today: string) {
  return month === monthStart(today) ? [month, today] as const : [month] as const;
}

export function monthlyInsightsKey(month: string, today: string) {
  return [...monthlyInsightsPrefix, ...periodKey(month, today)] as const;
}
export function accountTrendsKey(month: string, today: string, scope: AccountTrendScope = "all") {
  const key = [...accountTrendsPrefix, ...periodKey(month, today)] as const;
  return scope === "all" ? key : [...key, scope] as const;
}

export function insightsQueryPolicy(month: string, today: string, enabled: boolean) {
  return {
    enabled,
    networkMode: "always" as const,
    retry: false as const,
    // Finite fallback freshness even for historical periods: imports and
    // corrections can modify old transactions.
    staleTime: month === monthStart(today) ? 30_000 : 60_000,
    gcTime: 60_000,
    refetchOnMount: true as const,
    // Native focus/foreground is coordinated by useInsightsDate instead.
    refetchOnWindowFocus: false as const,
    refetchOnReconnect: false as const,
    refetchInterval: false as const,
    // Never display another period's results while changing month.
    placeholderData: () => undefined,
  };
}

export function kenyaMidnightDelay(now: Date): number {
  const today = kenyaDay(now);
  const bounds = periodBounds({ kind: "TODAY" }, today)!;
  // A small buffer avoids firing just before midnight due to timer rounding.
  return Math.max(1, bounds.endExclusive - now.getTime() + 25);
}
