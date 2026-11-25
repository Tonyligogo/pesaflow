import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { ACCOUNT_PROVIDERS, TRANSACTION_SOURCES } from "../../types/finance";

export const importRecords = sqliteTable(
  "import_records",
  {
    id: text("id").primaryKey().notNull(),

    source: text("source", {
      enum: TRANSACTION_SOURCES,
    }).notNull(),

    provider: text("provider", {
      enum: ACCOUNT_PROVIDERS,
    }),

    sourceIdentifier: text("source_identifier"),

    reference: text("reference"),

    fingerprint: text("fingerprint").notNull(),

    parserVersion: integer("parser_version").notNull().default(1),

    importedAt: integer("imported_at", {
      mode: "timestamp_ms",
    })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("import_records_fingerprint_idx").on(table.fingerprint),

    index("import_records_provider_reference_idx").on(
      table.provider,
      table.reference,
    ),

    index("import_records_imported_at_idx").on(table.importedAt),
  ],
);

export type ImportRecord = typeof importRecords.$inferSelect;

export type NewImportRecord = typeof importRecords.$inferInsert;
