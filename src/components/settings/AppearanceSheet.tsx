import { useState, type ComponentProps } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useAppTheme } from "@/theme/provider";
import { appearanceLabels, useAppearancePreference, type AppearancePreference } from "@/theme/appearance";

type IconName = ComponentProps<typeof AntDesign>["name"];
const OPTIONS: { value: AppearancePreference; description: string; icon: IconName }[] = [
  { value: "system", description: "Follow your device settings", icon: "mobile" },
  { value: "light", description: "Always use light mode", icon: "bulb" },
  { value: "dark", description: "Always use dark mode", icon: "eye" },
];

export function AppearanceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useAppTheme();
  const { preference, mode, ready, isSaving, loadError, setPreference } = useAppearancePreference();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (isSaving) return;
    setError(null);
    onClose();
  }

  async function choose(value: AppearancePreference) {
    if (!ready || isSaving || (value === preference && !loadError)) return;
    setError(null);
    try {
      await setPreference(value);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save appearance.");
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close appearance" accessibilityRole="button" disabled={isSaving} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Appearance</Text>
            <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" disabled={isSaving} onPress={close} style={styles.close}>
              <AntDesign name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={[styles.description, { color: colors.textMuted }]}>Choose how PesaFlow looks on your device.</Text>
            {OPTIONS.map(option => {
              const selected = option.value === preference;
              return (
                <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !ready || isSaving }} disabled={!ready || isSaving} onPress={() => { void choose(option.value); }}
                  style={[styles.option, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.background }]}>
                  <View style={[styles.icon, { backgroundColor: selected ? colors.surface : colors.surfaceSecondary }]}>
                    <AntDesign name={option.icon} size={21} color={selected ? colors.primary : colors.textMuted} />
                  </View>
                  <View style={styles.copy}>
                    <Text style={[styles.optionTitle, { color: colors.text }]}>{appearanceLabels[option.value]}</Text>
                    <Text style={[styles.optionDescription, { color: colors.textMuted }]}>{option.description}</Text>
                  </View>
                  <View style={styles.selectionSlot}>
                    <View style={[styles.radio, { borderColor: selected ? colors.primary : colors.borderStrong }]}>
                      {selected && <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />}
                    </View>
                  </View>
                </Pressable>
              );
            })}
            {!!(error || loadError) && <Text accessibilityRole="alert" style={[styles.description, { color: colors.warning }]}>{error || loadError}</Text>}
            <View style={styles.footerRow}>
              <Text style={[styles.footer, { color: colors.textMuted }]}>
                {ready ? `Current appearance: ${mode === "dark" ? "Dark" : "Light"}` : "Loading appearance…"}
              </Text>
              <View style={styles.spinnerSlot}>
                <ActivityIndicator size="small" color={colors.primary} animating={!ready || isSaving} style={{ opacity: !ready || isSaving ? 1 : 0 }} />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10, maxHeight: "90%", flexShrink: 1 },
  handle: { alignSelf: "center", width: 34, height: 4, borderRadius: 2, marginBottom: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  close: { width: 40, height: 40, justifyContent: "center", alignItems: "center" },
  title: { fontSize: 23, fontWeight: "700", letterSpacing: -0.5 },
  description: { fontSize: 13, lineHeight: 20 },
  content: { gap: 12, paddingTop: 6, paddingBottom: 12 },
  option: { borderWidth: 1, borderRadius: 16, padding: 12, minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  optionTitle: { fontSize: 15, fontWeight: "600" },
  optionDescription: { fontSize: 12, lineHeight: 17 },
  selectionSlot: { width: 24, height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  footerRow: { minHeight: 24, justifyContent: "center", paddingHorizontal: 28, marginTop: 4 },
  spinnerSlot: { position: "absolute", right: 0, top: 0, bottom: 0, width: 24, alignItems: "center", justifyContent: "center" },
  footer: { textAlign: "center", fontSize: 12, lineHeight: 18 },
});
