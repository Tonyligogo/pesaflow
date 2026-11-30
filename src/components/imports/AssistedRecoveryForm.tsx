import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { PartialTransaction } from "../../parsers/types";
import {
  completePartialTransaction,
  type CompletionInput,
  type RecoveryField,
} from "../../services/ingestion/complete-partial-transaction";
import type { RepairResult } from "../../services/ingestion/pending-recovery";
import { useAppTheme } from "../../theme/provider";

type Values = Partial<Record<RecoveryField, string>>;
const LABELS: Record<RecoveryField, string> = {
  amount: "Transaction amount (KES)",
  fee: "Transaction fee (KES)",
  balanceAfter: "Balance after (KES)",
  transactionDate: "Transaction date",
  transactionTime: "Transaction time",
  counterparty: "Counterparty",
  paymentAccountReference: "Pay Bill account reference",
};
const PLACEHOLDERS: Record<RecoveryField, string> = {
  amount: "0.00",
  fee: "Unknown",
  balanceAfter: "Unknown",
  transactionDate: "YYYY-MM-DD",
  transactionTime: "HH:MM (24-hour)",
  counterparty: "Name in message",
  paymentAccountReference: "Account reference",
};
const OPERATIONS: Record<PartialTransaction["operation"], string> = {
  SEND_MONEY: "Money sent",
  RECEIVE_MONEY: "Money received",
  BUY_GOODS: "Merchant payment",
  PAY_BILL: "Pay Bill",
  BUY_AIRTIME: "Airtime purchase",
};
const money = (n: number) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    currencyDisplay: "code",
  }).format(n / 100);
const isMoney = (field: RecoveryField) =>
  field === "amount" || field === "fee" || field === "balanceAfter";

export function AssistedRecoveryForm({
  draft,
  capturedAt,
  disabled,
  onComplete,
  onPasteInstead,
}: {
  draft: PartialTransaction;
  capturedAt: string | Date;
  disabled: boolean;
  onComplete: (values: CompletionInput) => Promise<RepairResult>;
  onPasteInstead: () => void;
}) {
  const { colors } = useAppTheme();
  const [values, setValues] = useState<Values>({});
  const [confirmedWallet, setConfirmedWallet] = useState(false);
  const [useCaptureTime, setUseCaptureTime] = useState(false);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<RecoveryField | undefined>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const locked = disabled || saving;
  const capture = new Date(capturedAt);
  const captureLocal =
    Number.isFinite(capture.getTime()) && capture.getTime() <= Date.now()
      ? new Date(capture.getTime() + 3 * 60 * 60 * 1000).toISOString()
      : null;
  const selectedDate = draft.transactionDate ?? values.transactionDate?.trim();
  const canUseCapture =
    draft.missingRequired.includes("transactionTime") &&
    draft.transactionTime === null &&
    !!captureLocal &&
    captureLocal.slice(0, 10) === selectedDate;
  const estimated = useCaptureTime && canUseCapture;
  const required = draft.missingRequired.filter(
    (field) => draft[field] === null,
  );
  const optional = draft.missingOptional.filter(
    (field) => draft[field] === null,
  );
  const ready =
    confirmedWallet &&
    required.every(
      (field) =>
        (field === "transactionTime" && estimated) || !!values[field]?.trim(),
    );
  const extracted: [string, string | null][] = [
    ["Receipt", draft.reference],
    ["Transaction", OPERATIONS[draft.operation]],
    ["Counterparty", draft.counterparty],
    ["Counterparty number", draft.counterpartyIdentifier],
    ["Pay Bill account", draft.paymentAccountReference],
    ["Amount", draft.amount === null ? null : money(draft.amount)],
    ["Date", draft.transactionDate],
    ["Time (EAT)", draft.transactionTime],
    ["Fee", draft.fee === null ? null : money(draft.fee)],
    [
      "Balance after",
      draft.balanceAfter === null ? null : money(draft.balanceAfter),
    ],
  ];
  function change(field: RecoveryField, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (field === "transactionDate" || field === "transactionTime")
      setUseCaptureTime(false);
    setFeedback(null);
    setInvalidField(undefined);
  }
  async function submit() {
    if (locked || !ready || savingRef.current) return;
    const input: CompletionInput = {
      confirmedWallet,
      useCaptureTime: estimated,
    };
    for (const field of [...required, ...optional]) {
      if (field === "transactionTime" && estimated) continue;
      const value = values[field]?.trim();
      if (value) input[field] = value;
    }
    const result = completePartialTransaction(draft, input, capture);
    if (!result.ok) {
      setFeedback(result.message);
      setInvalidField(result.field);
      if (result.field && optional.some((field) => field === result.field))
        setOptionalOpen(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFeedback(null);
    setInvalidField(undefined);
    try {
      const response = await onComplete(input);
      if (!response.ok) setFeedback(response.message);
    } catch {
      setFeedback(
        "Could not complete this import. Check the queue and try again.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  function fieldInput(field: RecoveryField) {
    const disabledInput = locked || (field === "transactionTime" && estimated);
    return (
      <View key={field} style={s.field}>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          {LABELS[field]}
        </Text>
        <TextInput
          accessibilityLabel={LABELS[field]}
          editable={!disabledInput}
          value={
            field === "transactionTime" && estimated
              ? (captureLocal?.slice(11, 16) ?? "")
              : (values[field] ?? "")
          }
          onChangeText={(value) => change(field, value)}
          placeholder={PLACEHOLDERS[field]}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={isMoney(field) ? "decimal-pad" : "default"}
          maxLength={
            field === "transactionDate"
              ? 10
              : field === "transactionTime"
                ? 8
                : isMoney(field)
                  ? 24
                  : 120
          }
          style={[
            s.input,
            {
              color: colors.text,
              backgroundColor: colors.surfaceSecondary,
              borderColor:
                invalidField === field ? colors.danger : colors.border,
              opacity: disabledInput ? 0.65 : 1,
            },
          ]}
        />
        {field === "transactionTime" && canUseCapture && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: estimated, disabled: locked }}
            disabled={locked}
            onPress={() => {
              setUseCaptureTime((value) => !value);
              setFeedback(null);
              setInvalidField(undefined);
            }}
            style={s.checkRow}
          >
            <View
              style={[
                s.checkBox,
                {
                  borderColor: estimated ? colors.primary : colors.borderStrong,
                  backgroundColor: estimated ? colors.primary : "transparent",
                },
              ]}
            >
              {estimated && (
                <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>
                  ✓
                </Text>
              )}
            </View>
            <Text
              style={{ color: colors.textSecondary, flex: 1, fontSize: 13 }}
            >
              Use capture time ({captureLocal?.slice(11, 16)}, estimated)
            </Text>
          </Pressable>
        )}
      </View>
    );
  }
  return (
    <View style={s.form}>
      <Text style={[s.heading, { color: colors.primary }]}>
        Extracted information
      </Text>
      <View style={[s.extracted, { backgroundColor: colors.surfaceSecondary }]}>
        {extracted
          .filter(([, value]) => value !== null)
          .map(([label, value]) => (
            <View key={label} style={s.infoRow}>
              <Text style={{ flex: 1, color: colors.textMuted, fontSize: 13 }}>
                {label}
              </Text>
              <Text
                selectable
                style={{
                  flex: 1.4,
                  color: colors.text,
                  fontSize: 14,
                  fontWeight: "500",
                  textAlign: "right",
                }}
              >
                {value}
              </Text>
            </View>
          ))}
      </View>
      {required.length > 0 && (
        <View style={s.group}>
          <Text style={[s.heading, { color: colors.text }]}>
            Missing information
          </Text>
          {required.map(fieldInput)}
        </View>
      )}
      {optional.length > 0 && (
        <View style={s.group}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: optionalOpen, disabled: locked }}
            disabled={locked}
            onPress={() => setOptionalOpen((value) => !value)}
            style={s.infoRow}
          >
            <Text style={{ color: colors.textSecondary, fontWeight: "500" }}>
              Optional information ({optional.length})
            </Text>
            <Text style={{ color: colors.primary }}>
              {optionalOpen ? "Hide" : "Show"}
            </Text>
          </Pressable>
          {optionalOpen && (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Leave blank if unknown.
              </Text>
              {optional.map(fieldInput)}
            </>
          )}
        </View>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: confirmedWallet, disabled: locked }}
        disabled={locked}
        onPress={() => {
          setConfirmedWallet((value) => !value);
          setFeedback(null);
        }}
        style={s.checkRow}
      >
        <View
          style={[
            s.checkBox,
            {
              borderColor: confirmedWallet
                ? colors.primary
                : colors.borderStrong,
              backgroundColor: confirmedWallet ? colors.primary : "transparent",
            },
          ]}
        >
          {confirmedWallet && (
            <Text style={{ color: colors.onPrimary, fontWeight: "700" }}>
              ✓
            </Text>
          )}
        </View>
        <Text
          style={{ color: colors.text, flex: 1, fontSize: 13, lineHeight: 19 }}
        >
          This is an ordinary transaction from my tracked M-Pesa wallet.
        </Text>
      </Pressable>
      {feedback && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.danger, fontSize: 13 }}
        >
          {feedback}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: locked || !ready }}
        disabled={locked || !ready}
        onPress={() => void submit()}
        style={[
          s.button,
          {
            backgroundColor:
              locked || !ready ? colors.disabled : colors.primary,
          },
        ]}
      >
        {saving ? (
          <ActivityIndicator color={colors.disabledText} />
        ) : (
          <Text
            style={{
              color: locked || !ready ? colors.disabledText : colors.onPrimary,
              fontWeight: "600",
            }}
          >
            Import transaction
          </Text>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={locked}
        onPress={onPasteInstead}
        style={s.button}
      >
        <Text style={{ color: colors.primary, fontWeight: "500" }}>
          Paste complete SMS instead
        </Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  form: { gap: 16 },
  group: { gap: 12 },
  heading: { fontSize: 14, fontWeight: "600" },
  extracted: { padding: 12, borderRadius: 12, gap: 12 },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  field: { gap: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 46,
    padding: 12,
    fontSize: 15,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    minHeight: 46,
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
});
