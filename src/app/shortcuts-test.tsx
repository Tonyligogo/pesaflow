import { useCallback, useEffect, useState } from "react";

import { AppState, Button, Text } from "react-native";

import {
  getPendingMessages,
  isShortcutsAvailable,
  removePendingMessage,
  type PendingMessage,
} from "../../modules/pesaflow-shortcuts";

import { InfoRow, Page, Section } from "@/components/functional-ui";

function ShortcutsTest() {
  const [messages, setMessages] = useState<PendingMessage[]>([]);
  const [unreadableIds, setUnreadableIds] = useState<string[]>([]);

  const [error, setError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  const available = isShortcutsAvailable();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await getPendingMessages();

      setMessages(result.messages);
      setUnreadableIds(result.unreadableIds);
    } catch {
      setError("Could not read pending messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh();
      }
    });

    return () => subscription.remove();
  }, [refresh]);

  async function removeMessage(id: string) {
    try {
      await removePendingMessage(id);
      await refresh();
    } catch {
      setError("Could not remove the message.");
    }
  }

  return (
    <Page>
      <Section title="Shortcuts integration">
        <InfoRow
          label="Native module"
          value={available ? "Available" : "Unavailable"}
        />

        <InfoRow label="Pending messages" value={String(messages.length)} />

        <InfoRow
          label="Unreadable messages"
          value={String(unreadableIds.length)}
        />

        {unreadableIds.length > 0 && (
          <Text style={{ color: "#B45309" }}>
            Some pending messages could not be decrypted. They have been
            retained for investigation.
          </Text>
        )}

        <Button
          title={loading ? "Refreshing..." : "Refresh messages"}
          disabled={loading || !available}
          onPress={() => {
            void refresh();
          }}
        />

        {error && <Text style={{ color: "#B91C1C" }}>{error}</Text>}
      </Section>

      {messages.length === 0 && <Text>No pending messages.</Text>}

      {messages.map((message) => (
        <Section key={message.id} title="Captured message">
          <Text selectable>{message.content}</Text>

          <InfoRow
            label="Captured at"
            value={new Date(message.capturedAt).toLocaleString()}
          />

          <Button
            title="Remove test message"
            onPress={() => {
              void removeMessage(message.id);
            }}
          />
        </Section>
      ))}
    </Page>
  );
}

export default function ShortcutsTestScreen() {
  if (!__DEV__) {
    return null;
  }

  return <ShortcutsTest />;
}
