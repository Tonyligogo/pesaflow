CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`provider` text NOT NULL,
	`currency` text DEFAULT 'KES' NOT NULL,
	`account_identifier` text,
	`opening_balance` integer DEFAULT 0 NOT NULL,
	`opening_balance_at` integer,
	`reported_balance` integer,
	`reported_balance_at` integer,
	`color` text,
	`icon` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `accounts_provider_idx` ON `accounts` (`provider`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`type` text NOT NULL,
	`icon` text NOT NULL,
	`color` text NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_slug_type_unique` ON `categories` (`slug`,`type`);--> statement-breakpoint
CREATE INDEX `categories_type_idx` ON `categories` (`type`);--> statement-breakpoint
CREATE TABLE `credit_facility_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`import_record_id` text NOT NULL,
	`outstanding_amount` integer,
	`available_limit` integer,
	`access_fee` integer,
	`due_date` text,
	`observed_at` integer NOT NULL,
	`is_timestamp_estimated` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`import_record_id`) REFERENCES `import_records`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "credit_observations_outstanding_non_negative" CHECK("credit_facility_observations"."outstanding_amount" >= 0),
	CONSTRAINT "credit_observations_limit_non_negative" CHECK("credit_facility_observations"."available_limit" >= 0),
	CONSTRAINT "credit_observations_fee_non_negative" CHECK("credit_facility_observations"."access_fee" >= 0)
);
--> statement-breakpoint
CREATE INDEX `credit_observations_account_date_idx` ON `credit_facility_observations` (`account_id`,`observed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `credit_observations_import_account_idx` ON `credit_facility_observations` (`import_record_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `import_records` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`provider` text,
	`source_identifier` text,
	`reference` text,
	`fingerprint` text NOT NULL,
	`parser_version` integer DEFAULT 1 NOT NULL,
	`imported_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_records_fingerprint_idx` ON `import_records` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `import_records_provider_reference_idx` ON `import_records` (`provider`,`reference`);--> statement-breakpoint
CREATE INDEX `import_records_imported_at_idx` ON `import_records` (`imported_at`);--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`default_category_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`default_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchants_normalized_name_unique` ON `merchants` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text,
	`merchant_id` text,
	`import_record_id` text,
	`reference` text,
	`amount` integer NOT NULL,
	`fee` integer DEFAULT 0 NOT NULL,
	`is_fee_known` integer DEFAULT false NOT NULL,
	`currency` text DEFAULT 'KES' NOT NULL,
	`direction` text NOT NULL,
	`type` text DEFAULT 'UNKNOWN' NOT NULL,
	`operation` text DEFAULT 'UNKNOWN' NOT NULL,
	`source` text NOT NULL,
	`counterparty` text,
	`counterparty_identifier` text,
	`payment_account_reference` text,
	`description` text,
	`notes` text,
	`balance_after` integer,
	`transfer_group_id` text,
	`reversal_of_id` text,
	`needs_review` integer DEFAULT false NOT NULL,
	`transacted_at` integer NOT NULL,
	`is_timestamp_estimated` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`import_record_id`) REFERENCES `import_records`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`reversal_of_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "transactions_amount_positive" CHECK("transactions"."amount" > 0),
	CONSTRAINT "transactions_fee_non_negative" CHECK("transactions"."fee" >= 0)
);
--> statement-breakpoint
CREATE INDEX `transactions_date_idx` ON `transactions` (`transacted_at`);--> statement-breakpoint
CREATE INDEX `transactions_account_date_idx` ON `transactions` (`account_id`,`transacted_at`);--> statement-breakpoint
CREATE INDEX `transactions_category_date_idx` ON `transactions` (`category_id`,`transacted_at`);--> statement-breakpoint
CREATE INDEX `transactions_type_date_idx` ON `transactions` (`type`,`transacted_at`);--> statement-breakpoint
CREATE INDEX `transactions_merchant_idx` ON `transactions` (`merchant_id`);--> statement-breakpoint
CREATE INDEX `transactions_transfer_group_idx` ON `transactions` (`transfer_group_id`);--> statement-breakpoint
CREATE INDEX `transactions_import_record_idx` ON `transactions` (`import_record_id`);--> statement-breakpoint
CREATE INDEX `transactions_operation_idx` ON `transactions` (`operation`);--> statement-breakpoint
CREATE INDEX `transactions_reversal_of_idx` ON `transactions` (`reversal_of_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_account_reference_idx` ON `transactions` (`account_id`,`reference`);