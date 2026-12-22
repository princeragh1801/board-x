// Copies the on-device handwriting reader (Tesseract, Apache-2.0) and its English and Hindi
// language data into public/ocr, so reading handwriting works offline (no CDN).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const dest = join(root, 'public/ocr');
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
  ['@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz', 'lang/hin.traineddata.gz'],
];

if (!existsSync(join(nm, 'tesseract.js'))) {
  console.warn('Tesseract not installed; skipping copy');
  process.exit(0);
}
mkdirSync(join(dest, 'lang'), { recursive: true });
for (const [from, to] of files) {
  if (!existsSync(join(nm, from))) {
    console.warn(`Missing ${from}; handwriting reading will not work offline`);
    continue;
  }
  copyFileSync(join(nm, from), join(dest, to));
}
console.log('Copied the handwriting reader to public/ocr');
