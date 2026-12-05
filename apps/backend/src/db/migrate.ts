/**
 * Applies pending SQL migrations. Works in the production image (uses only
 * runtime dependencies, unlike drizzle-kit):  node dist/src/db/migrate.js
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

function connectionString(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_HOST, POSTGRES_DB } =
    process.env;
  if (!POSTGRES_USER || !POSTGRES_HOST || !POSTGRES_DB) {
    throw new Error('Set DATABASE_URL or the POSTGRES_* variables.');
  }
  const port = process.env.POSTGRES_PORT || '5432';
  return `postgresql://${encodeURIComponent(POSTGRES_USER)}:${encodeURIComponent(
    POSTGRES_PASSWORD ?? '',
  )}@${POSTGRES_HOST}:${port}/${POSTGRES_DB}`;
}

async function main() {
  const useSsl =
    process.env.NODE_ENV === 'production' &&
    process.env.DATABASE_SSL !== 'false';
  const pool = new Pool({
    connectionString: connectionString(),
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
