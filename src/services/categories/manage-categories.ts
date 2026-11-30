import { getDatabase } from "@/db/client";
import { categories, merchants } from "@/db/schema";
import { generateId } from "@/utils/id";
import { and, eq } from "drizzle-orm";

export type ManagedCategory = typeof categories.$inferSelect;
export type ManagedCategoryType = "EXPENSE" | "INCOME";
export const categoryQueryKey = ["categories", "manage"] as const;
export const categoryIcons = [
  "tag",
  "shopping-cart",
  "car",
  "home",
  "bulb",
  "book",
  "heart",
  "gift",
  "bank",
  "wallet",
  "coffee",
  "mobile",
] as const;
export const categoryColors = [
  "#B5D83F",
  "#739B55",
  "#6B9DDB",
  "#D5A54C",
  "#BA8AD3",
  "#D78580",
  "#53A9A1",
  "#92998B",
] as const;
export type CategoryIcon = (typeof categoryIcons)[number];
export const DEFAULT_CATEGORY_ICON = "tag";
export const DEFAULT_CATEGORY_COLOR = "#92998B";

export function sortCategories(rows: ManagedCategory[]) {
  return [...rows].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}
export async function readManagedCategories() {
  const { db } = await getDatabase();
  return sortCategories(db.select().from(categories).all());
}
const normalize = (name: string) => name.trim().replace(/\s+/g, " ");
const key = (name: string) => normalize(name).normalize("NFKC").toLowerCase();
const baseSlug = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "category";
function validateName(value: string, rows: ManagedCategory[], id?: string) {
  const name = normalize(value);
  if (!name || name.length > 60)
    throw new Error("Enter a category name between 1 and 60 characters.");
  if (rows.some((row) => row.id !== id && key(row.name) === key(name)))
    throw new Error(
      "A category with this name already exists, including archived categories.",
    );
  return name;
}
function validateAppearance(icon: string | null, color: string | null) {
  if (icon !== null && !(categoryIcons as readonly string[]).includes(icon))
    throw new Error("Choose a supported icon.");
  if (color !== null && !(categoryColors as readonly string[]).includes(color))
    throw new Error("Choose a supported color.");
}
export type CategoryDraft = { name: string; icon: string; color: string };

export async function createManagedCategory(
  type: ManagedCategoryType,
  draft: CategoryDraft,
) {
  validateAppearance(draft.icon, draft.color);
  const { db } = await getDatabase();
  return db.transaction(
    (tx) => {
      const rows = tx
        .select()
        .from(categories)
        .where(eq(categories.type, type))
        .all();
      const name = validateName(draft.name, rows);
      const base = baseSlug(name);
      const slugs = new Set(rows.map((row) => row.slug));
      let slug = base;
      for (let suffix = 2; slugs.has(slug); suffix++)
        slug = `${base}-${suffix}`;
      const now = new Date();
      const id = generateId();
      tx.insert(categories)
        .values({
          id,
          type,
          name,
          slug,
          icon: draft.icon,
          color: draft.color,
          isSystem: false,
          isArchived: false,
          sortOrder: Math.max(0, ...rows.map((row) => row.sortOrder)) + 1,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return id;
    },
    { behavior: "immediate" },
  );
}

export async function editManagedCategory(
  original: ManagedCategory,
  draft: CategoryDraft,
) {
  const { db } = await getDatabase();
  return db.transaction(
    (tx) => {
      const current = tx
        .select()
        .from(categories)
        .where(eq(categories.id, original.id))
        .get();
      if (
        !current ||
        current.isArchived ||
        current.updatedAt.getTime() !== original.updatedAt.getTime()
      )
        throw new Error("Category changed. Close the editor and try again.");
      // Retain legacy icon/color values if the user has not changed them.
      validateAppearance(
        draft.icon === current.icon ? null : draft.icon,
        draft.color === current.color ? null : draft.color,
      );
      const rows = tx
        .select()
        .from(categories)
        .where(eq(categories.type, current.type))
        .all();
      const name = current.isSystem
        ? current.name
        : validateName(draft.name, rows, current.id);
      tx.update(categories)
        .set({
          name,
          icon: draft.icon,
          color: draft.color,
          updatedAt: new Date(
            Math.max(Date.now(), current.updatedAt.getTime() + 1),
          ),
        })
        .where(eq(categories.id, current.id))
        .run();
    },
    { behavior: "immediate" },
  );
}

export async function setCategoryArchived(
  original: ManagedCategory,
  archived: boolean,
) {
  const { db } = await getDatabase();
  return db.transaction(
    (tx) => {
      const current = tx
        .select()
        .from(categories)
        .where(eq(categories.id, original.id))
        .get();
      if (
        !current ||
        current.isSystem ||
        current.isArchived === archived ||
        current.updatedAt.getTime() !== original.updatedAt.getTime()
      )
        throw new Error(
          "Category changed or cannot be archived. Refresh and try again.",
        );
      const now = new Date();
      const result = tx
        .update(categories)
        .set({
          isArchived: archived,
          updatedAt: new Date(
            Math.max(now.getTime(), current.updatedAt.getTime() + 1),
          ),
        })
        .where(
          and(
            eq(categories.id, current.id),
            eq(categories.isArchived, current.isArchived),
          ),
        )
        .run();
      if (result.changes !== 1)
        throw new Error("Category changed. Refresh and try again.");
      // No historical transaction assignments are changed. Remove future merchant rules
      // atomically on archive, as explicitly disclosed in the confirmation dialog
      if (archived) {
        const linked = tx
          .select()
          .from(merchants)
          .where(eq(merchants.defaultCategoryId, current.id))
          .all();
        for (const merchant of linked)
          tx.update(merchants)
            .set({
              defaultCategoryId: null,
              updatedAt: new Date(
                Math.max(now.getTime(), merchant.updatedAt.getTime() + 1),
              ),
            })
            .where(eq(merchants.id, merchant.id))
            .run();
      }
    },
    { behavior: "immediate" },
  );
}
