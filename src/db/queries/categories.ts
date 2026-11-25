import { and, asc, eq } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";

import { categories } from "../schema";

import type { CategoryType } from "@/types/finance";

export async function getCategories(db: DrizzleDatabase, type?: CategoryType) {
  return db
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.isArchived, false),
        type ? eq(categories.type, type) : undefined,
      ),
    )
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function getCategoryById(db: DrizzleDatabase, id: string) {
  const [category] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);

  return category ?? null;
}

export async function getCategoryBySlug(
  db: DrizzleDatabase,
  slug: string,
  type: CategoryType,
) {
  const [category] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.type, type)))
    .limit(1);

  return category ?? null;
}
