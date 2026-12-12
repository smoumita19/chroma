import type { EditableColor, ElementRule } from '../types/settings';

export type RuleInfo = Pick<ElementRule, 'selector' | 'label'>;

const MAX_STEPS = 100;

/** The rules being edited, with undo. Dragging in a colour picker counts as one step. */
export class EditHistory {
  private past: (readonly ElementRule[])[] = [];
  private openStep: string | null = null;
  private readonly initial: string;

  constructor(private current: readonly ElementRule[]) {
    this.initial = JSON.stringify(current);
  }

  get rules(): readonly ElementRule[] {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get isChanged(): boolean {
    return JSON.stringify(this.current) !== this.initial;
  }

  find(selector: string): ElementRule | undefined {
    return this.current.find((rule) => rule.selector === selector);
  }

  setColor(info: RuleInfo, key: EditableColor, color: string, flatten = false): void {
    const old = this.find(info.selector);
    const rule: ElementRule = { ...old, ...info, [key]: color, ...(key === 'background' && flatten && { flatten: true }) };
    this.change(old ? this.current.map((r) => (r === old ? rule : r)) : [...this.current, rule], `${info.selector}|${key}`);
  }

  /** Ends the current step, e.g. when the colour picker is released. */
  commit(): void {
    this.openStep = null;
  }

  clearColor(selector: string, key: EditableColor): void {
    const old = this.find(selector);
    if (!old || old[key] === undefined) return;
    const rule: ElementRule = { ...old };
    delete rule[key];
    if (key === 'background') delete rule.flatten;
    const isEmpty = rule.background === undefined && rule.text === undefined && rule.border === undefined;
    this.change(this.current.flatMap((r) => (r !== old ? [r] : isEmpty ? [] : [rule])));
  }

  remove(selector: string): void {
    if (this.find(selector)) this.change(this.current.filter((r) => r.selector !== selector));
  }

  removeAll(): void {
    if (this.current.length) this.change([]);
  }

  /** Moves a rule to another selector: from one element to all similar ones, or back. */
  retarget(from: string, to: RuleInfo): void {
    const old = this.find(from);
    if (!old || from === to.selector) return;
    const rest = this.current.filter((r) => r !== old && r.selector !== to.selector);
    this.change([...rest, { ...this.find(to.selector), ...old, ...to }]);
  }

  undo(): void {
    this.current = this.past.pop() ?? this.current;
    this.openStep = null;
  }

  private change(next: readonly ElementRule[], step: string | null = null): void {
    if (step === null || step !== this.openStep) {
      this.past.push(this.current);
      if (this.past.length > MAX_STEPS) this.past.shift();
    }
    this.openStep = step;
    this.current = next;
  }
}
