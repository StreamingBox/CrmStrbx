CREATE TABLE `automation_event` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191),
	`actor_id` varchar(191),
	`kind` varchar(40) NOT NULL,
	`reason` varchar(80) NOT NULL,
	`message_id` varchar(191),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `automation_event_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `contact` ADD `is_system` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `conversation` ADD `ai_control_version` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `conversation` ADD `ai_resumed_at` datetime;--> statement-breakpoint
ALTER TABLE `automation_event` ADD CONSTRAINT `automation_event_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `automation_event` ADD CONSTRAINT `automation_event_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `automation_event_org_conv_at_idx` ON `automation_event` (`organization_id`,`conversation_id`,`created_at`);