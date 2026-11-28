import { useState } from "react";
import { Button, Text, View } from "react-native";

import {
  useFinancialSummary,
  useSpendingByCategory,
} from "@/hooks/useAnalytics";

import { getMonthRange } from "@/utils/dates";

import {
  ErrorState,
  InfoRow,
  LoadingState,
  money,
  Page,
  Section,
} from "@/components/functional-ui";
import { AccountTrends } from "@/components/insights/AccountTrends";

export default function InsightsScreen() {
  const [selectedMonth, setSelectedMonth] = useState(new Date());

  const filters = getMonthRange(selectedMonth);

  const summaryQuery = useFinancialSummary(filters);

  const spendingQuery = useSpendingByCategory(filters);

  function changeMonth(offset: number) {
    setSelectedMonth(
      (previous) =>
        new Date(previous.getFullYear(), previous.getMonth() + offset, 1),
    );
  }

  const summary = summaryQuery.data;
  const spending = spendingQuery.data ?? [];

  return (
    <Page>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Button title="Previous" onPress={() => changeMonth(-1)} />

        <Text style={{ fontWeight: "600" }}>
          {selectedMonth.toLocaleDateString("en-KE", {
            month: "long",
            year: "numeric",
          })}
        </Text>

        <Button title="Next" onPress={() => changeMonth(1)} />
      </View>

      <Section title="Income and expenses">
        {summaryQuery.isPending ? (
          <LoadingState />
        ) : summaryQuery.isError || !summary ? (
          <ErrorState
            onRetry={() => {
              void summaryQuery.refetch();
            }}
          />
        ) : (
          <>
            <InfoRow label="Income" value={money(summary.income)} />

            <InfoRow
              label="Gross expenses"
              value={money(summary.grossExpenses)}
            />

            <InfoRow label="Recorded fees" value={money(summary.fees)} />

            <InfoRow label="Refunds" value={money(summary.refunds)} />

            <InfoRow label="Total expenses" value={money(summary.expenses)} />

            <InfoRow label="Net income" value={money(summary.netIncome)} />

            <InfoRow
              label="Net recorded cash flow"
              value={money(summary.netCashFlow)}
            />

            <InfoRow
              label="Transactions"
              value={String(summary.transactionCount)}
            />

            <Text style={{ color: "#6B7280" }}>
              Totals reflect imported and registered transactions. Unknown fees
              and unresolved transactions may make these totals incomplete.
            </Text>
          </>
        )}
      </Section>

      <Section title="Spending by category">
        {spendingQuery.isPending ? (
          <LoadingState />
        ) : spendingQuery.isError ? (
          <ErrorState
            onRetry={() => {
              void spendingQuery.refetch();
            }}
          />
        ) : spending.length === 0 ? (
          <Text>No spending recorded.</Text>
        ) : (
          spending.map((item, index) => (
            <View key={item.categoryId ?? `other-${index}`} style={{ gap: 6 }}>
              <InfoRow label={item.name} value={money(item.amount)} />

              <View
                style={{
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: "#E5E7EB",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: item.color ?? "#087F5B",
                    width: `${Math.min(100, Math.max(0, item.percentage))}%`,
                  }}
                />
              </View>

              <Text
                style={{
                  fontSize: 12,
                  color: "#6B7280",
                }}
              >
                {item.percentage.toFixed(1)}%{" · "}
                {item.transactionCount} entries
              </Text>
            </View>
          ))
        )}
      </Section>
      <AccountTrends />
    </Page>
  );
}
