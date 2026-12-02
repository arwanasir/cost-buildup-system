CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  supplier_bank_account_id uuid NOT NULL REFERENCES public.suppliers_bank_account(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  invoice_reference varchar(100) NOT NULL,
  payment_date date NOT NULL,
  amount numeric(18, 4) NOT NULL,
  currency char(3) NOT NULL,
  bank_payment_reference varchar(150) NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT chk_supplier_payments_amount_positive CHECK (amount > 0)
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier_id
  ON public.supplier_payments (supplier_id);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_supplier_payments_bank_account_id
  ON public.supplier_payments (supplier_bank_account_id);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_supplier_payments_invoice_ref
  ON public.supplier_payments (supplier_id, invoice_reference);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_supplier_payments_payment_date
  ON public.supplier_payments (payment_date);
--> statement-breakpoint

INSERT INTO public.permissions (code, module, label, description)
VALUES
  (
    'supplier_payments:read',
    'Supplier Payments',
    'View Supplier Payments',
    'View recorded supplier payment history and bank references'
  ),
  (
    'supplier_payments:write',
    'Supplier Payments',
    'Record Supplier Payments',
    'Record partial or full supplier payments against matching bank accounts'
  )
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  label = EXCLUDED.label,
  description = EXCLUDED.description;
--> statement-breakpoint

INSERT INTO public.role_permissions (role_code, permission_code)
SELECT permitted.role_code, permitted.permission_code
FROM (
  VALUES
    ('finance_officer', 'supplier_payments:read'),
    ('finance_officer', 'supplier_payments:write'),
    ('finance_manager', 'supplier_payments:read'),
    ('finance_manager', 'supplier_payments:write'),
    ('general_manager', 'supplier_payments:read'),
    ('auditor', 'supplier_payments:read')
) AS permitted(role_code, permission_code)
WHERE EXISTS (
  SELECT 1 FROM public.roles WHERE roles.code = permitted.role_code
)
ON CONFLICT DO NOTHING;
