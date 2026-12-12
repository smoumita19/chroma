import type { Page } from '@playwright/test';
import { auditContrast } from './contrastAudit';
import { css, expect, settle, test, type Chroma } from './harness';

async function edit(chroma: Chroma, page: Page): Promise<void> {
  const popup = await chroma.popup(page);
  await popup.getByRole('button', { name: 'Edit elements' }).click();
  await expect(page.locator('chroma-editor .panel')).toBeVisible();
  await page.bringToFront();
}
const button = (page: Page, name: string) => page.locator('chroma-editor').getByRole('button', { name, exact: true });
const hex = (page: Page, name: string) => page.locator('chroma-editor').getByLabel(`${name} HEX`);
const RED = 'rgb(255, 0, 0)';

test('pick an element, change it, save, reload, restore', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  await edit(chroma, page);
  await page.click('#title');
  await expect(page.locator('chroma-editor .name')).toHaveText('Heading “Title”');
  await expect(hex(page, 'Border')).toBeDisabled();
  await hex(page, 'Text').fill('#f00');
  expect(await css(page, '#title', 'color')).toBe(RED); // immediately
  expect(await chroma.get()).toMatchObject({ edits: {} }); // but not saved yet

  await button(page, 'Save').click();
  await expect(page.locator('chroma-editor')).toHaveCount(0);
  expect((await chroma.get()).edits).toEqual({
    'site-a.localhost': { enabled: true, rules: [{ selector: '#title', label: 'Heading', text: '#ff0000' }] },
  });
  await page.reload();
  await expect.poll(() => css(page, '#title', 'color')).toBe(RED);
  const other = await chroma.open('light.html', 'site-b.localhost');
  await settle(other);
  expect(await css(other, '#title', 'color')).toBe('rgb(31, 35, 40)');

  const popup = await chroma.popup(page);
  await expect(popup.locator('.site__status')).toHaveText('Original colours, 1 edit');
  await popup.click('text=Restore original');
  await expect.poll(() => css(page, '#title', 'color')).toBe('rgb(31, 35, 40)');
  expect(chroma.errors).toEqual([]);
});

test('the page does not react while picking, and works again afterwards', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  await page.evaluate(() => {
    const w = window as unknown as { events: string[] };
    w.events = [];
    for (const type of ['mousedown', 'click', 'keydown']) document.addEventListener(type, () => w.events.push(type));
  });
  const events = () => page.evaluate(() => (window as unknown as { events: string[] }).events);
  await edit(chroma, page);
  await page.click('#link');
  await page.click('#openModal');
  await page.keyboard.press('k');
  await hex(page, 'Text').fill('#123456');
  await hex(page, 'Text').press('Enter');
  expect(page.url()).not.toContain('#l');
  expect(await page.locator('#scrim').isVisible()).toBe(false);
  expect(await events()).toEqual([]);

  // Escape: leave the element, then ask about unsaved work.
  await page.keyboard.press('Escape');
  await expect(page.locator('chroma-editor .name')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(page, 'Keep editing').click();
  await button(page, 'Close').click();
  await button(page, 'Discard changes').click();
  await expect(page.locator('chroma-editor')).toHaveCount(0);
  await page.click('#openModal');
  expect(await page.locator('#scrim').isVisible()).toBe(true);
  expect(await events()).toEqual(['mousedown', 'click']);
  expect(await page.evaluate(() => document.documentElement.outerHTML.includes('chroma'))).toBe(false);
});

test('undo, clear, reset and groups', async ({ chroma }) => {
  const page = await chroma.open('home');
  await edit(chroma, page);
  const color = (n: number) => css(page, `.card:nth-child(${n})`, 'background-color');
  await page.locator('.card').first().click({ position: { x: 3, y: 3 } });
  await hex(page, 'Background').fill('#ff0000');
  expect([await color(2), await color(3)]).toEqual([RED, 'rgb(255, 255, 255)']);
  await button(page, 'All 3 similar').click();
  expect([await color(2), await color(3)]).toEqual([RED, RED]);

  await hex(page, 'Border').fill('#00ff00');
  await button(page, 'Clear Border').click();
  expect(await css(page, '.card', 'border-top-color')).toBe('rgb(221, 221, 221)');
  await page.locator('chroma-editor h2').click();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await css(page, '.card', 'border-top-color')).toBe('rgb(0, 255, 0)');
  await button(page, 'Reset element').click();
  expect(await color(2)).toBe('rgb(255, 255, 255)');
  for (let i = 0; i < 4; i++) await button(page, 'Undo').click();
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(await color(2)).toBe('rgb(255, 255, 255)');
  await expect(button(page, 'Save')).toBeDisabled();
});

test('keyboard: walk the page with arrow keys', async ({ chroma }) => {
  const page = await chroma.open('home');
  await edit(chroma, page);
  const name = page.locator('chroma-editor .name');
  await page.keyboard.press('ArrowDown');
  await expect(name).toHaveText(/Navigation/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(name).toHaveText('Heading “home”');
  await page.keyboard.press('ArrowUp');
  await expect(name).not.toHaveText('Heading “home”');
});

test('edits stand out from the theme, and text on them stays readable', async ({ chroma }) => {
  const rules = [
    { selector: '#card', label: 'Card', background: '#101010' },
    { selector: '#side', label: 'Sidebar', background: '#ffee00' },
    { selector: '#para', label: 'Text', text: '#ff0000' },
    { selector: '#important', label: 'Text', background: '#003300' },
    { selector: '#fade', label: 'Block', background: '#000080', flatten: true as const },
  ];
  const edits = { 'site-a.localhost': { enabled: true, rules } };
  await chroma.set({ globalThemeId: 'lavender', edits });
  const page = await chroma.open('light.html');
  await settle(page);
  for (const theme of ['lavender', 'midnight', 'peach']) {
    await chroma.set({ globalThemeId: theme, edits });
    await page.waitForTimeout(400);
    expect(await css(page, '#card', 'background-color')).toBe('rgb(16, 16, 16)');
    expect(await css(page, '#side', 'background-color')).toBe('rgb(255, 238, 0)');
    expect(await css(page, '#para', 'color')).toBe(RED);
    expect(await css(page, '#fade', 'background-image')).toBe('none');
    expect((await auditContrast(page)).failures.filter((f) => f.color !== RED), theme).toEqual([]);
  }
  // Removing the edits gives the theme back, as if they had never been there.
  const clean = await chroma.open('light.html', 'site-b.localhost');
  await chroma.set({ globalThemeId: 'midnight' });
  await page.waitForTimeout(500);
  const all = () => Array.from(document.querySelectorAll('body *'), (el) => {
    const s = getComputedStyle(el);
    return `${el.tagName}#${el.id} ${s.color} ${s.backgroundColor} ${s.borderTopColor}`;
  });
  expect(await page.evaluate(all)).toEqual(await clean.evaluate(all));
  expect(chroma.errors).toEqual([]);
});

test('works on pages with a strict security policy', async ({ chroma }) => {
  const page = await chroma.context.newPage();
  await page.route('**/strict', (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'content-security-policy': "default-src 'none'; require-trusted-types-for 'script'" },
    body: '<!doctype html><title>Strict</title><h1>Strict</h1><p>Text</p>',
  }));
  await page.goto(`${chroma.origin()}/strict`);
  await edit(chroma, page);
  await page.click('h1');
  await hex(page, 'Text').fill('#ff0000');
  expect(await css(page, 'h1', 'color')).toBe(RED);
  await expect(page.locator('chroma-editor .panel')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('settings list edited sites and can remove the edits', async ({ chroma }) => {
  await chroma.set({ edits: { 'site-a.localhost': { enabled: true, rules: [{ selector: 'h1', label: 'Heading', text: '#ff0000' }] } } });
  const page = await chroma.open('light.html');
  await expect.poll(() => css(page, 'h1', 'color')).toBe(RED);
  const options = await chroma.page('options.html');
  await options.getByRole('button', { name: 'Remove edits on site-a.localhost' }).click();
  await expect.poll(() => css(page, 'h1', 'color')).toBe('rgb(31, 35, 40)');
});
