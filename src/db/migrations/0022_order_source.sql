CREATE TYPE "public"."order_source" AS ENUM('facebook', 'viber', 'tiktok', 'other');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source" "order_source";