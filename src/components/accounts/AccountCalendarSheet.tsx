import AntDesign from "@react-native-vector-icons/ant-design";
import { useEffect, useState } from "react";
import {
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
    calendarCells,
    dayLabel,
    monthEnd,
    monthStart,
    moveMonth,
    orderedRange,
    periodDays,
    periodLabel,
    type AccountPeriod,
    type DayKey,
} from "../../services/accounts/account-date-filter";
import { useAppTheme } from "../../theme/provider";
interface Props {
  visible: boolean;
  today: DayKey;
  value: AccountPeriod;
  onApply: (value: AccountPeriod) => void;
  onClose: () => void;
}
const presets: {
  label: string;
  kind: "ALL" | "TODAY" | "WEEK" | "MONTH" | "LAST_MONTH";
}[] = [
  { label: "All time", kind: "ALL" },
  { label: "Today", kind: "TODAY" },
  { label: "This week", kind: "WEEK" },
  { label: "This month", kind: "MONTH" },
  { label: "Last month", kind: "LAST_MONTH" },
];
export function AccountCalendarSheet({
  visible,
  today,
  value,
  onApply,
  onClose,
}: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(monthStart(today));
  const [start, setStart] = useState<DayKey | null>(null);
  const [end, setEnd] = useState<DayKey | null>(null);
  const [draft, setDraft] = useState<AccountPeriod>(value);
  useEffect(() => {
    if (visible) {
      setMonth(monthStart(today));
      setDraft(value);
      setStart(value.kind === "RANGE" ? value.start : null);
      setEnd(value.kind === "RANGE" ? value.end : null);
    }
  }, [visible, today, value]);
  const selected = periodDays(draft, today);
  const cells = calendarCells(month);
  function pick(day: DayKey) {
    if (day > today) return;
    if (!start || end || draft.kind !== "RANGE") {
      setStart(day);
      setEnd(null);
      setDraft({ kind: "RANGE", start: day, end: day });
    } else {
      const range = orderedRange(start, day);
      setStart(range.start);
      setEnd(range.end);
      setDraft({ kind: "RANGE", ...range });
    }
  }
  function choose(p: AccountPeriod) {
    setDraft(p);
    setStart(null);
    setEnd(null);
    if (p.kind === "LAST_MONTH") setMonth(moveMonth(today, -1));
    else if (p.kind !== "RANGE") setMonth(monthStart(today));
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[s.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          accessibilityLabel="Close calendar"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[
            s.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[s.handle, { backgroundColor: colors.borderStrong }]} />
          <View style={s.header}>
            <Text style={[s.title, { color: colors.text }]}>
              Filter transactions
            </Text>
            <Pressable
              accessibilityLabel="Close"
              hitSlop={12}
              onPress={onClose}
            >
              <AntDesign name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 16 }}
          >
            <View style={s.presets}>
              {presets.map((p) => (
                <Pressable
                  key={p.kind}
                  onPress={() => choose({ kind: p.kind })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: draft.kind === p.kind }}
                  style={[
                    s.chip,
                    {
                      backgroundColor:
                        draft.kind === p.kind
                          ? colors.primarySoft
                          : colors.surfaceSecondary,
                      borderColor:
                        draft.kind === p.kind ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        draft.kind === p.kind ? colors.primary : colors.text,
                    }}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={s.header}>
              <Pressable
                accessibilityLabel="Previous month"
                onPress={() => setMonth((m) => moveMonth(m, -1))}
                hitSlop={10}
              >
                <AntDesign name="left" color={colors.text} size={24} />
              </Pressable>
              <Text style={[s.title, { color: colors.text }]}>
                {dayLabel(month, { month: "long", year: "numeric" })}
              </Text>
              <Pressable
                accessibilityLabel="Next month"
                disabled={month >= monthStart(today)}
                onPress={() => setMonth((m) => moveMonth(m, 1))}
                hitSlop={10}
              >
                <AntDesign
                  name="right"
                  color={
                    month >= monthStart(today)
                      ? colors.disabledText
                      : colors.text
                  }
                  size={24}
                />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const last = monthEnd(month);
                const range = {
                  start: month,
                  end: last > today ? today : last,
                };
                setStart(range.start);
                setEnd(range.end);
                setDraft({ kind: "RANGE", ...range });
              }}
            >
              <Text
                style={{
                  color: colors.primary,
                  textAlign: "center",
                  fontWeight: "600",
                }}
              >
                Select entire {dayLabel(month, { month: "long" })}
              </Text>
            </Pressable>
            <View style={s.grid}>
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <View key={`w${i}`} style={s.cell}>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {d}
                  </Text>
                </View>
              ))}
              {cells.map((d, i) => {
                if (!d) return <View key={`empty${i}`} style={s.cell} />;
                const inRange =
                  !!selected && d >= selected.start && d <= selected.end;
                const edge =
                  inRange && (d === selected?.start || d === selected?.end);
                return (
                  <View key={d} style={s.cell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={dayLabel(d, { dateStyle: "full" })}
                      accessibilityState={{
                        selected: inRange,
                        disabled: d > today,
                      }}
                      disabled={d > today}
                      onPress={() => pick(d)}
                      style={[
                        s.day,
                        {
                          backgroundColor: edge
                            ? colors.primary
                            : inRange
                              ? colors.primarySoft
                              : "transparent",
                          borderColor:
                            d === today ? colors.primary : "transparent",
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: edge
                            ? colors.onPrimary
                            : d > today
                              ? colors.disabledText
                              : inRange
                                ? colors.primary
                                : colors.text,
                          fontWeight: edge ? "700" : "500",
                        }}
                      >
                        {Number(d.slice(8))}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {draft.kind === "RANGE" && start && !end
                ? "Select an end date, or apply for one day."
                : periodLabel(draft)}
            </Text>
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={() => onApply(draft)}
            style={[s.apply, { backgroundColor: colors.primary }]}
          >
            <Text
              style={{
                color: colors.onPrimary,
                fontWeight: "600",
                fontSize: 16,
              }}
            >
              Apply filter
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    height: "85%",
    maxHeight: "90%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    gap: 14,
  },
  handle: { width: 36, height: 4, borderRadius: 4, alignSelf: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 17, fontWeight: "600" },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: "14.285714%",
    alignItems: "center",
    justifyContent: "center",
    height: 42,
  },
  day: {
    width: "94%",
    height: 40,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  apply: { borderRadius: 12, padding: 14, alignItems: "center" },
});
