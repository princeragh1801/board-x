// Renders the app icons (SVG → PNG) for the web app manifest. Run after changing the SVGs:
//   node scripts/make-icons.mjs
// The PNGs are committed, so normal builds don't need a browser.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const jobs = [
  { svg: 'public/icon.svg', out: 'public/icons/icon-192.png', size: 192 },
  { svg: 'public/icon.svg', out: 'public/icons/icon-512.png', size: 512 },
  { svg: 'public/icons/icon-maskable.svg', out: 'public/icons/icon-maskable-512.png', size: 512 },
  { svg: 'public/icon.svg', out: 'public/icons/apple-touch-icon.png', size: 180 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { svg, out, size } of jobs) {
  const markup = await readFile(svg, 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`,
  );
  await page.locator('svg').screenshot({ path: out, omitBackground: true });
  console.log('wrote', out);
}
await browser.close();
