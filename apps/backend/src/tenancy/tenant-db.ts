import { sql } from 'drizzle-orm';
import { isMultiTenant, tenantStorage } from './tenant-context';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Wraps the database handle that services inject. Inside runInTenant() every
 * call goes to that tenant's transaction; outside it, to the plain handle.
 * Existing services need no changes.
 */
const BASE_DB = Symbol('baseDb');

/** The plain handle behind a tenant-aware one, never a request's transaction. */
export function rootDb(db: any): any {
  return db?.[BASE_DB] ?? db;
}

export function tenantAwareDb<T extends object>(base: T): T {
  return new Proxy(base, {
    get(target, prop) {
      if (prop === BASE_DB) return target;
      const source = (tenantStorage.getStore()?.tx ?? target) as T;
      const value = Reflect.get(source, prop, source);
      return typeof value === 'function' ? value.bind(source) : value;
    },
  });
}

/**
 * Runs `fn` inside a transaction whose Postgres setting app.tenant_id is the
 * tenant, so row-level security shows only that tenant's rows.
 */
export async function runInTenant<T>(
  db: any,
  tenantId: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!UUID.test(tenantId)) {
    throw new Error('Invalid tenant id.');
  }
  return db.transaction(async (tx: any) => {
    await tx.execute(
      sql`select set_config('app.tenant_id', ${tenantId}, true)`,
    );
    return tenantStorage.run({ tenantId, tx }, fn);
  });
}

/**
 * Row-level security is skipped for superusers and BYPASSRLS roles. Refuse to
 * run multi-tenant on such a connection, because isolation would be silent off.
 */
export async function assertRlsEnforced(db: any): Promise<void> {
  const res = await db.execute(
    sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
  );
  const row = (res.rows ?? res)[0];
  if (!row || row.rolsuper || row.rolbypassrls) {
    throw new Error(
      'MULTI_TENANT is on but the database role bypasses row-level security. ' +
        'Connect the app with a dedicated role that is not a superuser and has no BYPASSRLS.',
    );
  }
}

/**
 * Runs `fn` as the given tenant. Single-customer installations (MULTI_TENANT
 * off) just run it. If already inside that tenant's scope it reuses it; being
 * inside a different tenant's scope is a bug and throws.
 */
export async function withTenantScope<T>(
  db: any,
  tenantId: string | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  if (!isMultiTenant()) return fn();
  if (!tenantId) throw new Error('A tenant is required.');
  const current = tenantStorage.getStore();
  if (current) {
    if (current.tenantId !== tenantId) {
      throw new Error('Cannot switch tenant inside a tenant scope.');
    }
    return fn();
  }
  return runInTenant(db, tenantId, fn);
}
