import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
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

import { useAccountDetails } from "@/hooks/useAccountDetails";
import { useHomeAccounts, type HomeAccount } from "@/hooks/useHomeAccounts";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";

// Same wallet identity as PremiumHome. These are intentionally independent
// of light/dark mode; the surrounding screen uses the application theme.
type WalletDesign = {
  gradient: readonly [string, string, ...string[]];
  text: string;
  muted: string;
  label: string;
};
const accountStyles: Record<string, WalletDesign> = {
  MPESA: {
    gradient: ["#484D43", "#232822", "#141814"],
    text: "#F7F8F0",
    muted: "#C1C7BB",
    label: "Mobile wallet",
  },
  MSHWARI: {
    gradient: ["#E3FC82", "#B8DF33", "#88AD1E"],
    text: "#202B09",
    muted: "#394B0F",
    label: "Savings",
  },
  ZIIDI: {
    gradient: ["#798B6B", "#445841", "#26382A"],
    text: "#F6F9F0",
    muted: "#E3EDDF",
    label: "Investment",
  },
  FULIZA: {
    gradient: ["#796957", "#4C4035", "#302720"],
    text: "#FFF7EA",
    muted: "#EAD9C5",
    label: "Overdraft",
  },
};

const money = (amount: number) =>
  new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
const reportedAt = (date: Date) =>
  new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  }).format(date);
const typeLabel = (type: string) =>
  type
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

function AccountCard({
  account,
  onPress,
}: {
  account: HomeAccount;
  onPress: () => void;
}) {
  const query = useAccountDetails(account.id);
  // Ignore placeholder data from a different account, if enabled globally.
  const data = query.data?.account.id === account.id ? query.data : undefined;
  const recorded =
    data?.kind === "LEDGER"
      ? data.reported
      : data?.kind === "FACILITY"
        ? data.outstanding
        : undefined;
  const facility =
    account.provider === "FULIZA" && account.type === "OVERDRAFT";
  const design = accountStyles[account.provider] ?? {
    ...accountStyles.MPESA!,
    label: typeLabel(account.type),
  };
  const loading = !data && query.isPending;
  const value =
    recorded?.status === "RECORDED"
      ? `${account.currency} ${money(recorded.amount)}`
      : "—";
  const balanceLabel = facility ? "Outstanding balance" : "Balance";
  const meta = loading
    ? "Loading balance…"
    : recorded?.status === "RECORDED"
      ? `${recorded.estimated ? "Estimated report" : "Last reported"} · ${reportedAt(recorded.at)}`
      : query.isError
        ? "Couldn't load balance"
        : recorded?.status === "CONFLICT"
          ? "Conflicting balance reports"
          : "Balance unavailable";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${account.name}, ${balanceLabel}, ${loading ? "loading" : value}, ${meta}. View account details`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cardPress,
        { backgroundColor: design.gradient[0], opacity: pressed ? 0.86 : 1 },
      ]}
    >
      <LinearGradient
        colors={design.gradient}
        // Keep the darker portion under the text for Ziidi's lighter gradient.
        start={account.provider === "ZIIDI" ? { x: 1, y: 0 } : { x: 0, y: 0 }}
        end={account.provider === "ZIIDI" ? { x: 0, y: 1 } : { x: 1, y: 1 }}
        style={styles.card}
      >
        <View pointerEvents="none" style={styles.circleOne} />
        <View pointerEvents="none" style={styles.circleTwo} />
        <View style={styles.cardHeader}>
          <View style={styles.symbol}>
            <AntDesign name="wallet" size={19} color={design.text} />
          </View>
          <View style={styles.cardHeading}>
            <Text
              numberOfLines={1}
              style={[styles.accountName, { color: design.text }]}
            >
              {account.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.accountType, { color: design.muted }]}
            >
              {design.label}
            </Text>
          </View>
          <AntDesign name="right" size={17} color={design.text} />
        </View>
        <View style={styles.balanceBlock}>
          <Text style={[styles.balanceLabel, { color: design.muted }]}>
            {balanceLabel}
          </Text>
          {loading ? (
            <ActivityIndicator color={design.text} style={styles.cardLoading} />
          ) : (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
              style={[styles.balance, { color: design.text }]}
            >
              {recorded?.status === "RECORDED" ? (
                <>
                  <Text style={[styles.currency, { color: design.muted }]}>
                    {account.currency}{" "}
                  </Text>
                  {money(recorded.amount)}
                </>
              ) : (
                "—"
              )}
            </Text>
          )}
          <Text style={[styles.balanceMeta, { color: design.muted }]}>
            {meta}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

export default function AccountsScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const accountQuery = useHomeAccounts();
  const accounts = accountQuery.data ?? [];
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);

  async function refresh() {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    try {
      // Refresh discovery and existing detail queries; newly mounted cards
      // automatically fetch their own account detail after discovery.
      await Promise.allSettled([
        accountQuery.refetch(),
        queryClient.refetchQueries({
          queryKey: ["accounts", "detail"],
          type: "active",
        }),
      ]);
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            Accounts
          </Text>
          {accountQuery.data !== undefined && (
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
            </Text>
          )}
        </View>
        {accountQuery.isPending && accounts.length === 0 ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : accountQuery.isError && accounts.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.surface }]}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Couldn't load accounts
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void refresh();
              }}
              style={[styles.action, { backgroundColor: colors.primarySoft }]}
            >
              <Text style={[styles.actionText, { color: colors.primary }]}>
                Try again
              </Text>
            </Pressable>
          </View>
        ) : accounts.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.surface }]}>
            <AntDesign name="wallet" size={35} color={colors.primary} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No accounts yet
            </Text>
            <Text
              style={[styles.emptyDescription, { color: colors.textMuted }]}
            >
              Your accounts appear when you import transactions.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/import-messages")}
              style={[styles.action, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.actionText, { color: colors.onPrimary }]}>
                Import messages
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/import-statement")}
              style={styles.secondaryAction}
            >
              <Text style={[styles.actionText, { color: colors.primary }]}>
                Import statement
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cards}>
            {accounts.map((account) => (
              <AccountCard
                key={account.id}
                account={account}
                onPress={() =>
                  router.push({
                    pathname: "/account/[id]",
                    params: { id: account.id },
                  })
                }
              />
            ))}
          </View>
        )}
        {accountQuery.isError && accounts.length > 0 && (
          <Text style={[styles.refreshError, { color: colors.textMuted }]}>
            Couldn't refresh accounts. Pull down to retry.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  cards: { gap: 14 },
  cardPress: { borderRadius: 24 },
  card: {
    minHeight: 160,
    borderRadius: 24,
    padding: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF22",
    overflow: "hidden",
    gap: 14,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 11 },
  symbol: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FFFFFF19",
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeading: { flex: 1, minWidth: 0, gap: 3 },
  accountName: { fontSize: 18, fontWeight: "600", letterSpacing: -0.3 },
  accountType: { fontSize: 11, fontWeight: "500" },
  balanceBlock: { gap: 3 },
  balanceLabel: { fontSize: 12, fontWeight: "500" },
  balance: {
    fontSize: 30,
    fontWeight: "600",
    letterSpacing: -0.7,
    fontVariant: ["tabular-nums"],
  },
  currency: { fontSize: 15, fontWeight: "500", letterSpacing: 0 },
  balanceMeta: { fontSize: 11, lineHeight: 15 },
  cardLoading: { height: 36, alignSelf: "flex-start" },
  circleOne: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 1,
    borderColor: "#FFFFFF1B",
    right: -68,
    bottom: -76,
  },
  circleTwo: {
    position: "absolute",
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 1,
    borderColor: "#FFFFFF1B",
    right: -40,
    bottom: -53,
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
