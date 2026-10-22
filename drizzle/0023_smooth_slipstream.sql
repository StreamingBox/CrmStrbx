CREATE TABLE "whatsapp_web_account" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"label" text NOT NULL,
	"phone" text,
	"auto_connect" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "conversation_org_contact_real_uq";--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "whatsapp_web_account_id" text;--> statement-breakpoint
ALTER TABLE "whatsapp_web_account" ADD CONSTRAINT "whatsapp_web_account_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_web_account_org_idx" ON "whatsapp_web_account" USING btree ("organization_id");--> statement-breakpoint
INSERT INTO "whatsapp_web_account" ("id", "organization_id", "label", "auto_connect")
SELECT
  CASE
    WHEN ranked.position = 1 THEN 'strbx-crm'
    ELSE 'strbx-crm_' || md5(ranked.id)
  END,
  ranked.id,
  'WhatsApp principal',
  true
FROM (
  SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS position
  FROM "organization"
) AS ranked;--> statement-breakpoint
UPDATE "conversation" AS conversation
SET "whatsapp_web_account_id" = account."id"
FROM "whatsapp_web_account" AS account
WHERE conversation."organization_id" = account."organization_id"
  AND conversation."channel" = 'whatsapp'
  AND conversation."is_test" = false;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_whatsapp_web_account_id_whatsapp_web_account_id_fk" FOREIGN KEY ("whatsapp_web_account_id") REFERENCES "public"."whatsapp_web_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_org_contact_real_uq" ON "conversation" USING btree ("organization_id","contact_id",coalesce("whatsapp_web_account_id", '')) WHERE "conversation"."is_test" = false;
