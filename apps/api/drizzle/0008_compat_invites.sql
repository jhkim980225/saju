CREATE TABLE `compat_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`inviter_user_id` text NOT NULL,
	`inviter_profile_id` text NOT NULL,
	`inviter_label` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`invitee_user_id` text,
	`invitee_profile_id` text,
	`invitee_label` text,
	`consented_at` integer,
	`connected_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`inviter_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `compat_invites_token_uq` ON `compat_invites` (`token_hash`);--> statement-breakpoint
CREATE INDEX `compat_invites_inviter_idx` ON `compat_invites` (`inviter_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `compat_invites_invitee_idx` ON `compat_invites` (`invitee_user_id`);