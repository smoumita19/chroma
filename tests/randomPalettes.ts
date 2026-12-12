import { PALETTE_FIELDS } from '../src/themes/customThemes';
import type { ThemePalette } from '../src/types/theme';

/** Repeatable random palettes: what a user could pick with no taste at all. */
export function randomPalettes(count: number, seed = 7): ThemePalette[] {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647);
  const color = () => `#${(next() % 0x1000000).toString(16).padStart(6, '0')}`;
  return Array.from({ length: count }, () =>
    Object.fromEntries(PALETTE_FIELDS.map(({ key }) => [key, color()])) as unknown as ThemePalette);
}

const same = (color: string): ThemePalette =>
  Object.fromEntries(PALETTE_FIELDS.map(({ key }) => [key, color])) as unknown as ThemePalette;

/** One colour for everything, and backgrounds no single text colour can serve. */
export const HOSTILE_PALETTES: Record<string, ThemePalette> = {
  'all black': same('#000000'),
  'all white': same('#ffffff'),
  'all grey': same('#777777'),
  'opposite backgrounds': { ...same('#808080'), background: '#000000', surface: '#ffffff', sidebar: '#ff0000', card: '#ffffff' },
};
