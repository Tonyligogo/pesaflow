/** All amounts are integer minor units. These summaries are not balances. */
export interface ActivityEntry {
  direction: "CREDIT" | "DEBIT";
  amount: number;
  fee: number;
  isFeeKnown: boolean;
  type: string;
  transferGroupId: string | null;
}
export function summarizeAccountActivity(rows: readonly ActivityEntry[]) {
  let moneyIn = 0, moneyOut = 0, knownFees = 0, unknownFeeCount = 0;
  let contributions = 0, withdrawals = 0, linkedTransferCount = 0;
  for (const row of rows) {
    if (row.direction === "CREDIT") moneyIn += row.amount;
    else moneyOut += row.amount;
    if (row.isFeeKnown) knownFees += row.fee;
    else unknownFeeCount++;
    if (row.type === "TRANSFER" && row.transferGroupId) {
      linkedTransferCount++;
      if (row.direction === "CREDIT") contributions += row.amount;
      else withdrawals += row.amount;
    }
  }
  return { moneyIn, moneyOut, knownFees, unknownFeeCount, contributions, withdrawals,
    netContributions: contributions - withdrawals, linkedTransferCount, count: rows.length };
}

export interface RecordedValue {
  amount: number | null;
  at: Date;
  estimated: boolean;
}
export type LatestRecordedValue =
  | { status: "UNAVAILABLE" }
  | { status: "CONFLICT"; at: Date }
  | { status: "RECORDED"; amount: number; at: Date; estimated: boolean };

/** Last known value by event time, not insert time. Do not fabricate a value
 * from a conflicting timestamp or sum successive balance observations. */
export function latestRecordedValue(rows: readonly RecordedValue[]): LatestRecordedValue {
  let latest = -Infinity;
  let values = new Set<number>();
  let estimated = false;
  for (const row of rows) {
    const time = row.at.getTime();
    if (row.amount === null || !Number.isFinite(time)) continue;
    if (time > latest) {
      latest = time; values = new Set([row.amount]); estimated = row.estimated;
    } else if (time === latest) {
      values.add(row.amount); estimated ||= row.estimated;
    }
  }
  if (values.size === 0) return { status: "UNAVAILABLE" };
  const at = new Date(latest);
  if (values.size > 1) return { status: "CONFLICT", at };
  return { status: "RECORDED", amount: [...values][0]!, at, estimated };
}

/** Transaction evidence used only for resolving simultaneous ledger reports. */
export interface LedgerBalanceEntry {
  direction: "CREDIT" | "DEBIT";
  amount: number;
  fee: number;
  isFeeKnown: boolean;
  balanceAfter: number | null;
  transactedAt: Date;
  isTimestampEstimated: boolean;
}

/**
 * Resolve an exact timestamp tie only when every entry forms one linear,
 * non-cyclic balance chain. Never use insertion order or invent timestamps.
 * Independent account snapshots must agree with the resolved closing balance.
 */
export function latestLedgerRecordedValue(
  rows: readonly LedgerBalanceEntry[],
  snapshot?: RecordedValue,
): LatestRecordedValue {
  const recordedValues: RecordedValue[] = rows.map((row) => ({
    amount: row.balanceAfter,
    at: row.transactedAt,
    estimated: row.isTimestampEstimated,
  }));
  if (snapshot) recordedValues.push(snapshot);
  const latest = latestRecordedValue(recordedValues);
  if (latest.status !== "CONFLICT") return latest;

  const time = latest.at.getTime();
  const tied = rows.filter((row) => row.transactedAt.getTime() === time);
  if (tied.length < 2) return latest;

  // Each edge is a balance before -> balance after for one ledger entry.
  // Reject repeated starts/ends and loops rather than guessing an ordering.
  const next = new Map<number, number>();
  const ends = new Set<number>();
  for (const row of tied) {
    if (
      row.isTimestampEstimated || !row.isFeeKnown ||
      row.balanceAfter === null || !Number.isSafeInteger(row.balanceAfter) ||
      !Number.isSafeInteger(row.amount) || row.amount <= 0 ||
      !Number.isSafeInteger(row.fee) || row.fee < 0 ||
      (row.direction !== "CREDIT" && row.direction !== "DEBIT")
    ) return latest;

    const movement = (row.direction === "CREDIT" ? row.amount : -row.amount) - row.fee;
    const before = row.balanceAfter - movement;
    const after = row.balanceAfter;
    if (!Number.isSafeInteger(movement) || !Number.isSafeInteger(before) ||
        movement === 0 || next.has(before) || ends.has(after)) return latest;
    next.set(before, after);
    ends.add(after);
  }

  const starts = [...next.keys()].filter((before) => !ends.has(before));
  if (starts.length !== 1) return latest;

  let closing = starts[0]!;
  let visited = 0;
  while (next.has(closing) && visited < tied.length) {
    closing = next.get(closing)!;
    visited++;
  }
  // A disconnected group or a cycle must not be treated as resolved.
  if (visited !== tied.length || next.has(closing)) return latest;

  if (snapshot && snapshot.amount !== null && snapshot.at.getTime() === time &&
      (snapshot.amount !== closing || snapshot.estimated)) return latest;

  return { status: "RECORDED", amount: closing, at: latest.at, estimated: false };
}
