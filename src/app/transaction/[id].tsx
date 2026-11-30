import { CategorySheet } from "@/components/transactions/CategorySheet";
import { useTransactionDetails } from "@/hooks/useTransactionDetails";
import { getAssignableCategoryType } from "@/services/transactions/assign-category";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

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
    .replace(/^./, (c) => c.toUpperCase());
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={s.group}>
      <Text
        accessibilityRole="header"
        style={[s.sectionTitle, { color: colors.textMuted }]}
      >
        {title}
      </Text>
      <View style={[s.card, { backgroundColor: colors.surface }]}>
        {children}
      </View>
    </View>
  );
}

function DetailRow({
  label,
  value,
  first = false,
  emphasis = false,
}: {
  label: string;
  value: string;
  first?: boolean;
  emphasis?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        s.detailRow,
        {
          borderTopColor: colors.border,
          borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <Text
        style={[
          s.detailLabel,
          {
            color: emphasis ? colors.text : colors.textMuted,
            fontWeight: emphasis ? "600" : "400",
          },
        ]}
      >
        {label}
      </Text>
      <Text
        selectable
        style={[
          s.detailValue,
          { color: colors.text, fontWeight: emphasis ? "600" : "500" },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

type TransactionDetails = NonNullable<
  ReturnType<typeof useTransactionDetails>["data"]
>;

function LoadedTransaction({ data }: { data: TransactionDetails }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [categorySheetVisible, setCategorySheetVisible] = useState(false);
  const { transaction, account, category, merchant, linkedTransactions } = data;
  const canEditCategory = getAssignableCategoryType(transaction) !== null;
  const isCredit = transaction.direction === "CREDIT";
  const isTransfer =
    transaction.type === "TRANSFER" || !!transaction.transferGroupId;
  const highlighted = isCredit && !isTransfer;

  const money = (value: number) => formatMoney(value, transaction.currency);
  const displayName =
    transaction.counterparty ||
    merchant?.name ||
    transaction.description ||
    formatLabel(transaction.operation);
  const categoryName =
    category?.name ?? (canEditCategory ? "Select category" : "Not applicable");
  const amountColor = highlighted ? colors.income : colors.text;
  const directionLabel = isTransfer
    ? isCredit
      ? "Transfer in"
      : "Transfer out"
    : isCredit
      ? "Money in"
      : "Money out";

  return (
    <View style={s.screen}>
      <ScrollView
        style={s.screen}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.hero}>
          <View
            style={[
              s.heroIcon,
              {
                backgroundColor: highlighted
                  ? colors.incomeSoft
                  : colors.surfaceSecondary,
              },
            ]}
          >
            <AntDesign
              name={isTransfer ? "swap" : isCredit ? "arrow-down" : "arrow-up"}
              size={29}
              color={amountColor}
            />
          </View>
          <Text style={[s.caption, { color: colors.textMuted }]}>
            {directionLabel}
          </Text>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            style={[s.amount, { color: amountColor }]}
          >
            {isCredit ? "+" : "−"} {money(transaction.amount)}
          </Text>
          <Text selectable style={[s.counterparty, { color: colors.text }]}>
            {displayName}
          </Text>
          <Text style={[s.caption, s.centerText, { color: colors.textMuted }]}>
            {transaction.isTimestampEstimated ? "Approx. " : ""}
            {formatDate(transaction.transactedAt)}
          </Text>
          <View
            style={[s.typePill, { backgroundColor: colors.surfaceSecondary }]}
          >
            <Text style={[s.caption, { color: colors.textSecondary }]}>
              {formatLabel(transaction.type)}
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole={canEditCategory ? "button" : undefined}
          accessibilityLabel={
            canEditCategory ? `Change category, ${categoryName}` : undefined
          }
          disabled={!canEditCategory}
          onPress={() => setCategorySheetVisible(true)}
          style={({ pressed }) => [
            s.categoryCard,
            {
              backgroundColor: pressed
                ? colors.surfaceSecondary
                : colors.surface,
            },
          ]}
        >
          <View
            style={[
              s.categoryIcon,
              {
                backgroundColor: canEditCategory
                  ? colors.primarySoft
                  : colors.surfaceSecondary,
              },
            ]}
          >
            <AntDesign
              name="tag"
              size={20}
              color={canEditCategory ? colors.primary : colors.textMuted}
            />
          </View>
          <View style={s.categoryText}>
            <Text style={[s.caption, { color: colors.textMuted }]}>
              Category
            </Text>
            <Text style={[s.categoryName, { color: colors.text }]}>
              {categoryName}
            </Text>
          </View>
          {canEditCategory && (
            <View style={s.categoryAction}>
              <Text style={[s.change, { color: colors.primary }]}>
                {category ? "Change" : "Assign"}
              </Text>
              <AntDesign name="right" size={13} color={colors.primary} />
            </View>
          )}
        </Pressable>

        <Section title="Financial details">
          <DetailRow first label="Amount" value={money(transaction.amount)} />
          <DetailRow
            label="Transaction fee"
            value={
              transaction.isFeeKnown ? money(transaction.fee) : "Not recorded"
            }
          />
          <DetailRow
            label="Balance after"
            value={
              transaction.balanceAfter === null
                ? "Not recorded"
                : money(transaction.balanceAfter)
            }
          />
        </Section>

        <Section title="Transaction information">
          <DetailRow first label="Account" value={account.name} />
          <DetailRow label="Type" value={formatLabel(transaction.type)} />
          <DetailRow
            label="Merchant"
            value={merchant?.name ?? "Not assigned"}
          />
          <DetailRow
            label="Reference"
            value={transaction.reference ?? "Not available"}
          />
          <DetailRow
            label={isCredit ? "Sender" : "Recipient"}
            value={transaction.counterparty ?? "Not available"}
          />
          {!!transaction.counterpartyIdentifier && (
            <DetailRow
              label="Counterparty identifier"
              value={transaction.counterpartyIdentifier}
            />
          )}
          {!!transaction.paymentAccountReference && (
            <DetailRow
              label="Payment account"
              value={transaction.paymentAccountReference}
            />
          )}
        </Section>

        {!!transaction.transferGroupId && (
          <Section title="Linked transfer">
            {linkedTransactions.length === 0 ? (
              <Text style={[s.missingTransfer, { color: colors.warning }]}>
                The corresponding transfer entry could not be found.
              </Text>
            ) : (
              linkedTransactions.map((entry, index) => {
                const credit = entry.transaction.direction === "CREDIT";
                return (
                  <Pressable
                    key={entry.transaction.id}
                    accessibilityRole="button"
                    accessibilityLabel={`View linked transfer, ${entry.account.name}`}
                    onPress={() =>
                      router.push({
                        pathname: "/transaction/[id]",
                        params: { id: entry.transaction.id },
                      })
                    }
                    style={({ pressed }) => [
                      s.linkedEntry,
                      {
                        borderTopColor: colors.border,
                        borderTopWidth:
                          index === 0 ? 0 : StyleSheet.hairlineWidth,
                        opacity: pressed ? 0.65 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[
                        s.linkIcon,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <AntDesign
                        name="swap"
                        size={18}
                        color={colors.textMuted}
                      />
                    </View>
                    <View style={s.linkText}>
                      <Text style={[s.linkName, { color: colors.text }]}>
                        {entry.account.name}
                      </Text>
                      <Text style={[s.caption, { color: colors.textMuted }]}>
                        {credit ? "Transfer in" : "Transfer out"}
                      </Text>
                    </View>
                    <Text style={[s.linkAmount, { color: colors.text }]}>
                      {credit ? "+" : "−"}{" "}
                      {formatMoney(
                        entry.transaction.amount,
                        entry.transaction.currency,
                      )}
                    </Text>
                    <AntDesign
                      name="right"
                      size={12}
                      color={colors.textMuted}
                    />
                  </Pressable>
                );
              })
            )}
          </Section>
        )}
        <View style={s.footer}>
          <AntDesign name="lock" size={14} color={colors.textMuted} />
          <Text style={[s.caption, s.centerText, { color: colors.textMuted }]}>
            Stored on your device
          </Text>
        </View>
      </ScrollView>
      <CategorySheet
        visible={categorySheetVisible}
        transaction={transaction}
        onClose={() => setCategorySheetVisible(false)}
      />
    </View>
  );
}

export default function TransactionDetailsScreen() {
  const { colors } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const transactionId = typeof params.id === "string" ? params.id : undefined;
  const query = useTransactionDetails(transactionId);
  const data =
    query.data?.transaction.id === transactionId ? query.data : undefined;
  const retry = () => {
    void query.refetch();
  };

  return (
    <View style={[s.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: "Transaction details",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      {!transactionId || !data ? (
        <View style={s.centered}>
          {transactionId && query.isPending ? (
            <>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ color: colors.textMuted }}>
                Loading transaction...
              </Text>
            </>
          ) : (
            <>
              <Text style={[s.centerText, { color: colors.text }]}>
                {!transactionId
                  ? "Invalid transaction ID."
                  : query.isError
                    ? "Could not load the transaction."
                    : "Transaction not found."}
              </Text>
              {!!transactionId && query.isError && (
                <Pressable
                  accessibilityRole="button"
                  onPress={retry}
                  style={[s.retry, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={[s.change, { color: colors.primary }]}>
                    Retry
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      ) : (
        <>
          {query.isRefetchError && (
            <Pressable
              accessibilityRole="button"
              onPress={retry}
              style={s.retryNotice}
            >
              <Text style={[s.caption, { color: colors.warning }]}>
                Could not refresh. Tap to retry.
              </Text>
            </Pressable>
          )}
          <LoadedTransaction key={transactionId} data={data} />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 23,
  },
  hero: { alignItems: "center", paddingTop: 8, paddingBottom: 6, gap: 8 },
  heroIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5,
  },
  caption: { fontSize: 12, lineHeight: 17 },
  centerText: { textAlign: "center" },
  amount: {
    width: "100%",
    fontSize: 36,
    fontWeight: "600",
    letterSpacing: -1.2,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  counterparty: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  typePill: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 20,
    marginTop: 3,
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
  categoryCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 17,
    gap: 12,
    minHeight: 72,
  },
  categoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryText: { flex: 1, minWidth: 0, gap: 3 },
  categoryName: { fontSize: 16, fontWeight: "600" },
  categoryAction: { flexDirection: "row", alignItems: "center", gap: 5 },
  change: { fontSize: 13, fontWeight: "600" },
  group: { gap: 9 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginLeft: 3,
  },
  card: { borderRadius: 16, paddingHorizontal: 15, overflow: "hidden" },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 14,
    paddingVertical: 14,
  },
  detailLabel: { flex: 1, fontSize: 13, lineHeight: 19 },
  detailValue: {
    flex: 1.25,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  linkedEntry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 15,
  },
  linkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  linkText: { flex: 1, minWidth: 0, gap: 4 },
  linkName: { fontSize: 14, fontWeight: "600" },
  linkAmount: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  missingTransfer: { paddingVertical: 14, fontSize: 13, lineHeight: 19 },
  footer: { alignItems: "center", gap: 5, paddingVertical: 5 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 12,
  },
  retry: {
    borderRadius: 12,
    paddingHorizontal: 20,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  retryNotice: { paddingHorizontal: 20, paddingVertical: 10 },
});
