-- FR-04.2: Phytosanitary and Quality/Inspection certificates can be attached per shipment.
ALTER TYPE "public"."shipment_document_type_enum" ADD VALUE IF NOT EXISTS 'phytosanitary';
--> statement-breakpoint
ALTER TYPE "public"."shipment_document_type_enum" ADD VALUE IF NOT EXISTS 'quality_certificate';
