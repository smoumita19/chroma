import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findTheme } from '../../src/themes/builtin';
import { hex, toCss } from '../../src/utils/color';
import { expect, launch, test } from './harness';

interface Frame {
  background: string;
  height: number;
  loaded: boolean;
}

/** Runs inside the popup and notes what every frame looks like. */
const RECORDER = `
const frames = [];
const look = () => {
  const popup = document.querySelector('.popup');
  if (popup) frames.push({
    background: getComputedStyle(popup).backgroundColor,
    height: document.documentElement.scrollHeight,
    loaded: !!document.querySelector('h1'),
  });
  if (performance.now() < 900) requestAnimationFrame(look);
  else chrome.storage.session.set({ frames });
};
requestAnimationFrame(look);`;

// Opens the real toolbar popup, not popup.html in a tab, because Chrome decides when it becomes visible.
test('the popup opens without a flash, a fade or a jump in size', async () => {
  const { chroma, close } = await launch(true, async (dir) => {
    await writeFile(join(dir, 'recorder.js'), RECORDER);
    const path = join(dir, 'popup.html');
    const html = await readFile(path, 'utf8');
    await writeFile(path, html.replace('<head>', '<head><script src="recorder.js"></script>'));
  });
  try {
    await chroma.set({ globalThemeId: 'midnight' });
    const midnight = toCss(hex(findTheme('midnight')!.palette.background));

    const openPopup = async (): Promise<Frame[]> => {
      const page = await chroma.open('light.html');
      await page.bringToFront();
      await chroma.worker.evaluate(async () => {
        await chrome.storage.session.clear();
        await chrome.action.openPopup();
      });
      const read = () =>
        chroma.worker.evaluate(async () => ((await chrome.storage.session.get('frames')).frames ?? []) as Frame[]);
      await expect.poll(async () => (await read()).length).toBeGreaterThan(0);
      const frames = await read();
      await page.close();
      return frames;
    };

    // The very first time there is nothing to go by, but it still must not fade.
    const first = await openPopup();
    expect([...new Set(first.filter((f) => f.loaded).map((f) => f.background))]).toEqual([midnight]);

    for (let i = 0; i < 3; i++) {
      const frames = await openPopup();
      expect(frames.some((f) => f.loaded)).toBe(true);
      expect([...new Set(frames.map((f) => f.background))]).toEqual([midnight]);
      expect(new Set(frames.map((f) => f.height)).size).toBe(1);
    }
  } finally {
    await close();
  }
});
