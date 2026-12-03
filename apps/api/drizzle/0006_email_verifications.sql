CREATE TABLE `email_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`email_hash` text NOT NULL,
	`code_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	`sent_at` integer NOT NULL,
	`verified_at` integer,
	`token_hash` text,
	`token_expires_at` integer,
	`used_at` integer
);
--> statement-breakpoint
CREATE INDEX `email_verifications_email_idx` ON `email_verifications` (`email_hash`,`sent_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `email_verifications_token_uq` ON `email_verifications` (`token_hash`);--> statement-breakpoint
ALTER TABLE `users` ADD `email_verified_at` integer;