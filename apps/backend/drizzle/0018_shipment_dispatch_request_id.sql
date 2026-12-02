ALTER TABLE "import_shipments" ADD COLUMN IF NOT EXISTS "dispatch_request_id" varchar(64);--> statement-breakpoint
ALTER TABLE "import_shipments" ADD CONSTRAINT "import_shipments_dispatch_request_id_unique" UNIQUE("dispatch_request_id");
