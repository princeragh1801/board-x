// Copies Excalidraw's font files into public/ so the board works offline (no CDN).
// The CJK font (Xiaolai, ~12 MB) is skipped; Indic text uses system/Noto fonts (see T13).
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts');
const dest = join(root, 'public/excalidraw/fonts');
const SKIP = new Set(['Xiaolai']);

if (!existsSync(src)) {
  console.warn('Excalidraw fonts not found; skipping copy');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const family of readdirSync(src)) {
  if (SKIP.has(family)) continue;
  cpSync(join(src, family), join(dest, family), { recursive: true });
}
console.log('Copied Excalidraw fonts to public/excalidraw/fonts');
