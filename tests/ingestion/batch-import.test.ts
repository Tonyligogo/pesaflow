import { describe, expect, it, vi } from "vitest";

import {
  requiresSavedReview,
  runBatchImport,
} from "../../src/services/ingestion/batch-import";

import type {
  BatchImportProgress,
  ImportSuccess,
  MessageImporter,
} from "../../src/services/ingestion/types";

import {
  makeDuplicate,
  makeFailed,
  makeImported,
  makeInput,
  makeReviewRequired,
} from "./fixtures/batch";

function makeInputs(count: number) {
  return Array.from({ length: count }, (_, index) => makeInput(index + 1));
}

describe("runBatchImport", () => {
  it("handles an empty batch", async () => {
    const importer = vi.fn<MessageImporter>();

    const result = await runBatchImport([], importer);

    expect(result).toMatchObject({
      status: "COMPLETED",
      total: 0,
      processed: 0,
      remaining: 0,
      imported: 0,
      failed: 0,
      results: [],
    });

    expect(importer).not.toHaveBeenCalled();
  });

  it("processes messages sequentially in input order", async () => {
    const inputs = makeInputs(3);

    let activeImports = 0;
    let maximumActive = 0;

    const importer = vi.fn<MessageImporter>(async () => {
      activeImports++;

      maximumActive = Math.max(maximumActive, activeImports);

      await Promise.resolve();

      activeImports--;

      return makeImported();
    });

    const result = await runBatchImport(inputs, importer);

    expect(maximumActive).toBe(1);

    expect(importer.mock.calls).toEqual(inputs.map((input) => [input]));

    expect(result.imported).toBe(3);
  });

  it("counts all four import outcomes", async () => {
    const importer = vi
      .fn<MessageImporter>()
      .mockResolvedValueOnce(makeImported())
      .mockResolvedValueOnce(makeDuplicate())
      .mockResolvedValueOnce(makeReviewRequired())
      .mockResolvedValueOnce(makeFailed());

    const result = await runBatchImport(makeInputs(4), importer);

    expect(result).toMatchObject({
      status: "COMPLETED",
      total: 4,
      processed: 4,
      remaining: 0,
      imported: 1,
      duplicates: 1,
      reviewRequired: 1,
      failed: 1,
    });
  });

  it("preserves the original message indexes", async () => {
    const importer = vi.fn<MessageImporter>().mockResolvedValue(makeImported());

    const result = await runBatchImport(makeInputs(3), importer);

    expect(result.results.map((item) => item.index)).toEqual([0, 1, 2]);
  });

  it("counts saved messages requiring review", async () => {
    const importer = vi
      .fn<MessageImporter>()
      .mockResolvedValueOnce(makeImported(true))
      .mockResolvedValueOnce(makeImported(false));

    const result = await runBatchImport(makeInputs(2), importer);

    expect(result.imported).toBe(2);
    expect(result.importedNeedsReview).toBe(1);
    expect(result.reviewRequired).toBe(0);
  });

  it("continues after an unexpected exception", async () => {
    const importer = vi
      .fn<MessageImporter>()
      .mockResolvedValueOnce(makeImported())
      .mockRejectedValueOnce(new Error("Unexpected failure"))
      .mockResolvedValueOnce(makeImported());

    const result = await runBatchImport(makeInputs(3), importer);

    expect(result.imported).toBe(2);
    expect(result.failed).toBe(1);

    expect(result.results[1].result).toMatchObject({
      status: "FAILED",
      code: "IMPORT_FAILED",
    });
  });

  it("reports initial and incremental progress", async () => {
    const updates: BatchImportProgress[] = [];

    await runBatchImport(
      makeInputs(3),

      async () => makeImported(),

      {
        onProgress: (progress) => {
          updates.push(progress);
        },
      },
    );

    expect(updates.map((item) => item.processed)).toEqual([0, 1, 2, 3]);

    expect(updates.map((item) => item.remaining)).toEqual([3, 2, 1, 0]);
  });

  it("does not fail because of a progress callback", async () => {
    const result = await runBatchImport(
      makeInputs(2),

      async () => makeImported(),

      {
        onProgress: () => {
          throw new Error("UI callback failed");
        },
      },
    );

    expect(result.imported).toBe(2);
    expect(result.failed).toBe(0);
  });

  it("supports cancellation before processing", async () => {
    const controller = new AbortController();

    controller.abort();

    const importer = vi.fn<MessageImporter>();

    const result = await runBatchImport(makeInputs(3), importer, {
      signal: controller.signal,
    });

    expect(result).toMatchObject({
      status: "CANCELLED",
      processed: 0,
      remaining: 3,
    });

    expect(importer).not.toHaveBeenCalled();
  });

  it("stops after the current message finishes", async () => {
    const controller = new AbortController();

    const importer = vi.fn<MessageImporter>(async () => {
      controller.abort();
      return makeImported();
    });

    const result = await runBatchImport(makeInputs(5), importer, {
      signal: controller.signal,
    });

    expect(result).toMatchObject({
      status: "CANCELLED",
      processed: 1,
      imported: 1,
      remaining: 4,
    });

    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("supports cancellation through a progress callback", async () => {
    const controller = new AbortController();

    const importer = vi.fn<MessageImporter>().mockResolvedValue(makeImported());

    const result = await runBatchImport(
      makeInputs(5),

      importer,

      {
        signal: controller.signal,

        onProgress: (progress) => {
          if (progress.processed === 2) {
            controller.abort();
          }
        },
      },
    );

    expect(result.processed).toBe(2);
    expect(result.remaining).toBe(3);
    expect(result.status).toBe("CANCELLED");
  });

  it("returns completed if the final message finishes", async () => {
    const controller = new AbortController();

    const result = await runBatchImport(
      makeInputs(1),

      async () => {
        controller.abort();
        return makeImported();
      },

      { signal: controller.signal },
    );

    expect(result.status).toBe("COMPLETED");
    expect(result.processed).toBe(1);
  });
});

describe("requiresSavedReview", () => {
  it("recognizes saved transactions needing review", () => {
    expect(requiresSavedReview(makeImported(true))).toBe(true);

    expect(requiresSavedReview(makeImported(false))).toBe(false);
  });

  it("recognizes observation-only Fuliza imports", () => {
    const date = new Date();

    const result: ImportSuccess = {
      ...makeImported(),

      transactions: [],

      observations: [
        {
          id: "observation-1",
          accountId: "fuliza-1",
          walletAccountId: "mpesa-1",
          importRecordId: "import-1",

          operation: "OVERDRAFT_BORROWING",
          amount: 50000,

          outstandingAmount: 50500,
          availableLimit: 99500,
          accessFee: 500,
          walletBalanceAfter: null,
          dueDate: null,

          observedAt: date,
          createdAt: date,

          isTimestampEstimated: true,
          needsReview: true,
        },
      ],
    };

    expect(requiresSavedReview(result)).toBe(true);
  });
});
