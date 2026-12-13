import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { BUILTIN_THEMES } from '../../src/themes/builtin';
import { HOSTILE_PALETTES } from '../randomPalettes';
import { expect, test } from './harness';

const customThemes = Object.entries(HOSTILE_PALETTES).map(([name, palette], i) => ({ id: `custom-${i}`, name, palette }));

async function violations(page: Page, include?: string): Promise<string[]> {
  await page.waitForTimeout(300); // colour transitions
  const builder = new AxeBuilder({ page }).setLegacyMode().withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']);
  const { violations: found } = await (include ? builder.include(include) : builder).analyze();
  return found.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} (${n.failureSummary?.split('\n')[1]?.trim()})`).join('; ')}`);
}

test('popup and settings in every theme, including badly chosen ones', async ({ chroma }) => {
  test.setTimeout(120_000);
  const popup = await chroma.popup(await chroma.open('light.html'));
  const options = await chroma.page('options.html');
  for (const { id } of [{ id: 'original' }, ...BUILTIN_THEMES, ...customThemes]) {
    await chroma.set({
      globalThemeId: id, customThemes, sites: { 'b.com': 'rose' },
      edits: { 'a.com': { enabled: true, rules: [{ selector: 'h1', label: 'Heading', text: '#ff0000' }] } },
    });
    expect(await violations(popup), `popup ${id}`).toEqual([]);
    expect(await violations(options), `settings ${id}`).toEqual([]);
  }
});

test('settings with a schedule, and the studio with its messages and dialog', async ({ chroma }) => {
  await chroma.set({ customThemes, schedule: { mode: 'time', day: 'peach', night: 'coffee', dayStart: '07:00', nightStart: '07:00' } });
  expect(await violations(await chroma.page('options.html')), 'schedule').toEqual([]);
  const studio = await chroma.page('studio.html#theme=custom-3&site=a.com');
  await studio.getByLabel('Accent', { exact: true }).fill('#zz');
  expect(await violations(studio), 'studio').toEqual([]);
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  expect(await violations(studio), 'dialog').toEqual([]);
});

test('element editor', async ({ chroma }) => {
  const page = await chroma.open('light.html');
  const popup = await chroma.popup(page);
  await popup.getByRole('button', { name: 'Edit elements' }).click();
  await expect(page.locator('chroma-editor .panel')).toBeVisible();
  await page.bringToFront();
  expect(await violations(page, 'chroma-editor'), 'empty').toEqual([]);
  await page.click('#card p');
  await page.locator('chroma-editor').getByLabel('Text HEX').fill('#eeeeee');
  expect(await violations(page, 'chroma-editor'), 'editing').toEqual([]);
});

test('CHROMA’s own windows cannot reach the network', async ({ chroma }) => {
  const studio = await chroma.page('studio.html');
  const outcome = await studio.evaluate((url) => fetch(url).then(() => 'reached', () => 'blocked'), `${chroma.origin()}/light.html`);
  expect(outcome).toBe('blocked');
});
