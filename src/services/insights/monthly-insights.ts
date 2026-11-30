import { kenyaDay, monthStart, moveMonth } from "../accounts/account-date-filter";

export interface InsightEntry {
  type: string;
  direction: string;
  amount: number;
  fee: number;
  isFeeKnown: boolean;
  currency: string;
  transactedAt: Date;
  categoryId: string | null;
  categoryName: string | null;
  needsReview: boolean;
}
export interface SpendingCategory { key: string; name: string; amount: number }
export interface InsightMonth {
  month: string;
  income: number;
  expenses: number;
  fees: number;
  unknownFees: number;
  count: number;
  otherCount: number;
  reviewCount: number;
  categories: SpendingCategory[];
}
export function summarizeMonthlyInsights(rows: readonly InsightEntry[], selected: string, now = new Date()): InsightMonth[] {
  const months: InsightMonth[] = Array.from({ length: 6 }, (_, i) => ({
    month: moveMonth(monthStart(selected), i - 5), income: 0, expenses: 0,
    fees: 0, unknownFees: 0, count: 0, otherCount: 0, reviewCount: 0, categories: [],
  }));
  const buckets = new Map(months.map(m => [m.month, m]));
  const categories = new Map(months.map(m => [m.month, new Map<string, SpendingCategory>()]));
  for (const row of rows) {
    const timestamp = row.transactedAt.getTime();
    if (row.currency !== "KES" || !Number.isFinite(timestamp) || timestamp > now.getTime()) continue;
    const m = buckets.get(monthStart(kenyaDay(row.transactedAt)));
    if (!m) continue;
    m.count++;
    if (row.needsReview) m.reviewCount++;
    if (row.isFeeKnown) m.fees += row.fee;
    else m.unknownFees++;
    if (row.type === "INCOME" && row.direction === "CREDIT") m.income += row.amount;
    else if (row.type === "EXPENSE" && row.direction === "DEBIT") {
      m.expenses += row.amount;
      const key = row.categoryId ? `category:${row.categoryId}` : "uncategorized";
      const map = categories.get(m.month)!;
      const category = map.get(key) ?? { key, name: row.categoryName || "Uncategorized", amount: 0 };
      category.amount += row.amount;
      map.set(key, category);
    } else m.otherCount++;
  }
  for (const m of months) {
    m.categories = Array.from(categories.get(m.month)!.values());
    if (m.fees > 0) m.categories.push({ key: "fees", name: "Transaction fees", amount: m.fees });
    m.categories.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  }
  return months;
}
