import { asc, eq } from "drizzle-orm";

import type { DatabaseReader } from "../client";
import { merchants } from "../schema";

export function getMerchants(db: DatabaseReader) {
  return db.select().from(merchants).orderBy(asc(merchants.name)).all();
}

export function getMerchantById(db: DatabaseReader, id: string) {
  return db.select().from(merchants).where(eq(merchants.id, id)).get() ?? null;
}

export function getMerchantByNormalizedName(
  db: DatabaseReader,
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
