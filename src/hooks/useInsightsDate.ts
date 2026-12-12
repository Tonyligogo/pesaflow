import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { kenyaDay } from "../services/accounts/account-date-filter";
import { kenyaMidnightDelay } from "../services/insights/query-policy";

/** One clock for both Insights sections. No polling while the screen is hidden. */
export function useInsightsDate() {
  const [state, setState] = useState(() => ({
    today: kenyaDay(new Date()),
    active: false,
  }));

  useFocusEffect(useCallback(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // AppState.currentState may be null briefly at native startup.
    let foreground = AppState.currentState == null || AppState.currentState === "active";

    const clear = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const sync = () => {
      if (disposed) return;
      clear();
      const now = new Date();
      const today = kenyaDay(now);
      // Update date and activity in one state change; don't enable an old key
      // on foreground after midnight.
      setState(previous => previous.today === today && previous.active === foreground
        ? previous : { today, active: foreground });
      if (foreground) timer = setTimeout(sync, kenyaMidnightDelay(now));
    };
    const onAppState = (next: AppStateStatus) => {
      foreground = next === "active";
      sync();
    };
    const subscription = AppState.addEventListener("change", onAppState);
    sync();
    return () => {
      disposed = true;
      clear();
      subscription.remove();
      setState(previous => previous.active ? { ...previous, active: false } : previous);
    };
  }, []));

  return state;
}
