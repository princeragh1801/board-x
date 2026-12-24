// Text styles (bold, italic, lines, highlight) need a small patch to the canvas library (scripts/patch-excalidraw-text.mjs,
// run on install). If the library is upgraded and the patch no longer applies, this fails.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(__dirname, '../../node_modules/@excalidraw/excalidraw/dist');
const build = (name: string) =>
  readdirSync(join(dist, name))
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(dist, name, f), 'utf8'))
    .join('\n');

test.each(['dev', 'prod'])(
  'the %s canvas build draws, measures and exports bold, italic, underline, strikethrough and highlight',
  (name) => {
    const code = build(name);
    expect(code).toContain('/*boardx-text-style*/');
    expect(code).toMatch(/italic\?"italic ":""\}\$\{\w+\?\.bold\?"bold ":""/);
    expect(code).toMatch(/customData:\s*\w+\.customData/); // a new text box is measured with it
    // The size is read back from "bold 20px …"
    expect(code).toMatch(/parseFloat\(\w+\.replace\(\/\^\(italic \|bold \)\+\/,\s*""\)\)/);
    // Underline / strikethrough: drawn after each line, in the editor and in SVG
    expect(code).toMatch(/fillText\([^;]*\);?\s*\(\(c,e,t,x,y\)=>\{const d=e\.customData;/);
    expect(code).toMatch(/textDecoration:\s*\[\w+\.customData\?\.underline/);
    expect(code).toMatch(/"text-decoration",\s*\[\w+\.customData\?\.underline/);
    // Highlight: behind each line, in SVG and in the editor
    expect(code).toMatch(/const g=e\.customData\?\.highlight;[\s\S]{0,400}fillText\(/);
    expect(code).toMatch(
      /const k=e\.customData\?\.highlight;[\s\S]{0,600}createElementNS\(\s*\w+,\s*"text"\)/,
    );
    expect(code).toMatch(/backgroundColor:\s*\w+\.customData\?\.highlight\s*\|\|\s*"transparent"/);
    expect(code).toMatch(/setAttribute\(\s*"font-weight",\s*"bold"\)/); // SVG export
  },
);
