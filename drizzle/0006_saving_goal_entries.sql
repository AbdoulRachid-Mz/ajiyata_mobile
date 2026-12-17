CREATE TABLE `saving_goal_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'pending' NOT NULL,
	`last_synced_at` integer,
	`device_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	`goal_id` text NOT NULL REFERENCES `saving_goals` (`id`),
	`account_id` text NOT NULL REFERENCES `accounts` (`id`),
	`kind` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text NOT NULL,
	`transaction_id` text REFERENCES `transactions` (`id`),
	`reverses_entry_id` text,
	`reverses_kind` text,
	`note` text,
	`idempotency_key` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_saving_goal_entries_idempotency` ON `saving_goal_entries` (`idempotency_key`) WHERE `idempotency_key` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `idx_saving_goal_entries_goal` ON `saving_goal_entries` (`goal_id`, `created_at`);
