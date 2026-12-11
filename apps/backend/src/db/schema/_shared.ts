import { sql } from 'drizzle-orm';
import { numeric, timestamp, uuid } from 'drizzle-orm/pg-core';

export const money = (name: string) =>
  numeric(name, { precision: 18, scale: 4 });

export const rate = (name: string) =>
  numeric(name, { precision: 18, scale: 6 });

export const unitCost = (name: string) =>
  numeric(name, { precision: 18, scale: 4 });

export const auditColumns = {
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { mode: 'string', withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { mode: 'string', withTimezone: true })
    .defaultNow()
    .notNull(),
};

// Owner of the row. The database fills it from the request's tenant (see
// migration 0029); services never set it. Row-level security does the filtering.
export const tenantColumn = {
  tenantId: uuid('tenant_id')
    .notNull()
    .default(
      sql`coalesce(nullif(current_setting('app.tenant_id', true), ''), '00000000-0000-0000-0000-000000000001')::uuid`,
    ),
};
