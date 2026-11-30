import { getDatabase } from "@/db/client";
import { categories, merchants } from "@/db/schema";
import { eq, isNotNull } from "drizzle-orm";

export const merchantPreferencesQueryKey = [
  "merchants",
  "preferences",
] as const;
export type MerchantPreference = {
  merchant: typeof merchants.$inferSelect;
  category: typeof categories.$inferSelect | null;
};

export async function readMerchantPreferences(): Promise<MerchantPreference[]> {
  const { db } = await getDatabase();
  const rows = db
    .select({ merchant: merchants, category: categories })
    .from(merchants)
    .leftJoin(categories, eq(merchants.defaultCategoryId, categories.id))
    .where(isNotNull(merchants.defaultCategoryId))
    .all();
  return rows.sort(
    (a, b) =>
      a.merchant.name.localeCompare(b.merchant.name) ||
      a.merchant.id.localeCompare(b.merchant.id),
  );
}

/** Update only the learned rule. Never rewrite historical transactions */
export async function setMerchantPreference(
  original: MerchantPreference,
  categoryId: string | null,
): Promise<void> {
  const { db } = await getDatabase();
  db.transaction(
    (tx) => {
      const current = tx
        .select()
        .from(merchants)
        .where(eq(merchants.id, original.merchant.id))
        .get();
      if (
        !current ||
        current.defaultCategoryId === null ||
        current.defaultCategoryId !== original.merchant.defaultCategoryId ||
        current.updatedAt.getTime() !== original.merchant.updatedAt.getTime()
      ) {
        throw new Error(
          "This preference has changed. Close the editor and refresh the list.",
        );
      }
      if (categoryId !== null) {
        const category = tx
          .select()
          .from(categories)
          .where(eq(categories.id, categoryId))
          .get();
        if (!category || category.type !== "EXPENSE" || category.isArchived) {
          throw new Error("Choose an active expense category.");
        }
      }
      if (categoryId === current.defaultCategoryId) return;
      const result = tx
        .update(merchants)
        .set({
          defaultCategoryId: categoryId,
          updatedAt: new Date(
            Math.max(Date.now(), current.updatedAt.getTime() + 1),
          ),
        })
        .where(eq(merchants.id, current.id))
        .run();
      if (result.changes !== 1)
        throw new Error("Could not update the merchant preference.");
    },
    { behavior: "immediate" },
  );
}
