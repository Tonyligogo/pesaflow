import { Stack, useRouter } from "expo-router";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppearanceSheet } from "@/components/settings/AppearanceSheet";
import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";
import { getRecoveryAction } from "@/services/ingestion/pending-recovery-policy";
import { appearanceLabels, useAppearancePreference } from "@/theme/appearance";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";

type IconName = ComponentProps<typeof AntDesign>["name"];

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.group}>
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: colors.textMuted }]}
      >
        {title.toUpperCase()}
      </Text>
      <View style={[styles.groupCard, { backgroundColor: colors.surface }]}>
        {children}
      </View>
    </View>
  );
}

function Divider() {
  const { colors } = useAppTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

function SettingsRow({
  title,
  subtitle,
  value,
  count,
  onPress,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  count?: number;
  onPress?: () => void;
}) {
  const { colors } = useAppTheme();
  const content = (
    <>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {!!subtitle && (
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {subtitle}
          </Text>
        )}
      </View>
      {count !== undefined && count > 0 && (
        <View style={[styles.count, { backgroundColor: colors.primary }]}>
          <Text style={[styles.countText, { color: colors.onPrimary }]}>
            {count > 99 ? "99+" : count}
          </Text>
        </View>
      )}
      {value !== undefined && (
        <Text style={[styles.value, { color: colors.textMuted }]}>{value}</Text>
      )}
      {!!onPress && (
        <AntDesign name="right" size={13} color={colors.textMuted} />
      )}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}${count ? `, ${count} require attention` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surfaceSecondary },
      ]}
    >
      {content}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const { preference, ready } = useAppearancePreference();

  const [appearanceVisible, setAppearanceVisible] = useState(false);
  const router = useRouter();
  const { available, report } = useAutomaticImports();
  const actionableCount =
    report?.pendingItems.filter(
      (item) => getRecoveryAction(item).kind !== "NONE",
    ).length ?? 0;

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "Settings",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.brandCard, { backgroundColor: colors.surface }]}>
          <View
            style={[styles.brandIcon, { backgroundColor: colors.primarySoft }]}
          >
            <AntDesign name="wallet" size={26} color={colors.primary} />
          </View>
          <View style={styles.rowText}>
            <Text style={[styles.brandTitle, { color: colors.text }]}>
              PesaFlow<Text style={{ color: colors.primary }}>.</Text>
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Private, automatic financial tracking
            </Text>
          </View>
        </View>

        <Group title="Imports">
          <SettingsRow
            title="Import messages"
            onPress={() => router.push("/import-messages")}
          />
          <Divider />
          <SettingsRow
            title="Import M-Pesa statement"
            onPress={() => router.push("/import-statement")}
          />
          {available && (
            <>
              <Divider />
              <SettingsRow
                title="Pending imports"
                count={actionableCount}
                onPress={() => router.push("/pending-imports")}
              />
            </>
          )}
        </Group>

        <Group title="Financial management">
          <SettingsRow
            title="Accounts"
            onPress={() => router.navigate("/manage-accounts")}
          />
          <Divider />
          <SettingsRow
            title="Categories"
            onPress={() => router.push("/categories")}
          />
          <Divider />
          <SettingsRow
            title="Merchant preferences"
            onPress={() => router.push("/merchant-preferences")}
          />
          <Divider />
          <SettingsRow
            title="Automatic imports"
            onPress={() => router.push("/automatic-imports")}
          />

          <Divider />
          <SettingsRow
            title="Uncategorized transactions"
            onPress={() => router.push("/uncategorized")}
          />
        </Group>

        <Group title="Preferences">
          <SettingsRow
            title="Appearance"
            value={ready ? appearanceLabels[preference] : "Loading..."}
            onPress={() => setAppearanceVisible(true)}
          />
        </Group>

        <Group title="Security">
          <SettingsRow
            title="Security"
            onPress={() => router.push("/security")}
          />
          <Divider />
          <SettingsRow
            title="About PesaFlow"
            onPress={() => router.push("/about")}
          />
        </Group>

        <View style={styles.footer}>
          <AntDesign name="lock" size={14} color={colors.textMuted} />
          <Text style={[styles.footerText, { color: colors.textMuted }]}>
            Financial records are stored on your device.
          </Text>
        </View>
      </ScrollView>
      <AppearanceSheet
        visible={appearanceVisible}
        onClose={() => setAppearanceVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 26,
  },
  brandCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    borderRadius: 20,
    gap: 14,
  },
  brandIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitle: { fontSize: 23, fontWeight: "700", letterSpacing: -0.8 },
  group: { gap: 10 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    marginLeft: 3,
  },
  groupCard: { borderRadius: 16, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
    minHeight: 62,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: "600" },
  subtitle: { fontSize: 12, lineHeight: 17 },
  value: { fontSize: 12, flexShrink: 0 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 14,
    marginRight: 14,
  },
  count: {
    minWidth: 23,
    height: 23,
    paddingHorizontal: 6,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  footer: { alignItems: "center", gap: 8, paddingVertical: 4 },
  footerText: { fontSize: 12, textAlign: "center" },
});
