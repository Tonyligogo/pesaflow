import {
  onboardingKey,
  OnboardingStatusView,
  useOnboardingStatus,
} from "@/onboarding/OnboardingGate";
import { saveOnboardingComplete } from "@/onboarding/preferences";
import { useAppTheme } from "@/theme";
import { darkColors } from "@/theme/colors";
import AntDesign from "@react-native-vector-icons/ant-design";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Gradient = readonly [string, string, ...string[]];

// Decorative sample UI only: never read actual balances or transaction data.
// The light preview intentionally contrasts with the lime background in either theme.
function DashboardPreview() {
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.previewFrame}
    >
      <View style={styles.previewScreen}>
        <View style={styles.previewHeader}>
          <Text allowFontScaling={false} style={styles.previewBrand}>
            PesaFlow<Text style={{ color: "#6D8B20" }}>.</Text>
          </Text>
        </View>
        <LinearGradient
          colors={["#E3FC82", "#B8DF33", "#88AD1E"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.previewWallet}
        >
          <View style={styles.walletOrbitOne} />
          <View style={styles.walletOrbitTwo} />
          <View style={styles.walletTop}>
            <View style={styles.walletIcon}>
              <AntDesign name="wallet" color="#26340B" size={20} />
            </View>
            <Text allowFontScaling={false} style={styles.walletType}>
              M-Shwari
            </Text>
          </View>
          <View style={styles.walletBottom}>
            <Text allowFontScaling={false} style={styles.walletLabel}>
              Savings balance
            </Text>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.walletAmount}
            >
              KES 12,480.00
            </Text>
          </View>
        </LinearGradient>
        <View style={styles.previewStats}>
          <View style={styles.previewStat}>
            <View style={[styles.statIcon, { backgroundColor: "#E1ECC9" }]}>
              <AntDesign name="arrow-down" size={16} color="#344B12" />
            </View>
            <Text allowFontScaling={false} style={styles.statLabel}>
              Money in
            </Text>
            <Text allowFontScaling={false} style={styles.statAmount}>
              KES 8,500
            </Text>
          </View>
          <View style={styles.previewStat}>
            <View style={[styles.statIcon, { backgroundColor: "#F0E8DD" }]}>
              <AntDesign name="arrow-up" size={16} color="#705437" />
            </View>
            <Text allowFontScaling={false} style={styles.statLabel}>
              Money out
            </Text>
            <Text allowFontScaling={false} style={styles.statAmount}>
              KES 3,240
            </Text>
          </View>
        </View>
        <View style={styles.previewHeader}>
          <Text allowFontScaling={false} style={styles.recentTitle}>
            Recent activity
          </Text>
          <Text allowFontScaling={false} style={styles.recentLink}>
            See all
          </Text>
        </View>
        <View style={styles.previewTransaction}>
          <View style={styles.transactionIcon}>
            <AntDesign name="shopping-cart" size={19} color="#344B12" />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text allowFontScaling={false} style={styles.transactionName}>
              Groceries
            </Text>
            <Text allowFontScaling={false} style={styles.statLabel}>
              M-Pesa
            </Text>
          </View>
          <Text allowFontScaling={false} style={styles.transactionName}>
            − KES 850
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function OnboardingScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const router = useRouter();
  const queryClient = useQueryClient();
  const status = useOnboardingStatus();
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const ios = Platform.OS === "ios";
  const isDark = colors.background === darkColors.background;
  const gradient: Gradient = isDark
    ? [colors.background, colors.background, "#202A13", "#76952B", "#C4ED43"]
    : [colors.background, colors.background, "#E5EDC7", "#C6E77B", "#A4CD35"];
  const compact = height < 740;
  const titleSize = Math.min(48, Math.max(30, (width - 48) * 0.126));

  async function finish() {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await queryClient.cancelQueries({ queryKey: onboardingKey });
      await saveOnboardingComplete();
      queryClient.setQueryData(onboardingKey, true);
      // Only redirect after persisting the completion preference.
    } catch {
      Alert.alert(
        "Could not finish setup",
        "Please try again. Your financial records have not changed.",
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // if (status.data === true) return <Redirect href="/(tabs)/home" />;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {status.data === undefined ? (
        <OnboardingStatusView
          error={status.isError}
          retry={() => {
            void status.refetch();
          }}
        />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={styles.scroll}
        >
          <LinearGradient
            colors={gradient}
            locations={[0, 0.4, 0.61, 0.84, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={[styles.content, { paddingTop: insets.top + 10 }]}>
            <View style={styles.header}>
              <Text style={[styles.brand, { color: colors.text }]}>
                PesaFlow<Text style={{ color: colors.primary }}>.</Text>
              </Text>
            </View>
            <View style={[styles.hero, { marginTop: compact ? 28 : 48 }]}>
              <Text
                accessibilityRole="header"
                style={[
                  styles.headline,
                  {
                    color: colors.text,
                    fontSize: titleSize,
                    lineHeight: Math.ceil(titleSize * 1.1),
                  },
                ]}
              >
                Know where{"\n"}
                <Text style={{ color: colors.primary }}>your money goes.</Text>
              </Text>
              <Text
                style={[styles.description, { color: colors.textSecondary }]}
              >
                Track M-Pesa spending, savings and more — privately.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  ios ? "Set up automatic M-Pesa imports" : "Get started"
                }
                accessibilityState={{ disabled: busy, busy }}
                disabled={busy}
                onPress={() => {
                  if (ios) router.push("/automatic-imports");
                  else void finish();
                }}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: colors.primary,
                    opacity: pressed || busy ? 0.72 : 1,
                  },
                ]}
              >
                {!ios && busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <>
                    <Text
                      style={[styles.primaryText, { color: colors.onPrimary }]}
                    >
                      Get started
                    </Text>
                    <AntDesign
                      name="arrow-right"
                      size={18}
                      color={colors.onPrimary}
                    />
                  </>
                )}
              </Pressable>
            </View>
            <View
              style={[
                styles.artwork,
                {
                  marginTop: compact ? 26 : 38,
                  minHeight: compact ? 300 : 340,
                },
              ]}
            >
              <DashboardPreview />
            </View>
          </View>
          {/* Only decorative artwork reaches the bottom edge; all controls are above it. */}
          <View style={{ height: insets.bottom }} pointerEvents="none" />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    width: "100%",
    height: "100%",
    maxWidth: 520,
    alignSelf: "center",
    paddingHorizontal: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  brand: {
    fontSize: 27,
    fontWeight: "700",
    letterSpacing: -1.3,
    flexShrink: 1,
  },
  continueText: { fontSize: 13, fontWeight: "600" },
  hero: { alignItems: "center", gap: 16 },
  headline: { fontWeight: "700", letterSpacing: -1.8, textAlign: "center" },
  description: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
    maxWidth: 270,
  },
  primaryButton: {
    marginTop: 6,
    minHeight: 55,
    paddingVertical: 15,
    paddingHorizontal: 26,
    borderRadius: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    flexShrink: 1,
  },
  artwork: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  previewFrame: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#F8F9F3",
    borderTopLeftRadius: 39,
    borderTopRightRadius: 39,
    padding: 9,
    paddingBottom: 0,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: "#FFFFFFB0",
    shadowColor: "#172208",
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    elevation: 7,
  },
  previewScreen: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 31,
    borderTopRightRadius: 31,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 13,
  },
  previewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 5,
  },
  previewBrand: {
    fontSize: 21,
    fontWeight: "700",
    color: "#20271A",
    letterSpacing: -0.9,
  },
  sampleTag: {
    backgroundColor: "#E7EBDD",
    borderRadius: 15,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sampleText: { fontSize: 10, color: "#626B57", fontWeight: "600" },
  previewWallet: {
    minHeight: 132,
    borderRadius: 23,
    padding: 15,
    overflow: "hidden",
    justifyContent: "space-between",
    gap: 15,
  },
  walletOrbitOne: {
    position: "absolute",
    width: 178,
    height: 178,
    borderRadius: 89,
    right: -55,
    bottom: -55,
    borderColor: "#FFFFFF50",
    borderWidth: 1,
  },
  walletOrbitTwo: {
    position: "absolute",
    width: 142,
    height: 142,
    borderRadius: 71,
    right: -37,
    bottom: -37,
    borderColor: "#FFFFFF50",
    borderWidth: 1,
  },
  walletTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  walletIcon: {
    height: 32,
    width: 32,
    borderRadius: 11,
    backgroundColor: "#26340B18",
    alignItems: "center",
    justifyContent: "center",
  },
  walletType: { fontSize: 12, fontWeight: "600", color: "#394B0F" },
  walletBottom: { gap: 4 },
  walletLabel: { fontSize: 11, color: "#394B0F" },
  walletAmount: {
    fontSize: 27,
    fontWeight: "700",
    color: "#19200A",
    letterSpacing: -1.1,
  },
  previewStats: { flexDirection: "row", gap: 8 },
  previewStat: {
    flex: 1,
    minWidth: 0,
    gap: 5,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "#F2F4EC",
  },
  statIcon: {
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  statLabel: { fontSize: 10, color: "#626B57" },
  statAmount: { fontSize: 13, color: "#20271A", fontWeight: "700" },
  recentTitle: { fontSize: 14, color: "#20271A", fontWeight: "700" },
  recentLink: { fontSize: 10, color: "#626B57" },
  previewTransaction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 9,
    backgroundColor: "#F2F4EC",
    borderRadius: 15,
  },
  transactionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E1ECC9",
    alignItems: "center",
    justifyContent: "center",
  },
  transactionName: { fontSize: 11, fontWeight: "600", color: "#20271A" },
});
