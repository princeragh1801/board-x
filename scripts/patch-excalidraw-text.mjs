// Bold and italic text for the canvas. Excalidraw 0.18 has no font weight or style, so this
// teaches it to read `customData.bold` / `customData.italic` on a text element:
//  - the canvas font string (drawing, measuring, wrapping, the text editor),
//  - measuring a new text element, and reading the size back from a font string,
//  - SVG export.
// Runs on install (both the dev and prod builds). Safe to run again. If Excalidraw changes and a
// snippet is not found, it says so and a unit test (textStylePatch.test.ts) fails.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'node_modules/@excalidraw/excalidraw/dist');
export const MARKER = '/*boardx-text-style*/';

const W = (c) => `${c}?.italic?"italic ":""}\${${c}?.bold?"bold ":""`;

/** [find, replace] per build; each must occur exactly once in that build's files */
const PATCHES = {
  dev: [
    [
      'const fontSize = parseFloat(font);\n  const height = getTextHeight(',
      'const fontSize = parseFloat(font.replace(/^(italic |bold )+/, ""));\n  const height = getTextHeight(',
    ],
    [
      'var getFontString = ({\n  fontSize,\n  fontFamily\n}) => {\n  return `${fontSize}px ${getFontFamilyString({ fontFamily })}`;\n};',
      `var getFontString = ({\n  fontSize,\n  fontFamily,\n  customData\n}) => {\n  return ${MARKER}\`\${${W('customData')}}\${fontSize}px \${getFontFamilyString({ fontFamily })}\`;\n};`,
    ],
    [
      'getFontString({ fontFamily, fontSize }),\n    lineHeight\n  );\n  const textAlign = opts.textAlign',
      'getFontString({ fontFamily, fontSize, customData: opts.customData }),\n    lineHeight\n  );\n  const textAlign = opts.textAlign',
    ],
    [
      'text.setAttribute("font-family", getFontFamilyString(element));',
      'text.setAttribute("font-family", getFontFamilyString(element));\n          if (element.customData?.bold) text.setAttribute("font-weight", "bold");\n          if (element.customData?.italic) text.setAttribute("font-style", "italic");',
    ],
  ],
  prod: [
    ['o=parseFloat(t),i=B6(r,o,n)', 'o=parseFloat(t.replace(/^(italic |bold )+/,"")),i=B6(r,o,n)'],
    [
      'Ee=({fontSize:e,fontFamily:t})=>`${e}px ${ea({fontFamily:t})}`',
      `Ee=({fontSize:e,fontFamily:t,customData:c})=>${MARKER}\`\${${W('c')}}\${e}px \${ea({fontFamily:t})}\``,
    ],
    [
      'i=ht(o,Ee({fontFamily:t,fontSize:n}),r)',
      'i=ht(o,Ee({fontFamily:t,fontSize:n,customData:e.customData}),r)',
    ],
    [
      '_.setAttribute("font-family",ea(e)),',
      '_.setAttribute("font-family",ea(e)),e.customData?.bold&&_.setAttribute("font-weight","bold"),e.customData?.italic&&_.setAttribute("font-style","italic"),',
    ],
  ],
};

export function patchBuild(dir, patches) {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => join(dir, f));
  const text = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
  const missing = [];
  let changed = 0;
  for (const [find, replace] of patches) {
    // Each patch on its own, so an older install gets the newer patches too
    if (files.some((f) => text.get(f).includes(replace))) continue;
    const hits = files.filter((f) => text.get(f).split(find).length === 2);
    if (hits.length !== 1) {
      missing.push(find.slice(0, 60));
      continue;
    }
    text.set(
      hits[0],
      text.get(hits[0]).replace(find, () => replace),
    );
    changed += 1;
  }
  if (missing.length) return `not found: ${missing.join(' | ')}`;
  if (!changed) return 'already';
  for (const [f, s] of text) writeFileSync(f, s);
  return 'patched';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const build of ['dev', 'prod']) {
    let result;
    try {
      result = patchBuild(join(dist, build), PATCHES[build]);
    } catch (e) {
      result = `failed: ${e.message}`;
    }
    const ok = result === 'patched' || result === 'already';
    (ok ? console.log : console.warn)(`Excalidraw ${build} build, bold/italic text: ${result}`);
  }
}
