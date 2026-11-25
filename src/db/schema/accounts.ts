import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { ACCOUNT_PROVIDERS, ACCOUNT_TYPES } from "../../types/finance";

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey().notNull(),

    name: text("name").notNull(),

    type: text("type", {
      enum: ACCOUNT_TYPES,
    }).notNull(),

    provider: text("provider", {
      enum: ACCOUNT_PROVIDERS,
    }).notNull(),

    currency: text("currency").notNull().default("KES"),

    accountIdentifier: text("account_identifier"),

    openingBalance: integer("opening_balance").notNull().default(0),

    openingBalanceIsKnown: integer("opening_balance_is_known", {
      mode: "boolean",
    })
      .notNull()
      .default(true),

    openingBalanceAt: integer("opening_balance_at", {
      mode: "timestamp_ms",
    }),

    reportedBalance: integer("reported_balance"),

    reportedBalanceAt: integer("reported_balance_at", {
      mode: "timestamp_ms",
    }),

    color: text("color"),

    icon: text("icon"),

    isArchived: integer("is_archived", {
      mode: "boolean",
    })
      .notNull()
      .default(false),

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
  (table) => [index("accounts_provider_idx").on(table.provider)],
);

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
