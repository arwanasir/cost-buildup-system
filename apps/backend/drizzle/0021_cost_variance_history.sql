CREATE TABLE IF NOT EXISTS "cost_variance_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "shipment_id" uuid NOT NULL REFERENCES "import_shipments"("id") ON DELETE RESTRICT,
  "variance_type" "variance_type_enum" NOT NULL,
  "estimated_etb" numeric(18, 4) NOT NULL,
  "actual_etb" numeric(18, 4) NOT NULL,
  "variance_etb" numeric(18, 4) NOT NULL,
  "variance_pct" numeric(18, 6) NOT NULL,
  "status" "variance_status_enum" NOT NULL,
  "event_type" varchar(24) NOT NULL,
  "actor_id" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
  "comment" text,
  "recorded_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_cost_variance_history_shipment"
  ON "cost_variance_history" ("shipment_id");
CREATE INDEX IF NOT EXISTS "idx_cost_variance_history_type"
  ON "cost_variance_history" ("variance_type");
CREATE INDEX IF NOT EXISTS "idx_cost_variance_history_recorded_at"
  ON "cost_variance_history" ("recorded_at");

CREATE OR REPLACE FUNCTION public.prevent_cost_variance_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'cost_variance_history is append-only; % is prohibited', TG_OP
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER cost_variance_history_prevent_update_delete
BEFORE UPDATE OR DELETE ON "cost_variance_history"
FOR EACH ROW
EXECUTE FUNCTION public.prevent_cost_variance_history_mutation();

CREATE TRIGGER cost_variance_history_prevent_truncate
BEFORE TRUNCATE ON "cost_variance_history"
FOR EACH STATEMENT
EXECUTE FUNCTION public.prevent_cost_variance_history_mutation();

-- Preserve the latest variance state for shipments evaluated before this
-- history table existed. Future recalculations and decisions append events.
INSERT INTO "cost_variance_history" (
  "shipment_id", "variance_type", "estimated_etb", "actual_etb",
  "variance_etb", "variance_pct", "status", "event_type", "actor_id",
  "comment", "recorded_at"
)
SELECT
  "shipment_id", "variance_type", "estimated_etb", "actual_etb",
  "variance_etb", "variance_pct", "status", 'baseline', "approver_id",
  "comment", COALESCE("decided_at", now())
FROM "cost_variances";
