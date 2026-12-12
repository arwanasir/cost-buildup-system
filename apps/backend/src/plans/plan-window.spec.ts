import { describe, expect, it } from '@jest/globals';
import { currentWindow } from './plan-window';

describe('currentWindow', () => {
  const start = new Date('2026-03-15T00:00:00Z');

  it('is the first year right after the start', () => {
    const w = currentWindow(start, new Date('2026-09-01T00:00:00Z'));
    expect(w.start.toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(w.end.toISOString()).toBe('2027-03-15T00:00:00.000Z');
  });

  it('rolls over on the anniversary, not on 1 January', () => {
    const before = currentWindow(start, new Date('2027-03-14T23:59:59Z'));
    const after = currentWindow(start, new Date('2027-03-15T00:00:00Z'));
    expect(before.start.getUTCFullYear()).toBe(2026);
    expect(after.start.toISOString()).toBe('2027-03-15T00:00:00.000Z');
    expect(after.end.toISOString()).toBe('2028-03-15T00:00:00.000Z');
  });

  it('handles several years later', () => {
    const w = currentWindow(start, new Date('2029-01-01T00:00:00Z'));
    expect(w.start.toISOString()).toBe('2028-03-15T00:00:00.000Z');
  });
});
