import { isSafeSelector } from '../storage/edits';

/** Names produced by build tools change with every release of a website. */
const GENERATED = /\d{3,}|^(css|sc|jsx|emotion|svelte|astro)-|__[\w-]{5,}$|[a-z]\d[a-z]?\d|[a-z][A-Z]{2,}[a-z]|[A-Z][a-z][A-Z]\w*\d/;
/** Names that come and go as the page is used. */
const STATE = /(^|[-_])(active|hover|focus|focused|open|opened|closed|selected|current|disabled|visible|hidden|show|shown|collapsed|expanded|loading|loaded|dark|light|pressed|checked)$/i;
const TEST_ATTRIBUTES = ['data-testid', 'data-test-id', 'data-test'];

/** Whether a class or id is likely to still exist on the next visit. */
export function isStableName(name: string): boolean {
  return name.length > 0 && name.length <= 40 && /^[a-z_][\w-]*$/i.test(name) && !GENERATED.test(name) && !STATE.test(name);
}

const stableClasses = (el: Element): string[] => [...el.classList].filter(isStableName).slice(0, 3);

const ownSelector = (el: Element): string =>
  el.localName + stableClasses(el).map((name) => `.${CSS.escape(name)}`).join('');

const count = (selector: string): number => document.querySelectorAll(selector).length;

/** A selector that stands for the element without looking at its parents, if there is one. */
function anchor(el: Element): string | null {
  if (el === document.body) return 'body';
  if (el.id && isStableName(el.id)) {
    const byId = `#${CSS.escape(el.id)}`;
    if (count(byId) === 1) return byId;
  }
  for (const name of TEST_ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (!value || !/^[\w-]{1,60}$/.test(value)) continue;
    const byTest = `${el.localName}[${name}="${value}"]`;
    if (count(byTest) === 1) return byTest;
  }
  return null;
}

/** Selects only this element. */
export function uniqueSelector(el: Element): string {
  const selector = pathTo(el, ownSelector);
  // Deep pages with wordy class names: positions alone are shorter.
  return isSafeSelector(selector) ? selector : pathTo(el, (node) => node.localName);
}

function pathTo(el: Element, name: (el: Element) => string): string {
  const steps: string[] = [];
  for (let node: Element | null = el; node; node = node.parentElement) {
    const anchored = anchor(node);
    let step = anchored ?? name(node);
    const parent: Element | null = node.parentElement;
    if (!anchored && parent && [...parent.children].some((child) => child !== node && child.matches(step))) {
      const sameType = [...parent.children].filter((child) => child.localName === node!.localName);
      step += `:nth-of-type(${sameType.indexOf(node) + 1})`;
    }
    steps.unshift(step);
    const selector = steps.join(' > ');
    if (anchored || count(selector) === 1) return selector;
  }
  return steps.join(' > ');
}

/** Selects the element and others like it. Null when nothing reliable describes the group. */
export function similarSelector(el: Element): { selector: string; count: number } | null {
  const own = ownSelector(el);
  const parent = el.parentElement;
  // Without class names, "li inside ul.menu" still says enough; "div" alone does not.
  const candidates = own !== el.localName ? [own] : parent && ownSelector(parent) !== parent.localName ? [`${ownSelector(parent)} > ${own}`] : [];
  for (const selector of candidates) {
    const found = count(selector);
    if (found > 1 && isSafeSelector(selector)) return { selector, count: found };
  }
  return null;
}

const NAMES: Record<string, string> = {
  a: 'Link', button: 'Button', p: 'Paragraph', img: 'Image', nav: 'Navigation', header: 'Header', footer: 'Footer',
  aside: 'Sidebar', main: 'Main area', section: 'Section', article: 'Article', ul: 'List', ol: 'List', li: 'List item',
  input: 'Field', textarea: 'Field', select: 'Menu', table: 'Table', td: 'Cell', th: 'Cell', tr: 'Row', form: 'Form',
  body: 'Whole page', label: 'Label', span: 'Text', pre: 'Code', code: 'Code',
};

/** A word for people who do not read HTML. */
export const kindOf = (el: Element): string =>
  /^h[1-6]$/.test(el.localName) ? 'Heading' : (NAMES[el.localName] ?? 'Block');

/** With some of its text, for display only: Button “Save”. Never includes what was typed in fields. */
export function describe(el: Element): string {
  const name = kindOf(el);
  const text = el.children.length > 3 || el === document.body || el.matches('input,textarea,select') ? '' : (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 200) return name;
  return `${name} “${text.length > 24 ? `${text.slice(0, 23).trimEnd()}…` : text}”`;
}

/** The nearest element whose colours can be edited. Pictures and icons belong to what is around them. */
export function editableFrom(start: Element | null): Element | null {
  let el = start;
  while (el && (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || el.matches('img,picture,video,canvas,iframe,br,wbr,source,option'))) {
    el = el.parentElement;
  }
  return el === document.documentElement ? document.body : el;
}
