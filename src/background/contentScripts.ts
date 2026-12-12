import type { PingMessage } from '../messaging/messages';

const SCRIPT_ID = 'chroma-content';
const FILE = 'content.js';
const EDITOR_FILE = 'editor.js';

const isWebOrigin = (origin: string): boolean => /^(https?|\*):\/\//.test(origin);

async function grantedOrigins(): Promise<string[]> {
  const { origins = [] } = await chrome.permissions.getAll();
  return origins.filter(isWebOrigin);
}

/**
 * Keeps the registered content script in step with the websites the user has
 * granted. Registered scripts run at document_start, before the first paint.
 */
export function syncRegistration(): Promise<void> {
  return navigator.locks.request('chroma-registration', async () => {
    const matches = await grantedOrigins();
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
    if (!matches.length) {
      if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
      return;
    }
    const script: chrome.scripting.RegisteredContentScript = {
      id: SCRIPT_ID,
      js: [FILE],
      matches,
      runAt: 'document_start',
      allFrames: true,
      matchOriginAsFallback: matches.every((m) => m.endsWith('/*')),
    };
    if (existing.length) await chrome.scripting.updateContentScripts([script]);
    else await chrome.scripting.registerContentScripts([script]);
  });
}

async function isRunning(tabId: number): Promise<boolean> {
  try {
    const ping: PingMessage = { type: 'chroma:ping' };
    return (await chrome.tabs.sendMessage(tabId, ping, { frameId: 0 })) === true;
  } catch {
    return false; // nobody is listening
  }
}

/** Starts CHROMA in a tab that was opened before access was granted. */
export async function ensureRunning(tabId: number): Promise<void> {
  if (await isRunning(tabId)) return;
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: [FILE],
    injectImmediately: true,
  });
}

/** The editor is only loaded when asked for, so it costs nothing while browsing. */
export async function openEditor(tabId: number): Promise<void> {
  await ensureRunning(tabId);
  await chrome.scripting.executeScript({ target: { tabId }, files: [EDITOR_FILE] });
}

export async function ensureRunningIn(origins: string[]): Promise<void> {
  const matches = origins.filter(isWebOrigin);
  if (!matches.length) return;
  const tabs = await chrome.tabs.query({ url: matches });
  // Some tabs (error pages, Web Store) always refuse; that must not stop the others.
  await Promise.allSettled(tabs.map((tab) => (tab.id === undefined ? undefined : ensureRunning(tab.id))));
}

export async function refreshEverything(): Promise<void> {
  await syncRegistration();
  await ensureRunningIn(await grantedOrigins());
}
