/** The ten colours a user can control. All values are #rrggbb. */
export interface ThemePalette {
  background: string;
  surface: string;
  sidebar: string;
  card: string;
  text: string;
  textMuted: string;
  button: string;
  link: string;
  border: string;
  accent: string;
}

export interface Theme {
  id: string;
  name: string;
  palette: ThemePalette;
  /** Built-in theme a custom theme was made from; lets the user reset its colours. */
  basedOn?: string;
}
