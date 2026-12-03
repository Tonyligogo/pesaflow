import { AccountCalendarSheet } from "@/components/accounts/AccountCalendarSheet";
import { getDatabase } from "@/db/client";
import { accounts, categories, transactions } from "@/db/schema";
import {
  addDays,
  dayLabel,
  kenyaDay,
  periodBounds,
  periodLabel,
  type AccountPeriod,
} from "@/services/accounts/account-date-filter";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { and, desc, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Read the ledger directly. Credit facility observations are not separate
// ledger transactions; they remain available on the Fuliza details screen.
async function getActivityAccounts() {
  const { db } = await getDatabase();
  const accountRows = db
    .select({
      id: accounts.id,
      name: accounts.name,
      isArchived: accounts.isArchived,
    })
    .from(accounts)
    .all()
    .sort(
      (a, b) =>
        Number(a.isArchived) - Number(b.isArchived) ||
        a.name.localeCompare(b.name),
    );
  return accountRows;
}

const PAGE_SIZE = 20;
type ActivityCursor = { transactedAt: Date; id: string };
type ActivityFilters = {
  bounds: ReturnType<typeof periodBounds>;
  accountId: string | null;
  type: TypeFilter;
  search: string;
};

async function getActivityPage(
  filters: ActivityFilters,
  cursor: ActivityCursor | null,
) {
  const { db } = await getDatabase();
  const conditions: SQL[] = [];
  if (filters.bounds) {
    conditions.push(
      gte(transactions.transactedAt, new Date(filters.bounds.start)),
    );
    conditions.push(
      lt(transactions.transactedAt, new Date(filters.bounds.endExclusive)),
    );
  }
  if (filters.accountId)
    conditions.push(eq(transactions.accountId, filters.accountId));
  if (filters.type === "TRANSFER")
    conditions.push(eq(transactions.type, "TRANSFER"));
  if (filters.type === "CREDIT" || filters.type === "DEBIT") {
    conditions.push(eq(transactions.direction, filters.type));
  }
  // Match all search terms across the same fields as the original screen.
  // instr treats %, _ and other characters literally; interpolation binds parameters.
  const searchText = sql`lower(
    coalesce(${transactions.counterparty}, '') || ' ' ||
    coalesce(${transactions.description}, '') || ' ' ||
    coalesce(${transactions.reference}, '') || ' ' ||
    coalesce(${transactions.counterpartyIdentifier}, '') || ' ' ||
    coalesce(${transactions.paymentAccountReference}, '') || ' ' ||
    coalesce(${accounts.name}, '') || ' ' ||
    coalesce(${categories.name}, '') || ' ' ||
    replace(${transactions.operation}, '_', ' ') || ' ' ||
    replace(${transactions.type}, '_', ' ')
  )`;
  for (const term of filters.search.split(/\s+/).filter(Boolean)) {
    conditions.push(sql`instr(${searchText}, ${term}) > 0`);
  }
  if (cursor) {
    conditions.push(
      or(
        lt(transactions.transactedAt, cursor.transactedAt),
        and(
          eq(transactions.transactedAt, cursor.transactedAt),
          lt(transactions.id, cursor.id),
        ),
      )!,
    );
  }
  const rows = db
    .select({
      transaction: {
        id: transactions.id,
        counterparty: transactions.counterparty,
        description: transactions.description,
        operation: transactions.operation,
        type: transactions.type,
        direction: transactions.direction,
        amount: transactions.amount,
        currency: transactions.currency,
        transactedAt: transactions.transactedAt,
        isTimestampEstimated: transactions.isTimestampEstimated,
        needsReview: transactions.needsReview,
        isFeeKnown: transactions.isFeeKnown,
      },
      accountName: accounts.name,
      categoryName: categories.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(and(...conditions))
    .orderBy(desc(transactions.transactedAt), desc(transactions.id))
    .limit(PAGE_SIZE + 1)
    .all();
  const hasMore = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1]?.transaction;
  return {
    rows: page,
    nextCursor:
      hasMore && last
        ? { transactedAt: last.transactedAt, id: last.id }
        : undefined,
  };
}

type ActivityRow = Awaited<ReturnType<typeof getActivityPage>>["rows"][number];
type ActivitySection = { key: string; day: string; data: ActivityRow[] };
type TypeFilter = "ALL" | "CREDIT" | "DEBIT" | "TRANSFER";
const typeFilters: { value: TypeFilter; label: string }[] = [
  { value: "ALL", label: "All types" },
  { value: "CREDIT", label: "Money in" },
  { value: "DEBIT", label: "Money out" },
  { value: "TRANSFER", label: "Transfers" },
];
const moneyFormatter = new Intl.NumberFormat("en-KE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const timeFormatter = new Intl.DateTimeFormat("en-KE", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});
const label = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const transactionName = (row: ActivityRow) =>
  row.transaction.counterparty ||
  row.transaction.description ||
  label(row.transaction.operation);
const isTransfer = (row: ActivityRow) => row.transaction.type === "TRANSFER";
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

function TransactionRow({
  row,
  first,
  last,
  showCurrency,
  onPress,
}: {
  row: ActivityRow;
  first: boolean;
  last: boolean;
  showCurrency: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const t = row.transaction;
  const transfer = isTransfer(row);
  const credit = t.direction === "CREDIT";
  const amount = `${credit ? "+" : "−"}${moneyFormatter.format(t.amount / 100)}`;
  const amountColor = credit && !transfer ? colors.income : colors.text;
  const category = transfer ? "Transfer" : (row.categoryName ?? "");
  const time = `${t.isTimestampEstimated ? "~" : ""}${timeFormatter.format(t.transactedAt)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${transactionName(row)}, ${row.accountName}, ${t.currency} ${amount}, ${time}${category ? `, ${category}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.transaction,
        first && s.first,
        last && s.last,
        {
          backgroundColor: pressed ? colors.surfaceSecondary : colors.surface,
          borderBottomColor: colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View
        style={[
          s.symbol,
          {
            backgroundColor:
              credit && !transfer ? colors.incomeSoft : colors.surfaceSecondary,
          },
        ]}
      >
        <AntDesign
          name={transfer ? "swap" : credit ? "arrow-down" : "arrow-up"}
          size={18}
          color={credit && !transfer ? colors.income : colors.textMuted}
        />
      </View>
      <View style={s.rowContent}>
        <View style={s.line}>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[s.name, { color: colors.text }]}
          >
            {transactionName(row)}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
            style={[s.amount, { color: amountColor }]}
          >
            {showCurrency ? `${t.currency} ${amount}` : amount}
          </Text>
        </View>
        <View style={s.line}>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[s.meta, { color: colors.textMuted, flex: 1 }]}
          >
            {row.accountName} · {time}
          </Text>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[s.category, { color: colors.textMuted }]}
          >
            {category}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function ActivityScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const today = useToday();
  const [search, setSearch] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [period, setPeriod] = useState<AccountPeriod>({ kind: "TODAY" });
  const [type, setType] = useState<TypeFilter>("ALL");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const normalizedSearch = search.trim().toLowerCase().replace(/\s+/g, " ");
  useEffect(() => {
    if (!normalizedSearch) {
      setDebouncedSearch("");
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(normalizedSearch), 250);
    return () => clearTimeout(timer);
  }, [normalizedSearch]);
  const searchPending = normalizedSearch !== debouncedSearch;
  const accountQuery = useQuery({
    queryKey: ["transactions", "activity", "accounts"],
    queryFn: getActivityAccounts,
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
  const accountRows = accountQuery.data ?? [];
  const selectedAccount = accountId;
  useEffect(() => {
    if (
      accountQuery.data &&
      accountId &&
      !accountQuery.data.some((a) => a.id === accountId)
    ) {
      setAccountId(null);
    }
  }, [accountQuery.data, accountId]);
  const bounds = useMemo(() => periodBounds(period, today), [period, today]);
  const query = useInfiniteQuery({
    queryKey: [
      "transactions",
      "activity",
      "pages",
      bounds?.start ?? null,
      bounds?.endExclusive ?? null,
      selectedAccount,
      type,
      debouncedSearch,
    ],
    queryFn: ({ pageParam }) =>
      getActivityPage(
        { bounds, accountId: selectedAccount, type, search: debouncedSearch },
        pageParam,
      ),
    initialPageParam: null as ActivityCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    networkMode: "always",
    retry: false,
    staleTime: 0,
    gcTime: 30_000,
  });
  const { refetch } = query;
  const { refetch: refetchAccounts } = accountQuery;
  // Keep category edits and newly imported records visible on return.
  useFocusEffect(
    useCallback(() => {
      const reload = () => {
        void refetch({ cancelRefetch: false });
        void refetchAccounts({ cancelRefetch: false });
      };
      reload();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") reload();
      });
      return () => subscription.remove();
    }, [refetch, refetchAccounts]),
  );
  const { sections, count, currencies } = useMemo(() => {
    const groups = new Map<string, ActivitySection>();
    const currencies = new Set<string>();
    const seen = new Set<string>();
    let count = 0;
    for (const page of query.data?.pages ?? []) {
      for (const row of page.rows) {
        const t = row.transaction;
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        const day = kenyaDay(t.transactedAt);
        let section = groups.get(day);
        if (!section) {
          section = { key: day, day, data: [] };
          groups.set(day, section);
        }
        section.data.push(row);
        currencies.add(t.currency);
        count++;
      }
    }
    return {
      sections: Array.from(groups.values()),
      count,
      currencies: Array.from(currencies),
    };
  }, [query.data]);
  const filtered =
    !!selectedAccount ||
    period.kind !== "TODAY" ||
    type !== "ALL" ||
    !!search.trim();
  const reset = () => {
    setSearch("");
    setDebouncedSearch("");
    setAccountId(null);
    setPeriod({ kind: "TODAY" });
    setType("ALL");
  };
  async function refresh() {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchAccounts()]);
    } finally {
      refreshLock.current = false;
      setRefreshing(false);
    }
  }

  const header = (
    <View style={s.header}>
      <View style={s.heading}>
        <Text
          accessibilityRole="header"
          style={[s.title, { color: colors.text }]}
        >
          Activity
        </Text>
        <Text style={[s.subtitle, { color: colors.textMuted }]}>
          Your transaction history
        </Text>
      </View>
      <View
        style={[
          s.search,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <AntDesign name="search" size={19} color={colors.textMuted} />
        <TextInput
          accessibilityLabel="Search transactions"
          placeholder="Search transactions"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={[s.input, { color: colors.text }]}
        />
        {!!search && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={10}
            onPress={() => setSearch("")}
          >
            <AntDesign name="close" size={15} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.chips}
      >
        {[
          { id: null, name: "All accounts", isArchived: false },
          ...accountRows,
        ].map((a) => {
          const active = a.id === selectedAccount;
          return (
            <Pressable
              key={a.id ?? "all"}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setAccountId(a.id)}
              style={[
                s.chip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  s.chipText,
                  { color: active ? colors.onPrimary : colors.textSecondary },
                ]}
              >
                {a.name}
                {a.isArchived ? " (archived)" : ""}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={s.filters}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Date filter, ${periodLabel(period)}`}
          onPress={() => setCalendarOpen(true)}
          style={[s.filterButton, { backgroundColor: colors.primarySoft }]}
        >
          <AntDesign name="calendar" size={15} color={colors.primary} />
          <Text
            numberOfLines={1}
            style={[s.filterText, { color: colors.primary, flexShrink: 1 }]}
          >
            {periodLabel(period)}
          </Text>
          <AntDesign name="down" size={10} color={colors.primary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Type filter, ${typeFilters.find((f) => f.value === type)?.label}`}
          onPress={() => setTypeOpen(true)}
          style={[
            s.filterButton,
            {
              backgroundColor:
                type === "ALL" ? colors.surface : colors.primarySoft,
            },
          ]}
        >
          <AntDesign
            name="filter"
            size={15}
            color={type === "ALL" ? colors.textMuted : colors.primary}
          />
          <Text
            style={[
              s.filterText,
              { color: type === "ALL" ? colors.textSecondary : colors.primary },
            ]}
          >
            {typeFilters.find((f) => f.value === type)?.label}
          </Text>
          <AntDesign
            name="down"
            size={10}
            color={type === "ALL" ? colors.textMuted : colors.primary}
          />
        </Pressable>
      </View>
      {query.data && !searchPending && (
        <View style={s.resultLine}>
          <Text style={[s.subtitle, { color: colors.textMuted, flex: 1 }]}>
            Showing {count} {count === 1 ? "transaction" : "transactions"}
            {currencies.length === 1
              ? ` · ${currencies[0]}`
              : currencies.length > 1
                ? " · Multiple currencies"
                : ""}
          </Text>
          {filtered && (
            <Pressable accessibilityRole="button" onPress={reset} hitSlop={8}>
              <Text style={[s.link, { color: colors.primary }]}>
                Reset filters
              </Text>
            </Pressable>
          )}
        </View>
      )}
      {searchPending && (
        <Text style={[s.subtitle, { color: colors.textMuted }]}>
          Searching…
        </Text>
      )}
      {accountQuery.isError && (
        <Text style={[s.subtitle, { color: colors.warning }]}>
          Couldn't load accounts. Pull down to retry.
        </Text>
      )}
      {query.isError && query.data && !query.isFetchNextPageError && (
        <Text style={[s.subtitle, { color: colors.warning }]}>
          Couldn't refresh activity. Pull down to retry.
        </Text>
      )}
    </View>
  );

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[s.screen, { backgroundColor: colors.background }]}
    >
      <SectionList<ActivityRow, ActivitySection>
        sections={searchPending ? [] : sections}
        keyExtractor={(item) => item.transaction.id}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View style={s.sectionHeading}>
            <Text
              accessibilityRole="header"
              style={[s.sectionTitle, { color: colors.text }]}
            >
              {section.day === today
                ? "Today"
                : section.day === addDays(today, -1)
                  ? "Yesterday"
                  : dayLabel(section.day, { weekday: "long" })}
            </Text>
            <Text style={[s.subtitle, { color: colors.textMuted }]}>
              {dayLabel(section.day, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </Text>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <TransactionRow
            row={item}
            first={index === 0}
            last={index === section.data.length - 1}
            showCurrency={currencies.length > 1}
            onPress={() =>
              router.push({
                pathname: "/transaction/[id]",
                params: { id: item.transaction.id },
              })
            }
          />
        )}
        ListFooterComponent={
          query.hasNextPage && !searchPending ? (
            <View style={s.footer}>
              {query.isFetchNextPageError && (
                <Text style={[s.subtitle, { color: colors.warning }]}>
                  Couldn't load more. Try again.
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: query.isFetching }}
                disabled={query.isFetching}
                onPress={() => {
                  void query.fetchNextPage({ cancelRefetch: false });
                }}
                style={[
                  s.action,
                  {
                    backgroundColor: colors.primarySoft,
                    opacity: query.isFetching ? 0.6 : 1,
                  },
                ]}
              >
                {query.isFetchingNextPage ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={[s.link, { color: colors.primary }]}>
                    Load more
                  </Text>
                )}
              </Pressable>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          searchPending || (query.isPending && !query.data) ? (
            <View style={s.empty}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : query.isError && !query.data ? (
            <View style={[s.empty, { backgroundColor: colors.surface }]}>
              <Text style={[s.emptyTitle, { color: colors.text }]}>
                Couldn't load activity
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void refresh();
                }}
                style={[s.action, { backgroundColor: colors.primarySoft }]}
              >
                <Text style={[s.link, { color: colors.primary }]}>
                  Try again
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={[s.empty, { backgroundColor: colors.surface }]}>
              <AntDesign
                name={filtered ? "search" : "inbox"}
                size={30}
                color={colors.textMuted}
              />
              <Text style={[s.emptyTitle, { color: colors.text }]}>
                {filtered
                  ? "No matching transactions"
                  : "No transactions today"}
              </Text>
              <Text style={[s.emptyDescription, { color: colors.textMuted }]}>
                {filtered
                  ? "Try changing your search or filters."
                  : "Choose a different date to see earlier transactions, or import new messages."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={filtered ? reset : () => setPeriod({ kind: "ALL" })}
                style={[s.action, { backgroundColor: colors.primary }]}
              >
                <Text style={[s.link, { color: colors.onPrimary }]}>
                  {filtered ? "Reset filters" : "View all dates"}
                </Text>
              </Pressable>
            </View>
          )
        }
      />
      <AccountCalendarSheet
        visible={calendarOpen}
        today={today}
        value={period}
        onApply={(p) => {
          setPeriod(p);
          setCalendarOpen(false);
        }}
        onClose={() => setCalendarOpen(false)}
      />
      <Modal
        visible={typeOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTypeOpen(false)}
      >
        <View style={[s.overlay, { backgroundColor: colors.overlay }]}>
          <Pressable
            accessibilityLabel="Close transaction type filter"
            style={StyleSheet.absoluteFill}
            onPress={() => setTypeOpen(false)}
          />
          <SafeAreaView
            edges={["bottom", "left", "right"]}
            accessibilityViewIsModal
            style={[s.sheet, { backgroundColor: colors.surface }]}
          >
            <View
              style={[s.handle, { backgroundColor: colors.borderStrong }]}
            />
            <View style={s.sheetHeading}>
              <Text style={[s.emptyTitle, { color: colors.text }]}>
                Transaction type
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={12}
                onPress={() => setTypeOpen(false)}
              >
                <AntDesign name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            {typeFilters.map((f) => (
              <Pressable
                key={f.value}
                accessibilityRole="button"
                accessibilityState={{ selected: type === f.value }}
                onPress={() => {
                  setType(f.value);
                  setTypeOpen(false);
                }}
                style={[
                  s.option,
                  {
                    backgroundColor:
                      type === f.value
                        ? colors.primarySoft
                        : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={[
                    s.optionText,
                    { color: type === f.value ? colors.primary : colors.text },
                  ]}
                >
                  {f.label}
                </Text>
                {type === f.value && (
                  <AntDesign name="check" size={18} color={colors.primary} />
                )}
              </Pressable>
            ))}
            <Text style={[s.subtitle, { color: colors.textMuted }]}>
              Money in and money out include transfers between accounts.
            </Text>
          </SafeAreaView>
        </View>
      </Modal>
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
  },
  header: { gap: 14, paddingBottom: 8 },
  heading: { gap: 5 },
  title: { fontSize: 29, fontWeight: "700", letterSpacing: -1 },
  subtitle: { fontSize: 12, lineHeight: 17 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 13,
    minHeight: 48,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, minWidth: 0, fontSize: 14, paddingVertical: 12 },
  chips: { gap: 8, alignItems: "center" },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  chipText: { fontSize: 12, fontWeight: "600" },
  filters: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
    maxWidth: "100%",
  },
  filterText: { fontSize: 12, fontWeight: "500" },
  resultLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  link: { fontSize: 13, fontWeight: "600" },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 10,
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: "600" },
  transaction: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 16,
    gap: 10,
  },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  symbol: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rowContent: { flex: 1, minWidth: 0, gap: 5 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "600" },
  amount: {
    maxWidth: "48%",
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  meta: { fontSize: 11 },
  category: { fontSize: 11, maxWidth: "43%", textAlign: "right" },
  review: { fontSize: 11 },
  footer: { marginTop: 18, alignItems: "center", gap: 8 },
  empty: {
    marginTop: 16,
    padding: 26,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 145,
  },
  emptyTitle: { fontSize: 17, fontWeight: "600" },
  emptyDescription: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  action: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 18 },
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 12,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    alignSelf: "center",
    marginBottom: 5,
  },
  sheetHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  option: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionText: { fontSize: 14, fontWeight: "500" },
});
