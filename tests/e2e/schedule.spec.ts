import { findTheme } from '../../src/themes/builtin';
import { hex, toCss } from '../../src/utils/color';
import { css, expect, test } from './harness';

const background = (theme: string) => toCss(hex(findTheme(theme)!.palette.background));
const clock = (offsetMinutes: number): string => {
  const date = new Date(Date.now() + offsetMinutes * 60_000);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

test('follows the system appearance, live', async ({ chroma }) => {
  const options = await chroma.page('options.html');
  await options.getByLabel('Match system light and dark').check();
  await options.getByLabel('Day theme').selectOption('peach');
  await options.getByLabel('Night theme').selectOption('nordic');
  const page = await chroma.open('light.html');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => css(page, 'body', 'background-color')).toBe(background('peach'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => css(page, 'body', 'background-color')).toBe(background('nordic'));
  await options.getByLabel('One theme').check();
  await expect.poll(() => css(page, 'body', 'background-color')).toBe('rgb(255, 255, 255)');
  expect(chroma.errors).toEqual([]);
});

test('changes at the set time without a reload', async ({ chroma }) => {
  test.setTimeout(120_000);
  const start = clock(1);
  await chroma.set({
    schedule: { mode: 'time', day: 'sage', night: 'coffee', dayStart: clock(-120), nightStart: start },
    sites: { 'site-b.localhost': 'rose' },
  });
  const page = await chroma.open('light.html');
  const own = await chroma.open('light.html', 'site-b.localhost');
  await expect.poll(() => css(page, 'body', 'background-color')).toBe(background('sage'));
  await expect.poll(() => css(page, 'body', 'background-color'), { timeout: 75_000, intervals: [500] }).toBe(background('coffee'));
  expect(clock(0)).toBe(start);
  expect(await css(own, 'body', 'background-color')).toBe(background('rose'));
});

test('a page that keeps inventing colours does not pile up rules', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'midnight' });
  const page = await chroma.open('light.html');
  await page.evaluate(async () => {
    const boxes = Array.from({ length: 100 }, () => document.querySelector('main')!.appendChild(document.createElement('p')));
    for (let round = 0; round < 60; round++) {
      boxes.forEach((box, i) => (box.style.backgroundColor = `rgb(${round * 4}, ${i * 2}, ${(round * i) % 256})`));
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await page.waitForTimeout(1500);
  const rules = await chroma.worker.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url)!;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id! },
      func: () => document.adoptedStyleSheets.map((s) => (s.cssRules[0] as CSSLayerBlockRule).cssRules.length),
    });
    return result!.result as number[];
  }, page.url());
  console.log(`[rules] ${rules} after up to 12,000 colour tokens`);
  expect(Math.max(...rules)).toBeLessThan(4000);
  expect(await css(page, 'body', 'background-color')).toBe(background('midnight'));
  expect(await css(page, '#card', 'background-color')).toBe(toCss(hex(findTheme('midnight')!.palette.card)));
});
