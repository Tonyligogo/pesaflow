import type { StatementImportWindow } from "./types";

const KENYA_OFFSET_MS = 3 * 60 * 60 * 1000;

export function getStatementImportWindow(
  now: Date = new Date(),
): StatementImportWindow {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid import date.");
  }

  // Shift to Kenyan local time before extracting
  // the current calendar year and month.
  const kenyaNow = new Date(now.getTime() + KENYA_OFFSET_MS);

  const year = kenyaNow.getUTCFullYear();
  const month = kenyaNow.getUTCMonth();

  // First day of the previous calendar month.
  const startDate = new Date(Date.UTC(year, month - 1, 1) - KENYA_OFFSET_MS);

  // First day of the next calendar month.
  const endDateExclusive = new Date(
    Date.UTC(year, month + 1, 1) - KENYA_OFFSET_MS,
  );

  return {
    startDate,
    endDateExclusive,
    asOf: new Date(now.getTime()),
  };
}

export function isWithinStatementImportWindow(
  date: Date,
  window: StatementImportWindow,
): boolean {
  const timestamp = date.getTime();

  return (
    timestamp >= window.startDate.getTime() &&
    timestamp < window.endDateExclusive.getTime() &&
    timestamp <= window.asOf.getTime()
  );
}
