import { useAppTheme } from "@/theme";
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { readOnboardingComplete } from "./preferences";

export const onboardingKey = ["onboarding", "completed", 1] as const;
export function useOnboardingStatus() {
  return useQuery({
    queryKey: onboardingKey,
    queryFn: readOnboardingComplete,
    networkMode: "always",
    retry: false,
    staleTime: Infinity,
  });
}

export function OnboardingStatusView({
  error,
  retry,
}: {
  error: boolean;
  retry: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      {error ? (
        <>
          <Text
            accessibilityRole="alert"
            style={{ color: colors.text, textAlign: "center" }}
          >
            Could not load your setup preferences.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={[styles.button, { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: "600" }}>
              Try again
            </Text>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
}

// Use in the tabs layout only, INSIDE the already mounted root Stack
// Do not conditionally replace the root Stack with a Redirect.
export function OnboardingGate({ children }: { children: ReactNode }) {
  const status = useOnboardingStatus();
  // A background refetch must not replace an already resolved screen.
  if (status.data === undefined)
    return (
      <OnboardingStatusView
        error={status.isError}
        retry={() => {
          void status.refetch();
        }}
      />
    );
  if (!status.data) return <Redirect href="/onboarding" />;
  return <>{children}</>;
}
const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  button: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14 },
});
