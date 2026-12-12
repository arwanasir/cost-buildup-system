/**
 * Provisioning against a real migrated database, connected as the restricted
 * app role (so row-level security is in force): creating a workspace, its
 * starting data and first administrator, retries, conflicts and rollback.
 * Needs TEST_DATABASE_URL (a superuser URL); skipped when not set.
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as tables from '../db/schema/schema';
import * as relations from '../db/schema/relations';
import { tenantAwareDb } from '../tenancy/tenant-db';
import { PlanLimitsService } from '../plans/plan-limits.service';
import { ProvisioningService } from './provisioning.service';
import {
  DEFAULT_POLICY_SETTINGS,
  INITIAL_COST_CATEGORIES,
} from '../db/seed/tenant-defaults';

const adminUrl = process.env.TEST_DATABASE_URL;
const d = adminUrl ? describe : describe.skip;
jest.setTimeout(90000);
const DB_NAME = `prov_test_${Date.now()}`;

d('provisioning', () => {
  let admin: Pool;
  let scratch: Pool;
  let appPool: Pool;
  let svc: ProvisioningService;
  const sent: { to: string; text: string }[] = [];

  const q = (text: string) => scratch.query(text);
  const input = (over: Record<string, any> = {}) => ({
    companyName: 'Acme Trading',
    slug: 'acme',
    adminEmail: 'Owner@Acme.test',
    adminName: 'Owner One',
    planCode: 'starter',
    months: 12,
    orderRef: 'ORDER-1',
    ...over,
  });

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    admin = new Pool({ connectionString: adminUrl });
    await admin.query('drop role if exists tenant_app4');
    await admin.query(`create database ${DB_NAME}`);
    const u = new URL(adminUrl as string);
    u.pathname = '/' + DB_NAME;
    scratch = new Pool({ connectionString: u.toString() });
    await migrate(drizzle(scratch), { migrationsFolder: 'drizzle' });
    await q(
      `create role tenant_app4 login password 'pw' nosuperuser nobypassrls`,
    );
    await q(
      'grant select, insert, update, delete on all tables in schema public to tenant_app4',
    );
    await q('grant usage on all sequences in schema public to tenant_app4');
    await q('grant execute on all functions in schema public to tenant_app4');
    const au = new URL(u.toString());
    au.username = 'tenant_app4';
    au.password = 'pw';
    appPool = new Pool({ connectionString: au.toString() });
    const db = tenantAwareDb(
      drizzle(appPool, { schema: { ...tables, ...relations } }),
    );
    svc = new ProvisioningService(
      db,
      new PlanLimitsService(db),
      {
        sendTo: async (to: string, _s: string, text: string) => {
          sent.push({ to, text });
          return true;
        },
      } as any,
      { get: () => 'https://app.example' } as any,
    );
  });

  afterAll(async () => {
    await appPool?.end();
    await scratch?.end();
    if (admin) {
      await admin.query(`drop database if exists ${DB_NAME}`);
      await admin.query('drop role if exists tenant_app4');
      await admin.end();
    }
  });

  it('checks workspace addresses', async () => {
    expect((await svc.checkSlug('Acme')).available).toBe(true);
    expect((await svc.checkSlug('ab')).available).toBe(false);
    expect((await svc.checkSlug('has space')).available).toBe(false);
    expect((await svc.checkSlug('-bad-')).available).toBe(false);
    expect((await svc.checkSlug('admin')).reason).toMatch(/reserved/);
    expect((await svc.checkSlug('default')).available).toBe(false);
  });

  it('creates the workspace, its starting data and the first administrator', async () => {
    const r: any = await svc.provision(input());
    expect(r.alreadyProvisioned).toBe(false);
    expect(r.slug).toBe('acme');
    expect(r.plan).toBe('starter');
    expect(r.emailSent).toBe(true);
    expect(r.shipmentsLimit).toBe(20);

    const id = r.tenantId;
    const count = async (table: string) =>
      Number(
        (await q(`select count(*) from ${table} where tenant_id = '${id}'`))
          .rows[0].count,
      );
    expect(await count('cost_categories')).toBe(INITIAL_COST_CATEGORIES.length);
    expect(await count('policy_settings')).toBe(DEFAULT_POLICY_SETTINGS.length);
    const users = (
      await q(
        `select email, role, tenant_id from users where tenant_id = '${id}'`,
      )
    ).rows;
    expect(users).toHaveLength(1);
    expect(users[0].email).toBe('owner@acme.test');
    expect(users[0].role).toBe('system_admin');

    // The email carries a working activation link for that tenant.
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('owner@acme.test');
    const token = sent[0].text.match(/token=([0-9a-f]{64})/)![1];
    expect(token).toBe(r._devActivationToken);
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(token).digest('hex');
    const resolved = await q(
      `select * from auth_resolve_tenant_by_reset_hash('${hash}')`,
    );
    expect(resolved.rows[0].tenant_id).toBe(id);
  });

  it('returns the same workspace for a retried order and sends nothing again', async () => {
    const before = sent.length;
    const r: any = await svc.provision(input());
    expect(r.alreadyProvisioned).toBe(true);
    expect(sent).toHaveLength(before);
    expect(
      Number((await q('select count(*) from tenants')).rows[0].count),
    ).toBe(2); // default + acme
  });

  it('refuses a taken address or email and leaves nothing behind', async () => {
    await expect(
      svc.provision(input({ orderRef: 'ORDER-2', adminEmail: 'x@y.test' })),
    ).rejects.toThrow(/address is already taken/);
    await expect(
      svc.provision(input({ orderRef: 'ORDER-3', slug: 'other' })),
    ).rejects.toThrow(/email address already has a workspace/);
    expect(
      (await q(`select 1 from tenants where slug = 'other'`)).rowCount,
    ).toBe(0);
    await expect(
      svc.provision(
        input({ orderRef: 'O4', slug: 'admin', adminEmail: 'z@z.test' }),
      ),
    ).rejects.toThrow(/reserved/);
    await expect(
      svc.provision(
        input({
          orderRef: 'O5',
          slug: 'ok-one',
          planCode: 'nope',
          adminEmail: 'q@q.test',
        }),
      ),
    ).rejects.toThrow(/Unknown plan/);
  });

  it('renews, changes plan, adds a pack and suspends or reactivates', async () => {
    const renewed: any = await svc.renew('acme', 6);
    expect(new Date(renewed.paidUntil).getTime()).toBeGreaterThan(
      Date.now() + 17 * 30 * 86_400_000,
    );
    expect(
      ((await svc.changePlan('acme', 'business')) as any).shipmentsLimit,
    ).toBe(100);
    expect(
      ((await svc.addShipmentPack('acme', 10)) as any).shipmentsLimit,
    ).toBe(110);
    expect(((await svc.setStatus('acme', 'suspended')) as any).status).toBe(
      'suspended',
    );
    expect(((await svc.setStatus('acme', 'active')) as any).status).toBe(
      'active',
    );
    await expect(svc.get('missing')).rejects.toThrow(/not found/);
  });

  it('resends the activation link only while the owner has not activated', async () => {
    const r: any = await svc.resendActivation('acme');
    expect(r.emailSent).toBe(true);
    await q(
      `update users set reset_token_hash = null where email = 'owner@acme.test'`,
    );
    await expect(svc.resendActivation('acme')).rejects.toThrow(
      /already activated/,
    );
  });
});
