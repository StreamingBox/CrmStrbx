CREATE TABLE `streaming_box_code_automation` (
  `id` varchar(191) NOT NULL,
  `organization_id` varchar(191) NOT NULL,
  `enabled` boolean NOT NULL DEFAULT false,
  `email` text NOT NULL,
  `password_cipher` text NOT NULL,
  `password_iv` text NOT NULL,
  `password_tag` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `streaming_box_code_automation_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_automation_org_uq` UNIQUE (`organization_id`)
);
--> statement-breakpoint

CREATE TABLE `streaming_box_code_request` (
  `id` varchar(191) NOT NULL,
  `organization_id` varchar(191) NOT NULL,
  `conversation_id` varchar(191) NOT NULL,
  `inbound_message_id` varchar(191) NOT NULL,
  `subscription_id` int NOT NULL,
  `status` enum('requesting','sent','failed') NOT NULL DEFAULT 'requesting',
  `message_id` varchar(191) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `streaming_box_code_request_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_request_chat_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_request_org_inbound_uq` UNIQUE (`organization_id`,`inbound_message_id`),
  KEY `streaming_box_code_request_org_chat_sub_idx` (`organization_id`,`conversation_id`,`subscription_id`,`created_at`)
);
--> statement-breakpoint

CREATE TABLE `streaming_box_code_cooldown` (
  `id` varchar(191) NOT NULL,
  `organization_id` varchar(191) NOT NULL,
  `conversation_id` varchar(191) NOT NULL,
  `subscription_id` int NOT NULL,
  `request_id` varchar(191) NOT NULL,
  `requested_at` timestamp NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `streaming_box_code_cooldown_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_cooldown_chat_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_cooldown_org_sub_uq` UNIQUE (`organization_id`,`subscription_id`)
);
