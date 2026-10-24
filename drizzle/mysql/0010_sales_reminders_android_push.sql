CREATE TABLE `push_device` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`last_seen_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `push_device_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_device_token_hash_uq` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `sale_reminder` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`order_id` int NOT NULL,
	`order_code` varchar(191) NOT NULL,
	`subscription_id` int NOT NULL,
	`account_id` int NOT NULL,
	`platform_price_id` int NOT NULL,
	`platform_name` varchar(191) NOT NULL,
	`duration_days` int NOT NULL,
	`sold_on` date NOT NULL,
	`expires_on` date NOT NULL,
	`remind_on` date NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`next_attempt_at` datetime,
	`lease_until` datetime,
	`attempted_at` datetime,
	`sent_at` datetime,
	`last_error` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `sale_reminder_id` PRIMARY KEY(`id`),
	CONSTRAINT `sale_reminder_org_subscription_uq` UNIQUE(`organization_id`,`subscription_id`)
);
--> statement-breakpoint
ALTER TABLE `push_device` ADD CONSTRAINT `push_device_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `push_device` ADD CONSTRAINT `push_device_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_reminder` ADD CONSTRAINT `sale_reminder_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_reminder` ADD CONSTRAINT `sale_reminder_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `push_device_org_user_enabled_idx` ON `push_device` (`organization_id`,`user_id`,`enabled`);--> statement-breakpoint
CREATE INDEX `sale_reminder_org_status_date_idx` ON `sale_reminder` (`organization_id`,`status`,`remind_on`,`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `sale_reminder_org_conv_date_idx` ON `sale_reminder` (`organization_id`,`conversation_id`,`expires_on`);