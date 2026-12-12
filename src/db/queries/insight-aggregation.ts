import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { addDays, monthStart, moveMonth, periodBounds } from "../../services/accounts/account-date-filter";

export function insightWindows(selected: string) {
  return Array.from({ length: 6 }, (_, i) => {
    const month = moveMonth(monthStart(selected), i - 5);
    const bounds = periodBounds({ kind: "RANGE", start: month, end: addDays(moveMonth(month, 1), -1) }, month)!;
    return { month, start: new Date(bounds.start), end: new Date(bounds.endExclusive) };
  });
}
export type InsightWindow = ReturnType<typeof insightWindows>[number];

// Use typed column comparisons supplied by the caller, so Drizzle encodes
// Date parameters using the actual schema's timestamp storage mode.
export function monthBucket(windows: InsightWindow[], within: (w: InsightWindow) => SQL) {
  return sql<string>`case ${sql.join(windows.map(w => sql`when ${within(w)} then ${w.month}`), sql` `)} end`;
}

export function sumWhen(predicate: SQL, value: SQLWrapper | number = 1) {
  return sql<number>`coalesce(sum(case when ${predicate} then ${value} else 0 end), 0)`.mapWith(Number);
}

export function safeInteger(value: SQLWrapper) {
  return sql`(typeof(${value}) in ('integer', 'real') and ${value} between ${Number.MIN_SAFE_INTEGER} and ${Number.MAX_SAFE_INTEGER} and ${value} = cast(${value} as integer))`;
}
