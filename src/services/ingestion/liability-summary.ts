import type { CreditFacilityObservation } from "../../db/schema";

export type LiabilityObservation = Pick<
  CreditFacilityObservation,
  | "outstandingAmount"
  | "availableLimit"
  | "dueDate"
  | "observedAt"
  | "createdAt"
  | "isTimestampEstimated"
>;

export interface LiabilitySummary {
  status: "UNKNOWN" | "REPORTED" | "CONFLICT";

  outstandingAmount: number | null;
  availableLimit: number | null;
  dueDate: string | null;

  observedAt: Date | null;

  isTimestampEstimated: boolean;
  isProvisional: boolean;
  hasEstimatedObservations: boolean;
}

/**
 * Calculate a liability snapshot from observations
 * belonging to one credit facility account.
 */
export function summarizeLiability(
  observations: readonly LiabilityObservation[],
): LiabilitySummary {
  const hasEstimatedObservations = observations.some(
    (item) => item.isTimestampEstimated,
  );

  const unknown: LiabilitySummary = {
    status: "UNKNOWN",

    outstandingAmount: null,
    availableLimit: null,
    dueDate: null,
    observedAt: null,

    isTimestampEstimated: false,
    isProvisional: true,
    hasEstimatedObservations,
  };

  const valid = observations.filter(
    (item) =>
      Number.isFinite(item.observedAt.getTime()) &&
      Number.isFinite(item.createdAt.getTime()),
  );

  if (valid.length === 0) {
    return unknown;
  }

  const reliable = valid.filter((item) => !item.isTimestampEstimated);

  // Prefer reliably dated observations.
  // Estimated observations are only a fallback.
  const candidates = reliable.length > 0 ? reliable : valid;

  const sorted = [...candidates].sort(
    (a, b) =>
      b.observedAt.getTime() - a.observedAt.getTime() ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );

  const latest = sorted[0];

  if (!latest) {
    return unknown;
  }

  const simultaneous = sorted.filter(
    (item) => item.observedAt.getTime() === latest.observedAt.getTime(),
  );

  const hasConflict = simultaneous.some(
    (item) =>
      item.outstandingAmount !== latest.outstandingAmount ||
      item.availableLimit !== latest.availableLimit ||
      item.dueDate !== latest.dueDate,
  );

  // Import order cannot reliably determine which
  // of two contradictory snapshots is correct.
  if (hasConflict) {
    return {
      ...unknown,

      status: "CONFLICT",

      observedAt: latest.observedAt,

      isTimestampEstimated: latest.isTimestampEstimated,
    };
  }

  return {
    status: latest.outstandingAmount === null ? "UNKNOWN" : "REPORTED",

    outstandingAmount: latest.outstandingAmount,

    availableLimit: latest.availableLimit,

    dueDate: latest.dueDate,
    observedAt: latest.observedAt,

    isTimestampEstimated: latest.isTimestampEstimated,

    isProvisional:
      latest.outstandingAmount === null ||
      latest.isTimestampEstimated ||
      hasEstimatedObservations ||
      valid.length !== observations.length,

    hasEstimatedObservations,
  };
}
