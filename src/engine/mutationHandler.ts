export interface MutationCallbacks {
  /** The element and everything in it may look different. */
  onTree(element: Element): void;
  /** An attribute changed, such as a class: the element, and perhaps its contents, may look different. */
  onState(element: Element): void;
  /** Styles changed for the whole page. */
  onPage(): void;
}

/**
 * Only attributes that commonly change colours. CHROMA's own attributes are not
 * listed, so its writes can never trigger the observer.
 */
const ATTRIBUTES = [
  'class', 'style', 'id', 'data-theme', 'data-color-mode', 'data-mode', 'data-state', 'theme', 'dark', 'open',
  'disabled', 'aria-expanded', 'aria-selected', 'aria-checked', 'aria-current', 'aria-pressed', 'aria-disabled',
  'bgcolor', 'fill', 'stroke', 'href', 'type',
];

const COLOR_DECLARATION = /(?:^|;)\s*((?:--|color|background|border|fill|stroke|mask|-webkit-mask)[^;]*)/gi;

/** Ignores inline changes such as transform or height, which animate every frame. */
export function colorDeclarations(style: string | null): string {
  return style ? Array.from(style.matchAll(COLOR_DECLARATION), (m) => m[1]!.trim()).join(';') : '';
}

const isStylesheetNode = (node: Node): boolean =>
  node.nodeName === 'STYLE' || (node.nodeName === 'LINK' && (node as HTMLLinkElement).rel === 'stylesheet');

export class MutationHandler {
  private readonly observer: MutationObserver;

  constructor(private readonly callbacks: MutationCallbacks) {
    this.observer = new MutationObserver((records) => this.handle(records));
  }

  observe(root: Document | ShadowRoot): void {
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ATTRIBUTES,
    });
  }

  disconnect(): void {
    this.observer.disconnect();
  }

  private handle(records: MutationRecord[]): void {
    let pageChanged = false;
    for (const record of records) {
      const target = record.target as Element;
      if (record.type === 'attributes') {
        const name = record.attributeName!;
        const value = target.getAttribute(name);
        if (value === record.oldValue) continue;
        if (name === 'style' && colorDeclarations(value) === colorDeclarations(record.oldValue)) continue;
        if (target === document.documentElement || target === document.body) pageChanged = true;
        else this.callbacks.onState(target);
        continue;
      }
      if (isStylesheetNode(target)) pageChanged = true;
      for (const node of record.addedNodes) {
        if (isStylesheetNode(node)) pageChanged ||= node.nodeName === 'STYLE';
        else if (node.nodeType === Node.ELEMENT_NODE) this.callbacks.onTree(node as Element);
      }
      for (const node of record.removedNodes) if (isStylesheetNode(node)) pageChanged = true;
    }
    if (pageChanged) this.callbacks.onPage();
  }
}
