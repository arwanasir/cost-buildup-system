/**
 * The yearly allowance runs from the subscription's start (or renewal) date,
 * not the calendar year. Returns the current year-long window containing `now`.
 */
export function currentWindow(
  startedAt: Date,
  now: Date = new Date(),
): { start: Date; end: Date } {
  const at = (years: number) =>
    new Date(
      Date.UTC(
        startedAt.getUTCFullYear() + years,
        startedAt.getUTCMonth(),
        startedAt.getUTCDate(),
        startedAt.getUTCHours(),
        startedAt.getUTCMinutes(),
        startedAt.getUTCSeconds(),
      ),
    );
  if (now < startedAt) return { start: startedAt, end: at(1) };
  let n = now.getUTCFullYear() - startedAt.getUTCFullYear();
  if (at(n) > now) n -= 1;
  return { start: at(n), end: at(n + 1) };
}
