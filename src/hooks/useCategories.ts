import { useQuery } from "@tanstack/react-query";

import { useDatabase } from "@/db/provider";

import { getCategories, getCategoryById } from "@/db/queries/categories";

import { queryKeys } from "@/lib/query-keys";

import type { CategoryType } from "@/types/finance";

export function useCategories(type?: CategoryType) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.categories.list(type),
    queryFn: () => getCategories(db, type),
  });
}

export function useCategory(id: string) {
  const { db } = useDatabase();

  return useQuery({
    queryKey: queryKeys.categories.detail(id),
    queryFn: () => getCategoryById(db, id),
    enabled: !!id,
  });
}
