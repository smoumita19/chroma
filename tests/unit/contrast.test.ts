import { describe, expect, it } from 'vitest';
import { contrastRatio, ensureContrast } from '../../src/engine/contrastEngine';
import { uiVariables } from '../../src/components/uiTheme';
import { BUILTIN_THEMES } from '../../src/themes/builtin';
import { hex, toOklch } from '../../src/utils/color';

describe('contrast', () => {
  it('matches WCAG reference values', () => {
    expect(contrastRatio(hex('#000'), hex('#fff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(hex('#777777'), hex('#ffffff'))).toBeCloseTo(4.48, 2);
  });

  it('leaves readable colours alone', () => {
    expect(ensureContrast(hex('#222222'), hex('#ffffff'), 4.5)).toEqual(hex('#222222'));
  });

  it('reaches 4.5:1 for any pair', () => {
    const steps = [0, 0.25, 0.5, 0.75, 1];
    const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => ({ r, g, b, a: 1 }))));
    for (const fg of colors) {
      for (const bg of colors) {
        expect(contrastRatio(ensureContrast(fg, bg, 4.5), bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the hue when adjusting', () => {
    const red = toOklch(hex('#d1242f'));
    const fixed = toOklch(ensureContrast(hex('#d1242f'), hex('#0f1424'), 4.5));
    expect(Math.abs(fixed.h - red.h)).toBeLessThan(6);
  });
});

describe.each(BUILTIN_THEMES)('$name palette', ({ palette }) => {
  const surfaces = ['background', 'surface', 'sidebar', 'card'] as const;

  it('has readable text and links on every surface', () => {
    for (const surface of surfaces) {
      for (const fg of ['text', 'textMuted', 'link'] as const) {
        const ratio = contrastRatio(hex(palette[fg]), hex(palette[surface]));
        expect(ratio, `${fg} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('has readable button labels in the extension itself', () => {
    const vars = uiVariables(palette) as Record<string, string>;
    expect(contrastRatio(hex(vars['--on-button']!), hex(palette.button))).toBeGreaterThanOrEqual(4.5);
  });
});
