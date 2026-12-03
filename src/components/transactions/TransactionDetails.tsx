import type { Transaction } from "@/db/schema";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import type { ReactElement } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type RefreshControlProps,
} from "react-native";

type Props = {
  transaction: Transaction;
  accountName: string;
  categoryName: string | null;
  // Pass the existing CategorySheet opener only when assignment is allowed.
  onChangeCategory?: () => void;
  refreshControl?: ReactElement<RefreshControlProps>;
};

type Detail = {
  label: string;
  value: string;
  emphasis?: boolean;
  selectable?: boolean;
};
const number = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("en-KE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});
const humanize = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const sourceLabels: Record<string, string> = {
  SMS: "SMS",
  PASTED_MESSAGE: "Pasted message",
  SHARED_MESSAGE: "Shared message",
  STATEMENT: "Statement",
  MANUAL: "Manual",
};

function DetailGroup({ title, rows }: { title: string; rows: Detail[] }) {
  const { colors } = useAppTheme();
  if (!rows.length) return null;
  return (
    <View style={s.group}>
      <Text
        accessibilityRole="header"
        style={[s.sectionTitle, { color: colors.textMuted }]}
      >
        {title}
      </Text>
      <View style={[s.card, { backgroundColor: colors.surface }]}>
        {rows.map((row, index) => (
          <View
            key={row.label}
            style={[
              s.detailRow,
              {
                borderBottomColor: colors.border,
                borderBottomWidth:
                  index === rows.length - 1 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text
              style={[
                s.detailLabel,
                {
                  color: row.emphasis ? colors.text : colors.textMuted,
                  fontWeight: row.emphasis ? "600" : "400",
                },
              ]}
            >
              {row.label}
            </Text>
            <Text
              selectable={row.selectable}
              style={[
                s.detailValue,
                {
                  color: colors.text,
                  fontWeight: row.emphasis ? "700" : "500",
                },
              ]}
            >
              {row.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Loaded transaction content. The route owns fetching, error states and CategorySheet. */
export function TransactionDetails({
  transaction: t,
  accountName,
  categoryName,
  onChangeCategory,
  refreshControl,
}: Props) {
  const { colors } = useAppTheme();
  const credit = t.direction === "CREDIT";
  const transfer = t.type === "TRANSFER" || t.transferGroupId != null;
  const incoming = credit && !transfer;
  const amountColor = incoming ? colors.income : colors.text;
  const money = (minor: number) =>
    `${t.currency} ${number.format(minor / 100)}`;
  const name =
    t.counterparty?.trim() || t.description?.trim() || humanize(t.operation);
  const feeKnown = t.isFeeKnown && t.fee != null;
  const summary: Detail[] = [
    { label: "Transaction amount", value: money(t.amount) },
    {
      label: "Transaction fee",
      value: feeKnown ? money(t.fee) : "Not recorded",
    },
  ];
  if (!credit)
    summary.push({
      label: "Total debited",
      value: feeKnown ? money(t.amount + t.fee) : `At least ${money(t.amount)}`,
      emphasis: true,
    });
  summary.push({
    label: "Balance after",
    value: t.balanceAfter == null ? "Not recorded" : money(t.balanceAfter),
  });
  const information: Detail[] = [
    { label: "Account", value: accountName },
    { label: "Type", value: humanize(t.type) },
    { label: "Operation", value: humanize(t.operation) },
    {
      label: "Date & time",
      value: `${t.isTimestampEstimated ? "Approx. " : ""}${date.format(t.transactedAt)}`,
    },
  ];

  if (t.reference)
    information.push({
      label: "Reference",
      value: t.reference,
      selectable: true,
    });
  if (t.counterpartyIdentifier)
    information.push({
      label: "Counterparty identifier",
      value: t.counterpartyIdentifier,
      selectable: true,
    });
  if (t.paymentAccountReference)
    information.push({
      label: "Payment account",
      value: t.paymentAccountReference,
      selectable: true,
    });
  information.push({
    label: "Source",
    value: sourceLabels[t.source] ?? humanize(t.source),
  });
  const notes: Detail[] = [];
  if (t.description?.trim() && t.description.trim() !== name)
    notes.push({
      label: "Description",
      value: t.description,
      selectable: true,
    });
  if (t.notes?.trim())
    notes.push({ label: "Notes", value: t.notes, selectable: true });
  const category =
    categoryName?.trim() || (transfer ? "Transfer" : "Uncategorized");
  const categoryContent = (
    <>
      <View style={[s.categoryIcon, { backgroundColor: colors.primarySoft }]}>
        <AntDesign name="tag" size={20} color={colors.primary} />
      </View>
      <View style={s.categoryText}>
        <Text style={[s.caption, { color: colors.textMuted }]}>Category</Text>
        <Text style={[s.categoryName, { color: colors.text }]}>{category}</Text>
      </View>
      {onChangeCategory && (
        <Text style={[s.change, { color: colors.primary }]}>
          {categoryName ? "Change" : "Assign"}
        </Text>
      )}
    </>
  );
  return (
    <ScrollView
      style={[s.screen, { backgroundColor: colors.background }]}
      contentContainerStyle={s.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}
    >
      <View style={s.hero}>
        <View
          style={[
            s.heroIcon,
            {
              backgroundColor: incoming
                ? colors.incomeSoft
                : colors.surfaceSecondary,
            },
          ]}
        >
          <AntDesign
            name={transfer ? "swap" : credit ? "arrow-down" : "arrow-up"}
            size={29}
            color={incoming ? colors.income : colors.text}
          />
        </View>
        <Text style={[s.caption, { color: colors.textMuted }]}>
          {transfer
            ? credit
              ? "Transfer in"
              : "Transfer out"
            : credit
              ? "Money in"
              : "Money out"}
        </Text>
        <Text
          accessibilityRole="header"
          style={[s.amount, { color: amountColor }]}
        >
          {credit ? "+" : "−"} {money(t.amount)}
        </Text>
        <Text selectable style={[s.counterparty, { color: colors.text }]}>
          {name}
        </Text>
        <Text style={[s.date, { color: colors.textMuted }]}>
          {t.isTimestampEstimated ? "Approx. " : ""}
          {date.format(t.transactedAt)}
        </Text>
      </View>
      {t.needsReview && (
        <View style={[s.notice, { backgroundColor: colors.warningSoft }]}>
          <AntDesign name="info" size={18} color={colors.warning} />
          <Text style={[s.noticeText, { color: colors.warning }]}>
            This transaction needs review.
          </Text>
        </View>
      )}
      {onChangeCategory ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Change category, ${category}`}
          onPress={onChangeCategory}
          style={({ pressed }) => [
            s.categoryCard,
            {
              backgroundColor: pressed
                ? colors.surfaceSecondary
                : colors.surface,
            },
          ]}
        >
          {categoryContent}
        </Pressable>
      ) : (
        <View style={[s.categoryCard, { backgroundColor: colors.surface }]}>
          {categoryContent}
        </View>
      )}
      <DetailGroup
        title={credit ? "Transaction summary" : "Payment summary"}
        rows={summary}
      />
      <DetailGroup title="Transaction information" rows={information} />
      <DetailGroup title="Additional information" rows={notes} />
      <View style={s.footer}>
        <AntDesign name="lock" size={14} color={colors.textMuted} />
        <Text
          style={[s.caption, { color: colors.textMuted, textAlign: "center" }]}
        >
          Stored on your device
        </Text>
      </View>
    </ScrollView>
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
  amount: {
    fontSize: 36,
    fontWeight: "600",
    letterSpacing: -1.2,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  counterparty: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  date: { fontSize: 12, textAlign: "center", lineHeight: 17 },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 14,
    gap: 10,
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
  categoryText: { flex: 1, gap: 3 },
  categoryName: { fontSize: 16, fontWeight: "600" },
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
  footer: { alignItems: "center", gap: 5, paddingVertical: 5 },
});
