import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test('no app code outside src/canvas imports Excalidraw', () => {
  const src = join(import.meta.dirname, '..');
  const offenders = walk(src)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) => !relative(src, f).startsWith('canvas') && !relative(src, f).startsWith('test'))
    .filter((f) => /from\s+['"]@excalidraw\//.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);
});
