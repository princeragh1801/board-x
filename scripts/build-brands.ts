// Builds every brand in brands/ (or the ones named) from the same code into dist-brands/<id>,
// then checks that each build carries its own name, colours and icons.
//   npm run build:brands [-- demo boardx]
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND_ASSETS, brandCss, loadBrand } from './brand.ts';

const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync('brands', { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join('brands', d.name, 'brand.json')))
      .map((d) => d.name);

const problems: string[] = [];
for (const id of ids) {
  const { brand, assets } = loadBrand(id);
  const out = join('dist-brands', id);
  console.log(`\n▶ ${brand.name} → ${out}`);
  execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], {
    stdio: 'inherit',
    env: { ...process.env, BRAND: id },
  });

  const fail = (what: string) => problems.push(`${id}: ${what}`);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  if (!html.includes(`<title>${brand.name}</title>`)) fail('page title');
  if (!html.includes(`name="theme-color" content="${brand.colors.primary}"`)) fail('theme colour');
  if (!html.includes(brandCss(brand))) fail('brand colours');

  const manifest = JSON.parse(readFileSync(join(out, 'manifest.webmanifest'), 'utf8'));
  if (manifest.name !== brand.name || manifest.short_name !== brand.shortName)
    fail('manifest name');
  if (manifest.theme_color !== brand.colors.primary) fail('manifest colour');

  for (const a of BRAND_ASSETS) {
    const built = join(out, a);
    if (!existsSync(built) || !readFileSync(built).equals(readFileSync(assets[a]))) fail(a);
  }
  const sw = readFileSync(join(out, 'sw.js'), 'utf8');
  if (!sw.includes('icon.svg')) fail('logo not cached for offline use');

  const js = readdirSync(join(out, 'assets')).filter((f) => f.endsWith('.js'));
  const named = js.some((f) =>
    // The minifier may write the name in any quotes
    ['"', "'", '`'].some((q) =>
      readFileSync(join(out, 'assets', f), 'utf8').includes(`name:${q}${brand.name}${q}`),
    ),
  );
  if (!named) fail('brand name not in the app code');
  for (const other of ids.filter((o) => o !== id)) {
    const otherName = loadBrand(other).brand.name;
    if (html.includes(`<title>${otherName}</title>`) || manifest.name === otherName) {
      fail(`still named ${otherName}`);
    }
  }
  console.log(problems.some((p) => p.startsWith(`${id}:`)) ? '  ✗ problems' : '  ✓ checked');
}

if (problems.length) {
  console.error(`\nBrand builds have problems:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`\n${ids.length} brand builds from the same code: ${ids.join(', ')}`);
