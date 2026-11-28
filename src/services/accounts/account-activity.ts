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
