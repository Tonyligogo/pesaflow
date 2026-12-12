import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { DatabaseProvider } from "@/db/provider";
import { AutomaticImportsProvider } from "@/providers/AutomaticImportsProvider";
import { SecurityGate, SecurityProvider } from "@/security/SecurityProvider";
import { AppThemeProvider } from "@/theme";
import { AppearanceProvider } from "@/theme/appearance";
import RootNavigator from "../components/navigation/root-navigator";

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
    <AppearanceProvider>
      <AppThemeProvider>
        <DatabaseProvider>
          <QueryClientProvider client={queryClient}>
            <AutomaticImportsProvider>
              <SecurityProvider>
                <SecurityGate>
                  <RootNavigator />
                </SecurityGate>
              </SecurityProvider>
            </AutomaticImportsProvider>
          </QueryClientProvider>
        </DatabaseProvider>
      </AppThemeProvider>
    </AppearanceProvider>
  );
}
