import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";
import { useAppTheme } from "@/theme/provider";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Button,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  getSmsCaptureStatus,
  setSmsCaptureEnabled,
  type SmsCaptureStatus,
} from "../../../modules/pesaflow-sms";

/** Temporary panel for Phase A4. Remove its caller and this file after A6 */
export function SmsCaptureTestPanel() {
  if (!__DEV__ || Platform.OS !== "android") return null;
  return <AndroidTestPanel />;
}

function AndroidTestPanel() {
  const { colors } = useAppTheme();
  const {
    available,
    isProcessing,
    report,
    error: importError,
    refresh,
  } = useAutomaticImports();
  const [status, setStatus] = useState<SmsCaptureStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const lock = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    async function read() {
      if (lock.current) return;
      try {
        const value = await getSmsCaptureStatus();
        if (mounted.current && !lock.current) setStatus(value);
      } catch {
        if (mounted.current && !lock.current)
          setFeedback(
            "Install the Phase A4 Android development build, then retry.",
          );
      }
    }
    void read();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void read();
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, []);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await action();
    } catch {
      if (mounted.current)
        setFeedback(
          "Could not complete the action. Check the build and SMS permission, then retry.",
        );
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function enable() {
    const permission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      {
        title: "Enable M-Pesa SMS capture",
        message:
          "PesaFlow receives incoming SMS to detect supported M-Pesa confirmations. Only matching financial messages are retained in encrypted local storage. No messages are sent to a server.",
        buttonPositive: "Continue",
        buttonNegative: "Cancel",
      },
    );
    const value = await setSmsCaptureEnabled(
      permission === PermissionsAndroid.RESULTS.GRANTED,
    );
    if (!mounted.current) return;
    setStatus(value);
    if (!value.active) {
      setFeedback(
        permission === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
          ? "SMS access unavailable. Check Android Settings > Apps > PesaFlow > Permissions. Your installer may also restrict SMS permission."
          : "SMS access was not granted. Capture remains off.",
      );
    } else
      setFeedback(
        "Capture enabled. Receive a new M-Pesa confirmation to test.",
      );
  }

  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.heading, { color: colors.text }]}>
        Android SMS capture test
      </Text>
      <Text style={{ color: colors.textMuted }}>
        Development only. PesaFlow receives incoming SMS to detect M-Pesa
        confirmations. Only messages matching supported senders and transaction
        patterns are retained in encrypted storage on this device. No inbox
        access or server upload. Capture starts only when enabled here.
      </Text>
      <Text style={{ color: colors.text }}>
        Native queue: {available ? "Available" : "Unavailable"}
      </Text>
      <Text style={{ color: colors.text }}>
        SMS permission:{" "}
        {status
          ? status.permissionGranted
            ? "Granted"
            : "Not granted"
          : "Unknown"}
      </Text>
      <Text style={{ color: colors.text }}>
        Capture preference:{" "}
        {status ? (status.captureEnabled ? "On" : "Off") : "Unknown"}
      </Text>
      <Text style={{ color: colors.text }}>
        Capture active: {status ? (status.active ? "Yes" : "No") : "Unknown"}
      </Text>
      <Button
        title="Enable capture"
        disabled={busy || !status?.developmentBuild || status?.active === true}
        onPress={() => void run(enable)}
      />
      <Button
        title="Disable capture"
        disabled={busy || !status?.captureEnabled}
        onPress={() =>
          void run(async () => {
            const value = await setSmsCaptureEnabled(false);
            if (mounted.current) {
              setStatus(value);
              setFeedback(
                "Capture disabled. Existing queued messages can still be imported.",
              );
            }
          })
        }
      />
      <Button
        title="Refresh status"
        disabled={busy}
        onPress={() =>
          void run(async () => {
            const value = await getSmsCaptureStatus();
            if (mounted.current) setStatus(value);
          })
        }
      />
      <Button
        title={isProcessing ? "Checking…" : "Check for messages"}
        disabled={busy || !available || isProcessing}
        onPress={() => void run(() => refresh("manual"))}
      />
      {report && (
        <Text style={{ color: colors.textMuted }}>
          Last scan: {report.total} found · {report.imported} imported ·{" "}
          {report.duplicates} duplicates · {report.pendingItems.length} pending
          · {report.unreadableIds.length} unreadable
        </Text>
      )}
      {importError && (
        <Text style={{ color: colors.danger }}>{importError}</Text>
      )}
      {feedback && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
          {feedback}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    gap: 10,
  },
  heading: { fontSize: 17, fontWeight: "600" },
});
