import { describe, expect, it } from 'vitest';
import { composite, fromOklch, hex, mix, parseCssColor, parseHex, toHex, toOklch } from '../../src/utils/color';

describe('parseCssColor', () => {
  it.each([
    ['rgb(255, 0, 128)', '#ff0080', 1],
    ['rgba(0, 0, 0, 0.5)', '#000000', 0.5],
    ['rgb(10 20 30 / 50%)', '#0a141e', 0.5],
    ['color(srgb 1 0.5 0)', '#ff8000', 1],
    ['oklch(1 0 0)', '#ffffff', 1],
    ['lab(100 0 0)', '#ffffff', 1],
    ['#abc', '#aabbcc', 1],
  ])('reads %s', (css, expected, alpha) => {
    const color = parseCssColor(css)!;
    expect(toHex(color)).toBe(expected);
    expect(color.a).toBeCloseTo(alpha, 2);
  });

  it('reads the oklch() value of a known colour', () => {
    // Tailwind blue-600, documented as #155dfc
    const { r, g, b } = parseCssColor('oklch(0.546 0.245 262.881)')!;
    expect(r * 255).toBeCloseTo(0x15, -1);
    expect(g * 255).toBeCloseTo(0x5d, -1);
    expect(b * 255).toBeCloseTo(0xfc, -1);
  });

  it.each(['', 'none', 'url(x)', 'rgb(a, b, c)', 'color(xyz 1 1 1)'])('rejects %j', (css) => {
    expect(parseCssColor(css)).toBeNull();
  });
});

describe('conversion', () => {
  it('round-trips through OKLCH', () => {
    for (const value of ['#6b4fbb', '#0b2230', '#ff0000', '#808080', '#fffffe']) {
      expect(toHex(fromOklch(toOklch(hex(value))))).toBe(value);
    }
  });

  it('keeps out-of-gamut colours displayable', () => {
    const c = fromOklch({ l: 0.7, c: 0.5, h: 150 });
    for (const v of [c.r, c.g, c.b]) expect(v >= 0 && v <= 1).toBe(true);
  });

  it('composites and mixes', () => {
    expect(toHex(composite({ ...hex('#000000'), a: 0.5 }, hex('#ffffff')))).toBe('#808080');
    expect(toHex(mix(hex('#123456'), hex('#abcdef'), 0))).toBe('#123456');
    expect(toHex(mix(hex('#123456'), hex('#abcdef'), 1))).toBe('#abcdef');
  });

  it('rejects malformed hex', () => {
    for (const bad of ['#12', '#ggg', 'red', '#12345', '']) expect(parseHex(bad)).toBeNull();
  });
});
