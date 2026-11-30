import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Appearance, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";

export type AppearancePreference = "system" | "light" | "dark";
export type ResolvedAppearance = "light" | "dark";

const STORAGE_KEY = "pesaflow.appearance.v1";

export const appearanceLabels: Record<AppearancePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

export function parseAppearance(value: string | null): AppearancePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveAppearance(preference: AppearancePreference, deviceScheme: string | null | undefined): ResolvedAppearance {
  return preference === "system" ? (deviceScheme === "dark" ? "dark" : "light") : preference;
}

// RN 0.88: auto removes the app-level native override.
function applyNativeAppearance(preference: AppearancePreference) {
  Appearance.setColorScheme(preference === "system" ? "auto" : preference);
}

type AppearanceContextValue = {
  preference: AppearancePreference;
  mode: ResolvedAppearance;
  ready: boolean;
  isSaving: boolean;
  loadError: string | null;
  setPreference: (value: AppearancePreference) => Promise<void>;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const nativeScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<AppearancePreference>("system");
  const [ready, setReady] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const saving = useRef(false);
  const current = useRef<AppearancePreference>("system");

  useEffect(() => {
    let active = true;
    async function restore() {
      let stored: AppearancePreference = "system";
      try {
        stored = parseAppearance(await SecureStore.getItemAsync(STORAGE_KEY));
      } catch {
        if (active) setLoadError("Could not load your saved appearance. Using the system preference.");
      }
      if (!active) return;
      try {
        applyNativeAppearance(stored);
      } catch {
        setLoadError("Could not apply the native appearance. You can try selecting a theme again.");
      }
      current.current = stored;
      setPreferenceState(stored);
      setReady(true);
    }
    void restore();
    return () => { active = false; };
  }, []);

  const setPreference = useCallback(async (next: AppearancePreference) => {
    if (!ready || saving.current) throw new Error("Appearance is busy. Try again.");
    if (next === current.current && !loadError) return;
    saving.current = true;
    setIsSaving(true);
    try {
      await SecureStore.setItemAsync(STORAGE_KEY, next);
      current.current = next;
      setPreferenceState(next);
      setLoadError(null);
      // The JS palette still uses the explicit preference if the native API fails.
      try {
        applyNativeAppearance(next);
      } catch {
        setLoadError("Appearance was saved, but native controls could not update. Try selecting the theme again.");
      }
    } catch {
      throw new Error("Could not save your appearance. Your previous preference is unchanged.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }, [ready, loadError]);

  const mode = resolveAppearance(preference, nativeScheme);
  const value = useMemo(() => ({ preference, mode, ready, isSaving, loadError, setPreference }), [preference, mode, ready, isSaving, loadError, setPreference]);

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearancePreference() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error("useAppearancePreference must be used inside AppearanceProvider");
  return context;
}
