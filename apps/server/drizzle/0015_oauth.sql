CREATE TABLE `oauth_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`redirect_uris` text NOT NULL,
	`created_at` text NOT NULL,
	`consented_at` text
);
--> statement-breakpoint
CREATE TABLE `oauth_tokens` (
	`hash` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`agent_id` text NOT NULL,
	`client_id` text NOT NULL,
	`resource` text NOT NULL,
	`redirect_uri` text,
	`code_challenge` text,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `oauth_tokens_agent_idx` ON `oauth_tokens` (`agent_id`);--> statement-breakpoint
ALTER TABLE `agents` ADD `oauth_client_id` text;--> statement-breakpoint
ALTER TABLE `agents` ADD `last_used_at` text;