CREATE TABLE `commercial_platform` (
  `id` varchar(191) NOT NULL PRIMARY KEY,
  `organization_id` varchar(191) NOT NULL,
  `name` varchar(100) NOT NULL,
  `shortcut` varchar(40) NOT NULL,
  `aliases` json NOT NULL,
  `price_cop` int NOT NULL,
  `duration_days` int NOT NULL,
  `enabled` boolean NOT NULL DEFAULT true,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `commercial_platform_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization` (`id`) ON DELETE CASCADE,
  UNIQUE KEY `commercial_platform_org_shortcut_uq` (`organization_id`, `shortcut`)
);
