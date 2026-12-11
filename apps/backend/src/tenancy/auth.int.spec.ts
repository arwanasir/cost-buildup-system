/**
 * Sign-in with tenants, on the real schema and the restricted database role:
 * login finds the right tenant, tokens carry it, suspended tenants are blocked,
 * and one tenant can never see another tenant's users.
 * Needs TEST_DATABASE_URL (superuser URL); skipped when not set.
 */
jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class {},
}));
jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: () => () => null },
  Strategy: class {},
}));

import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import * as bcrypt from 'bcrypt';
import { UnauthorizedException } from '@nestjs/common';
import * as tables from '../db/schema/schema';
import * as relations from '../db/schema/relations';
import { runInTenant, tenantAwareDb } from './tenant-db';
import { AuthService } from '../auth/auth.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { AuditService } from '../audit/audit.service';

const adminUrl = process.env.TEST_DATABASE_URL;
const d = adminUrl ? describe : describe.skip;
jest.setTimeout(60000);

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const DB_NAME = `tenancy_auth_test_${Date.now()}`;
const PASSWORD = 'Test-Password-123';

d('tenant-aware sign-in', () => {
  let admin: Pool;
  let scratch: Pool;
  let appPool: Pool;
  let db: any;
  let auth: AuthService;
  let strategy: JwtStrategy;
  const signed: any[] = [];
  const ids: Record<string, string> = {};

  const withDb = (name: string) => {
    const u = new URL(adminUrl as string);
    u.pathname = '/' + name;
    return u;
  };

  beforeAll(async () => {
    process.env.MULTI_TENANT = 'true';
    admin = new Pool({ connectionString: adminUrl });
    await admin.query('drop role if exists tenant_app3');
    await admin.query(`create database ${DB_NAME}`);
    scratch = new Pool({ connectionString: withDb(DB_NAME).toString() });
    await migrate(drizzle(scratch), { migrationsFolder: 'drizzle' });
    await scratch.query(
      `insert into tenants (id, name, slug) values ('${A}', 'A', 'a'), ('${B}', 'B', 'b')`,
    );
    const hash = await bcrypt.hash(PASSWORD, 4);
    for (const [key, tenant, email] of [
      ['a1', A, 'admin@a.test'],
      ['b1', B, 'admin@b.test'],
    ]) {
      const r = await scratch.query(
        `insert into users (tenant_id, email, full_name, role, password_hash, is_active)
         values ($1, $2, 'Admin', 'system_admin', $3, true) returning id`,
        [tenant, email, hash],
      );
      ids[key] = r.rows[0].id;
    }
    await scratch.query(
      `create role tenant_app3 login password 'pw' nosuperuser nobypassrls`,
    );
    await scratch.query(
      'grant select, insert, update, delete on all tables in schema public to tenant_app3',
    );
    await scratch.query(
      'grant usage on all sequences in schema public to tenant_app3',
    );
    const u = withDb(DB_NAME);
    u.username = 'tenant_app3';
    u.password = 'pw';
    appPool = new Pool({ connectionString: u.toString() });
    db = tenantAwareDb(
      drizzle(appPool, { schema: { ...tables, ...relations } }),
    );

    const jwt = {
      sign: (payload: any) => {
        signed.push(payload);
        return 'token';
      },
    };
    const config = { getOrThrow: () => 'secret', get: () => undefined };
    auth = new AuthService(db, jwt as any, config as any, new AuditService(db));
    strategy = new JwtStrategy(config as any, db);
  });

  afterAll(async () => {
    delete process.env.MULTI_TENANT;
    await appPool?.end();
    await scratch?.end();
    if (admin) {
      await admin.query(`drop database if exists ${DB_NAME}`);
      await admin.query('drop role if exists tenant_app3');
      await admin.end();
    }
  });

  it('login finds the user in the right tenant and the token carries it', async () => {
    const res = await auth.login(
      { email: 'admin@b.test', password: PASSWORD },
      '1.2.3.4',
    );
    expect(res.user.email).toBe('admin@b.test');
    expect(signed[signed.length - 1].tid).toBe(B);
  });

  it('unknown email and wrong password both fail', async () => {
    await expect(
      auth.login({ email: 'nobody@x.test', password: PASSWORD }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      auth.login({ email: 'admin@a.test', password: 'wrong-password-1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refresh works inside the right tenant and logout revokes', async () => {
    const res: any = await auth.login({
      email: 'admin@a.test',
      password: PASSWORD,
    });
    const again: any = await auth.refreshTokens({
      refreshToken: res.refreshToken,
    });
    expect(signed[signed.length - 1].tid).toBe(A);
    expect(again.refreshToken).not.toBe(res.refreshToken);
    await auth.logout({ refreshToken: again.refreshToken });
    await expect(
      auth.refreshTokens({ refreshToken: again.refreshToken }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('the token check accepts a matching tenant and rejects a mismatched one', async () => {
    await expect(
      strategy.validate({}, { sub: ids.a1, email: 'x', role: 'r', tid: A }),
    ).resolves.toMatchObject({ tenantId: A });
    // user of tenant A presented with tenant B's id: invisible, so rejected
    await expect(
      strategy.validate({}, { sub: ids.a1, email: 'x', role: 'r', tid: B }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('a token with no tenant, or a platform token, is rejected', async () => {
    await expect(
      strategy.validate({}, { sub: ids.a1, email: 'x', role: 'r' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      strategy.validate(
        {},
        { sub: ids.a1, email: 'x', role: 'r', typ: 'platform' },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('users are isolated: each tenant sees only its own', async () => {
    const emails = () =>
      db
        .execute(sql`select email from users order by email`)
        .then((r: any) => r.rows.map((x: any) => x.email));
    expect(await runInTenant(db, A, emails)).toEqual(['admin@a.test']);
    expect(await runInTenant(db, B, emails)).toEqual(['admin@b.test']);
    expect(await emails()).toEqual([]);
  });

  it('a suspended tenant cannot sign in and its tokens stop working', async () => {
    await scratch.query(
      `update tenants set status = 'suspended' where id = '${B}'`,
    );
    await expect(
      auth.login({ email: 'admin@b.test', password: PASSWORD }),
    ).rejects.toThrow(/not active/);
    await expect(
      strategy.validate({}, { sub: ids.b1, email: 'x', role: 'r', tid: B }),
    ).rejects.toThrow(/not active/);
    // the other tenant is unaffected
    await expect(
      auth.login({ email: 'admin@a.test', password: PASSWORD }),
    ).resolves.toBeDefined();
    await scratch.query(
      `update tenants set status = 'active' where id = '${B}'`,
    );
  });
});
