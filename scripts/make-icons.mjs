// Renders a brand's app icons (SVG → PNG) for the web app manifest. Run after changing the SVGs:
//   node scripts/make-icons.mjs [brand]      (default: boardx; brands live in brands/<brand>/)
// The PNGs are committed, so normal builds don't need a browser.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const dir = `brands/${process.argv[2] ?? 'boardx'}`;
const jobs = [
  { svg: 'icon.svg', out: 'icons/icon-192.png', size: 192 },
  { svg: 'icon.svg', out: 'icons/icon-512.png', size: 512 },
  { svg: 'icons/icon-maskable.svg', out: 'icons/icon-maskable-512.png', size: 512 },
  { svg: 'icon.svg', out: 'icons/apple-touch-icon.png', size: 180 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { svg, out, size } of jobs) {
  const markup = await readFile(`${dir}/${svg}`, 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`,
  );
  await page.locator('svg').screenshot({ path: `${dir}/${out}`, omitBackground: true });
  console.log('wrote', `${dir}/${out}`);
}
await browser.close();
