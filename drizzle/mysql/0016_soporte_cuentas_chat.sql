CREATE TABLE `streaming_box_support_delivery` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`ticket_id` int NOT NULL,
	`subscription_id` int NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'registered',
	`new_account_id` int,
	`message_id` varchar(191),
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `streaming_box_support_delivery_id` PRIMARY KEY(`id`),
	CONSTRAINT `support_delivery_org_ticket_uq` UNIQUE(`organization_id`,`ticket_id`)
);
--> statement-breakpoint
ALTER TABLE `streaming_box_support_delivery` ADD CONSTRAINT `support_delivery_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `streaming_box_support_delivery` ADD CONSTRAINT `support_delivery_chat_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `support_delivery_org_chat_idx` ON `streaming_box_support_delivery` (`organization_id`,`conversation_id`);