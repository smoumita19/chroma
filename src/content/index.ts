import { ElementEdits } from '../engine/elementEdits';
import { ThemeEngine } from '../engine/themeEngine';
import { isPing } from '../messaging/messages';
import { activeRules, loadSettings, resolveThemeId, watchSettings } from '../storage/settings';
import { findTheme } from '../themes/builtin';
import type { ElementRule, Settings } from '../types/settings';
import { siteKey } from '../utils/site';
import { holdFirstPaint } from './firstPaint';
import { ScheduleClock } from './scheduleClock';

const TAKEOVER_EVENT = 'chroma:takeover';
const MIN_FRAME_SIZE = 40;

declare global {
  interface Window {
    __chromaRunning?: boolean;
    /** For the element editor, which runs in the same isolated world. Web pages cannot see it. */
    __chromaEdits?: {
      saved(): readonly ElementRule[];
      /** Shows unsaved rules; null goes back to the saved ones. */
      preview(rules: readonly ElementRule[] | null): void;
      /** Keeps the preview until the saved rules arrive, so nothing flickers in between. */
      keepUntilSaved(): void;
    };
  }
}

/** Frames use the theme of the page they are embedded in. */
function topSite(): string | null {
  if (window === window.top) return siteKey(location.href);
  const { ancestorOrigins } = location;
  return siteKey(ancestorOrigins[ancestorOrigins.length - 1]);
}

function main(): void {
  if (window.__chromaRunning) return;
  if (document.contentType && !/html|xml/.test(document.contentType)) return;
  window.__chromaRunning = true;

  const site = topSite();
  const abort = new AbortController();
  const { signal } = abort;
  let engine: ThemeEngine | null = null;
  let revision = 0;
  let current: Settings | null = null;
  let previewed: readonly ElementRule[] | null = null;
  let previewEndsOnChange = false;

  // Selectors are made for the page itself, so frames are left out.
  const edits = window === window.top ? new ElementEdits() : null;
  const showEdits = () => {
    const affected = edits?.set(previewed ?? (current ? activeRules(current, site) : [])) ?? [];
    engine?.refresh(affected);
  };
  const clock = new ScheduleClock(() => current && apply(current), signal);

  const apply = (settings: Settings) => {
    if (signal.aborted) return;
    current = settings;
    clock.follow(settings.enabled ? settings.schedule : null);
    const theme = findTheme(resolveThemeId(settings, site), settings.customThemes);
    // Tracking pixels and other tiny frames are not worth any work.
    const tooSmall = window !== window.top && (innerWidth < MIN_FRAME_SIZE || innerHeight < MIN_FRAME_SIZE);
    if (!theme || (tooSmall && !engine)) {
      engine?.stop();
      engine = null;
    } else if (engine) {
      engine.setPalette(theme.palette);
    } else {
      engine = new ThemeEngine(theme.palette, edits);
      engine.start();
    }
    showEdits();
  };

  if (edits) {
    window.__chromaEdits = {
      saved: () => (current && site !== null && Object.hasOwn(current.edits, site) ? current.edits[site]!.rules : []),
      preview: (rules) => {
        previewed = rules;
        previewEndsOnChange = false;
        showEdits();
      },
      keepUntilSaved: () => {
        previewEndsOnChange = true;
      },
    };
  }

  const reload = async () => {
    const mine = ++revision;
    const settings = await loadSettings();
    if (mine === revision) apply(settings); // a newer change may have arrived meanwhile
  };

  const stopWatching = watchSettings((settings) => {
    revision++;
    if (previewEndsOnChange) previewed = null;
    apply(settings);
  });
  const onMessage = (message: unknown, _sender: unknown, respond: (r: boolean) => void) => {
    if (isPing(message)) respond(true);
  };
  chrome.runtime.onMessage.addListener(onMessage);

  // After an extension update the old script is orphaned; the new one asks it to leave.
  document.dispatchEvent(new CustomEvent(TAKEOVER_EVENT));
  document.addEventListener(
    TAKEOVER_EVENT,
    () => {
      abort.abort();
      engine?.stop();
      engine = null;
      edits?.set([]);
      if (chrome.runtime?.id) {
        stopWatching();
        chrome.runtime.onMessage.removeListener(onMessage);
      }
    },
    { once: true },
  );

  // Pages restored from the back/forward cache may have missed changes.
  window.addEventListener('pageshow', (event) => void (event.persisted && reload()), { signal });
  if (window !== window.top) {
    window.addEventListener('resize', () => void (!engine && reload()), { signal });
  }
  const release = holdFirstPaint();
  void reload().finally(release);
}

main();
