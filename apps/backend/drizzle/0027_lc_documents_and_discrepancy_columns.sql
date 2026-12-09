-- Columns the code already uses but no earlier migration created.
ALTER TABLE "letters_of_credit" ADD COLUMN IF NOT EXISTS "discrepancy_notes" text;--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "object_key" varchar(500);--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "file_name" varchar(255);--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "mime_type" varchar(100);--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "size_bytes" integer;--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lc_required_documents" ADD COLUMN IF NOT EXISTS "uploaded_by" uuid;
