ALTER TABLE `sync_outbox` ADD `owner_id` text;--> statement-breakpoint
UPDATE `sync_outbox` SET `owner_id` = COALESCE(
  CASE WHEN `entity` = 'users' THEN `entity_id` END,
  (SELECT u.`id` FROM `users` u WHERE u.`id` = json_extract(`sync_outbox`.`payload`, '$.userId')),
  (SELECT a.`user_id` FROM `accounts` a WHERE a.`id` = json_extract(`sync_outbox`.`payload`, '$.accountId')),
  (SELECT a.`user_id` FROM `accounts` a WHERE a.`id` = `sync_outbox`.`entity_id`),
  (SELECT u.`id` FROM `users` u WHERE (SELECT count(*) FROM `users`) = 1)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_outbox_owner_status` ON `sync_outbox` (`owner_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_outbox_entity` ON `sync_outbox` (`entity`,`entity_id`);
