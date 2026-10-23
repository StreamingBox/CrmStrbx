CREATE TABLE `recycled_contact_number` (
	`id` varchar(191) NOT NULL,
	`organization_id` varchar(191) NOT NULL,
	`client_number` int NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `recycled_contact_number_id` PRIMARY KEY(`id`),
	CONSTRAINT `recycled_contact_number_org_number_uq` UNIQUE(`organization_id`,`client_number`)
);
--> statement-breakpoint
ALTER TABLE `contact` ADD `is_reseller` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `contact` ADD `reseller_number` int;--> statement-breakpoint
ALTER TABLE `contact` ADD CONSTRAINT `contact_org_reseller_number_uq` UNIQUE(`organization_id`,`reseller_number`);--> statement-breakpoint
ALTER TABLE `recycled_contact_number` ADD CONSTRAINT `recycled_contact_number_organization_id_organization_id_fk` FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `recycled_contact_number_org_created_idx` ON `recycled_contact_number` (`organization_id`,`created_at`);
--> statement-breakpoint
INSERT INTO `recycled_contact_number` (`id`, `organization_id`, `client_number`)
SELECT
	CONCAT('cnum_mig_', MD5(CONCAT(tagged.`organization_id`, ':', tagged.`client_number`))),
	tagged.`organization_id`,
	tagged.`client_number`
FROM `contact` AS tagged
WHERE tagged.`is_group` = false
	AND tagged.`client_number` IS NOT NULL
	AND EXISTS (
		SELECT 1
		FROM `conversation` AS conversation
		INNER JOIN `conversation_tag_assignment` AS assignment
			ON assignment.`organization_id` = conversation.`organization_id`
			AND assignment.`conversation_id` = conversation.`id`
		INNER JOIN `conversation_tag` AS tag
			ON tag.`organization_id` = assignment.`organization_id`
			AND tag.`id` = assignment.`tag_id`
		WHERE conversation.`organization_id` = tagged.`organization_id`
			AND conversation.`contact_id` = tagged.`id`
			AND LOWER(TRIM(tag.`name`)) IN ('revendedor', 'reveendedor')
	);
--> statement-breakpoint
UPDATE `contact` AS contact
INNER JOIN (
	SELECT tagged.`id`, tagged.`organization_id`,
		ROW_NUMBER() OVER (
			PARTITION BY tagged.`organization_id`
			ORDER BY tagged.`created_at`, tagged.`id`
		) AS reseller_number
	FROM `contact` AS tagged
	WHERE tagged.`is_group` = false
		AND EXISTS (
		SELECT 1
		FROM `conversation` AS conversation
		INNER JOIN `conversation_tag_assignment` AS assignment
			ON assignment.`organization_id` = conversation.`organization_id`
			AND assignment.`conversation_id` = conversation.`id`
		INNER JOIN `conversation_tag` AS tag
			ON tag.`organization_id` = assignment.`organization_id`
			AND tag.`id` = assignment.`tag_id`
		WHERE conversation.`organization_id` = tagged.`organization_id`
			AND conversation.`contact_id` = tagged.`id`
			AND LOWER(TRIM(tag.`name`)) IN ('revendedor', 'reveendedor')
	)
) AS numbered ON numbered.`id` = contact.`id`
	AND numbered.`organization_id` = contact.`organization_id`
SET
	contact.`is_reseller` = true,
	contact.`reseller_number` = numbered.`reseller_number`,
	contact.`client_number` = NULL;
