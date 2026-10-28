CREATE TABLE `conversation_learning_rule` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`run_id` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`action` varchar(191) NOT NULL,
	`trigger_phrases` json NOT NULL,
	`quick_reply_shortcut` varchar(191),
	`explanation` mediumtext NOT NULL,
	`examples` json NOT NULL,
	`reviewed_by` varchar(191),
	`reviewed_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversation_learning_rule_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `conversation_learning_run` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`local_date` varchar(10) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'running',
	`eligible_conversations` int NOT NULL DEFAULT 0,
	`analyzed_conversations` int NOT NULL DEFAULT 0,
	`proposed_rules` int NOT NULL DEFAULT 0,
	`summary` mediumtext,
	`error` mediumtext,
	`started_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`finished_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversation_learning_run_id` PRIMARY KEY(`id`),
	CONSTRAINT `conversation_learning_org_day_uq` UNIQUE(`organization_id`,`local_date`)
);
--> statement-breakpoint
ALTER TABLE `conversation_learning_rule` ADD CONSTRAINT `conversation_learning_rule_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_learning_rule` ADD CONSTRAINT `conversation_learning_rule_run_id_conversation_learning_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `conversation_learning_run`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_learning_rule` ADD CONSTRAINT `conversation_learning_rule_reviewed_by_user_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation_learning_run` ADD CONSTRAINT `conversation_learning_run_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `conversation_learning_rule_org_status_idx` ON `conversation_learning_rule` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `conversation_learning_rule_run_idx` ON `conversation_learning_rule` (`run_id`);--> statement-breakpoint
CREATE INDEX `conversation_learning_org_started_idx` ON `conversation_learning_run` (`organization_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `message_org_created_idx` ON `message` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_org_wa_ts_idx` ON `message` (`organization_id`,`wa_timestamp`);