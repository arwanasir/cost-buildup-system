/** Turns one brand colour into the 50–900 scale the app's styles use. */

const STEPS: Record<number, number> = {
  50: 0.92,
  100: 0.82,
  200: 0.66,
  300: 0.46,
  400: 0.24,
  500: 0.1,
  600: 0,
  700: -0.14,
  800: -0.28,
  900: -0.42,
};

const parse = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const mix = (c: [number, number, number], amount: number) => {
  const target = amount >= 0 ? 255 : 0;
  const k = Math.abs(amount);
  const out = c.map((v) => Math.round(v + (target - v) * k));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

/** Shade name (50…900) → hex. The given colour is shade 600. */
export function buildPalette(hex: string): Record<number, string> | null {
  const rgb = parse(hex);
  if (!rgb) return null;
  return Object.fromEntries(
    Object.entries(STEPS).map(([shade, amount]) => [
      Number(shade),
      mix(rgb, amount),
    ]),
  );
}

const SCALES = ['teal', 'primary'];

/** Overrides the theme colours; pass null to restore the defaults. */
export function applyPrimaryColor(hex: string | null | undefined) {
  const root = document.documentElement;
  const palette = hex ? buildPalette(hex) : null;
  for (const scale of SCALES) {
    for (const shade of Object.keys(STEPS)) {
      const name = `--color-${scale}-${shade}`;
      if (palette) root.style.setProperty(name, palette[Number(shade)]);
      else root.style.removeProperty(name);
    }
  }
}
