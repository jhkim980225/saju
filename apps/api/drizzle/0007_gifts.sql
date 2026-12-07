CREATE TABLE `gifts` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`buyer_user_id` text NOT NULL,
	`product_id` text NOT NULL,
	`grants` text NOT NULL,
	`token_hash` text,
	`sender_label` text,
	`recipient_label` text,
	`message` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`redeemed_by_user_id` text,
	`redeemed_profile_id` text,
	`redeemed_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`buyer_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gifts_order_uq` ON `gifts` (`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `gifts_token_uq` ON `gifts` (`token_hash`);--> statement-breakpoint
CREATE INDEX `gifts_buyer_idx` ON `gifts` (`buyer_user_id`,`created_at`);