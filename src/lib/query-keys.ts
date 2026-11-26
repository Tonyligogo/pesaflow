import type { TransactionFilters } from "@/db/queries/transactions";

import type { CategoryType } from "@/types/finance";

import type { AnalyticsFilters } from "@/types/analytics";

export const queryKeys = {
  accounts: {
    all: ["accounts"] as const,

    lists: () => ["accounts", "list"] as const,

    list: (includeArchived = false) =>
      ["accounts", "list", { includeArchived }] as const,

    detail: (id: string) => ["accounts", "detail", id] as const,

    balances: () => ["accounts", "balances"] as const,
  },

  categories: {
    all: ["categories"] as const,

    list: (type?: CategoryType) =>
      ["categories", "list", type ?? "ALL"] as const,

    detail: (id: string) => ["categories", "detail", id] as const,
  },

  transactions: {
    all: ["transactions"] as const,

    lists: () => ["transactions", "list"] as const,

    list: (filters: TransactionFilters = {}) =>
      ["transactions", "list", filters] as const,

    detail: (id: string) => ["transactions", "detail", id] as const,
  },

  analytics: {
    all: ["analytics"] as const,

    summary: (filters: AnalyticsFilters) =>
      ["analytics", "summary", filters] as const,

    spending: (filters: AnalyticsFilters) =>
      ["analytics", "spending", filters] as const,
  },

  merchants: {
    all: ["merchants"] as const,
    lists: () => ["merchants", "list"] as const,
    detail: (id: string) => ["merchants", "detail", id] as const,
  },

  imports: {
    all: ["imports"] as const,
    lists: () => ["imports", "list"] as const,
    detail: (id: string) => ["imports", "detail", id] as const,
  },

  creditFacilities: {
    all: ["credit-facilities"] as const,
    detail: (accountId: string) =>
      ["credit-facilities", "detail", accountId] as const,
  },
};

export const ingestionMutationKeys = {
  all: ["ingestion"] as const,

  single: ["ingestion", "single"] as const,

  batch: ["ingestion", "batch"] as const,

  retry: ["ingestion", "retry"] as const,
};
