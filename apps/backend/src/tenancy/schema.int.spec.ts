/**
 * Runs the real migrations on a scratch database, then checks the tenant
 * rules on the real tables (suppliers, numbering, defaults, policies).
 * Needs TEST_DATABASE_URL (a superuser URL); skipped when not set.
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import * as tables from '../db/schema/schema';
import * as relations from '../db/schema/relations';
import { runInTenant, tenantAwareDb } from './tenant-db';
import { NumberingService } from '../core/numbering/numbering.service';

const adminUrl = process.env.TEST_DATABASE_URL;
const d = adminUrl ? describe : describe.skip;
jest.setTimeout(60000);
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const DEFAULT = '00000000-0000-0000-0000-000000000001';
const DB_NAME = `tenancy_schema_test_${Date.now()}`;

d('tenant rules on the real schema', () => {
  let admin: Pool;
  let scratch: Pool;
  let appPool: Pool;
  let owner: any;
  let db: any;

  const withDb = (name: string) => {
    const u = new URL(adminUrl as string);
    u.pathname = '/' + name;
    return u;
  };

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    await admin.query('drop role if exists tenant_app2');
    await admin.query(`create database ${DB_NAME}`);
    scratch = new Pool({ connectionString: withDb(DB_NAME).toString() });
    owner = drizzle(scratch);
    await migrate(owner, { migrationsFolder: 'drizzle' });
    await scratch.query(
      `insert into tenants (id, name, slug) values ('${A}', 'A', 'a'), ('${B}', 'B', 'b')`,
    );
    await scratch.query(
      `create role tenant_app2 login password 'pw' nosuperuser nobypassrls`,
    );
    await scratch.query(
      'grant select, insert, update, delete on all tables in schema public to tenant_app2',
    );
    await scratch.query(
      'grant usage on all sequences in schema public to tenant_app2',
    );
    const u = withDb(DB_NAME);
    u.username = 'tenant_app2';
    u.password = 'pw';
    appPool = new Pool({ connectionString: u.toString() });
    db = tenantAwareDb(
      drizzle(appPool, { schema: { ...tables, ...relations } }),
    );
  });

  afterAll(async () => {
    await appPool?.end();
    await scratch?.end();
    if (admin) {
      await admin.query(`drop database if exists ${DB_NAME}`);
      await admin.query('drop role if exists tenant_app2');
      await admin.end();
    }
  });

  const addSupplier = (code: string) =>
    db.execute(
      sql`insert into suppliers (supplier_code, name) values (${code}, 'S')`,
    );
  const codes = () =>
    db
      .execute(sql`select supplier_code from suppliers order by 1`)
      .then((r: any) => r.rows.map((x: any) => x.supplier_code));

  it('the same business key can exist in two tenants, not twice in one', async () => {
    await runInTenant(db, A, () => addSupplier('SUP-001'));
    await runInTenant(db, B, () => addSupplier('SUP-001'));
    await expect(
      runInTenant(db, A, () => addSupplier('SUP-001')),
    ).rejects.toThrow();
  });

  it('each tenant sees only its own suppliers', async () => {
    await runInTenant(db, A, () => addSupplier('A-ONLY'));
    expect(await runInTenant(db, A, codes)).toEqual(['A-ONLY', 'SUP-001']);
    expect(await runInTenant(db, B, codes)).toEqual(['SUP-001']);
  });

  it('the restricted role sees nothing without a tenant', async () => {
    expect(await codes()).toEqual([]);
  });

  it('numbering is independent per tenant', async () => {
    const svc = new NumberingService(db);
    const next = (t: string) =>
      runInTenant(db, t, () => svc.generateNextNumber('po'));
    expect(await next(A)).toBe('PO-00001');
    expect(await next(A)).toBe('PO-00002');
    expect(await next(B)).toBe('PO-00001');
  });

  it('the owner connection (single-customer mode) uses the default tenant', async () => {
    await scratch.query(
      `insert into suppliers (supplier_code, name) values ('OWNER-1', 'S')`,
    );
    const r = await scratch.query(
      `select tenant_id from suppliers where supplier_code = 'OWNER-1'`,
    );
    expect(r.rows[0].tenant_id).toBe(DEFAULT);
  });
});
