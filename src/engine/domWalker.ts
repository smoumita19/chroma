import { isSkipped } from './elementClassifier';

/** Open roots are always visible; closed ones only through Chrome's extension API. */
export function shadowRootOf(el: Element): ShadowRoot | null {
  if (el.shadowRoot) return el.shadowRoot;
  if (!el.localName.includes('-')) return null;
  try {
    return (chrome.dom?.openOrClosedShadowRoot(el as HTMLElement) as ShadowRoot | null) ?? null;
  } catch {
    return null;
  }
}

/** Parent in the rendered tree: slot, then element, then shadow host. */
export function flatParent(el: Element): Element | null {
  if (el.assignedSlot) return el.assignedSlot;
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * Visits an element and its descendants, parents first, entering shadow roots.
 * Lazy, so a long page can be processed in several time slices.
 */
export function* walk(
  root: Element,
  onShadowRoot: (root: ShadowRoot) => void = () => {},
): Generator<Element, void, undefined> {
  const stack: Element[] = [root];
  while (stack.length) {
    const el = stack.pop()!;
    if (isSkipped(el)) continue;
    yield el;
    for (let child = el.lastElementChild; child; child = child.previousElementSibling) stack.push(child);
    const shadow = shadowRootOf(el);
    if (shadow) {
      onShadowRoot(shadow);
      for (let child = shadow.lastElementChild; child; child = child.previousElementSibling) stack.push(child);
    }
  }
}
