import { describe, expect, it } from 'vitest';
import { stableClassNames } from '../../src/engine/elementClassifier';
import { colorDeclarations } from '../../src/engine/mutationHandler';
import { DEFAULT_SETTINGS, resolveThemeId, sanitizeSettings, withoutSite, withTheme } from '../../src/storage/settings';
import { isRestricted, siteKey, siteOrigins } from '../../src/utils/site';

describe('resolveThemeId', () => {
  const settings = { ...DEFAULT_SETTINGS, globalThemeId: 'midnight', sites: { 'a.com': 'lavender', 'b.com': 'original' } };

  it('prefers the site, then the global theme', () => {
    expect(resolveThemeId(settings, 'a.com')).toBe('lavender');
    expect(resolveThemeId(settings, 'b.com')).toBe('original');
    expect(resolveThemeId(settings, 'c.com')).toBe('midnight');
  });

  it('is original when switched off or not a website', () => {
    expect(resolveThemeId({ ...settings, enabled: false }, 'a.com')).toBe('original');
    expect(resolveThemeId(settings, null)).toBe('original');
  });

  it('is not confused by object prototype names', () => {
    expect(resolveThemeId(settings, 'constructor')).toBe('midnight');
  });
});

describe('transitions', () => {
  it('a global pick replaces the current site’s own choice only', () => {
    const start = { ...DEFAULT_SETTINGS, sites: { 'a.com': 'rose', 'b.com': 'peach' } };
    const next = withTheme(start, 'global', 'a.com', 'nordic');
    expect(next).toMatchObject({ globalThemeId: 'nordic', sites: { 'b.com': 'peach' } });
    expect(next.sites).not.toHaveProperty('a.com');
    expect(start.sites).toHaveProperty('a.com');
  });

  it('sets and removes a site', () => {
    const set = withTheme(DEFAULT_SETTINGS, 'site', 'a.com', 'rose');
    expect(set.sites).toEqual({ 'a.com': 'rose' });
    expect(withoutSite(set, 'a.com').sites).toEqual({});
  });
});

describe('sanitizeSettings', () => {
  it.each([undefined, null, 5, 'x', [], { sites: 3 }])('falls back to defaults for %j', (bad) => {
    expect(sanitizeSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });

  it('drops unknown themes and malformed hosts', () => {
    const dirty = JSON.parse(
      '{"enabled":"yes","globalThemeId":"nope","sites":{"ok.com":"rose","<script>":"rose","x.com":"nope","__proto__":"rose","y.com":7}}',
    );
    expect(sanitizeSettings(dirty)).toEqual({ ...DEFAULT_SETTINGS, sites: { 'ok.com': 'rose' } });
  });
});

describe('site helpers', () => {
  it.each([
    ['https://www.github.com/a?b', 'github.com'],
    ['http://docs.google.com:8080/', 'docs.google.com'],
    ['chrome://settings', null],
    ['file:///x.html', null],
    ['about:blank', null],
    [undefined, null],
  ])('siteKey(%s) = %s', (url, key) => expect(siteKey(url)).toBe(key));

  it('knows pages Chrome protects', () => {
    expect(isRestricted('https://chromewebstore.google.com/detail/x')).toBe(true);
    expect(isRestricted('https://example.com')).toBe(false);
  });

  it('asks for the site only', () => {
    expect(siteOrigins('example.com')).toEqual([
      'https://example.com/*', 'http://example.com/*', 'https://www.example.com/*', 'http://www.example.com/*',
    ]);
    expect(siteOrigins('127.0.0.1')).toEqual(['https://127.0.0.1/*', 'http://127.0.0.1/*']);
  });
});

describe('stableClassNames', () => {
  it('drops conditional utilities', () => {
    expect(stableClassNames('btn aria-invalid:border-destructive [&_svg]:size-4 card').split(/\s+/)).toEqual(['btn', 'card']);
    expect(stableClassNames(null)).toBe('');
  });
});

describe('colorDeclarations', () => {
  it('ignores animation-only style changes', () => {
    expect(colorDeclarations('transform: translateX(1px); height: 3px')).toBe('');
    expect(colorDeclarations('height: 1px; color: red')).toBe(colorDeclarations('height: 2px; color: red'));
    expect(colorDeclarations('background: red')).not.toBe(colorDeclarations('background: blue'));
  });
});
