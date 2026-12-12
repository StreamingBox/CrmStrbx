ALTER TABLE `dispatch` ADD `watchdog_root_id` varchar(191);--> statement-breakpoint
ALTER TABLE `dispatch` ADD `watchdog_message_ids` json;--> statement-breakpoint
ALTER TABLE `dispatch` ADD `watchdog_retry_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `dispatch` ADD `watchdog_due_at` datetime;--> statement-breakpoint
ALTER TABLE `dispatch` ADD `watchdog_state` varchar(191) DEFAULT 'cancelled' NOT NULL;--> statement-breakpoint
ALTER TABLE `message` ADD `dispatch_id` varchar(191);--> statement-breakpoint
CREATE INDEX `dispatch_watchdog_due_idx` ON `dispatch` (`status`,`watchdog_state`,`watchdog_due_at`);--> statement-breakpoint
CREATE INDEX `message_org_dispatch_idx` ON `message` (`organization_id`,`dispatch_id`);