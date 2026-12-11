import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { currentTenantId, isMultiTenant } from './tenant-context';
import { rootDb, runInTenant } from './tenant-db';

const logger = new Logger('TenantJobs');

/**
 * Event listeners run after the request that raised the event, often once its
 * transaction has ended, so they must not reuse it. In multi-tenant mode this
 * runs the listener in a fresh transaction for the same tenant (taken from the
 * context the event was raised in). Single-customer mode runs it as is.
 */
export function InTenantScope(): MethodDecorator {
  return (_target, _key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value;
    descriptor.value = async function (this: any, ...args: any[]) {
      if (!isMultiTenant()) return original.apply(this, args);
      const tenantId = currentTenantId();
      if (!tenantId) {
        logger.error('Event handled outside a tenant; skipped.');
        return;
      }
      return runInTenant(rootDb(this.db), tenantId, () =>
        original.apply(this, args),
      );
    };
    return descriptor;
  };
}

/**
 * For scheduled jobs: runs `job` once for every active tenant, each in its own
 * transaction, so one company's failure never stops the others. Single-customer
 * mode runs it once, unscoped.
 */
export async function forEachTenant(
  db: any,
  job: () => Promise<void>,
): Promise<void> {
  if (!isMultiTenant()) {
    await job();
    return;
  }
  const base = rootDb(db);
  const res = await base.execute(
    sql`select id from tenants where status = 'active'`,
  );
  const ids: string[] = (res.rows ?? res).map((r: any) => r.id);
  for (const id of ids) {
    try {
      await runInTenant(base, id, job);
    } catch (err: any) {
      logger.error(`Scheduled job failed for tenant ${id}: ${err?.message}`);
    }
  }
}
