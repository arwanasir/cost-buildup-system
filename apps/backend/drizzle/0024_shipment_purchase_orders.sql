-- FR-04.1: shipments can reference several POs (same supplier).
CREATE TABLE IF NOT EXISTS "shipment_purchase_orders" (
  "shipment_id" uuid NOT NULL REFERENCES "import_shipments"("id") ON DELETE CASCADE,
  "po_id" uuid NOT NULL REFERENCES "import_purchase_orders"("id") ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_shipment_purchase_orders" ON "shipment_purchase_orders" ("shipment_id", "po_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_shipment_purchase_orders_po_id" ON "shipment_purchase_orders" ("po_id");
--> statement-breakpoint
INSERT INTO "shipment_purchase_orders" ("shipment_id", "po_id")
SELECT "id", "po_id" FROM "import_shipments"
ON CONFLICT DO NOTHING;
