import { useEffect, useRef, useState } from "react";

import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { eq } from "drizzle-orm";

import { useQuery } from "@tanstack/react-query";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AntDesign } from "@react-native-vector-icons/ant-design";
import { getDatabase } from "../../db/client";
import { categories, type Transaction } from "../../db/schema";

import {
  CategoryAssignmentError,
  getAssignableCategoryType,
  normalizeCategoryName,
  type CategorySelection,
} from "../../services/transactions/assign-category";

import { useAssignCategory } from "../../hooks/useAssignCategory";

import { canRememberMerchantCategory } from "@/services/transactions/merchant-preference-policy";
import { useAppTheme } from "../../theme/provider";

interface CategorySheetProps {
  visible: boolean;
  transaction: Transaction;
  onClose: () => void;
}

export function CategorySheet({
  visible,
  transaction,
  onClose,
}: CategorySheetProps) {
  const { colors } = useAppTheme();

  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState("");

  const [error, setError] = useState<string | null>(null);

  const [rememberForFuture, setRememberForFuture] = useState(false);

  const [applyToUncategorized, setApplyToUncategorized] = useState(false);

  const merchantEligible = canRememberMerchantCategory(transaction);

  const savingRef = useRef(false);

  const mutation = useAssignCategory();

  const categoryType = getAssignableCategoryType(transaction);

  const categoryQuery = useQuery({
    queryKey: ["categories", categoryType],

    queryFn: async () => {
      if (!categoryType) return [];

      const { db } = await getDatabase();

      return db
        .select()
        .from(categories)
        .where(eq(categories.type, categoryType))
        .all();
    },

    enabled: visible && categoryType !== null,

    networkMode: "always",
    retry: false,
  });

  useEffect(() => {
    if (!visible) {
      setSearch("");
      setError(null);
      setRememberForFuture(false);
      setApplyToUncategorized(false);
    }
  }, [visible]);

  useEffect(() => {
    setRememberForFuture(false);
    setApplyToUncategorized(false);
  }, [transaction.id]);

  const normalizedSearch = normalizeCategoryName(search);

  const searchTerm = normalizedSearch.toLowerCase();

  const allCategories = categoryQuery.data ?? [];

  const filteredCategories = allCategories
    .filter(
      (category) =>
        !category.isArchived &&
        category.name.toLowerCase().includes(searchTerm),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const exactMatch = allCategories.find(
    (category) =>
      normalizeCategoryName(category.name).toLowerCase() === searchTerm,
  );

  const canCreate =
    categoryQuery.isSuccess &&
    normalizedSearch.length > 0 &&
    normalizedSearch.length <= 60 &&
    !exactMatch;

  function handleClose() {
    if (savingRef.current) return;

    onClose();
  }

  async function handleSelect(selection: CategorySelection) {
    if (savingRef.current || !categoryType) {
      return;
    }

    savingRef.current = true;

    setError(null);

    try {
      await mutation.mutateAsync({
        transactionId: transaction.id,
        selection,

        rememberForFuture: merchantEligible && rememberForFuture,

        applyToUncategorized: merchantEligible && applyToUncategorized,
      });

      onClose();
    } catch (error) {
      setError(
        error instanceof CategoryAssignmentError
          ? error.message
          : "Could not assign the category. Please try again.",
      );
    } finally {
      savingRef.current = false;
    }
  }

  if (!categoryType) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
      >
        {/* Dismiss by tapping outside the sheet */}
        <Pressable
          accessibilityLabel="Close category selector"
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          disabled={mutation.isPending}
        />

        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,

              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          {/* Sheet handle */}
          <View
            style={[
              styles.handle,
              {
                backgroundColor: colors.borderStrong,
              },
            ]}
          />

          {/* Header */}
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>
              Select category
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={handleClose}
              disabled={mutation.isPending}
              hitSlop={12}
            >
              <AntDesign name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* Search */}
          <View
            style={[
              styles.searchContainer,
              {
                backgroundColor: colors.surfaceSecondary,

                borderColor: colors.border,
              },
            ]}
          >
            <AntDesign name="search" size={20} color={colors.textMuted} />

            <TextInput
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setError(null);
              }}
              editable={!mutation.isPending}
              placeholder="Search or create a category"
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              autoCorrect={false}
              maxLength={60}
              returnKeyType="search"
              style={[styles.searchInput, { color: colors.text }]}
            />

            {search.length > 0 && (
              <Pressable
                accessibilityLabel="Clear search"
                disabled={mutation.isPending}
                onPress={() => setSearch("")}
              >
                <AntDesign name="close" size={18} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          {merchantEligible && (
            <View style={{ gap: 8 }}>
              <View style={styles.preferenceRow}>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 13,
                    color: colors.text,
                  }}
                >
                  Remember for future payments
                </Text>

                <Switch
                  value={rememberForFuture}
                  onValueChange={setRememberForFuture}
                  disabled={mutation.isPending}
                  trackColor={{
                    false: colors.borderStrong,
                    true: colors.primary,
                  }}
                  accessibilityLabel="Remember category for future payments from this merchant"
                />
              </View>

              <View style={styles.preferenceRow}>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 13,
                    color: colors.text,
                  }}
                >
                  Apply to other uncategorized payments
                </Text>

                <Switch
                  value={applyToUncategorized}
                  onValueChange={setApplyToUncategorized}
                  disabled={mutation.isPending}
                  trackColor={{
                    false: colors.borderStrong,
                    true: colors.primary,
                  }}
                  accessibilityLabel="Categorize other uncategorized payments from this merchant"
                />
              </View>
            </View>
          )}

          {/* Create category directly from search */}
          {canCreate && (
            <Pressable
              accessibilityRole="button"
              disabled={mutation.isPending}
              onPress={() => {
                void handleSelect({
                  kind: "NEW",
                  name: normalizedSearch,
                });
              }}
              style={[
                styles.createButton,
                {
                  backgroundColor: colors.primarySoft,
                },
              ]}
            >
              <AntDesign name="plus" size={22} color={colors.primary} />

              <Text style={[styles.createText, { color: colors.primary }]}>
                Create "{normalizedSearch}"
              </Text>
            </Pressable>
          )}

          {exactMatch?.isArchived && (
            <Text style={{ color: colors.warning }}>
              A category with this name has been archived.
            </Text>
          )}

          {/* Loading state */}
          {categoryQuery.isPending && (
            <ActivityIndicator color={colors.primary} style={styles.loader} />
          )}

          {/* Error state */}
          {categoryQuery.isError && (
            <Pressable
              onPress={() => {
                void categoryQuery.refetch();
              }}
              style={styles.loader}
            >
              <Text style={{ color: colors.danger }}>
                Could not load categories.
              </Text>

              <Text style={{ color: colors.primary }}>Tap to retry</Text>
            </Pressable>
          )}

          {/* Categories */}
          {categoryQuery.isSuccess && (
            <FlatList
              data={filteredCategories}
              keyExtractor={(category) => category.id}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingBottom: 12,
              }}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No matching categories.
                </Text>
              }
              renderItem={({ item }) => {
                const selected = transaction.categoryId === item.id;

                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: selected,
                      disabled: mutation.isPending,
                    }}
                    disabled={mutation.isPending}
                    onPress={() => {
                      void handleSelect({
                        kind: "EXISTING",
                        categoryId: item.id,
                      });
                    }}
                    style={[
                      styles.categoryRow,
                      {
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surface,
                      },
                    ]}
                  >
                    <AntDesign
                      name="tag"
                      size={20}
                      color={selected ? colors.primary : colors.textSecondary}
                    />

                    <Text
                      style={[
                        styles.categoryName,
                        {
                          color: selected ? colors.primary : colors.text,

                          fontWeight: selected ? "600" : "400",
                        },
                      ]}
                    >
                      {item.name}
                    </Text>

                    {selected && (
                      <AntDesign
                        name="check"
                        size={20}
                        color={colors.primary}
                      />
                    )}
                  </Pressable>
                );
              }}
              ItemSeparatorComponent={() => (
                <View
                  style={{
                    height: StyleSheet.hairlineWidth,
                    backgroundColor: colors.border,
                  }}
                />
              )}
            />
          )}

          {mutation.isPending && (
            <View style={styles.saving}>
              <ActivityIndicator color={colors.primary} />

              <Text style={{ color: colors.textMuted }}>
                Assigning category...
              </Text>
            </View>
          )}

          {error && <Text style={{ color: colors.danger }}>{error}</Text>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },

  sheet: {
    height: "75%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
  },

  handle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    alignSelf: "center",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  title: {
    fontSize: 20,
    fontWeight: "600",
  },

  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },

  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 12,
  },

  createButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 10,
    padding: 14,
  },

  createText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
  },

  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 16,
    borderRadius: 8,
  },

  preferenceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  categoryName: {
    flex: 1,
    fontSize: 15,
  },

  emptyText: {
    textAlign: "center",
    paddingVertical: 24,
  },

  loader: {
    alignItems: "center",
    paddingVertical: 20,
    gap: 8,
  },

  saving: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
});
