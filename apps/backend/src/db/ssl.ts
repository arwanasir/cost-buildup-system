/**
 * TLS settings for Postgres connections, shared by the app, the health check,
 * the migration runner and the seeds.
 *
 * Production defaults to verified TLS. Managed hosts that use their own CA
 * (for example Supabase) need DATABASE_SSL_CA set to that CA certificate (PEM
 * text; a literal \n is accepted for line breaks). DATABASE_SSL=false is only
 * for a database on the same private network (the bundled docker-compose.prod.yml).
 * Do not put ?sslmode= in DATABASE_URL: it would override these settings.
 */
export function pgSsl(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== 'production' || env.DATABASE_SSL === 'false') {
    return undefined;
  }
  const ca = env.DATABASE_SSL_CA?.replace(/\\n/g, '\n').trim();
  return {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2' as const,
    ...(ca ? { ca } : {}),
  };
}
