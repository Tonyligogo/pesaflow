import AntDesign from "@react-native-vector-icons/ant-design";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getDatabase } from "../../db/client";
import type { LatestAccountMessage } from "../../db/queries/latest-account-message";
import { useLatestAccountMessage } from "../../hooks/useLatestAccountMessage";
import { invalidateFinancialData } from "../../lib/invalidate-financial-data";
import { parseTransactionMessage } from "../../parsers";
import { importTransactionMessage } from "../../services/ingestion/import";
import { useAppTheme } from "../../theme/provider";
interface Props {
  visible: boolean;
  accountId: string;
  active: boolean;
  onClose: () => void;
}
const money = (t: LatestAccountMessage) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: t.currency,
    currencyDisplay: "code",
  }).format(t.amount / 100);
const date = (d: Date) =>
  new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi",
  }).format(d);
export function BalanceRecoverySheet({
  visible,
  accountId,
  active,
  onClose,
}: Props) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const messageQuery = useLatestAccountMessage(accountId, active && visible);
  const lastMessage = messageQuery.data;
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    ok: boolean;
  } | null>(null);
  const guard = useRef(false);
  useEffect(() => {
    if (!visible) {
      setContent("");
      setFeedback(null);
    }
  }, [visible]);
  function close() {
    if (!guard.current) onClose();
  }
  async function save() {
    if (guard.current || !content.trim()) return;
    guard.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const message = {
        content: content.trim(),
        source: "PASTED_MESSAGE" as const,
      };
      const parsed = parseTransactionMessage(message, "MPESA");
      if (!parsed.success) {
        setFeedback({ message: parsed.message, ok: false });
        return;
      }
      if (
        parsed.transaction.provider !== "MPESA" ||
        parsed.transaction.creditFacility ||
        parsed.transaction.balanceAfter === null
      ) {
        setFeedback({
          message:
            "Paste an M-Pesa transaction confirmation containing the wallet balance.",
          ok: false,
        });
        return;
      }
      const { db } = await getDatabase();
      const result = await importTransactionMessage(db, {
        message,
        options: { provider: "MPESA", accountId, allowAccountCreation: true },
      });
      if (result.status === "IMPORTED") {
        setContent("");
        setFeedback({
          message: "Transaction imported.",
          ok: true,
        });
        // Successful persistence must not be reported as a failure if a refresh fails.
        try {
          await invalidateFinancialData(qc);
        } catch {
          /* user can pull to refresh */
        }
      } else if (result.status === "DUPLICATE") {
        setContent("");
        setFeedback({
          message: "Already recorded. No changes made.",
          ok: true,
        });
        try {
          await invalidateFinancialData(qc);
        } catch {}
      } else {
        setFeedback({ message: result.message, ok: false });
      }
    } catch {
      setFeedback({
        message: "Could not process the message. Please try again.",
        ok: false,
      });
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[s.overlay, { backgroundColor: colors.overlay }]}
      >
        <Pressable
          accessibilityLabel="Close balance update"
          style={StyleSheet.absoluteFill}
          onPress={close}
          disabled={busy}
        />
        <View
          accessibilityViewIsModal
          style={[
            s.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[s.handle, { backgroundColor: colors.borderStrong }]} />
          <View style={s.row}>
            <Text style={[s.title, { color: colors.text }]}>
              Update balance
            </Text>
            <Pressable
              accessibilityLabel="Close"
              onPress={close}
              disabled={busy}
              hitSlop={12}
            >
              <AntDesign name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14 }}
          >
            <View
              style={[s.last, { backgroundColor: colors.surfaceSecondary }]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Last recorded message · summary
              </Text>
              {messageQuery.isPending ? (
                <ActivityIndicator color={colors.primary} accessibilityLabel="Loading latest message" />
              ) : lastMessage ? (
                <>
                  <View style={s.row}>
                    <Text
                      numberOfLines={1}
                      style={{ color: colors.text, flex: 1, fontWeight: "600" }}
                    >
                      {lastMessage.counterparty ||
                        lastMessage.description ||
                        "M-Pesa transaction"}
                    </Text>
                    <Text
                      style={{
                        color:
                          lastMessage.direction === "CREDIT"
                            ? colors.income
                            : colors.expense,
                        fontWeight: "600",
                      }}
                    >
                      {lastMessage.direction === "CREDIT" ? "+" : "−"}
                      {money(lastMessage)}
                    </Text>
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {date(lastMessage.transactedAt)}
                    {lastMessage.reference ? ` · ${lastMessage.reference}` : ""}
                  </Text>
                </>
              ) : messageQuery.isError ? (
                <Pressable accessibilityRole="button" disabled={!active || !visible || messageQuery.isFetching}
                  onPress={() => { void messageQuery.refetch({ cancelRefetch: false }); }}>
                  <Text style={{ color: colors.primary }}>Could not load latest message. Tap to retry.</Text>
                </Pressable>
              ) : (
                <Text style={{ color: colors.textSecondary }}>No saved message transaction.</Text>
              )}
            </View>
            <Text style={{ color: colors.text, fontWeight: "500" }}>
              Paste a newer M-Pesa confirmation
            </Text>
            <TextInput
              accessibilityLabel="M-Pesa message"
              multiline
              value={content}
              editable={!busy}
              maxLength={8192}
              onChangeText={(v) => {
                setContent(v);
                setFeedback(null);
              }}
              placeholder="Paste message here…"
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              style={[
                s.input,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            />
            {feedback && (
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: feedback.ok ? colors.success : colors.danger }}
              >
                {feedback.message}
              </Text>
            )}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            disabled={busy || !content.trim()}
            onPress={() => void save()}
            style={[
              s.button,
              {
                backgroundColor:
                  busy || !content.trim() ? colors.disabled : colors.primary,
              },
            ]}
          >
            {busy ? (
              <ActivityIndicator color={colors.disabledText} />
            ) : (
              <Text
                style={{
                  color: content.trim()
                    ? colors.onPrimary
                    : colors.disabledText,
                  fontWeight: "600",
                }}
              >
                Import message
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    height: "78%",
    maxHeight: "90%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    gap: 16,
  },
  handle: { width: 36, height: 4, borderRadius: 4, alignSelf: "center" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: "600" },
  last: { borderRadius: 12, padding: 12, gap: 8 },
  input: {
    minHeight: 132,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    textAlignVertical: "top",
    fontSize: 15,
  },
  button: { borderRadius: 12, padding: 15, alignItems: "center" },
});
