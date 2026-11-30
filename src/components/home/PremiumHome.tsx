import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AccountDetails } from "../../db/queries/account-details";
import { useAccountDetails } from "../../hooks/useAccountDetails";
import { useHomeAccounts, type HomeAccount } from "../../hooks/useHomeAccounts";
import {
  dayLabel,
  inPeriod,
  kenyaDay,
  periodBounds,
} from "../../services/accounts/account-date-filter";
import { darkColors } from "../../theme/colors";
import { useAppTheme } from "../../theme/provider";
import {
  StatementImportPrompt,
  useStatementImportPrompt,
} from "./StatementImportPrompt";

type IconName = "left" | "right" | "credit" | "debit" | "wallet" | "settings";
export type HomeIconRenderer = (
  name: IconName,
  size: number,
  color: string,
) => ReactNode;
const fallbackIcons: Record<IconName, string> = {
  left: "‹",
  right: "›",
  credit: "↙",
  debit: "↗",
  wallet: "▣",
  settings: "⚙",
};
const fallbackIcon: HomeIconRenderer = (name, size, color) => (
  <Text style={{ fontSize: size, color, fontWeight: "500" }}>
    {fallbackIcons[name]}
  </Text>
);
type Gradient = readonly [string, string, ...string[]];
function useHomePalette() {
  const { colors } = useAppTheme();
  const isDark = colors.background === darkColors.background;
  const gradient: Gradient = isDark
    ? ["#303A13", "#171D0C", colors.background, colors.background]
    : ["#E3EBC5", "#F2F5E7", colors.background, colors.background];

  return {
    gradient,
    background: colors.background,
    text: colors.text,
    muted: colors.textMuted,
    surface: colors.surface,
    border: colors.border,
    accent: colors.primary,
    onAccent: colors.onPrimary,
    income: colors.income,
    expense: colors.text,
    icon: colors.surfaceSecondary,
  };
}
type Palette = ReturnType<typeof useHomePalette>;
const accountStyles: Record<
  string,
  { gradient: Gradient; text: string; muted: string; label: string }
> = {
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
    muted: "#D2E0CC",
    label: "Investment",
  },
  FULIZA: {
    gradient: ["#796957", "#4C4035", "#302720"],
    text: "#FFF7EA",
    muted: "#E0CBB2",
    label: "Overdraft",
  },
};
const money = (n: number) =>
  new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const time = (d: Date) =>
  new Intl.DateTimeFormat("en-KE", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Nairobi",
  }).format(d);
const label = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
function useKenyanToday() {
  const [today, setToday] = useState(() => kenyaDay(new Date()));
  useEffect(() => {
    const update = () => setToday(kenyaDay(new Date()));
    const timer = setInterval(update, 30_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") update();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}
function FadeIn({
  children,
  reduced,
}: {
  children: ReactNode;
  reduced: boolean;
}) {
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 230,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [6, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
function WalletCard({
  account,
  rank,
  count,
  width,
  reduced,
  onPress,
  icon,
}: {
  account: HomeAccount;
  rank: number;
  count: number;
  width: number;
  reduced: boolean;
  onPress: () => void;
  icon: HomeIconRenderer;
}) {
  const cardWidth = count === 1 ? width : Math.round(width * 0.76);
  const step = count > 1 ? (width - cardWidth) / (count - 1) : 0;
  const x = rank * step;
  const scale = 1 - Math.min(rank, 5) * 0.045;
  // A scaled card loses width at both edges. Offset its center so its right edge still peeks out.
  const tx = x + ((1 - scale) * cardWidth) / 2;
  const slide = useRef(new Animated.Value(tx)).current;
  const zoom = useRef(new Animated.Value(scale)).current;
  useEffect(() => {
    if (reduced) {
      slide.setValue(tx);
      zoom.setValue(scale);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(slide, {
        toValue: tx,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(zoom, {
        toValue: scale,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [slide, zoom, tx, scale, reduced]);
  const design = accountStyles[account.provider] ?? {
    ...accountStyles.MPESA!,
    label: label(account.type),
  };
  return (
    <Animated.View
      style={[
        s.walletPosition,
        {
          width: cardWidth,
          zIndex: count - rank,
          backgroundColor: design.gradient[0],
          borderRadius: 25,
          transform: [{ translateX: slide }, { scale: zoom }],
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${account.name}, ${rank === 0 ? "selected, open account details" : "select account"}`}
        accessibilityState={{ selected: rank === 0 }}
        onPress={onPress}
        style={s.walletPress}
      >
        <LinearGradient
          colors={design.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[s.walletCard, { borderColor: "#FFFFFF1C" }]}
        >
          <View style={s.walletTop}>
            <View style={s.walletSymbol}>
              {icon("wallet", 24, design.text)}
            </View>
            <Text
              numberOfLines={1}
              style={[s.walletType, { color: design.muted }]}
            >
              {design.label}
            </Text>
          </View>
          <View style={s.walletBottom}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.walletName, { color: design.text }]}
            >
              {account.name}
            </Text>
            <View style={s.walletTop}>
              <Text style={[s.walletCurrency, { color: design.muted }]}>
                {account.currency} account
              </Text>
              {rank === 0 && icon("right", 22, design.text)}
            </View>
          </View>
          <View pointerEvents="none" style={s.circleOne} />
          <View pointerEvents="none" style={s.circleTwo} />
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}
function WalletStack({
  accounts,
  selected,
  onSelect,
  onDetails,
  width,
  reduced,
  palette,
  icon,
}: {
  accounts: HomeAccount[];
  selected: string;
  onSelect: (id: string) => void;
  onDetails: () => void;
  width: number;
  reduced: boolean;
  palette: Palette;
  icon: HomeIconRenderer;
}) {
  const index = Math.max(
    0,
    accounts.findIndex((a) => a.id === selected),
  );
  const count = accounts.length;
  const move = (delta: number) => {
    if (count > 1) onSelect(accounts[(index + delta + count) % count]!.id);
  };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          count > 1 &&
          Math.abs(g.dx) > 14 &&
          Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > 35 || Math.abs(g.vx) > 0.55)
            move(g.dx < 0 ? 1 : -1);
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [count, index, onSelect, accounts],
  );
  return (
    <View>
      <View style={[s.walletStack, { width }]} {...responder.panHandlers}>
        {accounts.map((account, i) => (
          <WalletCard
            key={account.id}
            account={account}
            count={count}
            rank={(i - index + count) % count}
            width={width}
            reduced={reduced}
            onPress={() =>
              account.id === selected ? onDetails() : onSelect(account.id)
            }
            icon={icon}
          />
        ))}
      </View>
      {count > 1 && (
        <View style={s.dots}>
          {accounts.map((a) => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`Select ${a.name}`}
              accessibilityState={{ selected: a.id === selected }}
              onPress={() => onSelect(a.id)}
              hitSlop={7}
              style={s.dotTouch}
            >
              <View
                style={[
                  s.dot,
                  {
                    backgroundColor:
                      a.id === selected ? palette.accent : palette.border,
                    width: a.id === selected ? 19 : 6,
                  },
                ]}
              />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

type HomeRow = {
  id: string;
  name: string;
  detail: string;
  amount: number | null;
  credit: boolean;
  transaction: boolean;
};
function todayRows(data: AccountDetails, today: string): HomeRow[] {
  const bounds = periodBounds({ kind: "TODAY" }, today);
  if (data.kind === "FACILITY")
    return data.observations
      .filter((o) => inPeriod(o.observedAt, bounds))
      .map((o) => ({
        id: o.id,
        name:
          o.operation === "OVERDRAFT_BORROWING"
            ? "Borrowing"
            : o.operation === "OVERDRAFT_REPAYMENT"
              ? "Repayment"
              : "Fuliza observation",
        detail: time(o.observedAt),
        amount: o.amount,
        credit: o.operation === "OVERDRAFT_BORROWING",
        transaction: false,
      }));
  return data.history
    .filter(({ transaction: t }) => inPeriod(t.transactedAt, bounds))
    .map(({ transaction: t, category }) => ({
      id: t.id,
      name: t.counterparty || t.description || label(t.operation),
      detail: [time(t.transactedAt), category?.name]
        .filter(Boolean)
        .join(" · "),
      amount: t.amount,
      credit: t.direction === "CREDIT",
      transaction: true,
    }));
}
function TransactionRow({
  item,
  currency,
  palette,
  icon,
  onPress,
}: {
  item: HomeRow;
  currency: string;
  palette: Palette;
  icon: HomeIconRenderer;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.transaction,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <View style={[s.transactionIcon, { backgroundColor: palette.icon }]}>
        {icon(
          item.credit ? "credit" : "debit",
          21,
          item.credit ? palette.income : palette.text,
        )}
      </View>
      <View style={s.transactionText}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[s.transactionName, { color: palette.text }]}
        >
          {item.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[s.transactionMeta, { color: palette.muted }]}
        >
          {item.detail}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[
          s.transactionAmount,
          {
            color:
              item.credit && item.transaction
                ? palette.income
                : palette.expense,
          },
        ]}
      >
        {item.amount === null
          ? "—"
          : `${item.transaction ? (item.credit ? "+" : "−") : ""}${currency} ${money(item.amount)}`}
      </Text>
    </Pressable>
  );
}
export function PremiumHome({
  renderIcon = fallbackIcon,
  onOpenSettings,
  bottomPadding = 24,
}: {
  renderIcon?: HomeIconRenderer;
  onOpenSettings: () => void;
  bottomPadding?: number;
}) {
  const palette = useHomePalette();
  const statementPrompt = useStatementImportPrompt();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.max(1, Math.min(screenWidth, 560) - 40);
  const today = useKenyanToday();
  const reduced = useReducedMotion();
  const accountQuery = useHomeAccounts();
  const accounts = accountQuery.data ?? [];
  const [selectedId, setSelectedId] = useState<string>();
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  useEffect(() => {
    if (selected?.id !== selectedId) setSelectedId(selected?.id);
  }, [selected?.id, selectedId]);
  const detail = useAccountDetails(selected?.id);
  // Do not display previous-account data during a switch, even if placeholder data is configured globally.
  const data =
    detail.data?.account.id === selected?.id ? detail.data : undefined;
  const recorded =
    data?.kind === "LEDGER"
      ? data.reported
      : data?.kind === "FACILITY"
        ? data.outstanding
        : undefined;
  const rows = useMemo(
    () => (data ? todayRows(data, today) : []),
    [data, today],
  );
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.allSettled([
        accountQuery.refetch(),
        ...(selected ? [detail.refetch()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  };
  const openDetails = () => {
    if (selected)
      router.push({ pathname: "/account/[id]", params: { id: selected.id } });
  };
  const openRow = (item: HomeRow) =>
    item.transaction
      ? router.push({ pathname: "/transaction/[id]", params: { id: item.id } })
      : openDetails();
  return (
    <View style={[s.root, { backgroundColor: palette.background }]}>
      <LinearGradient
        colors={palette.gradient}
        locations={[0, 0.33, 0.78, 1]}
        style={StyleSheet.absoluteFill}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.8, y: 0.85 }}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.scroll,
          { paddingTop: insets.top + 12, paddingBottom: bottomPadding },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void refresh();
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
          />
        }
      >
        <View style={s.header}>
          <View>
            <Text style={[s.brand, { color: palette.text }]}>
              PesaFlow<Text style={{ color: palette.accent }}>.</Text>
            </Text>
            <Text style={[s.headerDate, { color: palette.muted }]}>
              {dayLabel(today, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            hitSlop={6}
            onPress={onOpenSettings}
            style={({ pressed }) => [
              s.headerMark,
              {
                borderColor: palette.border,
                backgroundColor: palette.surface,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            {renderIcon("settings", 22, palette.accent)}
          </Pressable>
        </View>
        {statementPrompt.visible && (
          <StatementImportPrompt
            busy={statementPrompt.busy}
            onDismiss={() => {
              void statementPrompt.dismiss();
            }}
          />
        )}
        {accountQuery.isPending ? (
          <View style={s.empty}>
            <ActivityIndicator color={palette.accent} />
          </View>
        ) : accountQuery.isError ? (
          <Pressable onPress={() => void refresh()} style={s.empty}>
            <Text style={{ color: palette.text }}>
              Couldn't load accounts. Tap to retry.
            </Text>
          </Pressable>
        ) : !selected ? (
          <View style={s.empty}>
            <Text style={[s.sectionTitle, { color: palette.text }]}>
              No accounts yet
            </Text>
            <Text style={[s.headerDate, { color: palette.muted }]}>
              Import a transaction or statement to get started.
            </Text>
            {!statementPrompt.visible && (
              <Pressable
                onPress={() => router.push("/import-statement")}
                style={[s.action, { backgroundColor: palette.accent }]}
              >
                <Text style={{ color: palette.onAccent, fontWeight: "600" }}>
                  Import statement
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
            <FadeIn key={`balance-${selected.id}`} reduced={reduced}>
              <View style={s.balanceHero}>
                <Text style={[s.balanceLabel, { color: palette.muted }]}>
                  {selected.provider === "FULIZA"
                    ? "Outstanding balance"
                    : "Balance"}{" "}
                  · {selected.name}
                </Text>
                {detail.isPending && !data ? (
                  <ActivityIndicator
                    color={palette.accent}
                    style={{ height: 57 }}
                  />
                ) : (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.55}
                    style={[s.balance, { color: palette.text }]}
                  >
                    {recorded?.status === "RECORDED" ? (
                      <>
                        <Text style={[s.currency, { color: palette.muted }]}>
                          {selected.currency}{" "}
                        </Text>
                        {money(recorded.amount)}
                      </>
                    ) : (
                      "—"
                    )}
                  </Text>
                )}
                <Text style={[s.balanceMeta, { color: palette.muted }]}>
                  {detail.isError
                    ? "Couldn't load balance"
                    : recorded?.status === "RECORDED"
                      ? `${recorded.estimated ? "Estimated report" : "Last reported"} · ${recorded.at.toLocaleString("en-KE", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Nairobi" })}`
                      : recorded?.status === "CONFLICT"
                        ? "Conflicting balance reports"
                        : detail.isPending
                          ? "Loading"
                          : "Balance unavailable"}
                </Text>
              </View>
            </FadeIn>
            <View
              style={[
                s.sectionHeader,
                {
                  borderTopColor: palette.border,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  paddingTop: 17,
                },
              ]}
            >
              <Text style={[s.sectionTitle, { color: palette.text }]}>
                My wallets
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={openDetails}
                hitSlop={8}
                style={s.link}
              >
                <Text style={[s.linkText, { color: palette.accent }]}>
                  Details
                </Text>
                {renderIcon("right", 18, palette.accent)}
              </Pressable>
            </View>
            <WalletStack
              accounts={accounts}
              selected={selected.id}
              onSelect={setSelectedId}
              onDetails={openDetails}
              width={width}
              reduced={reduced}
              palette={palette}
              icon={renderIcon}
            />
            <FadeIn key={`activity-${selected.id}`} reduced={reduced}>
              <View style={s.activity}>
                <View style={s.sectionHeader}>
                  <View>
                    <Text style={[s.sectionTitle, { color: palette.text }]}>
                      {data?.kind === "FACILITY" ? "Activity" : "Transactions"}
                    </Text>
                    <Text style={[s.headerDate, { color: palette.muted }]}>
                      Today
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={openDetails}
                    hitSlop={8}
                    style={s.link}
                  >
                    <Text style={[s.linkText, { color: palette.accent }]}>
                      View all
                    </Text>
                    {renderIcon("right", 18, palette.accent)}
                  </Pressable>
                </View>
                {detail.isPending && !data ? (
                  <View style={s.empty}>
                    <ActivityIndicator color={palette.accent} />
                  </View>
                ) : detail.isError ? (
                  <Pressable onPress={() => void refresh()} style={s.empty}>
                    <Text style={{ color: palette.muted }}>
                      Couldn't load activity. Tap to retry.
                    </Text>
                  </Pressable>
                ) : rows.length === 0 ? (
                  <View
                    style={[
                      s.empty,
                      { backgroundColor: palette.surface, borderRadius: 22 },
                    ]}
                  >
                    <Text style={{ color: palette.muted }}>
                      No{" "}
                      {data?.kind === "FACILITY" ? "activity" : "transactions"}{" "}
                      today
                    </Text>
                  </View>
                ) : (
                  rows.map((item) => (
                    <TransactionRow
                      key={item.id}
                      item={item}
                      currency={selected.currency}
                      palette={palette}
                      icon={renderIcon}
                      onPress={() => openRow(item)}
                    />
                  ))
                )}
              </View>
            </FadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 20,
    gap: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { fontSize: 26, fontWeight: "700", letterSpacing: -1.2 },
  headerDate: { fontSize: 12, marginTop: 4 },
  headerMark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  balanceHero: { alignItems: "center", gap: 5, paddingVertical: 15 },
  balanceLabel: { fontSize: 13, fontWeight: "500" },
  balance: {
    fontSize: 46,
    fontWeight: "600",
    letterSpacing: -2.5,
    fontVariant: ["tabular-nums"],
    width: "100%",
    textAlign: "center",
  },
  currency: { fontSize: 19, letterSpacing: 0, fontWeight: "500" },
  balanceMeta: { fontSize: 11, textAlign: "center" },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: { fontSize: 21, fontWeight: "600", letterSpacing: -0.5 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingVertical: 6,
  },
  linkText: { fontSize: 13, fontWeight: "600" },
  walletStack: { height: 188, position: "relative", justifyContent: "center" },
  walletPosition: {
    height: 184,
    position: "absolute",
    left: 0,
    top: 2,
    shadowColor: "#000000",
    shadowOpacity: 0.28,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 6 },
  },
  walletPress: { flex: 1 },
  walletCard: {
    flex: 1,
    borderRadius: 25,
    padding: 19,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "space-between",
  },
  walletTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    zIndex: 1,
  },
  walletSymbol: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: "#FFFFFF12",
  },
  walletType: { fontSize: 11, fontWeight: "500", flexShrink: 1 },
  walletBottom: { gap: 6, zIndex: 1 },
  walletName: { fontSize: 26, fontWeight: "600", letterSpacing: -0.6 },
  walletCurrency: { fontSize: 12, fontWeight: "500" },
  circleOne: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 1,
    borderColor: "#FFFFFF17",
    right: -65,
    bottom: -69,
  },
  circleTwo: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 1,
    borderColor: "#FFFFFF17",
    right: -39,
    bottom: -47,
  },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 6,
  },
  dotTouch: { padding: 4 },
  dot: { height: 6, borderRadius: 4 },
  activity: { gap: 10 },
  transaction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    padding: 12,
    minHeight: 67,
  },
  transactionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  transactionText: { flex: 1, minWidth: 0, gap: 4 },
  transactionName: { fontSize: 14, fontWeight: "600" },
  transactionMeta: { fontSize: 11 },
  transactionAmount: {
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    maxWidth: "44%",
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  action: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12 },
});
