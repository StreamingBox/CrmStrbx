CREATE TABLE `conversation_tag` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`name` varchar(32) NOT NULL,
	`name_key` varchar(32) NOT NULL,
	`color` varchar(191) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversation_tag_id` PRIMARY KEY(`id`),
	CONSTRAINT `conversation_tag_org_name_uq` UNIQUE(`organization_id`,`name_key`)
);
--> statement-breakpoint
CREATE TABLE `conversation_tag_assignment` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`tag_id` varchar(191) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversation_tag_assignment_id` PRIMARY KEY(`id`),
	CONSTRAINT `conversation_tag_assignment_org_conv_tag_uq` UNIQUE(`organization_id`,`conversation_id`,`tag_id`)
);
--> statement-breakpoint
ALTER TABLE `conversation_tag` ADD CONSTRAINT `conversation_tag_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_tag_assignment` ADD CONSTRAINT `conversation_tag_assignment_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_tag_assignment` ADD CONSTRAINT `conversation_tag_assignment_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_tag_assignment` ADD CONSTRAINT `conversation_tag_assignment_tag_id_conversation_tag_id_fk` FOREIGN KEY (`tag_id`) REFERENCES `conversation_tag`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `conversation_tag_org_created_idx` ON `conversation_tag` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `conversation_tag_assignment_org_conv_idx` ON `conversation_tag_assignment` (`organization_id`,`conversation_id`);--> statement-breakpoint
CREATE INDEX `conversation_tag_assignment_org_tag_idx` ON `conversation_tag_assignment` (`organization_id`,`tag_id`);
