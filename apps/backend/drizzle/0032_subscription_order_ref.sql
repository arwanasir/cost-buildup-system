-- The website's order reference, so a retried provisioning call (payment
-- webhooks are retried) returns the existing workspace instead of a duplicate.
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "external_ref" varchar(100);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_subscriptions_external_ref" ON "subscriptions" ("external_ref");
