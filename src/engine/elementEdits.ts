import type { ElementRule } from '../types/settings';

/**
 * Colours the user gave to single elements. They sit in their own cascade layer,
 * declared before the theme's: for `!important`, earlier layers win. They work
 * with or without a theme.
 */
export class ElementEdits {
  private readonly sheet = new CSSStyleSheet();
  private rules: readonly ElementRule[] = [];

  /** Shows these rules and returns the elements that may look different now. */
  set(next: readonly ElementRule[]): Element[] {
    const key = (rule: ElementRule) => JSON.stringify(rule);
    const before = new Set(this.rules.map(key));
    const after = new Set(next.map(key));
    const changed = [
      ...this.rules.filter((rule) => !after.has(key(rule))),
      ...next.filter((rule) => !before.has(key(rule))),
    ];
    if (!changed.length) return [];

    this.sheet.replaceSync('@layer chroma-edits,chroma;@layer chroma-edits{}');
    const layer = this.sheet.cssRules[1] as CSSLayerBlockRule;
    this.rules = next.filter((rule) => {
      try {
        layer.insertRule(`${rule.selector}{${declarations(rule)}}`, layer.cssRules.length);
        return true;
      } catch {
        return false; // not a selector this browser understands
      }
    });
    this.attach();
    return [...new Set(changed.flatMap(({ selector }) => find(selector)))];
  }

  /** The sheet has to come before the theme's, because the first mention of a layer sets its place. */
  attach(): void {
    const others = document.adoptedStyleSheets.filter((sheet) => sheet !== this.sheet);
    if (this.rules.length) {
      if (document.adoptedStyleSheets[0] !== this.sheet) document.adoptedStyleSheets = [this.sheet, ...others];
    } else if (others.length !== document.adoptedStyleSheets.length) {
      document.adoptedStyleSheets = others;
    }
  }

  /** Which of an element's colours are the user's. Null when none are. */
  of(el: Element): { background: boolean; text: boolean } | null {
    if (!this.rules.length) return null;
    let background = false;
    let text = false;
    for (const rule of this.rules) {
      if (!el.matches(rule.selector)) continue;
      background ||= rule.background !== undefined;
      text ||= rule.text !== undefined;
    }
    return background || text ? { background, text } : null;
  }
}

function declarations({ background, text, border, flatten }: ElementRule): string {
  return [
    background && `background-color:${background}!important;`,
    background && flatten && 'background-image:none!important;',
    text && `color:${text}!important;`,
    border && `border-color:${border}!important;`,
  ].filter(Boolean).join('');
}

function find(selector: string): Element[] {
  try {
    return [...document.querySelectorAll(selector)];
  } catch {
    return [];
  }
}
