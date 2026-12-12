import { findTheme, ORIGINAL_THEME_ID } from '../themes/builtin';
import { sanitizeCustomThemes } from '../themes/customThemes';
import { sanitizeEdits } from './edits';
import { DEFAULT_SCHEDULE, isNight, now, sanitizeSchedule, type Moment } from './schedule';
import type { ElementRule, Scope, Settings } from '../types/settings';
import type { Theme } from '../types/theme';

const KEY = 'settings';
const LOCK = 'chroma-settings';
const MAX_SITES = 5000;
const isHost = (host: string): boolean => host.length <= 253 && HOST.test(host) && host !== '__proto__';
const HOST = /^(\[[0-9a-f:.]+\]|[a-z0-9_](?:[a-z0-9._-]*[a-z0-9_])?)$/i;

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  enabled: true,
  globalThemeId: ORIGINAL_THEME_ID,
  sites: {},
  customThemes: [],
  schedule: DEFAULT_SCHEDULE,
  edits: {},
};

/** Accepts anything and returns valid settings, dropping what it does not recognise. */
export function sanitizeSettings(input: unknown): Settings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const customThemes = sanitizeCustomThemes(raw.customThemes);
  const themeId = (value: unknown) =>
    typeof value === 'string' && (value === ORIGINAL_THEME_ID || findTheme(value, customThemes)) ? value : null;

  const sites: Record<string, string> = {};
  if (typeof raw.sites === 'object' && raw.sites !== null) {
    for (const [host, value] of Object.entries(raw.sites).slice(0, MAX_SITES)) {
      const id = themeId(value);
      if (id && isHost(host)) sites[host] = id;
    }
  }
  return {
    version: 1,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    globalThemeId: themeId(raw.globalThemeId) ?? ORIGINAL_THEME_ID,
    sites,
    customThemes,
    schedule: sanitizeSchedule(raw.schedule, themeId),
    edits: sanitizeEdits(raw.edits, isHost),
  };
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(KEY);
  return sanitizeSettings(stored[KEY]);
}

/** Read-modify-write under a lock, so popup and settings page cannot overwrite each other. */
export function updateSettings(change: (current: Settings) => Settings): Promise<Settings> {
  return navigator.locks.request(LOCK, async () => {
    const next = sanitizeSettings(change(await loadSettings()));
    await chrome.storage.local.set({ [KEY]: next });
    return next;
  });
}

/** Calls back with every later change. Returns an unsubscribe function. */
export function watchSettings(callback: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes[KEY]) callback(sanitizeSettings(changes[KEY].newValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

// --- Pure transitions -----------------------------------------------------

/** The theme that applies to a website right now. */
export function resolveThemeId(settings: Settings, site: string | null, moment: Moment = now()): string {
  if (!settings.enabled || site === null) return ORIGINAL_THEME_ID;
  return chosenThemeId(settings, site, moment);
}

/** The theme chosen for a website, ignoring the master switch. */
export function chosenThemeId(settings: Settings, site: string, moment: Moment = now()): string {
  return Object.hasOwn(settings.sites, site) ? settings.sites[site]! : allSitesThemeId(settings, moment);
}

/** The all-sites theme in effect now, which the schedule may decide. */
export function allSitesThemeId({ schedule, globalThemeId }: Settings, moment: Moment = now()): string {
  if (schedule.mode === 'off') return globalThemeId;
  return isNight(schedule, moment) ? schedule.night : schedule.day;
}

/** The colours given to elements of a website, if they should be visible now. */
export function activeRules(settings: Settings, site: string | null): readonly ElementRule[] {
  const edits = site !== null && Object.hasOwn(settings.edits, site) ? settings.edits[site]! : null;
  return settings.enabled && edits?.enabled ? edits.rules : [];
}

/**
 * Picking a theme for all websites also drops the current website's own choice;
 * otherwise the click would appear to do nothing on the page being looked at.
 * While a schedule runs, it changes the half (day or night) that is in effect.
 */
export function withTheme(
  settings: Settings,
  scope: Scope,
  site: string | null,
  themeId: string,
  moment: Moment = now(),
): Settings {
  const base = site && themeId !== ORIGINAL_THEME_ID ? withEditsEnabled(settings, site, true) : settings;
  if (scope === 'site') return site ? { ...base, sites: { ...base.sites, [site]: themeId } } : base;
  const rest = site ? withoutSite(base, site) : base;
  const { schedule } = rest;
  if (schedule.mode === 'off') return { ...rest, globalThemeId: themeId };
  return { ...rest, schedule: { ...schedule, [isNight(schedule, moment) ? 'night' : 'day']: themeId } };
}

/** Back to the site's own look: no theme, and element edits put aside (not deleted). */
export const withOriginal = (settings: Settings, site: string): Settings =>
  withEditsEnabled(withTheme(settings, 'site', site, ORIGINAL_THEME_ID), site, false);

export function withEdits(settings: Settings, site: string, rules: readonly ElementRule[]): Settings {
  const { [site]: _old, ...edits } = settings.edits;
  return { ...settings, edits: rules.length ? { ...edits, [site]: { enabled: true, rules: [...rules] } } : edits };
}

function withEditsEnabled(settings: Settings, site: string, enabled: boolean): Settings {
  const edits = Object.hasOwn(settings.edits, site) ? settings.edits[site]! : null;
  return edits ? { ...settings, edits: { ...settings.edits, [site]: { ...edits, enabled } } } : settings;
}

/** Adds a custom theme, or replaces the one with the same id. */
export function withCustomTheme(settings: Settings, theme: Theme): Settings {
  const exists = settings.customThemes.some((t) => t.id === theme.id);
  const customThemes = exists
    ? settings.customThemes.map((t) => (t.id === theme.id ? theme : t))
    : [...settings.customThemes, theme];
  return { ...settings, customThemes };
}

/** Sites that used the theme go back to following the all-sites theme. */
export function withoutCustomTheme(settings: Settings, id: string): Settings {
  const { schedule } = settings;
  const orOriginal = (themeId: string) => (themeId === id ? ORIGINAL_THEME_ID : themeId);
  return {
    ...settings,
    schedule: { ...schedule, day: orOriginal(schedule.day), night: orOriginal(schedule.night) },
    customThemes: settings.customThemes.filter((t) => t.id !== id),
    globalThemeId: orOriginal(settings.globalThemeId),
    sites: Object.fromEntries(Object.entries(settings.sites).filter(([, themeId]) => themeId !== id)),
  };
}

export function withoutSite(settings: Settings, site: string): Settings {
  const { [site]: _removed, ...sites } = settings.sites;
  return { ...settings, sites };
}
