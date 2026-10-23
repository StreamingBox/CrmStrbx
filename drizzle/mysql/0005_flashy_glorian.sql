ALTER TABLE `contact` ADD `profile_photo_asset_id` varchar(191);--> statement-breakpoint
ALTER TABLE `contact` ADD `profile_photo_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `contact` ADD CONSTRAINT `contact_profile_photo_asset_id_media_asset_id_fk` FOREIGN KEY (`profile_photo_asset_id`) REFERENCES `media_asset`(`id`) ON DELETE set null ON UPDATE no action;