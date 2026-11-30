import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CategorySheet } from "@/components/transactions/CategorySheet";
import type { UncategorizedTransaction } from "@/db/queries/uncategorized-transactions";
import type { Transaction } from "@/db/schema";
import { useUncategorizedTransactions } from "@/hooks/useUncategorizedTransactions";
import { useAppTheme } from "@/theme/provider";

function formatLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (char) => char.toUpperCase());
}
function formatMoney(transaction: Transaction): string {
  const amount = new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: transaction.currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(transaction.amount / 100);
  return `${transaction.direction === "CREDIT" ? "+" : "−"}${amount}`;
}
function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Nairobi",
  }).format(date);
}
function UncategorizedRow({
  item,
  onPress,
  first,
  last,
}: {
  item: UncategorizedTransaction;
  onPress: () => void;
  first: boolean;
  last: boolean;
}) {
  const { colors } = useAppTheme();
  const { transaction, account } = item;
  const isCredit = transaction.direction === "CREDIT";
  const isTransfer =
    transaction.type === "TRANSFER" || !!transaction.transferGroupId;
  const displayName =
    transaction.counterparty ||
    transaction.description ||
    formatLabel(transaction.operation);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Categorize ${displayName}, ${formatMoney(transaction)}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        first && s.first,
        last && s.last,
        {
          backgroundColor: pressed ? colors.surfaceSecondary : colors.surface,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <View style={[s.icon, { backgroundColor: colors.surfaceSecondary }]}>
        <AntDesign name="tag" size={18} color={colors.textMuted} />
      </View>
      <View style={s.rowInfo}>
        <Text numberOfLines={1} style={[s.name, { color: colors.text }]}>
          {displayName}
        </Text>
        <Text numberOfLines={2} style={[s.meta, { color: colors.textMuted }]}>
          {account.name} · {transaction.isTimestampEstimated ? "Approx. " : ""}
          {formatDate(transaction.transactedAt)}
        </Text>
        <Text style={[s.category, { color: colors.primary }]}>
          Select category
        </Text>
      </View>
      <View style={s.right}>
        <Text
          style={[
            s.amount,
            { color: isCredit && !isTransfer ? colors.income : colors.text },
          ]}
        >
          {formatMoney(transaction)}
        </Text>
        <AntDesign name="right" size={12} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export default function UncategorizedScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const query = useUncategorizedTransactions();
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const items = query.data ?? [];
  const retry = () => {
    void query.refetch();
  };
  return (
    <View style={[s.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: "Uncategorized",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      {query.isPending ? (
        <View style={s.centered}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[s.body, { color: colors.textMuted }]}>
            Loading transactions…
          </Text>
        </View>
      ) : query.isError && !query.data ? (
        <View style={s.centered}>
          <Text style={[s.body, { color: colors.text }]}>
            Could not load transactions.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={[s.retry, { backgroundColor: colors.primarySoft }]}
          >
            <Text style={[s.category, { color: colors.primary }]}>
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={({ transaction }) => transaction.id}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            s.list,
            { paddingBottom: Math.max(24, insets.bottom + 12) },
          ]}
          refreshing={query.isRefetching}
          onRefresh={retry}
          ListHeaderComponent={
            <View style={s.header}>
              <View
                style={[
                  s.summary,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={s.summaryTop}>
                  <View style={s.rowInfo}>
                    <Text style={[s.count, { color: colors.primary }]}>
                      {items.length}
                    </Text>
                    <Text style={[s.name, { color: colors.text }]}>
                      {items.length === 1
                        ? "Transaction to categorize"
                        : "Transactions to categorize"}
                    </Text>
                  </View>
                  <View
                    style={[
                      s.summaryIcon,
                      { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <AntDesign name="tag" size={25} color={colors.primary} />
                  </View>
                </View>
                <Text style={[s.body, { color: colors.textMuted }]}>
                  Assign categories to improve your spending insights.
                </Text>
              </View>
              {query.isRefetchError && (
                <Pressable
                  accessibilityRole="button"
                  onPress={retry}
                  style={[s.retry, { backgroundColor: colors.warningSoft }]}
                >
                  <Text style={[s.body, { color: colors.warning }]}>
                    Could not refresh transactions. Tap to retry.
                  </Text>
                </Pressable>
              )}
              {items.length > 0 && (
                <Text style={[s.sectionLabel, { color: colors.textMuted }]}>
                  NEEDS A CATEGORY
                </Text>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={[s.empty, { backgroundColor: colors.surface }]}>
              <View
                style={[s.emptyIcon, { backgroundColor: colors.primarySoft }]}
              >
                <AntDesign
                  name={
                    query.isRefetchError ? "exclamation-circle" : "check-circle"
                  }
                  size={32}
                  color={query.isRefetchError ? colors.warning : colors.primary}
                />
              </View>
              <Text style={[s.emptyTitle, { color: colors.text }]}>
                {query.isRefetchError
                  ? "No cached transactions"
                  : "You're all caught up"}
              </Text>
              <Text
                style={[
                  s.body,
                  { color: colors.textMuted, textAlign: "center" },
                ]}
              >
                {query.isRefetchError
                  ? "Refresh to check for uncategorized transactions."
                  : "All eligible transactions have been categorized."}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <UncategorizedRow
              item={item}
              first={index === 0}
              last={index === items.length - 1}
              onPress={() => setSelectedTransaction(item.transaction)}
            />
          )}
        />
      )}
      {selectedTransaction && (
        <CategorySheet
          key={selectedTransaction.id}
          visible
          transaction={selectedTransaction}
          onClose={() => setSelectedTransaction(null)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingHorizontal: 20, paddingTop: 12, flexGrow: 1 },
  header: { marginBottom: 12, gap: 20 },
  summary: {
    padding: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  summaryTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  summaryIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  count: {
    fontSize: 38,
    fontWeight: "700",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.7,
    marginLeft: 3,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 14,
    gap: 10,
  },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rowInfo: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 14, fontWeight: "600" },
  meta: { fontSize: 11, lineHeight: 16 },
  body: { fontSize: 13, lineHeight: 20 },
  category: { fontSize: 12, fontWeight: "600", lineHeight: 18 },
  right: { alignItems: "flex-end", gap: 8, maxWidth: "42%" },
  amount: {
    fontSize: 13,
    fontWeight: "600",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  empty: {
    paddingHorizontal: 22,
    paddingVertical: 36,
    borderRadius: 20,
    alignItems: "center",
    gap: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 19, fontWeight: "600", textAlign: "center" },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  retry: {
    padding: 12,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: "center",
  },
});
