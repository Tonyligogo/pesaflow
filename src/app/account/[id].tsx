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
    periodLabel,
    recentDays,
    type AccountPeriod,
} from "@/services/accounts/account-date-filter";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
type Ledger = Extract<AccountDetails, { kind: "LEDGER" }>;
type Facility = Extract<AccountDetails, { kind: "FACILITY" }>;
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    currencyDisplay: "code",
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
    const timer = setInterval(() => setToday(kenyaDay(new Date())), 15000);
    return () => clearInterval(timer);
  }, []);
  return today;
}
function Filter({
  today,
  period,
  onChange,
  onCalendar,
}: {
  today: string;
  period: AccountPeriod;
  onChange: (p: AccountPeriod) => void;
  onCalendar: () => void;
}) {
  const { colors } = useAppTheme();
  const range = periodDays(period, today);
  return (
    <View style={{ gap: 8 }}>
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
                  borderColor: active
                    ? colors.primary
                    : d === today
                      ? colors.primary
                      : colors.border,
                },
              ]}
            >
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{
                  fontSize: 10,
                  color: active ? colors.onPrimary : colors.textMuted,
                  fontWeight: "600",
                }}
              >
                {dayLabel(d, { weekday: "short" }).toUpperCase()}
              </Text>
              <Text
                style={{
                  color: active ? colors.onPrimary : colors.text,
                  fontSize: 16,
                  fontWeight: "700",
                }}
              >
                {Number(d.slice(8))}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open calendar filters"
          onPress={onCalendar}
          style={[
            s.calendar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <AntDesign name="calendar" size={20} color={colors.primary} />
        </Pressable>
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
        {periodLabel(period)}
      </Text>
    </View>
  );
}
function BalanceCard({
  value,
  currency,
  inAmount,
  outAmount,
  inLabel = "Money in",
  outLabel = "Money out",
  outPartial = false,
  debt = false,
  onRecover,
}: {
  value: LatestRecordedValue;
  currency: string;
  inAmount: number | null;
  outAmount: number | null;
  inLabel?: string;
  outLabel?: string;
  outPartial?: boolean;
  debt?: boolean;
  onRecover?: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[s.card, { backgroundColor: colors.balanceCard }]}>
      <View style={s.top}>
        <Text style={{ color: colors.balanceCardMuted, fontSize: 14 }}>
          {debt ? "Outstanding balance" : "Balance"}
        </Text>
        {onRecover && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Update balance from a message"
            onPress={onRecover}
            hitSlop={10}
            style={s.recover}
          >
            <AntDesign name="reload" size={18} color={colors.balanceCardText} />
          </Pressable>
        )}
      </View>
      <Text
        style={[s.balance, { color: colors.balanceCardText }]}
        adjustsFontSizeToFit
        numberOfLines={1}
      >
        {value.status === "RECORDED" ? money(value.amount, currency) : "—"}
      </Text>
      <Text style={{ fontSize: 12, color: colors.balanceCardMuted }}>
        {value.status === "RECORDED"
          ? `${value.estimated ? "Approx. report" : "Last reported"} · ${dateLabel(value.at)}`
          : value.status === "CONFLICT"
            ? "Conflicting reports"
            : "Balance unavailable"}
      </Text>
      <View
        style={[
          s.divider,
          { backgroundColor: colors.balanceCardMuted, opacity: 0.35 },
        ]}
      />
      <View style={s.metrics}>
        <View style={s.metric}>
          <View style={s.metricLabel}>
            <AntDesign
              name="arrow-down"
              size={16}
              color={colors.balanceCardMuted}
            />
            <Text style={{ color: colors.balanceCardMuted, fontSize: 13 }}>
              {inLabel}
            </Text>
          </View>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.metricAmount, { color: colors.balanceCardText }]}
          >
            {inAmount === null ? "—" : money(inAmount, currency)}
          </Text>
        </View>
        <View style={s.metric}>
          <View style={s.metricLabel}>
            <AntDesign
              name="arrow-up"
              size={16}
              color={colors.balanceCardMuted}
            />
            <Text style={{ color: colors.balanceCardMuted, fontSize: 13 }}>
              {outLabel}
            </Text>
          </View>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.metricAmount, { color: colors.balanceCardText }]}
          >
            {outAmount === null
              ? "—"
              : `${outPartial ? "≥ " : ""}${money(outAmount, currency)}`}
          </Text>
        </View>
      </View>
    </View>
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
  const today = useToday();
  const [period, setPeriod] = useState<AccountPeriod>({ kind: "MONTH" });
  const [calendar, setCalendar] = useState(false);
  const [recover, setRecover] = useState(false);
  const bounds = useMemo(() => periodBounds(period, today), [period, today]);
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
        data={history}
        keyExtractor={(i) => i.transaction.id}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={
          <View style={s.header}>
            <BalanceCard
              value={data.reported}
              currency={data.account.currency}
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
            />
          </View>
        }
        ListEmptyComponent={
          <Text style={[s.empty, { color: colors.textMuted }]}>
            No transactions
          </Text>
        }
        ItemSeparatorComponent={() => (
          <View style={[s.divider, { backgroundColor: colors.border }]} />
        )}
        renderItem={({ item }) => {
          const t = item.transaction;
          const credit = t.direction === "CREDIT";
          const name = t.counterparty || t.description || label(t.operation);
          return (
            <Pressable
              accessibilityRole="button"
              key={item.transaction.id}
              onPress={() =>
                router.push({
                  pathname: "/transaction/[id]",
                  params: { id: t.id },
                })
              }
              style={({ pressed }) => [
                s.row,
                {
                  backgroundColor: pressed
                    ? colors.surfaceSecondary
                    : colors.surface,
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
                    { color: credit ? colors.income : colors.expense },
                  ]}
                >
                  {credit ? "+" : "−"}
                  {money(t.amount, t.currency)}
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
  const today = useToday();
  const [period, setPeriod] = useState<AccountPeriod>({ kind: "MONTH" });
  const [calendar, setCalendar] = useState(false);
  const bounds = useMemo(() => periodBounds(period, today), [period, today]);
  const observations = data.observations.filter((o) =>
    inPeriod(o.observedAt, bounds),
  );
  // Observed operation amounts only. Missing amounts must not become zero.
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
        data={observations}
        keyExtractor={(o) => o.id}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={
          <View style={s.header}>
            <BalanceCard
              value={data.outstanding}
              currency={data.account.currency}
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
            />
          </View>
        }
        ListEmptyComponent={
          <Text style={[s.empty, { color: colors.textMuted }]}>
            No observations
          </Text>
        }
        ItemSeparatorComponent={() => (
          <View style={[s.divider, { backgroundColor: colors.border }]} />
        )}
        renderItem={({ item: o }) => (
          <View key={o.id} style={[s.row, { backgroundColor: colors.surface }]}>
            <View style={s.top}>
              <Text numberOfLines={1} style={[s.name, { color: colors.text }]}>
                {o.operation === "OVERDRAFT_BORROWING"
                  ? "Borrowing"
                  : o.operation === "OVERDRAFT_REPAYMENT"
                    ? "Repayment"
                    : "Fuliza observation"}
              </Text>
              <Text style={[s.amount, { color: colors.liability }]}>
                {o.amount === null
                  ? "—"
                  : money(o.amount, data.account.currency)}
              </Text>
            </View>
            <View style={s.top}>
              <Text style={[s.meta, { color: colors.textMuted }]}>
                {dateLabel(o.observedAt)}
              </Text>
            </View>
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
  const data = query.data;
  if (!id || !data)
    return (
      <View style={[s.center, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: "Account details" }} />
        {id && query.isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={{ color: colors.text }}>
              {query.isError ? "Could not load account." : "Account not found."}
            </Text>
            {query.isError && (
              <Pressable onPress={() => void query.refetch()}>
                <Text style={{ color: colors.primary }}>Retry</Text>
              </Pressable>
            )}
          </>
        )}
      </View>
    );
  const refresh = () => {
    void query.refetch();
  };
  return (
    <View style={[s.flex, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: data.account.name }} />
      {query.isRefetchError && (
        <Pressable onPress={refresh} style={{ padding: 12 }}>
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
    </View>
  );
}
const s = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 12, paddingBottom: 40, flexGrow: 1 },
  header: { gap: 14, marginBottom: 12 },
  card: { padding: 18, borderRadius: 18, gap: 10 },
  balance: { fontSize: 32, fontWeight: "700", fontVariant: ["tabular-nums"] },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  recover: { padding: 8, borderRadius: 20 },
  divider: { height: StyleSheet.hairlineWidth },
  metrics: { flexDirection: "row", gap: 12 },
  metric: { flex: 1, minWidth: 0, gap: 5 },
  metricLabel: { flexDirection: "row", alignItems: "center", gap: 4 },
  metricAmount: {
    fontSize: 17,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  strip: { flexDirection: "row", gap: 4, alignItems: "center" },
  day: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: "center",
    gap: 4,
  },
  calendar: {
    width: 36,
    height: 54,
    borderWidth: 1,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { paddingHorizontal: 12, paddingVertical: 13, gap: 6 },
  name: { flex: 1, minWidth: 0, fontWeight: "600", fontSize: 15 },
  amount: {
    fontWeight: "600",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  meta: { fontSize: 12 },
  empty: { textAlign: "center", padding: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
});
