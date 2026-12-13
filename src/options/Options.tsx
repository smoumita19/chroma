import { useState } from 'react';
import { Logo } from '../components/Logo';
import { Switch } from '../components/Switch';
import { ThemePicker } from '../components/ThemePicker';
import { ThemePreview } from '../components/ThemePreview';
import { paletteOf, uiVariables } from '../components/uiTheme';
import { useAllSitesAccess } from '../hooks/useAllSitesAccess';
import { useSettings } from '../hooks/useSettings';
import { allSitesThemeId, DEFAULT_SETTINGS, withEdits, withoutSite, withTheme } from '../storage/settings';
import { ScheduleFields } from './ScheduleFields';
import { BUILTIN_THEMES, ORIGINAL_THEME_ID, themeName } from '../themes/builtin';
import { requestAccess } from '../utils/access';
import { ALL_ORIGINS } from '../utils/site';
import { studioUrl } from '../utils/studioLink';

export function Options() {
  const [settings, update] = useSettings();
  const access = useAllSitesAccess();
  const [confirmReset, setConfirmReset] = useState(false);
  if (!settings || access === null) return null;

  const themeId = allSitesThemeId(settings);
  const custom = settings.customThemes;
  const palette = paletteOf(themeId, custom);
  const { schedule } = settings;
  const edited = Object.entries(settings.edits).sort(([a], [b]) => a.localeCompare(b));
  const sites = Object.entries(settings.sites).sort(([a], [b]) => a.localeCompare(b));

  const pickGlobal = (id: string) => {
    void update((s) => withTheme(s, 'global', null, id));
    if (id !== ORIGINAL_THEME_ID) void requestAccess('global', null);
  };

  const reset = () => {
    setConfirmReset(false);
    void update((s) => ({ ...DEFAULT_SETTINGS, customThemes: s.customThemes }));
  };

  return (
    <div className="page" style={uiVariables(palette)}>
      <div className="page__inner">
        <header className="page__head">
          <Logo size={32} />
          <h1>CHROMA</h1>
          <label className="page__switch">
            <span>{settings.enabled ? 'On' : 'Off'}</span>
            <Switch
              checked={settings.enabled}
              label="Turn CHROMA on or off"
              onChange={(enabled) => void update((s) => ({ ...s, enabled }))}
            />
          </label>
        </header>

        <main>
          <section aria-labelledby="all-sites">
            <h2 id="all-sites">Theme for all sites</h2>
            <p className="hint">Used everywhere, except on sites with their own theme below.</p>
            <ScheduleFields
              schedule={schedule}
              custom={custom}
              onChange={(change) => {
                void update((s) => ({ ...s, schedule: { ...s.schedule, ...change } }));
                // Only a click can ask for access, and only switching the mode is always one.
                if (change.mode && change.mode !== 'off') void requestAccess('global', null);
              }}
            />
            <div className="gallery" data-single={schedule.mode !== 'off' || undefined}>
              {schedule.mode === 'off' && (
                <ThemePicker value={themeId} custom={custom} label="Theme for all sites" onChange={pickGlobal} />
              )}
              <ThemePreview palette={palette} name={themeName(themeId, custom)} />
            </div>
            <p className="after">
              <a className="button button--quiet" href={studioUrl(themeId, null)} target="_blank" rel="noreferrer">
                Open Theme Studio
              </a>
            </p>
          </section>

          <section aria-labelledby="sites">
            <h2 id="sites">Sites with their own theme</h2>
            {sites.length === 0 ? (
              <p className="hint">None yet. Open CHROMA on a site, choose “This site” and pick a theme.</p>
            ) : (
              <ul className="sites">
                {sites.map(([site, id]) => (
                  <li key={site}>
                    <span className="sites__chip" style={{ background: paletteOf(id, custom).accent }} />
                    <span className="sites__name">{site}</span>
                    <select
                      value={id}
                      aria-label={`Theme for ${site}`}
                      onChange={(e) => {
                        const next = e.target.value;
                        void update((s) => withTheme(s, 'site', site, next));
                      }}
                    >
                      <option value={ORIGINAL_THEME_ID}>Original (never themed)</option>
                      {[...custom, ...BUILTIN_THEMES].map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button button--quiet"
                      aria-label={`Remove ${site}`}
                      onClick={() => void update((s) => withoutSite(s, site))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {edited.length > 0 && (
            <section aria-labelledby="edited">
              <h2 id="edited">Edited elements</h2>
              <p className="hint">Colours you changed with “Edit elements”. Open the site and choose it again to change them.</p>
              <ul className="sites">
                {edited.map(([site, { enabled, rules }]) => (
                  <li key={site}>
                    <span className="sites__name" title={rules.map((r) => r.label).join(', ')}>
                      {site}
                    </span>
                    <span className="sites__note">
                      {rules.length} {rules.length === 1 ? 'edit' : 'edits'}
                      {!enabled && ', paused'}
                    </span>
                    <button
                      type="button"
                      className="button button--quiet"
                      aria-label={`Remove edits on ${site}`}
                      onClick={() => void update((s) => withEdits(s, site, []))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="access">
            <h2 id="access">Site access</h2>
            <p className="hint">
              {access
                ? 'CHROMA can recolour every site you open. Page content never leaves your device.'
                : 'CHROMA only runs on sites you have allowed. The all-sites theme needs access to every site.'}
            </p>
            <button
              type="button"
              className="button"
              onClick={() =>
                void (access
                  ? chrome.permissions.remove({ origins: ALL_ORIGINS })
                  : requestAccess('global', null))
              }
            >
              {access ? 'Remove access to all sites' : 'Allow on all sites'}
            </button>
          </section>

          <section aria-labelledby="reset">
            <h2 id="reset">Reset</h2>
            <p className="hint">Removes your all-sites theme, day and night schedule, every site’s own theme and all edited elements. Themes you made are kept.</p>
            {confirmReset ? (
              <div className="row">
                <button type="button" className="button" onClick={reset}>
                  Yes, reset everything
                </button>
                <button type="button" className="button button--quiet" autoFocus onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="button button--quiet" onClick={() => setConfirmReset(true)}>
                Reset all settings
              </button>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
