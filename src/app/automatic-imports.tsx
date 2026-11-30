import { getDatabase } from "@/db/client";
import { importRecords } from "@/db/schema";
import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";
import { getRecoveryAction } from "@/services/ingestion/pending-recovery-policy";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery } from "@tanstack/react-query";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getPendingMessages } from "../../modules/pesaflow-shortcuts";

const PESAFLOW_SHORTCUT_URL: string =
  "https://www.icloud.com/shortcuts/98048f7758194cf3b7e3fa21e706f430";

async function readLastSavedSms() {
  const { db } = await getDatabase();
  return (
    db
      .select({ importedAt: importRecords.importedAt })
      .from(importRecords)
      .where(
        and(
          eq(importRecords.source, "SMS"),
          eq(importRecords.provider, "MPESA"),
          isNotNull(importRecords.sourceIdentifier),
        ),
      )
      .orderBy(desc(importRecords.importedAt))
      .limit(1)
      .get() ?? null
  );
}

const dateFormatter = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Nairobi",
});
function Card({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={[s.card, { backgroundColor: colors.surface }]}>
      {children}
    </View>
  );
}
function Divider() {
  const { colors } = useAppTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
      }}
    />
  );
}
function Button({
  title,
  onPress,
  disabled = false,
  primary = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: disabled
            ? colors.disabled
            : primary
              ? colors.primary
              : colors.primarySoft,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text
        style={[
          s.buttonText,
          {
            color: disabled
              ? colors.disabledText
              : primary
                ? colors.onPrimary
                : colors.primary,
          },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
function Info({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={s.info}>
      <Text style={[s.meta, { color: colors.textMuted, flex: 1 }]}>
        {label}
      </Text>
      <Text style={[s.value, { color: accent ? colors.primary : colors.text }]}>
        {value}
      </Text>
    </View>
  );
}
function Step({
  number,
  title,
  description,
}: {
  number: number;
  title: string;
  description: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={s.step}>
      <View style={[s.stepNumber, { backgroundColor: colors.primarySoft }]}>
        <Text style={[s.buttonText, { color: colors.primary }]}>{number}</Text>
      </View>
      <View style={s.flex}>
        <Text style={[s.label, { color: colors.text }]}>{title}</Text>
        <Text style={[s.meta, { color: colors.textMuted }]}>{description}</Text>
      </View>
    </View>
  );
}
const troubleshooting = [
  {
    title: "The imported shortcut has no automation",
    text: "If your iOS version does not retain the automation when adding the shortcut, open Shortcuts, create a personal Message automation, configure the sender from your M-Pesa confirmations, choose Run Immediately (if available), and select the installed PesaFlow shortcut. Make sure the received message is passed as its input. If that does not work, add PesaFlow’s capture action directly and connect the received message text.",
  },
  {
    title: "The PesaFlow capture action is missing",
    text: "Make sure PesaFlow is installed and has been opened at least once. Open Shortcuts again. If the capture action is still missing, check that this version of PesaFlow includes the native action.",
  },
  {
    title: "Messages are not being imported",
    text: "Confirm the automation is turned on in Shortcuts, its sender or message filter matches the actual M-Pesa confirmation, and its input is the received message text. Return to PesaFlow and tap Check for messages.",
  },
  {
    title: "Some transactions are missing",
    text: "Check Pending imports for messages that need a correction. If the original confirmation was not captured, paste it using Import messages or import your own M-Pesa PDF statement.",
  },
  {
    title: "When are captured messages processed?",
    text: "Shortcuts queues captured messages locally. PesaFlow processes the queue when the app becomes active, during supported retries, or when you check manually. This is not continuous background processing.",
  },
];

type TestResult = "idle" | "checking" | "found" | "missing" | "error";
export default function AutomaticImportsScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { available, isProcessing, report, error, refresh } =
    useAutomaticImports();
  const supported = Platform.OS === "ios" && available;
  const latest = useQuery({
    queryKey: ["automatic-imports", "last-saved-sms"],
    queryFn: readLastSavedSms,
    enabled: supported,
    networkMode: "always",
    staleTime: 0,
  });
  const refetchLatest = latest.refetch;
  useFocusEffect(
    useCallback(() => {
      if (supported) void refetchLatest();
    }, [supported, refetchLatest]),
  );
  useEffect(() => {
    if (supported && report) void refetchLatest();
  }, [supported, report, refetchLatest]);
  const [checking, setChecking] = useState(false);
  const checkLock = useRef(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [testCode, setTestCode] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult>("idle");
  const testLock = useRef(false);
  const actionable = report?.pendingItems.filter(
    (item) => getRecoveryAction(item).kind !== "NONE",
  ).length;
  const busy = checking || isProcessing;
  const lastSaved = latest.isPending
    ? "Checking…"
    : latest.isError
      ? "Could not read"
      : latest.data
        ? dateFormatter.format(new Date(latest.data.importedAt))
        : "None recorded";

  const installLinkReady =
    /^https:\/\/www\.icloud\.com\/shortcuts\/[A-Za-z0-9]+\/?$/.test(
      PESAFLOW_SHORTCUT_URL,
    );

  async function installShortcut() {
    if (!supported || !installLinkReady) return;
    try {
      await Linking.openURL(PESAFLOW_SHORTCUT_URL);
    } catch {
      Alert.alert(
        "Could not open the shortcut",
        "Please try again or open the shared iCloud link directly on your iPhone.",
      );
    }
  }

  async function openShortcuts() {
    try {
      await Linking.openURL("shortcuts://");
    } catch {
      Alert.alert(
        "Could not open Shortcuts",
        "Open the Shortcuts app directly on your iPhone.",
      );
    }
  }
  async function checkMessages() {
    if (!supported || busy || checkLock.current) return;
    checkLock.current = true;
    setChecking(true);
    try {
      await refresh("manual");
      await refetchLatest();
    } catch {
      Alert.alert("Could not check messages", "Please try again.");
    } finally {
      checkLock.current = false;
      setChecking(false);
    }
  }
  function generateTest() {
    if (testLock.current) return;
    // A distinct diagnostic marker for this session; never a financial SMS.
    setTestCode(
      `PESAFLOW-TEST ${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    );
    setTestResult("idle");
  }
  async function verifyTest() {
    if (!__DEV__ || !supported || !testCode || testLock.current) return;
    testLock.current = true;
    setTestResult("checking");
    try {
      const pending = await getPendingMessages();
      const found = pending.messages.some(
        (item) => item.content.trim() === testCode,
      );
      setTestResult(
        found
          ? "found"
          : pending.unreadableIds.length > 0
            ? "error"
            : "missing",
      );
    } catch {
      setTestResult("error");
    } finally {
      testLock.current = false;
    }
  }

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[s.root, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "Automatic imports",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {supported && (
          <>
            <View style={s.setupHero}>
              <View
                style={[s.setupIcon, { backgroundColor: colors.primarySoft }]}
              >
                <AntDesign name="message" size={32} color={colors.primary} />
              </View>
              <Text
                accessibilityRole="header"
                style={[s.setupTitle, { color: colors.text }]}
              >
                Automate your finances
              </Text>
              <Text style={[s.setupDescription, { color: colors.textMuted }]}>
                Automatically capture M-Pesa confirmations using our ready-made
                shortcut. No need to build a shortcut yourself.
              </Text>
            </View>
            <Card>
              <Step
                number={1}
                title="Add PesaFlow shortcut"
                description="Tap the button below, then tap Add Shortcut in Shortcuts. Review the included actions before adding it."
              />
              <Divider />
              <Step
                number={2}
                title="Turn on automation"
                description="In Shortcuts, find the installed shortcut and turn on its automation. If the automation is missing, see Troubleshooting below."
              />
              <Divider />
              <Step
                number={3}
                title="Return to PesaFlow"
                description="After your next matching M-Pesa message arrives, return here and check for messages. Captured messages are processed when PesaFlow is active."
              />
              <Button
                primary
                title="Add PesaFlow shortcut"
                disabled={!installLinkReady}
                onPress={() => {
                  void installShortcut();
                }}
              />
              {!installLinkReady && (
                <Text style={[s.meta, { color: colors.warning }]}>
                  The shortcut installation link has not been configured in this
                  build.
                </Text>
              )}
              <Button
                title="Open Shortcuts"
                onPress={() => {
                  void openShortcuts();
                }}
              />
            </Card>
          </>
        )}
        {supported && (
          <Text
            accessibilityRole="header"
            style={[s.heading, { color: colors.text }]}
          >
            Capture status
          </Text>
        )}
        <Card>
          <View style={s.row}>
            <View style={[s.heroIcon, { backgroundColor: colors.primarySoft }]}>
              <AntDesign name="message" size={25} color={colors.primary} />
            </View>
            <View style={s.flex}>
              <Text style={[s.title, { color: colors.text }]}>
                Message capture
              </Text>
              <Text style={[s.meta, { color: colors.textMuted }]}>
                {Platform.OS === "ios"
                  ? "Powered by iOS Shortcuts"
                  : "Automatic SMS capture"}
              </Text>
            </View>
          </View>
          <Divider />
          <Info
            label="Capture support"
            value={supported ? "Available" : "Not available"}
            accent={supported}
          />
          {supported ? (
            <>
              <Info label="Last saved SMS import" value={lastSaved} />
              <Info
                label="Needs attention"
                value={
                  actionable === undefined ? "Not checked" : String(actionable)
                }
              />
              <Text style={[s.meta, { color: colors.textMuted }]}>
                Capture support does not confirm that your Shortcuts automation
                is enabled. The saved import date is not the SMS delivery date.
              </Text>
              <Button
                primary
                title={busy ? "Checking…" : "Check for messages"}
                disabled={busy}
                onPress={() => {
                  void checkMessages();
                }}
              />
              {busy && <ActivityIndicator color={colors.primary} />}
              {error && (
                <Text
                  accessibilityRole="alert"
                  style={[s.meta, { color: colors.danger }]}
                >
                  {error}
                </Text>
              )}
              {report && (
                <View style={[s.scan, { backgroundColor: colors.background }]}>
                  <Text style={[s.label, { color: colors.text }]}>
                    Last completed queue check
                  </Text>
                  <Info label="Imported" value={String(report.imported)} />
                  <Info label="Duplicates" value={String(report.duplicates)} />
                  <Info label="Deferred" value={String(report.deferred)} />
                  <Info
                    label="Unreadable queue entries"
                    value={String(report.unreadableIds.length)}
                  />
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    Counts are from the last completed scan, not lifetime
                    totals.
                  </Text>
                </View>
              )}
            </>
          ) : (
            <Text style={[s.meta, { color: colors.textMuted }]}>
              {Platform.OS === "ios"
                ? "The native capture module is unavailable in this build. You can still import messages and statements manually."
                : "Automatic Android SMS capture is not implemented yet. You can still import messages and statements manually."}
            </Text>
          )}
        </Card>
        {supported && (
          <>
            {__DEV__ && (
              <>
                <Text
                  accessibilityRole="header"
                  style={[s.heading, { color: colors.text }]}
                >
                  Development capture test
                </Text>
                <Card>
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    Use a temporary shortcut with PesaFlow's capture action and
                    the test text below as its input. This verifies the local
                    capture path, not your Message automation trigger. No
                    financial transaction is created.
                  </Text>
                  <Button
                    title={
                      testCode
                        ? "Generate a new test code"
                        : "Generate test code"
                    }
                    disabled={testResult === "checking"}
                    onPress={generateTest}
                  />
                  {testCode && (
                    <>
                      <View
                        style={[s.scan, { backgroundColor: colors.background }]}
                      >
                        <Text
                          selectable
                          style={[s.label, { color: colors.text }]}
                        >
                          {testCode}
                        </Text>
                      </View>
                      <Text style={[s.meta, { color: colors.textMuted }]}>
                        Copy the code into the temporary shortcut, run it, then
                        return here and verify. Do not change your real message
                        automation's input.
                      </Text>
                      <Button
                        title="Open Shortcuts"
                        onPress={() => {
                          void openShortcuts();
                        }}
                      />
                      <Button
                        primary
                        title={
                          testResult === "checking"
                            ? "Checking…"
                            : "Verify test capture"
                        }
                        disabled={testResult === "checking"}
                        onPress={() => {
                          void verifyTest();
                        }}
                      />
                      {testResult !== "idle" && testResult !== "checking" && (
                        <Text
                          accessibilityLiveRegion="polite"
                          style={[
                            s.meta,
                            {
                              color:
                                testResult === "found"
                                  ? colors.success
                                  : colors.warning,
                            },
                          ]}
                        >
                          {testResult === "found"
                            ? "Test capture verified. The matching diagnostic message reached the local queue."
                            : testResult === "missing"
                              ? "No matching test message found. Check the shortcut input and try again."
                              : "Could not verify the queue. Try again or check the native capture implementation."}
                        </Text>
                      )}
                    </>
                  )}
                  <Text style={[s.meta, { color: colors.textMuted }]}>
                    Diagnostic capture requires the existing debug intent to
                    accept the PESAFLOW-TEST prefix. Existing queue logic skips
                    these records; this screen does not remove them.
                  </Text>
                </Card>
              </>
            )}
            <Text
              accessibilityRole="header"
              style={[s.heading, { color: colors.text }]}
            >
              Troubleshooting
            </Text>
            <Card>
              {troubleshooting.map((item, i) => (
                <View key={item.title} style={s.faq}>
                  {i > 0 && <Divider />}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: expanded === i }}
                    onPress={() => setExpanded((old) => (old === i ? null : i))}
                    style={s.row}
                  >
                    <Text style={[s.label, s.flex, { color: colors.text }]}>
                      {item.title}
                    </Text>
                    <AntDesign
                      name={expanded === i ? "down" : "right"}
                      size={14}
                      color={colors.textMuted}
                    />
                  </Pressable>
                  {expanded === i && (
                    <Text style={[s.meta, { color: colors.textMuted }]}>
                      {item.text}
                    </Text>
                  )}
                </View>
              ))}
              <Divider />
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/pending-imports")}
                style={s.row}
              >
                <Text style={[s.label, s.flex, { color: colors.primary }]}>
                  Review pending imports
                </Text>
                <AntDesign name="right" size={14} color={colors.primary} />
              </Pressable>
            </Card>
          </>
        )}
        <Text
          accessibilityRole="header"
          style={[s.heading, { color: colors.text }]}
        >
          Manual alternatives
        </Text>
        <Card>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/import-messages")}
            style={s.row}
          >
            <Text style={[s.label, s.flex, { color: colors.text }]}>
              Import messages
            </Text>
            <AntDesign name="right" size={14} color={colors.textMuted} />
          </Pressable>
          <Divider />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/import-statement")}
            style={s.row}
          >
            <Text style={[s.label, s.flex, { color: colors.text }]}>
              Import statement
            </Text>
            <AntDesign name="right" size={14} color={colors.textMuted} />
          </Pressable>
        </Card>
        <Text style={[s.footer, { color: colors.textMuted }]}>
          Message processing stays on your device.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  setupHero: {
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 12,
    gap: 12,
  },
  setupIcon: {
    width: 76,
    height: 76,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  setupTitle: {
    fontSize: 27,
    fontWeight: "700",
    letterSpacing: -0.8,
    textAlign: "center",
  },
  setupDescription: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    maxWidth: 320,
  },
  root: { flex: 1 },
  content: { padding: 20, paddingBottom: 32, gap: 16 },
  card: { padding: 16, borderRadius: 18, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40 },
  flex: { flex: 1, minWidth: 0, gap: 5 },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 21, fontWeight: "600", letterSpacing: -0.5 },
  heading: { fontSize: 18, fontWeight: "600", marginTop: 6 },
  label: { fontSize: 14, fontWeight: "600", lineHeight: 21 },
  meta: { fontSize: 12, lineHeight: 19 },
  info: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  value: {
    maxWidth: "56%",
    textAlign: "right",
    fontSize: 13,
    fontWeight: "500",
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  buttonText: { fontSize: 14, fontWeight: "600", textAlign: "center" },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  scan: { borderRadius: 12, padding: 12, gap: 10 },
  faq: { gap: 10 },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginVertical: 8,
  },
});
