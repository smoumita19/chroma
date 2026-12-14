import { hex, parseCssColor, toOklch, type Rgba } from '../utils/color';
import { COLOR_IN_CSS, isNeutral } from './colorMapper';
import { flatParent } from './domWalker';
import type { ElementEdits } from './elementEdits';
import {
  describeContext,
  hasStatusHint,
  isField,
  isLarge,
  isNativeControl,
  isPhotoSized,
  isSvg,
  ROOT_CONTEXT,
  surfaceRole,
  textRole,
  type Context,
} from './elementClassifier';
import { ATTR_PREFIX, MEASURE_ATTR, tokenAttr, type Part, type StyleManager } from './styleManager';
import type { SurfaceToken, TextToken, Token } from './tokens';

/** What is known about an element, in original (untouched) colours. */
export interface ElementRecord {
  readonly color: Rgba;
  readonly fill: Rgba | null;
  readonly stroke: Rgba | null;
  /** Surface behind the element's content. */
  readonly surface: SurfaceToken;
  readonly context: Context;
  readonly attrs: readonly string[];
  readonly hasTransition: boolean;
  /** The text colour was chosen by the user, here or on an ancestor it is inherited from. */
  readonly customText: boolean;
}

/** Live computed values of an element during one batch. */
interface Live {
  color: string;
  fill: string;
  stroke: string;
}

/** No blur and some spread or offset: a line rather than a shadow. */
const HARD_SHADOW = /px -?[\d.]+px 0px /;
const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 };
const BLACK = hex('#000000');
const WHITE = hex('#ffffff');
const CHROME_DARK_CANVAS = hex('#121212');

export const isDarkColorScheme = (style: CSSStyleDeclaration): boolean => {
  const scheme = style.colorScheme;
  return scheme.includes('dark') && (!scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
};

/**
 * Reads original colours and marks elements with tokens, one batch at a time.
 *
 * While a theme is active, inherited colours are already themed. An element whose
 * live colour equals its parent's live colour is inheriting it, so its original
 * colour is the parent's recorded original.
 */
export class ElementPainter {
  private records = new WeakMap<Element, ElementRecord>();
  private readonly mediaRoots = new WeakSet<Element>();

  constructor(
    private readonly styles: StyleManager,
    private readonly isTopFrame: boolean,
    private readonly edits: ElementEdits | null = null,
  ) {}

  record(el: Element): ElementRecord | undefined {
    return this.records.get(el);
  }

  /** Content drawn over a video (player controls, captions) is left alone. */
  markMedia(el: Element): boolean {
    if (this.mediaRoots.has(el)) return false;
    this.mediaRoots.add(el);
    return true;
  }

  /** Elements must be in document order. Returns those whose context for children changed. */
  paint(elements: readonly Element[]): Element[] {
    const muted = new Set<Element>();
    const mute = (el: Element) => {
      el.setAttribute(MEASURE_ATTR, '');
      muted.add(el);
    };

    for (const el of elements) {
      const known = this.records.get(el);
      // Removing our colours would otherwise start a transition away from them, and
      // the measurement would read the themed colour back as the original.
      if (known ? known.hasTransition : this.hasMarkers(el)) mute(el);
      this.strip(el, known);
    }

    const live = new Map<Element, Live>();
    const before = new Map(elements.map((el) => [el, this.records.get(el)]));
    for (const el of elements) this.records.set(el, this.measure(el, live, muted.has(el)));
    this.styles.flush();

    const changed: Element[] = [];
    for (const el of elements) {
      const now = this.records.get(el)!;
      const old = before.get(el);
      if (now.hasTransition && !muted.has(el)) mute(el);
      for (const attr of now.attrs) el.setAttribute(attr, '');
      if (old && (old.surface !== now.surface || !sameColor(old.color, now.color) || old.context !== now.context || old.customText !== now.customText)) {
        changed.push(el);
      }
    }

    if (muted.size) {
      // Commit the new colours while transitions are off, then turn them back on.
      void getComputedStyle(muted.values().next().value!).color;
      for (const el of muted) el.removeAttribute(MEASURE_ATTR);
    }
    return changed;
  }

  /** Removes everything CHROMA added to an element. */
  clean(el: Element): void {
    for (const name of el.getAttributeNames()) if (name.startsWith(ATTR_PREFIX)) el.removeAttribute(name);
    this.records.delete(el);
  }

  private strip(el: Element, known: ElementRecord | undefined): void {
    if (known) {
      for (const attr of known.attrs) el.removeAttribute(attr);
      return;
    }
    for (const name of el.getAttributeNames()) {
      if (name.startsWith(ATTR_PREFIX) && name !== MEASURE_ATTR) el.removeAttribute(name);
    }
  }

  /** Pages clone nodes, and clones carry our attributes without a record. */
  private hasMarkers(el: Element): boolean {
    return el.hasAttributes() && el.getAttributeNames().some((name) => name.startsWith(ATTR_PREFIX));
  }

  private parentOf(el: Element): { el: Element; record: ElementRecord } | null {
    for (let parent = flatParent(el); parent; parent = flatParent(parent)) {
      const record = this.records.get(parent);
      if (record) return { el: parent, record };
    }
    return null;
  }

  private liveOf(el: Element, live: Map<Element, Live>): Live {
    let values = live.get(el);
    if (!values) {
      const style = getComputedStyle(el);
      values = { color: style.color, fill: style.fill, stroke: style.stroke };
      live.set(el, values);
    }
    return values;
  }

  private measure(el: Element, live: Map<Element, Live>, muted: boolean): ElementRecord {
    const style = getComputedStyle(el);
    const parent = this.parentOf(el);
    const parentLive = parent && this.liveOf(parent.el, live);
    const svg = isSvg(el);
    const own: Live = {
      color: style.color,
      fill: svg ? style.fill : (parentLive?.fill ?? ''),
      stroke: svg ? style.stroke : (parentLive?.stroke ?? ''),
    };
    live.set(el, own);

    const edit = this.edits?.of(el) ?? null;
    const inheritsColor = parent !== null && own.color === parentLive!.color;
    const customText = edit?.text || (inheritsColor && parent.record.customText);
    const color = inheritsColor && !edit?.text ? parent.record.color : (parseCssColor(own.color) ?? BLACK);
    const context = describeContext(el, parent?.record.context ?? ROOT_CONTEXT);
    const status = hasStatusHint(el);
    const tokens: Token[] = [];
    const attrs: string[] = [];

    const isRoot = el === document.documentElement;
    const behind = parent?.record.surface ?? this.canvas(style);
    let surface = behind;
    let fill: Rgba | null = null;
    let stroke: Rgba | null = null;

    if (this.mediaRoots.has(el)) {
      surface = this.styles.registry.surface({
        color: BLACK, role: 'media', large: false, status: false, parent: null, gradient: null,
      });
    } else if (isRoot) {
      if (this.isTopFrame || this.framePaintsCanvas(style)) tokens.push(surface);
    } else if (edit?.background) {
      surface = this.styles.registry.surface({
        color: parseCssColor(style.backgroundColor) ?? WHITE,
        role: 'custom', large: false, status: false, parent: null, gradient: null,
      });
    } else if ((!svg || !el.parentElement || !isSvg(el.parentElement)) && !isNativeControl(el)) {
      // A drawing as a whole is a box like any other and can have a background; its shapes cannot.
      const inherited = this.inheritedBackground(style, parent);
      const painted = this.measureSurface(el, style, own.color, color, behind, status, context, inherited);
      if (painted) {
        tokens.push(painted.token);
        surface = painted.surface;
      }
    }

    // A colour the user chose is inherited as it is, until the background changes under it.
    if (!customText || (!edit?.text && surface !== behind)) {
      const role = customText ? 'custom' : textRole(el, context);
      tokens.push(this.styles.registry.text({ color, role, status, surface, target: 'color' }));
    }

    if (svg) {
      const shape = (prop: 'fill' | 'stroke'): Rgba | null => {
        const value = own[prop];
        if (value === 'none' || value.startsWith('url')) return null;
        const followsText = value === own.color;
        const inherited = parent && parentLive && isSvg(parent.el) && value === parentLive[prop];
        const source = followsText
          ? color
          : ((inherited ? parent.record[prop] : null) ?? parseCssColor(value));
        if (!source) return null;
        const role = followsText ? 'icon' : 'artwork';
        tokens.push(this.styles.registry.text({ color: source, role, status, surface, target: prop }));
        return source;
      };
      fill = shape('fill');
      stroke = shape('stroke');
    } else {
      const border = this.measureBorder(style, own.color, color, behind, surface === behind ? null : surface);
      if (border) tokens.push(border);
      if (HARD_SHADOW.test(style.boxShadow)) {
        tokens.push(this.styles.registry.shadow({ value: style.boxShadow, surface: behind }));
      }
      for (const part of ['-before', '-after'] as const) {
        this.measurePseudo(el, part, own, color, surface, status, context, attrs);
      }
    }

    for (const token of tokens) attrs.push(tokenAttr(token));
    // While muted the style reports no transition, so remember that there may be one.
    return { color, fill, stroke, surface, context, attrs, hasTransition: muted || hasTransition(style), customText };
  }

  private canvas(style: CSSStyleDeclaration): SurfaceToken {
    const own = parseCssColor(style.backgroundColor);
    const color = own && own.a >= 1 ? own : isDarkColorScheme(style) ? CHROME_DARK_CANVAS : WHITE;
    return this.styles.registry.surface({
      color, role: 'canvas', large: true, status: false, parent: null, gradient: null,
    });
  }

  /** A see-through embedded page shows its parent page; painting it would cover that. */
  private framePaintsCanvas(root: CSSStyleDeclaration): boolean {
    const paints = (style: CSSStyleDeclaration) => (parseCssColor(style.backgroundColor)?.a ?? 1) > 0;
    return paints(root) || (document.body !== null && paints(getComputedStyle(document.body)));
  }

  /**
   * The original colour behind `background-color: inherit`, or null when the element has its own.
   * An inherited background shows the parent's themed colour. The site may also use that very
   * colour itself, so take it off the parent for a moment and see whether this element follows.
   */
  private inheritedBackground(
    style: CSSStyleDeclaration,
    parent: { el: Element; record: ElementRecord } | null,
  ): Rgba | null {
    if (!parent || !(parseCssColor(style.backgroundColor)?.a)) return null;
    const { el, record } = parent;
    const attr = tokenAttr(record.surface);
    if (!el.hasAttribute(attr)) return null;
    const themed = style.backgroundColor;
    const parentStyle = getComputedStyle(el);
    if (parentStyle.backgroundColor !== themed) return null;

    const wasMuted = el.hasAttribute(MEASURE_ATTR);
    el.setAttribute(MEASURE_ATTR, '');
    el.removeAttribute(attr);
    const follows = style.backgroundColor !== themed;
    el.setAttribute(attr, '');
    void parentStyle.backgroundColor; // commit before transitions are allowed again
    if (!wasMuted) el.removeAttribute(MEASURE_ATTR);
    return follows ? record.surface.color : null;
  }

  private measureSurface(
    el: Element,
    style: CSSStyleDeclaration,
    liveColor: string,
    sourceColor: Rgba,
    behind: SurfaceToken,
    status: boolean,
    context: Context,
    inherited: Rgba | null = null,
  ): { token: Token; surface: SurfaceToken } | null {
    if (style.backgroundClip === 'text') return null;
    const parsed =
      inherited ??
      (style.backgroundColor === liveColor ? sourceColor : (parseCssColor(style.backgroundColor) ?? TRANSPARENT));
    const image = style.backgroundImage;
    const { registry } = this.styles;

    // Icon fonts' modern cousin: a shape cut out of a solid colour with a mask.
    if (style.maskImage !== 'none' && style.maskImage !== '' && parsed.a > 0 && !style.maskImage.includes('gradient')) {
      const token = registry.text({ color: parsed, role: 'icon', status, surface: behind, target: 'mask' });
      return { token, surface: behind };
    }

    if (image.includes('url(') && isPhotoSized(el)) {
      const surface = registry.surface({
        color: parsed, role: 'image', large: false, status: false, parent: behind, gradient: null,
      });
      return { token: surface, surface };
    }

    const gradient = image.includes('gradient(') && !image.includes('url(') ? image : null;
    const average = gradient ? averageColor(gradient, parsed) : null;
    const color = average ?? parsed;
    if (color.a === 0) return null;

    const isFilledLink = el.localName === 'a' && color.a > 0.5 && toOklch(color).c >= 0.1 && !isLarge(el);
    const role = isFilledLink ? 'button' : context.button && !isField(el) && el.localName !== 'a' && behind.role !== 'button'
      ? 'button'
      : surfaceRole(el, style, color);
    const surface = registry.surface({
      color,
      role,
      large: role !== 'button' && !isNeutral(toOklch(color)) && isLarge(el),
      status,
      parent: behind,
      gradient: average ? gradient : null,
    });
    return { token: surface, surface };
  }

  private measureBorder(
    style: CSSStyleDeclaration,
    liveColor: string,
    sourceColor: Rgba,
    behind: SurfaceToken,
    own: SurfaceToken | null,
  ): Token | null {
    let visible = false;
    const colors = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => {
      if (style[`border${side}Width`] === '0px' || style[`border${side}Style`] === 'none') return null;
      const value = style[`border${side}Color`];
      const color = value === liveColor ? sourceColor : parseCssColor(value);
      if (!color || color.a === 0) return null;
      visible = true;
      return color;
    });
    if (!visible) return null;
    // A filled button usually has a border in nearly its own colour; treat it as part of the fill.
    const isEdge = own !== null && own.color.a >= 1 && colors.every((c) => !c || isClose(c, own.color));
    return this.styles.registry.border({ colors, surface: isEdge ? own : behind });
  }

  private measurePseudo(
    el: Element,
    part: Exclude<Part, ''>,
    own: Live,
    sourceColor: Rgba,
    behind: SurfaceToken,
    status: boolean,
    context: Context,
    attrs: string[],
  ): void {
    const style = getComputedStyle(el, `::${part.slice(1)}`);
    if (style.content === 'none' || style.content === 'normal' || style.content === '') return;
    const color = style.color === own.color ? sourceColor : (parseCssColor(style.color) ?? sourceColor);
    const painted = this.measureSurface(el, style, style.color, color, behind, status, context);
    const text: TextToken = this.styles.registry.text({
      color,
      role: textRole(el, context),
      status,
      surface: painted?.surface ?? behind,
      target: 'color',
    });
    const border = this.measureBorder(style, style.color, color, behind, painted?.surface ?? null);
    for (const token of [painted?.token, text, border]) if (token) attrs.push(tokenAttr(token, part));
  }
}

const sameColor = (a: Rgba, b: Rgba): boolean => a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;

const isClose = (a: Rgba, b: Rgba): boolean =>
  Math.abs(a.r - b.r) < 0.13 && Math.abs(a.g - b.g) < 0.13 && Math.abs(a.b - b.b) < 0.13;

const hasTransition = (style: CSSStyleDeclaration): boolean => /[1-9]/.test(style.transitionDuration);

/** Average of a gradient's stops, or null when it should be left as it is. */
function averageColor(gradient: string, under: Rgba): Rgba | null {
  const stops = (gradient.match(COLOR_IN_CSS) ?? []).map(parseCssColor).filter((c) => c !== null);
  if (!stops.length || under.a > 0 && stops.every((s) => s.a < 0.5)) return null;
  // Dark fades are shadows over pictures.
  if (stops.some((s) => s.a > 0 && s.a < 1 && toOklch(s).l < 0.25)) return null;
  const sum = stops.reduce((acc, s) => ({
    r: acc.r + s.r * s.a, g: acc.g + s.g * s.a, b: acc.b + s.b * s.a, a: acc.a + s.a,
  }), TRANSPARENT);
  if (sum.a === 0) return null;
  return { r: sum.r / sum.a, g: sum.g / sum.a, b: sum.b / sum.a, a: sum.a / stops.length };
}
