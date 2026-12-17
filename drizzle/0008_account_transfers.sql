-- Phase 3: Account-to-account transfers (same-currency & multi-currency)
CREATE TABLE IF NOT EXISTS `transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'pending' NOT NULL,
	`last_synced_at` integer,
	`device_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`user_id` text NOT NULL,
	`source_account_id` text NOT NULL,
	`destination_account_id` text NOT NULL,
	`source_amount` real NOT NULL,
	`destination_amount` real NOT NULL,
	`gross_converted_amount` real NOT NULL,
	`source_currency` text NOT NULL,
	`destination_currency` text NOT NULL,
	`exchange_rate` real DEFAULT 1 NOT NULL,
	`fee_amount` real DEFAULT 0 NOT NULL,
	`fee_currency` text,
	`fee_mode` text DEFAULT 'none' NOT NULL,
	`total_source_debit` real NOT NULL,
	`fee_transaction_id` text,
	`date` integer NOT NULL,
	`note` text,
	`status` text DEFAULT 'completed' NOT NULL,
	`idempotency_key` text,
	`cancelled_at` integer,
	`cancellation_reason` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`destination_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`fee_transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_transfers_user_date` ON `transfers` (`user_id`,`date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_transfers_source` ON `transfers` (`source_account_id`,`date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_transfers_dest` ON `transfers` (`destination_account_id`,`date`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_transfers_idempotency` ON `transfers` (`idempotency_key`) WHERE `idempotency_key` IS NOT NULL;
