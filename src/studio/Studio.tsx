import { useEffect, useRef, useState } from 'react';
import { Logo } from '../components/Logo';
import { NEUTRAL_PALETTE, uiVariables } from '../components/uiTheme';
import { useSettings } from '../hooks/useSettings';
import { allSitesThemeId, chosenThemeId, withCustomTheme, withoutCustomTheme, withTheme } from '../storage/settings';
import { BUILTIN_THEMES, findTheme, isBuiltIn } from '../themes/builtin';
import { baseOf, cleanName, copyTheme, matchPalette, MAX_CUSTOM_THEMES, MAX_NAME_LENGTH, PALETTE_FIELDS, samePalette, uniqueName } from '../themes/customThemes';
import type { Scope } from '../types/settings';
import type { Theme, ThemePalette } from '../types/theme';
import { requestAccess } from '../utils/access';
import { readStudioHash } from '../utils/studioLink';
import { ColorField } from './ColorField';
import { editDraft, isChanged, withoutDraft, type Draft, type Drafts } from './drafts';
import { Readability } from './Readability';
import { SamplePage } from './SamplePage';
import { describeImport, downloadThemes, readThemeFile } from './themeFiles';
import { ThemeList } from './ThemeList';

const GROUPS: readonly { title: string; keys: readonly (keyof ThemePalette)[] }[] = [
  { title: 'Backgrounds', keys: ['background', 'surface', 'sidebar', 'card'] },
  { title: 'Text', keys: ['text', 'textMuted', 'link'] },
  { title: 'Details', keys: ['button', 'border', 'accent'] },
];
const labelOf = (key: keyof ThemePalette) => PALETTE_FIELDS.find((f) => f.key === key)!.label;

export function Studio() {
  const [settings, update] = useSettings();
  const [link] = useState(() => readStudioHash(location.hash));
  const [selectedId, setSelectedId] = useState(link.themeId ?? '');
  const [drafts, setDrafts] = useState<Drafts>({});
  const [message, setMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);

  const custom = settings?.customThemes ?? [];
  const hasUnsaved = [...custom, ...BUILTIN_THEMES].some((t) => isChanged(t, drafts[t.id]));
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  if (!settings) return null;

  // "Original" has no colours to edit, and a theme may have been deleted elsewhere.
  const theme = findTheme(selectedId, custom) ?? custom[0] ?? BUILTIN_THEMES[0]!;
  const builtIn = isBuiltIn(theme.id);
  const draft: Draft = drafts[theme.id] ?? { name: theme.name, palette: theme.palette };
  const changed = isChanged(theme, drafts[theme.id]);
  const name = cleanName(draft.name);
  const isFull = custom.length >= MAX_CUSTOM_THEMES;
  const base = baseOf(theme);

  const say = (text: string, isError = false) => setMessage({ text, isError });
  const edit = (change: Partial<Draft>) => {
    setMessage(null);
    setDrafts((d) => editDraft(d, theme, change));
  };
  const setColor = (key: keyof ThemePalette, color: string) => edit({ palette: { ...draft.palette, [key]: color } });

  const select = (id: string) => {
    setMessage(null);
    setSelectedId(id);
  };

  const add = async (created: Theme, text: string) => {
    if (isFull) return say(`You have ${MAX_CUSTOM_THEMES} themes, the most CHROMA can hold. Delete one first.`, true);
    await update((s) => withCustomTheme(s, created));
    setSelectedId(created.id);
    say(text);
  };

  const save = async () => {
    if (builtIn) {
      const created = copyTheme({ ...theme, palette: draft.palette }, custom, name === theme.name ? undefined : name);
      if (!isFull) setDrafts((d) => withoutDraft(d, theme.id));
      return add(created, `Saved “${created.name}” to your themes.`);
    }
    const others = custom.filter((t) => t.id !== theme.id);
    const saved: Theme = { ...theme, name: uniqueName(name, others), palette: draft.palette };
    await update((s) => withCustomTheme(s, saved));
    setDrafts((d) => withoutDraft(d, theme.id));
    say('Saved. Open tabs that use this theme are already updated.');
  };

  const create = async () => {
    const created = copyTheme({ id: '', name: 'My theme', palette: NEUTRAL_PALETTE }, custom, 'My theme');
    await add(created, 'New theme created. Give it a name and choose its colours.');
    nameInput.current?.focus();
    nameInput.current?.select();
  };

  const duplicate = () => {
    const created = copyTheme({ ...theme, palette: draft.palette }, custom, `${name || theme.name} copy`);
    return add(created, `Created “${created.name}”.`);
  };

  const remove = async () => {
    deleteDialog.current?.close();
    await update((s) => withoutCustomTheme(s, theme.id));
    setDrafts((d) => withoutDraft(d, theme.id));
    setSelectedId('');
    say(`Deleted “${theme.name}”.`);
  };

  const importFile = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const result = await readThemeFile(picked, custom);
      if (result.themes.length) {
        await update((s) => result.themes.reduce(withCustomTheme, s));
        setSelectedId(result.themes[0]!.id);
      }
      say(describeImport(result), !result.themes.length);
    } catch (error) {
      say(error instanceof Error ? error.message : 'This file could not be read.', true);
    }
  };

  const use = async (scope: Scope) => {
    const saved = update((s) => ({ ...withTheme(s, scope, link.site, theme.id), enabled: true }));
    const granted = await requestAccess(scope, link.site); // must come before any await
    await saved;
    const where = scope === 'global' ? 'all sites' : link.site;
    if (granted) say(`“${theme.name}” is now used on ${where}.`);
    else say(`Chosen for ${where}, but CHROMA needs your permission to run there.`, true);
  };

  const usedOnSite = link.site !== null && settings.enabled && chosenThemeId(settings, link.site) === theme.id;
  const usedEverywhere = settings.enabled && allSitesThemeId(settings) === theme.id;
  const isAllSitesChoice = [settings.globalThemeId, settings.schedule.day, settings.schedule.night].includes(theme.id);
  const siteCount = Object.values(settings.sites).filter((id) => id === theme.id).length;

  return (
    <div className="studio" style={uiVariables(NEUTRAL_PALETTE)}>
      <header className="studio__head">
        <Logo size={28} />
        <h1>Theme Studio</h1>
        <button type="button" className="button button--quiet" onClick={() => file.current?.click()}>
          Import
        </button>
        <button type="button" className="button button--quiet" disabled={!custom.length} onClick={() => downloadThemes(custom)}>
          Export all
        </button>
        <button type="button" className="button button--quiet" onClick={() => void chrome.runtime.openOptionsPage()}>
          Settings
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Theme file to import"
          onChange={(event) => {
            void importFile(event.target.files?.[0]);
            event.target.value = ''; // the same file can be picked again
          }}
        />
      </header>

      <nav className="studio__list" aria-label="Themes">
        <button type="button" className="button" disabled={isFull} onClick={() => void create()}>
          New theme
        </button>
        <ThemeList
          title="Your themes" themes={custom} drafts={drafts} selected={theme.id} onSelect={select}
          empty="None yet. Start a new one, or change a built-in theme below."
        />
        <ThemeList title="Built-in themes" themes={BUILTIN_THEMES} drafts={drafts} selected={theme.id} onSelect={select} />
      </nav>

      <main className="studio__editor">
        <label className="name">
          <span>Theme name</span>
          <input
            ref={nameInput}
            value={draft.name}
            maxLength={MAX_NAME_LENGTH}
            aria-invalid={!name}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </label>
        {!name && <p className="field__error">Give the theme a name to save it.</p>}
        {builtIn && <p className="hint">Built-in themes stay as they are. Saving your changes creates your own copy.</p>}

        <div className="actions">
          <button type="button" className="button" disabled={!changed || !name} onClick={() => void save()}>
            {builtIn ? 'Save as my theme' : 'Save'}
          </button>
          <button
            type="button" className="button button--quiet" disabled={!drafts[theme.id]}
            onClick={() => { setMessage(null); setDrafts((d) => withoutDraft(d, theme.id)); }}
          >
            Discard changes
          </button>
        </div>
        <p className="message" role="status" data-error={message?.isError || undefined}>
          {message?.text}
        </p>

        <div className="match">
          <p className="hint">Chosen a background and text? Let the other backgrounds, borders and secondary text follow.</p>
          <button
            type="button" className="button button--quiet" disabled={samePalette(draft.palette, matchPalette(draft.palette))}
            onClick={() => edit({ palette: matchPalette(draft.palette) })}
          >
            Match other colours
          </button>
        </div>

        {GROUPS.map(({ title, keys }) => (
          <fieldset key={title}>
            <legend>{title}</legend>
            {keys.map((key) => (
              <ColorField
                key={`${theme.id}-${key}`} label={labelOf(key)} value={draft.palette[key]}
                onChange={(color) => setColor(key, color)}
              />
            ))}
          </fieldset>
        ))}

        <div className="actions actions--end">
          <button type="button" className="button button--quiet" onClick={() => void duplicate()}>Duplicate</button>
          <button type="button" className="button button--quiet" disabled={changed} title={changed ? 'Save your changes first' : undefined} onClick={() => downloadThemes([theme])}>
            Export
          </button>
          {base && (
            <button
              type="button" className="button button--quiet" disabled={samePalette(draft.palette, base.palette)}
              onClick={() => edit({ palette: base.palette })}
            >
              Reset to {base.name}
            </button>
          )}
          {!builtIn && (
            <button type="button" className="button button--quiet button--danger" onClick={() => deleteDialog.current?.showModal()}>
              Delete
            </button>
          )}
        </div>
      </main>

      <aside className="studio__preview" aria-label="Preview">
        <SamplePage palette={draft.palette} name={name || theme.name} />
        <div className="use">
          <h2>Use this theme</h2>
          <div className="actions">
            {link.site && (
              <button type="button" className="button" disabled={changed || usedOnSite} onClick={() => void use('site')}>
                {usedOnSite ? `Used on ${link.site}` : `Use on ${link.site}`}
              </button>
            )}
            <button type="button" className="button button--quiet" disabled={changed || usedEverywhere} onClick={() => void use('global')}>
              {usedEverywhere ? 'Used on all sites' : 'Use on all sites'}
            </button>
          </div>
          {changed && <p className="hint">Save your changes first.</p>}
        </div>
        <Readability palette={draft.palette} onFix={setColor} />
      </aside>

      <dialog ref={deleteDialog} aria-labelledby="delete-title">
        <h2 id="delete-title">Delete “{theme.name}”?</h2>
        <p>
          {isAllSitesChoice && 'It is one of your all-sites themes, so those sites go back to their original colours. '}
          {siteCount > 0 && `${siteCount} ${siteCount === 1 ? 'site uses' : 'sites use'} it and will follow your all-sites theme instead. `}
          This can’t be undone. Export it first if you may want it back.
        </p>
        <div className="actions">
          <button type="button" className="button button--quiet" autoFocus onClick={() => deleteDialog.current?.close()}>
            Keep theme
          </button>
          <button type="button" className="button button--danger-solid" onClick={() => void remove()}>
            Delete theme
          </button>
        </div>
      </dialog>
    </div>
  );
}
