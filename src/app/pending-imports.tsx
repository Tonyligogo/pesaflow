import { Page } from "@/components/functional-ui";
import { useDatabase } from "@/db/provider";
import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";
import { getConflictCandidates } from "@/services/ingestion/pending-conflict";
import {
  getAssistedRecoveryDraft,
  getRecoveryAction,
} from "@/services/ingestion/pending-recovery-policy";
import type { PendingImportItem } from "@/services/ingestion/process-pending-messages";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

import { AssistedRecoveryForm } from "@/components/imports/AssistedRecoveryForm";
import type { CompletionInput } from "@/services/ingestion/complete-partial-transaction";

const date = (value: string | Date) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime())
    ? "Unknown date"
    : d.toLocaleString("en-KE", {
        timeZone: "Africa/Nairobi",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};
const money = (amount: number) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    currencyDisplay: "code",
  }).format(amount / 100);
type Candidates = ReturnType<typeof getConflictCandidates>;

export default function PendingImportsScreen() {
  const { colors } = useAppTheme();
  const { db } = useDatabase();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    available,
    isProcessing,
    report,
    error,
    refresh,
    discardMessage,
    repairMessage,
    completeMessage,
  } = useAutomaticImports();
  const [selected, setSelected] = useState<PendingImportItem | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const actionRef = useRef(false);
  const [replacement, setReplacement] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [candidates, setCandidates] = useState<Candidates>([]);
  const [lookupFailed, setLookupFailed] = useState(false);
  const visible = (report?.pendingItems ?? []).flatMap((item) => {
    const action = getRecoveryAction(item);
    return action.kind === "NONE" ? [] : [{ item, action }];
  });
  const action = selected ? getRecoveryAction(selected) : null;
  const draft = selected ? getAssistedRecoveryDraft(selected) : null;
  const assisted = action?.kind === "REPAIR" && draft !== null && !pasteMode;
  const incoming =
    selected?.failure?.status === "REVIEW_REQUIRED"
      ? selected.failure.parsedTransaction
      : null;
  const disabled = busy || isProcessing;
  function close() {
    if (!busy && !actionRef.current) {
      setSelected(null);
      setPasteMode(false);
      setReplacement("");
      setFeedback(null);
      setCandidates([]);
      setLookupFailed(false);
    }
  }
  function open(item: PendingImportItem) {
    const next = getRecoveryAction(item);
    if (next.kind === "NONE") return;
    setSelected(item);
    setPasteMode(false);
    setReplacement("");
    setFeedback(null);
    setCandidates([]);
    setLookupFailed(false);
    if (next.kind === "REVIEW_CONFLICT") {
      try {
        setCandidates(getConflictCandidates(db, next.reference));
      } catch {
        setLookupFailed(true);
      }
    }
  }
  async function complete(values: CompletionInput) {
    if (!selected || disabled || actionRef.current)
      return { ok: false, message: "Pending imports are busy. Try again." };
    actionRef.current = true;
    setBusy(true);
    try {
      const result = await completeMessage(selected.message.id, values);
      if (result.ok) {
        setSelected(null);
        setPasteMode(false);
        setFeedback(null);
        setReplacement("");
        if (result.cleanupPending)
          Alert.alert("Transaction handled", result.message);
      }
      return result;
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  }
  function discard(item: PendingImportItem) {
    if (disabled || actionRef.current) return;
    Alert.alert(
      "Discard message?",
      "This removes the message from PesaFlow's queue, not your SMS inbox or saved transactions.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            void (async () => {
              if (actionRef.current) return;
              actionRef.current = true;
              setBusy(true);
              try {
                await discardMessage(item.message.id);
                setSelected(null);
                setReplacement("");
                setFeedback(null);
              } catch {
                Alert.alert(
                  "Could not discard message",
                  "Please check again and retry.",
                );
              } finally {
                actionRef.current = false;
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }
  function repair() {
    if (!selected || disabled || actionRef.current || !replacement.trim())
      return;
    const id = selected.message.id;
    Alert.alert(
      "Import complete message?",
      "Confirm that this is the original SMS for the same transaction on your tracked M-Pesa number.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Import",
          onPress: () => {
            void (async () => {
              if (actionRef.current) return;
              actionRef.current = true;
              setBusy(true);
              setFeedback(null);
              try {
                const result = await repairMessage(id, replacement);
                if (result.ok) {
                  setSelected(null);
                  setReplacement("");
                  Alert.alert("Transaction handled", result.message);
                } else setFeedback(result.message);
              } catch {
                setFeedback(
                  "Could not process the correction. Please try again.",
                );
              } finally {
                actionRef.current = false;
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }
  return (
    <Page>
      <Stack.Screen
        options={{
          title: "Pending imports",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <View style={s.container}>
        {!available ? (
          <Text style={{ color: colors.textMuted }}>
            Automatic imports unavailable on this device.
          </Text>
        ) : (
          <>
            <View style={s.row}>
              <Text style={{ flex: 1, color: colors.textMuted }}>
                {report
                  ? `${visible.length} ${visible.length === 1 ? "message requires" : "messages require"} attention`
                  : "Pending imports"}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => void refresh("manual")}
                style={[
                  s.checkButton,
                  {
                    backgroundColor: colors.primarySoft,
                    opacity: disabled ? 0.5 : 1,
                  },
                ]}
              >
                {isProcessing ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <>
                    <AntDesign name="reload" size={16} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: "600" }}>
                      Check
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
            {error && (
              <Text style={{ color: colors.textMuted }}>
                Could not refresh pending imports. Check again.
              </Text>
            )}
            {report && !visible.length && !error && !isProcessing && (
              <View style={[s.empty, { backgroundColor: colors.surface }]}>
                <View
                  style={[
                    s.statusIcon,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <AntDesign name="check" size={27} color={colors.primary} />
                </View>
                <Text
                  style={[s.title, { color: colors.text, textAlign: "center" }]}
                >
                  No messages need your attention
                </Text>
                <Text
                  style={{
                    color: colors.textMuted,
                    textAlign: "center",
                    lineHeight: 20,
                  }}
                >
                  Messages that require a correction will appear here.
                </Text>
              </View>
            )}
            {visible.map(({ item, action }) => (
              <View
                key={item.message.id}
                style={[
                  s.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={s.row}>
                  <View
                    style={[
                      s.issueIcon,
                      { backgroundColor: colors.warningSoft },
                    ]}
                  >
                    <AntDesign name="info" size={20} color={colors.warning} />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[s.title, { color: colors.text }]}>
                      {action.kind === "REPAIR"
                        ? "Incomplete message"
                        : "Conflicting transaction"}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {date(item.message.capturedAt)} · {action.reference}
                    </Text>
                  </View>
                </View>
                <Text
                  numberOfLines={2}
                  style={{ color: colors.textSecondary, lineHeight: 20 }}
                >
                  {item.message.content}
                </Text>
                <View style={s.row}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabled}
                    onPress={() => open(item)}
                    style={[
                      s.button,
                      {
                        flex: 1,
                        backgroundColor: colors.primarySoft,
                        opacity: disabled ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "600" }}>
                      {action.kind === "REPAIR" ? "Fix import" : "Review"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabled}
                    onPress={() => discard(item)}
                    style={[s.button, { flex: 1, opacity: disabled ? 0.5 : 1 }]}
                  >
                    <Text style={{ color: colors.danger, fontWeight: "600" }}>
                      Discard
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}
        <Modal
          visible={selected !== null}
          animationType="slide"
          transparent
          onRequestClose={close}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={[s.overlay, { backgroundColor: colors.overlay }]}
          >
            <Pressable
              accessibilityLabel="Close"
              disabled={busy}
              onPress={close}
              style={StyleSheet.absoluteFill}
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
              <View
                style={[s.handle, { backgroundColor: colors.borderStrong }]}
              />
              <View style={s.row}>
                <Text style={[s.title, { color: colors.text, flex: 1 }]}>
                  {action?.kind === "REPAIR" ? "Fix import" : "Review conflict"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={close}
                  disabled={busy}
                >
                  <Text style={{ color: colors.primary }}>Close</Text>
                </Pressable>
              </View>
              <ScrollView
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 12 }}
              >
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Captured message
                </Text>
                <View
                  style={[
                    s.card,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    selectable
                    style={{ color: colors.text, lineHeight: 21 }}
                  >
                    {selected?.message.content}
                  </Text>
                </View>
                {assisted && draft && selected && (
                  <AssistedRecoveryForm
                    key={selected.message.id}
                    draft={draft}
                    capturedAt={selected.message.capturedAt}
                    disabled={disabled}
                    onComplete={complete}
                    onPasteInstead={() => {
                      setPasteMode(true);
                      setFeedback(null);
                    }}
                  />
                )}
                {action?.kind === "REPAIR" && !assisted && (
                  <>
                    {draft && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={disabled}
                        onPress={() => {
                          setPasteMode(false);
                          setFeedback(null);
                        }}
                      >
                        <Text style={{ color: colors.primary }}>
                          Fill in missing information instead
                        </Text>
                      </Pressable>
                    )}
                    <Text style={{ color: colors.text }}>
                      Paste the complete original SMS
                    </Text>
                    <TextInput
                      value={replacement}
                      onChangeText={(v) => {
                        setReplacement(v);
                        setFeedback(null);
                      }}
                      editable={!disabled}
                      multiline
                      maxLength={8192}
                      autoCorrect={false}
                      autoCapitalize="none"
                      placeholder="Paste message here…"
                      placeholderTextColor={colors.textMuted}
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
                        style={{ color: colors.danger }}
                      >
                        {feedback}
                      </Text>
                    )}
                  </>
                )}
                {action?.kind === "REVIEW_CONFLICT" && (
                  <>
                    {incoming && (
                      <View
                        style={[
                          s.card,
                          {
                            backgroundColor: colors.surfaceSecondary,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: colors.textMuted }}>
                          Incoming transaction
                        </Text>
                        <Text style={{ color: colors.text, fontWeight: "600" }}>
                          {incoming.direction === "DEBIT" ? "−" : "+"}
                          {money(incoming.amount)} ·{" "}
                          {incoming.counterparty ?? "M-Pesa"}
                        </Text>
                        <Text style={{ color: colors.textMuted }}>
                          {date(incoming.transactedAt)}
                        </Text>
                      </View>
                    )}
                    <Text style={{ color: colors.text, fontWeight: "600" }}>
                      Saved transactions with this receipt
                    </Text>
                    {lookupFailed ? (
                      <Text style={{ color: colors.textMuted }}>
                        Could not load saved transactions.
                      </Text>
                    ) : !candidates.length ? (
                      <Text style={{ color: colors.textMuted }}>
                        No matching wallet transaction found.
                      </Text>
                    ) : (
                      candidates.map(({ transaction: t, accountName }) => (
                        <Pressable
                          key={t.id}
                          accessibilityRole="button"
                          onPress={() => {
                            close();
                            router.push({
                              pathname: "/transaction/[id]",
                              params: { id: t.id },
                            });
                          }}
                          style={[s.card, { borderColor: colors.border }]}
                        >
                          <Text
                            style={{ color: colors.text, fontWeight: "600" }}
                          >
                            {t.direction === "DEBIT" ? "−" : "+"}
                            {money(t.amount)} · {t.counterparty ?? accountName}
                          </Text>
                          <Text style={{ color: colors.textMuted }}>
                            {date(t.transactedAt)} · {accountName}
                          </Text>
                          <Text style={{ color: colors.primary }}>
                            View transaction
                          </Text>
                        </Pressable>
                      ))
                    )}
                    <Text style={{ color: colors.textMuted }}>
                      Saved records are not changed here. Discard only if you do
                      not need this captured message.
                    </Text>
                  </>
                )}
              </ScrollView>
              {action?.kind === "REPAIR" && !assisted && (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled || !replacement.trim()}
                  onPress={repair}
                  style={[
                    s.button,
                    {
                      backgroundColor:
                        disabled || !replacement.trim()
                          ? colors.disabled
                          : colors.primary,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.disabledText} />
                  ) : (
                    <Text
                      style={{
                        color:
                          disabled || !replacement.trim()
                            ? colors.disabledText
                            : colors.onPrimary,
                        fontWeight: "600",
                      }}
                    >
                      Import message
                    </Text>
                  )}
                </Pressable>
              )}
              {selected && (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => discard(selected)}
                  style={s.button}
                >
                  <Text style={{ color: colors.danger, fontWeight: "600" }}>
                    Discard message
                  </Text>
                </Pressable>
              )}
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    </Page>
  );
}
const s = StyleSheet.create({
  container: { gap: 16, paddingBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  title: { fontSize: 16, fontWeight: "600" },
  button: {
    borderRadius: 10,
    padding: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { padding: 28, borderRadius: 20, alignItems: "center", gap: 12 },
  checkButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  statusIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  issueIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    maxHeight: "90%",
    height: "78%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    gap: 14,
  },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2 },
  input: {
    minHeight: 144,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
});
