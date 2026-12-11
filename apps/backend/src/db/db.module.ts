import {
  Global,
  Inject,
  Module,
  OnApplicationShutdown,
  OnModuleInit,
  Provider,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as tables from './schema/schema';
import * as relations from './schema/relations';
import { DRIZZLE } from './db.token';
import { pgSsl } from './ssl';
import { assertRlsEnforced, tenantAwareDb } from '../tenancy/tenant-db';
import { isMultiTenant } from '../tenancy/tenant-context';

const schema = { ...tables, ...relations };
const DATABASE_POOL = Symbol('DATABASE_POOL');

const poolProvider: Provider = {
  provide: DATABASE_POOL,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const connectionString = configService.get<string>('database.url');
    if (!connectionString) {
      throw new Error(
        'Database connection is not configured. Set DATABASE_URL or the POSTGRES_* variables.',
      );
    }
    // Encrypted DB connections are mandatory in production (see db/ssl.ts).
    const ssl = pgSsl();
    return new Pool({
      connectionString,
      ...(ssl ? { ssl } : {}),
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  },
};

const drizzleProvider: Provider = {
  provide: DRIZZLE,
  inject: [DATABASE_POOL],
  useFactory: (pool: Pool) => tenantAwareDb(drizzle(pool, { schema })),
};

@Global()
@Module({
  providers: [poolProvider, drizzleProvider],
  exports: [DRIZZLE],
})
export class DatabaseModule implements OnApplicationShutdown, OnModuleInit {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Inject(DRIZZLE) private readonly db: unknown,
  ) {}

  async onModuleInit() {
    if (isMultiTenant()) await assertRlsEnforced(this.db);
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
