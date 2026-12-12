import { mkdir, writeFile } from 'node:fs/promises';
import { findTheme } from '../../src/themes/builtin';
import { auditContrast } from '../e2e/contrastAudit';
import { expect, test } from '../e2e/harness';

/**
 * Runs against the real websites, signed out. Results depend on the network and
 * on what each site serves to automation, so this is a report, not a gate:
 * it only fails when CHROMA does not run or does not restore the page.
 */
const SITES: Record<string, string> = {
  google: 'https://www.google.com/search?q=lavender',
  'google-home': 'https://www.google.com/',
  github: 'https://github.com/darkreader/darkreader',
  linkedin: 'https://www.linkedin.com/',
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/login',
  youtube: 'https://www.youtube.com/results?search_query=nature',
  wikipedia: 'https://en.wikipedia.org/wiki/Lavender',
  scaler: 'https://www.scaler.com/',
  gmail: 'https://mail.google.com/',
};
const OUT = 'test-results/live';

for (const [name, url] of Object.entries(SITES)) {
  test(name, async ({ chroma }) => {
    await mkdir(OUT, { recursive: true });
    const page = await chroma.context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
    const markers = () =>
      page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => e.getAttributeNames().some((n) => n.startsWith('data-cr-'))).length);

    await page.screenshot({ path: `${OUT}/${name}-original.png` });
    const errorsBefore = errors.length;
    const original = await auditContrast(page);
    const report: Record<string, unknown> = {
      name, finalUrl: page.url().split('?')[0], status: response?.status(), title: await page.title(),
      elements: await page.evaluate(() => document.querySelectorAll('*').length),
      original: `${original.failures.length}/${original.checked}`,
    };
    for (const theme of ['midnight', 'lavender']) {
      await chroma.set({ globalThemeId: theme });
      await page.waitForTimeout(2500);
      const audit = await auditContrast(page);
      await page.screenshot({ path: `${OUT}/${name}-${theme}.png` });
      report[theme] = `${audit.failures.length}/${audit.checked}`;
      report[`${theme}Failures`] = audit.failures.slice(0, 6);
      expect(await markers(), 'elements themed').toBeGreaterThan(0);
      expect(findTheme(theme)).not.toBeNull();
    }
    report.newPageErrors = errors.slice(errorsBefore);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    report.themedAfterReload = (await markers()) > 0;
    await chroma.set({ globalThemeId: 'original' });
    await page.waitForTimeout(800);
    expect(await markers(), 'markers left after restore').toBe(0);
    await writeFile(`${OUT}/${name}.json`, JSON.stringify(report, null, 2));
  });
}
