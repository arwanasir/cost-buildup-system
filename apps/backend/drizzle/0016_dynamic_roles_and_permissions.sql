ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS is_system boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS module varchar(100) NOT NULL DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS label varchar(255);
--> statement-breakpoint

INSERT INTO public.roles (code, name, description, is_system)
VALUES
  ('system_admin', 'System Admin', 'Full system access', true),
  ('procurement_officer', 'Procurement Officer', 'Creates suppliers, items, purchase orders, and shipments', true),
  ('procurement_manager', 'Procurement Manager', 'Manages procurement workflows and approvals', true),
  ('finance_officer', 'Finance Officer', 'Maintains rates, costs, and finance records', true),
  ('finance_manager', 'Finance Manager', 'Approves and finalizes landed cost and finance workflows', true),
  ('customs_officer', 'Customs Officer', 'Maintains customs declarations, tariffs, and releases', true),
  ('warehouse_manager', 'Warehouse Manager', 'Creates and confirms goods receipts', true),
  ('general_manager', 'General Manager', 'Executive approvals, reporting, and oversight', true),
  ('auditor', 'Internal Auditor', 'Read-only access to all records and audit trails for compliance review', true)
ON CONFLICT (code) DO UPDATE SET
  is_system = EXCLUDED.is_system;
--> statement-breakpoint

INSERT INTO public.permissions (code, module, label, description)
VALUES
  ('suppliers:read', 'Suppliers', 'View Suppliers', 'View supplier directory, profiles, and bank accounts'),
  ('suppliers:write', 'Suppliers', 'Manage Suppliers', 'Create, edit, and deactivate suppliers and bank accounts'),
  ('items:read', 'Items & Tariffs', 'View Items', 'View product catalog and item master records'),
  ('items:write', 'Items & Tariffs', 'Manage Items', 'Create, edit, and deactivate product items'),
  ('tariffs:read', 'Items & Tariffs', 'View Tariffs & HS Codes', 'View HS codes and customs tariff duty schedules'),
  ('tariffs:write', 'Items & Tariffs', 'Manage Tariffs & HS Codes', 'Create and update HS codes and customs tariff rates'),
  ('po:read', 'Purchase Orders', 'View Purchase Orders', 'View purchase orders, lines, and approval history'),
  ('po:write', 'Purchase Orders', 'Create & Edit Purchase Orders', 'Draft, edit, and submit purchase orders for approval'),
  ('po:approve:tier1', 'Purchase Orders', 'Approve PO (Tier 1)', 'Approve or reject Tier 1 purchase orders below threshold 1'),
  ('po:approve:tier2', 'Purchase Orders', 'Approve PO (Tier 2)', 'Approve or reject Tier 1 and Tier 2 purchase orders'),
  ('po:approve:tier3', 'Purchase Orders', 'Approve PO (Tier 3 / Executive)', 'Approve or reject purchase orders of any value tier'),
  ('lc:read', 'Letters of Credit', 'View Letters of Credit', 'View LC instruments, amendments, documents, and bank charges'),
  ('lc:write', 'Letters of Credit', 'Manage Letters of Credit', 'Open, amend, and record bank charges on LCs'),
  ('lc:approve', 'Letters of Credit', 'Approve Letters of Credit', 'Authorize and approve LC instruments and settlements'),
  ('shipment:read', 'Import Shipments', 'View Import Shipments', 'View shipments, documents, and commercial invoices'),
  ('shipment:write', 'Import Shipments', 'Manage Import Shipments', 'Create shipments, upload documents, and enter commercial invoices'),
  ('customs:read', 'Customs', 'View Customs Declarations', 'View customs declarations, duty assessments, and releases'),
  ('customs:write', 'Customs', 'Manage Customs Declarations', 'Create declarations, record duty payments, and release shipments'),
  ('cost:read', 'Cost Buildup', 'View Cost Buildup & Landed Cost', 'View import cost entries, allocations, and landed cost tables'),
  ('cost:write', 'Cost Buildup', 'Manage Cost Entries', 'Add, update, allocate, and mark actual import cost entries'),
  ('cost:approve', 'Cost Buildup', 'Approve & Reverse Cost Entries', 'Accept provisional estimates and reverse actual cost entries'),
  ('cost:finalize', 'Cost Buildup', 'Finalise Landed Cost', 'Lock and finalise shipment landed costs and post adjustments'),
  ('grn:read', 'Goods Receipts', 'View Goods Receipts', 'View GRNs, inspections, and ERP inventory sync logs'),
  ('grn:write', 'Goods Receipts', 'Manage Goods Receipts', 'Record goods receipts and warehouse inspection results'),
  ('variance:read', 'Variances', 'View Cost Variances', 'View cost variance queue and tolerance alerts'),
  ('variance:approve', 'Variances', 'Approve / Reject Variances', 'Approve or reject flagged cost variances'),
  ('rates:read', 'Exchange Rates', 'View NBE Exchange Rates', 'View daily NBE foreign exchange rates'),
  ('rates:write', 'Exchange Rates', 'Manage NBE Exchange Rates', 'Enter and update NBE exchange rates'),
  ('report:landed_cost_shipment:read', 'Reports', 'Report: Landed Cost by Shipment', 'View and export Landed Cost by Shipment report'),
  ('report:landed_cost_item:read', 'Reports', 'Report: Landed Cost by Item', 'View and export Landed Cost by Item report'),
  ('report:landed_cost_supplier:read', 'Reports', 'Report: Landed Cost by Supplier', 'View and export Landed Cost by Supplier report'),
  ('report:import_cost_summary:read', 'Reports', 'Report: Import Cost Summary', 'View and export Import Cost Summary report'),
  ('report:lc_status:read', 'Reports', 'Report: LC Status', 'View and export Letter of Credit Status report'),
  ('report:customs_duty:read', 'Reports', 'Report: Customs Duty', 'View and export Customs Duty & Tax report'),
  ('report:shipment_status:read', 'Reports', 'Report: Shipment Status', 'View and export Shipment Status tracking report'),
  ('report:cost_variance:read', 'Reports', 'Report: Cost Variance', 'View and export Cost Variance report'),
  ('report:supplier_performance:read', 'Reports', 'Report: Supplier Performance', 'View and export Supplier Performance report'),
  ('users:read', 'Administration', 'View Users', 'View system user directory and assigned roles'),
  ('users:write', 'Administration', 'Manage Users', 'Create users, assign roles, reset passwords, and deactivate users'),
  ('roles:read', 'Administration', 'View Permission Catalog & Roles', 'View roles and inspect the permission catalog'),
  ('roles:write', 'Administration', 'Manage Roles & Permissions', 'Create custom roles and assign or revoke permissions'),
  ('settings:read', 'Administration', 'View System Settings', 'View system thresholds, prefixes, and cost categories'),
  ('settings:write', 'Administration', 'Manage System Settings', 'Edit system policy settings and cost categories'),
  ('audit:read', 'Administration', 'View Audit Logs', 'Inspect immutable system audit trail records'),
  ('admin:all', 'Administration', 'Full System Administrator (Superuser)', 'Unrestricted access to all system modules, approvals, and administration')
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  label = EXCLUDED.label,
  description = EXCLUDED.description;
--> statement-breakpoint

INSERT INTO public.role_permissions (role_code, permission_code)
VALUES
  ('finance_manager', 'audit:read'),
  ('auditor', 'roles:read')
ON CONFLICT DO NOTHING;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'role'
      AND udt_name = 'role_enum'
  ) THEN
    ALTER TABLE public.users ALTER COLUMN role DROP DEFAULT;
    ALTER TABLE public.users ALTER COLUMN role TYPE varchar(50) USING role::text;
    ALTER TABLE public.users ALTER COLUMN role SET DEFAULT 'procurement_officer';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'po_approvals'
      AND column_name = 'required_role'
      AND udt_name = 'role_enum'
  ) THEN
    ALTER TABLE public.po_approvals ALTER COLUMN required_role TYPE varchar(50) USING required_role::text;
  END IF;
END $$;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_role_code'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT fk_users_role_code
      FOREIGN KEY (role) REFERENCES public.roles(code) ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_po_approvals_required_role'
  ) THEN
    ALTER TABLE public.po_approvals
      ADD CONSTRAINT fk_po_approvals_required_role
      FOREIGN KEY (required_role) REFERENCES public.roles(code) ON UPDATE CASCADE;
  END IF;
END $$;
--> statement-breakpoint

DROP TYPE IF EXISTS public.role_enum;
