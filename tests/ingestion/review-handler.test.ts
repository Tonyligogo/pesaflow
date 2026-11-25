import { describe, expect, it, vi } from "vitest";

import {
    applyBatchRetryResult,
    createRetryInput,
    getBatchReviewItems,
    retryBatchImportItem,
} from "../../src/services/ingestion/review-handler";

import { runBatchImport } from "../../src/services/ingestion/batch-import";

import type { MessageImporter } from "../../src/services/ingestion/types";

import {
    makeDuplicate,
    makeFailed,
    makeImported,
    makeInput,
    makeReviewRequired,
} from "./fixtures/batch";

describe("createRetryInput", () => {
  it("preserves the original message metadata", () => {
    const original = makeInput();

    const retry = createRetryInput(original, {
      accountId: "mpesa-1",
    });

    expect(retry.message).toEqual(original.message);

    expect(retry.options?.accountId).toBe("mpesa-1");
  });

  it("preserves previous options and applies overrides", () => {
    const original = {
      ...makeInput(),

      options: {
        allowAccountCreation: false,
        classificationOverride: "EXPENSE" as const,
        accountId: "mpesa-old",
      },
    };

    const retry = createRetryInput(original, {
      accountId: "mpesa-new",
    });

    expect(retry.options).toEqual({
      allowAccountCreation: false,
      classificationOverride: "EXPENSE",
      accountId: "mpesa-new",
    });

    expect(original.options.accountId).toBe("mpesa-old");
  });
});

describe("retryBatchImportItem", () => {
  it("retries the correct original message", async () => {
    const inputs = [makeInput(1), makeInput(2), makeInput(3)];

    const importer = vi.fn<MessageImporter>().mockResolvedValue(makeImported());

    const result = await retryBatchImportItem(
      inputs,

      {
        index: 1,
        result: makeReviewRequired(),
      },

      importer,

      {
        accountId: "mpesa-2",
      },
    );

    expect(result.status).toBe("IMPORTED");

    expect(importer).toHaveBeenCalledWith({
      message: inputs[1].message,

      options: {
        accountId: "mpesa-2",
      },
    });
  });

  it("allows retrying failed messages", async () => {
    const importer = vi.fn<MessageImporter>().mockResolvedValue(makeImported());

    const result = await retryBatchImportItem(
      [makeInput()],

      {
        index: 0,
        result: makeFailed(),
      },

      importer,
    );

    expect(result.status).toBe("IMPORTED");
  });

  it("rejects already imported messages", async () => {
    const importer = vi.fn<MessageImporter>();

    await expect(
      retryBatchImportItem(
        [makeInput()],

        {
          index: 0,
          result: makeImported(),
        },

        importer,
      ),
    ).rejects.toThrow("Only unresolved or failed imports");

    expect(importer).not.toHaveBeenCalled();
  });

  it("rejects duplicate messages", async () => {
    const importer = vi.fn<MessageImporter>();

    await expect(
      retryBatchImportItem(
        [makeInput()],

        {
          index: 0,
          result: makeDuplicate(),
        },

        importer,
      ),
    ).rejects.toThrow("Only unresolved or failed imports");
  });

  it("rejects an invalid message index", async () => {
    const importer = vi.fn<MessageImporter>();

    await expect(
      retryBatchImportItem(
        [makeInput()],

        {
          index: 10,
          result: makeReviewRequired(),
        },

        importer,
      ),
    ).rejects.toThrow("The original import message is unavailable");
  });
});

describe("batch review reports", () => {
  async function makeBatch() {
    const importer = vi
      .fn<MessageImporter>()
      .mockResolvedValueOnce(makeImported(true))
      .mockResolvedValueOnce(makeReviewRequired())
      .mockResolvedValueOnce(makeFailed())
      .mockResolvedValueOnce(makeDuplicate());

    return runBatchImport(
      [makeInput(1), makeInput(2), makeInput(3), makeInput(4)],

      importer,
    );
  }

  it("separates saved reviews from blocked imports", async () => {
    const batch = await makeBatch();

    const review = getBatchReviewItems(batch);

    expect(review.saved).toHaveLength(1);
    expect(review.blocked).toHaveLength(1);
    expect(review.failed).toHaveLength(1);

    expect(review.saved[0].index).toBe(0);
    expect(review.blocked[0].index).toBe(1);
    expect(review.failed[0].index).toBe(2);
  });

  it("updates the counters after a successful retry", async () => {
    const original = await makeBatch();

    const updated = applyBatchRetryResult(original, 1, makeImported(false));

    expect(updated).toMatchObject({
      processed: 4,
      imported: 2,
      duplicates: 1,
      reviewRequired: 0,
      failed: 1,
      importedNeedsReview: 1,
    });

    // The original report remains unchanged.
    expect(original.reviewRequired).toBe(1);
    expect(original.imported).toBe(1);
  });

  it("handles a retry that discovers a duplicate", async () => {
    const batch = await makeBatch();

    const updated = applyBatchRetryResult(batch, 1, makeDuplicate());

    expect(updated).toMatchObject({
      imported: 1,
      duplicates: 2,
      reviewRequired: 0,
      failed: 1,
    });
  });

  it("preserves unresolved status when a retry still needs review", async () => {
    const batch = await makeBatch();

    const updated = applyBatchRetryResult(batch, 1, makeReviewRequired());

    expect(updated.reviewRequired).toBe(1);
    expect(updated.processed).toBe(4);
  });

  it("rejects replacing a resolved result", async () => {
    const batch = await makeBatch();

    expect(() => applyBatchRetryResult(batch, 0, makeFailed())).toThrow(
      "This batch item is already resolved",
    );
  });
});
