/**
 * Connection string for the standalone scripts (migrate, seeds). Order:
 * explicit URL variables, then the POSTGRES_* variables the app itself uses,
 * then a local development default (never in production).
 */
export function resolveConnectionString(): string {
  const explicit =
    process.env.SEED_DATABASE_URL ||
    process.env.DRIZZLE_DATABASE_URL ||
    process.env.DATABASE_URL;
  if (explicit) return explicit;

  const { POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_HOST, POSTGRES_DB } =
    process.env;
  if (POSTGRES_USER && POSTGRES_HOST && POSTGRES_DB) {
    const port = process.env.POSTGRES_PORT || '5432';
    return `postgresql://${encodeURIComponent(POSTGRES_USER)}:${encodeURIComponent(
      POSTGRES_PASSWORD ?? '',
    )}@${POSTGRES_HOST}:${port}/${POSTGRES_DB}`;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set DATABASE_URL or the POSTGRES_* variables.');
  }
  return 'postgres://cost_buildup_user:password@localhost:5432/cost_buildup_db';
}
