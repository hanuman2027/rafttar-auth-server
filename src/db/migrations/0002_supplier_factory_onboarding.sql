ALTER TYPE "public"."platform" ADD VALUE 'supplier';--> statement-breakpoint
ALTER TYPE "public"."platform" ADD VALUE 'factory';--> statement-breakpoint
ALTER TYPE "public"."platform" ADD VALUE 'onboarding';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'supplier';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'factory';--> statement-breakpoint
ALTER TYPE "public"."user_status" ADD VALUE 'pending_approval';--> statement-breakpoint
ALTER TYPE "public"."user_status" ADD VALUE 'rejected';--> statement-breakpoint
ALTER TYPE "public"."platform_access" ADD VALUE 'supplier';--> statement-breakpoint
ALTER TYPE "public"."platform_access" ADD VALUE 'factory';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "has_supplier_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "has_factory_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "has_onboarding_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "users_supplier_access_idx" ON "users" USING btree ("has_supplier_access");--> statement-breakpoint
CREATE INDEX "users_factory_access_idx" ON "users" USING btree ("has_factory_access");--> statement-breakpoint
CREATE INDEX "users_onboarding_access_idx" ON "users" USING btree ("has_onboarding_access");--> statement-breakpoint
CREATE INDEX "users_pending_approval_idx" ON "users" USING btree ("status") WHERE status = 'pending_approval';
