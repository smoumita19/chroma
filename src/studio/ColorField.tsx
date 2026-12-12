import { useId, useState } from 'react';
import { normalizeHex } from '../themes/customThemes';

interface Props {
  label: string;
  value: string;
  onChange(value: string): void;
}

/** Colour picker plus HEX input. Unfinished typing never reaches the theme. */
export function ColorField({ label, value, onChange }: Props) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && normalizeHex(typed) === null;

  return (
    <div className="field">
      <input
        type="color"
        className="field__swatch"
        value={value}
        aria-label={`Pick a colour for ${label}`}
        onChange={(event) => {
          setTyped(null);
          onChange(event.target.value);
        }}
      />
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="field__hex"
        value={typed ?? value}
        spellCheck={false}
        autoComplete="off"
        maxLength={9}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          const color = normalizeHex(event.target.value);
          if (color) onChange(color);
        }}
        onBlur={() => setTyped(null)}
      />
      {invalid && (
        <p id={`${id}-error`} className="field__error">
          Use a HEX colour such as #6b4fbb
        </p>
      )}
    </div>
  );
}
