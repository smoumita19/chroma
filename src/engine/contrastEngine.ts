import { fromOklch, hex, toOklch, type Rgba } from '../utils/color';

/** WCAG 2.x contrast targets. */
export const CONTRAST = { text: 4.5, large: 3, graphic: 3, subtle: 3 } as const;

const WHITE = hex('#ffffff');
const BLACK = hex('#000000');

export function luminance({ r, g, b }: Rgba): number {
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Contrast ratio of two opaque colours, 1..21. */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Rounds to the 8-bit values the browser will actually paint. */
const quantize = (c: Rgba): Rgba => ({
  r: Math.round(c.r * 255) / 255,
  g: Math.round(c.g * 255) / 255,
  b: Math.round(c.b * 255) / 255,
  a: c.a,
});

/**
 * Returns `fg` moved as little as possible in lightness so that it reaches
 * `target` against `bg`. Hue is kept. Black or white always reaches 4.5:1 on any
 * background, so targets up to 4.5 are always met.
 */
export function ensureContrast(fg: Rgba, bg: Rgba, target: number): Rgba {
  const start = quantize({ ...fg, a: 1 });
  if (contrastRatio(start, bg) >= target) return start;

  const goLighter = contrastRatio(WHITE, bg) >= contrastRatio(BLACK, bg);
  const { l, c, h } = toOklch(start);
  const at = (t: number): Rgba => {
    const lightness = goLighter ? l + (1 - l) * t : l * (1 - t);
    return quantize(fromOklch({ l: lightness, c: c * (1 - t * 0.6), h }));
  };
  if (contrastRatio(at(1), bg) < target) return goLighter ? WHITE : BLACK;

  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(at(mid), bg) >= target) hi = mid;
    else lo = mid;
  }
  return at(hi);
}

/** Picks whichever candidate is most readable on `bg`. */
export function mostReadable(bg: Rgba, candidates: readonly Rgba[]): Rgba {
  return candidates.reduce((best, c) => (contrastRatio(c, bg) > contrastRatio(best, bg) ? c : best));
}

/**
 * Text for a solid fill: prefers the theme's own colours over pure black or white.
 * On mid-tones both dark and light text can pass; light reads better on saturated fills.
 */
export function readableOn(bg: Rgba, preferred: readonly Rgba[]): Rgba {
  if (luminance(bg) < 0.4 && contrastRatio(WHITE, bg) >= CONTRAST.text) {
    const lightest = preferred.reduce((best, c) => (luminance(c) > luminance(best) ? c : best));
    return ensureContrast(lightest, bg, CONTRAST.text);
  }
  return ensureContrast(mostReadable(bg, preferred), bg, CONTRAST.text);
}

