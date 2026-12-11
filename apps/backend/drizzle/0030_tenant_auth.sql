-- Multi-tenancy step 3: sign-in support.
--  * users and refresh_tokens get row-level security (isolation by tenant).
--  * Sign-in, refresh, logout and password reset happen BEFORE the tenant is
--    known, so they first resolve the tenant through the narrow functions
--    below (they return only a tenant id and its status, nothing else), then
--    continue inside that tenant.
--  * platform_operators: the company's own staff, outside any tenant. No
--    tenant_id and no row-level security; no tenant code reads this table.

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "users"
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "refresh_tokens"
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

CREATE OR REPLACE FUNCTION auth_resolve_tenant_by_email(p_email varchar)
RETURNS TABLE (tenant_id uuid, tenant_status varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT u.tenant_id, t.status::varchar
  FROM users u JOIN tenants t ON t.id = u.tenant_id
  WHERE u.email = p_email
  LIMIT 1
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION auth_resolve_tenant_by_refresh_hash(p_hash varchar)
RETURNS TABLE (tenant_id uuid, tenant_status varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT r.tenant_id, t.status::varchar
  FROM refresh_tokens r JOIN tenants t ON t.id = r.tenant_id
  WHERE r.token_hash = p_hash
  LIMIT 1
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION auth_resolve_tenant_by_reset_hash(p_hash varchar)
RETURNS TABLE (tenant_id uuid, tenant_status varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT u.tenant_id, t.status::varchar
  FROM users u JOIN tenants t ON t.id = u.tenant_id
  WHERE u.reset_token_hash = p_hash
  LIMIT 1
$$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "platform_operators" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "email" varchar(255) NOT NULL,
  "full_name" varchar(255) NOT NULL,
  "password_hash" varchar(255) NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "failed_login_count" integer DEFAULT 0 NOT NULL,
  "locked_until" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "platform_operators_email_unique" UNIQUE ("email")
);
