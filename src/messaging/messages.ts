/** Popup or settings page -> service worker. */
export interface EnsureTabMessage {
  type: 'chroma:ensure-tab';
  tabId: number;
}

/** Popup -> service worker: open the element editor in a tab. */
export interface EditTabMessage {
  type: 'chroma:edit-tab';
  tabId: number;
}

/** Element editor -> service worker: replace the edits of the website it runs on. */
export interface SaveEditsMessage {
  type: 'chroma:save-edits';
  rules: unknown;
}

/** Service worker -> content script: is CHROMA already running here? */
export interface PingMessage {
  type: 'chroma:ping';
}

export type Result = { ok: true } | { ok: false; reason: string };

const hasType = (m: unknown, type: string): boolean =>
  typeof m === 'object' && m !== null && (m as { type: unknown }).type === type;
const hasTab = (m: unknown): boolean => Number.isInteger((m as EnsureTabMessage).tabId);

export const isEnsureTab = (m: unknown): m is EnsureTabMessage => hasType(m, 'chroma:ensure-tab') && hasTab(m);
export const isEditTab = (m: unknown): m is EditTabMessage => hasType(m, 'chroma:edit-tab') && hasTab(m);
export const isSaveEdits = (m: unknown): m is SaveEditsMessage => hasType(m, 'chroma:save-edits');
export const isPing = (m: unknown): m is PingMessage => hasType(m, 'chroma:ping');

const send = <T extends { type: string }>(message: T): Promise<Result> => chrome.runtime.sendMessage<T, Result>(message);

export const ensureTab = (tabId: number) => send<EnsureTabMessage>({ type: 'chroma:ensure-tab', tabId });
export const editTab = (tabId: number) => send<EditTabMessage>({ type: 'chroma:edit-tab', tabId });
export const saveEdits = (rules: unknown) => send<SaveEditsMessage>({ type: 'chroma:save-edits', rules });
