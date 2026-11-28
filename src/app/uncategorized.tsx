import { useState } from "react";

import {
    ActivityIndicator,
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";

import type { Transaction } from "@/db/schema";

import type { UncategorizedTransaction } from "@/db/queries/uncategorized-transactions";

import { useUncategorizedTransactions } from "@/hooks/useUncategorizedTransactions";

import { CategorySheet } from "@/components/transactions/CategorySheet";

import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";

function formatLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (char) => char.toUpperCase());
}

function formatMoney(transaction: Transaction): string {
  const isCredit = transaction.direction === "CREDIT";

  const amount = new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: transaction.currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(transaction.amount / 100);

  return `${isCredit ? "+" : "−"}${amount}`;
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
}: {
  item: UncategorizedTransaction;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();

  const { transaction, account } = item;

  const isCredit = transaction.direction === "CREDIT";

  const displayName =
    transaction.counterparty ||
    transaction.description ||
    formatLabel(transaction.operation);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Categorize ${displayName}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.transactionRow,
        {
          backgroundColor: pressed ? colors.surfaceSecondary : colors.surface,

          borderColor: colors.border,
        },
      ]}
    >
      <View
        style={[
          styles.iconContainer,
          {
            backgroundColor: colors.surfaceSecondary,
          },
        ]}
      >
        <AntDesign name="tag" size={20} color={colors.textSecondary} />
      </View>

      <View style={styles.transactionInfo}>
        <Text
          numberOfLines={1}
          style={[styles.transactionName, { color: colors.text }]}
        >
          {displayName}
        </Text>

        <Text
          numberOfLines={1}
          style={[styles.metadata, { color: colors.textMuted }]}
        >
          {account.name}
          {" · "}
          {formatDate(transaction.transactedAt)}
        </Text>

        <Text style={[styles.categoryLabel, { color: colors.primary }]}>
          Select category
        </Text>
      </View>

      <View style={styles.amountContainer}>
        <Text
          style={[
            styles.amount,
            {
              color: isCredit ? colors.income : colors.expense,
            },
          ]}
        >
          {formatMoney(transaction)}
        </Text>

        <AntDesign name="right" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export default function UncategorizedScreen() {
  const { colors } = useAppTheme();

  const query = useUncategorizedTransactions();

  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);

  if (query.isPending) {
    return (
      <View
        style={[
          styles.centered,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <ActivityIndicator color={colors.primary} />

        <Text style={{ color: colors.textMuted }}>Loading transactions...</Text>
      </View>
    );
  }

  if (query.isError && !query.data) {
    return (
      <View
        style={[
          styles.centered,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <Text style={{ color: colors.text }}>Could not load transactions.</Text>

        <Pressable
          onPress={() => {
            void query.refetch();
          }}
        >
          <Text style={{ color: colors.primary }}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const items = query.data ?? [];

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
      }}
    >
      <FlatList
        data={items}
        keyExtractor={({ transaction }) => transaction.id}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        refreshing={query.isRefetching}
        onRefresh={() => {
          void query.refetch();
        }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.summaryCount, { color: colors.text }]}>
                {items.length}
              </Text>

              <Text
                style={{
                  color: colors.textSecondary,
                  fontWeight: "500",
                }}
              >
                {items.length === 1
                  ? "Transaction to categorize"
                  : "Transactions to categorize"}
              </Text>

              <Text style={[styles.metadata, { color: colors.textMuted }]}>
                Assign categories to better understand your finances.
              </Text>
            </View>

            {query.isRefetchError && (
              <Pressable
                onPress={() => {
                  void query.refetch();
                }}
              >
                <Text style={{ color: colors.warning }}>
                  Could not refresh transactions. Tap to retry.
                </Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIcon,
                {
                  backgroundColor: colors.primarySoft,
                },
              ]}
            >
              <AntDesign name="check-circle" size={36} color={colors.primary} />
            </View>

            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              You're all caught up
            </Text>

            <Text
              style={[styles.emptyDescription, { color: colors.textMuted }]}
            >
              All eligible transactions have been categorized.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <UncategorizedRow
            item={item}
            onPress={() => setSelectedTransaction(item.transaction)}
          />
        )}
      />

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

const styles = StyleSheet.create({
  list: {
    padding: 16,
    paddingBottom: 40,
    flexGrow: 1,
  },

  listHeader: {
    marginBottom: 18,
    gap: 10,
  },

  summaryCard: {
    padding: 20,
    borderWidth: 1,
    borderRadius: 14,
    gap: 6,
  },

  summaryCount: {
    fontSize: 34,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },

  transactionRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },

  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  transactionInfo: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },

  transactionName: {
    fontSize: 15,
    fontWeight: "600",
  },

  metadata: {
    fontSize: 12,
    lineHeight: 18,
  },

  categoryLabel: {
    fontSize: 12,
    fontWeight: "500",
  },

  amountContainer: {
    alignItems: "flex-end",
    gap: 8,
  },

  amount: {
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },

  emptyState: {
    paddingVertical: 60,
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 12,
  },

  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
  },

  emptyDescription: {
    textAlign: "center",
    lineHeight: 22,
    fontSize: 14,
  },

  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
});
