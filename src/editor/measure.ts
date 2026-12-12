import { contrastRatio } from '../engine/contrastEngine';
import type { EditableColor } from '../types/settings';
import { composite, hex, parseCssColor, toHex, type Rgba } from '../utils/color';

/** What is seen behind an element's text, or null over pictures and gradients. */
function backgroundOf(start: Element): Rgba | null {
  const layers: Rgba[] = [];
  for (let el: Element | null = start; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.backgroundImage !== 'none') return null;
    const color = parseCssColor(style.backgroundColor);
    if (color && color.a > 0) layers.push(color);
    if (color && color.a >= 1) break;
  }
  return layers.reduceRight((below, color) => composite(color, below), hex('#ffffff'));
}

export interface Appearance {
  /** Colours as they look now, as #rrggbb. */
  colors: Record<EditableColor, string>;
  hasBorder: boolean;
  /** Background is drawn by a gradient, which would hide a colour. */
  hasGradient: boolean;
  /** Null when it cannot be measured. */
  contrast: number | null;
}

export function appearanceOf(el: Element): Appearance {
  const style = getComputedStyle(el);
  const behind = backgroundOf(el);
  const opaque = (css: string) => {
    const color = parseCssColor(css);
    return color ? composite(color, behind ?? hex('#ffffff')) : hex('#ffffff');
  };
  const text = opaque(style.color);
  const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
  const side = sides.find((s) => style[`border${s}Width`] !== '0px' && style[`border${s}Style`] !== 'none');
  return {
    colors: {
      background: toHex(opaque(style.backgroundColor)),
      text: toHex(text),
      border: toHex(opaque(style[`border${side ?? 'Top'}Color`])),
    },
    hasBorder: side !== undefined,
    hasGradient: style.backgroundImage.includes('gradient(') && !style.backgroundImage.includes('url('),
    contrast: behind && el.textContent?.trim() ? contrastRatio(text, behind) : null,
  };
}
