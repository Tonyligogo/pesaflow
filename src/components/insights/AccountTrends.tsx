import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useAccountTrends } from "../../hooks/useAccountTrends";
import { dayLabel, kenyaDay } from "../../services/accounts/account-date-filter";
import type { ObservedFlow } from "../../services/accounts/account-trends";
import { MonthlyBarChart, type BarMonth } from "./MonthlyBarChart";
import { money } from "./format";

function observedMoney(flow: ObservedFlow): string {
  if (!flow.count || flow.missing === flow.count) return "—";
  return `${flow.missing ? "≥ " : ""}${money(flow.known)}`;
}
function TrendCard({
  name,
  accountId,
  headline,
  total,
  aLabel,
  bLabel,
  aValue,
  bValue,
  months,
  selected,
  onSelect,
  note,
  liability,
}: {
  name: string;
  accountId: string;
  headline: string;
  total: string;
  aLabel: string;
  bLabel: string;
  aValue: string;
  bValue: string;
  months: BarMonth[];
  selected: string;
  onSelect: (month: string) => void;
  note?: string;
  liability?: boolean;
}) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${name} account`}
        onPress={() =>
          router.push({ pathname: "/account/[id]", params: { id: accountId } })
        }
        style={styles.row}
      >
        <Text style={[styles.heading, { color: colors.text }]}>{name}</Text>
        <AntDesign name="right" size={18} color={colors.textMuted} />
      </Pressable>
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
          {headline}
        </Text>
        <Text
          style={[
            styles.total,
            { color: liability ? colors.liability : colors.text },
          ]}
        >
          {total}
        </Text>
      </View>
      <View style={styles.metrics}>
        {[
          { label: aLabel, value: aValue, color: colors.income },
          { label: bLabel, value: bValue, color: colors.textMuted },
        ].map((metric) => (
          <View key={metric.label} style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {metric.label}
            </Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.amount, { color: metric.color }]}
            >
              {metric.value}
            </Text>
          </View>
        ))}
      </View>
      <MonthlyBarChart
        months={months}
        aLabel={aLabel}
        bLabel={bLabel}
        selected={selected}
        onSelect={onSelect}
      />
      {!!note && (
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>{note}</Text>
      )}
    </View>
  );
}
/** Only mounted for the selected account-trend section. */
export function AccountTrends({ month, today, active, scope, onSelect }: {
  month: string;
  today: string;
  active: boolean;
  scope: "savings" | "borrowing";
  onSelect: (month: string) => void;
}) {
  const { colors } = useAppTheme();
  const query = useAccountTrends(month, today, active, scope);
  const data = query.data;
  if (!data)
    return query.isPending ? (
      <ActivityIndicator color={colors.primary} />
    ) : (
      <Pressable accessibilityRole="button" onPress={() => void query.refetch({ cancelRefetch: false })}>
        <Text style={{ color: colors.danger }}>
          Could not load account trends. Retry
        </Text>
      </Pressable>
    );
  const facility = data.facility;
  const empty = scope === "savings" ? !data.savings.length : !facility;
  const selected = <T extends { month: string }>(rows: T[]) =>
    rows.find((row) => row.month === month);
  return (
    <View style={{ gap: 12 }}>
      <Text style={[styles.heading, { color: colors.text }]}>
        {scope === "savings" ? "Savings & investments" : "Borrowing & repayments"}
      </Text>
      {query.isRefetchError && (
        <Pressable accessibilityRole="button" onPress={() => void query.refetch({ cancelRefetch: false })}>
          <Text style={{ color: colors.warning }}>
            Could not refresh. Retry
          </Text>
        </Pressable>
      )}
      {empty && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={{ color: colors.textMuted }}>
            {scope === "savings" ? "No savings or investment summary available." : "No borrowing summary available."}
          </Text>
        </View>
      )}
      {scope === "savings" && data.savings.map(({ provider, account, months }) => {
        const m = selected(months);
        if (!m) return <Text key={account.id} style={{ color: colors.textMuted }}>No summary for this month.</Text>;
        const savings = provider === "MSHWARI";
        return (
          <TrendCard
            key={account.id}
            name={account.name}
            accountId={account.id}
            headline={
              savings ? "Net recorded savings" : "Net recorded contributions"
            }
            total={money(m.net)}
            aLabel={savings ? "Deposited" : "Invested"}
            bLabel="Withdrawn"
            aValue={money(m.deposits)}
            bValue={money(m.withdrawals)}
            months={months.map((b) => ({
              month: b.month,
              a: b.deposits,
              b: b.withdrawals,
            }))}
            selected={month}
            onSelect={onSelect}
            note={m.count ? undefined : "No recorded transfers this month"}
          />
        );
      })}
      {scope === "borrowing" && facility &&
        (() => {
          const { account, months } = facility;
          const m = selected(months);
          if (!m) return <Text style={{ color: colors.textMuted }}>No summary for this month.</Text>;
          const outstanding = m.outstanding;
          const chartValue = (f: ObservedFlow) =>
            f.count > f.missing ? f.known : null;
          return (
            <TrendCard
              name={account.name}
              accountId={account.id}
              headline={
                outstanding.status === "RECORDED"
                  ? `Outstanding reported ${dayLabel(kenyaDay(outstanding.at), { day: "numeric", month: "short" })}`
                  : "Reported outstanding this month"
              }
              total={
                outstanding.status === "RECORDED"
                  ? `${outstanding.estimated ? "≈ " : ""}${money(outstanding.amount)}`
                  : "—"
              }
              aLabel="Recorded borrowing"
              bLabel="Recorded repayments"
              aValue={observedMoney(m.borrowed)}
              bValue={observedMoney(m.repaid)}
              months={months.map((b) => ({
                month: b.month,
                a: chartValue(b.borrowed),
                b: chartValue(b.repaid),
                aPartial: b.borrowed.missing > 0,
                bPartial: b.repaid.missing > 0,
              }))}
              selected={month}
              onSelect={onSelect}
              liability
              note={m.observations === 0 ? "No recorded activity this month" : undefined}
            />
          );
        })()}
    </View>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: "600" },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 16 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  total: { fontSize: 24, fontWeight: "700", fontVariant: ["tabular-nums"] },
  metrics: { flexDirection: "row", gap: 12 },
  amount: { fontSize: 16, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
