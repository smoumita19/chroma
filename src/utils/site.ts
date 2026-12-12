const WEB = /^https?:$/;

/** Hosts where Chrome never lets extensions run. */
const BLOCKED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com']);

/** Identifies a website: its host name without "www.". Null if not a normal web page. */
export function siteKey(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const { protocol, hostname } = new URL(url);
    return WEB.test(protocol) && hostname ? hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

export function isRestricted(url: string | undefined): boolean {
  const key = siteKey(url);
  return key === null || BLOCKED_HOSTS.has(key);
}

/**
 * Match patterns that cover a website key. Schemes are spelled out because Chrome
 * refuses to request "*://" patterns when the manifest lists http and https apart.
 */
export function siteOrigins(key: string): string[] {
  const hosts = /^[\d.]+$|^\[|^localhost$/.test(key) ? [key] : [key, `www.${key}`];
  return hosts.flatMap((host) => [`https://${host}/*`, `http://${host}/*`]);
}

export const ALL_ORIGINS = ['http://*/*', 'https://*/*'];
