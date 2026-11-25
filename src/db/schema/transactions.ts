import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import { sql } from "drizzle-orm";

import { accounts } from "./accounts";
import { categories } from "./categories";
import { importRecords } from "./import-records";
import { merchants } from "./merchants";

import {
  TRANSACTION_DIRECTIONS,
  TRANSACTION_OPERATIONS,
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
} from "../../types/finance";

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey().notNull(),

    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, {
        onDelete: "restrict",
      }),

    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),

    merchantId: text("merchant_id").references(() => merchants.id, {
      onDelete: "set null",
    }),

    importRecordId: text("import_record_id").references(
      () => importRecords.id,
      {
        onDelete: "set null",
      },
    ),

    reference: text("reference"),

    amount: integer("amount").notNull(),

    fee: integer("fee").notNull().default(0),

    isFeeKnown: integer("is_fee_known", {
      mode: "boolean",
    })
      .notNull()
      .default(false),

    currency: text("currency").notNull().default("KES"),

    direction: text("direction", {
      enum: TRANSACTION_DIRECTIONS,
    }).notNull(),

    type: text("type", {
      enum: TRANSACTION_TYPES,
    })
      .notNull()
      .default("UNKNOWN"),

    operation: text("operation", {
      enum: TRANSACTION_OPERATIONS,
    })
      .notNull()
      .default("UNKNOWN"),

    source: text("source", {
      enum: TRANSACTION_SOURCES,
    }).notNull(),

    counterparty: text("counterparty"),

    counterpartyIdentifier: text("counterparty_identifier"),

    paymentAccountReference: text("payment_account_reference"),

    description: text("description"),

    notes: text("notes"),

    balanceAfter: integer("balance_after"),

    transferGroupId: text("transfer_group_id"),

    reversalOfId: text("reversal_of_id").references(
      (): AnySQLiteColumn => transactions.id,
      {
        onDelete: "set null",
      },
    ),

    needsReview: integer("needs_review", {
      mode: "boolean",
    })
      .notNull()
      .default(false),

    transactedAt: integer("transacted_at", {
      mode: "timestamp_ms",
    }).notNull(),

    isTimestampEstimated: integer("is_timestamp_estimated", {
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
  (table) => [
    index("transactions_date_idx").on(table.transactedAt),

    index("transactions_account_date_idx").on(
      table.accountId,
      table.transactedAt,
    ),

    index("transactions_category_date_idx").on(
      table.categoryId,
      table.transactedAt,
    ),

    index("transactions_type_date_idx").on(table.type, table.transactedAt),

    index("transactions_merchant_idx").on(table.merchantId),

    index("transactions_transfer_group_idx").on(table.transferGroupId),

    index("transactions_import_record_idx").on(table.importRecordId),

    index("transactions_operation_idx").on(table.operation),

    index("transactions_reversal_of_idx").on(table.reversalOfId),

    uniqueIndex("transactions_account_reference_idx").on(
      table.accountId,
      table.reference,
    ),

    check("transactions_amount_positive", sql`${table.amount} > 0`),

    check("transactions_fee_non_negative", sql`${table.fee} >= 0`),
  ],
);

export type Transaction = typeof transactions.$inferSelect;

export type NewTransaction = typeof transactions.$inferInsert;
