import { getDatabase } from "@/db/client";
import { accounts } from "@/db/schema";
import { invalidateFinancialData } from "@/lib/invalidate-financial-data";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { and, eq } from "drizzle-orm";
import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

async function readAccounts() {
  const { db } = await getDatabase();
  return db
    .select()
    .from(accounts)
    .all()
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
type Account = Awaited<ReturnType<typeof readAccounts>>[number];
type Change = { name: string } | { isArchived: boolean };
const queryKey = ["accounts", "manage"] as const;
const providers: Record<
  string,
  { label: string; type: string; background: string; foreground: string }
> = {
  MPESA: {
    label: "M-Pesa",
    type: "Mobile wallet",
    background: "#353A32",
    foreground: "#F7F8EE",
  },
  MSHWARI: {
    label: "M-Shwari",
    type: "Savings",
    background: "#B8DF33",
    foreground: "#202B09",
  },
  ZIIDI: {
    label: "Ziidi",
    type: "Investment",
    background: "#445841",
    foreground: "#F6F9F0",
  },
  FULIZA: {
    label: "Fuliza",
    type: "Overdraft",
    background: "#4C4035",
    foreground: "#FFF7EA",
  },
};
const humanize = (s: string) =>
  s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const providerLabel = (a: Account) =>
  providers[a.provider]?.label ?? humanize(a.provider);

function AccountRow({
  account,
  onPress,
  disabled,
  last,
}: {
  account: Account;
  onPress: () => void;
  disabled: boolean;
  last: boolean;
}) {
  const { colors } = useAppTheme();
  const design = providers[account.provider];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${account.isArchived ? "Restore" : "Manage"} ${account.name}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: pressed ? colors.surfaceSecondary : colors.surface,
          borderBottomColor: colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View
        style={[
          s.icon,
          { backgroundColor: design?.background ?? colors.surfaceSecondary },
        ]}
      >
        <AntDesign
          name="wallet"
          size={21}
          color={design?.foreground ?? colors.primary}
        />
      </View>
      <View style={s.flexText}>
        <Text numberOfLines={1} style={[s.rowTitle, { color: colors.text }]}>
          {account.name}
        </Text>
        <Text numberOfLines={2} style={[s.meta, { color: colors.textMuted }]}>
          {providerLabel(account)} · {design?.type ?? humanize(account.type)}
          {account.isArchived ? " · Archived" : ""}
        </Text>
      </View>
      {account.isArchived ? (
        <Text style={[s.link, { color: colors.primary }]}>Restore</Text>
      ) : (
        <AntDesign name="right" size={14} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

export default function ManageAccountsScreen() {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: readAccounts,
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rows = query.data ?? [];
  const active = rows.filter((a) => !a.isArchived);
  const archived = rows.filter((a) => a.isArchived);
  const validName = name.trim().length > 0 && name.trim().length <= 60;

  function openEditor(account: Account) {
    if (lock.current) return;
    setName(account.name);
    setError(null);
    setNotice(null);
    setEditing(account);
  }
  function closeEditor() {
    if (!lock.current) {
      setEditing(null);
      setError(null);
    }
  }

  async function save(account: Account, change: Change) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { db } = await getDatabase();
      // Only change display name or archive state; never change account identity or ledger fields.
      // Guard against applying a stale action if account status changed since the row was opened
      const result = db
        .update(accounts)
        .set({ ...change, updatedAt: new Date() })
        .where(
          and(
            eq(accounts.id, account.id),
            eq(accounts.isArchived, account.isArchived),
          ),
        )
        .run();
      if (result.changes !== 1)
        throw new Error("Account changed or no longer exists.");
    } catch {
      const message = "Could not save the account. Refresh and try again.";
      if (editing?.id === account.id) setError(message);
      else Alert.alert("Unable to update account", message);
      lock.current = false;
      setBusy(false);
      void refetch();
      return;
    }
    // Persistence succeeded; a refresh failure must not be reported as a failed save.
    client.setQueryData<Account[]>(queryKey, (current) =>
      current
        ?.map((a) => (a.id === account.id ? { ...a, ...change } : a))
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        ),
    );
    setEditing(null);
    try {
      const base = await Promise.allSettled([invalidateFinancialData(client)]);
      await Promise.all([
        client.invalidateQueries(
          { queryKey: ["accounts"] },
          { throwOnError: true },
        ),
        client.invalidateQueries(
          { queryKey: ["transactions"] },
          { throwOnError: true },
        ),
      ]);
      if (base[0]?.status === "rejected") throw base[0].reason;
    } catch {
      setNotice("Account saved. Pull down to refresh the latest information.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function confirmArchive(account: Account) {
    if (lock.current) return;
    Alert.alert(
      "Archive account?",
      `Archiving ${account.name} hides it from Home and Accounts and blocks new imports involving it, including linked transfers. Existing records stay saved. Restore it before importing more transactions for this account.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: () => {
            void save(account, { isArchived: true });
          },
        },
      ],
    );
  }
  function confirmRestore(account: Account) {
    if (lock.current) return;
    Alert.alert(
      "Restore account?",
      `${account.name} will return to your active accounts. For captured messages, open Pending imports and tap Check to retry. For manual imports, retry from the original import screen. Existing account validation still applies.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          onPress: () => {
            void save(account, { isArchived: false });
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[s.screen, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "Manage accounts",
          headerShown: true,
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
        }}
      />
      {query.isPending ? (
        <View style={s.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textMuted }}>Loading accounts…</Text>
        </View>
      ) : query.isError && !query.data ? (
        <View style={s.center}>
          <Text style={{ color: colors.text }}>Could not load accounts.</Text>
          <Pressable accessibilityRole="button" onPress={() => void refetch()}>
            <Text style={[s.link, { color: colors.primary }]}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void refetch()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View style={s.heading}>
            <Text style={[s.title, { color: colors.text }]}>Your accounts</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh accounts"
              disabled={busy || query.isFetching}
              onPress={() => void refetch()}
              style={[s.refresh, { backgroundColor: colors.surfaceSecondary }]}
            >
              {query.isFetching ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <AntDesign name="reload" size={18} color={colors.primary} />
              )}
            </Pressable>
          </View>
          <Text style={[s.description, { color: colors.textMuted }]}>
            Rename, archive or restore your financial accounts.
          </Text>
          {(notice || query.isRefetchError) && (
            <Text
              accessibilityLiveRegion="polite"
              style={[s.description, { color: colors.warning }]}
            >
              {notice ?? "Couldn't refresh accounts. Tap refresh to try again."}
            </Text>
          )}
          {rows.length === 0 ? (
            <View style={[s.empty, { backgroundColor: colors.surface }]}>
              <View
                style={[s.emptyIcon, { backgroundColor: colors.primarySoft }]}
              >
                <AntDesign name="wallet" size={28} color={colors.primary} />
              </View>
              <Text style={[s.rowTitle, { color: colors.text }]}>
                No accounts yet
              </Text>
              <Text
                style={[
                  s.description,
                  { color: colors.textMuted, textAlign: "center" },
                ]}
              >
                Accounts appear automatically when you import supported
                transactions.
              </Text>
            </View>
          ) : (
            <>
              <View style={s.group}>
                <Text style={[s.sectionTitle, { color: colors.textMuted }]}>
                  ACTIVE ACCOUNTS · {active.length}
                </Text>
                {active.length ? (
                  <View
                    style={[s.groupCard, { backgroundColor: colors.surface }]}
                  >
                    {active.map((a, i) => (
                      <AccountRow
                        key={a.id}
                        account={a}
                        disabled={busy}
                        last={i === active.length - 1}
                        onPress={() => openEditor(a)}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={[s.description, { color: colors.textMuted }]}>
                    No active accounts. Restore an account below.
                  </Text>
                )}
              </View>
              {archived.length > 0 && (
                <View style={s.group}>
                  <Text style={[s.sectionTitle, { color: colors.textMuted }]}>
                    ARCHIVED ACCOUNTS · {archived.length}
                  </Text>
                  <View
                    style={[s.groupCard, { backgroundColor: colors.surface }]}
                  >
                    {archived.map((a, i) => (
                      <AccountRow
                        key={a.id}
                        account={a}
                        disabled={busy}
                        last={i === archived.length - 1}
                        onPress={() => confirmRestore(a)}
                      />
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
          <View style={s.note}>
            <AntDesign name="info-circle" size={17} color={colors.textMuted} />
            <Text style={[s.description, { color: colors.textMuted, flex: 1 }]}>
              Archiving keeps your transaction history but blocks further
              imports for that account until it is restored.
            </Text>
          </View>
        </ScrollView>
      )}
      <Modal
        visible={!!editing}
        transparent
        animationType="slide"
        onRequestClose={closeEditor}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[s.overlay, { backgroundColor: colors.overlay }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close account editor"
            style={{ flex: 1 }}
            onPress={closeEditor}
            disabled={busy}
          />
          <SafeAreaView
            edges={["bottom", "left", "right"]}
            style={[s.sheet, { backgroundColor: colors.surface }]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              contentContainerStyle={s.sheetContent}
            >
              <View style={s.heading}>
                <Text style={[s.title, { color: colors.text }]}>
                  Edit account
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  disabled={busy}
                  onPress={closeEditor}
                  hitSlop={10}
                >
                  <AntDesign name="close" size={21} color={colors.textMuted} />
                </Pressable>
              </View>
              {editing && (
                <>
                  <Text style={[s.description, { color: colors.textMuted }]}>
                    {providerLabel(editing)} · {humanize(editing.type)} ·{" "}
                    {editing.currency}
                  </Text>
                  <Text style={[s.rowTitle, { color: colors.text }]}>
                    Account name
                  </Text>
                  <TextInput
                    accessibilityLabel="Account name"
                    value={name}
                    onChangeText={setName}
                    editable={!busy}
                    maxLength={60}
                    autoCorrect={false}
                    placeholder="Account name"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      s.input,
                      {
                        color: colors.text,
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  />
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    Only the display name changes. Your transaction history and
                    provider stay the same.
                  </Text>
                  {!!error && (
                    <Text
                      accessibilityLiveRegion="polite"
                      style={{ color: colors.danger }}
                    >
                      {error}
                    </Text>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    disabled={
                      busy || !validName || name.trim() === editing.name
                    }
                    onPress={() => void save(editing, { name: name.trim() })}
                    style={[
                      s.button,
                      {
                        backgroundColor:
                          busy || !validName || name.trim() === editing.name
                            ? colors.disabled
                            : colors.primary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        s.link,
                        {
                          color:
                            busy || !validName || name.trim() === editing.name
                              ? colors.disabledText
                              : colors.onPrimary,
                        },
                      ]}
                    >
                      {busy ? "Saving…" : "Save changes"}
                    </Text>
                  </Pressable>
                  <View
                    style={{
                      height: StyleSheet.hairlineWidth,
                      backgroundColor: colors.border,
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => confirmArchive(editing)}
                    style={[s.archive, { backgroundColor: colors.background }]}
                  >
                    <AntDesign name="inbox" size={19} color={colors.danger} />
                    <Text style={[s.link, { color: colors.danger }]}>
                      Archive account
                    </Text>
                  </Pressable>
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 28, gap: 16 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.7 },
  description: { fontSize: 13, lineHeight: 20 },
  refresh: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  group: { gap: 10, marginTop: 8 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.6,
    marginLeft: 3,
  },
  groupCard: { borderRadius: 18, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    minHeight: 72,
  },
  icon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  flexText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 15, fontWeight: "600" },
  meta: { fontSize: 12, lineHeight: 18 },
  link: { fontSize: 14, fontWeight: "600" },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 4 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  empty: { borderRadius: 20, alignItems: "center", padding: 28, gap: 12 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: "85%",
  },
  sheetContent: { padding: 20, paddingBottom: 24, gap: 14 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  button: {
    minHeight: 48,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  archive: {
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    gap: 9,
    padding: 12,
  },
});
