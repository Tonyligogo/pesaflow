import { AccountCalendarSheet } from "@/components/accounts/AccountCalendarSheet";
import { BalanceRecoverySheet } from "@/components/accounts/BalanceRecoverySheet";
import type {
  FacilityHistoryRow,
  LedgerHistoryRow,
} from "@/db/queries/account-history";
import { useAccountHistory } from "@/hooks/useAccountHistory";
import { useAccountPeriodSummary } from "@/hooks/useAccountPeriodSummary";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { useFocusedDay } from "@/hooks/useFocusedDay";
import type { LatestRecordedValue } from "@/services/accounts/account-activity";
import {
  dayLabel,
  periodBounds,
  periodDays,
  periodLabel,
  recentDays,
  type AccountPeriod,
} from "@/services/accounts/account-date-filter";
import { refreshAccountDetail } from "@/services/accounts/refresh-account-detail";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type WalletDesign = {
  gradient: readonly [string, string, ...string[]];
  text: string;
  muted: string;
};
// Match the existing Accounts page. Gradients remain local, not theme imports.
const accountStyles: Record<string, WalletDesign> = {
  MPESA: {
    gradient: ["#484D43", "#232822", "#141814"],
    text: "#F7F8F0",
    muted: "#C1C7BB",
  },
  MSHWARI: {
    gradient: ["#E3FC82", "#B8DF33", "#88AD1E"],
    text: "#202B09",
    muted: "#394B0F",
  },
  ZIIDI: {
    gradient: ["#798B6B", "#445841", "#26382A"],
    text: "#F6F9F0",
    muted: "#E3EDDF",
  },
  FULIZA: {
    gradient: ["#796957", "#4C4035", "#302720"],
    text: "#FFF7EA",
    muted: "#EAD9C5",
  },
};
const moneyFormatter = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dateFormatter = new Intl.DateTimeFormat("en-KE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});
const money = (amount: number) => moneyFormatter.format(amount / 100);
const dateLabel = (date: Date) => dateFormatter.format(date);
const label = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

function Filter({
  today,
  period,
  onChange,
  onCalendar,
  title,
}: {
  today: string;
  period: AccountPeriod;
  onChange: (p: AccountPeriod) => void;
  onCalendar: () => void;
  title: string;
}) {
  const { colors } = useAppTheme();
  const range = periodDays(period, today);
  return (
    <View style={s.filter}>
      <View style={s.top}>
        <Text
          accessibilityRole="header"
          style={[s.sectionTitle, { color: colors.text }]}
        >
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open calendar filters"
          onPress={onCalendar}
          style={({ pressed }) => [
            s.filterButton,
            { backgroundColor: colors.primarySoft, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <AntDesign name="calendar" size={15} color={colors.primary} />
          <Text style={[s.filterButtonText, { color: colors.primary }]}>
            Filter
          </Text>
        </Pressable>
      </View>
      <View style={s.strip}>
        {recentDays(today).map((d) => {
          const active = range?.start === d && range.end === d;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={dayLabel(d, { dateStyle: "full" })}
              accessibilityState={{ selected: active }}
              onPress={() => onChange({ kind: "RANGE", start: d, end: d })}
              style={[
                s.day,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor:
                    active || d === today ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  s.weekday,
                  { color: active ? colors.onPrimary : colors.textMuted },
                ]}
              >
                {dayLabel(d, { weekday: "short" }).toUpperCase()}
              </Text>
              <Text
                style={[
                  s.dayNumber,
                  { color: active ? colors.onPrimary : colors.text },
                ]}
              >
                {Number(d.slice(8))}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function BalanceCard({
  provider,
  value,
  currency,
  periodText,
  inAmount,
  outAmount,
  inLabel = "Money in",
  outLabel = "Money out",
  debt = false,
  onRecover,
}: {
  provider: string;
  value: LatestRecordedValue;
  currency: string;
  periodText: string;
  inAmount: number | null;
  outAmount: number | null;
  inLabel?: string;
  outLabel?: string;
  debt?: boolean;
  onRecover?: () => void;
}) {
  const design = accountStyles[provider] ?? accountStyles.MPESA!;
  const meta =
    value.status === "RECORDED"
      ? `Last reported · ${dateLabel(value.at)}`
      : null;
  return (
    <LinearGradient
      colors={design.gradient}
      start={provider === "ZIIDI" ? { x: 1, y: 0 } : { x: 0, y: 0 }}
      end={provider === "ZIIDI" ? { x: 0, y: 1 } : { x: 1, y: 1 }}
      style={s.card}
    >
      <View pointerEvents="none" style={s.circleOne} />
      <View pointerEvents="none" style={s.circleTwo} />
      <View style={s.top}>
        <Text style={[s.balanceLabel, { color: design.muted }]}>
          {debt ? "Latest outstanding balance" : "Latest balance"}
        </Text>
        {onRecover && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Update balance from a message"
            onPress={onRecover}
            style={({ pressed }) => [s.recover, { opacity: pressed ? 0.6 : 1 }]}
          >
            <AntDesign name="reload" size={18} color={design.text} />
          </Pressable>
        )}
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={[s.balance, { color: design.text }]}
      >
        {value.status === "RECORDED" ? (
          <>
            <Text style={[s.currency, { color: design.muted }]}>
              {currency}{" "}
            </Text>
            {money(value.amount)}
          </>
        ) : (
          "—"
        )}
      </Text>
      {meta !== null && (
        <Text style={[s.balanceMeta, { color: design.muted }]}>{meta}</Text>
      )}
      <View
        style={[
          s.divider,
          { backgroundColor: design.text, opacity: 0.22, marginVertical: 6 },
        ]}
      />
      <Text style={[s.cardPeriod, { color: design.muted }]}>
        {periodText} · {currency}
      </Text>
      <View style={s.metrics}>
        <View style={s.metric}>
          <View style={s.metricLabel}>
            <AntDesign name="arrow-down" size={14} color={design.muted} />
            <Text style={[s.metricText, { color: design.muted }]}>
              {inLabel}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            style={[s.metricAmount, { color: design.text }]}
          >
            {inAmount === null ? "—" : money(inAmount)}
          </Text>
        </View>
        <View style={s.metric}>
          <View style={s.metricLabel}>
            <AntDesign name="arrow-up" size={14} color={design.muted} />
            <Text style={[s.metricText, { color: design.muted }]}>
              {outLabel}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
            style={[s.metricAmount, { color: design.text }]}
          >
            {outAmount === null ? "—" : money(outAmount)}
          </Text>
        </View>
      </View>
    </LinearGradient>
  );
}

type HistoryRow =
  | { kind: "LEDGER"; row: LedgerHistoryRow }
  | { kind: "FACILITY"; row: FacilityHistoryRow };

function RetryButton({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.retryButton,
        { backgroundColor: colors.primarySoft, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Text style={{ color: colors.primary, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
}

function HistoryItem({
  item,
  first,
  last,
}: {
  item: HistoryRow;
  first: boolean;
  last: boolean;
}) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const shape = [
    s.row,
    first && s.firstRow,
    last && s.lastRow,
    {
      borderBottomColor: colors.border,
      borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
    },
  ];
  if (item.kind === "FACILITY") {
    const o = item.row;
    return (
      <View style={[...shape, { backgroundColor: colors.surface }]}>
        <View style={s.top}>
          <Text numberOfLines={1} style={[s.name, { color: colors.text }]}>
            {o.operation === "OVERDRAFT_BORROWING"
              ? "Borrowing"
              : o.operation === "OVERDRAFT_REPAYMENT"
                ? "Repayment"
                : "Fuliza activity"}
          </Text>
          <Text style={[s.amount, { color: colors.liability }]}>
            {o.amount === null ? "—" : money(o.amount)}
          </Text>
        </View>
        <Text style={[s.meta, { color: colors.textMuted }]}>
          {dateLabel(o.observedAt)}
        </Text>
      </View>
    );
  }
  const t = item.row;
  const credit = t.direction === "CREDIT";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: "/transaction/[id]", params: { id: t.id } })
      }
      style={({ pressed }) => [
        ...shape,
        { backgroundColor: pressed ? colors.surfaceSecondary : colors.surface },
      ]}
    >
      <View style={s.top}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[s.name, { color: colors.text }]}
        >
          {t.counterparty || t.description || label(t.operation)}
        </Text>
        <Text
          style={[s.amount, { color: credit ? colors.income : colors.text }]}
        >
          {credit ? "+" : "−"}
          {money(t.amount)}
        </Text>
      </View>
      <View style={s.top}>
        <Text
          numberOfLines={1}
          style={[s.meta, { color: colors.textMuted, flexShrink: 1 }]}
        >
          {dateLabel(t.transactedAt)}
        </Text>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            s.meta,
            { color: colors.textMuted, flex: 1, textAlign: "right" },
          ]}
        >
          {t.categoryName ?? ""}
        </Text>
      </View>
    </Pressable>
  );
}

function AccountDetail({ id }: { id: string }) {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const { today, active } = useFocusedDay();
  const [period, setPeriod] = useState<AccountPeriod>({ kind: "TODAY" });
  const bounds = useMemo(() => periodBounds(period, today), [period, today]);
  const [calendar, setCalendar] = useState(false);
  const [calendarMounted, setCalendarMounted] = useState(false);
  const [recover, setRecover] = useState(false);
  const [recoveryMounted, setRecoveryMounted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const operationLock = useRef(false);
  const summaryQuery = useAccountSummary(id, active);
  const data =
    summaryQuery.data?.account.id === id ? summaryQuery.data : undefined;
  const kind = data?.kind;
  const totals = useAccountPeriodSummary(id, kind, bounds, active);
  const history = useAccountHistory(id, kind, bounds, active);
  const rows = useMemo(() => {
    const result: HistoryRow[] = [];
    for (const page of history.data?.pages ?? []) {
      if (page.kind !== kind) continue;
      if (page.kind === "LEDGER")
        for (const row of page.rows) result.push({ kind: "LEDGER", row });
      else for (const row of page.rows) result.push({ kind: "FACILITY", row });
    }
    return result;
  }, [history.data, kind]);
  const periodTotals = totals.data?.kind === kind ? totals.data : undefined;
  const facility = kind === "FACILITY";
  const canRecover =
    data?.account.provider === "MPESA" &&
    !data.account.isArchived &&
    kind === "LEDGER";
  const listKey = `${kind ?? "pending"}:${bounds ? `${bounds.start}:${bounds.endExclusive}` : "all"}`;

  async function refresh() {
    if (!active || operationLock.current) return;
    operationLock.current = true;
    setRefreshing(true);
    try {
      await refreshAccountDetail(client, {
        id,
        kind,
        bounds,
        includeLatestMessage: Boolean(canRecover && recover),
      });
    } finally {
      operationLock.current = false;
      setRefreshing(false);
    }
  }
  async function loadMore() {
    if (
      !active ||
      operationLock.current ||
      !history.hasNextPage ||
      history.isFetching
    )
      return;
    operationLock.current = true;
    try {
      // Join an existing fetch rather than cancel it. The query exposes errors
      // for the footer; a failed page leaves previously loaded pages intact.
      await history.fetchNextPage({ cancelRefetch: false });
    } finally {
      operationLock.current = false;
    }
  }
  const refreshAction = () => {
    void refresh();
  };

  return (
    <View style={[s.flex, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: data?.account.name ?? "Account details",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      {!data ? (
        <View style={s.center}>
          {summaryQuery.isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <Text style={{ color: colors.text }}>
                {summaryQuery.isError
                  ? "Could not load account."
                  : "Account not found."}
              </Text>
              {summaryQuery.isError && (
                <RetryButton
                  title="Retry"
                  onPress={refreshAction}
                  disabled={!active || refreshing}
                />
              )}
            </>
          )}
        </View>
      ) : (
        <>
          {(summaryQuery.isRefetchError ||
            totals.isError ||
            (history.isRefetchError && !history.isFetchNextPageError)) && (
            <Pressable
              accessibilityRole="button"
              onPress={refreshAction}
              disabled={!active || refreshing}
              style={s.warning}
            >
              <Text style={{ color: colors.textMuted }}>
                Could not refresh. Tap to retry.
              </Text>
            </Pressable>
          )}
          <FlatList<HistoryRow>
            key={listKey}
            style={s.flex}
            contentContainerStyle={s.list}
            contentInsetAdjustmentBehavior="automatic"
            showsVerticalScrollIndicator={false}
            data={rows}
            keyExtractor={(item) => `${item.kind}:${item.row.id}`}
            refreshing={refreshing}
            onRefresh={refreshAction}
            progressViewOffset={8}
            ListHeaderComponent={
              <View style={s.header}>
                <BalanceCard
                  provider={data.account.provider}
                  value={data.balance}
                  currency={data.account.currency}
                  periodText={periodLabel(period)}
                  debt={facility}
                  inLabel={facility ? "Borrowed" : "Money in"}
                  outLabel={facility ? "Repaid" : "Money out"}
                  inAmount={
                    periodTotals?.kind === "LEDGER"
                      ? periodTotals.moneyIn
                      : periodTotals?.kind === "FACILITY"
                        ? periodTotals.borrowed
                        : null
                  }
                  outAmount={
                    periodTotals?.kind === "LEDGER"
                      ? periodTotals.moneyOut + periodTotals.knownFees
                      : periodTotals?.kind === "FACILITY"
                        ? periodTotals.repaid
                        : null
                  }
                  onRecover={
                    canRecover
                      ? () => {
                          setRecoveryMounted(true);
                          setRecover(true);
                        }
                      : undefined
                  }
                />
                {totals.isPending && (
                  <ActivityIndicator
                    accessibilityLabel="Loading period totals"
                    color={colors.primary}
                  />
                )}
                <Filter
                  today={today}
                  period={period}
                  onChange={setPeriod}
                  onCalendar={() => {
                    setCalendarMounted(true);
                    setCalendar(true);
                  }}
                  title={facility ? "Activity" : "Transactions"}
                />
              </View>
            }
            ListEmptyComponent={
              <View style={[s.empty, { backgroundColor: colors.surface }]}>
                {history.isPending ? (
                  <ActivityIndicator color={colors.primary} />
                ) : history.isError ? (
                  <>
                    <Text style={[s.emptyTitle, { color: colors.text }]}>
                      Could not load {facility ? "activity" : "transactions"}.
                    </Text>
                    <RetryButton
                      title="Retry"
                      onPress={refreshAction}
                      disabled={!active || refreshing}
                    />
                  </>
                ) : (
                  <>
                    <AntDesign
                      name="inbox"
                      size={26}
                      color={colors.textMuted}
                    />
                    <Text style={[s.emptyTitle, { color: colors.text }]}>
                      {facility ? "No activity" : "No transactions"}
                    </Text>
                    <Text style={[s.emptyText, { color: colors.textMuted }]}>
                      Nothing recorded in this period.
                    </Text>
                  </>
                )}
              </View>
            }
            renderItem={({ item, index }) => (
              <HistoryItem
                item={item}
                first={index === 0}
                last={index === rows.length - 1}
              />
            )}
            ListFooterComponent={
              rows.length > 0 ? (
                <View style={s.footer}>
                  {history.isFetchingNextPage ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : history.hasNextPage ? (
                    <RetryButton
                      title={
                        history.isFetchNextPageError
                          ? "Retry loading more"
                          : "Load more"
                      }
                      disabled={!active || history.isFetching || refreshing}
                      onPress={() => {
                        void loadMore();
                      }}
                    />
                  ) : null}
                  <Text style={[s.footerText, { color: colors.textMuted }]}>
                    {rows.length}{" "}
                    {facility ? "activity records" : "transactions"} loaded
                  </Text>
                </View>
              ) : undefined
            }
          />
          {/* Mount only on first use, retain the Modal shell through dismissal to
            preserve native animation. Recovery queries are enabled only while visible. */}
          {calendarMounted && (
            <AccountCalendarSheet
              visible={calendar}
              today={today}
              value={period}
              onApply={(p) => {
                setPeriod(p);
                setCalendar(false);
              }}
              onClose={() => setCalendar(false)}
            />
          )}
          {canRecover && recoveryMounted && (
            <BalanceRecoverySheet
              visible={recover}
              active={active}
              accountId={id}
              onClose={() => setRecover(false)}
            />
          )}
        </>
      )}
    </View>
  );
}

export default function AccountDetailsScreen() {
  const { colors } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" && params.id ? params.id : undefined;
  // Key the detail body by ID so periods, pages, and sheet drafts never leak
  // into a different account if Expo Router reuses the route component.
  if (id) return <AccountDetail key={id} id={id} />;
  return (
    <View style={[s.center, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: "Account details" }} />
      <Text style={{ color: colors.text }}>Account not found.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, paddingBottom: 32, flexGrow: 1 },
  header: { gap: 24, marginBottom: 14 },
  card: {
    padding: 18,
    borderRadius: 22,
    gap: 7,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#FFFFFF18",
  },
  circleOne: {
    position: "absolute",
    width: 190,
    height: 190,
    right: -91,
    top: 14,
    borderRadius: 95,
    borderWidth: 1,
    borderColor: "#FFFFFF14",
  },
  circleTwo: {
    position: "absolute",
    width: 150,
    height: 150,
    right: -71,
    top: 34,
    borderRadius: 75,
    borderWidth: 1,
    borderColor: "#FFFFFF18",
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  balanceLabel: { fontSize: 13, flexShrink: 1 },
  balance: {
    fontSize: 34,
    fontWeight: "600",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  currency: { fontSize: 14, letterSpacing: 0, fontWeight: "500" },
  balanceMeta: { fontSize: 11 },
  recover: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF17",
    alignItems: "center",
    justifyContent: "center",
  },
  divider: { height: StyleSheet.hairlineWidth },
  cardPeriod: { fontSize: 11 },
  metrics: { flexDirection: "row", gap: 14, marginTop: 3 },
  metric: { flex: 1, minWidth: 0, gap: 7 },
  metricLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  metricText: { fontSize: 12, flexShrink: 1 },
  metricAmount: {
    fontSize: 21,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  filter: { gap: 12, marginBottom: 24 },
  sectionTitle: { fontSize: 20, fontWeight: "600", flexShrink: 1 },
  filterButton: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  filterButtonText: { fontSize: 12, fontWeight: "600" },
  strip: { flexDirection: "row", gap: 5, alignItems: "center" },
  day: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 57,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  weekday: { fontSize: 10, fontWeight: "500" },
  dayNumber: { fontSize: 17, fontWeight: "600" },
  period: { fontSize: 12 },
  row: { paddingHorizontal: 14, paddingVertical: 15, gap: 7 },
  firstRow: { borderTopLeftRadius: 17, borderTopRightRadius: 17 },
  lastRow: { borderBottomLeftRadius: 17, borderBottomRightRadius: 17 },
  name: { flex: 1, minWidth: 0, fontWeight: "500", fontSize: 14 },
  amount: {
    fontWeight: "600",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  meta: { fontSize: 11 },
  empty: { alignItems: "center", padding: 25, borderRadius: 18, gap: 9 },
  emptyTitle: { fontSize: 16, fontWeight: "600" },
  emptyText: { fontSize: 12, textAlign: "center" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 20,
  },
  warning: { padding: 12 },
  footer: { alignItems: "center", paddingVertical: 16, gap: 8 },
  footerText: { fontSize: 12, textAlign: "center" },
  retryButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
