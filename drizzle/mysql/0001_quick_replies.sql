CREATE TABLE `quick_reply` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`shortcut` varchar(191) NOT NULL,
	`body` mediumtext NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `quick_reply_id` PRIMARY KEY(`id`),
	CONSTRAINT `quick_reply_org_shortcut_uq` UNIQUE(`organization_id`,`shortcut`)
);
--> statement-breakpoint
ALTER TABLE `quick_reply` ADD CONSTRAINT `quick_reply_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `quick_reply_org_created_idx` ON `quick_reply` (`organization_id`,`created_at`);