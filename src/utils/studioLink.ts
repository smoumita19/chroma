/** The studio opens on a theme and remembers which site the user came from. */
export function studioUrl(themeId: string, site: string | null): string {
  const params = new URLSearchParams({ theme: themeId, ...(site ? { site } : {}) });
  return `${chrome.runtime.getURL('studio.html')}#${params}`;
}

export function readStudioHash(hash: string): { themeId: string | null; site: string | null } {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return { themeId: params.get('theme'), site: params.get('site') };
}
