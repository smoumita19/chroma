import type { CSSProperties } from 'react';

// Chrome shows the popup before settings can be read. Opening with the colour
// and height it had last time avoids a white flash and a jump in size. This uses
// localStorage because, unlike chrome.storage, it can be read without waiting.
const KEY = 'popup-look';
const MIN_HEIGHT = 460;
const MAX_HEIGHT = 600; // Chrome's limit for popups

export function lastLook(): CSSProperties {
  try {
    const { background, height } = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!/^#[0-9a-f]{6}$/i.test(background) || !Number.isFinite(height)) return {};
    return { background, minHeight: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height)) };
  } catch {
    return {}; // only a nicety, so never stop the popup from opening
  }
}

export function rememberLook(background: string, height: number): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ background, height }));
  } catch {
    // Storage can be full or blocked.
  }
}
