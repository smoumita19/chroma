import { toOklch, type Rgba } from '../utils/color';
import { isNeutral } from './colorMapper';
import type { SurfaceRole, TextRole } from './tokens';

/** Painted by the browser or the site as pictures; never recoloured. */
const SKIPPED = new Set(
  ('script style link meta head title base noscript template br wbr img picture source video audio track canvas ' +
    'iframe frame object embed param map area math chroma-editor').split(' '),
);
/** SVG definitions: their colours are used as masks or resolved where they are referenced. */
const SKIPPED_SVG = new Set(
  ('defs mask clippath symbol pattern lineargradient radialgradient filter marker image animate ' +
    'animatetransform animatemotion set title desc metadata style script').split(' '),
);

const SVG_NS = 'http://www.w3.org/2000/svg';
const BUTTON_INPUTS = new Set(['button', 'submit', 'reset', 'image']);
const NATIVE_INPUTS = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'hidden']);

const SIDEBAR = /(^|[-_\s])(side-?(bar|nav|menu|panel)|left-?nav|drawer)([-_\s]|$)|[a-z]Side[Bb]ar/;
const CARD = /(^|[-_\s])(card|panel|tile|modal|dialog|popover|popup|menu|dropdown)([-_\s]|$)/i;
const BUTTON = /(^|[-_\s])(btn|button|cta)([-_\s]|$)/i;
const STATUS = /(^|[-_\s])(errors?|danger|warn(ing)?|success|alert|invalid|destructive|critical)([-_\s]|$)/i;
const CODE = /(^|[-_\s])(highlight|hljs|monaco-editor|cm-editor|codemirror|prism|code-?block)([-_\s]|$)/i;
const CARD_ROLES = new Set(['dialog', 'alertdialog', 'menu', 'listbox', 'tooltip']);

export const isSvg = (el: Element): el is SVGElement => el.namespaceURI === SVG_NS;

export function isSkipped(el: Element): boolean {
  const name = el.localName.toLowerCase();
  return isSvg(el) ? SKIPPED_SVG.has(name) : SKIPPED.has(name);
}

/** Meaning that descendants take over from their ancestors. */
export interface Context {
  readonly link: boolean;
  readonly code: boolean;
  readonly disabled: boolean;
  readonly button: boolean;
}

export const ROOT_CONTEXT: Context = { link: false, code: false, disabled: false, button: false };

/** Class names without conditional utilities: "aria-invalid:border-destructive" says nothing about now. */
export const stableClassNames = (value: string | null): string => value?.replace(/\S*[:[(]\S*/g, '') ?? '';

const classNames = (el: Element): string => stableClassNames(el.getAttribute('class'));

export function describeContext(el: Element, parent: Context): Context {
  const name = el.localName;
  const link = parent.link || (name === 'a' && el.hasAttribute('href')) || el.getAttribute('role') === 'link';
  const code = parent.code || name === 'pre' || name === 'code' || CODE.test(classNames(el));
  const disabled =
    parent.disabled || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';
  const button = parent.button || isButton(el);
  return link === parent.link && code === parent.code && disabled === parent.disabled && button === parent.button
    ? parent
    : { link, code, disabled, button };
}

function isButton(el: Element): boolean {
  const name = el.localName;
  if (name === 'button' || el.getAttribute('role') === 'button') return true;
  if (name === 'input') return BUTTON_INPUTS.has((el as HTMLInputElement).type);
  return name === 'a' && BUTTON.test(classNames(el));
}

/** Text fields and selects. Checkboxes and the like are left to accent-color. */
export function isField(el: Element): boolean {
  const name = el.localName;
  if (name === 'textarea' || name === 'select') return true;
  if (name !== 'input') return false;
  const { type } = el as HTMLInputElement;
  return !BUTTON_INPUTS.has(type) && !NATIVE_INPUTS.has(type);
}

export const isNativeControl = (el: Element): boolean =>
  el.localName === 'input' && NATIVE_INPUTS.has((el as HTMLInputElement).type);

export const isInteractive = (el: Element): boolean =>
  /^(a|button|input|select|textarea|summary|label|option)$/.test(el.localName) ||
  el.hasAttribute('role') ||
  el.hasAttribute('tabindex');

export function hasStatusHint(el: Element): boolean {
  const role = el.getAttribute('role');
  return role === 'alert' || role === 'alertdialog' || STATUS.test(classNames(el));
}

export function textRole(el: Element, context: Context): TextRole {
  if (context.disabled) return 'disabled';
  if (isField(el)) return 'field';
  if (context.code) return 'code';
  return context.link && !context.button ? 'link' : 'text';
}

export function surfaceRole(el: Element, style: CSSStyleDeclaration, color: Rgba): SurfaceRole {
  if (isDarkVeil(style, color)) return 'overlay';
  if (isButton(el)) return 'button';
  if (isField(el)) return 'input';

  const name = el.localName;
  const role = el.getAttribute('role');
  const names = `${classNames(el)} ${el.id}`;
  if (name === 'aside' || role === 'complementary' || SIDEBAR.test(names)) return 'sidebar';
  if ((name === 'header' || role === 'banner') && !el.closest('article,section,main,dialog')) return 'header';
  if (name === 'article' || name === 'dialog' || (role && CARD_ROLES.has(role)) || CARD.test(names)) return 'card';
  const isBoxed =
    style.boxShadow !== 'none' || (style.borderTopWidth !== '0px' && style.borderBottomWidth !== '0px');
  return isBoxed && style.borderTopLeftRadius !== '0px' ? 'card' : 'generic';
}

/** Modal scrims and caption badges: translucent black floating over other content. */
function isDarkVeil(style: CSSStyleDeclaration, color: Rgba): boolean {
  if (color.a < 0.25 || color.a >= 1) return false;
  const lch = toOklch(color);
  if (lch.l > 0.25 || !isNeutral(lch)) return false;
  if (style.backdropFilter && style.backdropFilter !== 'none') return false;
  return style.position === 'fixed' || style.position === 'absolute';
}

/** Size checks force layout, so callers only ask for saturated colours and photos. */
export function isLarge(el: Element): boolean {
  const { width, height } = el.getBoundingClientRect();
  return (width >= innerWidth * 0.8 && height >= 40) || width * height >= innerWidth * innerHeight * 0.25;
}

/** Distinguishes a background photo from an icon or sprite. */
export function isPhotoSized(el: Element): boolean {
  const { width, height } = el.getBoundingClientRect();
  return width >= 120 && height >= 60;
}
