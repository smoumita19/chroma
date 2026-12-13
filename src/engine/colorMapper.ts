import type { ThemePalette } from '../types/theme';
import { composite, fromOklch, hex, mix, toCss, toOklch, withAlpha, type Oklch, type Rgba } from '../utils/color';
import { CONTRAST, contrastRatio, ensureContrast, readableOn } from './contrastEngine';
import type { BorderToken, ShadowToken, SurfaceToken, TextToken } from './tokens';

type ResolvedPalette = Record<keyof ThemePalette, Rgba>;

/**
 * Greys on real sites are often slightly tinted; how tinted depends on lightness.
 * Navy in particular is used as a soft black for text and footers.
 */
export function isNeutral({ l, c, h }: Oklch): boolean {
  if (l > 0.9) return c < 0.018;
  if (l < 0.35) return c < (h > 230 && h < 300 ? 0.14 : 0.05);
  return c < 0.052;
}

/** Red through green: hues people read as error, warning or success. */
const isStatusHue = (h: number): boolean => h >= 10 && h <= 165;
const isRed = (h: number): boolean => h >= 10 && h < 45;

/** Below this contrast the original text was not visible, so our idea of its background is wrong. */
const IMPLAUSIBLE_CONTRAST = 1.15;

/** Computed box-shadow layers look like "rgb(0, 0, 0) 0px 0px 0px 1px inset". */
const SHADOW_LAYER = /([a-z]+\([^()]*\)) (-?[\d.]+px) (-?[\d.]+px) ([\d.]+px)/g;

export const COLOR_IN_CSS = /(?:rgba?|oklch|oklab|lab|lch|color)\([^()]*\)/g;

/**
 * Maps a page's original colours onto a theme palette.
 *
 * Neutral surfaces are placed on a ramp by how far they are from the page's base
 * colour, which keeps the original visual hierarchy. Brand colours become the
 * theme's button/accent colour. Status colours keep their hue.
 */
export class ColorMapper {
  private readonly p: ResolvedPalette;
  private readonly themeIsDark: boolean;
  private readonly baseIsLight: boolean;
  private readonly baseL: number;
  private readonly surfaceCache = new Map<string, Rgba>();
  private readonly effectiveCache = new Map<string, Rgba>();

  constructor(
    palette: ThemePalette,
    private readonly base: Rgba,
    private readonly parse: (css: string) => Rgba | null,
  ) {
    this.p = Object.fromEntries(
      Object.entries(palette).map(([key, value]) => [key, hex(value)]),
    ) as ResolvedPalette;
    this.themeIsDark = toOklch(this.p.background).l < 0.5;
    this.baseL = toOklch(base).l;
    this.baseIsLight = this.baseL > 0.6;
  }

  /** New background colour, including the original transparency. */
  surface(token: SurfaceToken): Rgba {
    let mapped = this.surfaceCache.get(token.id);
    if (!mapped) {
      mapped = this.isPreserved(token) ? token.color : withAlpha(this.mapSurface(token), token.color.a);
      this.surfaceCache.set(token.id, mapped);
    }
    return mapped;
  }

  /** True when the surface keeps its original colours. */
  isPreserved(token: SurfaceToken): boolean {
    return token.role === 'overlay' || token.role === 'custom' || this.isUnknown(token);
  }

  /** True when pixels behind the content cannot be known (photo, video). */
  isUnknown(token: SurfaceToken | null): boolean {
    if (!token) return false;
    if (token.role === 'image' || token.role === 'media') return true;
    return token.color.a < 0.7 && this.isUnknown(token.parent);
  }

  /** The opaque colour a reader sees behind content on this surface. */
  effective(token: SurfaceToken): Rgba {
    let color = this.effectiveCache.get(token.id);
    if (!color) {
      const own = this.surface(token);
      color = own.a >= 1 ? own : composite(own, token.parent ? this.effective(token.parent) : this.p.background);
      this.effectiveCache.set(token.id, color);
    }
    return color;
  }

  gradient(token: SurfaceToken): string | null {
    if (!token.gradient || this.isPreserved(token)) return null;
    return token.gradient.replace(COLOR_IN_CSS, (css) => {
      const color = this.parse(css);
      if (!color) return css;
      const mapped = withAlpha(this.mapSurface({ ...token, color }), color.a);
      return toCss(mapped);
    });
  }

  /** New foreground colour, or null to keep the original one. */
  text(token: TextToken): Rgba | null {
    const { surface, role } = token;
    if (this.isUnknown(surface)) return null;
    if (role === 'custom') return ensureContrast(token.color, this.effective(surface), CONTRAST.text);
    if (this.isCustom(surface)) return this.textOnCustom(token);

    const sourceBg = this.sourceEffective(surface);
    const source = composite(token.color, sourceBg);
    const sourceContrast = contrastRatio(source, sourceBg);
    const isGraphic = role === 'icon' || role === 'artwork';
    if (sourceContrast < (role === 'artwork' ? 1.5 : IMPLAUSIBLE_CONTRAST)) return null;
    // Badges and scrims keep their colour, so text that was readable on them still is.
    if (surface.role === 'overlay' && sourceContrast >= CONTRAST.large) return null;

    const bg = this.effective(surface);
    const target = isGraphic ? CONTRAST.graphic : role === 'disabled' ? CONTRAST.subtle : CONTRAST.text;
    const lch = toOklch(source);

    if (!isNeutral(lch)) {
      if (role === 'artwork') return null;
      const keepHue =
        token.status || role === 'code' || (role === 'link' ? isRed(lch.h) : isStatusHue(lch.h));
      if (keepHue) return ensureContrast(source, bg, target);
      if (this.isPlain(bg)) return ensureContrast(role === 'link' ? this.p.link : this.p.accent, bg, target);
    }
    if (!this.isPlain(bg)) return readableOn(bg, [this.p.text, this.p.background, this.p.card]);

    // Neutral text: strong text -> primary, quieter text -> secondary.
    const strength = (sourceContrast - 6.5) / (10 - 6.5);
    return ensureContrast(mix(this.p.textMuted, this.p.text, strength), bg, target);
  }

  /** True when what is seen behind the content is a colour the user chose. */
  private isCustom(token: SurfaceToken | null): boolean {
    if (!token) return false;
    return token.role === 'custom' || (token.color.a < 0.7 && this.isCustom(token.parent));
  }

  /** The original contrast says nothing here, since the original background is gone. */
  private textOnCustom({ color, role, status, surface }: TextToken): Rgba | null {
    if (role === 'artwork') return null;
    const lch = toOklch(color);
    const hasMeaning = !isNeutral(lch) && (status || role === 'code' || isStatusHue(lch.h));
    const preferred = hasMeaning ? color : role === 'link' && !isNeutral(lch) ? this.p.link : this.p.text;
    const target = role === 'icon' ? CONTRAST.graphic : role === 'disabled' ? CONTRAST.subtle : CONTRAST.text;
    return ensureContrast(preferred, this.effective(surface), target);
  }

  placeholder(surface: SurfaceToken): Rgba {
    return ensureContrast(this.p.textMuted, this.effective(surface), CONTRAST.text);
  }

  border(token: BorderToken): (Rgba | null)[] {
    const map = this.lineMapper(token.surface);
    return token.colors.map((color) => color && map(color));
  }

  /** Recolours outlines drawn with box-shadow. Soft shadows stay as they are. */
  shadow(token: ShadowToken): string {
    const map = this.lineMapper(token.surface);
    return token.value.replace(SHADOW_LAYER, (layer, color: string, _x, _y, blur: string) => {
      const parsed = parseFloat(blur) === 0 ? this.parse(color) : null;
      const mapped = parsed && parsed.a > 0 ? map(parsed) : null;
      return mapped ? layer.replace(color, toCss(mapped)) : layer;
    });
  }

  /** Maps thin lines (borders, rings) drawn against a surface. */
  private lineMapper(surface: SurfaceToken): (color: Rgba) => Rgba | null {
    if (this.isUnknown(surface)) return () => null;
    const sourceBg = this.sourceEffective(surface);
    const bg = this.effective(surface);

    return (color) => {
      const source = composite(color, sourceBg);
      const ratio = contrastRatio(source, sourceBg);
      // Invisible in the original. If it is see-through it may really sit on a picture we
      // cannot see, so it must stay see-through rather than turn into a solid line.
      if (ratio < 1.06) return withAlpha(bg, color.a);
      if (surface.role === 'button' && ratio < 1.5) return mix(bg, this.p.text, 0.12);
      const lch = toOklch(source);
      if (!isNeutral(lch) && lch.c > 0.06) {
        return isStatusHue(lch.h) ? source : this.isPlain(bg) ? this.p.accent : mix(bg, this.p.text, 0.2);
      }
      if (!this.isPlain(bg)) return mix(bg, readableOn(bg, [this.p.text, this.p.background]), 0.25);
      if (ratio <= 1.8) return this.p.border;
      return mix(this.p.border, this.p.textMuted, (ratio - 1.8) / 4);
    };
  }

  /** Colour of the original page behind content on this surface. */
  private sourceEffective(token: SurfaceToken): Rgba {
    if (token.color.a >= 1) return token.color;
    return composite(token.color, token.parent ? this.sourceEffective(token.parent) : this.base);
  }

  private isBase({ r, g, b }: Rgba): boolean {
    const near = (x: number, y: number) => Math.abs(x - y) < 0.006;
    return near(r, this.base.r) && near(g, this.base.g) && near(b, this.base.b);
  }

  /**
   * One of the theme's own backgrounds, or close to one. Text there uses the text
   * colours the user chose, corrected only as far as reading requires.
   */
  private isPlain(bg: Rgba): boolean {
    const { background, surface, sidebar, card } = this.p;
    return contrastRatio(bg, background) < 2.2 || [surface, sidebar, card].some((own) => contrastRatio(bg, own) < 1.3);
  }

  private mapSurface(token: Pick<SurfaceToken, 'color' | 'role' | 'large' | 'status'>): Rgba {
    const { role, color } = token;
    if (role === 'canvas') return this.p.background;
    if ((role === 'generic' || role === 'header') && this.isBase(color)) {
      return role === 'header' ? this.p.surface : this.p.background;
    }
    const lch = toOklch(color);
    return isNeutral(lch) ? this.mapNeutral(lch, role, color.a) : this.mapChromatic(lch, token);
  }

  private mapNeutral(lch: Oklch, role: SurfaceToken['role'], alpha: number): Rgba {
    const { p } = this;
    const towardText = this.baseIsLight
      ? (this.baseL - lch.l) / this.baseL
      : (lch.l - this.baseL) / (1 - this.baseL);

    if (towardText > 0.6) {
      // Faint veils such as rgba(0,0,0,.05) lighten or darken whatever is below.
      if (alpha < 0.5) return p.text;
      if (role === 'button') return p.button;
      // A dark footer on a light site should stay dark in a dark theme, not turn white.
      const surfaceIsDark = lch.l < 0.5;
      if (surfaceIsDark === this.themeIsDark) return this.themeIsDark ? p.sidebar : p.card;
      return this.ramp(towardText);
    }

    const nearBase = towardText < 0.08;
    if (nearBase && role === 'sidebar') return p.sidebar;
    if (nearBase && (role === 'card' || role === 'input')) return p.card;
    if (nearBase && role === 'header') return p.surface;
    if (towardText < -0.01) return this.baseIsLight ? p.card : p.sidebar;
    if (role === 'button') return this.ramp(Math.max(0.05, towardText));
    return this.ramp(towardText);
  }

  /** 0 = page background, 1 = text colour. */
  private ramp(t: number): Rgba {
    const { p } = this;
    const stops: readonly (readonly [number, Rgba])[] = [
      [0.01, p.background],
      [0.04, p.surface],
      [0.3, p.border],
      [0.8, p.textMuted],
      [1, p.text],
    ];
    if (t <= 0.01) return p.background;
    for (let i = 1; i < stops.length; i++) {
      const [end, to] = stops[i]!;
      const [start, from] = stops[i - 1]!;
      if (t <= end) return mix(from, to, (t - start) / (end - start));
    }
    return p.text;
  }

  private mapChromatic(
    lch: Oklch,
    { role, large, status }: Pick<SurfaceToken, 'role' | 'large' | 'status'>,
  ): Rgba {
    const { p } = this;
    const keepHue = status || (!large && (role === 'button' ? isRed(lch.h) : isStatusHue(lch.h)));

    const isTint = role !== 'button' && ((lch.l > 0.85 && lch.c < 0.14) || (lch.l < 0.4 && lch.c < 0.09));
    if (isTint) {
      const pigment = keepHue ? fromOklch({ l: 0.62, c: 0.16, h: lch.h }) : p.accent;
      return mix(p.surface, pigment, 0.06 + lch.c * 1.8);
    }
    if (keepHue) return fromOklch(lch);
    return role === 'button' ? p.button : p.accent;
  }
}
