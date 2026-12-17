ALTER TABLE `categories` ADD COLUMN `scope` text DEFAULT 'account' NOT NULL;
--> statement-breakpoint
ALTER TABLE `categories` ADD COLUMN `stable_key` text;
--> statement-breakpoint
ALTER TABLE `categories` ADD COLUMN `user_id` text REFERENCES `users` (`id`);
--> statement-breakpoint
ALTER TABLE `categories` ADD COLUMN `is_active` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE INDEX `idx_categories_account_scope` ON `categories` (`account_id`, `scope`);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_categories_account_stable_key` ON `categories` (`account_id`, `stable_key`) WHERE `stable_key` IS NOT NULL;
