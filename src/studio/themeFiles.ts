import { exportThemes, importThemes, MAX_CUSTOM_THEMES, MAX_IMPORT_BYTES, type ImportResult } from '../themes/customThemes';
import type { Theme } from '../types/theme';

export function downloadThemes(themes: readonly Theme[]): void {
  const slug = themes.length === 1 ? themes[0]!.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') : '';
  const url = URL.createObjectURL(new Blob([exportThemes(themes)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `chroma-${slug || (themes.length === 1 ? 'theme' : 'themes')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function readThemeFile(file: File, custom: readonly Theme[]): Promise<ImportResult> {
  // Checked before reading, so a huge file is never loaded into memory.
  if (file.size > MAX_IMPORT_BYTES) throw new Error('This file is too large to be a CHROMA theme file.');
  return importThemes(await file.text(), custom);
}

const count = (n: number): string => `${n} ${n === 1 ? 'theme' : 'themes'}`;

export function describeImport({ themes, invalid, duplicates, overLimit }: ImportResult): string {
  const parts = [themes.length ? `Imported ${count(themes.length)}.` : 'Nothing was imported.'];
  if (duplicates) parts.push(`You already have ${count(duplicates)}.`);
  if (invalid) parts.push(`Skipped ${count(invalid)} with missing or invalid colours or names.`);
  if (overLimit) parts.push(`Skipped ${count(overLimit)}: CHROMA holds up to ${MAX_CUSTOM_THEMES}.`);
  return parts.join(' ');
}
