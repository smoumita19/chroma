/** Colour parsing and conversion. All channels are 0..1 unless noted. */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Perceptual colour: lightness 0..1, chroma 0..~0.37, hue in degrees. */
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function oklabToLinearRgb(l: number, a: number, b: number): [number, number, number] {
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

function rgbToOklab({ r, g, b }: Rgba): [number, number, number] {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function toOklch(color: Rgba): Oklch {
  const [l, a, b] = rgbToOklab(color);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  return { l, c: Math.hypot(a, b), h: (hue + 360) % 360 };
}

/** Converts OKLCH to sRGB, lowering chroma until the colour is displayable. */
export function fromOklch({ l, c, h }: Oklch, alpha = 1): Rgba {
  const rad = (h * Math.PI) / 180;
  const at = (chroma: number) => oklabToLinearRgb(l, chroma * Math.cos(rad), chroma * Math.sin(rad));
  const fits = (rgb: number[]) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

  let linear = at(c);
  if (!fits(linear)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (fits(at(mid))) lo = mid;
      else hi = mid;
    }
    linear = at(lo);
  }
  const [r, g, b] = linear.map((v) => clamp01(toGamma(Math.max(0, v)))) as [number, number, number];
  return { r, g, b, a: alpha };
}

export function parseHex(input: string): Rgba | null {
  const match = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(input.trim());
  if (!match) return null;
  let hex = match[1]!;
  if (hex.length <= 4) hex = [...hex].map((ch) => ch + ch).join('');
  const channel = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return { r: channel(0), g: channel(2), b: channel(4), a: hex.length === 8 ? channel(6) : 1 };
}

/** Parses a hex colour that is known to be valid (theme constants). */
export function hex(input: string): Rgba {
  const color = parseHex(input);
  if (!color) throw new Error(`Invalid hex colour: ${input}`);
  return color;
}

function labToRgb(l: number, a: number, b: number, alpha: number): Rgba {
  // CIE Lab (D50) -> XYZ D50 -> linear sRGB (Bradford-adapted matrix).
  const fy = (l + 16) / 116;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const x = inv(fy + a / 500) * 0.96422;
  const y = inv(fy);
  const z = inv(fy - b / 200) * 0.82521;
  const rgb = [
    3.1341359 * x - 1.6173864 * y - 0.4906619 * z,
    -0.9787955 * x + 1.9162543 * y + 0.0334427 * z,
    0.0719554 * x - 0.2289768 * y + 1.4053861 * z,
  ].map((v) => clamp01(toGamma(Math.max(0, v)))) as [number, number, number];
  return { r: rgb[0], g: rgb[1], b: rgb[2], a: alpha };
}

const cache = new Map<string, Rgba | null>();
const CACHE_LIMIT = 4000;

/**
 * Parses the colour strings Chrome produces for computed styles: rgb()/rgba(),
 * oklch()/oklab(), lab()/lch() and color(). Returns null for anything else.
 */
export function parseCssColor(input: string): Rgba | null {
  const hit = cache.get(input);
  if (hit !== undefined) return hit;
  if (cache.size > CACHE_LIMIT) cache.clear();
  const parsed = parseUncached(input);
  cache.set(input, parsed);
  return parsed;
}

function parseUncached(input: string): Rgba | null {
  const value = input.trim().toLowerCase();
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (value.startsWith('#')) return parseHex(value);

  const match = /^([a-z]+)a?\((.+)\)$/.exec(value);
  if (!match) return null;
  const fn = match[1]!.replace(/a$/, '');
  const tokens = match[2]!.split(/[\s,/]+/).filter(Boolean);
  const space = fn === 'color' ? tokens.shift() : undefined;

  const read = (token: string | undefined, percentOf: number): number => {
    if (token === undefined || token === 'none') return 0;
    return token.endsWith('%') ? (parseFloat(token) / 100) * percentOf : parseFloat(token);
  };
  const alpha = tokens[3] === undefined ? 1 : clamp01(read(tokens[3], 1));
  const [t0, t1, t2] = tokens;
  if ([t0, t1, t2].some((t) => t === undefined || (t !== 'none' && Number.isNaN(parseFloat(t))))) return null;

  switch (fn) {
    case 'rgb':
      return {
        r: clamp01(read(t0, 255) / 255),
        g: clamp01(read(t1, 255) / 255),
        b: clamp01(read(t2, 255) / 255),
        a: alpha,
      };
    case 'oklch':
      return fromOklch({ l: clamp01(read(t0, 1)), c: read(t1, 0.4), h: read(t2, 360) }, alpha);
    case 'oklab': {
      const a = read(t1, 0.4);
      const b = read(t2, 0.4);
      const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      return fromOklch({ l: clamp01(read(t0, 1)), c: Math.hypot(a, b), h }, alpha);
    }
    case 'lab':
      return labToRgb(read(t0, 100), read(t1, 125), read(t2, 125), alpha);
    case 'lch': {
      const c = read(t1, 150);
      const h = (read(t2, 360) * Math.PI) / 180;
      return labToRgb(read(t0, 100), c * Math.cos(h), c * Math.sin(h), alpha);
    }
    case 'color':
      // Wide-gamut spaces are close enough to sRGB for deciding where a colour belongs.
      if (space === 'srgb' || space === 'display-p3') {
        return { r: clamp01(read(t0, 1)), g: clamp01(read(t1, 1)), b: clamp01(read(t2, 1)), a: alpha };
      }
      return null;
    default:
      return null;
  }
}

export function toCss({ r, g, b, a }: Rgba): string {
  const c = (v: number) => Math.round(clamp01(v) * 255);
  return a >= 1 ? `rgb(${c(r)}, ${c(g)}, ${c(b)})` : `rgba(${c(r)}, ${c(g)}, ${c(b)}, ${+a.toFixed(3)})`;
}

export function toHex({ r, g, b }: Rgba): string {
  const c = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Draws `top` over an opaque `bottom`. */
export function composite(top: Rgba, bottom: Rgba): Rgba {
  const mixChannel = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return { r: mixChannel(top.r, bottom.r), g: mixChannel(top.g, bottom.g), b: mixChannel(top.b, bottom.b), a: 1 };
}

/** Perceptual mix of two opaque colours; t = 0 gives `from`, t = 1 gives `to`. */
export function mix(from: Rgba, to: Rgba, t: number): Rgba {
  const k = clamp01(t);
  if (k === 0) return { ...from, a: 1 };
  if (k === 1) return { ...to, a: 1 };
  const x = rgbToOklab(from);
  const y = rgbToOklab(to);
  const [r, g, b] = oklabToLinearRgb(
    x[0] + (y[0] - x[0]) * k,
    x[1] + (y[1] - x[1]) * k,
    x[2] + (y[2] - x[2]) * k,
  ).map((v) => clamp01(toGamma(Math.max(0, v)))) as [number, number, number];
  return { r, g, b, a: 1 };
}

export const withAlpha = (color: Rgba, a: number): Rgba => ({ ...color, a });
