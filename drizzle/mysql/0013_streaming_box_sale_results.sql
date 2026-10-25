CREATE TABLE `streaming_box_sale` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191),
	`order_id` int NOT NULL,
	`order_code` varchar(191) NOT NULL,
	`total_cents` int NOT NULL,
	`currency` varchar(191) NOT NULL,
	`sold_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `streaming_box_sale_id` PRIMARY KEY(`id`),
	CONSTRAINT `streaming_box_sale_org_order_uq` UNIQUE(`organization_id`,`order_id`)
);
--> statement-breakpoint
ALTER TABLE `streaming_box_sale` ADD CONSTRAINT `streaming_box_sale_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `streaming_box_sale` ADD CONSTRAINT `streaming_box_sale_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `streaming_box_sale_org_sold_idx` ON `streaming_box_sale` (`organization_id`,`sold_at`);