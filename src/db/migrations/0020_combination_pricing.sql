CREATE TABLE "product_combinations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"option_key" text NOT NULL,
	"price" numeric(12, 2),
	"is_sold" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_combinations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_source_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"url" text NOT NULL,
	"note" text,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_source_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unit_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "product_combinations" ADD CONSTRAINT "product_combinations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_combinations" ADD CONSTRAINT "product_combinations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_source_links" ADD CONSTRAINT "product_source_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_source_links" ADD CONSTRAINT "product_source_links_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_combinations_product_key_unique" ON "product_combinations" USING btree ("product_id","option_key");--> statement-breakpoint
CREATE INDEX "product_source_links_product_sort_idx" ON "product_source_links" USING btree ("product_id","sort_order");--> statement-breakpoint
-- Carry each product's single source URL over as its first Source Link
-- before the column goes. Runs as the migration (owner) role, which
-- bypasses RLS, so every Store's rows are copied.
INSERT INTO "product_source_links" ("organization_id", "product_id", "url", "sort_order")
SELECT "organization_id", "id", "source_url", 0 FROM "products"
WHERE "source_url" IS NOT NULL AND btrim("source_url") <> '';--> statement-breakpoint
-- Existing lines priced off the live product price until now; snapshot that
-- price so Insights and order totals read the same figures after this.
UPDATE "order_items" SET "unit_price" = "products"."price"
FROM "products" WHERE "products"."id" = "order_items"."product_id";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "source_url";--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "product_combinations" AS PERMISSIVE FOR ALL TO public USING (organization_id = current_setting('app.organization_id')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "product_source_links" AS PERMISSIVE FOR ALL TO public USING (organization_id = current_setting('app.organization_id')::uuid);--> statement-breakpoint
-- Drizzle's .enableRLS() only emits ENABLE; FORCE is what makes the policy
-- apply to the owning role the app connects as (see schema.ts).
ALTER TABLE "product_combinations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_source_links" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- app_user is a plain-SQL role, not the owner (docs/TECH_STACK.md), so a new
-- table is invisible to it until granted.
GRANT SELECT, INSERT, UPDATE, DELETE ON "product_combinations", "product_source_links" TO app_user;
