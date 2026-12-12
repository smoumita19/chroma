import { cleanName, samePalette } from '../themes/customThemes';
import type { Theme, ThemePalette } from '../types/theme';

/** Unsaved changes to one theme. Kept per theme, so switching never loses work. */
export interface Draft {
  name: string;
  palette: ThemePalette;
}
export type Drafts = Readonly<Record<string, Draft>>;

export const isChanged = (theme: Theme, draft: Draft | undefined): boolean =>
  draft !== undefined && (cleanName(draft.name) !== theme.name || !samePalette(draft.palette, theme.palette));

/** Merges a change into a theme's draft, and drops the draft once it equals the saved theme. */
export function editDraft(drafts: Drafts, theme: Theme, change: Partial<Draft>): Drafts {
  const next: Draft = { name: theme.name, palette: theme.palette, ...drafts[theme.id], ...change };
  const unchanged = next.name === theme.name && samePalette(next.palette, theme.palette);
  return unchanged ? withoutDraft(drafts, theme.id) : { ...drafts, [theme.id]: next };
}

export function withoutDraft(drafts: Drafts, id: string): Drafts {
  const { [id]: _removed, ...rest } = drafts;
  return rest;
}
