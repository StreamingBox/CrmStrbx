CREATE TABLE `account` (
	`id` varchar(191) NOT NULL,
	`account_id` varchar(191) NOT NULL,
	`provider_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`access_token` mediumtext,
	`refresh_token` mediumtext,
	`id_token` mediumtext,
	`access_token_expires_at` datetime,
	`refresh_token_expires_at` datetime,
	`scope` varchar(191),
	`password` varchar(191),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `account_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ad_attribution` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`ctwa_clid` varchar(191),
	`source_id` varchar(191),
	`source_type` varchar(191),
	`source_url` mediumtext,
	`headline` varchar(191),
	`body` mediumtext,
	`media_type` varchar(191),
	`image_asset_id` varchar(191),
	`raw` json NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `ad_attribution_id` PRIMARY KEY(`id`),
	CONSTRAINT `ad_attribution_org_conversation_uq` UNIQUE(`organization_id`,`conversation_id`)
);
--> statement-breakpoint
CREATE TABLE `agent_profile` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`name` varchar(191) NOT NULL DEFAULT 'Asistente',
	`tone` varchar(191),
	`instructions` mediumtext,
	`escalation_rules` mediumtext,
	`greeting` mediumtext,
	`role` varchar(191) NOT NULL DEFAULT 'calificador',
	`tools` json,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `agent_profile_id` PRIMARY KEY(`id`),
	CONSTRAINT `agent_profile_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `agent_test_case` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`run_id` varchar(191) NOT NULL,
	`persona` varchar(191) NOT NULL,
	`conversation_id` varchar(191),
	`transcript` json,
	`veredicto` varchar(191),
	`hallazgos` json,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `agent_test_case_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agent_test_run` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'running',
	`score` int,
	`error` mediumtext,
	`started_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`finished_at` datetime,
	`active_organization_id` varchar(191) GENERATED ALWAYS AS (CASE WHEN status = 'running' THEN organization_id ELSE NULL END) STORED,
	CONSTRAINT `agent_test_run_id` PRIMARY KEY(`id`),
	CONSTRAINT `test_run_org_running_uq` UNIQUE(`active_organization_id`)
);
--> statement-breakpoint
CREATE TABLE `ai_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`provider` varchar(191) NOT NULL DEFAULT 'openrouter',
	`base_url` varchar(191) NOT NULL,
	`model` varchar(191) NOT NULL,
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`token_last4` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'active',
	`status_reason` mediumtext,
	`status_changed_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `ai_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `ai_credentials_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `booking` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`kind` varchar(191) NOT NULL DEFAULT 'session',
	`status` varchar(191) NOT NULL DEFAULT 'agendada',
	`source` varchar(191) NOT NULL DEFAULT 'manual',
	`contact_id` varchar(191),
	`conversation_id` varchar(191),
	`lead_id` varchar(191),
	`scheduled_at` datetime NOT NULL,
	`duration_minutes` int NOT NULL,
	`connector` varchar(191),
	`external_ref` varchar(191),
	`meeting_link` mediumtext,
	`link_pending` boolean NOT NULL DEFAULT false,
	`is_test` boolean NOT NULL DEFAULT false,
	`active_slot_at` datetime GENERATED ALWAYS AS (CASE WHEN status IN ('agendada','realizada') AND is_test = 0 THEN scheduled_at ELSE NULL END) STORED,
	`notes` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `booking_id` PRIMARY KEY(`id`),
	CONSTRAINT `booking_org_active_slot_uq` UNIQUE(`organization_id`,`active_slot_at`)
);
--> statement-breakpoint
CREATE TABLE `calendar_settings` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`weekly_hours` json NOT NULL,
	`slot_minutes` int NOT NULL DEFAULT 30,
	`buffer_minutes` int NOT NULL DEFAULT 0,
	`min_notice_hours` int NOT NULL DEFAULT 2,
	`max_days_ahead` int NOT NULL DEFAULT 7,
	`timezone` varchar(191) NOT NULL DEFAULT 'America/Mexico_City',
	`connector` varchar(191) NOT NULL DEFAULT 'enlace-fijo',
	`meeting_link` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `calendar_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `calendar_settings_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `capi_settings` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`dataset_id` varchar(191) NOT NULL,
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`qualified_stage_id` varchar(191),
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `capi_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `capi_settings_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `contact` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`channel` varchar(191) NOT NULL DEFAULT 'whatsapp',
	`wa_identity` varchar(191) NOT NULL,
	`phone` varchar(191),
	`wa_user_id` varchar(191),
	`name` varchar(191) NOT NULL,
	`client_number` int,
	`name_source` varchar(191) NOT NULL DEFAULT 'perfil',
	`notes` mediumtext,
	`ficha` json,
	`source` varchar(191),
	`ai_paused` boolean NOT NULL DEFAULT false,
	`archived_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `contact_id` PRIMARY KEY(`id`),
	CONSTRAINT `contact_org_channel_identity_uq` UNIQUE(`organization_id`,`channel`,`wa_identity`),
	CONSTRAINT `contact_org_client_number_uq` UNIQUE(`organization_id`,`client_number`)
);
--> statement-breakpoint
CREATE TABLE `conversation` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	`whatsapp_web_account_id` varchar(191),
	`is_test` boolean NOT NULL DEFAULT false,
	`channel` varchar(191) NOT NULL DEFAULT 'whatsapp',
	`channel_thread_ref` varchar(191),
	`ai_enabled` boolean NOT NULL DEFAULT true,
	`handoff_at` datetime,
	`handoff_reason` varchar(191),
	`last_inbound_at` datetime,
	`last_message_at` datetime,
	`real_conversation_key` varchar(191) GENERATED ALWAYS AS (CASE WHEN is_test = 0 THEN CONCAT(organization_id, ':', contact_id, ':', COALESCE(whatsapp_web_account_id, '')) ELSE NULL END) STORED,
	`unread_count` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversation_id` PRIMARY KEY(`id`),
	CONSTRAINT `conversation_org_contact_real_uq` UNIQUE(`real_conversation_key`)
);
--> statement-breakpoint
CREATE TABLE `conversion_event` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`attribution_id` varchar(191),
	`event_name` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`error` mediumtext,
	`fb_trace_id` varchar(191),
	`sent_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `conversion_event_id` PRIMARY KEY(`id`),
	CONSTRAINT `conversion_event_org_conv_name_uq` UNIQUE(`organization_id`,`conversation_id`,`event_name`)
);
--> statement-breakpoint
CREATE TABLE `dispatch` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`active_conversation_id` varchar(191) GENERATED ALWAYS AS (CASE WHEN status IN ('pendiente', 'en_vuelo') THEN conversation_id ELSE NULL END) STORED,
	`status` varchar(191) NOT NULL DEFAULT 'pendiente',
	`attempts` int NOT NULL DEFAULT 0,
	`not_before` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`first_message_at` datetime NOT NULL,
	`last_message_at` datetime NOT NULL,
	`leased_until` datetime,
	`message_ids` json,
	`last_error` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `dispatch_id` PRIMARY KEY(`id`),
	CONSTRAINT `dispatch_conversation_vivo_uq` UNIQUE(`active_conversation_id`)
);
--> statement-breakpoint
CREATE TABLE `google_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`client_id` varchar(191) NOT NULL,
	`client_secret_cipher` mediumtext NOT NULL,
	`client_secret_iv` mediumtext NOT NULL,
	`client_secret_tag` mediumtext NOT NULL,
	`refresh_token_cipher` mediumtext NOT NULL,
	`refresh_token_iv` mediumtext NOT NULL,
	`refresh_token_tag` mediumtext NOT NULL,
	`calendar_id` varchar(191) NOT NULL DEFAULT 'primary',
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `google_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `google_credentials_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `instagram_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`source` varchar(191) NOT NULL,
	`ig_user_id` varchar(191) NOT NULL,
	`account_ref` varchar(191),
	`username` varchar(191),
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`webhook_secret` mediumtext,
	`webhook_secret_cipher` mediumtext,
	`webhook_secret_iv` mediumtext,
	`webhook_secret_tag` mediumtext,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `instagram_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `instagram_credentials_org_uq` UNIQUE(`organization_id`),
	CONSTRAINT `instagram_credentials_ig_user_uq` UNIQUE(`ig_user_id`)
);
--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`email` varchar(320) NOT NULL,
	`role` varchar(191),
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`expires_at` datetime NOT NULL,
	`inviter_id` varchar(191) NOT NULL,
	CONSTRAINT `invitation_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `kb_entry` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`kind` varchar(191) NOT NULL,
	`question` varchar(191),
	`answer` mediumtext,
	`content` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `kb_entry_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lead` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	`stage_id` varchar(191) NOT NULL,
	`position` int NOT NULL DEFAULT 0,
	`amount_cents` int,
	`currency` varchar(191),
	`priority` varchar(191),
	`priority_updated_at` datetime,
	`last_activity_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `lead_id` PRIMARY KEY(`id`),
	CONSTRAINT `lead_contact_uq` UNIQUE(`contact_id`)
);
--> statement-breakpoint
CREATE TABLE `lead_stage_event` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`lead_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	`from_stage_id` varchar(191),
	`from_stage_name` varchar(191),
	`to_stage_id` varchar(191),
	`to_stage_name` varchar(191) NOT NULL,
	`to_stage_kind` varchar(191) NOT NULL DEFAULT 'open',
	`occurred_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`actor_user_id` varchar(191),
	`source` varchar(191) NOT NULL DEFAULT 'dueno',
	`approximate` boolean NOT NULL DEFAULT false,
	`loss_reason` varchar(191),
	`loss_note` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `lead_stage_event_id` PRIMARY KEY(`id`),
	CONSTRAINT `lse_loss_reason_ck` CHECK(`lead_stage_event`.`to_stage_kind` <> 'lost' OR `lead_stage_event`.`approximate` = true OR `lead_stage_event`.`loss_reason` IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `media_asset` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`kind` varchar(191) NOT NULL,
	`wa_media_id` varchar(191),
	`mime_type` varchar(191),
	`file_name` varchar(191),
	`file_size` int,
	`caption` varchar(191),
	`payload` json,
	`storage_path` varchar(191),
	`fetch_status` varchar(191) NOT NULL DEFAULT 'pending',
	`fetch_error` mediumtext,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `media_asset_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `member` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`role` varchar(191) NOT NULL DEFAULT 'member',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `member_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `message` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`wa_message_id` varchar(191),
	`direction` varchar(191) NOT NULL,
	`type` varchar(191) NOT NULL DEFAULT 'text',
	`text` mediumtext,
	`status` varchar(191) NOT NULL DEFAULT 'pending',
	`error` mediumtext,
	`ai_generated` boolean NOT NULL DEFAULT false,
	`origin` varchar(191) NOT NULL DEFAULT 'operator',
	`media_asset_id` varchar(191),
	`wa_timestamp` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `message_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_wa_message_id_unique` UNIQUE(`wa_message_id`)
);
--> statement-breakpoint
CREATE TABLE `messenger_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`source` varchar(191) NOT NULL DEFAULT 'meta',
	`page_id` varchar(191),
	`page_name` varchar(191),
	`account_ref` varchar(191),
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`webhook_secret` mediumtext,
	`webhook_secret_cipher` mediumtext,
	`webhook_secret_iv` mediumtext,
	`webhook_secret_tag` mediumtext,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `messenger_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `messenger_credentials_org_uq` UNIQUE(`organization_id`),
	CONSTRAINT `messenger_credentials_page_uq` UNIQUE(`page_id`)
);
--> statement-breakpoint
CREATE TABLE `meta_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`waba_id` varchar(191) NOT NULL,
	`phone_number_id` varchar(191) NOT NULL,
	`display_phone_number` varchar(191),
	`verified_name` varchar(191),
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `meta_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `meta_credentials_org_uq` UNIQUE(`organization_id`),
	CONSTRAINT `meta_credentials_phone_uq` UNIQUE(`phone_number_id`)
);
--> statement-breakpoint
CREATE TABLE `offered_slot` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`conversation_id` varchar(191) NOT NULL,
	`start_utc` datetime NOT NULL,
	`label` varchar(191) NOT NULL,
	`offered_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `offered_slot_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `organization` (
	`id` varchar(191) NOT NULL,
	`name` varchar(191) NOT NULL,
	`slug` varchar(191),
	`logo` mediumtext,
	`last_contact_number` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`metadata` mediumtext,
	CONSTRAINT `organization_id` PRIMARY KEY(`id`),
	CONSTRAINT `organization_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `pipeline_stage` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`name` varchar(191) NOT NULL,
	`position` int NOT NULL,
	`kind` varchar(191) NOT NULL DEFAULT 'open',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `pipeline_stage_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` varchar(191) NOT NULL,
	`expires_at` datetime NOT NULL,
	`token` varchar(191) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`ip_address` varchar(191),
	`user_agent` mediumtext,
	`user_id` varchar(191) NOT NULL,
	`active_organization_id` varchar(191),
	CONSTRAINT `session_id` PRIMARY KEY(`id`),
	CONSTRAINT `session_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `template` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`name` varchar(191) NOT NULL,
	`language` varchar(191) NOT NULL,
	`category` varchar(191) NOT NULL,
	`body` mediumtext NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'draft',
	`rejection_reason` varchar(191),
	`wa_template_id` varchar(191),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `template_id` PRIMARY KEY(`id`),
	CONSTRAINT `template_org_name_lang_uq` UNIQUE(`organization_id`,`name`,`language`)
);
--> statement-breakpoint
CREATE TABLE `tiktok_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`source` varchar(191) NOT NULL DEFAULT 'zernio',
	`account_ref` varchar(191) NOT NULL,
	`username` varchar(191),
	`token_cipher` mediumtext NOT NULL,
	`token_iv` mediumtext NOT NULL,
	`token_tag` mediumtext NOT NULL,
	`webhook_secret` mediumtext,
	`webhook_secret_cipher` mediumtext,
	`webhook_secret_iv` mediumtext,
	`webhook_secret_tag` mediumtext,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tiktok_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `tiktok_credentials_org_uq` UNIQUE(`organization_id`),
	CONSTRAINT `tiktok_credentials_account_ref_uq` UNIQUE(`account_ref`)
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` varchar(191) NOT NULL,
	`name` varchar(191) NOT NULL,
	`email` varchar(320) NOT NULL,
	`email_verified` boolean NOT NULL DEFAULT false,
	`image` varchar(191),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `user_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` varchar(191) NOT NULL,
	`identifier` varchar(191) NOT NULL,
	`value` varchar(191) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `verification_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `whatsapp_web_account` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`label` varchar(191) NOT NULL,
	`phone` varchar(191),
	`auto_connect` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `whatsapp_web_account_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `zoom_credentials` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`account_id` varchar(191) NOT NULL,
	`client_id` varchar(191) NOT NULL,
	`secret_cipher` mediumtext NOT NULL,
	`secret_iv` mediumtext NOT NULL,
	`secret_tag` mediumtext NOT NULL,
	`status` varchar(191) NOT NULL DEFAULT 'connected',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `zoom_credentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `zoom_credentials_org_uq` UNIQUE(`organization_id`)
);
--> statement-breakpoint
ALTER TABLE `account` ADD CONSTRAINT `account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ad_attribution` ADD CONSTRAINT `ad_attribution_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ad_attribution` ADD CONSTRAINT `ad_attribution_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ad_attribution` ADD CONSTRAINT `ad_attribution_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ad_attribution` ADD CONSTRAINT `ad_attribution_image_asset_id_media_asset_id_fk` FOREIGN KEY (`image_asset_id`) REFERENCES `media_asset`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `agent_profile` ADD CONSTRAINT `agent_profile_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `agent_test_case` ADD CONSTRAINT `agent_test_case_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `agent_test_case` ADD CONSTRAINT `agent_test_case_run_id_agent_test_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `agent_test_run`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `agent_test_case` ADD CONSTRAINT `agent_test_case_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `agent_test_run` ADD CONSTRAINT `agent_test_run_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ai_credentials` ADD CONSTRAINT `ai_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking` ADD CONSTRAINT `booking_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking` ADD CONSTRAINT `booking_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking` ADD CONSTRAINT `booking_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `booking` ADD CONSTRAINT `booking_lead_id_lead_id_fk` FOREIGN KEY (`lead_id`) REFERENCES `lead`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `calendar_settings` ADD CONSTRAINT `calendar_settings_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `capi_settings` ADD CONSTRAINT `capi_settings_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `capi_settings` ADD CONSTRAINT `capi_settings_qualified_stage_id_pipeline_stage_id_fk` FOREIGN KEY (`qualified_stage_id`) REFERENCES `pipeline_stage`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `contact` ADD CONSTRAINT `contact_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation` ADD CONSTRAINT `conversation_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversation` ADD CONSTRAINT `conversation_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversion_event` ADD CONSTRAINT `conversion_event_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversion_event` ADD CONSTRAINT `conversion_event_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `conversion_event` ADD CONSTRAINT `conversion_event_attribution_id_ad_attribution_id_fk` FOREIGN KEY (`attribution_id`) REFERENCES `ad_attribution`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dispatch` ADD CONSTRAINT `dispatch_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dispatch` ADD CONSTRAINT `dispatch_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `google_credentials` ADD CONSTRAINT `google_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `instagram_credentials` ADD CONSTRAINT `instagram_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invitation` ADD CONSTRAINT `invitation_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invitation` ADD CONSTRAINT `invitation_inviter_id_user_id_fk` FOREIGN KEY (`inviter_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `kb_entry` ADD CONSTRAINT `kb_entry_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead` ADD CONSTRAINT `lead_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead` ADD CONSTRAINT `lead_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead` ADD CONSTRAINT `lead_stage_id_pipeline_stage_id_fk` FOREIGN KEY (`stage_id`) REFERENCES `pipeline_stage`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_lead_id_lead_id_fk` FOREIGN KEY (`lead_id`) REFERENCES `lead`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_contact_id_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_from_stage_id_pipeline_stage_id_fk` FOREIGN KEY (`from_stage_id`) REFERENCES `pipeline_stage`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_to_stage_id_pipeline_stage_id_fk` FOREIGN KEY (`to_stage_id`) REFERENCES `pipeline_stage`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lead_stage_event` ADD CONSTRAINT `lead_stage_event_actor_user_id_user_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media_asset` ADD CONSTRAINT `media_asset_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member` ADD CONSTRAINT `member_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `member` ADD CONSTRAINT `member_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message` ADD CONSTRAINT `message_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message` ADD CONSTRAINT `message_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message` ADD CONSTRAINT `message_media_asset_id_media_asset_id_fk` FOREIGN KEY (`media_asset_id`) REFERENCES `media_asset`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `messenger_credentials` ADD CONSTRAINT `messenger_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meta_credentials` ADD CONSTRAINT `meta_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offered_slot` ADD CONSTRAINT `offered_slot_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offered_slot` ADD CONSTRAINT `offered_slot_conversation_id_conversation_id_fk` FOREIGN KEY (`conversation_id`) REFERENCES `conversation`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pipeline_stage` ADD CONSTRAINT `pipeline_stage_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `session` ADD CONSTRAINT `session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `template` ADD CONSTRAINT `template_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tiktok_credentials` ADD CONSTRAINT `tiktok_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `whatsapp_web_account` ADD CONSTRAINT `whatsapp_web_account_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `zoom_credentials` ADD CONSTRAINT `zoom_credentials_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ad_attribution_org_contact_idx` ON `ad_attribution` (`organization_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `ad_attribution_org_source_idx` ON `ad_attribution` (`organization_id`,`source_id`);--> statement-breakpoint
CREATE INDEX `test_case_run_idx` ON `agent_test_case` (`run_id`);--> statement-breakpoint
CREATE INDEX `test_run_org_idx` ON `agent_test_run` (`organization_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `booking_org_when_idx` ON `booking` (`organization_id`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `booking_org_status_idx` ON `booking` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `contact_org_wa_user_id_idx` ON `contact` (`organization_id`,`wa_user_id`);--> statement-breakpoint
CREATE INDEX `contact_org_name_idx` ON `contact` (`organization_id`,`name`);--> statement-breakpoint
CREATE INDEX `conversation_org_last_idx` ON `conversation` (`organization_id`,`last_message_at`);--> statement-breakpoint
CREATE INDEX `conversion_event_org_created_idx` ON `conversion_event` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `dispatch_org_status_updated_idx` ON `dispatch` (`organization_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `dispatch_status_notbefore_idx` ON `dispatch` (`status`,`not_before`);--> statement-breakpoint
CREATE INDEX `instagram_credentials_account_ref_idx` ON `instagram_credentials` (`account_ref`);--> statement-breakpoint
CREATE INDEX `kb_org_idx` ON `kb_entry` (`organization_id`);--> statement-breakpoint
CREATE INDEX `lead_org_stage_idx` ON `lead` (`organization_id`,`stage_id`,`position`);--> statement-breakpoint
CREATE INDEX `lse_org_occurred_idx` ON `lead_stage_event` (`organization_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `lse_lead_occurred_idx` ON `lead_stage_event` (`lead_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `lse_org_kind_occurred_idx` ON `lead_stage_event` (`organization_id`,`to_stage_kind`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `media_asset_org_idx` ON `media_asset` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `media_asset_wa_media_idx` ON `media_asset` (`wa_media_id`);--> statement-breakpoint
CREATE INDEX `message_org_conv_idx` ON `message` (`organization_id`,`conversation_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `messenger_credentials_account_ref_idx` ON `messenger_credentials` (`account_ref`);--> statement-breakpoint
CREATE INDEX `offered_slot_conv_idx` ON `offered_slot` (`conversation_id`,`start_utc`);--> statement-breakpoint
CREATE INDEX `stage_org_pos_idx` ON `pipeline_stage` (`organization_id`,`position`);--> statement-breakpoint
CREATE INDEX `whatsapp_web_account_org_idx` ON `whatsapp_web_account` (`organization_id`);
