CREATE TYPE "public"."unsourced_reason" AS ENUM('sold_out', 'not_found', 'too_expensive', 'short', 'other');--> statement-breakpoint
ALTER TYPE "public"."order_item_status" ADD VALUE 'unsourced' BEFORE 'purchased';--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "platform" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unsourced_reason" "unsourced_reason";--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unsourced_note" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unsourced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unsourced_by_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "retry_note" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "retried_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_unsourced_by_id_users_id_fk" FOREIGN KEY ("unsourced_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;