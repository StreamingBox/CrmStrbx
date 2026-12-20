CREATE TABLE `streaming_box_sales_operation` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`actor_user_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191),
	`operation_type` varchar(191) NOT NULL,
	`idempotency_key` varchar(128) NOT NULL,
	`request_hash` varchar(64) NOT NULL,
	`request_json` json NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'requested',
	`external_order_id` int,
	`external_order_code` varchar(191),
	`result_json` json,
	`delivery_payload` json,
	`correlated_message_id` varchar(191),
	`lease_until` datetime,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `streaming_box_sales_operation_id` PRIMARY KEY(`id`),
	CONSTRAINT `streaming_box_sales_operation_org_key_uq` UNIQUE(`organization_id`,`idempotency_key`)
);
--> statement-breakpoint
ALTER TABLE `message` ADD `sale_operation_id` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD CONSTRAINT `message_org_sale_operation_uq` UNIQUE(`organization_id`,`sale_operation_id`);--> statement-breakpoint
ALTER TABLE `streaming_box_sales_operation` ADD CONSTRAINT `streaming_box_sales_operation_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `streaming_box_sales_operation` ADD CONSTRAINT `streaming_box_sales_operation_actor_user_id_user_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `streaming_box_sales_operation` ADD CONSTRAINT `streaming_box_sales_operation_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `streaming_box_sales_operation_org_status_idx` ON `streaming_box_sales_operation` (`organization_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `streaming_box_sales_operation_org_conversation_idx` ON `streaming_box_sales_operation` (`organization_id`,`conversation_id`,`created_at`);