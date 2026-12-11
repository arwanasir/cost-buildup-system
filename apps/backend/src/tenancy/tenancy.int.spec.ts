/**
 * Proves row-level security isolates tenants. Needs a real Postgres
 * (superuser URL in TEST_DATABASE_URL); skipped when it is not set.
 *   docker run -d -e POSTGRES_PASSWORD=pw -p 55432:5432 postgres:16-alpine
 *   TEST_DATABASE_URL=postgres://postgres:pw@localhost:55432/postgres npx jest tenancy.int
 */
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { assertRlsEnforced, runInTenant, tenantAwareDb } from './tenant-db';

const adminUrl = process.env.TEST_DATABASE_URL;
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const d = adminUrl ? describe : describe.skip;
jest.setTimeout(60000);

d('tenant isolation (RLS)', () => {
  let admin: Pool;
  let appPool: Pool;
  let db: any;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    await admin.query('drop table if exists probe');
    await admin.query('drop role if exists tenant_app');
    await admin.query(
      `create role tenant_app login password 'apppw' nosuperuser nobypassrls`,
    );
    await admin.query(`create table probe (
      id serial primary key,
      tenant_id uuid not null default current_setting('app.tenant_id')::uuid,
      name text not null, unique (tenant_id, name))`);
    await admin.query('alter table probe enable row level security');
    await admin.query('alter table probe force row level security');
    await admin.query(`create policy iso on probe
      using (tenant_id = current_setting('app.tenant_id', true)::uuid)
      with check (tenant_id = current_setting('app.tenant_id', true)::uuid)`);
    await admin.query(
      'grant select, insert, update, delete on probe to tenant_app',
    );
    await admin.query(
      'grant usage on all sequences in schema public to tenant_app',
    );
    const u = new URL(adminUrl as string);
    u.username = 'tenant_app';
    u.password = 'apppw';
    appPool = new Pool({ connectionString: u.toString() });
    db = tenantAwareDb(drizzle(appPool));
  });

  afterAll(async () => {
    await appPool?.end();
    if (admin) {
      await admin.query('drop table if exists probe');
      await admin.query('drop role if exists tenant_app');
      await admin.end();
    }
  });

  const names = () =>
    db
      .execute(sql`select name from probe order by name`)
      .then((r: any) => r.rows.map((x: any) => x.name));

  it('app role is accepted by the startup check; superuser is refused', async () => {
    await expect(assertRlsEnforced(db)).resolves.toBeUndefined();
    await expect(assertRlsEnforced(drizzle(admin))).rejects.toThrow(/bypasses/);
  });

  it('inserts fill tenant_id and each tenant sees only its own rows', async () => {
    await runInTenant(db, A, () =>
      db.execute(sql`insert into probe (name) values ('a1'), ('shared')`),
    );
    await runInTenant(db, B, () =>
      db.execute(sql`insert into probe (name) values ('b1'), ('shared')`),
    );
    expect(await runInTenant(db, A, names)).toEqual(['a1', 'shared']);
    expect(await runInTenant(db, B, names)).toEqual(['b1', 'shared']);
  });

  it('a tenant cannot update, delete or insert into another tenant', async () => {
    await runInTenant(db, B, () =>
      db.execute(sql`update probe set name = name || '-x' where true`),
    );
    await runInTenant(db, B, () =>
      db.execute(sql`delete from probe where name = 'a1'`),
    );
    expect(await runInTenant(db, A, names)).toEqual(['a1', 'shared']);
    expect(await runInTenant(db, B, names)).toEqual(['b1-x', 'shared-x']);
    await expect(
      runInTenant(db, B, () =>
        db.execute(sql`insert into probe (tenant_id, name) values (${A}, 'x')`),
      ),
    ).rejects.toThrow();
  });

  it('without a tenant set the query fails instead of returning data', async () => {
    await expect(names()).rejects.toThrow(); // no tenant -> error, never data
  });

  it('concurrent requests do not leak into each other', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        runInTenant(db, i % 2 ? A : B, names),
      ),
    );
    results.forEach((r, i) =>
      expect(r).toEqual(i % 2 ? ['a1', 'shared'] : ['b1-x', 'shared-x']),
    );
  });

  it('rejects a malformed tenant id', async () => {
    await expect(
      runInTenant(db, "x'; drop table probe;--", async () => 1),
    ).rejects.toThrow(/Invalid tenant/);
  });
});
