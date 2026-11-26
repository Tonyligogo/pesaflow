import { useState } from "react";

import { Alert, Button, Text, TextInput, View } from "react-native";

import { useImportSession } from "@/hooks/useImportSession";

import type { ImportMessageInput } from "@/services/ingestion/types";

import { InfoRow, Page, Section, styles } from "@/components/functional-ui";

export default function ImportMessagesScreen() {
  const session = useImportSession();

  const [content, setContent] = useState("");

  const [submittedInputs, setSubmittedInputs] = useState<ImportMessageInput[]>(
    [],
  );

  const messages = content
    .split(/\r?\n[ \t]*\r?\n/)
    .map((message) => message.trim())
    .filter(Boolean);

  async function handleImport() {
    if (session.isBusy || messages.length === 0) {
      return;
    }

    const inputs: ImportMessageInput[] = messages.map((message) => ({
      message: {
        content: message,
        source: "PASTED_MESSAGE",
      },
    }));

    setSubmittedInputs(inputs);

    try {
      await session.startImport(inputs);
    } catch {
      // The session exposes the error.
    }
  }

  async function handleRetry(index: number) {
    try {
      await session.retryItem(index);
    } catch {
      // The session exposes the error.
    }
  }

  function clearImport() {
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
          {
            text: "Cancel",
            style: "cancel",
          },
          {
            text: "Clear",
            style: "destructive",
            onPress: clear,
          },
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

  return (
    <Page>
      <Section title="Paste M-Pesa messages">
        <Text>
          Paste a transaction message below. Separate multiple messages with a
          blank line.
        </Text>

        <TextInput
          multiline
          autoCorrect={false}
          placeholder="Paste messages here..."
          value={content}
          editable={!session.isBusy && !session.report}
          onChangeText={setContent}
          style={[
            styles.input,
            {
              minHeight: 180,
              textAlignVertical: "top",
            },
          ]}
        />

        <Text>{messages.length} message(s) detected</Text>

        <Button
          title={session.isImporting ? "Importing..." : "Import messages"}
          onPress={handleImport}
          disabled={session.isBusy || messages.length === 0 || !!session.report}
        />

        {session.isImporting && (
          <Button
            title={session.isCancelling ? "Cancelling..." : "Cancel import"}
            disabled={session.isCancelling}
            onPress={session.cancelImport}
          />
        )}
      </Section>

      {session.progress && (
        <Section title="Import progress">
          <Text style={{ fontSize: 22 }}>{session.percentage}%</Text>

          <View
            style={{
              height: 8,
              borderRadius: 4,
              backgroundColor: "#E5E7EB",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: 8,
                backgroundColor: "#087F5B",
                width: `${session.percentage}%`,
              }}
            />
          </View>

          <InfoRow
            label="Processed"
            value={
              `${session.progress.processed}` + ` / ${session.progress.total}`
            }
          />

          <InfoRow label="Imported" value={String(session.progress.imported)} />

          <InfoRow
            label="Duplicates"
            value={String(session.progress.duplicates)}
          />

          <InfoRow
            label="Review required"
            value={String(session.progress.reviewRequired)}
          />

          <InfoRow label="Failed" value={String(session.progress.failed)} />

          <InfoRow
            label="Saved but need review"
            value={String(session.progress.importedNeedsReview)}
          />

          <InfoRow
            label="Remaining"
            value={String(session.progress.remaining)}
          />
        </Section>
      )}

      {session.report && (
        <Text style={{ fontWeight: "600" }}>
          Batch status: {session.report.status}
        </Text>
      )}

      {session.error && (
        <Text style={{ color: "#B91C1C" }}>{session.error}</Text>
      )}

      {unresolved.length > 0 && (
        <Text
          style={{
            fontSize: 20,
            fontWeight: "600",
          }}
        >
          Unresolved messages
        </Text>
      )}

      {unresolved.map(({ index, result }) => {
        if (result.status !== "FAILED" && result.status !== "REVIEW_REQUIRED") {
          return null;
        }

        return (
          <Section key={index} title={`Message ${index + 1}`}>
            <Text
              style={{
                color: result.status === "FAILED" ? "#B91C1C" : "#B45309",
                fontWeight: "600",
              }}
            >
              {result.status}
            </Text>

            <Text>{result.message}</Text>

            <Text selectable>{submittedInputs[index]?.message.content}</Text>

            <Button
              title="Retry import"
              disabled={session.isBusy}
              onPress={() => handleRetry(index)}
            />
          </Section>
        );
      })}

      {session.report?.status === "CANCELLED" && (
        <Section title="Unprocessed messages">
          {submittedInputs
            .slice(session.report.processed)
            .map((input, index) => (
              <Text key={index} selectable>
                {input.message.content}
              </Text>
            ))}
        </Section>
      )}

      <Button
        title="Clear and start new import"
        disabled={session.isBusy}
        onPress={clearImport}
      />
    </Page>
  );
}
