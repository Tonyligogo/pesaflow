import { useEffect, useRef, useState } from "react";

import { useBatchImport } from "./useBatchImport";
import { useRetryImport } from "./useRetryImport";

import {
    applyBatchRetryResult,
    createRetryInput,
    getBatchReviewItems,
} from "../services/ingestion/review-handler";

import type {
    BatchImportProgress,
    BatchImportResult,
    ImportMessageInput,
    ImportMessageOptions,
    ImportResult,
} from "../services/ingestion/types";

export type ImportSessionOperation = "IDLE" | "IMPORTING" | "RETRYING";

function snapshotInput(input: ImportMessageInput): ImportMessageInput {
  return {
    message: {
      ...input.message,

      receivedAt: input.message.receivedAt
        ? new Date(input.message.receivedAt.getTime())
        : undefined,
    },

    options: input.options ? { ...input.options } : undefined,
  };
}

export function useImportSession() {
  const batchMutation = useBatchImport();
  const retryMutation = useRetryImport();

  const [operation, setOperation] = useState<ImportSessionOperation>("IDLE");

  const [progress, setProgress] = useState<BatchImportProgress | null>(null);

  const [report, setReport] = useState<BatchImportResult | null>(null);

  const [isCancelling, setIsCancelling] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const inputsRef = useRef<ImportMessageInput[]>([]);

  const reportRef = useRef<BatchImportResult | null>(null);

  const controllerRef = useRef<AbortController | null>(null);

  // A ref provides an immediate lock, unlike
  // React state updates which may be batched.
  const busyRef = useRef(false);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      controllerRef.current?.abort();

      inputsRef.current = [];
      reportRef.current = null;
    };
  }, []);

  function acquireLock(nextOperation: ImportSessionOperation) {
    if (busyRef.current) {
      throw new Error("An import operation is already running.");
    }

    busyRef.current = true;

    setOperation(nextOperation);
    setError(null);
  }

  function releaseLock() {
    busyRef.current = false;

    if (mountedRef.current) {
      setOperation("IDLE");
      setIsCancelling(false);
    }
  }

  function publishReport(nextReport: BatchImportResult) {
    if (!mountedRef.current) {
      return;
    }

    reportRef.current = nextReport;

    setReport(nextReport);
  }

  async function startImport(
    inputs: readonly ImportMessageInput[],
  ): Promise<BatchImportResult> {
    acquireLock("IMPORTING");

    const controller = new AbortController();

    controllerRef.current = controller;

    try {
      // Preserve the input order and metadata.
      const sessionInputs = inputs.map(snapshotInput);

      inputsRef.current = sessionInputs;

      reportRef.current = null;

      setReport(null);
      setProgress(null);
      setIsCancelling(false);

      const result = await batchMutation.mutateAsync({
        inputs: sessionInputs,

        options: {
          signal: controller.signal,

          onProgress: (nextProgress) => {
            if (mountedRef.current) {
              setProgress(nextProgress);
            }
          },
        },
      });

      publishReport(result);

      if (mountedRef.current) {
        const { status, results, ...finalProgress } = result;

        setProgress(finalProgress);
      }

      return result;
    } catch {
      if (mountedRef.current) {
        setError(
          "The import could not be completed. Previously committed messages remain saved.",
        );
      }

      throw new Error("Batch import could not be completed.");
    } finally {
      controllerRef.current = null;

      // Release mutation data and variables.
      batchMutation.reset();

      releaseLock();
    }
  }

  function cancelImport(): void {
    if (!controllerRef.current) {
      return;
    }

    setIsCancelling(true);

    controllerRef.current.abort();
  }

  async function retryItem(
    index: number,
    overrides: ImportMessageOptions = {},
  ): Promise<ImportResult> {
    const currentReport = reportRef.current;

    if (!currentReport) {
      throw new Error("No active import report.");
    }

    const item = currentReport.results.find((entry) => entry.index === index);

    if (!item) {
      throw new Error("The selected import item does not exist.");
    }

    if (
      item.result.status !== "REVIEW_REQUIRED" &&
      item.result.status !== "FAILED"
    ) {
      throw new Error("This import item is already resolved.");
    }

    acquireLock("RETRYING");

    try {
      const originalInputs = inputsRef.current;

      const original = originalInputs[index];

      if (!original) {
        throw new Error("The original message is unavailable.");
      }

      const result = await retryMutation.mutateAsync({
        originalInputs,
        item,
        overrides,
      });

      const updatedReport = applyBatchRetryResult(currentReport, index, result);

      if (mountedRef.current) {
        // Preserve selections for subsequent retries
        // if this attempt still requires review.
        inputsRef.current[index] = createRetryInput(original, overrides);

        publishReport(updatedReport);

        const { status, results, ...updatedProgress } = updatedReport;

        setProgress(updatedProgress);
      }

      return result;
    } catch {
      if (mountedRef.current) {
        setError("The selected message could not be retried.");
      }

      throw new Error("Import retry could not be completed.");
    } finally {
      retryMutation.reset();

      releaseLock();
    }
  }

  function getRemainingInputs(): ImportMessageInput[] {
    const currentReport = reportRef.current;

    if (!currentReport || busyRef.current) {
      return [];
    }

    return inputsRef.current.slice(currentReport.processed).map(snapshotInput);
  }

  function clearSession(): void {
    if (busyRef.current) {
      throw new Error("Cannot clear an active import session.");
    }

    inputsRef.current = [];
    reportRef.current = null;

    setProgress(null);
    setReport(null);
    setError(null);
    setIsCancelling(false);

    batchMutation.reset();
    retryMutation.reset();
  }

  const reviewItems = report
    ? getBatchReviewItems(report)
    : {
        blocked: [],
        saved: [],
        failed: [],
      };

  const percentage =
    progress && progress.total > 0
      ? Math.round((progress.processed / progress.total) * 100)
      : report?.status === "COMPLETED"
        ? 100
        : 0;

  return {
    // State
    operation,
    progress,
    report,
    reviewItems,
    percentage,
    error,

    // Derived state
    isBusy: operation !== "IDLE",

    isImporting: operation === "IMPORTING",

    isRetrying: operation === "RETRYING",

    isCancelling,

    // Operations
    startImport,
    cancelImport,
    retryItem,
    getRemainingInputs,
    clearSession,
  };
}
