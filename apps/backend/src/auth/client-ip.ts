import { isIP } from 'net';

/**
 * The caller's IP for audit records. Behind proxies X-Forwarded-For is a list
 * ("client, proxy1, proxy2"); only a single valid address may be stored, so take
 * the first entry and fall back to the socket address when it is not an IP.
 */
export function clientIpFrom(
  forwarded: string | string[] | undefined,
  fallback: string,
): string {
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = raw?.split(',')[0]?.trim();
  return first && isIP(first) ? first : fallback;
}
