-- Multi-tenancy step 2: every business table gets tenant_id (existing rows
-- belong to the default tenant), row-level security isolates tenants, and
-- business keys become unique per tenant.
--
-- How it behaves:
--  * The default for tenant_id is the tenant set for the request
--    (app.tenant_id); without one it falls back to the default tenant, so the
--    single-customer installation keeps working unchanged.
--  * RLS is ENABLED (not FORCED): the table owner (single-customer mode, seeds,
--    migrations) is not restricted; the dedicated app role used when
--    MULTI_TENANT=true is. With no tenant set, that role sees nothing and its
--    inserts are rejected.
--  * users and refresh_tokens get tenant_id now; their isolation rules come
--    with the sign-in changes (next step), because login looks users up
--    before the tenant is known.

DO $mig$
DECLARE
  default_tenant constant text := '00000000-0000-0000-0000-000000000001';
  tenant_default constant text :=
    $$coalesce(nullif(current_setting('app.tenant_id', true), ''), '00000000-0000-0000-0000-000000000001')::uuid$$;
  rls_tables text[] := ARRAY[
    'suppliers', 'suppliers_bank_account', 'supplier_payments', 'items',
    'import_purchase_orders', 'po_lines', 'po_approvals',
    'letters_of_credit', 'lc_required_documents', 'lc_bank_charges', 'lc_amendments',
    'import_shipments', 'shipment_purchase_orders', 'shipment_items', 'shipment_documents',
    'commercial_invoices', 'customs_declarations', 'customs_declaration_items', 'duty_payments',
    'cost_categories', 'import_cost_entries', 'cost_allocations', 'policy_settings',
    'import_landed_cost_results', 'goods_receipts', 'goods_receipt_items',
    'rejected_goods_claims', 'cost_variances', 'cost_variance_history',
    'audit_ledger', 'notifications', 'erp_sync_log', 'journal_entries'
  ];
  tenant_only_tables text[] := ARRAY['users', 'refresh_tokens'];
  t text;
BEGIN
  FOREACH t IN ARRAY rls_tables || tenant_only_tables LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id uuid NOT NULL DEFAULT %L', t, default_tenant);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET DEFAULT %s', t, tenant_default);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES tenants(id)', t, t || '_tenant_fk');
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id)', 'idx_' || t || '_tenant', t);
  END LOOP;

  FOREACH t IN ARRAY rls_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t);
  END LOOP;
END
$mig$;
--> statement-breakpoint

-- Business keys: unique per tenant instead of across the whole database.
DO $mig$
DECLARE
  k record;
  cname text;
BEGIN
  FOR k IN SELECT * FROM (VALUES
    ('suppliers', 'supplier_code'),
    ('items', 'item_code'),
    ('import_purchase_orders', 'po_number'),
    ('letters_of_credit', 'lc_number'),
    ('import_shipments', 'shipment_number'),
    ('customs_declarations', 'declaration_number'),
    ('cost_categories', 'code'),
    ('policy_settings', 'key'),
    ('goods_receipts', 'grn_number')
  ) AS v(tbl, col) LOOP
    SELECT c.conname INTO cname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.conrelid = k.tbl::regclass AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1 AND a.attname = k.col;
    IF cname IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', k.tbl, cname);
    END IF;
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I UNIQUE (tenant_id, %I)',
      k.tbl, 'uq_' || k.tbl || '_tenant_' || k.col, k.col);
  END LOOP;
END
$mig$;
--> statement-breakpoint

-- Per-tenant document numbering replaces the four global sequences.
CREATE TABLE IF NOT EXISTS "tenant_counters" (
  "tenant_id" uuid NOT NULL DEFAULT coalesce(nullif(current_setting('app.tenant_id', true), ''), '00000000-0000-0000-0000-000000000001')::uuid
    REFERENCES "tenants"("id"),
  "counter_type" varchar(20) NOT NULL,
  "last_value" bigint NOT NULL DEFAULT 0,
  PRIMARY KEY ("tenant_id", "counter_type")
);
--> statement-breakpoint
ALTER TABLE "tenant_counters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tenant_counters"
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

-- Carry over where each global sequence had reached, for the default tenant.
DO $mig$
DECLARE
  s record;
  v bigint;
BEGIN
  FOR s IN SELECT * FROM (VALUES
    ('po_number_seq', 'po'), ('shp_number_seq', 'shipment'),
    ('lc_number_seq', 'lc'), ('grn_number_seq', 'grn')
  ) AS x(seq, typ) LOOP
    IF to_regclass(s.seq) IS NOT NULL THEN
      EXECUTE format('SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM %I', s.seq) INTO v;
      INSERT INTO tenant_counters (tenant_id, counter_type, last_value)
      VALUES ('00000000-0000-0000-0000-000000000001', s.typ, v)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END
$mig$;
