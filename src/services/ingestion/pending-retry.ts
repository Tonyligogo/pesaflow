/** Minimal structural contract compatible with ImportResult. No native dependencies. */
export type RetryImportResult =
  | { status: "IMPORTED" | "DUPLICATE" | "REVIEW_REQUIRED" }
  | { status: "FAILED"; code: string };

export type RetryMode = "automatic" | "manual";
export type RetryOutcome<R> =
  | {
      kind: "IMPORT";
      result: R;
      acknowledgement: "NOT_REQUIRED" | "REMOVED" | "FAILED";
    }
  | { kind: "ACK_ONLY"; acknowledgement: "REMOVED" | "FAILED" }
  | { kind: "THREW" }
  | {
      kind: "DEFERRED";
      reason: "WAITING" | "BLOCKED" | "EXHAUSTED" | "IN_FLIGHT";
      lastResult?: R;
    };

export type PendingRetryState =
  | "READY"
  | "WAITING"
  | "BLOCKED"
  | "EXHAUSTED"
  | "IN_FLIGHT";
export interface PendingRetrySnapshot<R> {
  state: PendingRetryState;
  phase: "IMPORT" | "ACK";
  nextRetryAt: number | null;
  lastResult?: R;
}

type Entry<R> = {
  phase: "IMPORT" | "ACK";
  failures: number;
  dueAt: number | null;
  lastResult?: R;
  blocked: boolean;
};

const DELAYS = [5_000, 30_000, 120_000] as const;
export function isRetryableImport(result: RetryImportResult): boolean {
  return (
    result.status === "FAILED" &&
    (result.code === "DATABASE_ERROR" || result.code === "IMPORT_FAILED")
  );
}

/** One instance for the entire JS runtime, shared by foreground and manual refresh. */
export class PendingRetryController<R extends RetryImportResult> {
  private entries = new Map<string, Entry<R>>();
  private inFlight = new Set<string>();
  private unreadable = new Set<string>();
  constructor(private readonly clock: () => number = Date.now) {}

  /** Call only after a successful full native enumeration. Unreadable entries remain queued. */
  retainOnly(
    ids: Iterable<string>,
    unreadableIds: Iterable<string> = [],
  ): void {
    this.unreadable = new Set(unreadableIds);
    const keep = new Set([...ids, ...this.unreadable]);
    for (const id of this.entries.keys()) {
      if (!keep.has(id) && !this.inFlight.has(id)) this.entries.delete(id);
    }
  }

  getSnapshot(id: string): PendingRetrySnapshot<R> {
    const entry = this.entries.get(id);
    const state = this.inFlight.has(id)
      ? "IN_FLIGHT"
      : !entry
        ? "READY"
        : entry.blocked
          ? "BLOCKED"
          : entry.dueAt === null
            ? "EXHAUSTED"
            : "WAITING";
    return {
      state,
      phase: entry?.phase ?? "IMPORT",
      nextRetryAt: entry?.dueAt ?? null,
      lastResult: entry?.lastResult,
    };
  }

  /** A corrected message is not the original queued text. Failed corrections
   * must not replace the original retry state or schedule an automatic retry. */
  async repair(args: {
    id: string;
    importOne: () => Promise<R>;
    acknowledge: () => Promise<void>;
  }): Promise<RetryOutcome<R>> {
    const { id, importOne, acknowledge } = args;
    const entry = this.entries.get(id);
    if (this.inFlight.has(id)) return { kind: "DEFERRED", reason: "IN_FLIGHT" };
    if (!entry?.blocked || entry.phase !== "IMPORT") {
      return {
        kind: "DEFERRED",
        reason: "BLOCKED",
        lastResult: entry?.lastResult,
      };
    }
    this.inFlight.add(id);
    try {
      let result: R;
      try {
        result = await importOne();
      } catch {
        return { kind: "THREW" };
      }
      if (result.status === "IMPORTED" || result.status === "DUPLICATE") {
        return {
          kind: "IMPORT",
          result,
          acknowledgement: await this.acknowledge(id, acknowledge, 0),
        };
      }
      return { kind: "IMPORT", result, acknowledgement: "NOT_REQUIRED" };
    } finally {
      this.inFlight.delete(id);
    }
  }

  /** Earliest retry deadline; null means no timer is necessary */
  nextRetryAt(): number | null {
    let next: number | null = null;
    for (const [id, entry] of this.entries) {
      if (
        this.inFlight.has(id) ||
        this.unreadable.has(id) ||
        entry.dueAt === null
      )
        continue;
      next = next === null ? entry.dueAt : Math.min(next, entry.dueAt);
    }
    return next;
  }

  private failed(
    id: string,
    phase: Entry<R>["phase"],
    previousFailures: number,
    lastResult?: R,
  ): void {
    const failures = previousFailures + 1;
    const delay = DELAYS[failures - 1];
    this.entries.set(id, {
      phase,
      failures,
      dueAt: delay === undefined ? null : this.clock() + delay,
      blocked: false,
      lastResult,
    });
  }

  private async acknowledge(
    id: string,
    remove: () => Promise<void>,
    failures: number,
  ): Promise<"REMOVED" | "FAILED"> {
    try {
      await remove();
      this.entries.delete(id);
      return "REMOVED";
    } catch {
      this.failed(id, "ACK", failures);
      return "FAILED";
    }
  }

  async process(args: {
    id: string;
    mode?: RetryMode;
    importOne: () => Promise<R>;
    acknowledge: () => Promise<void>;
  }): Promise<RetryOutcome<R>> {
    const { id, importOne, acknowledge, mode = "automatic" } = args;
    if (this.inFlight.has(id)) return { kind: "DEFERRED", reason: "IN_FLIGHT" };
    const entry = this.entries.get(id);
    if (entry && mode === "automatic") {
      if (entry.blocked)
        return {
          kind: "DEFERRED",
          reason: "BLOCKED",
          lastResult: entry.lastResult,
        };
      if (entry.dueAt === null)
        return {
          kind: "DEFERRED",
          reason: "EXHAUSTED",
          lastResult: entry.lastResult,
        };
      if (entry.dueAt > this.clock())
        return {
          kind: "DEFERRED",
          reason: "WAITING",
          lastResult: entry.lastResult,
        };
    }
    // Explicit user retry grants a fresh bounded budget, without forgetting a committed import.
    const failures = mode === "manual" ? 0 : (entry?.failures ?? 0);
    this.inFlight.add(id);
    try {
      if (entry?.phase === "ACK") {
        return {
          kind: "ACK_ONLY",
          acknowledgement: await this.acknowledge(id, acknowledge, failures),
        };
      }
      let result: R;
      try {
        result = await importOne();
      } catch {
        // Never expose raw exceptions containing SQL parameters or SMS content.
        this.failed(id, "IMPORT", failures);
        return { kind: "THREW" };
      }
      if (result.status === "IMPORTED" || result.status === "DUPLICATE") {
        // Once committed, retries in this runtime only acknowledge the queue entry.
        return {
          kind: "IMPORT",
          result,
          acknowledgement: await this.acknowledge(id, acknowledge, 0),
        };
      }
      if (isRetryableImport(result))
        this.failed(id, "IMPORT", failures, result);
      else
        this.entries.set(id, {
          phase: "IMPORT",
          failures,
          dueAt: null,
          blocked: true,
          lastResult: result,
        });
      return { kind: "IMPORT", result, acknowledgement: "NOT_REQUIRED" };
    } finally {
      this.inFlight.delete(id);
    }
  }
}
