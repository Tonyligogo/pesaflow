ALTER TABLE `credit_facility_observations` ADD `wallet_account_id` text REFERENCES accounts(id);--> statement-breakpoint
ALTER TABLE `credit_facility_observations` ADD `operation` text;--> statement-breakpoint
ALTER TABLE `credit_facility_observations` ADD `amount` integer;--> statement-breakpoint
ALTER TABLE `credit_facility_observations` ADD `wallet_balance_after` integer;--> statement-breakpoint
ALTER TABLE `credit_facility_observations` ADD `needs_review` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `credit_observations_wallet_idx` ON `credit_facility_observations` (`wallet_account_id`);