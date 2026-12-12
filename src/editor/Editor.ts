import { normalizeHex } from '../themes/customThemes';
import { EDITABLE } from '../storage/edits';
import type { EditableColor, ElementRule } from '../types/settings';
import { EditHistory, type RuleInfo } from './history';
import { appearanceOf } from './measure';
import { describe, editableFrom, kindOf, similarSelector, uniqueSelector } from './selectors';
import { STYLES } from './styles';

interface Callbacks {
  preview(rules: readonly ElementRule[] | null): void;
  /** Resolves to an error message, or null when saved. */
  save(rules: readonly ElementRule[]): Promise<string | null>;
  onClose(): void;
}

interface Selection {
  el: Element;
  one: RuleInfo;
  similar: (RuleInfo & { count: number }) | null;
  scope: 'one' | 'similar';
}

const LABELS: Record<EditableColor, string> = { background: 'Background', text: 'Text', border: 'Border' };
/** The page must not react while elements are being picked. */
const BLOCKED = [
  'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend',
];

/** Builds elements one by one: many sites forbid setting HTML from a string. */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { attrs?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const { attrs = {}, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest) as HTMLElementTagNameMap[K];
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}

/** Point at an element, change its colours, see the result at once. */
export class Editor {
  private readonly host = document.createElement('chroma-editor');
  private readonly abort = new AbortController();
  private readonly hoverBox = h('div', { className: 'box', hidden: true }, h('span'));
  private readonly selectedBox = h('div', { className: 'box box--selected', hidden: true });
  private readonly panel = h('div', { className: 'panel', attrs: { role: 'dialog', 'aria-label': 'Edit elements' } });
  private readonly history: EditHistory;
  private hovered: Element | null = null;
  private selection: Selection | null = null;
  private frame = 0;
  private asksToDiscard = false;
  private error = '';

  constructor(rules: readonly ElementRule[], private readonly callbacks: Callbacks) {
    this.history = new EditHistory(rules);
  }

  open(): void {
    const root = this.host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLES);
    root.adoptedStyleSheets = [sheet];
    root.append(this.hoverBox, this.selectedBox, this.panel);
    // Everything outside an open modal dialog is inert, so join it there.
    const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
    (modal ?? document.documentElement).append(this.host);
    this.host.popover = 'manual';
    this.host.showPopover(); // above everything the page can draw
    this.listen();
    this.callbacks.preview(this.history.rules);
    this.render();
    this.panel.tabIndex = -1;
    this.panel.focus();
  }

  close(): void {
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    this.host.remove();
    this.callbacks.onClose();
  }

  // --- Page events ----------------------------------------------------------

  private listen(): void {
    const { signal } = this.abort;
    const capture = { capture: true, signal, passive: false } as const;
    for (const type of BLOCKED) {
      window.addEventListener(type, (event) => {
        if (event.target === this.host) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type === 'click') this.select(editableFrom(event.target as Element));
      }, capture);
      // Clicks in the panel would otherwise count as "outside" for the page's menus and dialogs.
      // Not tied to the signal: the click that closes the editor must not reach the page either.
      this.host.addEventListener(type, (event) => event.stopPropagation());
    }
    window.addEventListener('pointermove', (event) => {
      this.hovered = event.target === this.host ? null : editableFrom(event.target as Element);
      this.draw();
    }, { capture: true, signal, passive: true });
    for (const type of ['keydown', 'keyup', 'keypress']) {
      window.addEventListener(type, (event) => {
        event.stopImmediatePropagation(); // single-key shortcuts of the page must not fire
        if (type === 'keydown') this.onKey(event as KeyboardEvent);
      }, capture);
    }
    const redraw = () => this.draw();
    window.addEventListener('scroll', redraw, { capture: true, passive: true, signal });
    window.addEventListener('resize', redraw, { signal });
  }

  private onKey(event: KeyboardEvent): void {
    const field = this.root.activeElement;
    const isTyping = field instanceof HTMLInputElement && field.type !== 'color';
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.asksToDiscard) return this.askToDiscard(false);
      if (this.selection) return this.select(null);
      return this.cancel();
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !event.shiftKey && !isTyping) {
      event.preventDefault();
      return this.undo();
    }
    if (isTyping || !event.key.startsWith('Arrow') || event.altKey || event.metaKey || event.ctrlKey) return;
    // Arrow keys walk through the page for people who do not use a mouse.
    event.preventDefault();
    const el = this.selection?.el ?? document.body;
    const next = {
      ArrowUp: el === document.body ? null : el.parentElement,
      ArrowDown: el.firstElementChild,
      ArrowLeft: el.previousElementSibling,
      ArrowRight: el.nextElementSibling,
    }[event.key];
    const target = next && next !== this.host && next.getClientRects().length ? next : null;
    if (target && editableFrom(target) === target) {
      this.select(target);
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  private get root(): ShadowRoot {
    return this.panel.getRootNode() as ShadowRoot;
  }

  // --- Selection ------------------------------------------------------------

  private select(el: Element | null): void {
    this.history.commit();
    this.error = '';
    this.asksToDiscard = false;
    if (!el) {
      this.selection = null;
    } else {
      const label = kindOf(el); // saved, so it must not contain text from the page
      const one = { selector: uniqueSelector(el), label };
      const group = similarSelector(el);
      const similar = group && { ...group, label: `${label} and similar` };
      // Reopen an edited group as a group.
      const scope = similar && this.history.find(similar.selector) && !this.history.find(one.selector) ? 'similar' : 'one';
      this.selection = { el, one, similar, scope };
    }
    this.render();
  }

  private setScope(scope: Selection['scope']): void {
    const { selection } = this;
    if (!selection?.similar || selection.scope === scope) return;
    const from = this.target!.selector;
    selection.scope = scope;
    this.history.retarget(from, this.target!);
    this.changed();
  }

  private get target(): RuleInfo | null {
    const s = this.selection;
    if (!s) return null;
    const { selector, label } = s.scope === 'similar' ? s.similar! : s.one;
    return { selector, label };
  }

  // --- Changes --------------------------------------------------------------

  private changed(rebuild = true): void {
    this.error = '';
    this.callbacks.preview(this.history.rules);
    if (rebuild) this.render();
    else this.update();
  }

  private undo(): void {
    this.history.undo();
    this.changed();
  }

  private askToDiscard(asks: boolean): void {
    this.asksToDiscard = asks;
    this.render();
  }

  private cancel(): void {
    if (this.history.isChanged) return this.askToDiscard(true);
    this.discard();
  }

  private discard(): void {
    this.callbacks.preview(null);
    this.close();
  }

  private async save(): Promise<void> {
    const problem = await this.callbacks.save(this.history.rules);
    if (!problem) return this.close();
    this.error = problem;
    this.render();
  }

  // --- Drawing --------------------------------------------------------------

  private draw(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      const selected = this.selection?.el ?? null;
      place(this.selectedBox, selected);
      const hovered = this.hovered === selected ? null : this.hovered;
      place(this.hoverBox, hovered);
      if (hovered) {
        const tag = this.hoverBox.firstElementChild!;
        tag.textContent = describe(hovered);
        tag.classList.toggle('below', hovered.getBoundingClientRect().top < 28);
      }
    });
  }

  /** Parts of the panel that change while a colour is being dragged. */
  private update = (): void => {};

  private render(): void {
    const { selection, history } = this;
    const button = (text: string, onclick: () => void, props: Partial<HTMLButtonElement> = {}) =>
      h('button', { type: 'button', textContent: text, onclick, ...props });

    const content: Node[] = [h('h2', { textContent: 'Edit elements' })];
    this.update = () => {};
    if (selection) content.push(...this.renderSelection(selection, button));
    else {
      content.push(h('p', {}, 'Click anything on the page to change its colours. Press ', h('kbd', {}, 'Esc'), ' to finish.'));
    }

    const undo = button('Undo', () => this.undo(), { disabled: !history.canUndo });
    const resetAll = button('Reset all', () => { history.removeAll(); this.changed(); }, {
      disabled: !history.rules.length, title: 'Remove every edit on this site',
    });
    const save = button('Save', () => void this.save(), { className: 'primary', disabled: !history.isChanged });
    content.push(h('hr'));
    if (this.error) content.push(h('p', { className: 'warning', textContent: this.error, attrs: { role: 'alert' } }));
    if (this.asksToDiscard) {
      content.push(
        h('p', { textContent: 'You have unsaved changes.', attrs: { role: 'alert' } }),
        h('div', { className: 'row' },
          button('Keep editing', () => this.askToDiscard(false), { className: 'grow' }),
          button('Discard changes', () => this.discard(), { className: 'primary' })),
      );
    } else {
      content.push(h('div', { className: 'row' }, undo, resetAll, h('span', { className: 'grow' }), button('Close', () => this.cancel()), save));
    }

    const updateFields = this.update;
    this.update = () => {
      updateFields();
      undo.disabled = !history.canUndo;
      resetAll.disabled = !history.rules.length;
      save.disabled = !history.isChanged;
    };
    const focused = this.root.activeElement;
    const nameOf = (el: Element) => el.getAttribute('aria-label') ?? el.textContent;
    this.panel.replaceChildren(...content);
    if (focused) {
      // Keep keyboard users where they were, although the panel was rebuilt.
      const same = [...this.panel.querySelectorAll<HTMLElement>('button,input')].find((el) => nameOf(el) === nameOf(focused));
      (same && !same.matches(':disabled') ? same : this.panel).focus({ preventScroll: true });
    }
    this.update();
    this.avoidSelection();
    this.draw();
  }

  private renderSelection(
    { el, similar, scope }: Selection,
    button: (text: string, onclick: () => void, props?: Partial<HTMLButtonElement>) => HTMLButtonElement,
  ): Node[] {
    const { history } = this;
    const target = this.target!;
    const nodes: Node[] = [h('div', { className: 'name', textContent: describe(el), title: target.selector })];
    if (similar) {
      const choice = (value: Selection['scope'], text: string) => {
        const b = button(text, () => this.setScope(value));
        b.setAttribute('aria-pressed', String(scope === value));
        return b;
      };
      nodes.push(
        h('div', { className: 'scope', attrs: { role: 'group', 'aria-label': 'Apply to' } },
          choice('one', 'Only this'), choice('similar', `All ${similar.count} similar`)),
      );
    }

    const updates: (() => void)[] = [];
    const warning = h('p', { className: 'warning', attrs: { role: 'status' } });
    const before = appearanceOf(el);
    const fields = EDITABLE.map((key) => {
      const disabled = key === 'border' && !before.hasBorder;
      const set = (color: string) => {
        history.setColor(target, key, color, before.hasGradient || history.find(target.selector)?.flatten);
        this.changed(false);
      };
      const swatch = h('input', {
        type: 'color', disabled, attrs: { 'aria-label': `Pick a colour for ${LABELS[key]}` },
        oninput: () => set(swatch.value),
        onchange: () => history.commit(),
      });
      const text = h('input', {
        className: 'hex', disabled, maxLength: 9, spellcheck: false, attrs: { 'aria-label': `${LABELS[key]} HEX` },
        oninput: () => {
          const color = normalizeHex(text.value);
          text.setAttribute('aria-invalid', String(!color));
          if (color) set(color);
        },
        onblur: () => { history.commit(); this.update(); },
      });
      const clear = button('Clear', () => { history.clearColor(target.selector, key); this.changed(); }, { className: 'clear' });
      clear.setAttribute('aria-label', `Clear ${LABELS[key]}`);
      updates.push(() => {
        const chosen = history.find(target.selector)?.[key];
        const color = chosen ?? appearanceOf(el).colors[key];
        swatch.value = color;
        if (this.root.activeElement !== text) {
          text.value = color;
          text.removeAttribute('aria-invalid');
        }
        clear.hidden = chosen === undefined;
      });
      return h('div', { className: 'field', title: disabled ? 'This element has no border' : '' }, swatch, LABELS[key], text, clear);
    });
    const reset = button('Reset element', () => { history.remove(target.selector); this.changed(); });
    updates.push(() => {
      const rule = history.find(target.selector);
      reset.disabled = !rule;
      const { contrast } = appearanceOf(el);
      const isPoor = rule !== undefined && (rule.text || rule.background) && contrast !== null && contrast < 4.5;
      warning.hidden = !isPoor;
      if (isPoor) warning.textContent = `Hard to read: contrast is ${(Math.floor(contrast * 10) / 10).toFixed(1)}:1, aim for 4.5:1.`;
    });
    this.update = () => updates.forEach((fn) => fn());

    nodes.push(
      h('div', { className: 'fields' }, ...fields),
      warning,
      h('div', { className: 'row' },
        button('Select parent', () => this.select(editableFrom(el.parentElement)), { disabled: el === document.body }),
        reset),
    );
    return nodes;
  }

  /** Moves the panel to the other side when it would cover what is being edited. */
  private avoidSelection(): void {
    const box = this.selection?.el.getBoundingClientRect();
    const isRight = box && box.left > innerWidth / 2 && box.bottom > innerHeight - this.panel.offsetHeight - 32;
    this.panel.classList.toggle('left', Boolean(isRight));
  }
}

function place(box: HTMLElement, el: Element | null): void {
  box.hidden = !el?.isConnected;
  if (!el?.isConnected) return;
  const { left, top, width, height } = el.getBoundingClientRect();
  Object.assign(box.style, { left: `${left - 3}px`, top: `${top - 3}px`, width: `${width + 6}px`, height: `${height + 6}px` });
}
