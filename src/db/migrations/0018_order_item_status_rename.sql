-- ADR-0010: an Order Item's "pending"/"completed" become "to_buy"/"sent",
-- freeing "Pending"/"Completed" for the Order's own derived status.
-- RENAME VALUE rewrites the label in place: every existing row, default
-- and comparison follows it, with no table rewrite.
ALTER TYPE "public"."order_item_status" RENAME VALUE 'pending' TO 'to_buy';--> statement-breakpoint
ALTER TYPE "public"."order_item_status" RENAME VALUE 'completed' TO 'sent';--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "status" SET DEFAULT 'to_buy';--> statement-breakpoint
ALTER TABLE "order_items" RENAME COLUMN "completed_at" TO "sent_at";
