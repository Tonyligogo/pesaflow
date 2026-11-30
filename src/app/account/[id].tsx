import { AccountCalendarSheet } from "@/components/accounts/AccountCalendarSheet";
import { BalanceRecoverySheet } from "@/components/accounts/BalanceRecoverySheet";
import type { AccountDetails } from "@/db/queries/account-details";
import { useAccountDetails } from "@/hooks/useAccountDetails";
import {
  summarizeAccountActivity,
  type LatestRecordedValue,
} from "@/services/accounts/account-activity";
import {
  dayLabel,
  inPeriod,
  kenyaDay,
  periodBounds,
  periodDays,
  recentDays,
  type AccountPeriod,
} from "@/services/accounts/account-date-filter";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

type Ledger = Extract<AccountDetails, { kind: "LEDGER" }>;
type Facility = Extract<AccountDetails, { kind: "FACILITY" }>;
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
const money = (amount: number) =>
  new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
const dateLabel = (d: Date) =>
  new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Nairobi",
  }).format(d);
const label = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

function useToday() {
  const [today, setToday] = useState(() => kenyaDay(new Date()));
  useEffect(() => {
    const update = () => setToday(kenyaDay(new Date()));
    const timer = setInterval(update, 15000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") update();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return today;
}
function useHistoryFilter() {
  const today = useToday();
  const [period, setPeriod] = useState<AccountPeriod>({ kind: "TODAY" });
  const [calendar, setCalendar] = useState(false);
  const bounds = useMemo(() => periodBounds(period, today), [period, today]);
  return { today, period, setPeriod, calendar, setCalendar, bounds };
}

function Filter({
  today,
  period,
  onChange,
  onCalendar,
  currency,
  title,
}: {
  today: string;
  period: AccountPeriod;
  onChange: (p: AccountPeriod) => void;
  onCalendar: () => void;
  currency: string;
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
  period,
  inAmount,
  outAmount,
  inLabel = "Money in",
  outLabel = "Money out",
  outPartial = false,
  debt = false,
  onRecover,
}: {
  provider: string;
  value: LatestRecordedValue;
  currency: string;
  period: AccountPeriod;
  inAmount: number | null;
  outAmount: number | null;
  inLabel?: string;
  outLabel?: string;
  outPartial?: boolean;
  debt?: boolean;
  onRecover?: () => void;
}) {
  const design = accountStyles[provider] ?? accountStyles.MPESA!;
  const meta =
    value.status === "RECORDED"
      ? `${value.estimated ? "Approx. report" : "Last reported"} · ${dateLabel(value.at)}`
      : value.status === "CONFLICT"
        ? "Conflicting balance reports"
        : "Balance unavailable";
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
          {debt ? "Outstanding balance" : "Balance"}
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
      <Text style={[s.balanceMeta, { color: design.muted }]}>{meta}</Text>
      <View
        style={[
          s.divider,
          { backgroundColor: design.text, opacity: 0.22, marginVertical: 6 },
        ]}
      />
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
            {outAmount === null
              ? "—"
              : `${outPartial ? "≥ " : ""}${money(outAmount)}`}
          </Text>
        </View>
      </View>
      <Text style={[s.cardPeriod, { color: design.muted }]}>
        {currency}
        {outPartial && outAmount !== null ? " · Some fees unknown" : ""}
      </Text>
    </LinearGradient>
  );
}

function LedgerHistory({
  data,
  refreshing,
  refresh,
}: {
  data: Ledger;
  refreshing: boolean;
  refresh: () => void;
}) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { today, period, setPeriod, calendar, setCalendar, bounds } =
    useHistoryFilter();
  const [recover, setRecover] = useState(false);
  const history = useMemo(
    () =>
      data.history.filter(({ transaction: t }) =>
        inPeriod(t.transactedAt, bounds),
      ),
    [data.history, bounds],
  );
  const activity = useMemo(
    () => summarizeAccountActivity(history.map((i) => i.transaction)),
    [history],
  );
  const lastMessage = data.history.find(
    ({ transaction: t }) =>
      t.source === "SMS" ||
      t.source === "PASTED_MESSAGE" ||
      t.source === "SHARED_MESSAGE",
  )?.transaction;
  const canRecover =
    data.account.provider === "MPESA" && !data.account.isArchived;
  return (
    <View style={s.flex}>
      <FlatList
        style={s.flex}
        contentContainerStyle={s.list}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        data={history}
        keyExtractor={(i) => i.transaction.id}
        refreshing={refreshing}
        onRefresh={refresh}
        progressViewOffset={8}
        ListHeaderComponent={
          <View style={s.header}>
            <BalanceCard
              provider={data.account.provider}
              value={data.reported}
              currency={data.account.currency}
              period={period}
              inAmount={activity.moneyIn}
              outAmount={activity.moneyOut + activity.knownFees}
              outPartial={activity.unknownFeeCount > 0}
              onRecover={canRecover ? () => setRecover(true) : undefined}
            />
            <Filter
              today={today}
              period={period}
              onChange={setPeriod}
              onCalendar={() => setCalendar(true)}
              currency={data.account.currency}
              title="Transactions"
            />
          </View>
        }
        ListEmptyComponent={
          <View style={[s.empty, { backgroundColor: colors.surface }]}>
            <AntDesign name="inbox" size={26} color={colors.textMuted} />
            <Text style={[s.emptyTitle, { color: colors.text }]}>
              No transactions
            </Text>
            <Text style={[s.emptyText, { color: colors.textMuted }]}>
              No transactions in this period.
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const t = item.transaction;
          const credit = t.direction === "CREDIT";
          const name = t.counterparty || t.description || label(t.operation);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/transaction/[id]",
                  params: { id: t.id },
                })
              }
              style={({ pressed }) => [
                s.row,
                index === 0 && s.firstRow,
                index === history.length - 1 && s.lastRow,
                {
                  backgroundColor: pressed
                    ? colors.surfaceSecondary
                    : colors.surface,
                  borderBottomColor: colors.border,
                  borderBottomWidth:
                    index === history.length - 1 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <View style={s.top}>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[s.name, { color: colors.text }]}
                >
                  {name}
                </Text>
                <Text
                  style={[
                    s.amount,
                    { color: credit ? colors.income : colors.text },
                  ]}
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
                  {item.category?.name ?? ""}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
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
      {canRecover && (
        <BalanceRecoverySheet
          visible={recover}
          accountId={data.account.id}
          lastMessage={lastMessage}
          onClose={() => setRecover(false)}
        />
      )}
    </View>
  );
}

function FacilityHistory({
  data,
  refreshing,
  refresh,
}: {
  data: Facility;
  refreshing: boolean;
  refresh: () => void;
}) {
  const { colors } = useAppTheme();
  const { today, period, setPeriod, calendar, setCalendar, bounds } =
    useHistoryFilter();
  const observations = useMemo(
    () => data.observations.filter((o) => inPeriod(o.observedAt, bounds)),
    [data.observations, bounds],
  );
  // Preserve existing policy: no observed amounts or incomplete amounts => unknown.
  const total = (op: "OVERDRAFT_BORROWING" | "OVERDRAFT_REPAYMENT") => {
    const rows = observations.filter((o) => o.operation === op);
    if (rows.length === 0 || rows.some((o) => o.amount === null)) return null;
    return rows.reduce((n, o) => n + (o.amount ?? 0), 0);
  };
  return (
    <View style={s.flex}>
      <FlatList
        style={s.flex}
        contentContainerStyle={s.list}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        data={observations}
        keyExtractor={(o) => o.id}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={
          <View style={s.header}>
            <BalanceCard
              provider={data.account.provider}
              value={data.outstanding}
              currency={data.account.currency}
              period={period}
              inLabel="Borrowed"
              outLabel="Repaid"
              inAmount={total("OVERDRAFT_BORROWING")}
              outAmount={total("OVERDRAFT_REPAYMENT")}
              debt
            />
            <Filter
              today={today}
              period={period}
              onChange={setPeriod}
              onCalendar={() => setCalendar(true)}
              currency={data.account.currency}
              title="Activity"
            />
          </View>
        }
        ListEmptyComponent={
          <View style={[s.empty, { backgroundColor: colors.surface }]}>
            <AntDesign name="inbox" size={26} color={colors.textMuted} />
            <Text style={[s.emptyTitle, { color: colors.text }]}>
              No observations
            </Text>
            <Text style={[s.emptyText, { color: colors.textMuted }]}>
              No Fuliza activity in this period.
            </Text>
          </View>
        }
        renderItem={({ item: o, index }) => (
          <View
            style={[
              s.row,
              index === 0 && s.firstRow,
              index === observations.length - 1 && s.lastRow,
              {
                backgroundColor: colors.surface,
                borderBottomColor: colors.border,
                borderBottomWidth:
                  index === observations.length - 1
                    ? 0
                    : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <View style={s.top}>
              <Text numberOfLines={1} style={[s.name, { color: colors.text }]}>
                {o.operation === "OVERDRAFT_BORROWING"
                  ? "Borrowing"
                  : o.operation === "OVERDRAFT_REPAYMENT"
                    ? "Repayment"
                    : "Fuliza observation"}
              </Text>
              <Text style={[s.amount, { color: colors.liability }]}>
                {o.amount === null ? "—" : money(o.amount)}
              </Text>
            </View>
            <Text style={[s.meta, { color: colors.textMuted }]}>
              {dateLabel(o.observedAt)}
            </Text>
          </View>
        )}
      />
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
    </View>
  );
}

export default function AccountDetailsScreen() {
  const { colors } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : undefined;
  const query = useAccountDetails(id);
  const data = query.data?.account.id === id ? query.data : undefined;
  const refresh = () => {
    void query.refetch();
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
      {!id || !data ? (
        <View style={s.center}>
          {id && query.isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <Text style={{ color: colors.text }}>
                {query.isError
                  ? "Could not load account."
                  : "Account not found."}
              </Text>
              {query.isError && (
                <Pressable
                  accessibilityRole="button"
                  onPress={refresh}
                  style={[
                    s.filterButton,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Text style={{ color: colors.primary }}>Retry</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      ) : (
        <>
          {query.isRefetchError && (
            <Pressable
              accessibilityRole="button"
              onPress={refresh}
              style={s.warning}
            >
              <Text style={{ color: colors.warning }}>
                Could not refresh. Tap to retry.
              </Text>
            </Pressable>
          )}
          {data.kind === "FACILITY" ? (
            <FacilityHistory
              key={id}
              data={data}
              refreshing={query.isRefetching}
              refresh={refresh}
            />
          ) : (
            <LedgerHistory
              key={id}
              data={data}
              refreshing={query.isRefetching}
              refresh={refresh}
            />
          )}
        </>
      )}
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
});
