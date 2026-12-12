-- Plans and per-tenant subscriptions. Both tables are platform-level (no
-- tenant_id, no RLS): plans are the price list, subscriptions are the
-- operator's record of what each company bought. NULL limits mean unlimited.
CREATE TABLE IF NOT EXISTS "plans" (
  "code" varchar(30) PRIMARY KEY NOT NULL,
  "name" varchar(100) NOT NULL,
  "shipments_per_year" integer,
  "storage_mb" integer,
  "audit_retention_days" integer,
  "features" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscriptions" (
  "tenant_id" uuid PRIMARY KEY NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "plan_code" varchar(30) NOT NULL REFERENCES "plans"("code"),
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "paid_until" timestamp with time zone,
  "extra_shipments" integer DEFAULT 0 NOT NULL,
  -- start of the yearly window the extra shipments were bought for; they lapse after it
  "extra_for_window" timestamp with time zone,
  "overrides" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "subscriptions_extra_shipments_check" CHECK ("extra_shipments" >= 0)
);
--> statement-breakpoint
INSERT INTO "plans" ("code", "name", "shipments_per_year", "storage_mb", "audit_retention_days", "features", "sort_order") VALUES
  ('starter', 'Starter', 20, 5120, 90,
   '{"lcAlerts": false, "excelExport": false, "erp": false, "branding": "none", "prioritySupport": false}', 1),
  ('business', 'Business', 100, 25600, 730,
   '{"lcAlerts": true, "excelExport": true, "erp": false, "branding": "logo", "prioritySupport": true}', 2),
  ('enterprise', 'Enterprise', NULL, NULL, NULL,
   '{"lcAlerts": true, "excelExport": true, "erp": true, "branding": "full", "prioritySupport": true}', 3)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- The operator's own deployment keeps everything unlimited and never expires.
INSERT INTO "subscriptions" ("tenant_id", "plan_code")
VALUES ('00000000-0000-0000-0000-000000000001', 'enterprise')
ON CONFLICT DO NOTHING;
