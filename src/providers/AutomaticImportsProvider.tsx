import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from "react";

import { AppState, Platform } from "react-native";

import { useQueryClient } from "@tanstack/react-query";

import { useDatabase } from "../db/provider";

import { isShortcutsAvailable } from "../../modules/pesaflow-shortcuts";

import {
    processPendingMessages,
    type PendingImportReport,
} from "../services/ingestion/process-pending-messages";

import { invalidateFinancialData } from "../lib/invalidate-financial-data";

interface AutomaticImportsContextValue {
  available: boolean;

  isProcessing: boolean;

  report: PendingImportReport | null;

  error: string | null;

  refresh: () => Promise<void>;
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

  const available = Platform.OS === "ios" && isShortcutsAvailable();

  const [isProcessing, setIsProcessing] = useState(false);

  const [report, setReport] = useState<PendingImportReport | null>(null);

  const [error, setError] = useState<string | null>(null);

  const processingRef = useRef(false);
  const mountedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (
      !available ||
      !mountedRef.current ||
      processingRef.current ||
      AppState.currentState !== "active"
    ) {
      return;
    }

    processingRef.current = true;

    setIsProcessing(true);
    setError(null);

    let shouldInvalidate = false;

    try {
      const result = await processPendingMessages(
        db,

        () => mountedRef.current && AppState.currentState === "active",
      );

      shouldInvalidate = result.imported > 0;

      if (mountedRef.current) {
        setReport(result);
      }
    } catch {
      // An unexpected exception could occur
      // after earlier messages were committed.
      shouldInvalidate = true;

      if (mountedRef.current) {
        setError("Could not process pending messages. Please try again.");
      }
    } finally {
      try {
        if (shouldInvalidate) {
          await invalidateFinancialData(queryClient);
        }
      } finally {
        processingRef.current = false;

        if (mountedRef.current) {
          setIsProcessing(false);
        }
      }
    }
  }, [available, db, queryClient]);

  useEffect(() => {
    mountedRef.current = true;

    if (!available) {
      return () => {
        mountedRef.current = false;
      };
    }

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh();
      }
    });

    // Process messages on initial launch.
    void refresh();

    return () => {
      mountedRef.current = false;
      subscription.remove();
    };
  }, [available, refresh]);

  return (
    <AutomaticImportsContext.Provider
      value={{
        available,
        isProcessing,
        report,
        error,
        refresh,
      }}
    >
      {children}
    </AutomaticImportsContext.Provider>
  );
}

export function useAutomaticImports() {
  const context = useContext(AutomaticImportsContext);

  if (!context) {
    throw new Error(
      "useAutomaticImports must be used within AutomaticImportsProvider.",
    );
  }

  return context;
}
