ALTER TABLE "import_cost_entries" ADD COLUMN IF NOT EXISTS "included_in_invoice" boolean DEFAULT false NOT NULL;
