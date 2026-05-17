ALTER TYPE "public"."org_type" ADD VALUE 'warehouse';--> statement-breakpoint
ALTER TYPE "public"."platform" ADD VALUE 'warehouse';--> statement-breakpoint
ALTER TYPE "public"."platform_access" ADD VALUE 'warehouse';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "has_warehouse_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "users_warehouse_access_idx" ON "users" USING btree ("has_warehouse_access");