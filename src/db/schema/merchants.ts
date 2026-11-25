import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { categories } from "./categories";

export const merchants = sqliteTable(
  "merchants",
  {
    id: text("id").primaryKey().notNull(),

    name: text("name").notNull(),

    normalizedName: text("normalized_name").notNull(),

    defaultCategoryId: text("default_category_id").references(
      () => categories.id,
      {
        onDelete: "set null",
      },
    ),

    createdAt: integer("created_at", {
      mode: "timestamp_ms",
    })
      .notNull()
      .$defaultFn(() => new Date()),

    updatedAt: integer("updated_at", {
      mode: "timestamp_ms",
    })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("merchants_normalized_name_unique").on(table.normalizedName),
  ],
);

export type Merchant = typeof merchants.$inferSelect;
export type NewMerchant = typeof merchants.$inferInsert;
