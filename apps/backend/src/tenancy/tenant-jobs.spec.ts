import { describe, expect, it, afterEach, jest } from '@jest/globals';
import { forEachTenant, InTenantScope } from './tenant-jobs';
import { tenantStorage } from './tenant-context';
import { tenantAwareDb } from './tenant-db';
import { StorageService } from '../storage/storage.service';
import { isErpEnabled } from '../erp-sync/erp-enabled';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEFAULT = '00000000-0000-0000-0000-000000000001';

function fakeDb(tenantIds: string[]) {
  const started: string[] = [];
  const db: any = {
    execute: jest.fn(async (q: any) =>
      JSON.stringify(q).includes('tenants')
        ? { rows: tenantIds.map((id) => ({ id })) }
        : { rows: [] },
    ),
    transaction: jest.fn(async (fn: any) => {
      const tx: any = {
        execute: jest.fn(async (q: any) => {
          const m = JSON.stringify(q).match(/[0-9a-f]{8}-[0-9a-f-]{27}/);
          if (m) started.push(m[0]);
          return { rows: [] };
        }),
      };
      return fn(tx);
    }),
  };
  return { db, started };
}

afterEach(() => {
  delete process.env.MULTI_TENANT;
  delete process.env.ERP_BASE_URL;
  delete process.env.ERP_API_KEY;
});

describe('forEachTenant', () => {
  it('runs once, unscoped, in single-customer mode', async () => {
    const { db } = fakeDb([A, B]);
    const job = jest.fn(async () => {});
    await forEachTenant(db, job);
    expect(job).toHaveBeenCalledTimes(1);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('runs once per active tenant, each in its own scope, and survives a failure', async () => {
    process.env.MULTI_TENANT = 'true';
    const { db, started } = fakeDb([A, B]);
    const seen: (string | undefined)[] = [];
    await forEachTenant(db, async () => {
      seen.push(tenantStorage.getStore()?.tenantId);
      if (seen.length === 1) throw new Error('boom');
    });
    expect(seen).toEqual([A, B]);
    expect(started).toEqual([A, B]);
  });
});

describe('InTenantScope', () => {
  class Listener {
    constructor(public db: any) {}
    @InTenantScope()
    async handle() {
      return tenantStorage.getStore()?.tenantId;
    }
  }

  it('runs the handler as is in single-customer mode', async () => {
    const { db } = fakeDb([]);
    expect(await new Listener(db).handle()).toBeUndefined();
  });

  it('opens a fresh scope for the tenant the event was raised in, even from inside a finished request scope', async () => {
    process.env.MULTI_TENANT = 'true';
    const { db, started } = fakeDb([]);
    const aware = tenantAwareDb(db);
    const listener = new Listener(aware);
    const result = await tenantStorage.run(
      { tenantId: A, tx: { stale: true } },
      () => listener.handle(),
    );
    expect(result).toBe(A);
    expect(started).toEqual([A]);
    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it('skips events that carry no tenant', async () => {
    process.env.MULTI_TENANT = 'true';
    const { db } = fakeDb([]);
    expect(await new Listener(db).handle()).toBeUndefined();
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('storage keys and ERP use per tenant', () => {
  const keyOf = (tenantId?: string) =>
    tenantStorage.run({ tenantId: tenantId as string, tx: {} }, () =>
      (new StorageService() as any).objectKey('docs/a.pdf'),
    );

  it('leaves keys alone in single-customer mode', () => {
    expect(keyOf(A)).toBe('docs/a.pdf');
  });

  it('prefixes other tenants, keeps the default tenant unprefixed', () => {
    process.env.MULTI_TENANT = 'true';
    expect(keyOf(A)).toBe(`tenants/${A}/docs/a.pdf`);
    expect(keyOf(B)).toBe(`tenants/${B}/docs/a.pdf`);
    expect(keyOf(DEFAULT)).toBe('docs/a.pdf');
  });

  it('refuses to store files with no tenant', () => {
    process.env.MULTI_TENANT = 'true';
    expect(() => (new StorageService() as any).objectKey('x')).toThrow();
  });

  it('only the default tenant uses the ERP', () => {
    process.env.ERP_BASE_URL = 'http://erp';
    process.env.ERP_API_KEY = 'k';
    process.env.MULTI_TENANT = 'true';
    const enabledFor = (id: string) =>
      tenantStorage.run({ tenantId: id, tx: {} }, () => isErpEnabled());
    expect(enabledFor(DEFAULT)).toBe(true);
    expect(enabledFor(A)).toBe(false);
  });
});
