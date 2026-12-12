ALTER TABLE `agent_profile` MODIFY COLUMN `name` varchar(191) NOT NULL DEFAULT 'Irene';
--> statement-breakpoint
UPDATE `agent_profile` SET `name` = 'Irene' WHERE `name` IN ('Asistente', 'Nea');
