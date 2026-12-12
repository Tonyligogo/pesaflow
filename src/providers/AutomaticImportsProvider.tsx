import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { useDatabase } from "../db/provider";
import { invalidateFinancialData } from "../lib/invalidate-financial-data";
import type { CompletionInput } from "../services/ingestion/complete-partial-transaction";
import { completePendingMessage } from "../services/ingestion/pending-assisted-recovery";
import {
  getPendingMessages,
  isPendingMessageSourceAvailable,
  removePendingMessage,
  subscribeToPendingMessagesChanged,
} from "../services/ingestion/pending-message-source";
import {
  repairPendingMessage,
  type RepairResult,
} from "../services/ingestion/pending-recovery";
import { getRecoveryAction } from "../services/ingestion/pending-recovery-policy";
import type { RetryMode } from "../services/ingestion/pending-retry";
import {
  pendingRetry,
  processPendingMessages,
  type PendingImportReport,
} from "../services/ingestion/process-pending-messages";

const SCAN_RETRY_DELAYS = [5_000, 30_000, 120_000];
interface AutomaticImportsContextValue {
  available: boolean;
  isProcessing: boolean;
  report: PendingImportReport | null;
  error: string | null;
  refresh: (mode?: RetryMode) => Promise<void>;
  discardMessage: (id: string) => Promise<void>;
  repairMessage: (id: string, replacement: string) => Promise<RepairResult>;
  completeMessage: (
    id: string,
    values: CompletionInput,
  ) => Promise<RepairResult>;
}
const AutomaticImportsContext =
  createContext<AutomaticImportsContextValue | null>(null);
export function AutomaticImportsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { db } = useDatabase();
  const queryClient = useQueryClient();
  const available = isPendingMessageSourceAvailable();
  const [isProcessing, setIsProcessing] = useState(false);
  const [report, setReport] = useState<PendingImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const processingRef = useRef(false);
  const mountedRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanFailuresRef = useRef(0);
  const queuedRefreshRef = useRef<RetryMode | null>(null);
  const refreshRef = useRef<((mode?: RetryMode) => Promise<void>) | null>(null);
  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);
  const scheduleNextRetry = useCallback(() => {
    clearRetryTimer();
    if (
      !mountedRef.current ||
      AppState.currentState !== "active" ||
      processingRef.current ||
      !available
    )
      return;
    let delay: number;
    if (scanFailuresRef.current > 0) {
      const scanDelay = SCAN_RETRY_DELAYS[scanFailuresRef.current - 1];
      if (scanDelay === undefined) return;
      delay = scanDelay;
    } else {
      const next = pendingRetry.nextRetryAt();
      if (next === null) return;
      delay = Math.max(0, next - Date.now());
    }
    retryTimerRef.current = setTimeout(
      () => {
        retryTimerRef.current = null;
        if (mountedRef.current && AppState.currentState === "active")
          void refreshRef.current?.("automatic");
      },
      Math.min(delay, 2_147_483_647),
    );
  }, [available, clearRetryTimer]);
  const refresh = useCallback(
    async (mode: RetryMode = "automatic"): Promise<void> => {
      if (
        !available ||
        !mountedRef.current ||
        AppState.currentState !== "active"
      )
        return;
      if (processingRef.current) {
        if (mode === "manual" || queuedRefreshRef.current === null)
          queuedRefreshRef.current = mode;
        return;
      }
      clearRetryTimer();
      processingRef.current = true;
      if (mode === "manual") scanFailuresRef.current = 0;
      setIsProcessing(true);
      setError(null);
      let shouldInvalidate = false;
      try {
        const result = await processPendingMessages(
          db,
          () => mountedRef.current && AppState.currentState === "active",
          mode,
        );
        scanFailuresRef.current = 0;
        shouldInvalidate = result.imported > 0;
        if (mountedRef.current) setReport(result);
      } catch {
        scanFailuresRef.current++;
        shouldInvalidate = true;
        if (mountedRef.current) setError("Could not check pending messages.");
      } finally {
        try {
          if (shouldInvalidate) await invalidateFinancialData(queryClient);
        } catch {
          if (mountedRef.current)
            setError(
              (current) => current ?? "Could not refresh financial data.",
            );
        } finally {
          processingRef.current = false;
          if (mountedRef.current) {
            setIsProcessing(false);
            if (AppState.currentState === "active") {
              const queuedMode = queuedRefreshRef.current;
              queuedRefreshRef.current = null;
              if (queuedMode !== null) void refreshRef.current?.(queuedMode);
              else scheduleNextRetry();
            }
          }
        }
      }
    },
    [available, db, queryClient, clearRetryTimer, scheduleNextRetry],
  );
  // Use the same queue-wide lock for scan, discard and repair
  const runQueueAction = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      if (
        !available ||
        !mountedRef.current ||
        AppState.currentState !== "active" ||
        processingRef.current
      )
        throw new Error("Pending imports are busy or unavailable.");
      clearRetryTimer();
      processingRef.current = true;
      setIsProcessing(true);
      setError(null);
      try {
        return await action();
      } finally {
        processingRef.current = false;
        if (mountedRef.current) {
          setIsProcessing(false);
          if (AppState.currentState === "active") {
            const mode = queuedRefreshRef.current ?? "automatic";
            queuedRefreshRef.current = null;
            await refresh(mode);
          }
        }
      }
    },
    [available, clearRetryTimer, refresh],
  );
  const discardMessage = useCallback(
    (id: string) =>
      runQueueAction(async () => {
        const pending = await getPendingMessages();
        const item = pending.messages.find((message) => message.id === id);
        if (!item) {
          if (pending.unreadableIds.includes(id))
            throw new Error("This queue entry could not be read.");
          return; // Already gone.
        }
        const snapshot = pendingRetry.getSnapshot(id);
        const last = snapshot.lastResult;
        const failure =
          last?.status === "FAILED" || last?.status === "REVIEW_REQUIRED"
            ? last
            : null;
        if (
          getRecoveryAction({ ...snapshot, message: item, failure }).kind ===
          "NONE"
        )
          throw new Error("This message no longer requires attention.");
        const removed: unknown = await removePendingMessage(id);
        if (removed === false) throw new Error("Could not discard message.");
      }),
    [runQueueAction],
  );
  const repairMessage = useCallback(
    (id: string, replacement: string) =>
      runQueueAction(async () => {
        const result = await repairPendingMessage(db, id, replacement);
        if (result.ok) {
          // Persistence success remains success even if refreshing the UI fails.
          try {
            await invalidateFinancialData(queryClient);
          } catch {
            /* pull to refresh remains available */
          }
        }
        return result;
      }),
    [runQueueAction, db, queryClient],
  );
  const completeMessage = useCallback(
    (id: string, values: CompletionInput) =>
      runQueueAction(async () => {
        const result = await completePendingMessage(db, id, values);
        if (result.ok) {
          try {
            await invalidateFinancialData(queryClient);
          } catch {
            /* UI refresh is separate from persistence */
          }
        }
        return result;
      }),
    [runQueueAction, db, queryClient],
  );
  useEffect(() => {
    mountedRef.current = true;
    refreshRef.current = refresh;
    const subscription = available
      ? AppState.addEventListener("change", (state) => {
          if (state === "active") {
            scanFailuresRef.current = 0;
            void refresh("automatic");
          } else {
            clearRetryTimer();
            queuedRefreshRef.current = null;
          }
        })
      : null;
    const unsubscribeQueue = available
      ? subscribeToPendingMessagesChanged(() => {
          if (mountedRef.current && AppState.currentState === "active") {
            void refreshRef.current?.("automatic");
          }
        })
      : null;
    if (available) void refresh("automatic");
    return () => {
      mountedRef.current = false;
      refreshRef.current = null;
      queuedRefreshRef.current = null;
      clearRetryTimer();
      subscription?.remove();
      unsubscribeQueue?.();
    };
  }, [available, refresh, clearRetryTimer]);
  return (
    <AutomaticImportsContext.Provider
      value={{
        available,
        isProcessing,
        report,
        error,
        refresh,
        discardMessage,
        repairMessage,
        completeMessage,
      }}
    >
      {children}
    </AutomaticImportsContext.Provider>
  );
}
export function useAutomaticImports() {
  const context = useContext(AutomaticImportsContext);
  if (!context)
    throw new Error(
      "useAutomaticImports must be used within AutomaticImportsProvider.",
    );
  return context;
}
