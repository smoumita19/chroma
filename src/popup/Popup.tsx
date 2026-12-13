import { useLayoutEffect, useRef, useState } from 'react';
import { Logo } from '../components/Logo';
import { Switch } from '../components/Switch';
import { ThemePicker } from '../components/ThemePicker';
import { ThemePreview } from '../components/ThemePreview';
import { paletteOf, uiVariables } from '../components/uiTheme';
import { useActiveTab, type ActiveTab } from '../hooks/useActiveTab';
import { useSettings } from '../hooks/useSettings';
import { editTab, ensureTab } from '../messaging/messages';
import { activeRules, allSitesThemeId, chosenThemeId, withOriginal, withTheme } from '../storage/settings';
import { ORIGINAL_THEME_ID, themeName } from '../themes/builtin';
import type { Scope, Settings } from '../types/settings';
import { requestAccess } from '../utils/access';
import { studioUrl } from '../utils/studioLink';
import { lastLook, rememberLook } from './lastLook';

export function Popup() {
  const [settings, update] = useSettings();
  const tab = useActiveTab();

  // A separate component, so the real popup is a new element and does not fade in from the placeholder.
  if (!settings || !tab) return <div className="popup" aria-busy="true" style={lastLook()} />;
  return <LoadedPopup settings={settings} update={update} tab={tab} />;
}

interface Props {
  settings: Settings;
  update: (change: (s: Settings) => Settings) => Promise<void>;
  tab: ActiveTab;
}

function LoadedPopup({ settings, update, tab }: Props) {
  const [pickedScope, setScope] = useState<Scope | null>(null);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);

  const { site } = tab;
  // Open on the scope that decides what this page looks like now.
  const scope: Scope =
    site === null ? 'global' : (pickedScope ?? (allSitesThemeId(settings) !== ORIGINAL_THEME_ID && !(site in settings.sites) ? 'global' : 'site'));
  const themeId = scope === 'site' && site ? chosenThemeId(settings, site) : allSitesThemeId(settings);
  const editCount = activeRules(settings, site).length;
  const palette = paletteOf(themeId, settings.customThemes);

  useLayoutEffect(() => {
    // A notice is gone the next time, and so is the height it adds.
    if (root.current && !notice) rememberLook(palette.background, root.current.offsetHeight);
  }, [palette.background, notice, settings]);

  const applyTheme = async (id: string, target: Scope) => {
    setNotice('');
    const isOriginal = id === ORIGINAL_THEME_ID;
    const saved = update((s) => ({ ...withTheme(s, target, site, id), enabled: isOriginal ? s.enabled : true }));
    if (isOriginal) return saved;

    // Chrome only shows the permission prompt while handling a click, so ask
    // before awaiting anything. The choice is already being saved in case the
    // prompt closes this popup; the service worker then finishes the job.
    const granted = await requestAccess(target, site);
    await saved;
    if (tab.id !== null && site) {
      const result = await ensureTab(tab.id);
      if (!result.ok) return setNotice('Chrome does not let extensions change this page.');
    }
    if (!granted) {
      setNotice(
        target === 'global'
          ? 'Without access to all sites, this only applies here until you leave the site.'
          : `Without access to ${site}, this only lasts until you leave the site.`,
      );
    }
  };

  const editElements = async () => {
    if (tab.id === null || !site) return;
    void update((s) => ({ ...s, enabled: true }));
    // Access already works for this tab through the toolbar click; asking lets the
    // edits come back on later visits. Both must start before anything is awaited.
    const opened = editTab(tab.id);
    const access = requestAccess('site', site);
    const result = await opened;
    if (!result.ok) return setNotice('Chrome does not let extensions change this page.');
    await access;
    window.close();
  };

  const setEnabled = (enabled: boolean) => {
    void update((s) => ({ ...s, enabled }));
    if (enabled && tab.id !== null && site) void ensureTab(tab.id);
  };

  return (
    <div ref={root} className="popup" style={uiVariables(palette)} data-off={!settings.enabled || undefined}>
      <header className="popup__head">
        <Logo />
        <h1>CHROMA</h1>
        <Switch checked={settings.enabled} label="Turn CHROMA on or off" onChange={setEnabled} />
      </header>

      <main>
        <div className="site">
          <p className="site__name" title={site ?? undefined}>
            {site ?? 'This page can’t be themed'}
          </p>
          <p className="site__status" role="status">
            {statusText(settings, site)}
          </p>
        </div>

        <div className="scope" role="group" aria-label="Apply theme to">
          <button type="button" aria-pressed={scope === 'site'} disabled={!site} onClick={() => setScope('site')}>
            This site
          </button>
          <button type="button" aria-pressed={scope === 'global'} onClick={() => setScope('global')}>
            All sites
          </button>
        </div>

        <ThemePreview palette={palette} name={themeName(themeId, settings.customThemes)} />
        <ThemePicker
          value={themeId}
          custom={settings.customThemes}
          label="Theme"
          onChange={(id) => void applyTheme(id, scope)}
        />
        {notice && (
          <p className="notice" role="alert">
            {notice}
          </p>
        )}
      </main>

      <footer className="popup__foot">
        <button
          type="button"
          className="button"
          onClick={() => void chrome.tabs.create({ url: studioUrl(themeId, site) })}
        >
          Customize theme
        </button>
        <button type="button" className="button button--quiet" disabled={!site} onClick={() => void editElements()}>
          Edit elements
        </button>
        <button
          type="button"
          className="button button--quiet"
          disabled={!site || (chosenThemeId(settings, site) === ORIGINAL_THEME_ID && !editCount)}
          onClick={() => site && void update((s) => withOriginal(s, site))}
        >
          Restore original
        </button>
        <button type="button" className="button button--quiet" onClick={() => void chrome.runtime.openOptionsPage()}>
          Settings
        </button>
      </footer>
    </div>
  );
}

function statusText(settings: Settings, site: string | null): string {
  if (!settings.enabled) return 'CHROMA is off. Every site shows its own colours.';
  if (!site) return 'Chrome keeps its own pages off limits. You can still set a theme for all sites.';
  const name = themeName(chosenThemeId(settings, site), settings.customThemes);
  const edits = activeRules(settings, site).length;
  const suffix = edits ? `, ${edits} ${edits === 1 ? 'edit' : 'edits'}` : '';
  if (site in settings.sites) return (name === 'Original' ? 'Always original on this site' : `${name} on this site`) + suffix;
  if (name === 'Original') return `Original colours${suffix}`;
  return `${name}, from your ${settings.schedule.mode === 'off' ? 'all-sites theme' : 'day and night themes'}${suffix}`;
}
