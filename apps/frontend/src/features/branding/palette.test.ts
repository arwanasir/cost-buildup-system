import { describe, it, expect, afterEach } from 'vitest';
import { applyPrimaryColor, buildPalette } from './palette';

describe('palette', () => {
  afterEach(() => applyPrimaryColor(null));

  it('uses the given colour as shade 600 and lightens/darkens around it', () => {
    const p = buildPalette('#0f766e')!;
    expect(p[600]).toBe('#0f766e');
    expect(p[50]).not.toBe(p[900]);
  });

  it('rejects things that are not a hex colour', () => {
    expect(buildPalette('red; background:url(x)')).toBeNull();
  });

  it('sets and clears the theme variables', () => {
    applyPrimaryColor('#123456');
    expect(
      document.documentElement.style.getPropertyValue('--color-teal-600'),
    ).toBe('#123456');
    applyPrimaryColor(null);
    expect(
      document.documentElement.style.getPropertyValue('--color-teal-600'),
    ).toBe('');
  });
});
