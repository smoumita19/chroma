import { cleanName, normalizeHex } from '../themes/customThemes';
import type { EditableColor, ElementRule, SiteEdits } from '../types/settings';

export const EDITABLE: readonly EditableColor[] = ['background', 'text', 'border'];
export const MAX_RULES_PER_SITE = 200;
const MAX_SITES = 1000;
/** Excludes the characters that could end a selector and start other CSS. */
const SELECTOR = /^[^{}<;@]{1,1000}$/;

export const isSafeSelector = (value: unknown): value is string => typeof value === 'string' && SELECTOR.test(value);

/** Keeps valid rules, the last one for each selector, and drops everything else. */
export function sanitizeRules(value: unknown): ElementRule[] {
  if (!Array.isArray(value)) return [];
  const rules = new Map<string, ElementRule>();
  for (const item of value.slice(0, MAX_RULES_PER_SITE)) {
    if (typeof item !== 'object' || item === null) continue;
    const raw = item as Record<string, unknown>;
    if (!isSafeSelector(raw.selector)) continue;
    const rule: ElementRule = { selector: raw.selector, label: cleanName(raw.label) || 'element' };
    for (const key of EDITABLE) {
      const color = normalizeHex(raw[key]);
      if (color) rule[key] = color;
    }
    if (rule.background && raw.flatten === true) rule.flatten = true;
    if (EDITABLE.some((key) => rule[key])) rules.set(rule.selector, rule);
  }
  return [...rules.values()];
}

export function sanitizeEdits(value: unknown, isHost: (host: string) => boolean): Record<string, SiteEdits> {
  const edits: Record<string, SiteEdits> = {};
  if (typeof value !== 'object' || value === null) return edits;
  for (const [host, item] of Object.entries(value).slice(0, MAX_SITES)) {
    if (!isHost(host) || typeof item !== 'object' || item === null) continue;
    const rules = sanitizeRules((item as Record<string, unknown>).rules);
    if (rules.length) edits[host] = { enabled: (item as Record<string, unknown>).enabled !== false, rules };
  }
  return edits;
}
