import { router } from "expo-router";
import { Button, Text, View } from "react-native";

import { useFinancialSummary } from "@/hooks/useAnalytics";
import { useBalances } from "@/hooks/useBalances";
import { useTransactions } from "@/hooks/useTransactions";

import { getMonthRange } from "@/utils/dates";

import {
  ErrorState,
  InfoRow,
  LoadingState,
  Page,
  Section,
  TransactionRow,
  money,
} from "@/components/functional-ui";
import { UncategorizedCard } from "@/components/transactions/UncategorizedCard";
import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";

export default function HomeScreen() {
  const automaticImports = useAutomaticImports();

  const importReport = automaticImports.report;

  const balancesQuery = useBalances();

  const financialQuery = useFinancialSummary(getMonthRange());

  const transactionsQuery = useTransactions({
    limit: 5,
  });

  const balances = balancesQuery.data;
  const financial = financialQuery.data;
  const transactions = transactionsQuery.data ?? [];

  return (
    <Page>
      <View style={{ gap: 4 }}>
        <Text
          style={{
            fontSize: 26,
            fontWeight: "700",
          }}
        >
          PesaFlow
        </Text>

        <Text>Your financial overview</Text>
      </View>

      <Section title="Financial position">
        {balancesQuery.isPending ? (
          <LoadingState />
        ) : balancesQuery.isError || !balances ? (
          <ErrorState
            onRetry={() => {
              void balancesQuery.refetch();
            }}
          />
        ) : balances.accounts.length === 0 ? (
          <Text>Import your first transaction to get started.</Text>
        ) : (
          <>
            <Text>Total net worth</Text>

            <Text
              style={{
                fontSize: 30,
                fontWeight: "700",
              }}
            >
              {money(balances.netWorth)}
            </Text>

            <InfoRow label="Total assets" value={money(balances.totalAssets)} />

            <InfoRow
              label="Total liabilities"
              value={money(balances.totalLiabilities)}
            />

            {balances.unknownAccountCount > 0 && (
              <>
                <InfoRow
                  label="Known assets"
                  value={money(balances.knownAssets)}
                />

                <Text>
                  {balances.unknownAccountCount}
                  {" account(s) have unknown balances."}
                </Text>
              </>
            )}

            {balances.isProvisional && (
              <Text style={{ color: "#B45309" }}>
                Some balances are provisional.
              </Text>
            )}
          </>
        )}
      </Section>

      <Section title="This month">
        {financialQuery.isPending ? (
          <LoadingState />
        ) : financialQuery.isError || !financial ? (
          <ErrorState
            onRetry={() => {
              void financialQuery.refetch();
            }}
          />
        ) : (
          <>
            <InfoRow label="Income" value={money(financial.income)} />

            <InfoRow label="Expenses" value={money(financial.expenses)} />

            <InfoRow label="Net income" value={money(financial.netIncome)} />

            <InfoRow
              label="Needs review"
              value={String(financial.reviewCount)}
            />
          </>
        )}
      </Section>

      <Button
        title="Import M-Pesa messages"
        onPress={() => router.push("/import-messages")}
      />

      <UncategorizedCard />

      {automaticImports.available && (
        <Section title="Automatic imports">
          <InfoRow label="Shortcuts integration" value="Available" />

          {automaticImports.isProcessing && (
            <Text>Checking pending M-Pesa messages...</Text>
          )}

          {importReport && (
            <>
              <InfoRow
                label="Newly imported"
                value={String(importReport.imported)}
              />

              <InfoRow
                label="Duplicates skipped"
                value={String(importReport.duplicates)}
              />

              <InfoRow label="Failed" value={String(importReport.failed)} />

              <InfoRow
                label="Require review"
                value={String(importReport.reviewRequired)}
              />
            </>
          )}

          {automaticImports.error && (
            <Text style={{ color: "#B91C1C" }}>{automaticImports.error}</Text>
          )}

          <Button
            title={
              automaticImports.isProcessing
                ? "Processing..."
                : "Check for new transactions"
            }
            disabled={automaticImports.isProcessing}
            onPress={() => {
              void automaticImports.refresh();
            }}
          />

          <Button
            title="View import results"
            onPress={() => router.push("/pending-imports")}
          />
        </Section>
      )}

      <Section title="Recent transactions">
        {transactionsQuery.isPending ? (
          <LoadingState />
        ) : transactionsQuery.isError ? (
          <ErrorState
            onRetry={() => {
              void transactionsQuery.refetch();
            }}
          />
        ) : transactions.length === 0 ? (
          <Text>No transactions yet.</Text>
        ) : (
          transactions.map((item) => (
            <TransactionRow
              key={item.transaction.id}
              transaction={item.transaction}
              accountName={item.account.name}
              categoryName={item.category?.name}
              onPress={() =>
                router.push({
                  pathname: "/transaction/[id]",
                  params: {
                    id: item.transaction.id,
                  },
                })
              }
            />
          ))
        )}

        <Button
          title="View all transactions"
          onPress={() => router.navigate("/(tabs)/activity")}
        />
        <Button
          title="Import M-Pesa statement"
          onPress={() => router.push("/import-statement")}
        />
      </Section>
      {__DEV__ && (
        <Button
          title="Test Shortcuts integration"
          onPress={() => router.push("/shortcuts-test")}
        />
      )}
    </Page>
  );
}
