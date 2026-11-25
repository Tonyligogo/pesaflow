import { asc, eq } from "drizzle-orm";

import type { DrizzleDatabase } from "../client";
import { merchants } from "../schema";

export function getMerchants(db: DrizzleDatabase) {
  return db.select().from(merchants).orderBy(asc(merchants.name)).all();
}

export function getMerchantById(db: DrizzleDatabase, id: string) {
  return db.select().from(merchants).where(eq(merchants.id, id)).get() ?? null;
}

export function getMerchantByNormalizedName(
  db: DrizzleDatabase,
  normalizedName: string,
) {
  return (
    db
      .select()
      .from(merchants)
      .where(eq(merchants.normalizedName, normalizedName))
      .get() ?? null
  );
}
