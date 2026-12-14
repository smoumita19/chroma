import type { ThemePalette } from '../types/theme';
import { parseCssColor, toCss, type Rgba } from '../utils/color';
import { ColorMapper } from './colorMapper';
import { TokenRegistry, type Token } from './tokens';

/** Every attribute CHROMA adds to a page starts with this. */
export const ATTR_PREFIX = 'data-cr-';
/** Present while CHROMA measures or repaints an element, to silence CSS transitions. */
export const MEASURE_ATTR = `${ATTR_PREFIX}m`;

export type Part = '' | '-before' | '-after';

export const tokenAttr = (token: Token, part: Part = ''): string => `${ATTR_PREFIX}${token.id}${part}`;

const MEASURE_RULE =
  `[${MEASURE_ATTR}],[${MEASURE_ATTR}]::before,[${MEASURE_ATTR}]::after{transition:none!important}`;

/**
 * Text colours get this opacity, the closest to solid that browsers do not round up.
 * Nobody can see the difference, but it makes them unlike any colour of the site.
 * Without it, a white card inside text that a theme made white would look as if its
 * background followed its text colour.
 */
const MARK_ALPHA = 0.996;
const marked = (color: Rgba): Rgba => (color.a >= 1 ? { ...color, a: MARK_ALPHA } : color);

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/**
 * Owns the one constructed stylesheet that themes the document and all of its
 * shadow roots. Rules sit in a cascade layer because `!important` inside a layer
 * beats unlayered `!important` regardless of specificity.
 *
 * Each token has its own attribute NAME because browsers index attribute
 * selectors by name; a shared attribute with many values would be slow to match.
 */
export class StyleManager {
  readonly registry: TokenRegistry;
  private readonly sheet = new CSSStyleSheet();
  private readonly roots = new Set<Document | ShadowRoot>();
  private queue: Token[] = [];
  private mapper: ColorMapper;

  constructor(
    private palette: ThemePalette,
    private base: Rgba,
  ) {
    this.mapper = new ColorMapper(palette, base, parseCssColor);
    this.registry = new TokenRegistry((token) => this.queue.push(token));
    this.rebuild();
  }

  setPalette(palette: ThemePalette): void {
    if (JSON.stringify(palette) === JSON.stringify(this.palette)) return;
    this.palette = palette;
    this.rebuild();
  }

  setBase(base: Rgba): void {
    if (toCss(base) === toCss(this.base)) return;
    this.base = base;
    this.rebuild();
  }

  /** Writes rules for tokens registered since the last call. */
  flush(): void {
    if (!this.queue.length) return;
    const layer = this.sheet.cssRules[0] as CSSLayerBlockRule;
    for (const token of this.queue) {
      const rule = this.ruleFor(token);
      if (rule) layer.insertRule(rule, layer.cssRules.length);
    }
    this.queue = [];
  }

  /** Drops rules for tokens the registry has forgotten. */
  prune(): void {
    this.rebuild();
  }

  attach(root: Document | ShadowRoot): void {
    this.roots.add(root);
    if (!root.adoptedStyleSheets.includes(this.sheet)) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, this.sheet];
    }
  }

  /** Pages may replace adoptedStyleSheets; put ours back and forget removed roots. */
  verifyAttached(): void {
    for (const root of this.roots) {
      if (root instanceof ShadowRoot && !root.host.isConnected) this.roots.delete(root);
      else this.attach(root);
    }
  }

  attachedRoots(): (Document | ShadowRoot)[] {
    return [...this.roots];
  }

  destroy(): void {
    for (const root of this.roots) {
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== this.sheet);
    }
    this.roots.clear();
  }

  private rebuild(): void {
    this.mapper = new ColorMapper(this.palette, this.base, parseCssColor);
    this.queue = [];
    const rules = [MEASURE_RULE, this.pageRule()];
    for (const token of this.registry.all()) rules.push(this.ruleFor(token));
    this.sheet.replaceSync(`@layer chroma{${rules.join('\n')}}`);
  }

  private pageRule(): string {
    const { border, background, accent } = this.palette;
    return `:root{scrollbar-color:${border} ${background};accent-color:${accent}!important}`;
  }

  private ruleFor(token: Token): string {
    const body = this.declarations(token);
    if (!body) return '';
    const attr = tokenAttr(token);
    let rule = `[${attr}],[${attr}-before]::before,[${attr}-after]::after{${body}}`;
    if (token.kind === 'text' && token.role === 'field') {
      const color = toCss(this.mapper.placeholder(token.surface));
      // insertRule() takes one rule at a time, so nest instead of appending.
      rule = `[${attr}]{${body}&::placeholder{color:${color}!important;opacity:1!important}}`;
    }
    return rule;
  }

  private declarations(token: Token): string {
    switch (token.kind) {
      case 'surface': {
        const image = this.mapper.gradient(token);
        const color = image ? 'transparent' : toCss(this.mapper.surface(token));
        return `background-color:${color}!important;${image ? `background-image:${image}!important;` : ''}`;
      }
      case 'text': {
        const color = this.mapper.text(token) ?? token.color;
        if (token.target === 'mask') return `background-color:${toCss(color)}!important;`;
        return `${token.target}:${toCss(marked(color))}!important;`;
      }
      case 'shadow':
        return `box-shadow:${this.mapper.shadow(token)}!important;`;
      case 'border':
        return this.mapper
          .border(token)
          .map((color, i) => (color ? `border-${SIDES[i]}-color:${toCss(color)}!important;` : ''))
          .join('');
    }
  }
}
