import { AccountTrends } from "@/components/insights/AccountTrends";
import { getDatabase } from "@/db/client";
import { categories, transactions } from "@/db/schema";
import {
  dayLabel,
  kenyaDay,
  monthStart,
  moveMonth,
} from "@/services/accounts/account-date-filter";
import {
  summarizeMonthlyInsights,
  type InsightMonth,
} from "@/services/insights/monthly-insights";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { eq } from "drizzle-orm";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const formatter = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (value: number) =>
  `${value < 0 ? "−" : ""}KES ${formatter.format(Math.abs(value) / 100)}`;
const monthLabel = (month: string) =>
  dayLabel(month, { month: "long", year: "numeric" });
const out = (m: InsightMonth) => m.expenses + m.fees;

async function readInsights() {
  const { db } = await getDatabase();
  return db
    .select({
      type: transactions.type,
      direction: transactions.direction,
      amount: transactions.amount,
      fee: transactions.fee,
      isFeeKnown: transactions.isFeeKnown,
      currency: transactions.currency,
      transactedAt: transactions.transactedAt,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      needsReview: transactions.needsReview,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .all();
}

function MonthlyChart({
  months,
  selected,
  onSelect,
}: {
  months: InsightMonth[];
  selected: string;
  onSelect: (month: string) => void;
}) {
  const { colors } = useAppTheme();
  const max = Math.max(1, ...months.flatMap((m) => [m.income, out(m)]));
  return (
    <View style={[s.card, { backgroundColor: colors.surface }]}>
      <Text style={[s.heading, { color: colors.text }]}>Monthly activity</Text>
      <Text style={[s.small, { color: colors.textMuted }]}>
        Recorded amounts · KES
      </Text>
      <View style={s.chart}>
        {months.map((m) => (
          <Pressable
            key={m.month}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === m.month }}
            accessibilityLabel={`${monthLabel(m.month)}, income ${money(m.income)}, spending and known fees ${money(out(m))}`}
            onPress={() => onSelect(m.month)}
            style={s.barGroup}
          >
            <View
              style={[
                s.barPair,
                {
                  borderBottomColor: colors.border,
                  opacity: selected === m.month ? 1 : 0.65,
                },
              ]}
            >
              {[
                { amount: m.income, color: colors.primary },
                { amount: out(m), color: colors.textMuted },
              ].map((bar, i) => (
                <View
                  key={i}
                  style={[
                    s.bar,
                    {
                      backgroundColor: bar.color,
                      height: bar.amount
                        ? Math.max(2, (108 * bar.amount) / max)
                        : 1,
                    },
                  ]}
                />
              ))}
            </View>
            <Text
              numberOfLines={1}
              style={[
                s.small,
                {
                  color:
                    selected === m.month ? colors.primary : colors.textMuted,
                  fontWeight: selected === m.month ? "600" : "400",
                },
              ]}
            >
              {dayLabel(m.month, { month: "short" })}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={s.legend}>
        {[
          { name: "Income", color: colors.primary },
          { name: "Spending + fees", color: colors.textMuted },
        ].map((item) => (
          <View key={item.name} style={s.legendItem}>
            <View style={[s.dot, { backgroundColor: item.color }]} />
            <Text style={[s.small, { color: colors.textMuted }]}>
              {item.name}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Summary({ month }: { month: InsightMonth }) {
  const { colors } = useAppTheme();
  const net = month.income - out(month);
  return (
    <View style={[s.card, { backgroundColor: colors.surface }]}>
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
  const router = useRouter();
  const total = out(month);
  return (
    <View style={s.group}>
      <Text style={[s.heading, { color: colors.text }]}>
        Spending breakdown
      </Text>
      <View style={[s.card, { backgroundColor: colors.surface }]}>
        {total === 0 ? (
          <Text style={[s.small, { color: colors.textMuted }]}>
            No recorded spending or known fees this month.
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
        {month.categories.some((c) => c.key === "uncategorized") && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/uncategorized")}
            style={s.link}
          >
            <Text style={[s.linkText, { color: colors.primary }]}>
              Categorize transactions
            </Text>
            <AntDesign name="right" color={colors.primary} size={14} />
          </Pressable>
        )}
        {total > 0 && (
          <Text style={[s.small, { color: colors.textMuted }]}>
            Share of recorded expense principal and known transaction fees.
          </Text>
        )}
      </View>
    </View>
  );
}

export default function InsightsScreen() {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const current = monthStart(kenyaDay(now));
  const selected = chosen && chosen < current ? chosen : current;
  const choose = (month: string) => setChosen(month < current ? month : null);
  const query = useQuery({
    queryKey: ["transactions", "insights"],
    queryFn: readInsights,
    networkMode: "always",
    staleTime: 0,
    retry: false,
  });
  const { refetch } = query;
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  useFocusEffect(
    useCallback(() => {
      const refreshData = () => {
        setNow(new Date());
        void refetch();
        void client.refetchQueries({
          queryKey: ["accounts", "trends"],
          type: "active",
        });
      };
      refreshData();
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") refreshData();
      });
      return () => listener.remove();
    }, [refetch, client]),
  );
  const months = useMemo(
    () => summarizeMonthlyInsights(query.data ?? [], selected, now),
    [query.data, selected, now],
  );
  const month = months[months.length - 1]!;
  const nonKES = query.data?.some((row) => row.currency !== "KES");
  const refresh = async () => {
    setRefreshing(true);
    setNow(new Date());
    try {
      await Promise.allSettled([
        refetch(),
        client.refetchQueries({
          queryKey: ["accounts", "trends"],
          type: "active",
        }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[s.root, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={s.group}>
          <Text style={[s.title, { color: colors.text }]}>Insights</Text>
          <Text style={[s.subtitle, { color: colors.textMuted }]}>
            Understand your money
          </Text>
        </View>
        <View style={[s.selector, { backgroundColor: colors.surface }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => choose(moveMonth(selected, -1))}
            style={s.arrow}
          >
            <AntDesign name="left" size={18} color={colors.text} />
          </Pressable>
          <Text style={[s.month, { color: colors.text }]}>
            {monthLabel(selected)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: selected === current }}
            disabled={selected === current}
            onPress={() => choose(moveMonth(selected, 1))}
            style={s.arrow}
          >
            <AntDesign
              name="right"
              size={18}
              color={selected === current ? colors.disabledText : colors.text}
            />
          </Pressable>
        </View>
        {query.isPending ? (
          <ActivityIndicator color={colors.primary} style={s.loading} />
        ) : !query.data ? (
          <View style={[s.card, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text }}>Couldn't load insights.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void refetch()}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>
                Retry
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {query.isRefetchError && (
              <Text style={[s.small, { color: colors.warning }]}>
                Could not refresh. Showing previously loaded records.
              </Text>
            )}
            {nonKES && (
              <Text style={[s.small, { color: colors.textMuted }]}>
                Only KES transactions are included.
              </Text>
            )}
            <Summary month={month} />
            <MonthlyChart
              months={months}
              selected={selected}
              onSelect={choose}
            />
            <Breakdown month={month} />
          </>
        )}
        <AccountTrends />
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 26,
    gap: 20,
  },
  group: { gap: 8 },
  title: { fontSize: 30, fontWeight: "700", letterSpacing: -0.8 },
  subtitle: { fontSize: 13 },
  heading: { fontSize: 18, fontWeight: "600" },
  small: { fontSize: 12, lineHeight: 17 },
  selector: {
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 5,
  },
  arrow: {
    width: 48,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  month: {
    fontSize: 15,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "center",
  },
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
  chart: { flexDirection: "row", gap: 5 },
  barGroup: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  barPair: {
    height: 114,
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 3,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flex: 1,
    maxWidth: 16,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  legend: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 15,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 2 },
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
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
  },
  linkText: { fontWeight: "600", fontSize: 13 },
  loading: { padding: 30 },
});
