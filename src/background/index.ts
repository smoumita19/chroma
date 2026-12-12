import { isEditTab, isEnsureTab, isSaveEdits, type Result } from '../messaging/messages';
import { sanitizeRules } from '../storage/edits';
import { updateSettings, withEdits } from '../storage/settings';
import { siteKey } from '../utils/site';
import { ensureRunning, ensureRunningIn, openEditor, refreshEverything, syncRegistration } from './contentScripts';

// Service workers stop when idle: listeners are registered synchronously and no
// state is kept here. Settings live in chrome.storage, which pages read directly.

const report = (error: unknown) => console.warn('[CHROMA]', error);

// Updates clear registered scripts and orphan the ones already running in open tabs.
chrome.runtime.onInstalled.addListener(() => void refreshEverything().catch(report));
chrome.runtime.onStartup.addListener(() => void syncRegistration().catch(report));

chrome.permissions.onAdded.addListener(({ origins = [] }) => {
  void syncRegistration()
    .then(() => ensureRunningIn(origins))
    .catch(report);
});
chrome.permissions.onRemoved.addListener(() => void syncRegistration().catch(report));

chrome.runtime.onMessage.addListener((message: unknown, sender, respond: (r: Result) => void) => {
  const task = taskFor(message, sender);
  if (!task) return false;
  task().then(
    () => respond({ ok: true }),
    (error: unknown) => respond({ ok: false, reason: error instanceof Error ? error.message : String(error) }),
  );
  return true;
});

function taskFor(message: unknown, sender: chrome.runtime.MessageSender): (() => Promise<unknown>) | null {
  if (sender.id !== chrome.runtime.id) return null;
  if (sender.url?.startsWith(chrome.runtime.getURL(''))) {
    if (isEnsureTab(message)) return () => ensureRunning(message.tabId);
    if (isEditTab(message)) return () => openEditor(message.tabId);
    return null;
  }
  // The only thing a content script may ask for, and only for the site it runs on.
  const site = sender.frameId === 0 ? siteKey(sender.url) : null;
  if (!site || !isSaveEdits(message)) return null;
  return () => updateSettings((s) => withEdits(s, site, sanitizeRules(message.rules)));
}
