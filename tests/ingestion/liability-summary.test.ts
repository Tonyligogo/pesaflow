import { describe, expect, it } from "vitest";

import {
    summarizeLiability,
    type LiabilityObservation,
} from "../../src/services/ingestion/liability-summary";

function makeObservation(
  overrides: Partial<LiabilityObservation> = {},
): LiabilityObservation {
  return {
    outstandingAmount: 50000,
    availableLimit: 100000,
    dueDate: "2026-12-23",

    observedAt: new Date("2026-11-23T08:00:00Z"),

    createdAt: new Date("2026-11-23T08:01:00Z"),

    isTimestampEstimated: false,

    ...overrides,
  };
}

describe("summarizeLiability", () => {
  it("returns unknown when no observations exist", () => {
    expect(summarizeLiability([])).toMatchObject({
      status: "UNKNOWN",
      outstandingAmount: null,
      isProvisional: true,
    });
  });

  it("returns the reported outstanding amount", () => {
    expect(summarizeLiability([makeObservation()])).toMatchObject({
      status: "REPORTED",
      outstandingAmount: 50000,
      availableLimit: 100000,
      isProvisional: false,
    });
  });

  it("uses the latest reliable observation", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: 20000,
        observedAt: new Date("2026-11-24T08:00:00Z"),
      }),

      makeObservation({
        outstandingAmount: 50000,
      }),
    ]);

    expect(result.outstandingAmount).toBe(20000);
  });

  it("does not sum outstanding amounts", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: 100000,
      }),

      makeObservation({
        outstandingAmount: 30000,
        observedAt: new Date("2026-11-24T08:00:00Z"),
      }),
    ]);

    expect(result.outstandingAmount).toBe(30000);
  });

  it("preserves fully repaid debt", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: 0,
      }),
    ]);

    expect(result).toMatchObject({
      status: "REPORTED",
      outstandingAmount: 0,
    });
  });

  it("does not interpret missing debt as zero", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: null,
      }),
    ]);

    expect(result).toMatchObject({
      status: "UNKNOWN",
      outstandingAmount: null,
    });
  });

  it("does not overwrite reliable debt with an estimated observation", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: 50000,
      }),

      makeObservation({
        outstandingAmount: 10000,
        observedAt: new Date("2026-11-25T08:00:00Z"),
        isTimestampEstimated: true,
      }),
    ]);

    expect(result).toMatchObject({
      outstandingAmount: 50000,
      isTimestampEstimated: false,
      hasEstimatedObservations: true,
      isProvisional: true,
    });
  });

  it("supports estimated observations provisionally", () => {
    const result = summarizeLiability([
      makeObservation({
        isTimestampEstimated: true,
      }),
    ]);

    expect(result).toMatchObject({
      status: "REPORTED",
      outstandingAmount: 50000,
      isTimestampEstimated: true,
      isProvisional: true,
    });
  });

  it("detects conflicting simultaneous observations", () => {
    const result = summarizeLiability([
      makeObservation({
        outstandingAmount: 50000,
      }),

      makeObservation({
        outstandingAmount: 60000,
      }),
    ]);

    expect(result).toMatchObject({
      status: "CONFLICT",
      outstandingAmount: null,
      isProvisional: true,
    });
  });

  it("accepts identical simultaneous observations", () => {
    const result = summarizeLiability([makeObservation(), makeObservation()]);

    expect(result).toMatchObject({
      status: "REPORTED",
      outstandingAmount: 50000,
    });
  });

  it("does not combine values from different snapshots", () => {
    const result = summarizeLiability([
      makeObservation({
        availableLimit: 100000,
      }),

      makeObservation({
        outstandingAmount: 20000,
        availableLimit: null,
        observedAt: new Date("2026-11-24T08:00:00Z"),
      }),
    ]);

    expect(result).toMatchObject({
      outstandingAmount: 20000,
      availableLimit: null,
    });
  });
});
