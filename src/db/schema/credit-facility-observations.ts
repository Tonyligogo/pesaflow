import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { sql } from "drizzle-orm";

import { accounts } from "./accounts";
import { importRecords } from "./import-records";

export const CREDIT_FACILITY_OPERATIONS = [
  "OVERDRAFT_BORROWING",
  "OVERDRAFT_REPAYMENT",
] as const;

export type CreditFacilityOperation =
  (typeof CREDIT_FACILITY_OPERATIONS)[number];

export const creditFacilityObservations = sqliteTable(
  "credit_facility_observations",
  {
    id: text("id").primaryKey().notNull(),

    // The Fuliza liability account.
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, {
        onDelete: "restrict",
      }),

    // The associated M-Pesa wallet.
    walletAccountId: text("wallet_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),

    importRecordId: text("import_record_id")
      .notNull()
      .references(() => importRecords.id, {
        onDelete: "restrict",
      }),

    operation: text("operation", {
      enum: CREDIT_FACILITY_OPERATIONS,
    }),

    // Amount borrowed or repaid.
    amount: integer("amount"),

    outstandingAmount: integer("outstanding_amount"),

    availableLimit: integer("available_limit"),

    accessFee: integer("access_fee"),

    // Preserve a wallet balance if the message
    // explicitly reports one.
    walletBalanceAfter: integer("wallet_balance_after"),

    dueDate: text("due_date"),

    observedAt: integer("observed_at", {
      mode: "timestamp_ms",
    }).notNull(),

    isTimestampEstimated: integer("is_timestamp_estimated", { mode: "boolean" })
      .notNull()
      .default(false),

    needsReview: integer("needs_review", {
      mode: "boolean",
    })
      .notNull()
      .default(true),

    createdAt: integer("created_at", {
      mode: "timestamp_ms",
    })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("credit_observations_account_date_idx").on(
      table.accountId,
      table.observedAt,
    ),

    uniqueIndex("credit_observations_import_account_idx").on(
      table.importRecordId,
      table.accountId,
    ),

    index("credit_observations_wallet_idx").on(table.walletAccountId),

    check(
      "credit_observations_outstanding_non_negative",
      sql`${table.outstandingAmount} >= 0`,
    ),

    check(
      "credit_observations_limit_non_negative",
      sql`${table.availableLimit} >= 0`,
    ),

    check("credit_observations_fee_non_negative", sql`${table.accessFee} >= 0`),
  ],
);

export type CreditFacilityObservation =
  typeof creditFacilityObservations.$inferSelect;

export type NewCreditFacilityObservation =
  typeof creditFacilityObservations.$inferInsert;
