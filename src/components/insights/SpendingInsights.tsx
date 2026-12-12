import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useMonthlyInsights } from "../../hooks/useMonthlyInsights";
import type { MonthlyInsightTotals } from "../../db/queries/monthly-insights";
import type { InsightMonth } from "../../services/insights/monthly-insights";
import { MonthlyBarChart } from "./MonthlyBarChart";
import { money } from "./format";

const out = (m: MonthlyInsightTotals) => m.expenses + m.fees;

function Summary({ month }: { month: InsightMonth }) {
  const { colors } = useAppTheme();
  const net = month.income - out(month);
  return (
    <View style={[s.card, { backgroundColor: colors.surface }]}>
      <Text style={[s.small, { color: colors.textMuted }]}>Income less recorded spending</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={[s.total, { color: net >= 0 ? colors.income : colors.text }]}
      >
        {money(net)}
      </Text>
      <View style={[s.divider, { backgroundColor: colors.border }]} />
      <View style={s.metrics}>
        {[
          {
            label: "Income",
            amount: month.income,
            icon: "arrow-down" as const,
            color: colors.income,
          },
          {
            label: "Spending + fees",
            amount: out(month),
            icon: "arrow-up" as const,
            color: colors.textMuted,
          },
        ].map((item) => (
          <View key={item.label} style={s.metric}>
            <View style={s.metricLabel}>
              <AntDesign name={item.icon} size={14} color={item.color} />
              <Text style={[s.small, { color: colors.textMuted }]}>
                {item.label}
              </Text>
            </View>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.65}
              numberOfLines={1}
              style={[s.metricAmount, { color: colors.text }]}
            >
              {money(item.amount)}
            </Text>
          </View>
        ))}
      </View>
      {month.count === 0 && (
        <Text style={[s.small, { color: colors.textMuted }]}>
          No recorded KES transactions this month.
        </Text>
      )}
    </View>
  );
}

function Breakdown({ month }: { month: InsightMonth }) {
  const { colors } = useAppTheme();
  const total = out(month);
  return (
    <View style={s.group}>
      <Text style={[s.heading, { color: colors.text }]}>
        Spending breakdown
      </Text>
      <View style={[s.card, { backgroundColor: colors.surface }]}>
        {total === 0 ? (
          <Text style={[s.small, { color: colors.textMuted }]}>
            No recorded spending this month.
          </Text>
        ) : (
          month.categories.map((category) => {
            const percent = (100 * category.amount) / total;
            return (
              <View key={category.key} style={s.category}>
                <View style={s.categoryTitle}>
                  <Text style={[s.categoryName, { color: colors.text }]}>
                    {category.name}
                  </Text>
                  <Text style={[s.categoryAmount, { color: colors.text }]}>
                    {money(category.amount)}
                  </Text>
                </View>
                <View style={s.progressRow}>
                  <View
                    style={[
                      s.track,
                      { backgroundColor: colors.surfaceSecondary },
                    ]}
                  >
                    <View
                      style={[
                        s.fill,
                        {
                          backgroundColor: colors.primary,
                          width: `${percent}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[s.percent, { color: colors.textMuted }]}>
                    {percent < 1 && percent > 0 ? "<1" : Math.round(percent)}%
                  </Text>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

export function SpendingInsights({ month, today, active, onSelect }: {
  month: string;
  today: string;
  active: boolean;
  onSelect: (month: string) => void;
}) {
  const { colors } = useAppTheme();
  const query = useMonthlyInsights(month, today, active);
  const data = query.data;
  if (!data) return query.isPending ? (
    <ActivityIndicator color={colors.primary} style={s.loading} />
  ) : (
    <View style={[s.card, { backgroundColor: colors.surface }]}>
      <Text style={{ color: colors.text }}>Couldn't load insights.</Text>
      <Pressable accessibilityRole="button" onPress={() => void query.refetch({ cancelRefetch: false })}>
        <Text style={{ color: colors.primary, fontWeight: "600" }}>Retry</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={{ gap: 20 }}>
      {query.isRefetchError && <Text style={[s.small, { color: colors.warning }]}>Could not refresh. Showing previously loaded records.</Text>}
      {data.nonKES && <Text style={[s.small, { color: colors.textMuted }]}>Only KES transactions are included.</Text>}
      <Summary month={data.selectedMonth} />
      <View style={[s.card, { backgroundColor: colors.surface }]}>
        <Text style={[s.heading, { color: colors.text }]}>Monthly activity</Text>
        <Text style={[s.small, { color: colors.textMuted }]}>Recorded amounts · KES</Text>
        <MonthlyBarChart
          months={data.months.map(m => ({ month: m.month, a: m.income, b: out(m) }))}
          aLabel="Income" bLabel="Spending + fees" selected={month} onSelect={onSelect} height={108}
        />
      </View>
      <Breakdown month={data.selectedMonth} />
    </View>
  );
}

const s = StyleSheet.create({
  group: { gap: 8 },
  heading: { fontSize: 18, fontWeight: "600" },
  small: { fontSize: 12, lineHeight: 17 },
  card: { borderRadius: 20, padding: 16, gap: 14 },
  total: {
    fontSize: 32,
    fontWeight: "600",
    letterSpacing: -0.8,
    fontVariant: ["tabular-nums"],
  },
  divider: { height: StyleSheet.hairlineWidth },
  metrics: { flexDirection: "row", gap: 12 },
  metric: { flex: 1, minWidth: 0, gap: 7 },
  metricLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexWrap: "wrap",
  },
  metricAmount: {
    fontSize: 18,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  category: { gap: 8 },
  categoryTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  categoryName: { flex: 1, fontSize: 14, fontWeight: "500" },
  categoryAmount: {
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  percent: { width: 40, textAlign: "right", fontSize: 11 },
  loading: { padding: 30 },
});
