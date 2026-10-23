ALTER TABLE `contact` ADD `is_group` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `message` ADD `sender_name` varchar(191);