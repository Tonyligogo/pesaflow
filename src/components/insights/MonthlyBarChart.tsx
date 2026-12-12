import { useAppTheme } from "@/theme";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { dayLabel } from "../../services/accounts/account-date-filter";
import { money, monthLabel } from "./format";

export interface BarMonth {
  month: string;
  a: number | null;
  b: number | null;
  aPartial?: boolean;
  bPartial?: boolean;
}
export function MonthlyBarChart({
  months,
  aLabel,
  bLabel,
  selected,
  onSelect,
  height = 84,
}: {
  months: BarMonth[];
  aLabel: string;
  bLabel: string;
  selected: string;
  onSelect: (month: string) => void;
  height?: number;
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
              style={styles.barGroup}
            >
              <View
                style={[styles.barPair, { borderBottomColor: active ? colors.primary : colors.border, height: height + 4 }]}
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
                              : Math.max(2, Math.round((height * bar.value) / max)),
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
                  color: active ? colors.primary : colors.textMuted,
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
const styles = StyleSheet.create({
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
