import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { moveMonth } from "../../services/accounts/account-date-filter";
import { monthLabel } from "./format";

export function MonthSelector({ month, current, onSelect }: { month: string; current: string; onSelect: (month: string) => void }) {
  const { colors } = useAppTheme();
  const atCurrent = month >= current;
  return (
    <View style={[s.selector, { backgroundColor: colors.surface }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => onSelect(moveMonth(month, -1))} style={s.arrow}>
        <AntDesign name="left" size={18} color={colors.text} />
      </Pressable>
      <Text accessibilityRole="header" style={[s.month, { color: colors.text }]}>{monthLabel(month)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Next month" accessibilityState={{ disabled: atCurrent }} disabled={atCurrent} onPress={() => onSelect(moveMonth(month, 1))} style={s.arrow}>
        <AntDesign name="right" size={18} color={atCurrent ? colors.disabledText : colors.text} />
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  selector: { borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 5 },
  arrow: { width: 48, height: 48, justifyContent: "center", alignItems: "center" },
  month: { fontSize: 15, fontWeight: "600", flexShrink: 1, textAlign: "center" },
});
