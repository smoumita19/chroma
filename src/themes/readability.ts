import { CONTRAST, contrastRatio, ensureContrast } from '../engine/contrastEngine';
import type { ThemePalette } from '../types/theme';
import { hex, mix, toHex, type Rgba } from '../utils/color';

const BACKGROUNDS = ['background', 'surface', 'sidebar', 'card'] as const;
const FOREGROUNDS = ['text', 'textMuted', 'link'] as const;

export interface ReadabilityCheck {
  key: (typeof FOREGROUNDS)[number];
  /** Lowest contrast over the four backgrounds. */
  ratio: number;
  worstOn: (typeof BACKGROUNDS)[number];
  passes: boolean;
  /** Closest colour that is readable on all four; null when none exists. */
  suggestion: string | null;
}

const lowest = (fg: Rgba, backgrounds: readonly Rgba[]): number =>
  Math.min(...backgrounds.map((bg) => contrastRatio(fg, bg)));

/** Moves `fg` as little as possible until it is readable on every background. */
function readableOnAll(fg: Rgba, backgrounds: readonly Rgba[]): Rgba | null {
  for (const start of [fg, hex('#000000'), hex('#ffffff')]) {
    let color = start;
    for (let i = 0; i < backgrounds.length; i++) {
      const worst = backgrounds.reduce((a, b) => (contrastRatio(color, b) < contrastRatio(color, a) ? b : a));
      color = ensureContrast(color, worst, CONTRAST.text);
    }
    if (lowest(color, backgrounds) >= CONTRAST.text) return color;
  }
  return null;
}

/** How readable a palette is by itself, before the engine corrects anything. */
export function checkReadability(palette: ThemePalette): ReadabilityCheck[] {
  const backgrounds = BACKGROUNDS.map((key) => hex(palette[key]));
  return FOREGROUNDS.map((key) => {
    const fg = hex(palette[key]);
    const ratios = backgrounds.map((bg) => contrastRatio(fg, bg));
    const ratio = Math.min(...ratios);
    const passes = ratio >= CONTRAST.text;
    const fixed = passes ? null : readableOnAll(fg, backgrounds);
    return { key, ratio, worstOn: BACKGROUNDS[ratios.indexOf(ratio)]!, passes, suggestion: fixed && toHex(fixed) };
  });
}

/**
 * CHROMA's own windows wear the user's palette. Whatever colours were chosen, the
 * controls must stay usable, or the user could not undo a bad choice.
 */
export function readablePalette(palette: ThemePalette): ThemePalette {
  if (checkReadability(palette).every((check) => check.passes)) return palette;
  const safe = { ...palette };
  let backgrounds = BACKGROUNDS.map((key) => hex(palette[key]));
  if (FOREGROUNDS.some((key) => !readableOnAll(hex(palette[key]), backgrounds))) {
    // The backgrounds are too far apart for one text colour: pull them together.
    const base = hex(palette.background);
    for (const key of BACKGROUNDS) safe[key] = toHex(mix(base, hex(palette[key]), 0.04));
    backgrounds = BACKGROUNDS.map((key) => hex(safe[key]));
    if (FOREGROUNDS.some((key) => !readableOnAll(hex(palette[key]), backgrounds))) {
      for (const key of BACKGROUNDS) safe[key] = palette.background;
      backgrounds = [base];
    }
  }
  for (const key of FOREGROUNDS) safe[key] = toHex(readableOnAll(hex(palette[key]), backgrounds)!);
  return safe;
}
