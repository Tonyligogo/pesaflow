import { Button, Text } from "react-native";

import { useAutomaticImports } from "@/providers/AutomaticImportsProvider";

import {
    InfoRow,
    LoadingState,
    Page,
    Section,
} from "@/components/functional-ui";

export default function PendingImportsScreen() {
  const { available, isProcessing, report, error, refresh } =
    useAutomaticImports();

  if (!available) {
    return (
      <Page>
        <Text>Automatic imports are unavailable on this device.</Text>
      </Page>
    );
  }

  return (
    <Page>
      <Section title="Import results">
        {isProcessing && <LoadingState />}

        {report ? (
          <>
            <InfoRow
              label="Messages checked"
              value={String(report.processed)}
            />

            <InfoRow label="Imported" value={String(report.imported)} />

            <InfoRow label="Duplicates" value={String(report.duplicates)} />

            <InfoRow label="Failed" value={String(report.failed)} />

            <InfoRow
              label="Require review"
              value={String(report.reviewRequired)}
            />

            <InfoRow
              label="Queue removal failures"
              value={String(report.acknowledgementFailed)}
            />

            <InfoRow
              label="Unreadable files"
              value={String(report.unreadableIds.length)}
            />

            <InfoRow label="Deferred" value={String(report.deferred)} />

            {report.diagnosticSkipped > 0 && (
              <InfoRow
                label="Test messages skipped"
                value={String(report.diagnosticSkipped)}
              />
            )}
          </>
        ) : (
          <Text>No import report available yet.</Text>
        )}

        <Button
          title="Check pending messages"
          disabled={isProcessing}
          onPress={() => {
            void refresh();
          }}
        />

        {error && <Text style={{ color: "#B91C1C" }}>{error}</Text>}
      </Section>

      {report &&
        report.issues.length === 0 &&
        report.unreadableIds.length === 0 &&
        report.deferred === 0 && (
          <Text style={{ color: "#15803D" }}>
            No unresolved transaction messages in the latest import run.
          </Text>
        )}

      {report?.issues.map((issue) => (
        <Section
          key={issue.message.id}
          title={
            issue.status === "FAILED"
              ? "Failed import"
              : issue.status === "REVIEW_REQUIRED"
                ? "Requires review"
                : "Queue removal failed"
          }
        >
          <Text style={{ color: "#B45309" }}>{issue.reason}</Text>

          <InfoRow
            label="Captured at"
            value={new Date(issue.message.capturedAt).toLocaleString()}
          />

          <Text selectable>{issue.message.content}</Text>

          <Text style={{ color: "#6B7280" }}>
            This message remains in the pending import queue.
          </Text>
        </Section>
      ))}

      {!!report?.issues.length && (
        <Button
          title="Retry unresolved imports"
          disabled={isProcessing}
          onPress={() => {
            void refresh();
          }}
        />
      )}
    </Page>
  );
}
