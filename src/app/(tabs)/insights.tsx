import { AccountTrends } from "@/components/insights/AccountTrends";
import { MonthSelector } from "@/components/insights/MonthSelector";
import { SpendingInsights } from "@/components/insights/SpendingInsights";
import { useInsightsDate } from "@/hooks/useInsightsDate";
import { monthStart } from "@/services/accounts/account-date-filter";
import { refreshActiveInsights } from "@/services/insights/invalidate-insights";
import { useAppTheme } from "@/theme";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const sections = [
  { id: "spending", label: "Spending" },
  { id: "savings", label: "Savings" },
  { id: "borrowing", label: "Borrowing" },
] as const;
type Section = (typeof sections)[number]["id"];

export default function InsightsScreen() {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const { today, active } = useInsightsDate();
  const current = monthStart(today);
  const [chosen, setChosen] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("spending");
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);
  const selected = chosen && chosen < current ? chosen : current;
  const choose = (month: string) => setChosen(month < current ? month : null);
  const refresh = async () => {
    if (!active || refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    try {
      await refreshActiveInsights(client);
    } finally {
      refreshLock.current = false;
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
        <View style={{ gap: 8 }}>
          <Text
            accessibilityRole="header"
            style={[s.title, { color: colors.text }]}
          >
            Insights
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            Understand your money
          </Text>
        </View>
        <MonthSelector month={selected} current={current} onSelect={choose} />
        <View
          accessibilityRole="tablist"
          style={[s.segments, { backgroundColor: colors.surfaceSecondary }]}
        >
          {sections.map((item) => {
            const selectedTab = item.id === section;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: selectedTab }}
                onPress={() => setSection(item.id)}
                style={[
                  s.segment,
                  selectedTab && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    s.segmentLabel,
                    {
                      color: selectedTab
                        ? colors.onPrimary
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* Only the chosen section mounts a query observer. Switching sections
            preserves the parent's month and lets inactive cache entries expire */}
        {section === "spending" ? (
          <SpendingInsights
            month={selected}
            today={today}
            active={active}
            onSelect={choose}
          />
        ) : (
          <AccountTrends
            month={selected}
            today={today}
            active={active}
            scope={section}
            onSelect={choose}
          />
        )}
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
    gap: 16,
  },
  title: { fontSize: 30, fontWeight: "700", letterSpacing: -0.8 },
  segments: { flexDirection: "row", borderRadius: 14, padding: 4, gap: 4 },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  segmentLabel: { fontSize: 13, fontWeight: "600", textAlign: "center" },
});
