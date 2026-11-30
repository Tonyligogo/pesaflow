import { StatusBar } from "expo-status-bar";

import { useAppTheme } from "@/theme";
import { useAppearancePreference } from "@/theme/appearance";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
  Stack,
} from "expo-router";

export default function RootNavigator() {
  const { colors } = useAppTheme();

  const { mode } = useAppearancePreference();
  const isDark = mode === "dark";

  const baseTheme = isDark ? DarkTheme : DefaultTheme;

  const navigationTheme = {
    ...baseTheme,

    colors: {
      ...baseTheme.colors,

      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <Stack
        screenOptions={{
          contentStyle: {
            backgroundColor: colors.background,
          },

          headerStyle: {
            backgroundColor: colors.surface,
          },

          headerTintColor: colors.text,

          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />

        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

        <Stack.Screen
          name="onboarding"
          options={{
            headerShown: false,
            gestureEnabled: false,
          }}
        />

        <Stack.Screen
          name="import-messages"
          options={{
            title: "Import messages",
            headerShown: true,
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="shortcuts-test"
          options={{
            title: "Shortcutr tests",
            headerShown: true,
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="pending-imports"
          options={{
            title: "Automatic imports",
            headerShown: true,
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="import-statement"
          options={{
            title: "Import statement",
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="transaction/[id]"
          options={{
            title: "Transaction details",
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="uncategorized"
          options={{
            title: "Uncategorized",
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="account/[id]"
          options={{
            title: "Account details",
            headerTransparent: false,
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            title: "Settings",
            headerShown: true,
          }}
        />
      </Stack>
      <StatusBar style={isDark ? "light" : "dark"} />
    </NavigationThemeProvider>
  );
}
