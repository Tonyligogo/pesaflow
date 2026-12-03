import { getDatabase } from "@/db/client";
import { accounts, type Account } from "@/db/schema";
import { getStatementImportWindow } from "@/parsers/statements/import-window";
import { mapMPesaStatementTransactions } from "@/parsers/statements/mpesa";
import { normalizeMPesaStatementRows } from "@/parsers/statements/mpesa/normalize-rows";
import { getDiscoveredAccountOpeningFields } from "@/services/ingestion/balance-sync";
import {
  importStatementTransactions,
  type StatementAccountSelection,
} from "@/services/ingestion/import-statement-transactions";
import { getSingleAccountState } from "@/services/ingestion/single-account-policy";
import type {
  BatchImportProgress,
  BatchImportResult,
} from "@/services/ingestion/types";
import {
  readMPesaStatement,
  type StatementReadProgress,
} from "@/services/statements/read-mpesa-statement";
import { useAppTheme } from "@/theme";
import { generateId } from "@/utils/id";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { Stack, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { isPDFReaderAvailable } from "../../modules/pesaflow-pdf";

type Analysis = {
  normalized: ReturnType<typeof normalizeMPesaStatementRows>;
  mapping: ReturnType<typeof mapMPesaStatementTransactions>;
};
type Provider = "MPESA" | "MSHWARI" | "ZIIDI";
type Busy = "analyzing" | "importing" | "creating" | null;
const ACCOUNT_CONFIG = {
  MPESA: { name: "M-Pesa", type: "MOBILE_MONEY" },
  MSHWARI: { name: "M-Shwari", type: "SAVINGS" },
  ZIIDI: { name: "Ziidi", type: "INVESTMENT" },
} as const;
const ACCOUNT_KEY = ["statement-import-accounts"] as const;
// Set this to a dedicated public support WhatsApp number in international
// format (digits only, no +, spaces or leading local zero).
const SUPPORT_WHATSAPP_NUMBER: string = "0790420305";
const MIN_IMPORT_COVERAGE = 0.75;

// Temporary local diagnostics. Failed rows can contain private financial data.
// Never enable this in production or forward these logs to a remote service.
function logStatementDiagnostic(label: string, value: unknown) {
  if (!__DEV__) return;
  try {
    // Log a string instead of retaining the original object in DevTools.
    console.log(`[PesaFlow Statement] ${label} ${JSON.stringify(value)}`);
  } catch {
    // Diagnostics must never interrupt the import.
    console.log(`[PesaFlow Statement] ${label}: could not serialize details`);
  }
}

function logStatementAnalysisIssues({ normalized, mapping }: Analysis) {
  if (!__DEV__) return;

  for (const issue of normalized.extractionIssues) {
    logStatementDiagnostic("Extraction issue", {
      pageNumber: issue.pageNumber,
      code: issue.code,
      message: issue.message,
    });
  }

  for (const issue of normalized.issues) {
    logStatementDiagnostic("Normalization issue", {
      reference: issue.reference,
      code: issue.code,
      message: issue.message,
      rows: issue.rows,
    });
  }

  for (const issue of mapping.issues) {
    logStatementDiagnostic("Mapping issue", {
      reason: issue.reason,
      message: issue.message,
      source: issue.source,
    });
  }

  logStatementDiagnostic("Analysis summary", {
    totalReferences: normalized.totalReferences,
    normalized: normalized.transactions.length,
    mapped: mapping.mapped.length,
    extractionIssues: normalized.extractionIssues.length,
    normalizationIssues: normalized.issues.length,
    mappingIssues: mapping.issues.length,
  });
}

function logStatementImportIssues(
  analysis: Analysis,
  report: BatchImportResult,
) {
  if (!__DEV__) return;

  for (const { index, result } of report.results) {
    if (result.status !== "FAILED" && result.status !== "REVIEW_REQUIRED") {
      continue;
    }

    logStatementDiagnostic("Ingestion issue", {
      index,
      status: result.status,
      code: result.status === "FAILED" ? result.code : result.reason,
      message: result.message,
      mappedItem: analysis.mapping.mapped[index] ?? null,
    });
  }

  logStatementDiagnostic("Import summary", {
    status: report.status,
    total: report.total,
    processed: report.processed,
    imported: report.imported,
    duplicates: report.duplicates,
    failed: report.failed,
    reviewRequired: report.reviewRequired,
    remaining: report.remaining,
  });
}

function getImportCoverage(analysis: Analysis) {
  const count = analysis.mapping.mapped.length;
  const normalized = analysis.normalized;
  // Older receipts outside the supported window are intentionally excluded.
  // If an older parser lacks the counter, use the conservative total instead.
  const outside =
    "skippedOutsideWindow" in normalized &&
    typeof normalized.skippedOutsideWindow === "number"
      ? normalized.skippedOutsideWindow
      : 0;
  const total = Math.max(count, normalized.totalReferences - outside);
  const fraction = total > 0 ? count / total : 0;
  // Extraction failures can hide entire receipts, so the denominator may
  // be incomplete. Do not claim reliable 75% coverage in that situation.
  const uncertain = normalized.extractionIssues.length > 0;
  return {
    count,
    total,
    fraction,
    uncertain,
    requiresWarning: fraction < MIN_IMPORT_COVERAGE || uncertain,
  };
}

function Confirmation({
  checked,
  disabled,
  onPress,
}: {
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.confirmation,
        {
          borderColor: checked ? colors.primary : colors.border,
          backgroundColor: checked ? colors.primarySoft : colors.background,
          opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.checkbox,
          {
            borderColor: checked ? colors.primary : colors.textMuted,
            backgroundColor: checked ? colors.primary : "transparent",
          },
        ]}
      >
        {checked && (
          <AntDesign name="check" size={19} color={colors.onPrimary} />
        )}
      </View>
      <Text style={[styles.confirmationText, { color: colors.text }]}>
        I confirm this is my M-Pesa statement and the selected accounts belong
        to me.
      </Text>
    </Pressable>
  );
}

function Action({
  title,
  disabled,
  onPress,
  secondary = false,
}: {
  title: string;
  disabled?: boolean;
  onPress: () => void;
  secondary?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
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
      <Text
        style={{
          color: disabled
            ? colors.disabledText
            : secondary
              ? colors.primary
              : colors.onPrimary,
          fontSize: 14,
          fontWeight: "600",
          textAlign: "center",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

function eligibleAccounts(rows: Account[], provider: Provider) {
  const state = getSingleAccountState(rows, provider);
  return state.status === "READY" ? [state.account] : [];
}

export default function ImportStatementScreen() {
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const mounted = useRef(true);
  const router = useRouter();
  const busyRef = useRef<Busy>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const cleanupFile = useRef<File | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [password, setPassword] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [pageProgress, setPageProgress] =
    useState<StatementReadProgress | null>(null);
  const [progress, setProgress] = useState<BatchImportProgress | null>(null);
  const [report, setReport] = useState<BatchImportResult | null>(null);
  const [selection, setSelection] = useState<StatementAccountSelection>({
    accountId: "",
  });
  const [confirmed, setConfirmed] = useState(false);
  const [lockedWallet, setLockedWallet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cleanupWarning, setCleanupWarning] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);

  const accountQuery = useQuery({
    queryKey: ACCOUNT_KEY,
    queryFn: async () => {
      const { db } = await getDatabase();
      return db.select().from(accounts).all();
    },
    networkMode: "always",
    retry: false,
    refetchOnMount: "always",
  });
  const rows = accountQuery.data ?? [];
  const mapped = analysis?.mapping.mapped;
  const related = useMemo(
    () => ({
      MSHWARI:
        mapped?.some(
          (i) => i.transaction.relatedAccount?.provider === "MSHWARI",
        ) ?? false,
      ZIIDI:
        mapped?.some(
          (i) => i.transaction.relatedAccount?.provider === "ZIIDI",
        ) ?? false,
    }),
    [mapped],
  );
  useEffect(() => {
    if (!analysis || !accountQuery.data) return;
    const sole = (provider: Provider) =>
      eligibleAccounts(accountQuery.data!, provider)[0]?.id;
    setSelection((previous) => {
      const accountId = previous.accountId || sole("MPESA") || "";
      const mShwariAccountId =
        previous.mShwariAccountId ??
        (related.MSHWARI ? sole("MSHWARI") : undefined);
      const ziidiAccountId =
        previous.ziidiAccountId ?? (related.ZIIDI ? sole("ZIIDI") : undefined);
      if (
        accountId === previous.accountId &&
        mShwariAccountId === previous.mShwariAccountId &&
        ziidiAccountId === previous.ziidiAccountId
      )
        return previous;
      return {
        accountId,
        ...(mShwariAccountId ? { mShwariAccountId } : {}),
        ...(ziidiAccountId ? { ziidiAccountId } : {}),
      };
    });
  }, [analysis, accountQuery.data, related.MSHWARI, related.ZIIDI]);
  useEffect(() => {
    setConfirmed(false);
  }, [
    selection.accountId,
    selection.mShwariAccountId,
    selection.ziidiAccountId,
  ]);
  const valid = (provider: Provider, id?: string) =>
    eligibleAccounts(rows, provider).some((a) => a.id === id);
  const walletValid = valid("MPESA", selection.accountId);
  const mShwariValid =
    !related.MSHWARI || valid("MSHWARI", selection.mShwariAccountId);
  const ziidiValid = !related.ZIIDI || valid("ZIIDI", selection.ziidiAccountId);
  const coverage = analysis ? getImportCoverage(analysis) : null;
  const requiresWarning = coverage?.requiresWarning ?? false;
  const accountsReady =
    !accountQuery.isError &&
    !accountQuery.isPending &&
    walletValid &&
    mShwariValid &&
    ziidiValid;
  const ready =
    !!mapped?.length && !busy && accountsReady && confirmed && !cleanupWarning;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controllerRef.current?.abort();
      // Do not delete a file while native PDF extraction is using it.
      if (!busyRef.current && cleanupFile.current) {
        try {
          if (cleanupFile.current.exists) cleanupFile.current.delete();
        } catch {
          /* best effort */
        }
      }
    };
  }, []);

  function begin(kind: Exclude<Busy, null>) {
    if (busyRef.current || !mounted.current) return false;
    busyRef.current = kind;
    setBusy(kind);
    setError(null);
    return true;
  }
  function end() {
    busyRef.current = null;
    if (mounted.current) setBusy(null);
  }
  function removeTemporaryFile() {
    try {
      if (cleanupFile.current?.exists) cleanupFile.current.delete();
      cleanupFile.current = null;
      if (mounted.current) setCleanupWarning(false);
      return true;
    } catch {
      if (mounted.current) setCleanupWarning(true);
      return false;
    }
  }
  function resetAnalysis() {
    setAnalysis(null);
    setReport(null);
    setProgress(null);
    setPageProgress(null);
    setConfirmed(false);

    setSelection({ accountId: "" });
    setLockedWallet(null);

    setCancelRequested(false);
  }
  async function analyze() {
    if (!isPDFReaderAvailable() || !begin("analyzing")) return;
    try {
      if (!removeTemporaryFile()) return;
      resetAnalysis();
      const picked = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) throw new Error("No PDF was selected.");
      cleanupFile.current = new File(asset.uri);
      if (!mounted.current) return;
      const now = new Date();
      const pages = await readMPesaStatement(asset.uri, password, {
        onProgress: (value) => {
          if (mounted.current) setPageProgress(value);
        },
      });
      if (!mounted.current) return;
      const normalized = normalizeMPesaStatementRows(pages, {
        now,
        completeDocument: true,
      });
      const mapping = mapMPesaStatementTransactions(normalized.transactions);
      const nextAnalysis: Analysis = { normalized, mapping };

      if (__DEV__) {
        logStatementAnalysisIssues(nextAnalysis);
      }

      setAnalysis(nextAnalysis);
    } catch (error) {
      if (__DEV__) {
        logStatementDiagnostic("Analysis aborted", {
          errorType: error instanceof Error ? error.name : typeof error,
        });
      }
      if (mounted.current)
        setError(
          "Could not read this statement. Check the PDF and its password, then try again.",
        );
    } finally {
      removeTemporaryFile();
      if (mounted.current) setPassword("");
      end();
    }
  }

  function choose(provider: Provider, id: string) {
    if (provider === "MPESA" && lockedWallet && lockedWallet !== id) return;
    setSelection((previous) =>
      provider === "MPESA"
        ? { ...previous, accountId: id }
        : provider === "MSHWARI"
          ? { ...previous, mShwariAccountId: id }
          : { ...previous, ziidiAccountId: id },
    );
    setConfirmed(false);
  }
  async function createAccount(provider: Provider) {
    if (!begin("creating")) return;
    try {
      const { db } = await getDatabase();
      // Recheck at write time to avoid creating a second default account.
      const config = ACCOUNT_CONFIG[provider];
      const id = db.transaction(
        (tx) => {
          const existing = tx.select().from(accounts).all();
          const state = getSingleAccountState(existing, provider);
          if (state.status === "BLOCKED") throw new Error(state.message);
          if (state.status === "READY") return null;
          const newId = generateId();
          tx.insert(accounts)
            .values({
              id: newId,
              name: config.name,
              provider,
              type: config.type,
              currency: "KES",
              accountIdentifier: null,
              ...getDiscoveredAccountOpeningFields(),
              isArchived: false,
            })
            .run();
          return newId;
        },
        { behavior: "immediate" },
      );
      await queryClient.invalidateQueries();
      if (mounted.current && id) choose(provider, id);
      if (mounted.current && !id)
        setError(
          "An account already exists. Select it from the refreshed list.",
        );
    } catch {
      if (mounted.current)
        setError(
          "Could not set up this account. Please check your accounts and try again.",
        );
    } finally {
      end();
    }
  }

  async function runImport() {
    if (!ready || !analysis || !begin("importing")) return;
    const current = getStatementImportWindow(new Date());
    if (
      current.startDate.getTime() !==
      analysis.normalized.window.startDate.getTime()
    ) {
      setError(
        "The calendar month changed. Analyze the statement again before importing.",
      );
      end();
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setCancelRequested(false);
    setReport(null);
    setProgress(null);

    try {
      const { db } = await getDatabase();
      // Revalidate choices against current database records, not stale UI data.
      const latest = db.select().from(accounts).all();
      if (
        !eligibleAccounts(latest, "MPESA").some(
          (a) => a.id === selection.accountId,
        ) ||
        (related.MSHWARI &&
          !eligibleAccounts(latest, "MSHWARI").some(
            (a) => a.id === selection.mShwariAccountId,
          )) ||
        (related.ZIIDI &&
          !eligibleAccounts(latest, "ZIIDI").some(
            (a) => a.id === selection.ziidiAccountId,
          ))
      ) {
        throw new Error(
          "An account is no longer available. Refresh account selection.",
        );
      }
      if (mounted.current) setLockedWallet(selection.accountId);
      const result = await importStatementTransactions(
        db,
        analysis.mapping.mapped,
        { ...selection },
        {
          now: current.asOf,
          signal: controller.signal,
          onProgress: (value) => {
            if (mounted.current) setProgress(value);
          },
        },
      );
      if (__DEV__) {
        logStatementImportIssues(analysis, result);
      }
      if (mounted.current) setReport(result);
    } catch (error) {
      if (__DEV__) {
        logStatementDiagnostic("Import aborted", {
          errorType: error instanceof Error ? error.name : typeof error,
        });
      }
      if (mounted.current)
        setError(
          "Import could not finish. You can safely retry; already imported records will be skipped.",
        );
    } finally {
      controllerRef.current = null;
      try {
        await queryClient.invalidateQueries();
      } catch {
        if (mounted.current)
          setError(
            "Your import may be saved. Reopen the dashboard to refresh your records.",
          );
      }
      end();
    }
  }

  const text = { color: colors.text };
  const muted = { color: colors.textMuted };
  const panel = { borderColor: colors.border, backgroundColor: colors.surface };

  async function contactSupport() {
    if (!/^[1-9]\d{7,14}$/.test(SUPPORT_WHATSAPP_NUMBER)) {
      Alert.alert(
        "Cannot contact support directly. Please manually message the support number in WhatsApp.",
      );
      return;
    }
    try {
      const message = encodeURIComponent(
        "Hi, I need help importing an M-Pesa statement into PesaFlow.",
      );
      await Linking.openURL(
        `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${message}`,
      );
    } catch {
      Alert.alert("Could not open WhatsApp", "Please try again.");
    }
  }

  function accountPicker(provider: Provider, id?: string) {
    const state = getSingleAccountState(rows, provider);
    const options = eligibleAccounts(rows, provider);
    const disabled = !!busy || (provider === "MPESA" && lockedWallet !== null);
    return (
      <View style={styles.group}>
        {options.map((account) => (
          <Pressable
            key={account.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: account.id === id, disabled }}
            disabled={disabled}
            onPress={() => choose(provider, account.id)}
            style={[
              styles.accountRow,
              {
                borderColor: account.id === id ? colors.primary : colors.border,
                backgroundColor:
                  account.id === id ? colors.primarySoft : colors.background,
              },
            ]}
          >
            <View
              style={[
                styles.radio,
                {
                  borderColor:
                    account.id === id ? colors.primary : colors.textMuted,
                },
              ]}
            >
              {account.id === id && (
                <View
                  style={[styles.radioDot, { backgroundColor: colors.primary }]}
                />
              )}
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[styles.heading, text]}>{account.name}</Text>
              {account.accountIdentifier ? (
                <Text style={[styles.body, muted]}>
                  {account.accountIdentifier}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ))}
        {state.status === "BLOCKED" && (
          <Text style={[styles.body, { color: colors.danger }]}>
            {ACCOUNT_CONFIG[provider].name} is unavailable. Check your accounts
            in PesaFlow.
          </Text>
        )}
        {state.status === "MISSING" &&
          !accountQuery.isPending &&
          !accountQuery.isError && (
            <Action
              secondary
              title={`Set up ${ACCOUNT_CONFIG[provider].name}`}
              disabled={disabled}
              onPress={() => createAccount(provider)}
            />
          )}
      </View>
    );
  }

  const supportConfigured = /^[1-9]\d{7,14}$/.test(SUPPORT_WHATSAPP_NUMBER);
  const resultCovered = report ? report.imported + report.duplicates : 0;
  const resultIncomplete =
    !!report &&
    (report.failed > 0 ||
      report.reviewRequired > 0 ||
      report.remaining > 0 ||
      !!coverage?.uncertain ||
      resultCovered < (coverage?.total ?? 0));
  const resultLowCoverage =
    !!report &&
    (!!coverage?.uncertain ||
      resultCovered / Math.max(1, coverage?.total ?? report.total) <
        MIN_IMPORT_COVERAGE);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: "Import statement",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}
      >
        <Text style={[styles.title, text]}>Import M-Pesa statement</Text>
        <Text style={[styles.body, muted]}>
          Add transactions from the previous and current calendar months.
        </Text>

        {!analysis && (
          <View style={[styles.panel, panel]}>
            <View style={styles.hero}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <AntDesign name="profile" size={28} color={colors.primary} />
              </View>
              <Text style={[styles.heading, text]}>Select your statement</Text>
              <Text style={[styles.body, muted, { textAlign: "center" }]}>
                Choose your M-Pesa PDF. Enter its password if required.
              </Text>
            </View>
            <TextInput
              value={password}
              onChangeText={setPassword}
              editable={!busy}
              placeholder="PDF password (optional)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              style={[
                styles.input,
                text,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.background,
                },
              ]}
            />
            <Action
              title={busy === "analyzing" ? "Reading statement…" : "Choose PDF"}
              disabled={!!busy || !isPDFReaderAvailable() || cleanupWarning}
              onPress={() => void analyze()}
            />
            {busy === "analyzing" && (
              <View style={styles.inline}>
                <ActivityIndicator color={colors.primary} />
                <Text style={muted}>
                  {pageProgress
                    ? `Reading page ${pageProgress.processedPages} of ${pageProgress.totalPages}…`
                    : "Reading statement…"}
                </Text>
              </View>
            )}
            {!isPDFReaderAvailable() && (
              <Text style={[styles.body, { color: colors.danger }]}>
                Statement import is unavailable on this device.
              </Text>
            )}
          </View>
        )}

        {cleanupWarning && (
          <View style={[styles.panel, panel]}>
            <Text style={[styles.body, text]}>
              Could not remove the temporary statement copy. Please retry before
              continuing.
            </Text>
            <Action
              secondary
              title="Retry"
              disabled={!!busy}
              onPress={() => removeTemporaryFile()}
            />
          </View>
        )}

        {error && (
          <View style={[styles.panel, panel]}>
            <Text
              accessibilityRole="alert"
              style={[styles.body, { color: colors.danger }]}
            >
              {error}
            </Text>
            {supportConfigured && (
              <Action
                secondary
                title="Contact support on WhatsApp"
                disabled={!!busy}
                onPress={() => void contactSupport()}
              />
            )}
          </View>
        )}

        {analysis && coverage && !report && busy !== "importing" && (
          <>
            <View style={[styles.panel, panel, styles.summary]}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <AntDesign name="profile" size={28} color={colors.primary} />
              </View>
              <Text style={[styles.count, { color: colors.primary }]}>
                {coverage.count.toLocaleString("en-KE")}
              </Text>
              <Text style={[styles.heading, text]}>
                {coverage.count === 1 ? "Transaction" : "Transactions"} ready to
                import
              </Text>
              {coverage.count > 0 && (
                <Text style={[styles.body, muted]}>
                  Already saved transactions will be skipped.
                </Text>
              )}
            </View>

            {coverage.count === 0 ? (
              <View style={[styles.panel, panel]}>
                <Text style={[styles.heading, text]}>
                  No transactions ready
                </Text>
                <Text style={[styles.body, muted]}>
                  Try an M-Pesa PDF covering the supported dates, or contact
                  support for help.
                </Text>
                {supportConfigured && (
                  <Action
                    secondary
                    title="Contact support on WhatsApp"
                    onPress={() => void contactSupport()}
                  />
                )}
              </View>
            ) : (
              <>
                <View style={[styles.panel, panel]}>
                  <Text style={[styles.heading, text]}>Confirm accounts</Text>
                  {accountQuery.isPending ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : accountQuery.isError ? (
                    <Action
                      secondary
                      title="Retry loading accounts"
                      disabled={!!busy}
                      onPress={() => void accountQuery.refetch()}
                    />
                  ) : (
                    <>
                      {accountPicker("MPESA", selection.accountId)}
                      {related.MSHWARI &&
                        accountPicker("MSHWARI", selection.mShwariAccountId)}
                      {related.ZIIDI &&
                        accountPicker("ZIIDI", selection.ziidiAccountId)}
                    </>
                  )}
                  <Confirmation
                    checked={confirmed}
                    disabled={!!busy || !accountsReady}
                    onPress={() => setConfirmed((value) => !value)}
                  />
                </View>
                {requiresWarning && (
                  <View
                    style={[
                      styles.panel,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.warning,
                      },
                    ]}
                  >
                    <View style={styles.inline}>
                      <AntDesign
                        name="warning"
                        size={23}
                        color={colors.warning}
                      />
                      <Text style={[styles.heading, text, { flex: 1 }]}>
                        Some records may be missing
                      </Text>
                    </View>
                    <Text style={[styles.body, muted]}>
                      We could not reliably read enough of this statement. You
                      can import the available transactions, but your totals and
                      insights may be incomplete or inaccurate.
                    </Text>
                    {supportConfigured && (
                      <Action
                        secondary
                        title="Contact support on WhatsApp"
                        disabled={!!busy}
                        onPress={() => void contactSupport()}
                      />
                    )}
                  </View>
                )}
                <Action
                  title={
                    requiresWarning
                      ? `Import anyway (${coverage.count})`
                      : `Import ${coverage.count} ${coverage.count === 1 ? "transaction" : "transactions"}`
                  }
                  disabled={!ready}
                  onPress={() => void runImport()}
                />
              </>
            )}
            <Action
              secondary
              title="Choose another statement"
              disabled={!!busy}
              onPress={() => {
                resetAnalysis();
                setPassword("");
                setError(null);
              }}
            />
          </>
        )}

        {busy === "importing" && (
          <View style={[styles.panel, panel]}>
            <View style={styles.hero}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.heading, text]}>
                Importing transactions…
              </Text>
              <Text style={muted}>
                {progress
                  ? `${progress.processed} of ${progress.total}`
                  : "Preparing your import"}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.border }]}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: colors.primary,
                    width: `${progress?.total ? Math.min(100, (progress.processed / progress.total) * 100) : 0}%`,
                  },
                ]}
              />
            </View>
            <Action
              secondary
              title={cancelRequested ? "Stopping…" : "Cancel import"}
              disabled={cancelRequested || !controllerRef.current}
              onPress={() => {
                controllerRef.current?.abort();
                setCancelRequested(true);
              }}
            />
            <Text style={[styles.body, muted]}>
              Transactions already saved will be kept.
            </Text>
          </View>
        )}

        {report && busy !== "importing" && (
          <View style={[styles.panel, panel, styles.summary]}>
            <View
              style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}
            >
              <AntDesign
                name={
                  report.status === "CANCELLED" || resultLowCoverage
                    ? "profile"
                    : "check-circle"
                }
                size={29}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.count, { color: colors.primary }]}>
              {report.imported.toLocaleString("en-KE")}
            </Text>
            <Text style={[styles.heading, text]}>
              {report.imported === 1
                ? "Transaction imported"
                : "Transactions imported"}
            </Text>
            {report.status === "CANCELLED" && (
              <Text style={[styles.body, muted]}>
                Import stopped. Saved transactions are retained.
              </Text>
            )}
            {report.duplicates > 0 && (
              <Text style={[styles.body, muted]}>
                {report.duplicates} already in PesaFlow
              </Text>
            )}
            {resultIncomplete && report.status !== "CANCELLED" && (
              <Text
                style={[
                  styles.body,
                  {
                    color: resultLowCoverage
                      ? colors.warning
                      : colors.textMuted,
                    textAlign: "center",
                  },
                ]}
              >
                {resultLowCoverage
                  ? "Some records are missing. Your totals and insights may be incomplete or inaccurate."
                  : "Some records could not be included."}
              </Text>
            )}
            {resultLowCoverage && supportConfigured && (
              <Action
                secondary
                title="Contact support on WhatsApp"
                disabled={!!busy}
                onPress={() => void contactSupport()}
              />
            )}
            {report.remaining > 0 ||
            report.failed > 0 ||
            report.reviewRequired > 0 ? (
              <Action
                secondary
                title="Retry import"
                disabled={!ready}
                onPress={() => void runImport()}
              />
            ) : null}
            <Action
              title="View Insights"
              disabled={!!busy}
              onPress={() => {
                router.replace("/(tabs)/insights");
              }}
            />
            <Action
              secondary
              title="Import another statement"
              disabled={!!busy}
              onPress={() => {
                resetAnalysis();
                setPassword("");
                setError(null);
              }}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
    paddingBottom: 44,
  },
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  heading: { fontSize: 16, fontWeight: "600" },
  panel: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 14 },
  group: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, padding: 14, minHeight: 52 },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    minHeight: 56,
  },
  radio: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  confirmation: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 15,
    minHeight: 76,
  },
  checkbox: {
    width: 30,
    height: 30,
    borderWidth: 2,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmationText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
  },
  action: {
    minHeight: 52,
    padding: 14,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "stretch",
  },
  hero: { alignItems: "center", gap: 10, paddingVertical: 8 },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { fontSize: 14, lineHeight: 21 },
  inline: { flexDirection: "row", alignItems: "center", gap: 10 },
  summary: { alignItems: "center", paddingVertical: 24 },
  count: {
    fontSize: 48,
    fontWeight: "700",
    letterSpacing: -1.5,
    fontVariant: ["tabular-nums"],
  },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
});
