CREATE INDEX IF NOT EXISTS `idx_accounts_user_id` ON `accounts` (`user_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_categories_account_scope` ON `categories` (`account_id`, `scope`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tx_account_date` ON `transactions` (`account_id`, `date`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tx_account_category` ON `transactions` (`account_id`, `category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tx_category` ON `transactions` (`category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_attachments_transaction` ON `attachments` (`transaction_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_attachments_account` ON `attachments` (`account_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_budgets_account_category` ON `budgets` (`account_id`, `category_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_budgets_account_status` ON `budgets` (`account_id`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_goals_account_status` ON `saving_goals` (`account_id`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_saving_goal_entries_goal` ON `saving_goal_entries` (`goal_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_outbox_status_created` ON `sync_outbox` (`status`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_outbox_status_next` ON `sync_outbox` (`status`, `next_attempt_at`);
