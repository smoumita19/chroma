import type { CSSProperties } from 'react';
import { readableOn } from '../engine/contrastEngine';
import { findTheme } from '../themes/builtin';
import { readablePalette } from '../themes/readability';
import type { Theme, ThemePalette } from '../types/theme';
import { hex, toHex } from '../utils/color';

/** CHROMA's own look when no theme is selected. */
export const NEUTRAL_PALETTE: ThemePalette = {
  background: '#ffffff',
  surface: '#f1f2f4',
  sidebar: '#f7f8f9',
  card: '#ffffff',
  text: '#17191d',
  textMuted: '#5b616b',
  button: '#17191d',
  link: '#2457c5',
  border: '#d9dce1',
  accent: '#5b616b',
};

export const paletteOf = (themeId: string, custom: readonly Theme[]): ThemePalette =>
  findTheme(themeId, custom)?.palette ?? NEUTRAL_PALETTE;

/** The interface wears the palette it is about to apply, corrected where it would be unreadable. */
export function uiVariables(chosen: ThemePalette): CSSProperties {
  const palette = readablePalette(chosen);
  const onButton = readableOn(hex(palette.button), [hex(palette.card), hex(palette.text), hex(palette.background)]);
  return {
    '--bg': palette.background,
    '--surface': palette.surface,
    '--sidebar': palette.sidebar,
    '--card': palette.card,
    '--text': palette.text,
    '--muted': palette.textMuted,
    '--button': palette.button,
    '--on-button': toHex(onButton),
    '--link': palette.link,
    '--border': palette.border,
    '--accent': palette.accent,
  } as CSSProperties;
}
