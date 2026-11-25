import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { CATEGORY_TYPES } from "../../types/finance";

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey().notNull(),

    name: text("name").notNull(),

    slug: text("slug").notNull(),

    type: text("type", {
      enum: CATEGORY_TYPES,
    }).notNull(),

    icon: text("icon").notNull(),

    color: text("color").notNull(),

    isSystem: integer("is_system", {
      mode: "boolean",
    })
      .notNull()
      .default(false),

    isArchived: integer("is_archived", {
      mode: "boolean",
    })
      .notNull()
      .default(false),

    sortOrder: integer("sort_order").notNull().default(0),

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
    uniqueIndex("categories_slug_type_unique").on(table.slug, table.type),

    index("categories_type_idx").on(table.type),
  ],
);

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
