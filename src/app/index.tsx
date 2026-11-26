import {
  ActivityIndicator,
  Button,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useBalances } from "@/hooks/useBalances";

import {
  useFinancialSummary,
  useSpendingByCategory,
} from "@/hooks/useAnalytics";

import { runIngestionSmokeTest } from "@/db/diagnostics/ingestion-smoke-test";
import { getMonthRange } from "@/utils/dates";
import { formatMoney } from "@/utils/money";
import { Link } from "expo-router";
import { useState } from "react";

export default function HomeScreen() {
  const range = getMonthRange();

  const balancesQuery = useBalances();

  const summaryQuery = useFinancialSummary(range);

  const spendingQuery = useSpendingByCategory(range);

  const [running, setRunning] = useState(false);

  const [output, setOutput] = useState("");

  async function handleIngestionTest() {
    if (!__DEV__ || running) {
      return;
    }

    setRunning(true);
    setOutput("");

    try {
      const result = await runIngestionSmokeTest();

      setOutput(JSON.stringify(result, null, 2));
    } catch (error) {
      setOutput(
        error instanceof Error ? error.message : "Ingestion test failed",
      );
    } finally {
      setRunning(false);
    }
  }

  const error =
    balancesQuery.error ?? summaryQuery.error ?? spendingQuery.error;

  if (error) {
    return (
      <View style={styles.container}>
        <Text>{error.message}</Text>
      </View>
    );
  }

  if (
    balancesQuery.isPending ||
    summaryQuery.isPending ||
    spendingQuery.isPending
  ) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const balances = balancesQuery.data;
  const summary = summaryQuery.data;
  const spending = spendingQuery.data;

  if (
    balancesQuery.isPending ||
    summaryQuery.isPending ||
    spendingQuery.isPending ||
    balances === undefined ||
    summary === undefined ||
    spending === undefined
  ) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>PesaFlow</Text>

      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Total calculated balance</Text>

        <Text style={styles.balanceAmount}>{balances.totalBalance}</Text>
      </View>

      {__DEV__ && <Link href="/parser-test">Open Transaction Parser Test</Link>}
      {__DEV__ && <Link href="/import-test">Open Import Test</Link>}

      {__DEV__ && (
        <>
          <Button
            title={running ? "Running tests..." : "Run ingestion smoke test"}
            onPress={handleIngestionTest}
            disabled={running}
          />

          <Text selectable>{output}</Text>
        </>
      )}

      <Text style={styles.heading}>This Month</Text>

      <View style={styles.card}>
        <SummaryRow label="Income" amount={summary.income} />

        <SummaryRow label="Gross expenses" amount={summary.grossExpenses} />

        <SummaryRow label="Transaction fees" amount={summary.fees} />

        <SummaryRow label="Refunds" amount={summary.refunds} />

        <SummaryRow label="Total expenses" amount={summary.expenses} />

        <SummaryRow label="Net income" amount={summary.netIncome} />

        <SummaryRow label="Net cash flow" amount={summary.netCashFlow} />

        <Text>Transactions: {summary.transactionCount}</Text>
      </View>

      <Text style={styles.heading}>Account Balances</Text>

      {balances.accounts.map((item) => (
        <View key={item.account.id} style={styles.card}>
          <Text style={styles.accountName}>{item.account.name}</Text>

          <SummaryRow
            label="Calculated balance"
            amount={item.calculatedBalance || 0}
          />

          {item.reportedBalance !== null && (
            <SummaryRow
              label="Reported balance"
              amount={item.reportedBalance}
            />
          )}

          {item.balanceDifference !== null && (
            <SummaryRow label="Difference" amount={item.balanceDifference} />
          )}
        </View>
      ))}

      <Text style={styles.heading}>Spending by Category</Text>

      {spending.map((item) => (
        <View key={item.categoryId ?? "uncategorized"} style={styles.card}>
          <View style={styles.row}>
            <Text>{item.name}</Text>

            <Text style={styles.amount}>{formatMoney(item.amount)}</Text>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: item.color,
                width: `${item.percentage}%`,
              }}
            />
          </View>

          <Text>{item.percentage.toFixed(1)}%</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function SummaryRow({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.row}>
      <Text>{label}</Text>

      <Text style={styles.amount}>{formatMoney(amount)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 80,
    paddingBottom: 50,
    gap: 16,
    backgroundColor: "#F5F7F6",
  },
  title: {
    fontSize: 32,
    fontWeight: "bold",
  },
  heading: {
    fontSize: 20,
    fontWeight: "600",
    marginTop: 8,
  },
  balanceCard: {
    backgroundColor: "#153F35",
    borderRadius: 20,
    padding: 24,
    gap: 12,
  },
  balanceLabel: {
    color: "#B5D8CE",
  },
  balanceAmount: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "bold",
  },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 16,
    borderRadius: 14,
    gap: 14,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  amount: {
    fontWeight: "600",
  },
  accountName: {
    fontSize: 17,
    fontWeight: "600",
  },
  progressTrack: {
    height: 8,
    backgroundColor: "#EEEEEE",
    borderRadius: 4,
    overflow: "hidden",
  },
});
