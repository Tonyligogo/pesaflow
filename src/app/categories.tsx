import { invalidateFinancialData } from "@/lib/invalidate-financial-data";
import {
  DEFAULT_CATEGORY_COLOR,
  DEFAULT_CATEGORY_ICON,
  categoryColors,
  categoryIcons,
  categoryQueryKey,
  createManagedCategory,
  editManagedCategory,
  readManagedCategories,
  setCategoryArchived,
  type CategoryDraft,
  type ManagedCategory,
  type ManagedCategoryType,
} from "@/services/categories/manage-categories";
import { useAppTheme } from "@/theme/provider";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type ComponentProps } from "react";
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

type IconName = ComponentProps<typeof AntDesign>["name"];
const iconNames: Record<string, IconName> = Object.fromEntries(
  categoryIcons.map((name) => [name, name as IconName]),
);
function CategoryGlyph({
  icon,
  color,
}: {
  icon: string | null;
  color: string | null;
}) {
  const { colors } = useAppTheme();
  const tint = color && /^#[0-9a-f]{6}$/i.test(color) ? color : colors.primary;
  return (
    <View style={[s.glyph, { backgroundColor: colors.surfaceSecondary }]}>
      <AntDesign name={iconNames[icon ?? ""] ?? "tag"} size={19} color={tint} />
    </View>
  );
}
function CategoryRow({
  item,
  last,
  disabled,
  onPress,
}: {
  item: ManagedCategory;
  last: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.isArchived ? "Restore" : "Edit"} ${item.name}`}
      disabled={disabled || (item.isSystem && item.isArchived)}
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
      <CategoryGlyph icon={item.icon} color={item.color} />
      <View style={s.flex}>
        <Text style={[s.rowTitle, { color: colors.text }]}>{item.name}</Text>
        {item.isArchived && (
          <Text style={[s.meta, { color: colors.textMuted }]}>Archived</Text>
        )}
      </View>
      {item.isArchived ? (
        <Text style={[s.link, { color: colors.primary }]}>
          {item.isSystem ? "System" : "Restore"}
        </Text>
      ) : (
        <AntDesign name="right" size={14} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

type Editor =
  | { mode: "create"; type: ManagedCategoryType }
  | { mode: "edit"; item: ManagedCategory };
export default function CategoriesScreen() {
  const { colors } = useAppTheme();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: categoryQueryKey,
    queryFn: readManagedCategories,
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
  const [type, setType] = useState<ManagedCategoryType>("EXPENSE");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [draft, setDraft] = useState<CategoryDraft>({
    name: "",
    icon: DEFAULT_CATEGORY_ICON,
    color: DEFAULT_CATEGORY_COLOR,
  });
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rows = (query.data ?? []).filter((c) => c.type === type);
  const groups = [
    {
      title: "Default categories",
      rows: rows.filter((c) => c.isSystem && !c.isArchived),
    },
    {
      title: "Custom categories",
      rows: rows.filter((c) => !c.isSystem && !c.isArchived),
    },
    { title: "Archived categories", rows: rows.filter((c) => c.isArchived) },
  ];
  const system = editor?.mode === "edit" && editor.item.isSystem;
  function create() {
    if (lock.current) return;
    setDraft({
      name: "",
      icon: DEFAULT_CATEGORY_ICON,
      color: DEFAULT_CATEGORY_COLOR,
    });
    setError(null);
    setEditor({ mode: "create", type });
  }
  function open(item: ManagedCategory) {
    if (lock.current) return;
    setDraft({ name: item.name, icon: item.icon, color: item.color });
    setError(null);
    setEditor({ mode: "edit", item });
  }
  function close() {
    if (!lock.current) {
      setEditor(null);
      setError(null);
    }
  }
  async function commit(action: () => Promise<unknown>, inEditor: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      const message =
        e instanceof Error &&
        /^(Enter a category|A category|Choose a supported|Category changed)/.test(
          e.message,
        )
          ? e.message
          : "Could not save category. Please try again.";
      if (inEditor) setError(message);
      else Alert.alert("Unable to update category", message);
      lock.current = false;
      setBusy(false);
      void refetch();
      return;
    }
    setEditor(null);
    try {
      // Refresh even if an existing query key is outside the categories prefix
      await Promise.all([
        invalidateFinancialData(client),
        client.invalidateQueries(
          { queryKey: ["categories"] },
          { throwOnError: true },
        ),
        client.invalidateQueries(
          { queryKey: ["merchants"] },
          { throwOnError: true },
        ),
        client.invalidateQueries(
          { queryKey: ["transactions"] },
          { throwOnError: true },
        ),
      ]);
    } catch {
      setNotice("Category saved. Pull down to refresh.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function save() {
    if (!editor) return;
    const selected = editor;
    const value = { ...draft };
    void commit(
      () =>
        selected.mode === "create"
          ? createManagedCategory(selected.type, value)
          : editManagedCategory(selected.item, value),
      true,
    );
  }
  function confirmArchive(item: ManagedCategory) {
    Alert.alert(
      "Archive category?",
      `Existing transactions keep ${item.name}. It will no longer be available for new assignments. Any learned merchant defaults using it will be cleared; restoring the category will not restore those rules.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: () =>
            void commit(() => setCategoryArchived(item, true), true),
        },
      ],
    );
  }
  function confirmRestore(item: ManagedCategory) {
    Alert.alert(
      "Restore category?",
      `${item.name} will be available for new assignments again.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          onPress: () =>
            void commit(() => setCategoryArchived(item, false), false),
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
          title: "Categories",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create category"
              hitSlop={10}
              disabled={busy || query.isPending || !query.data}
              onPress={create}
            >
              <AntDesign name="plus" size={22} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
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
        <Text style={[s.subtitle, { color: colors.textMuted }]}>
          Organize how you track your money.
        </Text>
        <View style={[s.segment, { backgroundColor: colors.surface }]}>
          {(["EXPENSE", "INCOME"] as const).map((t) => (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected: t === type }}
              disabled={busy}
              onPress={() => setType(t)}
              style={[
                s.segmentItem,
                {
                  backgroundColor: t === type ? colors.primary : "transparent",
                },
              ]}
            >
              <Text
                style={[
                  s.link,
                  { color: t === type ? colors.onPrimary : colors.textMuted },
                ]}
              >
                {t === "EXPENSE" ? "Expenses" : "Income"}
              </Text>
            </Pressable>
          ))}
        </View>
        {query.isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : query.isError && !query.data ? (
          <View
            style={[
              s.groupCard,
              { backgroundColor: colors.surface, padding: 18, gap: 12 },
            ]}
          >
            <Text style={{ color: colors.text }}>
              Could not load categories.
            </Text>
            <Pressable onPress={() => void refetch()}>
              <Text style={{ color: colors.primary }}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {(notice || query.isRefetchError) && (
              <Text style={{ color: colors.warning }}>
                {notice ?? "Could not refresh categories. Pull down to retry."}
              </Text>
            )}
            {groups
              .filter(
                (g) => g.rows.length > 0 || g.title === "Custom categories",
              )
              .map((group) => (
                <View key={group.title} style={s.group}>
                  <Text
                    accessibilityRole="header"
                    style={[s.heading, { color: colors.textMuted }]}
                  >
                    {group.title.toUpperCase()} · {group.rows.length}
                  </Text>
                  <View
                    style={[s.groupCard, { backgroundColor: colors.surface }]}
                  >
                    {group.rows.length ? (
                      group.rows.map((item, i) => (
                        <CategoryRow
                          key={item.id}
                          item={item}
                          last={i === group.rows.length - 1}
                          disabled={busy}
                          onPress={() =>
                            item.isArchived ? confirmRestore(item) : open(item)
                          }
                        />
                      ))
                    ) : (
                      <Text
                        style={[
                          s.meta,
                          { color: colors.textMuted, padding: 16 },
                        ]}
                      >
                        No custom categories yet.
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={create}
              style={[s.outline, { borderColor: colors.borderStrong }]}
            >
              <AntDesign name="plus" size={16} color={colors.primary} />
              <Text style={[s.link, { color: colors.primary }]}>
                Create category
              </Text>
            </Pressable>
            <Text style={[s.meta, { color: colors.textMuted }]}>
              Default category names and archive status are protected. Archived
              custom categories remain on previous transactions.
            </Text>
          </>
        )}
      </ScrollView>
      <Modal
        visible={editor !== null}
        transparent
        animationType="slide"
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[s.modal, { backgroundColor: colors.overlay }]}
        >
          <Pressable
            accessibilityLabel="Close editor"
            disabled={busy}
            onPress={close}
            style={s.flex}
          />
          <SafeAreaView
            edges={["bottom", "left", "right"]}
            style={[s.sheet, { backgroundColor: colors.surface }]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.sheetContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={s.sheetHeader}>
                <Text
                  accessibilityRole="header"
                  style={[s.title, { color: colors.text }]}
                >
                  {editor?.mode === "edit"
                    ? "Edit category"
                    : "Create category"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  disabled={busy}
                  onPress={close}
                  hitSlop={10}
                >
                  <AntDesign name="close" size={20} color={colors.textMuted} />
                </Pressable>
              </View>
              <View style={s.preview}>
                <CategoryGlyph icon={draft.icon} color={draft.color} />
                <View style={s.flex}>
                  <Text style={[s.rowTitle, { color: colors.text }]}>
                    {draft.name.trim() || "New category"}
                  </Text>
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    {(editor?.mode === "edit"
                      ? editor.item.type
                      : editor?.type) === "INCOME"
                      ? "Income"
                      : "Expense"}
                    {system ? " · Default category" : ""}
                  </Text>
                </View>
              </View>
              <Text style={[s.link, { color: colors.text }]}>Name</Text>
              <TextInput
                accessibilityLabel="Category name"
                value={draft.name}
                onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
                editable={!system && !busy}
                maxLength={60}
                placeholder="e.g. Subscriptions"
                placeholderTextColor={colors.textMuted}
                style={[
                  s.input,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: system ? colors.textMuted : colors.text,
                  },
                ]}
              />
              {system && (
                <Text style={[s.meta, { color: colors.textMuted }]}>
                  Default category names cannot be changed.
                </Text>
              )}
              <View style={s.sheetHeader}>
                <Text style={[s.link, { color: colors.text }]}>Icon</Text>
                <Pressable
                  disabled={busy}
                  onPress={() =>
                    setDraft((d) => ({ ...d, icon: DEFAULT_CATEGORY_ICON }))
                  }
                >
                  <Text style={[s.meta, { color: colors.primary }]}>
                    Default
                  </Text>
                </Pressable>
              </View>
              <View style={s.choices}>
                {categoryIcons.map((icon) => (
                  <Pressable
                    key={icon}
                    accessibilityRole="button"
                    accessibilityLabel={icon}
                    accessibilityState={{ selected: draft.icon === icon }}
                    disabled={busy}
                    onPress={() => setDraft((d) => ({ ...d, icon }))}
                    style={[
                      s.option,
                      {
                        backgroundColor: colors.surfaceSecondary,
                        borderColor:
                          draft.icon === icon ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <AntDesign
                      name={iconNames[icon]}
                      size={19}
                      color={
                        draft.icon === icon ? colors.primary : colors.textMuted
                      }
                    />
                  </Pressable>
                ))}
              </View>
              <View style={s.sheetHeader}>
                <Text style={[s.link, { color: colors.text }]}>Color</Text>
                <Pressable
                  disabled={busy}
                  onPress={() =>
                    setDraft((d) => ({ ...d, color: DEFAULT_CATEGORY_COLOR }))
                  }
                >
                  <Text style={[s.meta, { color: colors.primary }]}>
                    Default
                  </Text>
                </Pressable>
              </View>
              <View style={s.choices}>
                {categoryColors.map((color) => (
                  <Pressable
                    key={color}
                    accessibilityRole="button"
                    accessibilityLabel={`Color ${color}`}
                    accessibilityState={{ selected: draft.color === color }}
                    disabled={busy}
                    onPress={() => setDraft((d) => ({ ...d, color }))}
                    style={[
                      s.swatch,
                      {
                        borderColor:
                          draft.color === color ? colors.text : colors.border,
                      },
                    ]}
                  >
                    <View style={[s.swatchInner, { backgroundColor: color }]}>
                      {draft.color === color && (
                        <AntDesign name="check" size={16} color="#20271A" />
                      )}
                    </View>
                  </Pressable>
                ))}
              </View>
              {error && (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.danger }}
                >
                  {error}
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={busy || !draft.name.trim()}
                onPress={save}
                style={[
                  s.primary,
                  {
                    backgroundColor: colors.primary,
                    opacity: busy || !draft.name.trim() ? 0.55 : 1,
                  },
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[s.link, { color: colors.onPrimary }]}>
                    {editor?.mode === "create"
                      ? "Create category"
                      : "Save changes"}
                  </Text>
                )}
              </Pressable>
              {editor?.mode === "edit" && !editor.item.isSystem && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => confirmArchive(editor.item)}
                  style={[s.outline, { borderColor: colors.border }]}
                >
                  <AntDesign name="inbox" size={17} color={colors.danger} />
                  <Text style={[s.link, { color: colors.danger }]}>
                    Archive category
                  </Text>
                </Pressable>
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
  flex: { flex: 1, minWidth: 0 },
  content: { padding: 20, paddingBottom: 32, gap: 22 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  segment: { flexDirection: "row", borderRadius: 14, padding: 4, gap: 4 },
  segmentItem: {
    flex: 1,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 12,
  },
  group: { gap: 9 },
  heading: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.7,
    marginLeft: 3,
  },
  groupCard: { borderRadius: 17, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
    minHeight: 64,
  },
  rowTitle: { fontSize: 15, fontWeight: "600" },
  meta: { fontSize: 12, lineHeight: 18 },
  link: { fontSize: 14, fontWeight: "600" },
  glyph: {
    width: 39,
    height: 39,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  outline: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 13,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  modal: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    maxHeight: "90%",
  },
  sheetContent: { padding: 20, gap: 15 },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { fontSize: 22, fontWeight: "600" },
  preview: { flexDirection: "row", alignItems: "center", gap: 12 },
  input: { borderWidth: 1, borderRadius: 12, padding: 13, fontSize: 16 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchInner: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: {
    minHeight: 49,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
});
