import type { Theme } from './theme';

/** Colours the user gave to one element, or to a group of similar ones. */
export interface ElementRule {
  selector: string;
  /** Kind of element, such as "Heading". Never text from the page. */
  label: string;
  background?: string;
  text?: string;
  border?: string;
  /** The background is a gradient that has to go for the colour to show. */
  flatten?: true;
}
export type EditableColor = 'background' | 'text' | 'border';

export interface SiteEdits {
  /** False after "Restore original": edits are kept but not shown. */
  enabled: boolean;
  rules: ElementRule[];
}

/** Two themes that take turns as the all-sites theme. */
export interface Schedule {
  mode: 'off' | 'system' | 'time';
  day: string;
  night: string;
  /** Local time, HH:MM. Used in "time" mode. */
  dayStart: string;
  nightStart: string;
}

export interface Settings {
  version: 1;
  /** Master switch: off leaves every website untouched but keeps all choices. */
  enabled: boolean;
  /** Theme for websites without their own choice. "original" means none. */
  globalThemeId: string;
  /** Website key (see siteKey) -> theme id. "original" excludes the website. */
  sites: Record<string, string>;
  /** Themes made or imported by the user. */
  customThemes: Theme[];
  schedule: Schedule;
  /** Website key -> edited elements. */
  edits: Record<string, SiteEdits>;
}

export type Scope = 'site' | 'global';
