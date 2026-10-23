CREATE TABLE `google_contacts_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`client_id` varchar(191) NOT NULL,
	`google_contacts_client_secret_cipher` mediumtext NOT NULL,
	`google_contacts_client_secret_iv` mediumtext NOT NULL,
	`google_contacts_client_secret_tag` mediumtext NOT NULL,
	`google_contacts_refresh_token_cipher` mediumtext NOT NULL,
	`google_contacts_refresh_token_iv` mediumtext NOT NULL,
	`google_contacts_refresh_token_tag` mediumtext NOT NULL,
	`account_email` varchar(320) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`last_sync_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `google_contacts_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `google_contacts_credentials_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `google_contacts_oauth_attempt` (
	`id` varchar(191) NOT NULL,
	`state_hash` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`client_id` varchar(191) NOT NULL,
	`google_contacts_client_secret_cipher` mediumtext NOT NULL,
	`google_contacts_client_secret_iv` mediumtext NOT NULL,
	`google_contacts_client_secret_tag` mediumtext NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `google_contacts_oauth_attempt_id` PRIMARY KEY(`id`),
	CONSTRAINT `google_contacts_oauth_state_uq` UNIQUE(`state_hash`)
);
--> statement-breakpoint
CREATE TABLE `google_contacts_sync` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	`google_resource_name` varchar(191),
	`google_etag` varchar(191),
	`content_hash` varchar(191),
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`last_error` mediumtext,
	`attempts` int NOT NULL DEFAULT 0,
	`retry_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `google_contacts_sync_id` PRIMARY KEY(`id`),
	CONSTRAINT `google_contacts_sync_org_contact_uq` UNIQUE(`organization_id`,`contact_id`),
	CONSTRAINT `google_contacts_sync_org_resource_uq` UNIQUE(`organization_id`,`google_resource_name`)
);
--> statement-breakpoint
ALTER TABLE `google_contacts_credentials` ADD CONSTRAINT `google_contacts_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `google_contacts_oauth_attempt` ADD CONSTRAINT `google_contacts_oauth_attempt_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `google_contacts_oauth_attempt` ADD CONSTRAINT `google_contacts_oauth_attempt_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `google_contacts_sync` ADD CONSTRAINT `google_contacts_sync_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `google_contacts_sync` ADD CONSTRAINT `google_contacts_sync_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `google_contacts_oauth_expiry_idx` ON `google_contacts_oauth_attempt` (`expires_at`);--> statement-breakpoint
CREATE INDEX `google_contacts_oauth_owner_idx` ON `google_contacts_oauth_attempt` (`organization_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `google_contacts_sync_pending_idx` ON `google_contacts_sync` (`organization_id`,`status`,`retry_at`);