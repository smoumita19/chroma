import type { Theme } from '../types/theme';
import { isChanged, type Drafts } from './drafts';

interface Props {
  title: string;
  themes: readonly Theme[];
  drafts: Drafts;
  selected: string;
  empty?: string;
  onSelect(id: string): void;
}

export function ThemeList({ title, themes, drafts, selected, empty, onSelect }: Props) {
  return (
    <section>
      <h2>{title}</h2>
      {!themes.length && <p className="hint">{empty}</p>}
      <ul className="list">
        {themes.map((theme) => {
          const draft = drafts[theme.id];
          const { background, button, text, border } = draft?.palette ?? theme.palette;
          return (
            <li key={theme.id}>
              <button type="button" aria-current={theme.id === selected || undefined} onClick={() => onSelect(theme.id)}>
                <span className="list__chip" style={{ background, borderColor: border }}>
                  <i style={{ background: text }} />
                  <i style={{ background: button }} />
                </span>
                <span className="list__name">{theme.name}</span>
                {isChanged(theme, draft) && <span className="list__dirty">Unsaved</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
