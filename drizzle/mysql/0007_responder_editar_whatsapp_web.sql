ALTER TABLE `message` ADD `reply_to_message_id` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD `reply_to_wa_message_id` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD `reply_to_text` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD `reply_to_sender_name` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD `reply_to_type` varchar(191);--> statement-breakpoint
ALTER TABLE `message` ADD `edited_at` datetime;--> statement-breakpoint
ALTER TABLE `message` ADD CONSTRAINT `message_reply_to_message_id_message_id_fk` FOREIGN KEY (`reply_to_message_id`) REFERENCES `message`(`id`) ON DELETE set null ON UPDATE no action;