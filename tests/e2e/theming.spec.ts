import { BUILTIN_THEMES, findTheme } from '../../src/themes/builtin';
import { contrastRatio } from '../../src/engine/contrastEngine';
import { hex, parseCssColor, toCss } from '../../src/utils/color';
import { HOSTILE_PALETTES } from '../randomPalettes';
import { auditContrast } from './contrastAudit';
import { css, expect, settle, test } from './harness';

const rgb = (theme: string, key: keyof ReturnType<typeof palette>) => toCss(hex(palette(theme)[key]));
const palette = (theme: string) => findTheme(theme)!.palette;

test('themes each kind of component and preserves pictures', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'midnight' });
  const page = await chroma.open('light.html');
  await settle(page);

  expect(await css(page, 'body', 'background-color')).toBe(rgb('midnight', 'background'));
  expect(await css(page, '#side', 'background-color')).toBe(rgb('midnight', 'sidebar'));
  expect(await css(page, '#card', 'background-color')).toBe(rgb('midnight', 'card'));
  expect(await css(page, '#card', 'border-top-color')).toBe(rgb('midnight', 'border'));
  expect(await css(page, '#title', 'color')).toBe(rgb('midnight', 'text'));
  expect(await css(page, '#muted', 'color')).toBe(rgb('midnight', 'textMuted'));
  expect(await css(page, '#link', 'color')).toBe(rgb('midnight', 'link'));
  expect(await css(page, '#btn', 'background-color')).toBe(rgb('midnight', 'button'));
  expect(await css(page, '#danger', 'background-color')).toBe('rgb(207, 34, 46)');
  expect(await css(page, '#important', 'color')).not.toBe('rgb(51, 51, 51)');
  expect(await css(page, '#inline', 'background-color')).not.toBe('rgb(250, 250, 250)');
  expect(await css(page, '#mask', 'background-color')).toBe(rgb('midnight', 'text'));
  expect(await css(page, '#tag', 'background-color', '::before')).not.toBe('rgb(221, 244, 255)');
  expect(await css(page, '#fade', 'background-image')).toContain('linear-gradient');
  expect(await css(page, '#fade', 'background-image')).not.toContain('255, 255, 255');

  // Pictures, photos and coloured logos stay; black logo parts become visible.
  expect(await css(page, '#hero', 'background-image')).toContain('url(');
  expect(await css(page, '#heroText', 'color')).toBe('rgb(255, 255, 255)');
  expect(await page.locator('#img').evaluate((el) => el.getAttributeNames().filter((n) => n.startsWith('data-cr')))).toEqual([]);
  expect(await css(page, '#img', 'filter')).toBe('none');
  expect(await css(page, '#logoRed', 'fill')).toBe('rgb(255, 0, 0)');
  expect(await css(page, '#logoBlack', 'fill')).toBe(rgb('midnight', 'text'));
  expect(await css(page, '#path', 'fill')).toBe(rgb('midnight', 'text'));
  // The background of a drawing changes together with the labels on it.
  const chart = [await css(page, '#chartLabel', 'fill'), await css(page, '#chart', 'background-color')].map((c) => parseCssColor(c)!);
  expect(contrastRatio(chart[0]!, chart[1]!)).toBeGreaterThan(4.5);
  expect(chroma.errors).toEqual([]);
});

for (const fixture of ['light.html', 'dark.html', 'chat.html', 'mail.html']) {
  test(`all text stays readable in every theme: ${fixture}`, async ({ chroma }) => {
    await chroma.set({ globalThemeId: 'lavender' });
    const page = await chroma.open(fixture);
    await page.evaluate(() => document.querySelector('.scrim')?.classList.add('open'));
    for (const { id } of BUILTIN_THEMES) {
      await chroma.set({ globalThemeId: id });
      await page.waitForTimeout(350); // let the fixture's own transitions finish
      const { checked, failures } = await auditContrast(page);
      expect(checked, id).toBeGreaterThan(5);
      expect(failures, id).toEqual([]);
    }
  });
}

test('all text stays readable with badly chosen custom colours', async ({ chroma }) => {
  const customThemes = Object.entries(HOSTILE_PALETTES).map(([name, palette], i) => ({ id: `custom-${i}`, name, palette }));
  const page = await chroma.open('light.html');
  for (const { id, name } of customThemes) {
    await chroma.set({ customThemes, globalThemeId: id });
    await page.waitForTimeout(350);
    const { checked, failures } = await auditContrast(page);
    expect(checked, name).toBeGreaterThan(5);
    expect(failures, name).toEqual([]);
  }
});

test('an element recreated with CHROMA’s markers is not themed twice', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'lavender' });
  const page = await chroma.open('light.html');
  // Frameworks rebuild server-rendered elements, copying attributes they find.
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.id = 'bar';
    bar.textContent = 'Announcement';
    bar.style.cssText = 'background:#011a53;color:#fff;height:48px;transition:background-color .3s,color .3s';
    document.body.append(bar);
  });
  await page.waitForTimeout(700);
  const first = await css(page, '#bar', 'background-color');
  await page.evaluate(() => {
    const bar = document.querySelector('#bar')!;
    const copy = bar.cloneNode(true) as Element;
    bar.replaceWith(copy);
    void getComputedStyle(copy).backgroundColor; // pages often read layout right after rendering
  });
  await page.waitForTimeout(900);
  expect(await css(page, '#bar', 'background-color')).toBe(first);
  expect((await auditContrast(page)).failures).toEqual([]);
});

test('repeated changes to an element with a transition do not drift', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'lavender' });
  const page = await chroma.open('light.html');
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.id = 'bar';
    bar.textContent = 'Announcement';
    bar.style.cssText = 'background:#011a53;color:#fff;height:48px;transition:background-color .3s,color .3s';
    document.body.append(bar);
  });
  await page.waitForTimeout(700);
  const first = await css(page, '#bar', 'background-color');
  for (const name of ['a', 'b', 'c', 'd']) {
    await page.evaluate((n) => document.querySelector('#bar')!.setAttribute('class', n), name);
    await page.waitForTimeout(500);
    expect(await css(page, '#bar', 'background-color')).toBe(first);
  }
});

test('recognises a dark app whose colour sits on a wrapper', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'sage' });
  const page = await chroma.open('dark.html');
  await settle(page);
  expect(await css(page, '#root', 'background-color')).toBe(rgb('sage', 'background'));
  expect(await css(page, '#nav', 'background-color')).toBe(rgb('sage', 'sidebar'));
  expect(await css(page, '#btn', 'background-color')).toBe(rgb('sage', 'button'));
});

test('restores the page exactly', async ({ chroma }) => {
  const snapshot = () =>
    Array.from(document.querySelectorAll('*'), (el) => {
      const s = getComputedStyle(el);
      const b = getComputedStyle(el, '::before');
      return [el.tagName, s.color, s.backgroundColor, s.backgroundImage, s.borderTopColor, s.fill, b.color, b.backgroundColor, el.getAttributeNames().join()].join('|');
    });
  const page = await chroma.open('light.html');
  const original = await page.evaluate(snapshot);
  await chroma.set({ globalThemeId: 'coffee' });
  await expect.poll(() => css(page, 'body', 'background-color')).toBe(rgb('coffee', 'background'));
  expect(await page.evaluate(snapshot)).not.toEqual(original);
  await chroma.set({ globalThemeId: 'original' });
  await page.waitForTimeout(350);
  expect(await page.evaluate(snapshot)).toEqual(original);
  expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
});

test('hover, dropdowns and dialogs', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'rose' });
  const page = await chroma.open('light.html');
  await settle(page);

  await page.hover('#menuButton');
  await expect(page.locator('#dropdown')).toBeVisible();
  expect(await css(page, '#dropdown', 'background-color')).toBe(rgb('rose', 'card'));
  const rest = await css(page, '#item', 'background-color');
  await page.hover('#item');
  await expect.poll(() => css(page, '#item', 'background-color')).not.toBe(rest);
  expect((await auditContrast(page)).failures).toEqual([]);
  await page.mouse.move(700, 5);
  await expect.poll(() => css(page, '#item', 'background-color')).toBe(rest);

  await page.click('#openModal');
  await expect(page.locator('#dialog')).toBeVisible();
  await settle(page);
  expect(await css(page, '#scrim', 'background-color')).toBe('rgba(0, 0, 0, 0.5)');
  expect(await css(page, '#dialog', 'background-color')).toBe(rgb('rose', 'card'));
});

test('single-page navigation, dynamic content and a site’s own dark switch', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'ocean' });
  const page = await chroma.open('home');
  await page.click('text=Profile');
  await expect(page.locator('#heading')).toHaveText('profile');
  await settle(page);
  expect(await css(page, '.card', 'background-color')).toBe(rgb('ocean', 'card'));
  await page.goBack();
  await settle(page);
  expect(await css(page, '#heading', 'color')).toBe(rgb('ocean', 'text'));

  // Cloned nodes, late stylesheets and class changes.
  await page.evaluate(() => {
    document.querySelector('#view')!.append(document.querySelector('.card')!.cloneNode(true));
    document.querySelector('.card')!.classList.add('active');
    const style = document.createElement('style');
    style.textContent = '#heading{background:#ffe0e0}';
    document.head.append(style);
  });
  await page.waitForTimeout(1300);
  expect(await css(page, '.card:last-child', 'background-color')).toBe(rgb('ocean', 'card'));
  expect(await css(page, '.active', 'background-color')).not.toBe('rgb(10, 102, 194)');
  expect(await css(page, '#heading', 'background-color')).not.toBe('rgb(255, 224, 224)');

  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.waitForTimeout(1300);
  expect(await css(page, 'body', 'background-color')).toBe(rgb('ocean', 'background'));
  expect((await auditContrast(page)).failures).toEqual([]);
  expect(chroma.errors).toEqual([]);
});

test('streaming chat stays themed and readable', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'nordic' });
  const page = await chroma.open('chat.html');
  await page.evaluate(() => (window as unknown as { stream(n: number): Promise<void> }).stream(120));
  await settle(page);
  expect(await css(page, '#streamed', 'color')).toBe(rgb('nordic', 'text'));
  expect(await css(page, '#send', 'background-color')).toBe(rgb('nordic', 'button'));
  expect(await css(page, '#composer', 'box-shadow')).not.toContain('rgba(0, 0, 0, 0.15) 0px 0px 0px 1px');
  expect((await auditContrast(page)).failures).toEqual([]);
  await page.evaluate(() => (document.documentElement.className = 'dark'));
  await page.waitForTimeout(1300);
  expect(await css(page, 'body', 'background-color')).toBe(rgb('nordic', 'background'));
  expect((await auditContrast(page)).failures).toEqual([]);
  expect(chroma.errors).toEqual([]);
});

test('scrolling a busy app costs little extra', async ({ chroma }) => {
  // Processor time, compared with the same page without a theme: elapsed time would depend on how busy the computer is.
  const scroll = async (theme: string) => {
    await chroma.set({ globalThemeId: theme });
    const page = await chroma.open('app.html');
    await page.bringToFront();
    const session = await chroma.context.newCDPSession(page);
    await session.send('Performance.enable', { timeDomain: 'threadTicks' });
    await page.waitForTimeout(1500);
    const work = async () => (await session.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value * 1000;
    const before = await work();
    await page.mouse.move(400, 400);
    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(i % 4 === 3 ? 130 : 30);
    }
    return { page, spent: (await work()) - before };
  };
  const plain = await scroll('original');
  await plain.page.close();
  const { page, spent } = await scroll('midnight');
  console.log(`[scroll] ${Math.round(spent)}ms of work, ${Math.round(plain.spent)}ms without a theme`);
  expect(spent).toBeLessThan(plain.spent * 7); // usually 2 or less, 4 on an overloaded computer; 13 or more if every class change re-measures the whole list

  // A class that only changes the contents still takes effect, a moment later.
  const meta = '.row:nth-child(900) .meta';
  const rest = await css(page, meta, 'color');
  await page.evaluate(() => document.querySelector('#app')!.classList.add('alt'));
  await expect.poll(() => css(page, meta, 'color')).not.toBe(rest);
});

// Sites often use the very colours a theme uses, above all white. An element that is
// looked at again must not take a theme's colour for the site's own, or the reverse.
for (const [name, colors] of Object.entries({
  'white text': { background: '#121212', surface: '#1f1f1f', sidebar: '#191919', card: '#232323', text: '#ffffff', textMuted: '#afafaf', button: '#d1d1d1', border: '#393939' },
  'the site\u2019s own text and link colours': { background: '#f6f8fa', surface: '#e8ecf0', sidebar: '#ffffff', card: '#fff7e8', text: '#24292f', textMuted: '#0969da', link: '#cf222e', button: '#1f883d' },
})) {
  test(`looking at a page again changes nothing: theme with ${name}`, async ({ chroma }) => {
    const theme = { id: 'custom-same', name: 'Same', palette: { ...palette('midnight'), ...colors } };
    await chroma.set({ customThemes: [theme], globalThemeId: theme.id });
    const page = await chroma.open('light.html');
    await page.waitForTimeout(600);
    const look = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('body, body *')].map((el) => {
          const parts = [null, '::before'].map((part) => {
            const s = getComputedStyle(el, part);
            return [s.color, s.backgroundColor, s.backgroundImage.slice(0, 80), s.borderTopColor, s.fill].join(' | ');
          });
          return `${el.tagName}#${el.id}.${el.className} ${parts.join(' || ')}`;
        }),
      );
    const first = await look();
    // One element at a time, then everything at once: what surrounds an element is themed in the first case.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('body *')) el.classList.add('again');
    });
    await page.waitForTimeout(600);
    expect((await look()).map((line) => line.replace(/ ?again/, ''))).toEqual(first);
    for (const selector of ['#card', '#btn', '.dropdown', '#dialog', 'header', '#side', '#para', '#caption', '#chip']) {
      await page.evaluate((s) => document.querySelector(s)!.classList.toggle('again'), selector);
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(600);
    expect((await look()).map((line) => line.replace(/ ?again/, ''))).toEqual(first);
    expect((await auditContrast(page)).failures).toEqual([]);
  });
}

test('shadow DOM and frames', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'midnight' });
  const page = await chroma.open('embedded.html');
  await page.waitForTimeout(900);
  const boxColor = (name: string) =>
    page.evaluate((n) => {
      const root = (window as unknown as Record<string, ShadowRoot>)[`shadow_${n}`]!;
      return getComputedStyle(root.querySelector('.box')!).backgroundColor;
    }, name);
  for (const name of ['open-card', 'closed-card', 'late-card']) {
    expect(await boxColor(name), name).not.toBe('rgb(244, 244, 244)');
  }
  for (const id of ['same', 'srcdoc', 'cross']) {
    const frame = await (await page.$(`#${id}`))!.contentFrame();
    const body = await frame!.evaluate(() => {
      const root = document.querySelector('#root') ?? document.body;
      return getComputedStyle(root).backgroundColor;
    });
    expect(body, id).toBe(rgb('midnight', 'background'));
  }
  const clear = await (await page.$('#clear'))!.contentFrame();
  expect(await clear!.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgba(0, 0, 0, 0)');

  await chroma.set({ globalThemeId: 'original' });
  await settle(page);
  for (const name of ['open-card', 'closed-card', 'late-card']) expect(await boxColor(name)).toBe('rgb(244, 244, 244)');
});

test('stays fast and goes idle on a 15,000-element page', async ({ chroma }) => {
  await chroma.set({ globalThemeId: 'midnight' });
  const page = await chroma.context.newPage();
  await page.addInitScript(() => {
    const w = window as unknown as { longTasks: number[] };
    w.longTasks = [];
    new PerformanceObserver((l) => w.longTasks.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' });
  });
  await page.goto(`${chroma.origin()}/large.html`);
  const last = '.row:last-child .b';
  await expect.poll(() => css(page, last, 'background-color'), { timeout: 15_000 }).toBe(rgb('midnight', 'button'));
  const doneAt = await page.evaluate(() => performance.now());
  const tasks = await page.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks);

  const added = await page.evaluate(async () => {
    const start = performance.now();
    (window as unknown as { addRows(n: number): void }).addRows(200);
    const el = document.querySelector('.row:last-child .b')!;
    while (getComputedStyle(el).backgroundColor === 'rgb(10, 102, 194)') await new Promise(requestAnimationFrame);
    return performance.now() - start;
  });

  // Idle means idle: no attribute writes once everything is themed.
  await page.waitForTimeout(1500);
  const writes = await page.evaluate(async () => {
    let n = 0;
    const mo = new MutationObserver((r) => (n += r.length));
    mo.observe(document, { subtree: true, attributes: true, childList: true });
    await new Promise((r) => setTimeout(r, 1000));
    return n;
  });
  console.log(`[perf] themed after ${Math.round(doneAt)}ms; long tasks ${tasks.map(Math.round).join(',')}ms; 200 new rows ${Math.round(added)}ms`);
  expect(writes).toBe(0);
  expect(doneAt).toBeLessThan(6000);
  expect(added).toBeLessThan(1000);
});
