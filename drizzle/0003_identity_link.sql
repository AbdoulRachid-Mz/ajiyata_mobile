ALTER TABLE `users` ADD `firebase_uid` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `users_firebase_uid_unique` ON `users` (`firebase_uid`) WHERE `firebase_uid` IS NOT NULL;
