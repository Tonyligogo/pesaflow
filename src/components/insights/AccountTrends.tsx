import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAccountTrends } from "../../hooks/useAccountTrends";
import {
  dayLabel,
  kenyaDay,
  monthStart,
  moveMonth,
} from "../../services/accounts/account-date-filter";
import type { ObservedFlow } from "../../services/accounts/account-trends";

const money = (n: number) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const monthLabel = (m: string) =>
  dayLabel(m, { month: "long", year: "numeric" });
function observedMoney(flow: ObservedFlow): string {
  if (!flow.count || flow.missing === flow.count) return "—";
  return `${flow.missing ? "≥ " : ""}${money(flow.known)}`;
}
interface BarMonth {
  month: string;
  a: number | null;
  b: number | null;
  aPartial?: boolean;
  bPartial?: boolean;
}
function TrendBars({
  months,
  aLabel,
  bLabel,
  selected,
  onSelect,
}: {
  months: BarMonth[];
  aLabel: string;
  bLabel: string;
  selected: string;
  onSelect: (month: string) => void;
}) {
  const { colors } = useAppTheme();
  const max = Math.max(1, ...months.flatMap((m) => [m.a ?? 0, m.b ?? 0]));
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.bars}>
        {months.map((m) => {
          const active = m.month === selected;
          const accessible = (n: number | null, partial?: boolean) =>
            n === null
              ? "not reported"
              : `${partial ? "at least " : ""}${money(n)}`;
          return (
            <Pressable
              key={m.month}
              onPress={() => onSelect(m.month)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${monthLabel(m.month)}, ${aLabel} ${accessible(m.a, m.aPartial)}, ${bLabel} ${accessible(m.b, m.bPartial)}`}
              style={[styles.barGroup, { opacity: active ? 1 : 0.65 }]}
            >
              <View
                style={[styles.barPair, { borderBottomColor: colors.border }]}
              >
                {[
                  { value: m.a, partial: m.aPartial, color: colors.income },
                  { value: m.b, partial: m.bPartial, color: colors.textMuted },
                ].map((bar, i) =>
                  bar.value === null ? (
                    <Text
                      key={i}
                      style={[styles.missingBar, { color: colors.textMuted }]}
                    >
                      –
                    </Text>
                  ) : (
                    <View
                      key={i}
                      style={[
                        styles.bar,
                        {
                          backgroundColor: bar.color,
                          height:
                            bar.value === 0
                              ? 1
                              : Math.max(2, Math.round((84 * bar.value) / max)),
                          opacity: bar.partial ? 0.5 : 1,
                        },
                      ]}
                    />
                  ),
                )}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  color: active ? colors.text : colors.textMuted,
                  fontSize: 11,
                  fontWeight: active ? "600" : "400",
                }}
              >
                {dayLabel(m.month, { month: "short" })}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        {[
          { label: aLabel, color: colors.income },
          { label: bLabel, color: colors.textMuted },
        ].map((item) => (
          <View key={item.label} style={styles.legendItem}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 2,
                backgroundColor: item.color,
              }}
            />
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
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
      <TrendBars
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
/** Mount inside the existing Insights screen's scrollable content */
export function AccountTrends() {
  const { colors } = useAppTheme();
  const [today, setToday] = useState(() => kenyaDay(new Date()));
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setToday(kenyaDay(new Date())), 15000);
    return () => clearInterval(timer);
  }, []);
  const currentMonth = monthStart(today);
  const month =
    chosenMonth && chosenMonth < currentMonth ? chosenMonth : currentMonth;
  const select = (next: string) =>
    setChosenMonth(next >= currentMonth ? null : next);
  const query = useAccountTrends(month, today);
  const data = query.data;
  if (!data)
    return query.isPending ? (
      <ActivityIndicator color={colors.primary} />
    ) : (
      <Pressable onPress={() => void query.refetch()}>
        <Text style={{ color: colors.danger }}>
          Could not load account trends. Retry
        </Text>
      </Pressable>
    );
  if (
    !data.savings.length &&
    !data.facility &&
    !data.blocked.length &&
    !data.walletConflict
  )
    return null;
  const selected = <T extends { month: string }>(rows: T[]) =>
    rows.find((row) => row.month === month)!;
  return (
    <View style={{ gap: 12 }}>
      <Text style={[styles.heading, { color: colors.text }]}>
        Account trends
      </Text>
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
        Separate month selection for savings and borrowing.
      </Text>
      <View
        style={[
          styles.selector,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          hitSlop={8}
          onPress={() => select(moveMonth(month, -1))}
          style={styles.arrow}
        >
          <AntDesign name="left" color={colors.text} size={20} />
        </Pressable>
        <Text style={{ color: colors.text, fontWeight: "600" }}>
          {monthLabel(month)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          disabled={month === currentMonth}
          accessibilityState={{ disabled: month === currentMonth }}
          hitSlop={8}
          onPress={() => select(moveMonth(month, 1))}
          style={styles.arrow}
        >
          <AntDesign
            name="right"
            color={month === currentMonth ? colors.disabledText : colors.text}
            size={20}
          />
        </Pressable>
      </View>
      {query.isRefetchError && (
        <Pressable onPress={() => void query.refetch()}>
          <Text style={{ color: colors.warning }}>
            Could not refresh. Retry
          </Text>
        </Pressable>
      )}
      {(data.blocked.length > 0 || data.walletConflict) && (
        <Text style={{ color: colors.warning, fontSize: 12 }}>
          Account conflict detected. Some recorded activity may be incomplete.
        </Text>
      )}
      {data.savings.map(({ provider, account, months }) => {
        const m = selected(months);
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
            onSelect={select}
            note={m.count ? undefined : "No recorded transfers this month"}
          />
        );
      })}
      {data.facility &&
        (() => {
          const { account, months } = data.facility;
          const m = selected(months);
          const outstanding = m.outstanding;
          const chartValue = (f: ObservedFlow) =>
            f.count > f.missing ? f.known : null;
          const partial = m.borrowed.missing > 0 || m.repaid.missing > 0;
          const approximate = m.estimated > 0;
          const note = [
            m.observations === 0 ? "No recorded observations this month" : null,
            partial ? "Some amounts unavailable" : null,
            approximate ? "Some dates estimated" : null,
            outstanding.status === "CONFLICT"
              ? "Conflicting outstanding reports"
              : null,
          ]
            .filter(Boolean)
            .join(" · ");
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
              onSelect={select}
              liability
              note={note || undefined}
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
  selector: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 8,
  },
  arrow: { padding: 10 },
  bars: { flexDirection: "row", gap: 5 },
  barGroup: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  barPair: {
    width: "100%",
    height: 88,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-end",
    gap: 3,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flex: 1,
    maxWidth: 15,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  missingBar: { flex: 1, textAlign: "center", maxWidth: 15 },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 12,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
});
