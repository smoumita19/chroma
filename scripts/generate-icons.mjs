// Renders the logo to the PNG sizes Chrome needs. Run with: npm run icons
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/components/Logo.tsx', import.meta.url), 'utf8');
const svg = /<svg[\s\S]*<\/svg>/
  .exec(source)[0]
  .replace(/width=\{size\} height=\{size\}/, 'width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"')
  .replace('strokeWidth="20"', 'stroke-width="20"');

const browser = await chromium.launch();
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
  await page.screenshot({ path: `public/icons/icon-${size}.png`, omitBackground: true });
}
await browser.close();
