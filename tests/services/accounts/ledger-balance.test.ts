import { describe, expect, it } from "vitest";
import {
  latestLedgerRecordedValue,
  latestRecordedValue,
  type LedgerBalanceEntry,
} from "../../../src/services/accounts/account-activity";

const at = new Date("2026-12-04T06:41:00Z");
const earlier = new Date("2026-12-04T06:37:00Z");
const tx = (amount: number, balanceAfter: number | null, overrides: Partial<LedgerBalanceEntry> = {}): LedgerBalanceEntry => ({
  direction: "DEBIT", amount, fee: 0, isFeeKnown: true, balanceAfter,
  transactedAt: at, isTimestampEstimated: false, ...overrides,
});
const deposit = tx(1_000_000, 527_088);
const savings = tx(450_000, 77_088);
const received = tx(1_190_500, 1_527_088, { direction: "CREDIT", transactedAt: earlier });
const snapshot = (amount: number, when = at) => ({ amount, at: when, estimated: false });
const resolve = latestLedgerRecordedValue;

describe("ledger balance timestamp ties", () => {
  it("resolves the reported M-Pesa sequence in either input order", () => {
    const expected = { status: "RECORDED", amount: 77_088, at, estimated: false };
    expect(resolve([received, deposit, savings])).toEqual(expected);
    expect(resolve([savings, deposit, received])).toEqual(expected);
  });
  it("includes fees and credits in the movement", () => {
    expect(resolve([tx(100, 900), tx(200, 1080, { direction: "CREDIT", fee: 20 })])).toMatchObject({ status: "RECORDED", amount: 1080 });
  });
  it("resolves three same-time entries", () => {
    expect(resolve([savings, tx(70_000, 7088), deposit])).toMatchObject({ status: "RECORDED", amount: 7088 });
  });
  it("retains conflicts when reports are disconnected", () => {
    expect(resolve([deposit, tx(450_000, 12345)])).toMatchObject({ status: "CONFLICT" });
  });
  it("does not infer unknown fees or estimated timestamps", () => {
    expect(resolve([deposit, { ...savings, isFeeKnown: false }])).toMatchObject({ status: "CONFLICT" });
    expect(resolve([deposit, { ...savings, isTimestampEstimated: true }])).toMatchObject({ status: "CONFLICT" });
  });
  it("rejects missing same-time balance evidence", () => {
    expect(resolve([deposit, savings, tx(100, null)])).toMatchObject({ status: "CONFLICT" });
  });
  it("rejects branches and cycles", () => {
    expect(resolve([deposit, savings, tx(200_000, 327_088)])).toMatchObject({ status: "CONFLICT" });
    expect(resolve([tx(100, 900), tx(100, 1000, { direction: "CREDIT" })])).toMatchObject({ status: "CONFLICT" });
    expect(resolve([deposit, savings, tx(100, 900), tx(100, 1000, { direction: "CREDIT" })])).toMatchObject({ status: "CONFLICT" });
  });
  it("preserves independent snapshot evidence", () => {
    expect(resolve([deposit, savings], snapshot(77_088))).toMatchObject({ status: "RECORDED", amount: 77_088 });
    expect(resolve([deposit, savings], snapshot(527_088))).toMatchObject({ status: "CONFLICT" });
    expect(resolve([deposit], snapshot(77_088))).toMatchObject({ status: "CONFLICT" });
    expect(resolve([deposit, savings], snapshot(1234, new Date(at.getTime() + 60_000)))).toMatchObject({ status: "RECORDED", amount: 1234 });
  });
  it("preserves ordinary balance selection and known zero", () => {
    expect(resolve([received, savings])).toMatchObject({ status: "RECORDED", amount: 77_088 });
    expect(resolve([tx(100, 0)])).toMatchObject({ status: "RECORDED", amount: 0 });
    expect(resolve([])).toEqual({ status: "UNAVAILABLE" });
  });
  it("leaves generic facility observations unchanged", () => {
    expect(latestRecordedValue([snapshot(527_088), snapshot(77_088)])).toMatchObject({ status: "CONFLICT" });
  });
  it("rejects unsafe arithmetic", () => {
    expect(resolve([deposit, tx(Number.MAX_SAFE_INTEGER, 77_088)])).toMatchObject({ status: "CONFLICT" });
  });
});
