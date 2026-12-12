import { dayLabel } from "../../services/accounts/account-date-filter";

const formatter = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const money = (value: number) =>
  `${value < 0 ? "−" : ""}KES ${formatter.format(Math.abs(value) / 100)}`;
export const monthLabel = (month: string) => dayLabel(month, { month: "long", year: "numeric" });
