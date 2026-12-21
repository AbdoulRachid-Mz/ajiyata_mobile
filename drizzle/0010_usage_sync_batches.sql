CREATE TABLE IF NOT EXISTS `usage_sync_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`firebase_uid` text NOT NULL,
	`sequence` integer NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`opens` integer DEFAULT 0 NOT NULL,
	`sessions` integer DEFAULT 0 NOT NULL,
	`active_days` text DEFAULT '[]' NOT NULL,
	`first_seen_at` integer,
	`last_open_at` integer NOT NULL,
	`last_active_at` integer NOT NULL,
	`by_platform` text DEFAULT '{}' NOT NULL,
	`by_version` text DEFAULT '{}' NOT NULL,
	`installation_id` text NOT NULL,
	`platform` text NOT NULL,
	`app_version` text NOT NULL,
	`build_number` text,
	`event_ids` text DEFAULT '[]' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`acked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_usage_sync_batches_uid_sequence` ON `usage_sync_batches` (`firebase_uid`,`sequence`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_usage_sync_batches_state_created` ON `usage_sync_batches` (`state`,`created_at`);
