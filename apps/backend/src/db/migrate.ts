/**
 * Applies pending SQL migrations. Works in the production image (uses only
 * runtime dependencies, unlike drizzle-kit):  node dist/src/db/migrate.js
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { resolveConnectionString } from './connection-string';
import { pgSsl } from './ssl';

async function main() {
  const ssl = pgSsl();
  const pool = new Pool({
    connectionString: resolveConnectionString(),
    ...(ssl ? { ssl } : {}),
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
