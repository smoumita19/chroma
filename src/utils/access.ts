import type { Scope } from '../types/settings';
import { ALL_ORIGINS, siteOrigins } from './site';

/** Asks for access. Call it straight from a click: Chrome shows no prompt otherwise. */
export async function requestAccess(scope: Scope, site: string | null): Promise<boolean> {
  const origins = scope === 'global' || !site ? ALL_ORIGINS : siteOrigins(site);
  try {
    return await chrome.permissions.request({ origins });
  } catch (error) {
    console.error('[CHROMA] Access request failed', error);
    return false;
  }
}
