import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { BUILTIN_THEMES, findTheme } from '../../src/themes/builtin';
import { css, expect, test } from './harness';

const bg = (page: Page) => css(page, 'body', 'background-color');
const lavender = findTheme('lavender')!;
const mine = { id: 'custom-mine', name: 'Mine', basedOn: 'lavender', palette: { ...lavender.palette, background: '#ddeeff' } };
const jsonFile = (content: string) => ({ name: 'themes.json', mimeType: 'application/json', buffer: Buffer.from(content) });

test('popup opens the studio on the current theme and site', async ({ chroma }) => {
  await chroma.set({ sites: { 'site-a.localhost': 'rose' } });
  const popup = await chroma.popup(await chroma.open('light.html'));
  const opened = chroma.context.waitForEvent('page');
  await popup.click('text=Customize theme');
  const studio = await opened;
  await expect(studio.getByLabel('Theme name')).toHaveValue('Rose Pink');
  await expect(studio.getByRole('button', { name: 'Used on site-a.localhost' })).toBeDisabled();
});

test('create from a built-in theme, use it, edit it live', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  const studio = await chroma.page('studio.html#theme=lavender&site=site-a.localhost');
  const save = studio.getByRole('button', { name: 'Save as my theme' });
  await expect(save).toBeDisabled();

  await studio.getByLabel('Primary background', { exact: true }).fill('#abc');
  await expect(studio.locator('.sample')).toHaveCSS('background-color', 'rgb(170, 187, 204)');
  await expect(studio.locator('.list__dirty')).toHaveCount(1);
  expect(await chroma.get()).toBeUndefined(); // nothing is stored before saving
  await studio.getByLabel('Theme name').fill('Harbour');
  await save.click();
  await expect(studio.getByRole('status')).toHaveText('Saved “Harbour” to your themes.');
  expect((await chroma.get()).customThemes).toMatchObject([
    { name: 'Harbour', basedOn: 'lavender', palette: { ...lavender.palette, background: '#aabbcc' } },
  ]);

  await studio.getByRole('button', { name: 'Use on site-a.localhost' }).click();
  await expect.poll(() => bg(page)).toBe('rgb(170, 187, 204)');
  await page.reload();
  await expect.poll(() => bg(page)).toBe('rgb(170, 187, 204)');

  await studio.getByLabel('Pick a colour for Primary background').fill('#112233');
  expect(await bg(page)).toBe('rgb(170, 187, 204)');
  await studio.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => bg(page)).toBe('rgb(17, 34, 51)');

  await studio.getByRole('button', { name: 'Reset to Lavender' }).click();
  await studio.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => bg(page)).toBe('rgb(244, 241, 251)');
  expect(chroma.errors).toEqual([]);
});

test('drafts survive switching themes and can be discarded', async ({ chroma }) => {
  await chroma.set({ customThemes: [mine] });
  const studio = await chroma.page('studio.html#theme=custom-mine');
  const background = studio.getByLabel('Primary background', { exact: true });
  await background.fill('#010203');
  await studio.locator('.list button', { hasText: 'Coffee' }).click();
  await expect(background).toHaveValue(findTheme('coffee')!.palette.background);
  await studio.locator('.list button', { hasText: 'Mine' }).click();
  await expect(background).toHaveValue('#010203');
  await studio.getByRole('button', { name: 'Discard changes' }).click();
  await expect(background).toHaveValue('#ddeeff');

  await background.fill('#zz');
  await expect(studio.getByText('Use a HEX colour such as')).toBeVisible();
  await background.blur();
  await expect(background).toHaveValue('#ddeeff');

  await studio.getByLabel('Theme name').fill('  ');
  await expect(studio.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Discard changes' }).click();
  await expect(studio.getByLabel('Theme name')).toHaveValue('Mine');
});

test('new, duplicate and delete', async ({ chroma }) => {
  await chroma.set({ customThemes: [mine], globalThemeId: 'peach', sites: { 'site-a.localhost': 'custom-mine' } });
  const page = await chroma.open('light.html');
  expect(await bg(page)).toBe('rgb(221, 238, 255)');
  const studio = await chroma.page('studio.html#theme=custom-mine');

  await studio.getByRole('button', { name: 'New theme' }).click();
  await expect(studio.getByLabel('Theme name')).toHaveValue('My theme');
  await expect(studio.getByLabel('Theme name')).toBeFocused();
  await studio.locator('.list button', { hasText: 'Mine' }).click();
  await studio.getByRole('button', { name: 'Duplicate' }).click();
  await expect(studio.getByLabel('Theme name')).toHaveValue('Mine copy');

  await studio.locator('.list button', { hasText: /^Mine$/ }).click();
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(studio.getByRole('dialog')).toContainText('1 site uses it');
  await studio.getByRole('button', { name: 'Keep theme' }).click();
  expect((await chroma.get()).customThemes).toHaveLength(3);
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  await studio.getByRole('button', { name: 'Delete theme' }).click();
  await expect.poll(() => bg(page)).toBe('rgb(255, 244, 236)'); // follows the all-sites theme again
  expect((await chroma.get()).customThemes.map((t) => t.name)).toEqual(['My theme', 'Mine copy']);
  expect(chroma.errors).toEqual([]);
});

test('export and import files', async ({ chroma }) => {
  await chroma.set({ customThemes: [mine] });
  const studio = await chroma.page('studio.html#theme=custom-mine');
  const download = studio.waitForEvent('download');
  await studio.getByRole('button', { name: 'Export', exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('chroma-mine.json');
  const content = await readFile(await saved.path(), 'utf8');

  const input = studio.getByLabel('Theme file to import');
  const status = studio.getByRole('status');
  await input.setInputFiles(jsonFile(content));
  await expect(status).toHaveText('Nothing was imported. You already have 1 theme.');
  await chroma.set({});
  await input.setInputFiles(jsonFile(content));
  await expect(status).toHaveText('Imported 1 theme.');
  const { customThemes } = await chroma.get();
  expect(customThemes).toMatchObject([{ name: 'Mine', basedOn: 'lavender', palette: mine.palette }]);

  await input.setInputFiles(jsonFile('{"format":"chroma-themes","version":1,"themes":[{"name":"<img src=x onerror=alert(1)>","palette":{"background":"url(https://example.com)"}}]}'));
  await expect(status).toContainText('Skipped 1 theme');
  await input.setInputFiles(jsonFile('hello'));
  await expect(status).toContainText('not valid JSON');
  expect((await chroma.get()).customThemes).toEqual(customThemes);
  expect(chroma.errors).toEqual([]);
});

test('matching colours turns a half-finished dark theme into a complete one', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  const studio = await chroma.page('studio.html#theme=lavender&site=site-a.localhost');
  await studio.getByRole('button', { name: 'New theme' }).click();
  await expect(studio.getByLabel('Theme name')).toHaveValue('My theme');
  await studio.getByLabel('Primary background', { exact: true }).fill('#1d1b2e');
  await studio.getByLabel('Primary text', { exact: true }).fill('#ffd700');
  await studio.getByRole('button', { name: 'Match other colours' }).click();
  await studio.getByRole('button', { name: 'Save', exact: true }).click();
  await studio.getByRole('button', { name: 'Use on site-a.localhost' }).click();
  for (const selector of ['#title', '#card p', '#side p', 'header strong']) {
    await expect.poll(() => css(page, selector, 'color'), selector).toBe('rgb(255, 215, 0)');
  }
});

test('readability check finds and fixes a poor colour', async ({ chroma }) => {
  const studio = await chroma.page('studio.html#theme=lavender');
  await expect(studio.locator('.checks [data-pass=true]')).toHaveCount(3);
  await studio.getByLabel('Primary text', { exact: true }).fill('#d8d0f0');
  await expect(studio.locator('.checks [data-pass=false]')).toHaveCount(1);
  await studio.locator('.checks button').click();
  await expect(studio.locator('.checks [data-pass=true]')).toHaveCount(3);
});

test('popup stays usable with many themes and unreadable colours', async ({ chroma }) => {
  const white = Object.fromEntries(Object.keys(mine.palette).map((key) => [key, '#ffffff'])) as unknown as typeof mine.palette;
  const customThemes = Array.from({ length: 20 }, (_, i) => ({ id: `custom-${i}`, name: `Theme ${i}`, palette: white }));
  await chroma.set({ customThemes, sites: { 'site-a.localhost': 'custom-19' } });
  const page = await chroma.open('light.html');
  const popup = await chroma.popup(page);
  await expect(popup.locator('[data-theme-id=custom-19]')).toBeInViewport();
  expect(await popup.evaluate(() => document.querySelector('.popup')!.getBoundingClientRect().height)).toBeLessThanOrEqual(600);
  expect(await css(popup, '.site__name', 'color')).not.toBe('rgb(255, 255, 255)');
  await popup.locator(`[data-theme-id=${BUILTIN_THEMES[1]!.id}]`).click();
  await expect.poll(() => bg(page)).toBe('rgb(15, 20, 36)');
  // The ring around the chosen theme must be visible while the mouse is still over it.
  await expect(popup.locator('[data-theme-id=midnight] .theme__swatch')).toHaveCSS('box-shadow', /rgb\(143, 176, 255\) 0px 0px 0px 4px/);
  expect(chroma.errors).toEqual([]);
});
