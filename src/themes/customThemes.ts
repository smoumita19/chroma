import type { Theme, ThemePalette } from '../types/theme';
import { luminance } from '../engine/contrastEngine';
import { hex, mix, parseHex, toHex, type Rgba } from '../utils/color';
import { findTheme, isBuiltIn } from './builtin';
import { checkReadability } from './readability';

export const MAX_CUSTOM_THEMES = 100;
export const MAX_NAME_LENGTH = 40;
export const MAX_IMPORT_BYTES = 512 * 1024;

const ID = /^custom-[a-z0-9-]{1,40}$/;
const FORMAT = 'chroma-themes';

/** The ten colours in the order people meet them, with the names used in the interface. */
export const PALETTE_FIELDS: readonly { key: keyof ThemePalette; label: string }[] = [
  { key: 'background', label: 'Primary background' },
  { key: 'surface', label: 'Secondary background' },
  { key: 'sidebar', label: 'Sidebar' },
  { key: 'card', label: 'Cards' },
  { key: 'text', label: 'Primary text' },
  { key: 'textMuted', label: 'Secondary text' },
  { key: 'link', label: 'Links' },
  { key: 'button', label: 'Buttons' },
  { key: 'border', label: 'Borders' },
  { key: 'accent', label: 'Accent' },
];

/** Returns lowercase #rrggbb, or null. Transparency is not allowed in a palette. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\s*#?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.test(value)) return null;
  const color = parseHex(value);
  return color && toHex(color);
}

/** Removes control and text-direction characters, which can disguise what a name says. */
export function cleanName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const visible = value.slice(0, 1000).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...visible].slice(0, MAX_NAME_LENGTH).join('').trim();
}

function sanitizePalette(value: unknown): ThemePalette | null {
  if (typeof value !== 'object' || value === null) return null;
  const palette = {} as ThemePalette;
  for (const { key } of PALETTE_FIELDS) {
    const color = Object.hasOwn(value, key) ? normalizeHex((value as Record<string, unknown>)[key]) : null;
    if (!color) return null;
    palette[key] = color;
  }
  return palette;
}

/** Reads name, colours and origin from untrusted data; everything else is dropped. */
function sanitizeContent(value: unknown): Omit<Theme, 'id'> | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const name = cleanName(raw.name);
  const palette = sanitizePalette(raw.palette);
  if (!name || !palette) return null;
  return typeof raw.basedOn === 'string' && isBuiltIn(raw.basedOn)
    ? { name, palette, basedOn: raw.basedOn }
    : { name, palette };
}

export function sanitizeCustomThemes(value: unknown): Theme[] {
  if (!Array.isArray(value)) return [];
  const themes = new Map<string, Theme>();
  for (const item of value.slice(0, MAX_CUSTOM_THEMES)) {
    const content = sanitizeContent(item);
    const id: unknown = content && (item as Record<string, unknown>).id;
    if (content && typeof id === 'string' && ID.test(id) && !themes.has(id)) themes.set(id, { id, ...content });
  }
  return [...themes.values()];
}

export const newThemeId = (): string => `custom-${crypto.randomUUID()}`;

/** "Sunset", then "Sunset 2", "Sunset 3"... */
export function uniqueName(name: string, themes: readonly Theme[]): string {
  const taken = new Set(themes.map((t) => t.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const suffix = ` ${i}`;
    const next = [...name].slice(0, MAX_NAME_LENGTH - suffix.length).join('') + suffix;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** A saved copy of any theme, remembering which built-in theme it goes back to. */
export function copyTheme(source: Theme, custom: readonly Theme[], name = `${source.name} copy`): Theme {
  const basedOn = isBuiltIn(source.id) ? source.id : source.basedOn;
  return {
    id: newThemeId(),
    name: uniqueName(cleanName(name) || 'My theme', custom),
    palette: { ...source.palette },
    ...(basedOn ? { basedOn } : {}),
  };
}

export const baseOf = (theme: Theme): Theme | null => (theme.basedOn ? findTheme(theme.basedOn) : null);

export const samePalette = (a: ThemePalette, b: ThemePalette): boolean =>
  PALETTE_FIELDS.every(({ key }) => a[key] === b[key]);

/**
 * Derives the quieter colours from the two that matter most. Without this, a dark
 * background with cards left white gives a page that is half dark, half light.
 */
export function matchPalette(palette: ThemePalette): ThemePalette {
  const background = hex(palette.background);
  const text = hex(palette.text);
  const isDark = luminance(background) < 0.18;
  const toward = (color: Rgba, amount: number) => toHex(mix(background, color, amount));
  const next: ThemePalette = {
    ...palette,
    surface: toward(text, 0.07),
    sidebar: toward(text, 0.04),
    card: isDark ? toward(text, 0.09) : toward(hex('#ffffff'), 0.7),
    border: toward(text, 0.2),
    textMuted: toHex(mix(text, background, 0.3)),
  };
  // Secondary text and links have to be readable on the new backgrounds.
  for (const { key, suggestion } of checkReadability(next)) {
    if (key !== 'text' && suggestion) next[key] = suggestion;
  }
  return next;
}

// --- Files ------------------------------------------------------------------

export function exportThemes(themes: readonly Theme[]): string {
  const content = themes.map(({ name, palette, basedOn }) => ({ name, ...(basedOn && { basedOn }), palette }));
  return `${JSON.stringify({ format: FORMAT, version: 1, themes: content }, null, 2)}\n`;
}

export interface ImportResult {
  themes: Theme[];
  /** Entries that were not valid themes. */
  invalid: number;
  /** Entries identical to a theme the user already has. */
  duplicates: number;
  /** Valid entries left out because the collection is full. */
  overLimit: number;
}

/** Reads an exported file. Throws an Error with a message for the user if it is not one. */
export function importThemes(json: string, custom: readonly Theme[]): ImportResult {
  if (json.length > MAX_IMPORT_BYTES) throw new Error('This file is too large to be a CHROMA theme file.');
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON. Choose a file exported from CHROMA.');
  }
  const file = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  if (file.format !== FORMAT || !Array.isArray(file.themes)) {
    throw new Error('This is not a CHROMA theme file. Choose a file exported from CHROMA.');
  }
  if (file.version !== 1) throw new Error('This file comes from a newer version of CHROMA. Update CHROMA to open it.');

  const result: ImportResult = { themes: [], invalid: 0, duplicates: 0, overLimit: 0 };
  for (const item of file.themes) {
    const content = sanitizeContent(item);
    const all = [...custom, ...result.themes];
    if (!content) result.invalid++;
    else if (all.some((t) => t.name === content.name && samePalette(t.palette, content.palette))) result.duplicates++;
    else if (all.length >= MAX_CUSTOM_THEMES) result.overLimit++;
    else result.themes.push({ ...content, id: newThemeId(), name: uniqueName(content.name, all) });
  }
  return result;
}
