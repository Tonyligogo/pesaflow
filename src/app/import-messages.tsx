import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useImportSession } from "@/hooks/useImportSession";
import type { ImportMessageInput } from "@/services/ingestion/types";
import { useAppTheme } from "@/theme";

function Card({ children, title }: { children: ReactNode; title?: string }) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        s.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {title && (
        <Text style={[s.cardTitle, { color: colors.text }]}>{title}</Text>
      )}
      {children}
    </View>
  );
}
function Action({
  label,
  onPress,
  disabled = false,
  busy = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  secondary?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: disabled
            ? colors.disabled
            : secondary
              ? colors.primarySoft
              : colors.primary,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      {busy && (
        <ActivityIndicator
          size="small"
          color={
            disabled
              ? colors.disabledText
              : secondary
                ? colors.primary
                : colors.onPrimary
          }
        />
      )}
      <Text
        style={[
          s.buttonText,
          {
            color: disabled
              ? colors.disabledText
              : secondary
                ? colors.primary
                : colors.onPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
function CountRow({ label, value }: { label: string; value: string | number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[s.countRow, { borderTopColor: colors.border }]}>
      <Text style={[s.body, s.flex, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[s.countValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

function statusLabel(status: string) {
  return status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

export default function ImportMessagesScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const session = useImportSession();
  const [content, setContent] = useState("");
  const [submittedInputs, setSubmittedInputs] = useState<ImportMessageInput[]>(
    [],
  );
  const busyGuard = useRef(false);

  const messages = content
    .split(/\r?\n[ \t]*\r?\n/)
    .map((message) => message.trim())
    .filter(Boolean);

  async function handleImport() {
    if (
      busyGuard.current ||
      session.isBusy ||
      session.report ||
      messages.length === 0
    )
      return;
    const inputs: ImportMessageInput[] = messages.map((message) => ({
      message: { content: message, source: "PASTED_MESSAGE" },
    }));
    Keyboard.dismiss();
    busyGuard.current = true;
    setSubmittedInputs(inputs);
    try {
      await session.startImport(inputs);
    } catch {
      /* Session exposes the error. */
    } finally {
      busyGuard.current = false;
    }
  }
  async function handleRetry(index: number) {
    if (busyGuard.current || session.isBusy) return;
    busyGuard.current = true;
    try {
      await session.retryItem(index);
    } catch {
      /* Session exposes the error. */
    } finally {
      busyGuard.current = false;
    }
  }
  function clearImport() {
    if (session.isBusy || busyGuard.current) return;
    function clear() {
      session.clearSession();
      setContent("");
      setSubmittedInputs([]);
    }
    const hasUnresolved =
      session.report &&
      (session.report.failed > 0 ||
        session.report.reviewRequired > 0 ||
        session.report.remaining > 0);
    if (hasUnresolved) {
      Alert.alert(
        "Clear import results?",
        "Unresolved messages will be removed from this session. Already imported transactions will remain saved.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Clear", style: "destructive", onPress: clear },
        ],
      );
      return;
    }
    clear();
  }
  const unresolved =
    session.report?.results.filter(
      ({ result }) =>
        result.status === "FAILED" || result.status === "REVIEW_REQUIRED",
    ) ?? [];
  const progress = session.progress;
  const percentage = Math.max(
    0,
    Math.min(100, Number.isFinite(session.percentage) ? session.percentage : 0),
  );
  const locked = session.isBusy || !!session.report;

  return (
    <KeyboardAvoidingView
      style={[s.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen
        options={{
          title: "Import messages",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.content,
          { paddingBottom: Math.max(24, insets.bottom + 12) },
        ]}
      >
        <View style={s.heading}>
          <Text style={[s.title, { color: colors.text }]}>
            Paste transaction messages
          </Text>
          <Text style={[s.body, { color: colors.textMuted }]}>
            Import M-Pesa messages manually. Separate multiple messages with a
            blank line.
          </Text>
        </View>
        <View
          style={[
            s.inputCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <TextInput
            multiline
            autoCorrect={false}
            autoCapitalize="none"
            placeholder="Paste your messages here..."
            accessibilityLabel="Transaction messages"
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.primary}
            value={content}
            editable={!locked}
            onChangeText={setContent}
            style={[s.input, { color: colors.text }]}
          />
          <View style={[s.inputFooter, { borderTopColor: colors.border }]}>
            <AntDesign name="message" size={15} color={colors.textMuted} />
            <Text style={[s.meta, { color: colors.textMuted }]}>
              {messages.length} {messages.length === 1 ? "message" : "messages"}{" "}
              detected
            </Text>
          </View>
        </View>
        {!session.report && (
          <Action
            label={session.isImporting ? "Importing…" : "Import messages"}
            onPress={() => void handleImport()}
            disabled={locked || messages.length === 0}
            busy={session.isImporting}
          />
        )}
        {session.isImporting && (
          <Action
            label={session.isCancelling ? "Cancelling…" : "Cancel import"}
            onPress={session.cancelImport}
            disabled={session.isCancelling}
            secondary
          />
        )}
        {!progress && !session.report && (
          <Card>
            <View style={s.row}>
              <View
                style={[s.iconBox, { backgroundColor: colors.primarySoft }]}
              >
                <AntDesign
                  name="check-circle"
                  size={22}
                  color={colors.primary}
                />
              </View>
              <View style={[s.flex, s.heading]}>
                <Text style={[s.cardTitle, { color: colors.text }]}>
                  Duplicate protection
                </Text>
                <Text style={[s.meta, { color: colors.textMuted }]}>
                  Previously imported transactions are automatically detected
                  and skipped.
                </Text>
              </View>
            </View>
          </Card>
        )}
        {(progress || session.report) && (
          <Card title={session.report ? "Import results" : "Import progress"}>
            {progress && (
              <>
                <View style={s.row}>
                  <Text
                    style={[s.percentage, s.flex, { color: colors.primary }]}
                  >
                    {percentage}%
                  </Text>
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    {progress.processed} / {progress.total} processed
                  </Text>
                </View>
                <View
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: 100, now: percentage }}
                  style={[
                    s.track,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <View
                    style={[
                      s.fill,
                      {
                        backgroundColor: colors.primary,
                        width: `${percentage}%`,
                      },
                    ]}
                  />
                </View>
                <CountRow label="Imported" value={progress.imported} />
                <CountRow label="Duplicates" value={progress.duplicates} />
                <CountRow
                  label="Review required"
                  value={progress.reviewRequired}
                />
                <CountRow label="Failed" value={progress.failed} />
                <CountRow
                  label="Saved but need review"
                  value={progress.importedNeedsReview}
                />
                <CountRow label="Remaining" value={progress.remaining} />
              </>
            )}
            {!progress && session.report && (
              <>
                <CountRow
                  label="Review required"
                  value={session.report.reviewRequired}
                />
                <CountRow label="Failed" value={session.report.failed} />
                <CountRow label="Remaining" value={session.report.remaining} />
              </>
            )}
            {session.report && (
              <View
                style={[
                  s.notice,
                  {
                    backgroundColor:
                      unresolved.length || session.report.remaining
                        ? colors.warningSoft
                        : colors.primarySoft,
                  },
                ]}
              >
                <Text
                  style={[
                    s.body,
                    {
                      color:
                        unresolved.length || session.report.remaining
                          ? colors.warning
                          : colors.primary,
                      fontWeight: "600",
                    },
                  ]}
                >
                  Batch status: {statusLabel(session.report.status)}
                </Text>
              </View>
            )}
          </Card>
        )}
        {!!session.error && (
          <View
            accessibilityLiveRegion="polite"
            style={[s.notice, { backgroundColor: colors.expenseSoft }]}
          >
            <Text style={[s.body, { color: colors.danger }]}>
              {session.error}
            </Text>
          </View>
        )}
        {unresolved.length > 0 && (
          <Text style={[s.sectionTitle, { color: colors.text }]}>
            Unresolved messages
          </Text>
        )}
        {unresolved.map(({ index, result }) => {
          if (result.status !== "FAILED" && result.status !== "REVIEW_REQUIRED")
            return null;
          const failed = result.status === "FAILED";
          const tone = failed ? colors.danger : colors.warning;
          return (
            <Card key={index}>
              <View style={s.row}>
                <View
                  style={[
                    s.iconBox,
                    {
                      backgroundColor: failed
                        ? colors.expenseSoft
                        : colors.warningSoft,
                    },
                  ]}
                >
                  <AntDesign name="exclamation-circle" size={20} color={tone} />
                </View>
                <View style={[s.flex, s.heading]}>
                  <Text style={[s.cardTitle, { color: colors.text }]}>
                    Message {index + 1}
                  </Text>
                  <Text style={[s.meta, { color: tone }]}>
                    {failed ? "Import failed" : "Review required"}
                  </Text>
                </View>
              </View>
              <Text style={[s.body, { color: colors.text }]}>
                {result.message}
              </Text>
              <Text
                selectable
                style={[
                  s.message,
                  {
                    backgroundColor: colors.background,
                    color: colors.textSecondary,
                  },
                ]}
              >
                {submittedInputs[index]?.message.content}
              </Text>
              <Action
                label="Retry import"
                secondary
                disabled={session.isBusy}
                onPress={() => void handleRetry(index)}
              />
            </Card>
          );
        })}
        {session.report?.status === "CANCELLED" && (
          <Card title="Unprocessed messages">
            {submittedInputs
              .slice(session.report.processed)
              .map((input, index) => (
                <Text
                  key={index}
                  selectable
                  style={[
                    s.message,
                    {
                      color: colors.textSecondary,
                      backgroundColor: colors.background,
                    },
                  ]}
                >
                  {input.message.content}
                </Text>
              ))}
          </Card>
        )}
        {(content.length > 0 || !!session.report || !!session.error) && (
          <Action
            label="Clear and start new import"
            secondary
            disabled={session.isBusy}
            onPress={clearImport}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 18 },
  heading: { gap: 5 },
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.6 },
  body: { fontSize: 14, lineHeight: 21 },
  meta: { fontSize: 12, lineHeight: 18 },
  card: {
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardTitle: { fontSize: 15, fontWeight: "600" },
  sectionTitle: { fontSize: 18, fontWeight: "600" },
  inputCard: { borderRadius: 18, borderWidth: 1, overflow: "hidden" },
  input: {
    minHeight: 180,
    padding: 16,
    fontSize: 14,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  inputFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  button: {
    minHeight: 48,
    padding: 12,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    flexShrink: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  countValue: {
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  percentage: {
    fontSize: 30,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  track: { height: 7, borderRadius: 4, overflow: "hidden" },
  fill: { height: 7, borderRadius: 4 },
  notice: { padding: 12, borderRadius: 12 },
  message: { fontSize: 13, lineHeight: 20, padding: 12, borderRadius: 12 },
});
