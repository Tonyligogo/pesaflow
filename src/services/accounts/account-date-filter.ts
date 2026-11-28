const DAY = 86_400_000;
const OFFSET = 3 * 3_600_000;
export type DayKey = string; // YYYY-MM-DD
export type AccountPeriod =
  | { kind: "ALL" | "TODAY" | "WEEK" | "MONTH" | "LAST_MONTH" }
  | { kind: "RANGE"; start: DayKey; end: DayKey };
export function kenyaDay(date: Date): DayKey {
  return new Date(date.getTime() + OFFSET).toISOString().slice(0, 10);
}
function utcDay(key: DayKey): Date {
  return new Date(`${key}T00:00:00.000Z`);
}
export function addDays(key: DayKey, n: number): DayKey {
  return new Date(utcDay(key).getTime() + n * DAY).toISOString().slice(0, 10);
}
export function monthStart(key: DayKey): DayKey {
  return `${key.slice(0, 7)}-01`;
}
export function moveMonth(key: DayKey, n: number): DayKey {
  const d = utcDay(monthStart(key));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export function monthEnd(key: DayKey): DayKey {
  return addDays(moveMonth(key, 1), -1);
}
export function weekday(key: DayKey): number {
  return (utcDay(key).getUTCDay() + 6) % 7;
} // Monday = 0
export function recentDays(today: DayKey): DayKey[] {
  return Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
}
export function calendarCells(month: DayKey): (DayKey | null)[] {
  const first = monthStart(month);
  const count = utcDay(monthEnd(first)).getUTCDate();
  const cells: (DayKey | null)[] = [
    ...Array.from({ length: weekday(first) }, () => null),
    ...Array.from({ length: count }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function orderedRange(a: DayKey, b: DayKey) {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}
export function periodDays(
  period: AccountPeriod,
  today: DayKey,
): { start: DayKey; end: DayKey } | null {
  switch (period.kind) {
    case "ALL":
      return null;
    case "TODAY":
      return { start: today, end: today };
    case "WEEK":
      return { start: addDays(today, -weekday(today)), end: today };
    case "MONTH":
      return { start: monthStart(today), end: today };
    case "LAST_MONTH":
      return {
        start: moveMonth(today, -1),
        end: addDays(monthStart(today), -1),
      };
    case "RANGE":
      return orderedRange(period.start, period.end);
  }
}
export function periodBounds(
  period: AccountPeriod,
  today: DayKey,
): { start: number; endExclusive: number } | null {
  const days = periodDays(period, today);
  return days
    ? {
        start: utcDay(days.start).getTime() - OFFSET,
        endExclusive: utcDay(addDays(days.end, 1)).getTime() - OFFSET,
      }
    : null;
}
export function inPeriod(
  date: Date,
  bounds: ReturnType<typeof periodBounds>,
): boolean {
  const t = date.getTime();
  return (
    Number.isFinite(t) &&
    (!bounds || (t >= bounds.start && t < bounds.endExclusive))
  );
}
export function dayLabel(
  key: DayKey,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-KE", {
    ...options,
    timeZone: "UTC",
  }).format(utcDay(key));
}
export function periodLabel(period: AccountPeriod): string {
  switch (period.kind) {
    case "ALL":
      return "All time";
    case "TODAY":
      return "Today";
    case "WEEK":
      return "This week";
    case "MONTH":
      return "This month";
    case "LAST_MONTH":
      return "Last month";
    case "RANGE": {
      const { start, end } = orderedRange(period.start, period.end);
      const fmt = (d: string) =>
        dayLabel(d, { day: "numeric", month: "short", year: "numeric" });
      return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
    }
  }
}
