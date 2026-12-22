// Writes src-tauri/tauri.brand.json for the chosen brand (BRAND=<id>); `npm run windows:build`
// passes it to `tauri build --config`, which merges it over tauri.conf.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadBrand } from './brand.ts';

const { brand } = loadBrand(process.env.BRAND || undefined);
const base = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
  app: { windows: Record<string, unknown>[] };
};
const config = {
  productName: brand.name,
  identifier: brand.appId,
  // A merge replaces arrays whole: keep every window setting, change only the title
  app: { windows: base.app.windows.map((w) => ({ ...w, title: brand.name })) },
};
writeFileSync('src-tauri/tauri.brand.json', `${JSON.stringify(config, null, 2)}\n`);
console.log(`Windows build for ${brand.name} (${brand.appId})`);
