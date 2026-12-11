import { AsyncLocalStorage } from 'node:async_hooks';

/** The database transaction (scoped to one tenant) the current request runs in. */
export interface TenantStore {
  tenantId: string;
  tx: object;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

/** The first customer's own tenant. Its files keep their original, unprefixed keys. */
export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

export function currentTenantId(): string | undefined {
  return tenantStorage.getStore()?.tenantId;
}

export function isMultiTenant(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MULTI_TENANT === 'true';
}
