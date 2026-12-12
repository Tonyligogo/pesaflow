import type { AccountOverview } from "@/db/queries/accounts-overview";
import { useAccountsOverview } from "@/hooks/useAccountsOverview";
import { groupAccounts } from "@/services/accounts/account-overview-groups";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Reuse the existing wallet palette in small identity badges, not large cards
const designs: Record<
  string,
  { background: string; foreground: string; label: string }
> = {
  MPESA: {
    background: "#353A32",
    foreground: "#F7F8F0",
    label: "Mobile wallet",
  },
  MSHWARI: { background: "#B8DF33", foreground: "#202B09", label: "Savings" },
  ZIIDI: { background: "#445841", foreground: "#F6F9F0", label: "Investment" },
  FULIZA: {
    background: "#4C4035",
    foreground: "#FFF7EA",
    label: "Outstanding balance",
  },
};
const formatter = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dateFormatter = new Intl.DateTimeFormat("en-KE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Nairobi",
});
const humanize = (type: string) =>
  type
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const empty: AccountOverview[] = [];

function AccountRow({
  account,
  onPress,
}: {
  account: AccountOverview;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const design = designs[account.provider];
  const label = design?.label ?? humanize(account.type);
  const balance = account.balance;
  const recorded = balance.status === "RECORDED";
  const value = recorded
    ? `${account.currency} ${formatter.format(balance.amount / 100)}`
    : "—";
  const date = recorded ? dateFormatter.format(balance.at) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${account.name}, ${label}, ${recorded ? value + (date ? `, last reported ${date}` : "") : "Balance unavailable"}. View account details`}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        pressed && { backgroundColor: colors.surfaceSecondary },
      ]}
    >
      <View
        style={[
          s.icon,
          { backgroundColor: design?.background ?? colors.primarySoft },
        ]}
      >
        <AntDesign
          name={account.kind === "FACILITY" ? "credit-card" : "wallet"}
          size={19}
          color={design?.foreground ?? colors.primary}
        />
      </View>
      <View style={s.identity}>
        <Text numberOfLines={1} style={[s.name, { color: colors.text }]}>
          {account.name}
        </Text>
        <Text numberOfLines={1} style={[s.small, { color: colors.textMuted }]}>
          {label}
        </Text>
      </View>
      <View style={s.amountBlock}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={[s.amount, { color: colors.text }]}
        >
          {value}
        </Text>
        {date && (
          <Text
            numberOfLines={1}
            style={[s.small, { color: colors.textMuted }]}
          >
            {date}
          </Text>
        )}
      </View>
      <AntDesign name="right" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

export default function AccountsScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const query = useAccountsOverview();
  const rows = query.data ?? empty;
  const groups = useMemo(() => groupAccounts(rows), [rows]);
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);
  async function refresh() {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    try {
      await query.refetch({ cancelRefetch: false });
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  }
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[s.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={s.header}>
          <Text
            accessibilityRole="header"
            style={[s.title, { color: colors.text }]}
          >
            Accounts
          </Text>
          {query.data !== undefined && (
            <Text style={[s.subtitle, { color: colors.textMuted }]}>
              {rows.length}{" "}
              {rows.length === 1 ? "active account" : "active accounts"}
            </Text>
          )}
        </View>
        {query.isPending && query.data === undefined ? (
          <View style={s.empty}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : query.isError && query.data === undefined ? (
          <View style={[s.empty, { backgroundColor: colors.surface }]}>
            <Text style={[s.emptyTitle, { color: colors.text }]}>
              Couldn't load accounts
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void refresh()}
              style={[s.action, { backgroundColor: colors.primarySoft }]}
            >
              <Text style={[s.actionText, { color: colors.primary }]}>
                Try again
              </Text>
            </Pressable>
          </View>
        ) : rows.length === 0 ? (
          <View style={[s.empty, { backgroundColor: colors.surface }]}>
            <AntDesign name="wallet" size={35} color={colors.primary} />
            <Text style={[s.emptyTitle, { color: colors.text }]}>
              No accounts yet
            </Text>
            <Text style={[s.emptyDescription, { color: colors.textMuted }]}>
              Your accounts appear when you import transactions.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/import-messages")}
              style={[s.action, { backgroundColor: colors.primary }]}
            >
              <Text style={[s.actionText, { color: colors.onPrimary }]}>
                Import messages
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/import-statement")}
              style={s.secondaryAction}
            >
              <Text style={[s.actionText, { color: colors.primary }]}>
                Import statement
              </Text>
            </Pressable>
          </View>
        ) : (
          groups.map((group) => (
            <View key={group.title} style={s.group}>
              <View style={s.groupHeader}>
                <Text
                  accessibilityRole="header"
                  style={[s.groupTitle, { color: colors.text }]}
                >
                  {group.title}
                </Text>
                <Text style={[s.small, { color: colors.textMuted }]}>
                  {group.accounts.length}
                </Text>
              </View>
              <View
                style={[
                  s.panel,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                {group.accounts.map((account, index) => (
                  <View key={account.id}>
                    {index > 0 && (
                      <View
                        style={[s.divider, { backgroundColor: colors.border }]}
                      />
                    )}
                    <AccountRow
                      account={account}
                      onPress={() =>
                        router.push({
                          pathname: "/account/[id]",
                          params: { id: account.id },
                        })
                      }
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
        {query.isError && query.data !== undefined && (
          <Text style={[s.refreshError, { color: colors.textMuted }]}>
            Couldn't refresh accounts. Pull down to retry.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 22,
  },
  header: { gap: 5 },
  title: { fontSize: 29, fontWeight: "700", letterSpacing: -1 },
  subtitle: { fontSize: 13 },
  group: { gap: 9 },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  groupTitle: { fontSize: 16, fontWeight: "600", letterSpacing: -0.2 },
  panel: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    overflow: "hidden",
  },
  row: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  identity: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 15, fontWeight: "600" },
  small: { fontSize: 11 },
  amountBlock: {
    flexShrink: 1,
    maxWidth: "48%",
    minWidth: 0,
    alignItems: "flex-end",
    gap: 4,
  },
  amount: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 62,
    marginRight: 12,
  },
  empty: {
    borderRadius: 20,
    padding: 28,
    minHeight: 150,
    alignItems: "center",
    justifyContent: "center",
    gap: 13,
  },
  emptyTitle: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  emptyDescription: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  action: {
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  actionText: { fontSize: 13, fontWeight: "600" },
  secondaryAction: { padding: 8 },
  refreshError: { fontSize: 12, textAlign: "center" },
});
