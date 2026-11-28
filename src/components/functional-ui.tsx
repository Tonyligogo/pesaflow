import type { ReactNode } from "react";

import {
  ActivityIndicator,
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { Transaction } from "../db/schema";
import { formatMoney } from "../utils/money";

export function Page({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>

      {children}
    </View>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={{ flex: 1 }}>{label}</Text>

      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export function money(amount: number | null): string {
  return amount === null ? "Unknown" : formatMoney(amount);
}

export function LoadingState() {
  return (
    <View style={{ padding: 24 }}>
      <ActivityIndicator />
      <Text style={{ textAlign: "center" }}>Loading...</Text>
    </View>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Text>Could not load financial data.</Text>

      <Button title="Try again" onPress={onRetry} />
    </View>
  );
}

export function TransactionRow({
  transaction,
  accountName,
  categoryName,
  onPress,
}: {
  transaction: Transaction;
  accountName?: string;
  categoryName?: string;
  onPress?: () => void;
}) {
  const isCredit = transaction.direction === "CREDIT";

  const signedAmount = isCredit ? transaction.amount : -transaction.amount;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
    >
      {/* Existing transaction row content */}
      <View style={styles.transaction}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontWeight: "600" }}>
            {transaction.counterparty ??
              transaction.description ??
              transaction.operation.replace(/_/g, " ")}{" "}
          </Text>

          <Text style={styles.muted}>
            {accountName ?? "Account"}
            {" · "}
            {categoryName ?? transaction.type}
          </Text>

          <Text style={styles.muted}>
            {transaction.transactedAt.toLocaleString()}
          </Text>

          {transaction.needsReview && (
            <Text style={{ color: "#B45309" }}>Needs review</Text>
          )}
        </View>

        <View style={{ alignItems: "flex-end" }}>
          <Text
            style={{
              fontWeight: "600",
              color: isCredit ? "#15803D" : "#111827",
            }}
          >
            {isCredit ? "+" : ""}
            {formatMoney(signedAmount)}
          </Text>

          {transaction.fee > 0 && (
            <Text style={styles.muted}>
              Fee: {formatMoney(transaction.fee)}
            </Text>
          )}

          {!transaction.isFeeKnown && (
            <Text style={styles.muted}>Fee unknown</Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },

  content: {
    padding: 16,
    gap: 20,
  },

  section: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 12,
  },

  heading: {
    fontSize: 18,
    fontWeight: "600",
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  value: {
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },

  muted: {
    fontSize: 12,
    color: "#6B7280",
  },

  transaction: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    gap: 12,
  },

  input: {
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
  },
});
