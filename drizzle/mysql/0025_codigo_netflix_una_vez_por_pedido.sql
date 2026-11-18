CREATE TABLE `streaming_box_code_order_cooldown` (
  `id` varchar(191) NOT NULL,
  `organization_id` varchar(191) NOT NULL,
  `order_id` int NOT NULL,
  `request_id` varchar(191) NOT NULL,
  `requested_at` timestamp NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `streaming_box_code_order_cooldown_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization` (`id`) ON DELETE CASCADE,
  CONSTRAINT `streaming_box_code_order_cooldown_org_order_uq` UNIQUE (`organization_id`,`order_id`)
);
--> statement-breakpoint

INSERT INTO `streaming_box_code_order_cooldown` (
  `id`, `organization_id`, `order_id`, `request_id`, `requested_at`, `created_at`, `updated_at`
)
SELECT
  UUID(), cooldown.`organization_id`, reminder.`order_id`, 'legacy',
  MAX(cooldown.`requested_at`), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM `streaming_box_code_cooldown` AS cooldown
INNER JOIN `sale_reminder` AS reminder
  ON reminder.`organization_id` = cooldown.`organization_id`
  AND reminder.`subscription_id` = cooldown.`subscription_id`
WHERE cooldown.`requested_at` > CURRENT_TIMESTAMP - INTERVAL 30 DAY
GROUP BY cooldown.`organization_id`, reminder.`order_id`;
