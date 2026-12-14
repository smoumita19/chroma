import { test as base, chromium, expect, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Settings } from '../../src/types/settings';

const ROOT = resolve(import.meta.dirname, '../..');

/**
 * Permission prompts are native UI that automation cannot click, so tests run a
 * copy of the build in which host access is pre-granted and the editor's panel is reachable.
 */
export async function prepareExtension(grantAll: boolean): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'chroma-ext-'));
  await cp(join(ROOT, 'dist'), dir, { recursive: true });
  if (grantAll) {
    const path = join(dir, 'manifest.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    await writeFile(path, JSON.stringify({ ...manifest, host_permissions: ['http://*/*', 'https://*/*'] }));
    // The editor hides its panel from web pages in a closed shadow root, which hides it from Playwright too.
    const editor = join(dir, 'editor.js');
    const code = await readFile(editor, 'utf8');
    const opened = code.replace(/mode:\s*[`"']closed[`"']/, 'mode:"open"');
    if (opened === code) throw new Error('editor.js no longer contains the closed shadow root');
    await writeFile(editor, opened);
  }
  return dir;
}

export class Chroma {
  readonly errors: string[] = [];

  constructor(
    readonly context: BrowserContext,
    readonly worker: Worker,
    readonly origin: (site?: string) => string,
  ) {}

  async set(settings: Partial<Settings>): Promise<void> {
    await this.worker.evaluate(async (next) => {
      await chrome.storage.local.set({
        settings: { version: 1, enabled: true, globalThemeId: 'original', sites: {}, customThemes: [], ...next },
      });
    }, settings);
  }

  get(): Promise<Settings> {
    return this.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings as Settings);
  }

  async waitForRegistration(): Promise<void> {
    await expect
      .poll(() => this.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length))
      .toBe(1);
  }

  async open(fixture: string, site = 'site-a.localhost'): Promise<Page> {
    const page = await this.context.newPage();
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && this.errors.push(message.text()));
    await page.goto(`${this.origin(site)}/${fixture}`);
    return page;
  }

  /** An extension page such as "studio.html" or "options.html". */
  async page(path: string): Promise<Page> {
    const page = await this.context.newPage();
    page.on('pageerror', (error) => this.errors.push(`${path}: ${error.message}`));
    page.on('console', (message) => message.type() === 'error' && this.errors.push(`${path}: ${message.text()}`));
    await page.goto(`chrome-extension://${this.worker.url().split('/')[2]}/${path}`);
    return page;
  }

  /** Opens the popup in a tab, pretending `target` is the active one. */
  async popup(target: Page): Promise<Page> {
    const url = target.url();
    const tabId = await this.worker.evaluate(
      async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id ?? null,
      url,
    );
    const popup = await this.context.newPage();
    popup.on('pageerror', (error) => this.errors.push(`popup: ${error.message}`));
    popup.on('console', (message) => message.type() === 'error' && this.errors.push(`popup: ${message.text()}`));
    await popup.addInitScript(
      ([id, tabUrl]) => {
        chrome.tabs.query = (async () => [{ id, url: tabUrl }]) as unknown as typeof chrome.tabs.query;
      },
      [tabId, url] as const,
    );
    await popup.setViewportSize({ width: 348, height: 600 });
    await popup.goto(`chrome-extension://${this.worker.url().split('/')[2]}/popup.html`);
    return popup;
  }
}

async function serveFixtures(): Promise<Server> {
  const server = createServer(async (request, response) => {
    const name = new URL(request.url!, 'http://x').pathname.slice(1);
    try {
      const file = await readFile(join(ROOT, 'tests/fixtures', /^[\w-]+\.\w+$/.test(name) ? name : 'missing'));
      const type = name.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8';
      response.writeHead(200, { 'content-type': type }).end(file);
    } catch {
      // Any other path is a route of the single-page app fixture.
      const isIcon = name === 'favicon.ico';
      response.writeHead(isIcon ? 204 : 200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(isIcon ? undefined : await readFile(join(ROOT, 'tests/fixtures/spa.html')));
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

export async function launch(
  grantAll = true,
  change?: (extensionDir: string) => Promise<void>,
): Promise<{ chroma: Chroma; close(): Promise<void> }> {
  const extension = await prepareExtension(grantAll);
  await change?.(extension);
  const profile = await mkdtemp(join(tmpdir(), 'chroma-profile-'));
  const server = await serveFixtures();
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const { port } = server.address() as AddressInfo;
  const chroma = new Chroma(context, worker, (site = 'site-a.localhost') => `http://${site}:${port}`);
  if (grantAll) await chroma.waitForRegistration();
  return {
    chroma,
    close: async () => {
      await context.close();
      server.close();
      await rm(extension, { recursive: true, force: true });
      await rm(profile, { recursive: true, force: true });
    },
  };
}

export const test = base.extend<{ chroma: Chroma }>({
  // eslint-disable-next-line no-empty-pattern
  chroma: async ({}, use) => {
    const { chroma, close } = await launch();
    await use(chroma);
    await close();
  },
});

export { expect };

/** CHROMA makes its text colours 0.4% see-through to recognise them; tests compare the colour itself. */
export const unmarked = (color: string): string => color.replace(/rgba\((\d+, \d+, \d+), 0\.99\d*\)/g, 'rgb($1)');

export const css = async (page: Page, selector: string, property: string, pseudo?: string): Promise<string> =>
  unmarked(await page
    .locator(selector)
    .first()
    .evaluate((el, [p, ps]) => getComputedStyle(el, ps || undefined).getPropertyValue(p!), [property, pseudo ?? '']));

/** Resolves when the engine has had time to settle after a change. */
export const settle = (page: Page): Promise<void> =>
  page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))),
  );
