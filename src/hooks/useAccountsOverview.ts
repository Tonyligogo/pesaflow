import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { getDatabase } from "../db/client";
import { getAccountsOverview } from "../db/queries/accounts-overview";

export const accountsOverviewKey = ["accounts", "overview"] as const;

/** Only subscribe to AppState while this tab is focused. No clock or polling. */
export function useAccountsOverview() {
  const [active, setActive] = useState(false);
  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener("change", state => {
      setActive(state === "active");
    });
    setActive(AppState.currentState == null || AppState.currentState === "active");
    return () => {
      subscription.remove();
      setActive(false);
    };
  }, []));

  return useQuery({
    queryKey: accountsOverviewKey,
    queryFn: async () => {
      const { db } = await getDatabase();
      return getAccountsOverview(db);
    },
    enabled: active,
    networkMode: "always",
    retry: false,
    staleTime: 30_000,
    gcTime: 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    placeholderData: () => undefined,
  });
}
