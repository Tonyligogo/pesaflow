import type { DateRange } from "@/types/analytics";

export function getMonthRange(date = new Date()): DateRange {
  const year = date.getFullYear();
  const month = date.getMonth();

  return {
    startDate: new Date(year, month, 1),
    endDate: new Date(year, month + 1, 1),
  };
}

export function getPreviousMonthRange(date = new Date()): DateRange {
  return getMonthRange(new Date(date.getFullYear(), date.getMonth() - 1, 1));
}

export function getYearRange(date = new Date()): DateRange {
  const year = date.getFullYear();

  return {
    startDate: new Date(year, 0, 1),
    endDate: new Date(year + 1, 0, 1),
  };
}

export function getTodayRange(date = new Date()): DateRange {
  return {
    startDate: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
    endDate: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1),
  };
}
