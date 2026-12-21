-- Phase 1-16: Centralized app settings, version management, announcements,
-- usage analytics, restore points and cached admin authorization.
-- Additive migration: no existing table is altered or removed.
CREATE TABLE IF NOT EXISTS `app_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text DEFAULT 'ajiyata' NOT NULL,
	`current_version` text,
	`latest_version` text,
	`latest_build_number` integer,
	`maintenance_mode` text DEFAULT 'full' NOT NULL,
	`maintenance_enabled` integer DEFAULT false NOT NULL,
	`maintenance_title` text,
	`maintenance_description` text,
	`maintenance_started_at` integer,
	`maintenance_estimated_end_at` integer,
	`maintenance_allow_offline` integer DEFAULT true NOT NULL,
	`maintenance_allow_admin` integer DEFAULT true NOT NULL,
	`global_announcement` text,
	`announcement_title` text,
	`announcement_description` text,
	`announcement_type` text,
	`announcement_enabled` integer DEFAULT false NOT NULL,
	`minimum_supported_version` text,
	`force_update` integer DEFAULT false NOT NULL,
	`update_message` text,
	`privacy_policy_url` text,
	`terms_url` text,
	`support_email` text,
	`support_url` text,
	`total_registered_users` integer,
	`total_installations` integer,
	`total_active_users` integer,
	`last_statistics_update` integer,
	`config_version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_app_settings_app_id` ON `app_settings` (`app_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_app_settings_last_synced` ON `app_settings` (`last_synced_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `app_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`build_number` integer,
	`platform` text NOT NULL,
	`release_channel` text DEFAULT 'production' NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`changelog` text,
	`new_features` text DEFAULT '[]' NOT NULL,
	`bug_fixes` text DEFAULT '[]' NOT NULL,
	`improvements` text DEFAULT '[]' NOT NULL,
	`is_mandatory` integer DEFAULT false NOT NULL,
	`minimum_supported_version` text,
	`download_url` text,
	`store_url` text,
	`release_date` integer,
	`is_published` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_app_versions_platform_channel` ON `app_versions` (`platform`,`release_channel`,`is_published`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_app_versions_unique` ON `app_versions` (`version`,`build_number`,`platform`,`release_channel`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `app_announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`type` text DEFAULT 'info' NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`start_date` integer,
	`end_date` integer,
	`is_enabled` integer DEFAULT true NOT NULL,
	`target_audience` text DEFAULT 'all' NOT NULL,
	`is_dismissible` integer DEFAULT true NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_app_announcements_enabled` ON `app_announcements` (`is_enabled`,`priority`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `announcement_dismissals` (
	`id` text PRIMARY KEY NOT NULL,
	`announcement_id` text NOT NULL,
	`revision` integer NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`device_id` text NOT NULL,
	`dismissed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_announcement_dismissals_unique` ON `announcement_dismissals` (`announcement_id`,`revision`,`priority`,`device_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `users_usages` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`firebase_uid` text,
	`installation_id` text NOT NULL,
	`device_id` text NOT NULL,
	`platform` text NOT NULL,
	`app_version` text NOT NULL,
	`build_number` text,
	`event_type` text DEFAULT 'app_opened' NOT NULL,
	`opened_at` integer NOT NULL,
	`closed_at` integer,
	`is_synced` integer DEFAULT false NOT NULL,
	`synced_at` integer,
	`sync_attempts` integer DEFAULT 0 NOT NULL,
	`last_sync_error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_users_usages_sync` ON `users_usages` (`is_synced`,`sync_attempts`,`opened_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_users_usages_firebase` ON `users_usages` (`firebase_uid`,`opened_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_users_usages_installation` ON `users_usages` (`installation_id`,`opened_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `restore_points` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`type` text DEFAULT 'local' NOT NULL,
	`status` text DEFAULT 'creating' NOT NULL,
	`user_id` text,
	`firebase_uid` text,
	`installation_id` text,
	`device_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`app_version` text NOT NULL,
	`build_number` text,
	`schema_version` integer NOT NULL,
	`format_version` integer NOT NULL,
	`total_records` integer DEFAULT 0 NOT NULL,
	`total_size` integer DEFAULT 0 NOT NULL,
	`checksum` text,
	`accounts_included` text DEFAULT '[]' NOT NULL,
	`entities_included` text DEFAULT '{}' NOT NULL,
	`sync_state` text DEFAULT 'local_only' NOT NULL,
	`outbox_watermark` integer DEFAULT 0 NOT NULL,
	`cloud_revision` text,
	`parent_restore_point_id` text,
	`storage_location` text,
	`is_automatic` integer DEFAULT false NOT NULL,
	`is_protected` integer DEFAULT false NOT NULL,
	`last_validation_at` integer,
	`validation_error` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_restore_points_created` ON `restore_points` (`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_restore_points_type_status` ON `restore_points` (`type`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_restore_points_user` ON `restore_points` (`user_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `restore_point_operations` (
	`id` text PRIMARY KEY NOT NULL,
	`restore_point_id` text,
	`operation` text NOT NULL,
	`status` text DEFAULT 'started' NOT NULL,
	`error` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`completed_at` integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_restore_point_operations_rp` ON `restore_point_operations` (`restore_point_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `admin_authorizations` (
	`id` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`email` text,
	`display_name` text,
	`role` text DEFAULT 'support_admin' NOT NULL,
	`is_active` integer DEFAULT false NOT NULL,
	`verified_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_admin_authorizations_uid` ON `admin_authorizations` (`uid`);
