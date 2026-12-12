/** Workspace addresses that must never be handed out. */
const RESERVED = new Set([
  'www',
  'api',
  'app',
  'admin',
  'administrator',
  'platform',
  'default',
  'mail',
  'email',
  'smtp',
  'ftp',
  'support',
  'help',
  'billing',
  'status',
  'login',
  'auth',
  'signup',
  'register',
  'static',
  'assets',
  'cdn',
  'dashboard',
  'root',
  'system',
  'test',
  'demo',
  'staging',
  'dev',
  'skylink',
  'skylinkict',
]);

const FORMAT = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;

export function normalizeSlug(input: string): string {
  return (input ?? '').trim().toLowerCase();
}

/** Returns why a workspace address is not allowed, or null if it is fine. */
export function slugProblem(slug: string): string | null {
  if (!FORMAT.test(slug)) {
    return 'Use 3 to 30 lowercase letters, numbers or hyphens, starting and ending with a letter or number.';
  }
  if (slug.includes('--')) return 'Do not use two hyphens in a row.';
  if (RESERVED.has(slug)) return 'This address is reserved.';
  return null;
}
