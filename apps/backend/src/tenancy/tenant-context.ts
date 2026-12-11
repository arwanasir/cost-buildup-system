import { AsyncLocalStorage } from 'node:async_hooks';

/** The database transaction (scoped to one tenant) the current request runs in. */
export interface TenantStore {
  tenantId: string;
  tx: object;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function currentTenantId(): string | undefined {
  return tenantStorage.getStore()?.tenantId;
}

export function isMultiTenant(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MULTI_TENANT === 'true';
}
