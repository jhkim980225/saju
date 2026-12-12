CREATE TABLE `daily_free_chats` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`ref_id` text NOT NULL,
	`refunded_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `daily_free_chats_user_date_idx` ON `daily_free_chats` (`user_id`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `daily_free_chats_ref_uq` ON `daily_free_chats` (`ref_id`);--> statement-breakpoint
CREATE INDEX `daily_free_chats_date_idx` ON `daily_free_chats` (`date`);