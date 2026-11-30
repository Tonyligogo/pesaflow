import { useSecurity } from "@/security/SecurityProvider";
import { LOCK_DELAYS, type LockDelay } from "@/security/policy";
import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import { Stack } from "expo-router";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const labels: Record<LockDelay, string> = {
  0: "Immediately",
  60: "1 minute",
  300: "5 minutes",
};
export default function SecurityScreen() {
  const { colors } = useAppTheme();
  const security = useSecurity();
  const { preferences, busy } = security;
  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[s.root, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "Security",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={[s.card, { backgroundColor: colors.surface }]}>
          <View style={[s.heroIcon, { backgroundColor: colors.primarySoft }]}>
            <AntDesign name="lock" size={27} color={colors.primary} />
          </View>
          <Text style={[s.title, { color: colors.text }]}>
            Protect your finances
          </Text>
          <Text style={[s.description, { color: colors.textMuted }]}>
            Require device authentication before accessing your financial
            records.
          </Text>
        </View>
        <View style={s.group}>
          <Text style={[s.label, { color: colors.textMuted }]}>
            APPLICATION LOCK
          </Text>
          <View style={[s.card, { backgroundColor: colors.surface }]}>
            <View style={s.row}>
              <AntDesign name="lock" size={22} color={colors.primary} />
              <View style={s.flex}>
                <Text style={[s.rowTitle, { color: colors.text }]}>
                  App lock
                </Text>
                <Text style={[s.description, { color: colors.textMuted }]}>
                  Biometrics or device passcode
                </Text>
              </View>
              <Switch
                accessibilityLabel="App lock"
                disabled={busy}
                value={preferences.enabled}
                onValueChange={(enabled) => {
                  void security.update({ ...preferences, enabled });
                }}
                trackColor={{
                  false: colors.borderStrong,
                  true: colors.primary,
                }}
                thumbColor={
                  preferences.enabled ? colors.onPrimary : colors.textMuted
                }
              />
            </View>
            {preferences.enabled && (
              <>
                <View style={[s.line, { backgroundColor: colors.border }]} />
                <Text style={[s.rowTitle, { color: colors.text }]}>
                  Lock after leaving the app
                </Text>
                {LOCK_DELAYS.map((delay) => (
                  <Pressable
                    key={delay}
                    disabled={busy}
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: delay === preferences.delay,
                      disabled: busy,
                    }}
                    onPress={() => {
                      void security.update({ ...preferences, delay });
                    }}
                    style={[
                      s.option,
                      {
                        backgroundColor:
                          delay === preferences.delay
                            ? colors.primarySoft
                            : colors.surfaceSecondary,
                      },
                    ]}
                  >
                    <Text style={[s.rowTitle, { color: colors.text }]}>
                      {labels[delay]}
                    </Text>
                    <View
                      style={[
                        s.radio,
                        {
                          borderColor:
                            delay === preferences.delay
                              ? colors.primary
                              : colors.borderStrong,
                        },
                      ]}
                    >
                      <View
                        style={[
                          s.dot,
                          {
                            backgroundColor:
                              delay === preferences.delay
                                ? colors.primary
                                : "transparent",
                          },
                        ]}
                      />
                    </View>
                  </Pressable>
                ))}
                <Text style={[s.description, { color: colors.textMuted }]}>
                  A fresh launch always requires authentication, even within the
                  selected grace period.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={security.lockNow}
                  style={[s.button, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={{ color: colors.primary, fontWeight: "600" }}>
                    Lock now
                  </Text>
                </Pressable>
              </>
            )}
            {busy && (
              <Text style={[s.description, { color: colors.textMuted }]}>
                Confirming security settings…
              </Text>
            )}
            {!!security.error && (
              <Text
                accessibilityLiveRegion="polite"
                style={[s.description, { color: colors.danger }]}
              >
                {security.error}
              </Text>
            )}
          </View>
        </View>
        <View style={s.row}>
          <AntDesign name="info" size={17} color={colors.textMuted} />
          <Text style={[s.description, s.flex, { color: colors.textMuted }]}>
            Automatic message capture is independent of app lock. Locking
            protects the app interface, not the database encryption key.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 20, gap: 24, paddingBottom: 32 },
  group: { gap: 10 },
  card: { borderRadius: 20, padding: 18, gap: 14 },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 21, fontWeight: "600" },
  label: { fontSize: 11, letterSpacing: 0.8, fontWeight: "600" },
  description: { fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 15, fontWeight: "500" },
  line: { height: StyleSheet.hairlineWidth },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 13,
    borderRadius: 12,
    minHeight: 48,
  },
  radio: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
