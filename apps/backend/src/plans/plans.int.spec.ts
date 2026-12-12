/**
 * Plan limits against a real migrated database: entitlements, shipment and
 * storage limits, feature switches, renewal and automatic suspension.
 * Needs TEST_DATABASE_URL (a superuser URL); skipped when not set.
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as tables from '../db/schema/schema';
import * as relations from '../db/schema/relations';
import { tenantStorage } from '../tenancy/tenant-context';
import { PlanLimitsService } from './plan-limits.service';

const adminUrl = process.env.TEST_DATABASE_URL;
const d = adminUrl ? describe : describe.skip;
jest.setTimeout(60000);
const DEFAULT = '00000000-0000-0000-0000-000000000001';
const S = '00000000-0000-0000-0000-0000000000a1'; // starter
const BZ = '00000000-0000-0000-0000-0000000000b1'; // business
const NONE = '00000000-0000-0000-0000-0000000000c1'; // no subscription
const DB_NAME = `plans_test_${Date.now()}`;

d('plan limits', () => {
  let admin: Pool;
  let scratch: Pool;
  let svc: PlanLimitsService;

  const as = <T>(tenantId: string, fn: () => Promise<T>) =>
    tenantStorage.run({ tenantId, tx: {} }, fn);
  const q = (text: string) => scratch.query(text);
  const errorCode = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e: any) {
      return e.getResponse?.().code ?? e.message;
    }
    return null;
  };

  beforeAll(async () => {
    process.env.MULTI_TENANT = 'true';
    admin = new Pool({ connectionString: adminUrl });
    await admin.query(`create database ${DB_NAME}`);
    const u = new URL(adminUrl as string);
    u.pathname = '/' + DB_NAME;
    scratch = new Pool({ connectionString: u.toString() });
    const db = drizzle(scratch, { schema: { ...tables, ...relations } });
    await migrate(db, { migrationsFolder: 'drizzle' });
    await q(
      `insert into tenants (id, name, slug) values ('${S}','S','s'),('${BZ}','B','b'),('${NONE}','N','n')`,
    );
    await q(
      `insert into subscriptions (tenant_id, plan_code) values ('${S}','starter'),('${BZ}','business')`,
    );
    svc = new PlanLimitsService(db as any);
  });

  afterAll(async () => {
    delete process.env.MULTI_TENANT;
    await scratch?.end();
    if (admin) {
      await admin.query(`drop database if exists ${DB_NAME}`);
      await admin.end();
    }
  });

  it('the default tenant is unlimited', async () => {
    const e = await svc.getEntitlements(DEFAULT);
    expect(e.shipmentsLimit).toBeNull();
    expect(e.storageLimitBytes).toBeNull();
    await as(DEFAULT, () => svc.assertCanCreateShipment());
    await as(DEFAULT, () => svc.assertCanStore(10 ** 12));
  });

  it('reads the limits and features from the plan', async () => {
    const s = await svc.getEntitlements(S);
    expect(s.shipmentsLimit).toBe(20);
    expect(s.storageLimitBytes).toBe(5120 * 1024 * 1024);
    expect(s.auditRetentionDays).toBe(90);
    const b = await svc.getEntitlements(BZ);
    expect(b.shipmentsLimit).toBe(100);
    expect(await as(S, () => svc.hasFeature('lcAlerts'))).toBe(false);
    expect(await as(BZ, () => svc.hasFeature('lcAlerts'))).toBe(true);
    expect(
      await errorCode(as(S, () => svc.requireFeature('excelExport', 'Excel'))),
    ).toBe('PLAN_FEATURE');
  });

  it('changing the plan row changes the limit without code', async () => {
    await q(`update plans set shipments_per_year = 30 where code = 'starter'`);
    expect((await svc.getEntitlements(S)).shipmentsLimit).toBe(30);
    await q(`update plans set shipments_per_year = 20 where code = 'starter'`);
  });

  it('blocks a new shipment when the allowance is used up, and a pack lifts it', async () => {
    await q(
      `update subscriptions set overrides = '{"shipmentsPerYear": 0}' where tenant_id = '${S}'`,
    );
    expect(await errorCode(as(S, () => svc.assertCanCreateShipment()))).toBe(
      'PLAN_LIMIT_SHIPMENTS',
    );
    await svc.addShipmentPack(S, 1);
    await as(S, () => svc.assertCanCreateShipment());
    // A pack bought for an earlier year no longer counts.
    await q(
      `update subscriptions set extra_for_window = '2000-01-01' where tenant_id = '${S}'`,
    );
    expect(await errorCode(as(S, () => svc.assertCanCreateShipment()))).toBe(
      'PLAN_LIMIT_SHIPMENTS',
    );
    await q(
      `update subscriptions set overrides = '{}' where tenant_id = '${S}'`,
    );
  });

  it('blocks an upload over the storage limit', async () => {
    await q(
      `update subscriptions set overrides = '{"storageMb": 0}' where tenant_id = '${S}'`,
    );
    expect(await errorCode(as(S, () => svc.assertCanStore(1)))).toBe(
      'PLAN_LIMIT_STORAGE',
    );
    await q(
      `update subscriptions set overrides = '{}' where tenant_id = '${S}'`,
    );
    await as(S, () => svc.assertCanStore(1024));
  });

  it('refuses a workspace with no subscription', async () => {
    expect(await errorCode(as(NONE, () => svc.assertCanCreateShipment()))).toBe(
      'NO_SUBSCRIPTION',
    );
  });

  it('suspends expired workspaces after the grace period and renewal reopens them', async () => {
    await q(
      `update subscriptions set paid_until = now() - interval '3 days' where tenant_id = '${S}'`,
    );
    await q(
      `update subscriptions set paid_until = now() - interval '30 days' where tenant_id = '${BZ}'`,
    );
    expect(await svc.suspendExpired()).toBe(1);
    const status = async (id: string) =>
      (await q(`select status from tenants where id = '${id}'`)).rows[0].status;
    expect(await status(S)).toBe('active'); // inside the grace period
    expect(await status(BZ)).toBe('suspended');
    expect(await status(DEFAULT)).toBe('active'); // never expires
    await svc.renew(BZ, 12);
    expect(await status(BZ)).toBe('active');
    const [sub] = (
      await q(
        `select paid_until > now() + interval '11 months' as ok from subscriptions where tenant_id = '${BZ}'`,
      )
    ).rows;
    expect(sub.ok).toBe(true);
  });
});
