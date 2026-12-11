-- Multi-tenancy foundation: the tenants table and the default tenant that
-- will own all existing data once tenant_id columns are added (next step).
CREATE TABLE IF NOT EXISTS "tenants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" varchar(200) NOT NULL,
  "slug" varchar(63) NOT NULL,
  "status" varchar(20) DEFAULT 'active' NOT NULL,
  "display_name" varchar(200),
  "logo_key" varchar(500),
  "primary_color" varchar(9),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tenants_slug_unique" UNIQUE ("slug"),
  CONSTRAINT "tenants_status_check" CHECK ("status" IN ('active', 'suspended'))
);
--> statement-breakpoint
INSERT INTO "tenants" ("id", "name", "slug")
VALUES ('00000000-0000-0000-0000-000000000001', 'Default tenant', 'default')
ON CONFLICT DO NOTHING;
