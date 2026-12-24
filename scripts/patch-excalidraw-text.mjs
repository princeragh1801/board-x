// Bold, italic, underline and strikethrough text for the canvas. Excalidraw 0.18 has none of
// them, so this teaches it to read `customData.bold` / `.italic` / `.underline` / `.strike` on a
// text element:
//  - the canvas font string (drawing, measuring, wrapping, the text editor),
//  - measuring a new text element, and reading the size back from a font string,
//  - drawing a line under / through each line of text, and the same in the text editor,
//  - SVG export.
// Later patches may find text an earlier one wrote, so keep them in order.
// Runs on install (both the dev and prod builds). Safe to run again. If Excalidraw changes and a
// snippet is not found, it says so and a unit test (textStylePatch.test.ts) fails.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'node_modules/@excalidraw/excalidraw/dist');
export const MARKER = '/*boardx-text-style*/';

const W = (c) => `${c}?.italic?"italic ":""}\${${c}?.bold?"bold ":""`;

/**
 * Draws the underline / strikethrough for one line of text, just drawn at (x, y) on its
 * baseline, in the text's colour. An expression, so it fits the minified build too.
 */
const DECO = (ctx, el, line, x, y) =>
  `((c,e,t,x,y)=>{const d=e.customData;if(!d||!(d.underline||d.strike))return;` +
  `const w=c.measureText(t).width,s=e.fontSize,h=Math.max(1,s/(d.bold?11:15)),` +
  `l=e.textAlign==="center"?x-w/2:e.textAlign==="right"?x-w:x;` +
  `d.underline&&c.fillRect(l,y+s*0.12,w,h);d.strike&&c.fillRect(l,y-s*0.3,w,h)})` +
  `(${ctx},${el},${line},${x},${y})`;
/** CSS text-decoration for an element (the text editor, SVG export) */
const DECO_CSS = (el) =>
  `[${el}.customData?.underline&&"underline",${el}.customData?.strike&&"line-through"].filter(Boolean).join(" ")||"none"`;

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
    [
      'if (element.customData?.italic) text.setAttribute("font-style", "italic");',
      `if (element.customData?.italic) text.setAttribute("font-style", "italic");\n          text.setAttribute("text-decoration", ${DECO_CSS('element')});`,
    ],
    [
      'context.fillText(\n            lines[index],\n            horizontalOffset,\n            index * lineHeightPx + verticalOffset\n          );',
      `context.fillText(\n            lines[index],\n            horizontalOffset,\n            index * lineHeightPx + verticalOffset\n          );\n          ${DECO('context', 'element', 'lines[index]', 'horizontalOffset', 'index * lineHeightPx + verticalOffset')};`,
    ],
    [
      'Object.assign(editable.style, {\n        font,\n',
      `Object.assign(editable.style, {\n        font,\n        textDecoration: ${DECO_CSS('updatedTextElement')},\n`,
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
    [
      'e.customData?.italic&&_.setAttribute("font-style","italic"),',
      `e.customData?.italic&&_.setAttribute("font-style","italic"),_.setAttribute("text-decoration",${DECO_CSS('e')}),`,
    ],
    [
      'for(let U=0;U<s.length;U++)n.fillText(s[U],d,U*c+l);',
      `for(let U=0;U<s.length;U++){n.fillText(s[U],d,U*c+l);${DECO('n', 'e', 's[U]', 'd', 'U*c+l')}}`,
    ],
    [
      'Object.assign(d.style,{font:MT,',
      `Object.assign(d.style,{font:MT,textDecoration:${DECO_CSS('O')},`,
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
    (ok ? console.log : console.warn)(`Excalidraw ${build} build, text styles: ${result}`);
  }
}
