import {
  categoryIcons,
  categoryQueryKey,
  readManagedCategories,
  type ManagedCategory,
} from "@/services/categories/manage-categories";
import {
  merchantPreferencesQueryKey,
  readMerchantPreferences,
  setMerchantPreference,
  type MerchantPreference,
} from "@/services/transactions/manage-merchant-preferences";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useFocusEffect } from "expo-router";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type IconName = ComponentProps<typeof AntDesign>["name"];
const icons = new Set<string>(categoryIcons);
function Glyph({ category }: { category: ManagedCategory | null }) {
  const { colors } = useAppTheme();
  const name =
    category && icons.has(category.icon) ? (category.icon as IconName) : "tag";
  const tint =
    category && /^#[0-9a-f]{6}$/i.test(category.color)
      ? category.color
      : colors.primary;
  return (
    <View style={[s.glyph, { backgroundColor: colors.surfaceSecondary }]}>
      <AntDesign name={name} color={tint} size={19} />
    </View>
  );
}
function isActiveExpense(
  category: ManagedCategory | null,
): category is ManagedCategory {
  return !!category && !category.isArchived && category.type === "EXPENSE";
}
const match = (value: string, search: string) =>
  value.toLowerCase().includes(search.trim().toLowerCase());

export default function MerchantPreferencesScreen() {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: merchantPreferencesQueryKey,
    queryFn: readMerchantPreferences,
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
  const categoryQuery = useQuery({
    queryKey: categoryQueryKey,
    queryFn: readManagedCategories,
    networkMode: "always",
    retry: false,
    staleTime: 0,
  });
  const { refetch } = query;
  const { refetch: refetchCategories } = categoryQuery;
  useFocusEffect(
    useCallback(() => {
      void refetch();
      void refetchCategories();
    }, [refetch, refetchCategories]),
  );
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<MerchantPreference | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rows = query.data ?? [];
  const visible = useMemo(
    () =>
      rows.filter((row) =>
        match(`${row.merchant.name} ${row.category?.name ?? ""}`, search),
      ),
    [rows, search],
  );
  const available = (categoryQuery.data ?? []).filter(isActiveExpense);
  const choices = available.filter((category) =>
    match(category.name, categorySearch),
  );
  const selectionValid =
    selection !== null &&
    available.some((category) => category.id === selection);

  function open(item: MerchantPreference) {
    if (lock.current) return;
    setEditor(item);
    setSelection(isActiveExpense(item.category) ? item.category.id : null);
    setCategorySearch("");
    setError(null);
    setNotice(null);
    void refetchCategories();
  }
  function close() {
    if (!lock.current) {
      setEditor(null);
      setError(null);
    }
  }
  async function save(item: MerchantPreference, id: string | null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setMerchantPreference(item, id);
      // The write has committed. Refresh failures must not be presented as write failures
      setEditor(null);
      setNotice(id === null ? "Preference removed." : "Preference updated.");
      try {
        await client.invalidateQueries(
          { queryKey: ["merchants"] },
          { throwOnError: true },
        );
      } catch {
        setNotice(
          "Preference saved, but the list could not refresh. Pull down to retry.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save preference.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function confirmRemove(item: MerchantPreference) {
    if (lock.current) return;
    Alert.alert(
      "Remove preference?",
      `PesaFlow will stop using this learned category for ${item.merchant.name}. Existing transaction categories will not change. Other automatic categorization rules may still apply.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void save(item, null);
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[s.root, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "Merchant preferences",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <FlatList
        data={visible}
        keyExtractor={(item) => item.merchant.id}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshing={query.isRefetching}
        onRefresh={() => {
          setNotice(null);
          void refetch();
          void refetchCategories();
        }}
        ListHeaderComponent={
          <View style={s.header}>
            <View style={[s.summary, { backgroundColor: colors.surface }]}>
              <View style={s.row}>
                <View style={s.flex}>
                  <Text style={[s.count, { color: colors.primary }]}>
                    {query.data ? rows.length : "—"}
                  </Text>
                  <Text style={[s.title, { color: colors.text }]}>
                    Saved preferences
                  </Text>
                </View>
                <View
                  style={[s.heroGlyph, { backgroundColor: colors.primarySoft }]}
                >
                  <AntDesign name="tag" size={24} color={colors.primary} />
                </View>
              </View>
              <Text style={[s.meta, { color: colors.textMuted }]}>
                Automatically categorize future eligible merchant payments.
              </Text>
            </View>
            <View
              style={[
                s.search,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <AntDesign name="search" size={18} color={colors.textMuted} />
              <TextInput
                accessibilityLabel="Search merchants"
                value={search}
                onChangeText={setSearch}
                placeholder="Search merchants or categories"
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
                style={[s.searchInput, { color: colors.text }]}
              />
              {!!search && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  onPress={() => setSearch("")}
                >
                  <AntDesign name="close" size={16} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
            {!!notice && (
              <Text
                accessibilityRole="alert"
                style={[s.meta, { color: colors.textSecondary }]}
              >
                {notice}
              </Text>
            )}
            {query.isRefetchError && query.data && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void refetch()}
              >
                <Text style={{ color: colors.warning }}>
                  Could not refresh preferences. Tap to retry.
                </Text>
              </Pressable>
            )}
            {visible.length > 0 && (
              <Text style={[s.heading, { color: colors.textMuted }]}>
                LEARNED PREFERENCES · {visible.length}
              </Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit preference for ${item.merchant.name}`}
            disabled={busy}
            onPress={() => open(item)}
            style={({ pressed }) => [
              s.item,
              index === 0 && s.first,
              index === visible.length - 1 && s.last,
              {
                backgroundColor: pressed
                  ? colors.surfaceSecondary
                  : colors.surface,
                borderBottomColor: colors.border,
                borderBottomWidth:
                  index === visible.length - 1 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Glyph category={item.category} />
            <View style={s.flex}>
              <Text numberOfLines={2} style={[s.title, { color: colors.text }]}>
                {item.merchant.name}
              </Text>
              <Text
                numberOfLines={2}
                style={[
                  s.meta,
                  {
                    color: isActiveExpense(item.category)
                      ? colors.textMuted
                      : colors.warning,
                  },
                ]}
              >
                {isActiveExpense(item.category)
                  ? item.category.name
                  : "Category unavailable · update or remove"}
              </Text>
            </View>
            <AntDesign name="right" size={14} color={colors.textMuted} />
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={[s.empty, { backgroundColor: colors.surface }]}>
            {query.isPending ? (
              <ActivityIndicator color={colors.primary} />
            ) : query.isError && !query.data ? (
              <>
                <Text style={[s.title, { color: colors.text }]}>
                  Could not load preferences.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void refetch()}
                >
                  <Text style={{ color: colors.primary }}>Try again</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View
                  style={[s.heroGlyph, { backgroundColor: colors.primarySoft }]}
                >
                  <AntDesign
                    name={rows.length ? "search" : "tag"}
                    size={25}
                    color={colors.primary}
                  />
                </View>
                <Text style={[s.title, { color: colors.text }]}>
                  {rows.length
                    ? "No matching preferences"
                    : "No preferences yet"}
                </Text>
                <Text
                  style={[
                    s.meta,
                    { color: colors.textMuted, textAlign: "center" },
                  ]}
                >
                  {rows.length
                    ? "Try a different merchant or category name."
                    : "When categorizing an eligible payment, select Remember for future payments to create a preference."}
                </Text>
              </>
            )}
          </View>
        }
        ListFooterComponent={
          <Text style={[s.meta, { color: colors.textMuted, marginTop: 18 }]}>
            Changes affect future automatic categorization only. Existing
            transactions are not modified.
          </Text>
        }
      />
      <Modal
        visible={editor !== null}
        transparent
        animationType="slide"
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[s.overlay, { backgroundColor: colors.overlay }]}
        >
          <Pressable
            accessibilityLabel="Close preference editor"
            disabled={busy}
            onPress={close}
            style={s.backdrop}
          />
          <SafeAreaView
            edges={["bottom", "left", "right"]}
            style={[s.sheet, { backgroundColor: colors.surface }]}
          >
            <View style={s.sheetContent}>
              <View style={s.row}>
                <Text
                  accessibilityRole="header"
                  style={[s.sheetTitle, { color: colors.text, flex: 1 }]}
                >
                  Edit preference
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={10}
                  disabled={busy}
                  onPress={close}
                >
                  <AntDesign name="close" size={20} color={colors.textMuted} />
                </Pressable>
              </View>
              <View style={[s.current, { backgroundColor: colors.background }]}>
                <Glyph category={editor?.category ?? null} />
                <View style={s.flex}>
                  <Text style={[s.title, { color: colors.text }]}>
                    {editor?.merchant.name}
                  </Text>
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    Current: {editor?.category?.name ?? "Unavailable"}
                  </Text>
                </View>
              </View>
              <Text style={[s.title, { color: colors.text }]}>
                Default expense category
              </Text>
              <View
                style={[
                  s.search,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                  },
                ]}
              >
                <AntDesign name="search" size={16} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel="Search expense categories"
                  value={categorySearch}
                  onChangeText={setCategorySearch}
                  placeholder="Search categories"
                  placeholderTextColor={colors.textMuted}
                  editable={!busy}
                  style={[s.searchInput, { color: colors.text }]}
                />
              </View>
              {categoryQuery.isPending ? (
                <ActivityIndicator color={colors.primary} />
              ) : categoryQuery.isError && !categoryQuery.data ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void refetchCategories()}
                >
                  <Text style={{ color: colors.warning }}>
                    Could not load categories. Tap to retry.
                  </Text>
                </Pressable>
              ) : (
                <FlatList
                  style={s.choices}
                  data={choices}
                  keyExtractor={(c) => c.id}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={
                    <Text
                      style={[
                        s.meta,
                        { color: colors.textMuted, paddingVertical: 12 },
                      ]}
                    >
                      No matching active expense categories.
                    </Text>
                  }
                  renderItem={({ item }) => (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selection === item.id }}
                      disabled={busy}
                      onPress={() => setSelection(item.id)}
                      style={[
                        s.choice,
                        {
                          backgroundColor:
                            selection === item.id
                              ? colors.primarySoft
                              : colors.surface,
                        },
                      ]}
                    >
                      <Glyph category={item} />
                      <Text style={[s.title, { color: colors.text, flex: 1 }]}>
                        {item.name}
                      </Text>
                      <AntDesign
                        name={selection === item.id ? "check-circle" : "right"}
                        size={18}
                        color={
                          selection === item.id
                            ? colors.primary
                            : colors.textMuted
                        }
                      />
                    </Pressable>
                  )}
                />
              )}
              {!!error && (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.danger }}
                >
                  {error}
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={
                  busy ||
                  !selectionValid ||
                  selection === editor?.merchant.defaultCategoryId
                }
                onPress={() => {
                  if (editor && selectionValid) void save(editor, selection);
                }}
                style={[
                  s.button,
                  {
                    backgroundColor: colors.primary,
                    opacity:
                      busy ||
                      !selectionValid ||
                      selection === editor?.merchant.defaultCategoryId
                        ? 0.5
                        : 1,
                  },
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[s.title, { color: colors.onPrimary }]}>
                    Save changes
                  </Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => editor && confirmRemove(editor)}
                style={[
                  s.button,
                  { borderColor: colors.border, borderWidth: 1 },
                ]}
              >
                <Text style={[s.title, { color: colors.danger }]}>
                  Remove preference
                </Text>
              </Pressable>
              <Text style={[s.meta, { color: colors.textMuted }]}>
                Previously categorized payments stay unchanged.
              </Text>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 20, paddingBottom: 32, flexGrow: 1 },
  header: { gap: 16, marginBottom: 10 },
  summary: { borderRadius: 20, padding: 18, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  count: { fontSize: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
  title: { fontSize: 14, fontWeight: "600" },
  meta: { fontSize: 12, lineHeight: 18 },
  heading: { fontSize: 11, fontWeight: "600", letterSpacing: 0.7 },
  heroGlyph: {
    width: 50,
    height: 50,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    width: 39,
    height: 39,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 14, paddingVertical: 10 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    minHeight: 66,
  },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  empty: { borderRadius: 16, padding: 24, alignItems: "center", gap: 12 },
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: { flex: 1 },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "92%",
  },
  sheetContent: { padding: 20, gap: 12, flexShrink: 1 },
  sheetTitle: { fontSize: 22, fontWeight: "600" },
  current: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
  },
  choices: { maxHeight: 235, flexGrow: 0, flexShrink: 1 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
    borderRadius: 10,
    minHeight: 52,
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
  },
});
