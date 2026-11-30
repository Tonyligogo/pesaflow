import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Set this to your official HTTPS website when it is ready
const WEBSITE_URL: string = "";

export default function AboutScreen() {
  const { colors } = useAppTheme();
  const version = Constants.expoConfig?.version;
  const websiteUrl = WEBSITE_URL.trim();
  const hasWebsite = /^https:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(websiteUrl);

  async function openWebsite() {
    if (!hasWebsite) return;
    try {
      await Linking.openURL(websiteUrl);
    } catch {
      Alert.alert("Unable to open website", "Please try again later.");
    }
  }

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <Stack.Screen
        options={{
          title: "About PesaFlow",
          headerShown: true,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View
            style={[styles.brandIcon, { backgroundColor: colors.primarySoft }]}
          >
            <AntDesign name="wallet" size={40} color={colors.primary} />
          </View>
          <Text
            accessibilityRole="header"
            style={[styles.brand, { color: colors.text }]}
          >
            PesaFlow<Text style={{ color: colors.primary }}>.</Text>
          </Text>
          {!!version && (
            <Text style={[styles.version, { color: colors.textMuted }]}>
              Version {version}
            </Text>
          )}
          <Text style={[styles.tagline, { color: colors.text }]}>
            Understand where your money goes.
          </Text>
          <Text
            style={[
              styles.description,
              styles.center,
              { color: colors.textMuted },
            ]}
          >
            PesaFlow helps you keep track of your M-Pesa transactions, spending,
            savings, investments and borrowing in one place.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <View
              style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}
            >
              <AntDesign name="lock" size={22} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Private by design
              </Text>
              <Text style={[styles.description, { color: colors.textMuted }]}>
                Your imported financial records are stored in an encrypted
                database on your device.
              </Text>
            </View>
          </View>
        </View>

        {hasWebsite && (
          <View style={styles.group}>
            <Text style={[styles.section, { color: colors.textMuted }]}>
              LEARN MORE
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Visit the PesaFlow website"
              accessibilityHint="Opens your browser"
              onPress={() => {
                void openWebsite();
              }}
              style={({ pressed }) => [
                styles.card,
                styles.row,
                {
                  backgroundColor: pressed
                    ? colors.surfaceSecondary
                    : colors.surface,
                },
              ]}
            >
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <AntDesign name="link" size={22} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Visit our website
                </Text>
                <Text style={[styles.description, { color: colors.textMuted }]}>
                  Learn more about PesaFlow
                </Text>
              </View>
              <AntDesign name="right" size={14} color={colors.textMuted} />
            </Pressable>
          </View>
        )}

        <Text style={[styles.footer, { color: colors.textMuted }]}>
          Made for everyday money management in Kenya.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 36,
    gap: 24,
  },
  hero: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  brandIcon: {
    width: 84,
    height: 84,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5,
  },
  brand: { fontSize: 34, fontWeight: "700", letterSpacing: -1.2 },
  version: { fontSize: 13 },
  tagline: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 12,
  },
  description: { fontSize: 13, lineHeight: 20 },
  center: { textAlign: "center" },
  card: { padding: 16, borderRadius: 18 },
  group: { gap: 10 },
  section: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    marginLeft: 3,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 15, fontWeight: "600" },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    paddingVertical: 12,
  },
});
