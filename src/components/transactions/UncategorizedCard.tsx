import { Pressable, StyleSheet, Text, View } from "react-native";

import { useRouter } from "expo-router";

import { useUncategorizedTransactions } from "../../hooks/useUncategorizedTransactions";

import AntDesign from "@react-native-vector-icons/ant-design";
import { useAppTheme } from "../../theme/provider";

export function UncategorizedCard() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const query = useUncategorizedTransactions();

  const count = query.data?.length ?? 0;

  // Don't occupy dashboard space if
  // there is nothing to categorize.
  if (count === 0) {
    return null;
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/uncategorized")}
      style={({ pressed }) => [
        styles.container,
        {
          backgroundColor: pressed ? colors.surfaceSecondary : colors.surface,

          borderColor: colors.border,
        },
      ]}
    >
      <View
        style={[
          styles.icon,
          {
            backgroundColor: colors.primarySoft,
          },
        ]}
      >
        <AntDesign name="tag" size={22} color={colors.primary} />
      </View>

      <View style={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>
          Uncategorized transactions
        </Text>

        <Text
          style={{
            color: colors.textSecondary,
            fontSize: 13,
          }}
        >
          {count} {count === 1 ? "transaction needs" : "transactions need"} a
          category
        </Text>
      </View>

      <Text style={[styles.count, { color: colors.primary }]}>{count}</Text>

      <AntDesign name="right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    gap: 12,
  },

  icon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  content: {
    flex: 1,
    gap: 4,
  },

  title: {
    fontSize: 14,
    fontWeight: "600",
  },

  count: {
    fontSize: 18,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
