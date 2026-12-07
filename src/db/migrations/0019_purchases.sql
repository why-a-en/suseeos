-- Purchases (ADR-0011): one row per real checkout, with order_items.purchase_id
-- linking the lines it bought.
CREATE TYPE "public"."purchase_platform" AS ENUM('lazada', 'tiktok_shop', 'other');--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"purchased_on" date NOT NULL,
	"total_amount" numeric(12, 2) NOT NULL,
	"platform" "purchase_platform" NOT NULL,
	"platform_order_ref" text,
	"invoice_url" text,
	"purchased_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_purchased_by_id_users_id_fk" FOREIGN KEY ("purchased_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchases_org_purchased_on_idx" ON "purchases" USING btree ("organization_id","purchased_on","created_at");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_purchase_idx" ON "order_items" USING btree ("purchase_id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "purchases" AS PERMISSIVE FOR ALL TO public USING (organization_id = current_setting('app.organization_id')::uuid);--> statement-breakpoint
-- Hand-added after `drizzle-kit generate`, which emits ENABLE but not FORCE:
-- without FORCE the owner role bypasses the policy (docs/DATA_MODEL.md §5).
-- The GRANT in 0000 only covered tables that existed then.
ALTER TABLE "purchases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "purchases" TO app_user;
