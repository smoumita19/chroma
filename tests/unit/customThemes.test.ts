import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../src/engine/contrastEngine';
import { DEFAULT_SETTINGS, sanitizeSettings, withCustomTheme, withoutCustomTheme } from '../../src/storage/settings';
import { editDraft, isChanged } from '../../src/studio/drafts';
import { describeImport } from '../../src/studio/themeFiles';
import { BUILTIN_THEMES } from '../../src/themes/builtin';
import {
  cleanName, copyTheme, exportThemes, importThemes, matchPalette, MAX_CUSTOM_THEMES, MAX_IMPORT_BYTES, normalizeHex, uniqueName,
} from '../../src/themes/customThemes';
import { checkReadability, readablePalette } from '../../src/themes/readability';
import type { Theme, ThemePalette } from '../../src/types/theme';
import { hex } from '../../src/utils/color';
import { randomPalettes } from '../randomPalettes';

const lavender = BUILTIN_THEMES[0]!;
const make = (name: string): Theme => ({ ...copyTheme(lavender, []), name });
const file = (themes: unknown, extra = {}) => JSON.stringify({ format: 'chroma-themes', version: 1, themes, ...extra });

describe('input cleaning', () => {
  it.each([['#ABC', '#aabbcc'], [' 6b4fbb ', '#6b4fbb'], ['#12345678', null], ['red', null], ['#12', null], [5, null], ['url(x)', null]])(
    'normalizeHex(%j) = %j', (input, output) => expect(normalizeHex(input)).toBe(output),
  );

  it('cleans names', () => {
    expect(cleanName('  Sun\n\tset‮ \u0000 ')).toBe('Sun set');
    expect([...cleanName('🌅'.repeat(99))]).toHaveLength(40);
    expect(cleanName({})).toBe('');
  });

  it('makes names unique within the length limit', () => {
    expect(uniqueName('Sea', [make('sea'), make('Sea 2')])).toBe('Sea 3');
    expect([...uniqueName('x'.repeat(40), [make('x'.repeat(40))])]).toHaveLength(40);
  });
});

describe('import and export', () => {
  it('round-trips themes under new ids', () => {
    const themes = [make('One'), { ...make('Two'), basedOn: undefined }];
    const { themes: read, invalid } = importThemes(exportThemes(themes), []);
    expect(invalid).toBe(0);
    expect(read.map((t) => [t.name, t.palette, t.basedOn])).toEqual(themes.map((t) => [t.name, t.palette, t.basedOn]));
    expect(read[0]!.id).not.toBe(themes[0]!.id);
  });

  it('skips broken entries and keeps the rest', () => {
    const { palette } = lavender;
    const result = importThemes(file([
      { name: 'Good', palette, id: 'lavender', extra: '<script>', basedOn: 'evil' },
      { name: '', palette },
      { name: 'Missing', palette: { background: '#fff' } },
      { name: 'Injection', palette: { ...palette, text: 'red;}*{display:none' } },
      { name: 'Prototype', palette: Object.create(palette) as ThemePalette },
      null, 7, 'x', [],
    ]), []);
    expect(result.invalid).toBe(8);
    expect(result.themes).toHaveLength(1);
    expect(Object.keys(result.themes[0]!).sort()).toEqual(['id', 'name', 'palette']);
    expect(result.themes[0]!.id).toMatch(/^custom-/);
  });

  it('reports duplicates and the limit', () => {
    const full = Array.from({ length: MAX_CUSTOM_THEMES - 1 }, (_, i) => make(`T${i}`));
    const result = importThemes(exportThemes([full[0]!, make('A'), make('B')]), full);
    expect(result).toMatchObject({ duplicates: 1, overLimit: 1 });
    expect(describeImport(result)).toBe(
      'Imported 1 theme. You already have 1 theme. Skipped 1 theme: CHROMA holds up to 100.',
    );
  });

  it.each([
    ['nonsense', /not valid JSON/],
    ['null', /not a CHROMA theme file/],
    ['{"themes":[]}', /not a CHROMA theme file/],
    [file([], { version: 2 }), /newer version/],
    [' '.repeat(MAX_IMPORT_BYTES + 1), /too large/],
  ])('rejects a bad file', (json, message) => expect(() => importThemes(json, [])).toThrow(message));
});

describe('settings with custom themes', () => {
  const mine = make('Mine');
  const base = withCustomTheme({ ...DEFAULT_SETTINGS, globalThemeId: mine.id, sites: { 'a.com': mine.id, 'b.com': 'rose' } }, mine);

  it('keeps choices that point to a custom theme', () => {
    expect(sanitizeSettings(JSON.parse(JSON.stringify(base)))).toEqual(base);
  });

  it('reads settings saved by version 0.1', () => {
    const { customThemes: _none, ...old } = { ...DEFAULT_SETTINGS, globalThemeId: 'rose' };
    expect(sanitizeSettings(old)).toEqual({ ...DEFAULT_SETTINGS, globalThemeId: 'rose' });
  });

  it('cannot replace a built-in theme', () => {
    const dirty = { ...DEFAULT_SETTINGS, customThemes: [{ ...mine, id: 'lavender' }, mine, mine] };
    expect(sanitizeSettings(dirty).customThemes).toEqual([mine]);
  });

  it('replaces in place and cleans up after deletion', () => {
    expect(withCustomTheme(base, { ...mine, name: 'New' }).customThemes).toEqual([{ ...mine, name: 'New' }]);
    expect(withoutCustomTheme(base, mine.id)).toEqual({ ...DEFAULT_SETTINGS, sites: { 'b.com': 'rose' } });
  });
});

describe('drafts', () => {
  it('disappear when a change is undone by hand', () => {
    const mine = make('Mine');
    const palette = { ...mine.palette, text: '#000000' };
    const drafts = editDraft({}, mine, { palette });
    expect(isChanged(mine, drafts[mine.id])).toBe(true);
    expect(editDraft(drafts, mine, { palette: mine.palette })).toEqual({});
    expect(isChanged(mine, { name: 'Mine ', palette: mine.palette })).toBe(false);
  });
});

describe('readability', () => {
  it('passes every built-in theme', () => {
    for (const { id, palette } of BUILTIN_THEMES) {
      expect(checkReadability(palette).filter((c) => !c.passes), id).toEqual([]);
      expect(readablePalette(palette), id).toBe(palette);
    }
  });

  it('matches the other colours to a background and text', () => {
    for (const [background, text] of [['#1d1b2e', '#ffd700'], ['#000000', '#ffffff'], ['#ff9ecb', '#3a0a5c'], ['#ffffff', '#111111']] as const) {
      const matched = matchPalette({ ...lavender.palette, background, text });
      expect(matched).toMatchObject({ background, text });
      expect(checkReadability(matched).filter((c) => !c.passes), background).toEqual([]);
      expect(contrastRatio(hex(matched.card), hex(background)), background).toBeLessThan(2.2);
      expect(matchPalette(matched)).toEqual(matched);
    }
  });

  it('suggests colours that really work, or none', () => {
    for (const palette of randomPalettes(400)) {
      for (const { suggestion } of checkReadability(palette)) {
        if (!suggestion) continue;
        for (const key of ['background', 'surface', 'sidebar', 'card'] as const) {
          expect(contrastRatio(hex(suggestion), hex(palette[key]))).toBeGreaterThanOrEqual(4.49);
        }
      }
    }
  });

  it('keeps CHROMA’s own windows usable with any palette', () => {
    for (const palette of randomPalettes(400)) {
      for (const check of checkReadability(readablePalette(palette))) {
        expect(check.ratio, JSON.stringify(palette)).toBeGreaterThanOrEqual(4.49);
      }
    }
  });
});
