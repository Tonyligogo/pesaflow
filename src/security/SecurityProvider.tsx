import { useAppTheme } from "@/theme";
import AntDesign from "@react-native-vector-icons/ant-design";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  DEFAULT_SECURITY,
  parseSecurity,
  shouldRelock,
  type SecurityPreferences,
} from "./policy";

const KEY = "pesaflow.security.v1";
const INITIALIZATION_TIMEOUT_MS = 10000;

// A stalled native read must not leave the app spinning forever.
// Reject rather than using unlocked defaults when a saved preference is unknown.
async function withTimeout<T>(
  operation: () => Promise<T>,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(message)),
          INITIALIZATION_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

type Context = {
  preferences: SecurityPreferences;
  ready: boolean;
  locked: boolean;
  background: boolean;
  busy: boolean;
  error: string | null;
  reload: () => Promise<void>;
  unlock: () => Promise<void>;
  update: (next: SecurityPreferences) => Promise<void>;
  lockNow: () => void;
};
const SecurityContext = createContext<Context | null>(null);

export function SecurityProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(DEFAULT_SECURITY);
  const config = useRef<SecurityPreferences | null>(null);
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const lockedRef = useRef(true);
  const [background, setBackground] = useState(
    AppState.currentState === "background",
  );
  const state = useRef(AppState.currentState);
  const leftAt = useRef<number | null>(null);
  const epoch = useRef(0);
  const operating = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function changeLock(value: boolean) {
    lockedRef.current = value;
    setLocked(value);
  }
  function begin() {
    if (operating.current) return false;
    operating.current = true;
    setBusy(true);
    setError(null);
    return true;
  }
  function finish() {
    operating.current = false;
    setBusy(false);
  }
  async function reload() {
    if (config.current || !begin()) return;
    try {
      if (__DEV__) console.log("[Security] Reading saved preferences");
      const raw = await withTimeout(
        () => SecureStore.getItemAsync(KEY),
        "Security settings read timed out.",
      );
      const stored = parseSecurity(raw);
      config.current = stored;
      setPreferences(stored);
      changeLock(stored.enabled);
      setReady(true);
      if (__DEV__) console.log("[Security] Preferences ready");
    } catch (cause) {
      if (__DEV__)
        console.warn(
          "[Security] Preference initialization failed",
          cause instanceof Error ? cause.name : "Unknown error",
        );
      setError("Security settings could not be read. Try again.");
    } finally {
      finish();
    }
  }
  useEffect(() => {
    if (__DEV__) console.log("[Security] Provider mounted");
    void reload();
    return () => {
      if (__DEV__) console.log("[Security] Provider unmounted");
    };
  }, []);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (next) => {
      const previous = state.current;
      state.current = next;
      if (next === "background" && previous !== "background") {
        epoch.current += 1;
        leftAt.current = Date.now();
        setBackground(true);
        if (config.current?.enabled && config.current.delay === 0)
          changeLock(true);
      } else if (next === "active") {
        if (leftAt.current !== null) {
          const current = config.current;
          if (
            current?.enabled &&
            shouldRelock(current.delay, leftAt.current, Date.now())
          )
            changeLock(true);
          leftAt.current = null;
        }
        setBackground(false);
      }
      // iOS Face ID, Control Center and permission dialogs can cause inactive without backgrounding.
    });
    return () => listener.remove();
  }, []);
  async function authenticate(promptMessage: string) {
    const generation = epoch.current;
    const isBackground = () =>
      state.current === "background" || AppState.currentState === "background";
    if (isBackground()) throw new Error("Return to PesaFlow and try again.");
    const enrolled = await LocalAuthentication.getEnrolledLevelAsync();
    if (enrolled === LocalAuthentication.SecurityLevel.NONE)
      throw new Error(
        "Set up device authentication in your device settings first.",
      );
    if (generation !== epoch.current || isBackground())
      throw new Error("Authentication was interrupted. Try again.");
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
      fallbackLabel: "Use Passcode",
      biometricsSecurityLevel: "strong",
    });
    if (generation !== epoch.current || isBackground())
      throw new Error("Authentication was interrupted. Try again.");
    if (!result.success)
      throw new Error("Authentication was not completed. Try again.");
    return generation;
  }
  async function unlock() {
    if (!config.current?.enabled || !lockedRef.current || !begin()) return;
    try {
      await authenticate("Unlock PesaFlow");
      changeLock(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not unlock PesaFlow.");
    } finally {
      finish();
    }
  }
  async function update(next: SecurityPreferences) {
    const old = config.current;
    if (!old || lockedRef.current || !begin()) return;
    try {
      const validated = parseSecurity(JSON.stringify(next));
      if (validated.enabled === old.enabled && validated.delay === old.delay)
        return;
      const generation = await authenticate("Confirm security settings");
      await SecureStore.setItemAsync(KEY, JSON.stringify(validated));
      config.current = validated;
      setPreferences(validated);
      // If the user left during the write, the saved lock must not be bypassed.
      changeLock(
        validated.enabled &&
          (lockedRef.current ||
            generation !== epoch.current ||
            state.current === "background"),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save security settings.",
      );
    } finally {
      finish();
    }
  }
  function lockNow() {
    if (!config.current?.enabled || operating.current) return;
    epoch.current += 1;
    setError(null);
    changeLock(true);
  }
  return (
    <SecurityContext.Provider
      value={{
        preferences,
        ready,
        locked,
        background,
        busy,
        error,
        reload,
        unlock,
        update,
        lockNow,
      }}
    >
      {children}
    </SecurityContext.Provider>
  );
}

export function useSecurity() {
  const context = useContext(SecurityContext);
  if (!context) throw new Error("useSecurity requires SecurityProvider");
  return context;
}

// Mount outside all private routes, but inside theme, query, database and automatic import providers
// Unmount private UI rather than leaving native sheets/modals accessible behind a JS overlay.
export function SecurityGate({ children }: { children: ReactNode }) {
  const security = useSecurity();
  const { colors } = useAppTheme();
  const blocked =
    !security.ready ||
    (security.preferences.enabled && (security.locked || security.background));
  if (!blocked) return <>{children}</>;
  const loading = !security.ready && !security.error;
  const retry = !security.ready && !!security.error;
  return (
    <View style={[styles.gate, { backgroundColor: colors.background }]}>
      <View style={[styles.mark, { backgroundColor: colors.primarySoft }]}>
        <AntDesign name="lock" color={colors.primary} size={34} />
      </View>
      <Text style={[styles.brand, { color: colors.text }]}>
        PesaFlow<Text style={{ color: colors.primary }}>.</Text>
      </Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        {loading
          ? "Preparing your secure session"
          : retry
            ? "Security settings unavailable"
            : "Your financial records are locked."}
      </Text>
      {security.error && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.sub, { color: colors.danger }]}
        >
          {security.error}
        </Text>
      )}
      {loading || security.busy ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        !security.background && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void (retry ? security.reload() : security.unlock());
            }}
            style={[styles.button, { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: colors.onPrimary, fontWeight: "600" }}>
              {retry ? "Try again" : "Unlock PesaFlow"}
            </Text>
          </Pressable>
        )
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  gate: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 16,
  },
  mark: {
    width: 76,
    height: 76,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { fontSize: 34, fontWeight: "700", letterSpacing: -1 },
  sub: { fontSize: 14, lineHeight: 21, textAlign: "center" },
  button: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    minHeight: 50,
    width: "100%",
    maxWidth: 320,
    marginTop: 8,
  },
});
