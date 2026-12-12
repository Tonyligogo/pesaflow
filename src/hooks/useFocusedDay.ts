import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { kenyaDay, periodBounds } from "../services/accounts/account-date-filter";

export function kenyaMidnightDelay(now: Date): number {
  const bounds = periodBounds({ kind: "TODAY" }, kenyaDay(now))!;
  return Math.max(1, bounds.endExclusive - now.getTime() + 25);
}

/** Shared native screen clock. Only one timer/listener while focused;
 * foreground and date update together to avoid enabling yesterday's key. */
export function useFocusedDay() {
  const [state, setState] = useState(() => ({ today: kenyaDay(new Date()), active: false }));
  useFocusEffect(useCallback(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let foreground = AppState.currentState == null || AppState.currentState === "active";
    function clear() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }
    function sync() {
      if (disposed) return;
      clear();
      const now = new Date();
      const today = kenyaDay(now);
      setState(prev => prev.today === today && prev.active === foreground
        ? prev : { today, active: foreground });
      if (foreground) timer = setTimeout(sync, kenyaMidnightDelay(now));
    }
    function onAppState(next: AppStateStatus) {
      foreground = next === "active";
      sync();
    }
    const subscription = AppState.addEventListener("change", onAppState);
    sync();
    return () => {
      disposed = true;
      clear();
      subscription.remove();
      setState(prev => prev.active ? { ...prev, active: false } : prev);
    };
  }, []));
  return state;
}
