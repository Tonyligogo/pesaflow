import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";

import { categories, transactions } from "../schema";

import type {
    AnalyticsFilters,
    CategorySpending,
    FinancialSummary,
} from "@/types/analytics";

function getAnalyticsConditions(filters: AnalyticsFilters) {
  return and(
    gte(transactions.transactedAt, filters.startDate),
    lt(transactions.transactedAt, filters.endDate),
    eq(transactions.currency, "KES"),

    filters.accountId
      ? eq(transactions.accountId, filters.accountId)
      : undefined,
  );
}

export async function getFinancialSummary(
  db: DrizzleDatabase,
  filters: AnalyticsFilters,
): Promise<FinancialSummary> {
  const [row] = await db
    .select({
      income: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type} = 'INCOME'
             AND ${transactions.direction} = 'CREDIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      grossExpenses: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type} = 'EXPENSE'
             AND ${transactions.direction} = 'DEBIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      refunds: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type} = 'REFUND'
             AND ${transactions.direction} = 'CREDIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      fees: sql<number>`
        COALESCE(SUM(${transactions.fee}), 0)
      `.mapWith(Number),

      totalCredits: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.direction} = 'CREDIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      totalDebits: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.direction} = 'DEBIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      transfersIn: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type} = 'TRANSFER'
             AND ${transactions.direction} = 'CREDIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      transfersOut: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type} = 'TRANSFER'
             AND ${transactions.direction} = 'DEBIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      loanDisbursements: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type}
                 = 'LOAN_DISBURSEMENT'
             AND ${transactions.direction} = 'CREDIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      loanRepayments: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.type}
                 = 'LOAN_REPAYMENT'
             AND ${transactions.direction} = 'DEBIT'
            THEN ${transactions.amount}
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),

      transactionCount: count(),

      reviewCount: sql<number>`
        COALESCE(SUM(
          CASE
            WHEN ${transactions.needsReview} = 1
            THEN 1
            ELSE 0
          END
        ), 0)
      `.mapWith(Number),
    })
    .from(transactions)
    .where(getAnalyticsConditions(filters));

  const expenses = row.grossExpenses + row.fees - row.refunds;

  const netIncome = row.income - expenses;

  const netCashFlow = row.totalCredits - row.totalDebits - row.fees;

  return {
    ...row,
    expenses,
    netIncome,
    netCashFlow,
  };
}

export async function getSpendingByCategory(
  db: DrizzleDatabase,
  filters: AnalyticsFilters,
): Promise<CategorySpending[]> {
  const rows = await db
    .select({
      categoryId: categories.id,
      name: categories.name,
      icon: categories.icon,
      color: categories.color,

      amount: sql<number>`
        COALESCE(SUM(
          ${transactions.amount}
        ), 0)
      `.mapWith(Number),

      transactionCount: count(),
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        getAnalyticsConditions(filters),
        eq(transactions.type, "EXPENSE"),
        eq(transactions.direction, "DEBIT"),
      ),
    )
    .groupBy(categories.id, categories.name, categories.icon, categories.color)
    .orderBy(desc(sql`SUM(${transactions.amount})`));

  const result = rows.map((row) => ({
    categoryId: row.categoryId,
    name: row.name ?? "Uncategorized",
    icon: row.icon ?? "circle-help",
    color: row.color ?? "#94A3B8",
    amount: row.amount,
    transactionCount: row.transactionCount,
  }));

  const [feeSummary] = await db
    .select({
      amount: sql<number>`
        COALESCE(SUM(${transactions.fee}), 0)
      `.mapWith(Number),

      transactionCount: count(),
    })
    .from(transactions)
    .where(and(getAnalyticsConditions(filters), sql`${transactions.fee} > 0`));

  if (feeSummary.amount > 0) {
    const feeCategoryId = "system-expense-fees-charges";

    const existing = result.find((item) => item.categoryId === feeCategoryId);

    if (existing) {
      existing.amount += feeSummary.amount;
      existing.transactionCount += feeSummary.transactionCount;
    } else {
      result.push({
        categoryId: feeCategoryId,
        name: "Fees & Charges",
        icon: "receipt",
        color: "#88929F",
        amount: feeSummary.amount,
        transactionCount: feeSummary.transactionCount,
      });
    }
  }

  const total = result.reduce((sum, item) => sum + item.amount, 0);

  return result
    .map((item) => ({
      ...item,
      percentage: total > 0 ? (item.amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}
