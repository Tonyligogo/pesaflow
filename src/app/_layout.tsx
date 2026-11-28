import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { DatabaseProvider } from "@/db/provider";
import { AutomaticImportsProvider } from "@/providers/AutomaticImportsProvider";
import { AppThemeProvider } from "@/theme";
import RootNavigator from "./root-navigator";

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
            <RootNavigator />
          </AutomaticImportsProvider>
        </QueryClientProvider>
      </DatabaseProvider>
    </AppThemeProvider>
  );
}
