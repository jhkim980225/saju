CREATE TABLE `counselor_settings` (
	`counselor` text PRIMARY KEY NOT NULL,
	`visible` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `persona_evals` (
	`id` text PRIMARY KEY NOT NULL,
	`counselor` text NOT NULL,
	`model` text NOT NULL,
	`status` text NOT NULL,
	`ran_at` integer NOT NULL,
	`finished_at` integer,
	`admin_id` text,
	`summary` text,
	`answers` text
);
--> statement-breakpoint
CREATE INDEX `persona_evals_counselor_idx` ON `persona_evals` (`counselor`,`ran_at`);--> statement-breakpoint
CREATE INDEX `persona_evals_ran_idx` ON `persona_evals` (`ran_at`);--> statement-breakpoint
ALTER TABLE `chat_messages` ADD `source` text;--> statement-breakpoint
ALTER TABLE `chat_messages` ADD `reply_kind` text;--> statement-breakpoint
CREATE INDEX `chat_messages_created_idx` ON `chat_messages` (`created_at`);