import { useState } from "react";

import {
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import { parseTransactionMessage, type ParseResult } from "@/parsers";

import { formatMoney } from "@/utils/money";

export default function ParserTestScreen() {
  const [message, setMessage] = useState("");

  const [result, setResult] = useState<ParseResult | null>(null);

  function handleParse() {
    const parsed = parseTransactionMessage({
      content: message,
      source: "PASTED_MESSAGE",
    });

    setResult(parsed);
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.container}
    >
      <Text style={styles.title}>Transaction Parser</Text>

      <Text style={styles.subtitle}>
        Paste a financial transaction message to test the parser.
      </Text>

      <TextInput
        value={message}
        onChangeText={(value) => {
          setMessage(value);
          setResult(null);
        }}
        multiline
        autoCorrect={false}
        autoCapitalize="none"
        placeholder="Paste an M-Pesa message..."
        style={styles.input}
      />

      <Pressable
        onPress={handleParse}
        disabled={!message.trim()}
        style={[styles.button, !message.trim() && { opacity: 0.5 }]}
      >
        <Text style={styles.buttonText}>Analyze Message</Text>
      </Pressable>

      {result && !result.success && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{result.message}</Text>

          <Text>{result.code}</Text>
        </View>
      )}

      {result?.success && (
        <View style={styles.card}>
          <Text style={styles.success}>Transaction detected</Text>

          <Text style={styles.amount}>
            {formatMoney(result.transaction.amount)}
          </Text>

          <Text>{result.transaction.counterparty}</Text>

          <View style={styles.divider} />

          <Text>Provider: {result.transaction.provider}</Text>

          <Text>Operation: {result.transaction.operation}</Text>

          <Text>Direction: {result.transaction.direction}</Text>

          <Text>Type: {result.transaction.suggestedType}</Text>

          <Text>Reference: {result.transaction.reference}</Text>

          <Text>
            Fee:{" "}
            {result.transaction.fee === null
              ? "Unknown"
              : formatMoney(result.transaction.fee)}
          </Text>

          <Text>
            Balance:{" "}
            {result.transaction.balanceAfter === null
              ? "Unknown"
              : formatMoney(result.transaction.balanceAfter)}
          </Text>

          <Text>
            Date:{" "}
            {result.transaction.transactedAt.toLocaleString("en-KE", {
              timeZone: "Africa/Nairobi",
            })}
          </Text>

          <Text>
            Requires review: {result.transaction.needsReview ? "Yes" : "No"}
          </Text>

          {result.transaction.warnings.map((warning) => (
            <Text key={warning} style={styles.warning}>
              {warning}
            </Text>
          ))}

          <View style={styles.divider} />

          <Text style={styles.heading}>Raw parser output</Text>

          <Text selectable style={styles.json}>
            {JSON.stringify(result.transaction, null, 2)}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    paddingTop: 80,
    paddingBottom: 50,
    gap: 16,
    backgroundColor: "#F5F7F6",
    flexGrow: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
  },
  subtitle: {
    color: "#64748B",
    lineHeight: 22,
  },
  input: {
    minHeight: 180,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DDE3E0",
    borderRadius: 14,
    padding: 16,
    textAlignVertical: "top",
    fontSize: 15,
  },
  button: {
    backgroundColor: "#153F35",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 20,
    borderRadius: 16,
    gap: 12,
  },
  success: {
    color: "#259B79",
    fontWeight: "600",
  },
  amount: {
    fontSize: 30,
    fontWeight: "bold",
  },
  divider: {
    height: 1,
    backgroundColor: "#E5E7EB",
    marginVertical: 4,
  },
  heading: {
    fontSize: 16,
    fontWeight: "600",
  },
  json: {
    fontFamily: "monospace",
    fontSize: 12,
    lineHeight: 19,
  },
  errorCard: {
    backgroundColor: "#FEE2E2",
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  errorText: {
    color: "#B91C1C",
    fontWeight: "600",
  },
  warning: {
    color: "#A16207",
    fontSize: 13,
  },
});
