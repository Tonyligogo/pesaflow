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
import { Stack } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
const money = (amount: number) =>
  `KES ${(amount / 100).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const kenyaDate = (date: Date) =>
  new Date(date.getTime() + 3 * 3600000).toISOString().slice(0, 10);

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
  const [partialConfirmed, setPartialConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleanupWarning, setCleanupWarning] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [previewLimit, setPreviewLimit] = useState(15);
  const [issueLimit, setIssueLimit] = useState(15);
  const [resultLimit, setResultLimit] = useState(15);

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
  const valid = (provider: Provider, id?: string) =>
    eligibleAccounts(rows, provider).some((a) => a.id === id);
  const walletValid = valid("MPESA", selection.accountId);
  const mShwariValid =
    !related.MSHWARI || valid("MSHWARI", selection.mShwariAccountId);
  const ziidiValid = !related.ZIIDI || valid("ZIIDI", selection.ziidiAccountId);
  const issueCount = analysis
    ? analysis.normalized.extractionIssues.length +
      analysis.normalized.issues.length +
      analysis.mapping.issues.length
    : 0;
  const ready =
    !!mapped?.length &&
    !busy &&
    !accountQuery.isError &&
    !accountQuery.isPending &&
    walletValid &&
    mShwariValid &&
    ziidiValid &&
    confirmed &&
    (issueCount === 0 || partialConfirmed) &&
    !cleanupWarning;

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
    setPartialConfirmed(false);
    setSelection({ accountId: "" });
    setLockedWallet(null);
    setPreviewLimit(15);
    setIssueLimit(15);
    setResultLimit(15);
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
      setAnalysis({
        normalized,
        mapping: mapMPesaStatementTransactions(normalized.transactions),
      });
    } catch (cause) {
      // The native reader exposes user-facing errors. Never log PDF content or passwords.
      if (mounted.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not analyze the statement.",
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
    setPartialConfirmed(false);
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
          "Could not create or refresh the account. Check for an archived, incompatible or duplicate account before retrying.",
        );
    } finally {
      end();
    }
  }
  function confirmCreate(provider: Provider) {
    Alert.alert(
      `Create ${ACCOUNT_CONFIG[provider].name} account?`,
      "Only create this if it belongs to you and is the account used by this statement. Its opening balance will remain unknown.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Create",
          onPress: () => {
            void createAccount(provider);
          },
        },
      ],
    );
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
    setResultLimit(15);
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
      if (mounted.current) setReport(result);
    } catch {
      if (mounted.current)
        setError(
          "Import could not finish. Some transactions may already be saved. Refresh accounts and retry; duplicates will be checked.",
        );
    } finally {
      controllerRef.current = null;
      try {
        await queryClient.invalidateQueries();
      } catch {
        if (mounted.current)
          setError(
            "Import finished, but dashboard refresh failed. Reload the dashboard; do not assume the import was rolled back.",
          );
      }
      end();
    }
  }

  const text = { color: colors.text };
  const muted = { color: colors.textMuted };
  const panel = { borderColor: colors.border, backgroundColor: colors.surface };

  function accountPicker(provider: Provider, id?: string) {
    const state = getSingleAccountState(rows, provider);
    const options = eligibleAccounts(rows, provider);
    const disabled = !!busy || (provider === "MPESA" && lockedWallet !== null);
    return (
      <View style={styles.group}>
        <Text style={[styles.heading, text]}>
          {ACCOUNT_CONFIG[provider].name}
        </Text>
        {options.map((account) => (
          <Pressable
            key={account.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: account.id === id, disabled }}
            disabled={disabled}
            onPress={() => choose(provider, account.id)}
            style={[
              styles.choice,
              {
                borderColor: account.id === id ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={text}>
              {account.id === id ? "◉" : "○"} {account.name}
            </Text>
            {account.accountIdentifier ? (
              <Text style={muted}>Identifier: {account.accountIdentifier}</Text>
            ) : (
              <Text style={muted}>No account identifier saved</Text>
            )}
          </Pressable>
        ))}
        {provider === "MPESA" && lockedWallet && (
          <Text style={muted}>
            Wallet locked for this import session. If you selected the wrong
            wallet, correct the saved records before starting another import.
          </Text>
        )}
        {state.status === "BLOCKED" && (
          <Text style={{ color: colors.danger }}>{state.message}</Text>
        )}
        {state.status === "MISSING" &&
          !accountQuery.isPending &&
          !accountQuery.isError && (
            <Action
              secondary
              title={`Create ${ACCOUNT_CONFIG[provider].name} account`}
              disabled={disabled}
              onPress={() => confirmCreate(provider)}
            />
          )}
      </View>
    );
  }
  const upstreamIssues = analysis
    ? [
        ...analysis.normalized.extractionIssues.map((i) => ({
          label: `Page ${i.pageNumber}: ${i.code}`,
          detail: i.message,
        })),
        ...analysis.normalized.issues.map((i) => ({
          label: `${i.reference}: ${i.code}`,
          detail: `${i.message}\n${i.rows.map((r) => r.details).join("\n")}`,
        })),
        ...analysis.mapping.issues.map((i) => ({
          label: `${i.source.reference}: ${i.reason}`,
          detail: `${i.message}\n${i.source.description}`,
        })),
      ]
    : [];
  const unresolved =
    report?.results.filter(
      (i) =>
        i.result.status === "FAILED" || i.result.status === "REVIEW_REQUIRED",
    ) ?? [];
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
          Bring historical transactions into PesaFlow. Only the previous and
          current calendar months are eligible.
        </Text>
        {!isPDFReaderAvailable() && (
          <Text style={{ color: colors.danger }}>
            PDF extraction is not available on this build.
          </Text>
        )}
        <View style={[styles.panel, panel]}>
          <View style={styles.hero}>
            <View
              style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}
            >
              <AntDesign name="profile" size={27} color={colors.primary} />
            </View>
            <Text style={[styles.heading, text]}>1. Analyze statement</Text>
            <Text style={[styles.body, muted, { textAlign: "center" }]}>
              Select your own M-Pesa PDF. Enter its password below if it is
              protected.
            </Text>
          </View>
          <TextInput
            value={password}
            onChangeText={setPassword}
            editable={!busy}
            placeholder="PDF password (if required)"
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
            title={
              busy === "analyzing" ? "Analyzing…" : "Select PDF and analyze"
            }
            disabled={!!busy || !isPDFReaderAvailable() || cleanupWarning}
            onPress={() => void analyze()}
          />
          {busy === "analyzing" && (
            <View style={styles.inline}>
              <ActivityIndicator color={colors.primary} />
              <Text style={muted}>
                {pageProgress
                  ? `Pages: ${pageProgress.processedPages}/${pageProgress.totalPages}`
                  : "Reading statement…"}
              </Text>
            </View>
          )}
          {cleanupWarning && (
            <>
              <Text style={{ color: colors.danger }}>
                The temporary PDF could not be deleted. Retry cleanup before
                importing or selecting another file.
              </Text>
              <Action
                secondary
                title="Retry PDF cleanup"
                disabled={!!busy}
                onPress={() => removeTemporaryFile()}
              />
            </>
          )}
        </View>
        {error && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {error}
          </Text>
        )}
        {analysis && (
          <>
            <View style={[styles.panel, panel]}>
              <Text style={[styles.heading, text]}>2. Analysis summary</Text>
              <Text style={text}>
                From {kenyaDate(analysis.normalized.window.startDate)} through{" "}
                {kenyaDate(analysis.normalized.window.asOf)} (Kenya time)
              </Text>
              <Text style={text}>
                Detected receipts: {analysis.normalized.totalReferences}
              </Text>
              <Text style={text}>
                Outside import window:{" "}
                {analysis.normalized.skippedOutsideWindow}
              </Text>
              <Text style={text}>
                Mapped and eligible: {analysis.mapping.mapped.length}
              </Text>
              <Text style={text}>
                Mapped with review flags: {analysis.mapping.mappedNeedsReview}
              </Text>
              <Text style={text}>
                Extraction issues: {analysis.normalized.extractionIssues.length}{" "}
                · Normalization issues: {analysis.normalized.issues.length} ·
                Mapping issues: {analysis.mapping.issues.length}
              </Text>
              {upstreamIssues.slice(0, issueLimit).map((issue, index) => (
                <View key={index} style={styles.group}>
                  <Text style={{ color: colors.danger }}>{issue.label}</Text>
                  <Text selectable style={muted}>
                    {issue.detail}
                  </Text>
                </View>
              ))}
              {upstreamIssues.length > issueLimit && (
                <Action
                  secondary
                  title="Show more analysis issues"
                  onPress={() => setIssueLimit((n) => n + 15)}
                  disabled={!!busy}
                />
              )}
            </View>
            <View style={[styles.panel, panel]}>
              <Text style={[styles.heading, text]}>3. Select accounts</Text>
              <Text style={muted}>
                Compare the owner and phone number printed on the original PDF
                to your own wallet. PesaFlow does not automatically verify
                statement ownership.
              </Text>
              {accountQuery.isPending ? (
                <Text style={text}>Loading accounts…</Text>
              ) : accountQuery.isError ? (
                <Action
                  secondary
                  title="Retry loading accounts"
                  onPress={() => void accountQuery.refetch()}
                  disabled={!!busy}
                />
              ) : (
                <>
                  {accountPicker("MPESA", selection.accountId)}
                  {related.MSHWARI &&
                    accountPicker("MSHWARI", selection.mShwariAccountId)}
                  {related.ZIIDI &&
                    accountPicker("ZIIDI", selection.ziidiAccountId)}
                  <Action
                    secondary
                    title="Refresh accounts"
                    disabled={!!busy}
                    onPress={() => {
                      setConfirmed(false);
                      setPartialConfirmed(false);
                      void accountQuery.refetch();
                    }}
                  />
                </>
              )}
            </View>
            <View style={[styles.panel, panel]}>
              <Text style={[styles.heading, text]}>4. Preview</Text>
              <Text style={muted}>
                These are candidate transactions, not yet saved. Duplicate and
                account checks happen during import.
              </Text>
              {analysis.mapping.mapped
                .slice(0, previewLimit)
                .map(({ transaction: t }, index) => (
                  <View
                    key={`${t.reference}-${index}`}
                    style={[styles.preview, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.heading, text]}>
                      {t.counterparty ?? t.operation}
                    </Text>
                    <Text style={text}>
                      {t.direction === "DEBIT" ? "−" : "+"}
                      {money(t.amount)}
                    </Text>
                    <Text style={muted}>
                      {kenyaDate(t.transactedAt)} · {t.reference} ·{" "}
                      {t.operation}
                    </Text>
                    <Text style={muted}>
                      Fee: {t.fee === null ? "Unknown" : money(t.fee)} · Type:{" "}
                      {t.suggestedType}
                    </Text>
                    {t.needsReview && (
                      <Text style={muted}>Requires review if saved</Text>
                    )}
                  </View>
                ))}
              {analysis.mapping.mapped.length > previewLimit && (
                <Action
                  secondary
                  title="Show more transactions"
                  disabled={!!busy}
                  onPress={() => setPreviewLimit((n) => n + 15)}
                />
              )}
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: confirmed,
                  disabled:
                    !!busy || !walletValid || !mShwariValid || !ziidiValid,
                }}
                disabled={
                  !!busy || !walletValid || !mShwariValid || !ziidiValid
                }
                onPress={() => setConfirmed((value) => !value)}
                style={styles.choice}
              >
                <Text style={text}>
                  {confirmed ? "☑" : "☐"} I confirm this is my statement and all
                  selected accounts belong to it.
                </Text>
              </Pressable>
              {issueCount > 0 && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked: partialConfirmed,
                    disabled: !!busy,
                  }}
                  disabled={!!busy}
                  onPress={() => setPartialConfirmed((value) => !value)}
                  style={styles.choice}
                >
                  <Text style={text}>
                    {partialConfirmed ? "☑" : "☐"} Continue with mapped
                    transactions only. Analysis issues will not be imported and
                    may require a later review.
                  </Text>
                </Pressable>
              )}
              <Action
                title={
                  report
                    ? "Run import again"
                    : `Import ${analysis.mapping.mapped.length} candidate transactions`
                }
                disabled={!ready}
                onPress={() => void runImport()}
              />
            </View>
            {(busy === "importing" || report) && (
              <View style={[styles.panel, panel]}>
                <Text style={[styles.heading, text]}>
                  {report ? "5. Import summary" : "5. Importing"}
                </Text>
                {progress && (
                  <>
                    <Text style={text}>
                      {progress.processed}/{progress.total} processed
                    </Text>
                    <View
                      style={{
                        height: 8,
                        backgroundColor: colors.border,
                        borderRadius: 4,
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          height: 8,
                          width: `${progress.total ? (progress.processed / progress.total) * 100 : 0}%`,
                          backgroundColor: colors.primary,
                        }}
                      />
                    </View>
                  </>
                )}
                {busy === "importing" && (
                  <>
                    <Action
                      secondary
                      title={cancelRequested ? "Stopping…" : "Cancel import"}
                      disabled={cancelRequested || !controllerRef.current}
                      onPress={() => {
                        controllerRef.current?.abort();
                        setCancelRequested(true);
                      }}
                    />
                    <Text style={muted}>
                      Cancellation stops after the current item. Already saved
                      items remain. Leaving this screen also requests
                      cancellation.
                    </Text>
                  </>
                )}
                {report && (
                  <>
                    <Text style={text}>
                      {report.status === "CANCELLED"
                        ? "Cancelled — completed items retained"
                        : "Batch completed"}
                    </Text>
                    <Text style={text}>Imported: {report.imported}</Text>
                    <Text style={text}>Duplicates: {report.duplicates}</Text>
                    <Text style={text}>
                      Blocked for review: {report.reviewRequired}
                    </Text>
                    <Text style={text}>Failed: {report.failed}</Text>
                    <Text style={text}>
                      Imported with review flags: {report.importedNeedsReview}{" "}
                      (included in imported)
                    </Text>
                    <Text style={text}>Not processed: {report.remaining}</Text>
                    {unresolved
                      .slice(0, resultLimit)
                      .map(({ index, result }) => (
                        <View key={index} style={styles.group}>
                          <Text style={{ color: colors.danger }}>
                            {analysis.mapping.mapped[index]?.transaction
                              .reference ?? `Item ${index + 1}`}
                            : {result.status}
                          </Text>
                          {result.status === "FAILED" && (
                            <Text style={muted}>
                              {result.code}: {result.message}
                            </Text>
                          )}
                          {result.status === "REVIEW_REQUIRED" && (
                            <Text style={muted}>
                              {result.reason}: {result.message}
                            </Text>
                          )}
                        </View>
                      ))}
                    {unresolved.length > resultLimit && (
                      <Action
                        secondary
                        title="Show more import issues"
                        disabled={!!busy}
                        onPress={() => setResultLimit((n) => n + 15)}
                      />
                    )}
                    <Text style={muted}>
                      You can retry the same statement after correcting issues.
                      Confirmed duplicates will be skipped.
                    </Text>
                  </>
                )}
              </View>
            )}
            <Action
              secondary
              title="Clear statement from screen"
              disabled={!!busy}
              onPress={() => {
                resetAnalysis();
                setPassword("");
                setError(null);
              }}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 18,
    paddingBottom: 40,
  },
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  heading: { fontSize: 16, fontWeight: "600" },
  panel: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 },
  group: { gap: 5 },
  input: { borderWidth: 1, borderRadius: 12, padding: 14, minHeight: 48 },
  choice: {
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  action: {
    minHeight: 48,
    padding: 13,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  hero: { alignItems: "center", gap: 10, paddingVertical: 8 },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { fontSize: 13, lineHeight: 20 },
  inline: { flexDirection: "row", alignItems: "center", gap: 10 },
  step: {
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  preview: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    gap: 4,
  },
});
