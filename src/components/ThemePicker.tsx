import { useEffect, useRef, type KeyboardEvent } from 'react';
import { BUILTIN_THEMES, ORIGINAL_THEME_ID, themeName } from '../themes/builtin';
import type { Theme } from '../types/theme';
import { paletteOf } from './uiTheme';

interface Props {
  value: string;
  /** The user's own themes, listed before the built-in ones. */
  custom: readonly Theme[];
  label: string;
  disabled?: boolean;
  onChange(themeId: string): void;
}

/** A radio group: one tab stop, arrow keys move between themes. */
export function ThemePicker({ value, custom, label, disabled = false, onChange }: Props) {
  const group = useRef<HTMLDivElement>(null);
  const ids = [ORIGINAL_THEME_ID, ...custom.map((t) => t.id), ...BUILTIN_THEMES.map((t) => t.id)];

  useEffect(() => {
    group.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest' });
  }, [value]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...group.current!.querySelectorAll('button')];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (current + step + ids.length) % ids.length;
    buttons[next]!.focus();
    onChange(ids[next]!);
  };

  return (
    <div ref={group} className="themes" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {ids.map((id) => {
        const palette = paletteOf(id, custom);
        const selected = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            className="theme"
            data-theme-id={id}
            title={themeName(id, custom)}
            onClick={() => onChange(id)}
          >
            <span className="theme__swatch" style={{ background: palette.background, borderColor: palette.border }}>
              {id === ORIGINAL_THEME_ID ? (
                <span className="theme__none" />
              ) : (
                <>
                  <span style={{ background: palette.text }} />
                  <span style={{ background: palette.button }} />
                  <span style={{ background: palette.accent }} />
                </>
              )}
            </span>
            <span className="theme__name">{themeName(id, custom)}</span>
          </button>
        );
      })}
    </div>
  );
}
