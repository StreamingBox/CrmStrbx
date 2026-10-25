CREATE TABLE `marketplace_greeting` (
	`conversation_id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`inbound_message_id` varchar(191) NOT NULL,
	`source_whatsapp_web_account_id` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`next_attempt_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`lease_until` datetime,
	`outgoing_message_id` varchar(191),
	`last_error` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `marketplace_greeting_conversation_id` PRIMARY KEY(`conversation_id`)
);
--> statement-breakpoint
ALTER TABLE `marketplace_greeting` ADD CONSTRAINT `marketplace_greeting_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `marketplace_greeting` ADD CONSTRAINT `marketplace_greeting_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `marketplace_greeting` ADD CONSTRAINT `marketplace_greeting_inbound_message_id_message_id_fk` FOREIGN KEY (`inbound_message_id`) REFERENCES `message`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `marketplace_greeting` ADD CONSTRAINT `marketplace_greeting_outgoing_message_id_message_id_fk` FOREIGN KEY (`outgoing_message_id`) REFERENCES `message`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `marketplace_greeting_org_due_idx` ON `marketplace_greeting` (`organization_id`,`status`,`next_attempt_at`);