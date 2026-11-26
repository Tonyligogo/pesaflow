import { describe, expect, it, vi } from "vitest";

import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { queryKeys } from "../../src/lib/query-keys";

import {
    FINANCIAL_QUERY_KEYS,
    invalidateFinancialData,
} from "../../src/lib/invalidate-financial-data";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        networkMode: "always",
        staleTime: Infinity,
        gcTime: Infinity,
      },
    },
  });
}

describe("invalidateFinancialData", () => {
  it("invalidates all affected financial query families", async () => {
    const client = makeQueryClient();

    try {
      const keys = FINANCIAL_QUERY_KEYS.map((root) => [...root, "test"]);

      for (const key of keys) {
        client.setQueryData(key, {
          example: true,
        });
      }

      await invalidateFinancialData(client);

      for (const key of keys) {
        expect(client.getQueryState(key)?.isInvalidated).toBe(true);
      }
    } finally {
      client.clear();
    }
  });

  it("does not invalidate unrelated queries", async () => {
    const client = makeQueryClient();

    try {
      const categories = [...queryKeys.categories.all, "test"];

      const preferences = ["preferences"];

      client.setQueryData(categories, []);
      client.setQueryData(preferences, {});

      await invalidateFinancialData(client);

      expect(client.getQueryState(categories)?.isInvalidated).toBe(false);

      expect(client.getQueryState(preferences)?.isInvalidated).toBe(false);
    } finally {
      client.clear();
    }
  });

  it("refetches active financial queries", async () => {
    const client = makeQueryClient();

    const queryKey = [...queryKeys.accounts.all, "balance-test"];

    const queryFn = vi.fn().mockResolvedValue(200000);

    const observer = new QueryObserver(client, {
      queryKey,
      queryFn,

      initialData: 100000,
      staleTime: Infinity,
    });

    const unsubscribe = observer.subscribe(() => {});

    try {
      await invalidateFinancialData(client);

      expect(queryFn).toHaveBeenCalledTimes(1);

      expect(client.getQueryData(queryKey)).toBe(200000);
    } finally {
      unsubscribe();
      client.clear();
    }
  });

  it("does not throw when a cache refresh fails", async () => {
    const client = makeQueryClient();

    const invalidate = vi
      .spyOn(client, "invalidateQueries")
      .mockRejectedValueOnce(new Error("Refresh failed"));

    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      await expect(invalidateFinancialData(client)).resolves.toBeUndefined();

      expect(invalidate).toHaveBeenCalledTimes(FINANCIAL_QUERY_KEYS.length);

      expect(warning).toHaveBeenCalledTimes(1);
    } finally {
      invalidate.mockRestore();
      warning.mockRestore();

      client.clear();
    }
  });
});
