// Checks a locale file against English: every key, no extra keys, same {placeholders}, and every
// value written in the language's own script. Usage: node scripts/check-locale.mjs <code>
import { readFileSync } from 'node:fs';

const SCRIPTS = {
  hi: 'Devanagari',
  mr: 'Devanagari',
  ta: 'Tamil',
  bn: 'Bengali',
  as: 'Bengali',
  brx: 'Devanagari',
  doi: 'Devanagari',
  gu: 'Gujarati',
  kn: 'Kannada',
  ks: 'Arabic',
  kok: 'Devanagari',
  mai: 'Devanagari',
  ml: 'Malayalam',
  mni: 'Meetei_Mayek',
  ne: 'Devanagari',
  or: 'Oriya',
  pa: 'Gurmukhi',
  sa: 'Devanagari',
  sat: 'Ol_Chiki',
  sd: 'Arabic',
  te: 'Telugu',
  ur: 'Arabic',
};
const SAME = new Set(['app.name', 'toolbar.withShortcut']);

/** The `'key': 'value'` pairs of a locale file (values are JS string literals) */
function entries(path) {
  const src = readFileSync(path, 'utf8');
  const body = src.slice(src.indexOf('= {') + 3, src.lastIndexOf('}'));
  return new Function(`return {${body}};`)();
}

const code = process.argv[2];
if (!SCRIPTS[code]) throw new Error(`unknown language ${code}`);
const en = entries('src/i18n/locales/en.ts');
const dict = entries(`src/i18n/locales/${code}.ts`);
const script = new RegExp(`\\p{Script=${SCRIPTS[code]}}`, 'u');
const ph = (s) =>
  [...s.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join();
const problems = [];
for (const k of Object.keys(en)) {
  if (!(k in dict)) problems.push(`missing: ${k}`);
  else if (typeof dict[k] !== 'string') problems.push(`not a string: ${k}`);
  else {
    if (ph(dict[k]) !== ph(en[k])) problems.push(`placeholders differ: ${k}`);
    if (!SAME.has(k) && !script.test(dict[k])) problems.push(`not in ${SCRIPTS[code]}: ${k}`);
    if (SAME.has(k) && dict[k] !== en[k]) problems.push(`must equal English: ${k}`);
  }
}
for (const k of Object.keys(dict)) if (!(k in en)) problems.push(`extra key: ${k}`);
if (Object.keys(dict).join() !== Object.keys(en).join() && !problems.length) {
  problems.push('keys are not in the same order as en.ts');
}
console.log(
  problems.length ? problems.join('\n') : `${code}: OK (${Object.keys(dict).length} keys)`,
);
process.exit(problems.length ? 1 : 0);
