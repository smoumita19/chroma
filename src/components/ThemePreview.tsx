import type { ThemePalette } from '../types/theme';
import { uiVariables } from './uiTheme';

/** A miniature page showing where each colour of a palette ends up. */
export function ThemePreview({ palette, name }: { palette: ThemePalette; name: string }) {
  return (
    <div className="preview" style={uiVariables(palette)} role="img" aria-label={`Preview of the ${name} theme`}>
      <div className="preview__side">
        <i style={{ width: '70%' }} />
        <i style={{ width: '90%' }} />
        <i style={{ width: '55%' }} />
      </div>
      <div className="preview__main">
        <strong>Heading</strong>
        <p>
          Secondary text with <u>a link</u>
        </p>
        <div className="preview__card">
          <span>Card</span>
          <b>Button</b>
        </div>
      </div>
    </div>
  );
}
