import { and, count, eq, gte, lt, lte, ne, sql } from "drizzle-orm";
import type { InsightMonth, SpendingCategory } from "../../services/insights/monthly-insights";
import type { DatabaseReader } from "../client";
import { categories, transactions } from "../schema";
import { insightWindows, monthBucket, sumWhen, type InsightWindow } from "./insight-aggregation";

export type MonthlyInsightTotals = Omit<InsightMonth, "categories">;
export interface MonthlyInsightsOverview {
  months: MonthlyInsightTotals[];
  selectedMonth: InsightMonth;
  nonKES: boolean;
}

export function getMonthlyInsights(db: DatabaseReader, selected: string, now: Date): MonthlyInsightsOverview {
  const windows = insightWindows(selected);
  const first = windows[0]!;
  const last = windows[windows.length - 1]!;
  const t = transactions;
  const within = (w: InsightWindow) => and(gte(t.transactedAt, w.start), lt(t.transactedAt, w.end))!;
  const month = monthBucket(windows, within);
  const income = and(eq(t.type, "INCOME"), eq(t.direction, "CREDIT"))!;
  const expense = and(eq(t.type, "EXPENSE"), eq(t.direction, "DEBIT"))!;
  const knownFee = eq(t.isFeeKnown, true);
  const totals = db.select({
    month,
    income: sumWhen(income, t.amount),
    expenses: sumWhen(expense, t.amount),
    fees: sumWhen(knownFee, t.fee),
    unknownFees: sumWhen(eq(t.isFeeKnown, false)),
    count: count(),
    otherCount: sumWhen(sql`not (${income} or ${expense})`),
    reviewCount: sumWhen(eq(t.needsReview, true)),
  }).from(t).where(and(
    eq(t.currency, "KES"), gte(t.transactedAt, first.start), lt(t.transactedAt, last.end), lte(t.transactedAt, now),
  )).groupBy(month).all();
  const byMonth = new Map(totals.map(row => [row.month, row]));
  const months: MonthlyInsightTotals[] = windows.map(w => byMonth.get(w.month) ?? {
    month: w.month, income: 0, expenses: 0, fees: 0, unknownFees: 0,
    count: 0, otherCount: 0, reviewCount: 0,
  });
  const selectedTotals = months[months.length - 1]!;
  // Join categories only for expenses in the selected month, not the chart months.
  const breakdown = db.select({
    categoryId: t.categoryId,
    categoryName: categories.name,
    amount: sql<number>`sum(${t.amount})`.mapWith(Number),
  }).from(t).leftJoin(categories, eq(t.categoryId, categories.id)).where(and(
    eq(t.currency, "KES"), within(last), lte(t.transactedAt, now), expense,
  )).groupBy(t.categoryId, categories.name).all();
  const spending = new Map<string, SpendingCategory>();
  for (const row of breakdown) {
    const key = row.categoryId ? `category:${row.categoryId}` : "uncategorized";
    const item = spending.get(key) ?? { key, name: row.categoryName || "Uncategorized", amount: 0 };
    item.amount += row.amount;
    spending.set(key, item);
  }
  const categoryTotals = Array.from(spending.values());
  if (selectedTotals.fees > 0) categoryTotals.push({ key: "fees", name: "Transaction fees", amount: selectedTotals.fees });
  categoryTotals.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  // Preserve the old warning's all-ledger scope, without reading non-KES rows.
  const nonKES = Boolean(db.select({ found: sql<number>`1` }).from(t).where(ne(t.currency, "KES")).limit(1).get());
  return { months, selectedMonth: { ...selectedTotals, categories: categoryTotals }, nonKES };
}
