/**
 * Applies pending SQL migrations. Works in the production image (uses only
 * runtime dependencies, unlike drizzle-kit):  node dist/src/db/migrate.js
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { resolveConnectionString } from './connection-string';

async function main() {
  const useSsl =
    process.env.NODE_ENV === 'production' &&
    process.env.DATABASE_SSL !== 'false';
  const pool = new Pool({
    connectionString: resolveConnectionString(),
    ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
  });
  try {
    await migrate(drizzle(pool), { migrationsFolder: 'drizzle' });
    console.log('Migrations are up to date.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
