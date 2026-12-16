DROP INDEX `chat_messages_profile_idx`;--> statement-breakpoint
ALTER TABLE `chat_messages` ADD `counselor` text DEFAULT 'jin' NOT NULL;--> statement-breakpoint
CREATE INDEX `chat_messages_room_idx` ON `chat_messages` (`user_id`,`profile_id`,`counselor`);