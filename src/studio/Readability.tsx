import { useMemo } from 'react';
import { PALETTE_FIELDS } from '../themes/customThemes';
import { checkReadability, type ReadabilityCheck } from '../themes/readability';
import type { ThemePalette } from '../types/theme';

const labelOf = (key: keyof ThemePalette): string => PALETTE_FIELDS.find((f) => f.key === key)!.label;

interface Props {
  palette: ThemePalette;
  onFix(key: ReadabilityCheck['key'], color: string): void;
}

/** Contrast of each text colour on the background where it is hardest to read. */
export function Readability({ palette, onFix }: Props) {
  const checks = useMemo(() => checkReadability(palette), [palette]);
  return (
    <section className="checks" aria-labelledby="checks">
      <h2 id="checks">Readability</h2>
      <ul>
        {checks.map(({ key, ratio, worstOn, passes, suggestion }) => (
          <li key={key} data-pass={passes}>
            <span className="checks__name">{labelOf(key)}</span>
            <span className="checks__ratio">
              {(Math.floor(ratio * 10) / 10).toFixed(1)}:1 {passes ? 'Readable' : 'Too low'}
            </span>
            {!passes && (
              <p>
                Hard to read on “{labelOf(worstOn)}”. CHROMA corrects it on websites, so it won’t look exactly as chosen.
                {suggestion ? (
                  <button type="button" className="button button--quiet" onClick={() => onFix(key, suggestion)}>
                    <span style={{ background: suggestion }} />
                    Use {suggestion}
                  </button>
                ) : (
                  ' No single colour works here: bring the backgrounds closer in brightness.'
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      <p className="hint">Measured on the hardest of the four backgrounds. 4.5:1 or more is readable.</p>
    </section>
  );
}
