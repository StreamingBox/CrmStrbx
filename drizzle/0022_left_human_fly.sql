ALTER TABLE "contact" ADD COLUMN "client_number" integer;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "last_contact_number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
WITH numbered AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "organization_id"
      ORDER BY "created_at", "id"
    )::integer AS client_number
  FROM "contact" AS contact
  WHERE
    NOT EXISTS (
      SELECT 1
      FROM "conversation" AS test_conversation
      WHERE test_conversation."organization_id" = contact."organization_id"
        AND test_conversation."contact_id" = contact."id"
        AND test_conversation."is_test" = true
    )
    OR EXISTS (
      SELECT 1
      FROM "conversation" AS real_conversation
      WHERE real_conversation."organization_id" = contact."organization_id"
        AND real_conversation."contact_id" = contact."id"
        AND real_conversation."is_test" = false
    )
)
UPDATE "contact" AS contact
SET "client_number" = numbered.client_number
FROM numbered
WHERE contact."id" = numbered."id";--> statement-breakpoint
UPDATE "organization" AS organization
SET "last_contact_number" = COALESCE(
  (SELECT max(contact."client_number")
   FROM "contact" AS contact
   WHERE contact."organization_id" = organization."id"
     AND contact."client_number" IS NOT NULL),
  0
);--> statement-breakpoint
CREATE UNIQUE INDEX "contact_org_client_number_uq" ON "contact" USING btree ("organization_id","client_number");
