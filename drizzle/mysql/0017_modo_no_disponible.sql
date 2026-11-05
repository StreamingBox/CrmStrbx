CREATE TABLE `away_reply` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`activation_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`inbound_message_id` varchar(191) NOT NULL,
	`source_whatsapp_web_account_id` varchar(191),
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`next_attempt_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`lease_until` datetime,
	`outgoing_message_id` varchar(191),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `away_reply_id` PRIMARY KEY(`id`),
	CONSTRAINT `away_reply_org_activation_chat_uq` UNIQUE(`organization_id`,`activation_id`,`conversation_id`)
);
--> statement-breakpoint
CREATE TABLE `away_setting` (
	`organization_id` varchar(191) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`activation_id` varchar(191),
	`activated_at` datetime,
	`resumed_at` datetime,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `away_setting_organization_id` PRIMARY KEY(`organization_id`)
);
--> statement-breakpoint
ALTER TABLE `away_reply` ADD CONSTRAINT `away_reply_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `away_reply` ADD CONSTRAINT `away_reply_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `away_reply` ADD CONSTRAINT `away_reply_inbound_message_id_message_id_fk` FOREIGN KEY (`inbound_message_id`) REFERENCES `message`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `away_setting` ADD CONSTRAINT `away_setting_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `away_reply_org_due_idx` ON `away_reply` (`organization_id`,`status`,`next_attempt_at`);