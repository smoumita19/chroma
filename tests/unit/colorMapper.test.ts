import { describe, expect, it } from 'vitest';
import { ColorMapper } from '../../src/engine/colorMapper';
import { contrastRatio, luminance } from '../../src/engine/contrastEngine';
import { TokenRegistry, type SurfaceRole, type SurfaceToken, type TextRole } from '../../src/engine/tokens';
import { BUILTIN_THEMES, findTheme } from '../../src/themes/builtin';
import { HOSTILE_PALETTES, randomPalettes } from '../randomPalettes';
import { hex, parseCssColor, toHex, toOklch, type Rgba } from '../../src/utils/color';

const registry = new TokenRegistry();
const surface = (color: string | Rgba, role: SurfaceRole = 'generic', extra: Partial<SurfaceToken> = {}) =>
  registry.surface({
    color: typeof color === 'string' ? hex(color) : color,
    role, large: false, status: false, parent: null, gradient: null, ...extra,
  });
const text = (color: string, on: SurfaceToken, role: TextRole = 'text') =>
  registry.text({ color: hex(color), role, status: false, surface: on, target: 'color' });
const mapper = (theme: string, base = '#ffffff') =>
  new ColorMapper(findTheme(theme)!.palette, hex(base), parseCssColor);
const palette = (theme: string) => findTheme(theme)!.palette;
const black = (a: number): Rgba => ({ r: 0, g: 0, b: 0, a });

describe('surfaces', () => {
  it('maps the page base to the theme background, for light and dark sites', () => {
    for (const base of ['#ffffff', '#f3f2ef', '#0d1117', '#000000']) {
      expect(toHex(mapper('lavender', base).surface(surface(base)))).toBe(palette('lavender').background);
    }
  });

  it('gives sidebars, cards and inputs their own palette colours', () => {
    const m = mapper('midnight');
    expect(toHex(m.surface(surface('#f6f8fa', 'sidebar')))).toBe(palette('midnight').sidebar);
    expect(toHex(m.surface(surface('#ffffff', 'card')))).toBe(palette('midnight').card);
    expect(toHex(m.surface(surface('#ffffff', 'input')))).toBe(palette('midnight').card);
  });

  it('preserves the order of neutral greys', () => {
    for (const { id } of BUILTIN_THEMES) {
      const m = mapper(id);
      const bg = hex(palette(id).background);
      const distances = ['#ffffff', '#f4f4f4', '#dddddd', '#bbbbbb'].map((c) => contrastRatio(m.surface(surface(c)), bg));
      expect([...distances].sort((a, b) => a - b), id).toEqual(distances);
    }
  });

  it('uses the theme colour for brand buttons but keeps destructive red', () => {
    const m = mapper('sage');
    expect(toHex(m.surface(surface('#0969da', 'button')))).toBe(palette('sage').button);
    expect(toHex(m.surface(surface('#1a7f37', 'button')))).toBe(palette('sage').button);
    expect(toHex(m.surface(surface('#111111', 'button')))).toBe(palette('sage').button);
    const red = toOklch(m.surface(surface('#cf222e', 'button')));
    expect(red.h).toBeGreaterThan(10);
    expect(red.h).toBeLessThan(45);
  });

  it('keeps the hue of status tints while following the theme brightness', () => {
    const tint = mapper('midnight').surface(surface('#ffebe9'));
    expect(luminance(tint)).toBeLessThan(0.1);
    expect(tint.r).toBeGreaterThan(tint.g);
  });

  it('tones down bright status fills in dark themes', () => {
    expect(luminance(mapper('midnight').surface(surface('#b4fab4')))).toBeLessThan(0.15);
  });

  it('treats navy as a soft black', () => {
    const m = mapper('midnight');
    expect(toHex(m.text(text('#0b1a4a', surface('#ffffff')))!)).toBe(palette('midnight').text);
    expect(luminance(m.surface(surface('#00114d', 'generic', { large: true })))).toBeLessThan(0.05);
  });

  it('recolours rings but not soft shadows', () => {
    const token = registry.shadow({
      value: 'rgb(0, 0, 0) 0px 0px 0px 1px inset, rgba(0, 0, 0, 0.2) 0px 4px 12px 0px',
      surface: surface('#ffffff'),
    });
    const result = mapper('midnight').shadow(token);
    expect(result).not.toContain('rgb(0, 0, 0) 0px');
    expect(result).toContain('0px 0px 0px 1px inset, rgba(0, 0, 0, 0.2) 0px 4px 12px 0px');
  });

  it('keeps see-through hairlines see-through', () => {
    // White at 30% on what looks like a white page: really a label outline over a picture.
    const faint: Rgba = { ...hex('#ffffff'), a: 0.3 };
    const [line] = mapper('lavender').border(registry.border({ colors: [faint], surface: surface('#ffffff') }));
    expect(line!.a).toBe(0.3);
  });

  it('keeps a dark footer dark in a dark theme', () => {
    expect(luminance(mapper('midnight').surface(surface('#1b1f23')))).toBeLessThan(0.05);
  });

  it('keeps transparency, and leaves scrims and photos alone', () => {
    const m = mapper('midnight');
    expect(m.surface(surface(black(0.05))).a).toBe(0.05);
    expect(m.surface(surface(black(0.5), 'overlay'))).toEqual(black(0.5));
    expect(m.isPreserved(surface('#ffffff', 'image'))).toBe(true);
  });

  it('recolours each gradient stop and keeps the gradient itself', () => {
    const token = surface('#f0f0f0', 'generic', {
      gradient: 'linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(230, 230, 230) 100%)',
    });
    expect(mapper('midnight').gradient(token)).toMatch(/^linear-gradient\(90deg, rgb\(15, 20, 36\) 0%, rgb\((?!230).+\) 100%\)$/);
  });
});

describe('text', () => {
  it('is readable for every theme on every kind of surface', () => {
    const fgs = ['#000000', '#1f2328', '#59636e', '#767676', '#0969da', '#d1242f', '#1a7f37', '#ffffff', '#e8eaed'];
    const bgs = ['#ffffff', '#f6f8fa', '#e1e4e8', '#24292f', '#0969da', '#1a7f37', '#cf222e', '#fff8c5', '#ddf4ff', '#777777'];
    const roles: SurfaceRole[] = ['generic', 'button', 'card', 'sidebar', 'header', 'input'];
    let checked = 0;
    for (const { id } of BUILTIN_THEMES) {
      for (const base of ['#ffffff', '#0d1117']) {
        const m = mapper(id, base);
        for (const bg of bgs) {
          for (const role of roles) {
            const on = surface(bg, role);
            for (const fg of fgs) {
              for (const textRole of ['text', 'link', 'code'] as const) {
                const result = m.text(text(fg, on, textRole));
                if (!result) continue; // invisible in the original as well
                checked++;
                const ratio = contrastRatio(result, m.effective(on));
                expect(ratio, `${id} base ${base}: ${textRole} ${fg} on ${role} ${bg}`).toBeGreaterThanOrEqual(4.49);
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(20_000);
  });

  it('stays readable with any palette a user can make', () => {
    for (const custom of [...Object.values(HOSTILE_PALETTES), ...randomPalettes(150)]) {
      const m = new ColorMapper(custom, hex('#ffffff'), parseCssColor);
      for (const [bg, role] of [['#ffffff', 'generic'], ['#f6f8fa', 'sidebar'], ['#ffffff', 'card'], ['#0969da', 'button'], ['#ffebe9', 'generic'], ['#24292f', 'generic']] as const) {
        const on = surface(bg, role);
        for (const fg of ['#1f2328', '#6a737d', '#0969da', '#ffffff', '#cf222e']) {
          const result = m.text(text(fg, on));
          if (result) expect(contrastRatio(result, m.effective(on)), JSON.stringify({ custom, bg, fg })).toBeGreaterThanOrEqual(4.49);
        }
      }
    }
  });

  it('keeps the hue of the chosen text colour on every background of the theme', () => {
    const gold = '#ffd700';
    const custom = { ...palette('midnight'), text: gold, surface: '#f1f2f4', sidebar: '#f7f8f9', card: '#ffffff' };
    const m = new ColorMapper(custom, hex('#ffffff'), parseCssColor);
    for (const role of ['generic', 'card', 'sidebar', 'header'] as const) {
      const result = toOklch(m.text(text('#000000', surface('#ffffff', role)))!);
      expect(Math.abs(result.h - toOklch(hex(gold)).h), role).toBeLessThan(12);
      expect(result.c, role).toBeGreaterThan(0.08);
    }
  });

  it('separates primary, secondary and link text', () => {
    const m = mapper('lavender');
    const page = surface('#ffffff');
    const p = palette('lavender');
    expect(toHex(m.text(text('#111111', page))!)).toBe(p.text);
    expect(toHex(m.text(text('#666666', page))!)).toBe(p.textMuted);
    expect(toHex(m.text(text('#0969da', page, 'link'))!)).toBe(p.link);
  });

  it('keeps syntax highlighting hues', () => {
    const on = surface('#f6f8fa');
    const m = mapper('midnight');
    const purple = toOklch(m.text(text('#8250df', on, 'code'))!);
    expect(Math.abs(purple.h - toOklch(hex('#8250df')).h)).toBeLessThan(8);
  });

  it('keeps original text on photos and videos', () => {
    const m = mapper('midnight');
    expect(m.text(text('#ffffff', surface('#ffffff', 'image')))).toBeNull();
    expect(m.text(text('#ffffff', surface('#000000', 'media')))).toBeNull();
  });

  it('keeps coloured artwork but makes black shapes visible on dark themes', () => {
    const m = mapper('midnight');
    const page = surface('#ffffff');
    expect(m.text(text('#ff0000', page, 'artwork'))).toBeNull();
    expect(contrastRatio(m.text(text('#000000', page, 'artwork'))!, m.effective(page))).toBeGreaterThan(3);
  });
});

describe('TokenRegistry', () => {
  it('shares tokens between equal descriptions', () => {
    expect(surface('#abcdef')).toBe(surface('#abcdef'));
    expect(surface('#abcdef')).not.toBe(surface('#abcdef', 'card'));
  });
});
