import { useMemo, useRef, useState } from "react";

import {
  ActivityIndicator,
  Button,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import * as DocumentPicker from "expo-document-picker";

import { File } from "expo-file-system";

import { extractMPesaStatementRows } from "@/parsers/statements/mpesa/extract-rows";
import {
  readMPesaStatement,
  type StatementReadProgress,
} from "@/services/statements/read-mpesa-statement";
import {
  isPDFReaderAvailable,
  readPDFPage,
  type PDFExtractedPage,
} from "../../modules/pesaflow-pdf";

import { normalizeMPesaStatementRows } from "@/parsers/statements/mpesa/normalize-rows";

import { mapMPesaStatementTransactions } from "@/parsers/statements/mpesa";
import type { StatementNormalizationResult } from "@/parsers/statements/types";

export default function StatementTestScreen() {
  const [password, setPassword] = useState("");

  const [pageNumber, setPageNumber] = useState("1");

  const [isLoading, setIsLoading] = useState(false);

  const [result, setResult] = useState<PDFExtractedPage | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [cleanupWarning, setCleanupWarning] = useState(false);

  const [showPositions, setShowPositions] = useState(false);

  const [normalizationResult, setNormalizationResult] =
    useState<StatementNormalizationResult | null>(null);

  const [readProgress, setReadProgress] =
    useState<StatementReadProgress | null>(null);

  const busyRef = useRef(false);

  const available = isPDFReaderAvailable();

  async function handleExtract() {
    if (busyRef.current || !available) return;

    const requestedPage = Number(pageNumber);

    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
      setError("Enter a valid page number.");
      return;
    }

    busyRef.current = true;

    setIsLoading(true);
    setError(null);
    setResult(null);
    setCleanupWarning(false);
    setShowPositions(false);

    let cachedFile: File | null = null;

    try {
      // Select the PDF and create a temporary copy.
      const picked = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (picked.canceled) {
        return;
      }

      const asset = picked.assets[0];

      cachedFile = new File(asset.uri);

      // Unlock and extract the requested page.
      const extracted = await readPDFPage(asset.uri, password, requestedPage);

      setResult(extracted);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not extract the PDF.",
      );
    } finally {
      // Delete the temporary cached PDF.
      try {
        if (cachedFile?.exists) {
          cachedFile.delete();
        }
      } catch {
        setCleanupWarning(true);
      }

      setPassword("");
      setIsLoading(false);
      setNormalizationResult(null);
      setReadProgress(null);

      busyRef.current = false;
    }
  }

  function clearResult() {
    setResult(null);
    setError(null);
    setShowPositions(false);
    setPassword("");
    setNormalizationResult(null);
    setReadProgress(null);
  }

  // Keep this diagnostic screen development-only.
  if (!__DEV__) {
    return null;
  }
  async function handleAnalyzeStatement() {
    if (busyRef.current || !available) return;

    busyRef.current = true;

    setIsLoading(true);
    setError(null);
    setResult(null);
    setNormalizationResult(null);
    setReadProgress(null);
    setCleanupWarning(false);
    setShowPositions(false);

    let cachedFile: File | null = null;

    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (picked.canceled) {
        return;
      }

      const asset = picked.assets[0];

      cachedFile = new File(asset.uri);

      // Freeze the import window for this session.
      const now = new Date();

      const pages = await readMPesaStatement(asset.uri, password, {
        onProgress: setReadProgress,
      });

      const normalized = normalizeMPesaStatementRows(pages, {
        now,
        completeDocument: true,
      });

      setNormalizationResult(normalized);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not analyze the statement.",
      );
    } finally {
      try {
        if (cachedFile?.exists) {
          cachedFile.delete();
        }
      } catch {
        setCleanupWarning(true);
      }

      setPassword("");
      setIsLoading(false);

      busyRef.current = false;
    }
  }
  const statementRows = result
    ? extractMPesaStatementRows({
        pageNumber: result.pageNumber,
        text: result.text,
      })
    : null;

  const mappingReport = useMemo(() => {
    if (!normalizationResult) {
      return null;
    }

    return mapMPesaStatementTransactions(normalizationResult.transactions);
  }, [normalizationResult]);

  const operationCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    if (!mappingReport) {
      return counts;
    }

    for (const item of mappingReport.mapped) {
      const operation = item.transaction.operation;

      counts[operation] = (counts[operation] ?? 0) + 1;
    }

    return counts;
  }, [mappingReport]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.container}
    >
      <Text style={styles.heading}>PDF extraction test</Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Native PDF reader</Text>

        <Text>Status: {available ? "Available" : "Unavailable"}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Select statement</Text>

        <Text>Statement password</Text>

        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder="Enter PDF password"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isLoading}
        />

        <Text>Page number</Text>

        <TextInput
          style={styles.input}
          value={pageNumber}
          onChangeText={setPageNumber}
          keyboardType="number-pad"
          editable={!isLoading}
        />

        <Button
          title={isLoading ? "Extracting..." : "Select PDF and extract"}
          disabled={!available || isLoading}
          onPress={() => {
            void handleExtract();
          }}
        />

        <Button
          title="Analyze entire statement"
          disabled={!available || isLoading}
          onPress={() => {
            void handleAnalyzeStatement();
          }}
        />

        {isLoading && readProgress && (
          <Text>
            Processing pages: {readProgress.processedPages}
            {" / "}
            {readProgress.totalPages}
          </Text>
        )}

        {isLoading && <ActivityIndicator />}

        {error && <Text style={styles.error}>{error}</Text>}

        {cleanupWarning && (
          <Text style={styles.warning}>
            Could not remove the temporary PDF copy.
          </Text>
        )}
      </View>

      {result && (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Document information</Text>

            <Text>Encrypted: {result.isEncrypted ? "Yes" : "No"}</Text>

            <Text>Total pages: {result.pageCount}</Text>

            <Text>Extracted page: {result.pageNumber}</Text>

            <Text>Characters: {result.text.length}</Text>

            <Text>Positioned lines: {result.lines.length}</Text>

            <Text>Width: {result.width.toFixed(2)}</Text>

            <Text>Height: {result.height.toFixed(2)}</Text>

            <Text>
              Origin: {result.x}, {result.y}
            </Text>

            <Text>Rotation: {result.rotation}°</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Raw extracted text</Text>

            {/* <Text selectable style={styles.extractedText}>
              {result.text}
            </Text> */}
          </View>

          <Button
            title={
              showPositions ? "Hide positioned text" : "Show positioned text"
            }
            onPress={() => setShowPositions((current) => !current)}
          />

          <Button
            title="Clear extracted data"
            onPress={clearResult}
            disabled={isLoading}
          />

          {statementRows && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Statement row extraction</Text>

              <Text>Detected rows: {statementRows.detectedRowCount}</Text>

              <Text>Successfully extracted: {statementRows.rows.length}</Text>

              <Text>Failed rows: {statementRows.issues.length}</Text>

              <Text>
                Unique references:{" "}
                {new Set(statementRows.rows.map((row) => row.reference)).size}
              </Text>

              {statementRows.issues.length > 0 && (
                <View style={{ gap: 12 }}>
                  <Text style={styles.error}>Extraction issues</Text>

                  {statementRows.issues.map((issue, index) => (
                    <View key={index} style={{ gap: 4 }}>
                      <Text>{issue.reference ?? "Unknown reference"}</Text>

                      <Text style={styles.error}>{issue.message}</Text>

                      <Text selectable>{issue.rawText}</Text>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.sectionTitle}>Extracted rows</Text>

              {statementRows.rows.map((row) => (
                <View
                  key={`${row.pageNumber}-${row.rowIndex}`}
                  style={{
                    borderBottomWidth: 1,
                    borderBottomColor: "#E5E7EB",
                    paddingVertical: 10,
                    gap: 4,
                  }}
                >
                  <Text style={{ fontWeight: "600" }}>{row.reference}</Text>

                  <Text>{row.details}</Text>

                  <Text>{row.completedAt.toISOString()}</Text>

                  <Text>
                    Paid in:{" "}
                    {row.paidIn === null ? "—" : (row.paidIn / 100).toFixed(2)}
                  </Text>

                  <Text>
                    Withdrawn:{" "}
                    {row.withdrawn === null
                      ? "—"
                      : (row.withdrawn / 100).toFixed(2)}
                  </Text>

                  <Text>Balance: {(row.balance / 100).toFixed(2)}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
      {normalizationResult && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Statement normalization</Text>

          <Text>
            Detected references: {normalizationResult.totalReferences}
          </Text>

          <Text>
            Eligible transactions: {normalizationResult.transactions.length}
          </Text>

          <Text>
            Outside import window: {normalizationResult.skippedOutsideWindow}
          </Text>

          <Text>
            Extraction issues: {normalizationResult.extractionIssues.length}
          </Text>

          <Text>Normalization issues: {normalizationResult.issues.length}</Text>

          <Text>
            Explicit transaction charges:{" "}
            {
              normalizationResult.transactions.filter(
                (transaction) => transaction.feeEvidence === "EXPLICIT_CHARGE",
              ).length
            }
          </Text>

          <Text>
            Reconciled zero fees:{" "}
            {
              normalizationResult.transactions.filter(
                (transaction) =>
                  transaction.feeEvidence === "BALANCE_RECONCILED",
              ).length
            }
          </Text>

          <Text>
            Unknown fees:{" "}
            {
              normalizationResult.transactions.filter(
                (transaction) => transaction.fee === null,
              ).length
            }
          </Text>

          <Text style={styles.sectionTitle}>Transaction preview</Text>

          {normalizationResult.issues.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Normalization issues</Text>

              {normalizationResult.issues.slice(0, 10).map((issue) => (
                <View key={issue.reference} style={styles.positionedLine}>
                  <Text>{issue.reference}</Text>

                  <Text style={styles.error}>{issue.code}</Text>

                  <Text>{issue.message}</Text>

                  {issue.rows.map((row) => (
                    <Text key={`${row.pageNumber}-${row.rowIndex}`}>
                      {row.details}
                    </Text>
                  ))}
                </View>
              ))}
            </>
          )}

          {normalizationResult.extractionIssues.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Extraction issues</Text>

              {normalizationResult.extractionIssues
                .slice(0, 10)
                .map((issue, index) => (
                  <View key={index} style={styles.positionedLine}>
                    <Text>Page {issue.pageNumber}</Text>

                    <Text>{issue.reference ?? "Unknown reference"}</Text>

                    <Text style={styles.error}>
                      {issue.code}: {issue.message}
                    </Text>
                  </View>
                ))}
            </>
          )}

          <Button
            title="Clear analysis"
            onPress={clearResult}
            disabled={isLoading}
          />
        </View>
      )}

      {mappingReport && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Transaction classification</Text>

          <Text>Eligible transactions: {mappingReport.total}</Text>

          <Text>Successfully mapped: {mappingReport.mapped.length}</Text>

          <Text>
            Mapped but needs review: {mappingReport.mappedNeedsReview}
          </Text>

          <Text>Mapping issues: {mappingReport.issues.length}</Text>

          <Text style={styles.sectionTitle}>Operations breakdown</Text>

          {Object.entries(operationCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([operation, count]) => (
              <View
                key={operation}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  paddingVertical: 5,
                }}
              >
                <Text>{operation}</Text>
                <Text>{count}</Text>
              </View>
            ))}

          {mappingReport.issues.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Mapping issues</Text>

              {mappingReport.issues.map((issue) => (
                <View
                  key={issue.source.reference}
                  style={styles.positionedLine}
                >
                  <Text>{issue.source.reference}</Text>

                  <Text style={styles.error}>{issue.reason}</Text>

                  <Text>{issue.message}</Text>

                  <Text selectable>{issue.source.description}</Text>

                  <Text>Direction: {issue.source.direction}</Text>
                </View>
              ))}
            </>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 20,
    paddingBottom: 40,
  },

  heading: {
    fontSize: 22,
    fontWeight: "600",
  },

  section: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 10,
    padding: 14,
    gap: 12,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
  },

  input: {
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
  },

  extractedText: {
    fontSize: 12,
    lineHeight: 19,
  },

  positionedLine: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    gap: 4,
  },

  coordinates: {
    fontSize: 11,
    color: "#6B7280",
  },

  error: {
    color: "#B91C1C",
  },

  warning: {
    color: "#B45309",
  },
});
