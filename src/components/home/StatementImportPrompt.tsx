import { useCallback, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { and, eq } from "drizzle-orm";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useAppTheme } from "@/theme";
import { getDatabase } from "@/db/client";
import { importRecords } from "@/db/schema";
import { readStatementPromptDismissed, saveStatementPromptDismissed } from "@/onboarding/preferences";

const key = ["statement-import-prompt", "status", 1] as const;
async function readStatus() {
  if (await readStatementPromptDismissed()) return { dismissed: true, imported: false };
  const { db } = await getDatabase();
  const record = db.select({ id: importRecords.id }).from(importRecords)
    .where(and(eq(importRecords.source, "STATEMENT"), eq(importRecords.provider, "MPESA"))).limit(1).get();
  return { dismissed: false, imported: !!record };
}
export function useStatementImportPrompt() {
  const query = useQuery({ queryKey: key, queryFn: readStatus, networkMode: "always", retry: false, staleTime: 0 });
  const client = useQueryClient();
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const refetch = query.refetch;
  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));
  async function dismiss() {
    if (writing.current) return;
    writing.current = true; setBusy(true);
    try {
      await client.cancelQueries({ queryKey: key });
      await saveStatementPromptDismissed();
      client.setQueryData(key, { dismissed: true, imported: false });
    } catch {
      Alert.alert("Could not save preference", "Please try again.");
    } finally { writing.current = false; setBusy(false); }
  }
  return { visible: !!query.data && !query.isError && !query.data.dismissed && !query.data.imported, busy, dismiss };
}
export function StatementImportPrompt({ busy, onDismiss }: { busy: boolean; onDismiss: () => void }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return <View style={[s.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <View style={s.header}>
      <View style={[s.icon, { backgroundColor: colors.primarySoft }]}><AntDesign name="profile" size={23} color={colors.primary} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss statement import suggestion" disabled={busy} onPress={onDismiss} hitSlop={8} style={s.dismiss}><AntDesign name="close" size={17} color={colors.textMuted} /></Pressable>
    </View>
    <Text accessibilityRole="header" style={[s.title, { color: colors.text }]}>Bring your history with you.</Text>
    <Text style={[s.detail, { color: colors.textMuted }]}>Import your M-Pesa statement to get a clearer picture of your past spending and transactions.</Text>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => router.push("/import-statement")} style={({ pressed }) => [s.button, { backgroundColor: colors.primary, opacity: pressed || busy ? .75 : 1 }]}><Text style={[s.buttonText, { color: colors.onPrimary }]}>Import statement</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy, busy }} onPress={onDismiss} style={s.later}><Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "500" }}>{busy ? "Saving…" : "Maybe later"}</Text></Pressable>
  </View>;
}
const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 24, padding: 17, gap: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  dismiss: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "600", letterSpacing: -.4 }, detail: { fontSize: 13, lineHeight: 20 },
  button: { minHeight: 47, borderRadius: 15, justifyContent: "center", alignItems: "center", padding: 10 }, buttonText: { fontSize: 14, fontWeight: "600" },
  later: { minHeight: 36, alignItems: "center", justifyContent: "center" },
});
