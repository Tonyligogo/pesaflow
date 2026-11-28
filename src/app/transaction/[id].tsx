import { useState, type ReactNode } from "react";

import {
  ActivityIndicator,
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useLocalSearchParams, useRouter } from "expo-router";

import { CategorySheet } from "@/components/transactions/CategorySheet";
import { useTransactionDetails } from "@/hooks/useTransactionDetails";
import { getAssignableCategoryType } from "@/services/transactions/assign-category";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";

function formatMoney(amount: number, currency = "KES"): string {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi",
  }).format(date);
}

function formatLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (char) => char.toUpperCase());
}

function formatSource(source: string): string {
  switch (source) {
    case "SMS":
      return "SMS";

    case "STATEMENT":
      return "M-Pesa statement";

    case "PASTED_MESSAGE":
      return "Pasted message";

    case "SHARED_MESSAGE":
      return "Shared message";

    case "MANUAL":
      return "Manual entry";

    default:
      return formatLabel(source);
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();

  return (
    <View
      style={[
        styles.section,
        {
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>

      {children}
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.detailRow}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>

      <Text selectable style={[styles.value, { color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
}

export default function TransactionDetailsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const params = useLocalSearchParams<{
    id?: string;
  }>();
  const [categorySheetVisible, setCategorySheetVisible] = useState(false);
  const transactionId = typeof params.id === "string" ? params.id : undefined;

  const query = useTransactionDetails(transactionId);

  if (!transactionId) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: colors.text }}>Invalid transaction ID.</Text>
      </View>
    );
  }

  if (query.isPending) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />

        <Text style={{ color: colors.textMuted }}>Loading transaction...</Text>
      </View>
    );
  }

  if (query.isError) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: colors.text }}>
          Could not load the transaction.
        </Text>

        <Button
          title="Retry"
          onPress={() => {
            void query.refetch();
          }}
        />
      </View>
    );
  }

  if (!query.data) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: colors.text }}>Transaction not found.</Text>
      </View>
    );
  }

  const { transaction, account, category, merchant, linkedTransactions } =
    query.data;

  const canEditCategory = getAssignableCategoryType(transaction) !== null;

  const isCredit = transaction.direction === "CREDIT";

  const signedAmount = isCredit ? transaction.amount : -transaction.amount;

  const walletMovement = transaction.isFeeKnown
    ? signedAmount - transaction.fee
    : null;

  const money = (value: number) => formatMoney(value, transaction.currency);

  const displayName =
    transaction.counterparty ||
    merchant?.name ||
    transaction.description ||
    formatLabel(transaction.operation);

  return (
    <ScrollView
      style={{
        flex: 1,
        backgroundColor: colors.background,
      }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.container}
    >
      {/* Transaction overview */}
      <View style={styles.overview}>
        <Text
          style={[
            styles.amount,
            {
              color: isCredit ? colors.income : colors.expense,
            },
          ]}
        >
          {isCredit ? "+" : ""}
          {money(signedAmount)}
        </Text>

        <Text style={[styles.counterparty, { color: colors.text }]}>
          {displayName}
        </Text>

        <Text style={{ color: colors.textMuted }}>
          {formatDate(transaction.transactedAt)}
        </Text>

        <View style={[styles.typePill, { backgroundColor: colors.surface }]}>
          <Text style={{ color: colors.text }}>
            {formatLabel(transaction.type)}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole={canEditCategory ? "button" : undefined}
        disabled={!canEditCategory}
        onPress={() => setCategorySheetVisible(true)}
        style={[
          styles.section,
          {
            borderColor: colors.border,
            backgroundColor: colors.surface,
          },
        ]}
      >
        <Text style={[styles.label, { color: colors.textMuted }]}>
          Category
        </Text>

        <View
          style={{
            flex: 1,
            flexDirection: "row",
            // justifyContent: "flex-end",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Text
            style={{
              flexShrink: 1,
              textAlign: "right",
              fontSize: 14,
              fontWeight: "500",

              color: canEditCategory ? colors.primary : colors.textMuted,
            }}
          >
            {category?.name ??
              (canEditCategory ? "Select category" : "Not applicable")}
          </Text>

          {canEditCategory && (
            <AntDesign name="right" size={16} color={colors.primary} />
          )}
        </View>
      </Pressable>

      {/* Financial information */}
      <Section title="Financial details">
        <DetailRow label="Account" value={account.name} />

        <DetailRow
          label="Direction"
          value={formatLabel(transaction.direction)}
        />

        <DetailRow label="Principal amount" value={money(transaction.amount)} />

        <DetailRow
          label="Transaction fee"
          value={transaction.isFeeKnown ? money(transaction.fee) : "Unknown"}
        />

        <DetailRow
          label="Account movement"
          value={
            walletMovement === null ? "Fee unknown" : money(walletMovement)
          }
        />

        <DetailRow
          label="Reported balance after"
          value={
            transaction.balanceAfter === null
              ? "Not available"
              : money(transaction.balanceAfter)
          }
        />
      </Section>

      {/* Transaction information */}
      <Section title="Transaction information">
        <DetailRow label="Type" value={formatLabel(transaction.type)} />

        <DetailRow
          label="Operation"
          value={formatLabel(transaction.operation)}
        />

        <DetailRow label="Merchant" value={merchant?.name ?? "Not assigned"} />
        <DetailRow
          label="Reference"
          value={transaction.reference ?? "Not available"}
        />
        <DetailRow
          label="Recipient"
          value={transaction.counterparty ?? "Not available"}
        />
      </Section>

      {/* Linked transfer entries */}
      {transaction.transferGroupId && (
        <Section title="Linked transfer">
          {linkedTransactions.length === 0 ? (
            <Text style={{ color: colors.warning }}>
              The corresponding transfer entry could not be found.
            </Text>
          ) : (
            linkedTransactions.map((entry) => {
              const credit = entry.transaction.direction === "CREDIT";

              return (
                <Pressable
                  key={entry.transaction.id}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: "/transaction/[id]",
                      params: {
                        id: entry.transaction.id,
                      },
                    })
                  }
                  style={[styles.linkedEntry, { borderColor: colors.border }]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.bold, { color: colors.text }]}>
                      {entry.account.name}
                    </Text>

                    <Text style={{ color: colors.textMuted }}>
                      {formatLabel(entry.transaction.direction)}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.bold,
                      {
                        color: credit ? colors.income : colors.expense,
                      },
                    ]}
                  >
                    {formatMoney(
                      credit
                        ? entry.transaction.amount
                        : -entry.transaction.amount,
                      entry.transaction.currency,
                    )}
                  </Text>
                </Pressable>
              );
            })
          )}
        </Section>
      )}

      <CategorySheet
        visible={categorySheetVisible}
        transaction={transaction}
        onClose={() => setCategorySheetVisible(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },

  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },

  overview: {
    alignItems: "center",
    paddingVertical: 24,
    gap: 8,
  },

  amount: {
    fontSize: 32,
    fontWeight: "700",
  },

  counterparty: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },

  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },

  section: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
  },

  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16,
  },

  label: {
    fontSize: 14,
    flex: 1,
  },

  value: {
    fontSize: 14,
    fontWeight: "500",
    textAlign: "right",
    flex: 1,
  },

  reviewBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },

  linkedEntry: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    gap: 12,
  },

  flex: {
    flex: 1,
    gap: 4,
  },

  bold: {
    fontWeight: "600",
  },
});
