import { findTheme } from '../../src/themes/builtin';
import { hex, toCss } from '../../src/utils/color';
import { chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { css, expect, launch, prepareExtension, settle, test } from './harness';

const background = (theme: string) => toCss(hex(findTheme(theme)!.palette.background));
const bg = (page: Parameters<typeof css>[0]) => css(page, 'body', 'background-color');
const WHITE = 'rgb(255, 255, 255)';

test('popup: pick, switch, persist, restore', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  const popup = await chroma.popup(page);
  await expect(popup.locator('.site__name')).toHaveText('site-a.localhost');

  await popup.click('[data-theme-id=lavender]');
  await expect.poll(() => bg(page)).toBe(background('lavender'));
  await expect(popup.locator('.notice')).toHaveCount(0); // access is there, so no warning
  await popup.click('[data-theme-id=midnight]');
  await expect.poll(() => bg(page)).toBe(background('midnight'));
  expect((await chroma.get()).sites).toEqual({ 'site-a.localhost': 'midnight' });

  await page.reload();
  await settle(page);
  expect(await bg(page)).toBe(background('midnight'));

  const other = await chroma.open('light.html', 'site-b.localhost');
  expect(await bg(other)).toBe(WHITE);

  await popup.click('text=Restore original');
  await expect.poll(() => bg(page)).toBe(WHITE);
  await expect(popup.locator('.site__status')).toHaveText('Always original on this site');
  expect(chroma.errors).toEqual([]);
});

test('popup: all sites, exclusion and master switch', async ({ chroma }) => {
  const a = await chroma.open('light.html');
  const b = await chroma.open('light.html', 'site-b.localhost');
  const popup = await chroma.popup(a);
  await popup.click('text=All sites');
  await popup.click('[data-theme-id=coffee]');
  await expect.poll(() => bg(a)).toBe(background('coffee'));
  await expect.poll(() => bg(b)).toBe(background('coffee'));

  await popup.click('text=Restore original');
  await expect.poll(() => bg(a)).toBe(WHITE);
  expect(await bg(b)).toBe(background('coffee'));

  await popup.click('[role=switch]');
  await expect.poll(() => bg(b)).toBe(WHITE);
  await popup.click('[role=switch]');
  await expect.poll(() => bg(b)).toBe(background('coffee'));
  expect(await bg(a)).toBe(WHITE);
});

test('popup: keyboard operation', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  const popup = await chroma.popup(page);
  await popup.focus('[data-theme-id=original]');
  await popup.keyboard.press('ArrowRight');
  await expect(popup.locator('[data-theme-id=lavender]')).toBeFocused();
  await expect(popup.locator('[data-theme-id=lavender]')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => bg(page)).toBe(background('lavender'));
});

test('popup: explains pages Chrome protects', async ({ chroma }) => {
  const page = await chroma.context.newPage();
  await page.goto('chrome://version');
  const popup = await chroma.popup(page);
  await expect(popup.locator('.site__name')).toHaveText('This page can’t be themed');
  await expect(popup.locator('text=Restore original')).toBeDisabled();
});

test('settings page: edit sites and reset', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'peach', sites: { 'site-a.localhost': 'rose', 'site-b.localhost': 'original' } });
  const page = await chroma.open('light.html');
  const options = await chroma.context.newPage();
  await options.goto(`chrome-extension://${chroma.worker.url().split('/')[2]}/options.html`);
  await options.selectOption('[aria-label="Theme for site-a.localhost"]', 'nordic');
  await expect.poll(() => bg(page)).toBe(background('nordic'));
  await options.click('[aria-label="Remove site-a.localhost"]');
  await expect.poll(() => bg(page)).toBe(background('peach'));
  await options.click('text=Reset all settings');
  await options.click('text=Yes, reset everything');
  await expect.poll(() => bg(page)).toBe(WHITE);
  expect((await chroma.get()).sites).toEqual({});
});

test('no original colours are painted while loading', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'midnight' });
  const page = await chroma.context.newPage();
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    // ResizeObserver callbacks run after every animation-frame callback and right
    // before paint, so this records exactly what reaches the screen.
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;display:block;height:1px;visibility:hidden';
    new ResizeObserver(() => {
      // A fully transparent page is the held-back first frame: nothing is visible.
      const hidden = getComputedStyle(document.documentElement).opacity === '0';
      if (document.body && !hidden) seen.push(getComputedStyle(document.body).backgroundColor);
    }).observe(probe);
    let width = 1;
    const tick = () => {
      if (!probe.isConnected) document.body?.append(probe);
      probe.style.width = `${(width = 3 - width)}px`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(`${chroma.origin()}/light.html`);
  await settle(page);
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  console.log(`[flash] frames sampled ${seen.length}, not themed ${seen.filter((c) => c !== background('midnight')).length}`);
  expect(seen.length).toBeGreaterThan(0);
  expect(await css(page, 'html', 'opacity')).toBe('1');
  expect(seen.filter((c) => c !== background('midnight'))).toEqual([]);
});

test('the shipped manifest starts without access to any website', async () => {
  const { chroma, close } = await launch(false);
  try {
    const state = await chroma.worker.evaluate(async () => ({
      origins: (await chrome.permissions.getAll()).origins ?? [],
      scripts: (await chrome.scripting.getRegisteredContentScripts()).length,
    }));
    expect(state).toEqual({ origins: [], scripts: 0 });
    await chroma.set({ globalThemeId: 'midnight' });
    const page = await chroma.open('light.html');
    await settle(page);
    expect(await bg(page)).toBe(WHITE);

    // Picking a theme must reach Chrome's permission prompt, for a site and for all sites.
    // The prompt itself cannot be clicked here; a rejected request would be logged instead.
    for (const scope of ['This site', 'All sites']) {
      const popup = await chroma.popup(page);
      await popup.evaluate(() => {
        const request = chrome.permissions.request.bind(chrome.permissions);
        chrome.permissions.request = ((p: chrome.permissions.Permissions) => {
          const result = request(p);
          document.body.dataset.request = 'pending';
          result.then(
            () => (document.body.dataset.request = 'answered'),
            (e: Error) => (document.body.dataset.request = e.message),
          );
          return result;
        }) as typeof chrome.permissions.request;
      });
      await popup.click(`text=${scope}`);
      await popup.click('[data-theme-id=rose]');
      await popup.waitForTimeout(700);
      expect(await popup.evaluate(() => document.body.dataset.request), scope).toBe('pending');
    }
    expect(chroma.errors).toEqual([]);
  } finally {
    // An open native prompt can delay shutdown.
    await Promise.race([close(), new Promise((r) => setTimeout(r, 5000))]);
  }
});

test('preferences survive a browser restart', async () => {
  const extension = await prepareExtension(true);
  const profile = await mkdtemp(join(tmpdir(), 'chroma-restart-'));
  const start = async () => {
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    return { context, worker: context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')) };
  };
  const saved = { version: 1, enabled: true, globalThemeId: 'peach', sites: { 'a.com': 'rose' } };

  const first = await start();
  await first.worker.evaluate((settings) => chrome.storage.local.set({ settings }), saved);
  await first.context.close();

  const second = await start();
  expect(await second.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings)).toEqual(saved);
  await second.context.close();
  await rm(extension, { recursive: true, force: true });
  await rm(profile, { recursive: true, force: true });
});
