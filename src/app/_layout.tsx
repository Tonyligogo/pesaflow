import { Stack } from "expo-router";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { DatabaseProvider } from "@/db/provider";
import { AutomaticImportsProvider } from "@/providers/AutomaticImportsProvider";
import { AppThemeProvider } from "@/theme";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "always",
      staleTime: 1000 * 60,
      retry: false,
    },
    mutations: {
      networkMode: "always",
      retry: false,
    },
  },
});

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <DatabaseProvider>
        <QueryClientProvider client={queryClient}>
          <AutomaticImportsProvider>
            <Stack>
              <Stack.Screen name="index" options={{ headerShown: false }} />

              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

              <Stack.Screen
                name="import-messages"
                options={{
                  title: "Import messages",
                  headerShown: true,
                  headerTransparent: false,
                  headerBackButtonDisplayMode: "minimal",
                }}
              />
              <Stack.Screen
                name="shortcuts-test"
                options={{
                  title: "Shortcutr tests",
                  headerShown: true,
                  headerTransparent: false,
                  headerBackButtonDisplayMode: "minimal",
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
                name="statement-test"
                options={{
                  title: "Statement extraction",
                  headerShown: true,
                  headerTransparent: false,
                }}
              />
            </Stack>
          </AutomaticImportsProvider>
        </QueryClientProvider>
      </DatabaseProvider>
    </AppThemeProvider>
  );
}
