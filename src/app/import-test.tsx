import { useState } from "react";

import { Button, ScrollView, Text, TextInput, View } from "react-native";

import { useQuery } from "@tanstack/react-query";

import { useImportSession } from "@/hooks/useImportSession";

import { useImportTransaction } from "@/hooks/useImportTransaction";

import { getBalanceSummary } from "@/db/queries/balances";

import { queryKeys } from "@/lib/query-keys";

import { useDatabase } from "@/db/provider";
import { formatMoney } from "@/utils/money";

function ImportDiagnostic() {
  const { db } = useDatabase();

  const session = useImportSession();
  const singleImport = useImportTransaction();

  const [message, setMessage] = useState("");
  const [singleResult, setSingleResult] = useState("");

  const balanceQuery = useQuery({
    queryKey: [...queryKeys.accounts.all, "import-diagnostic"],

    queryFn: () => getBalanceSummary(db),

    networkMode: "always",
  });

  async function handleCancellationTest() {
    try {
      const inputs = Array.from({ length: 300 }, (_, index) => ({
        message: {
          content: `Unsupported diagnostic message ${index}`,
          source: "PASTED_MESSAGE" as const,
        },
      }));

      const result = await session.startImport(inputs);

      setSingleResult(
        JSON.stringify({
          status: result.status,
          processed: result.processed,
          remaining: result.remaining,
          imported: result.imported,
        }),
      );
    } catch {
      setSingleResult("Cancellation test failed");
    }
  }

  const busy = session.isBusy || singleImport.isPending;

  async function handleSingleImport() {
    try {
      const result = await singleImport.mutateAsync({
        message: {
          content: message,
          source: "PASTED_MESSAGE",
        },
      });

      setSingleResult(result.status);
    } catch {
      setSingleResult("Unexpected import failure");
    } finally {
      singleImport.reset();
    }
  }

  async function handleBatchImport() {
    try {
      await session.startImport([
        {
          message: {
            content: message,
            source: "PASTED_MESSAGE",
          },
        },
        {
          message: {
            content: message,
            source: "SHARED_MESSAGE",
          },
        },
        {
          message: {
            content: "Unsupported test message.",
            source: "PASTED_MESSAGE",
          },
        },
      ]);
    } catch {
      // The session exposes its error message.
    }
  }

  const summary = balanceQuery.data;

  return (
    <ScrollView
      contentContainerStyle={{
        padding: 20,
        gap: 16,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ fontSize: 22, fontWeight: "bold" }}>
        Ingestion diagnostics
      </Text>

      <Button
        title="Test batch cancellation"
        onPress={handleCancellationTest}
        disabled={busy}
      />

      <TextInput
        multiline
        value={message}
        onChangeText={setMessage}
        editable={!busy}
        placeholder="Paste an M-Pesa message"
        style={{
          borderWidth: 1,
          borderColor: "#888",
          borderRadius: 8,
          padding: 12,
          minHeight: 140,
          textAlignVertical: "top",
        }}
      />

      <Button
        title="Import single message"
        onPress={handleSingleImport}
        disabled={busy || !message.trim()}
      />

      <Text>Single result: {singleResult}</Text>

      <Button
        title="Run batch import"
        onPress={handleBatchImport}
        disabled={busy || !message.trim()}
      />

      <Button
        title={session.isCancelling ? "Cancelling..." : "Cancel batch"}
        onPress={session.cancelImport}
        disabled={!session.isImporting || session.isCancelling}
      />

      {session.progress && (
        <View style={{ gap: 6 }}>
          <Text>Progress: {session.percentage}%</Text>

          <Text>Imported: {session.progress.imported}</Text>

          <Text>Duplicates: {session.progress.duplicates}</Text>

          <Text>Review: {session.progress.reviewRequired}</Text>

          <Text>Failed: {session.progress.failed}</Text>
        </View>
      )}

      {session.report && <Text>Batch status: {session.report.status}</Text>}

      {session.error && <Text>{session.error}</Text>}

      <Text style={{ fontSize: 18, fontWeight: "bold" }}>
        Financial position
      </Text>

      {balanceQuery.isFetching && <Text>Refreshing balances...</Text>}

      {balanceQuery.isError && <Text>Could not load balances.</Text>}

      {summary && (
        <View style={{ gap: 6 }}>
          <Text>Accounts: {summary.accounts.length}</Text>

          <Text>Known assets: {formatMoney(summary.knownAssets)}</Text>

          <Text>
            Net worth:{" "}
            {summary.netWorth === null
              ? "Unknown"
              : formatMoney(summary.netWorth)}
          </Text>

          <Text>Provisional: {summary.isProvisional ? "Yes" : "No"}</Text>
        </View>
      )}

      <Button
        title="Clear import session"
        disabled={busy}
        onPress={() => {
          session.clearSession();
          singleImport.reset();

          setMessage("");
          setSingleResult("");
        }}
      />
    </ScrollView>
  );
}

export default function ImportTestScreen() {
  if (!__DEV__) {
    return null;
  }

  return <ImportDiagnostic />;
}
