import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

/**
 * "No hard-coded UI strings": every piece of text a user can see or hear in a component must come
 * from t(). This scans all .tsx files (except tests) for JSX text and user-facing attributes
 * (aria-label, title, placeholder, alt, label…) that contain letters.
 */
const ROOT = join(__dirname, '..');
const TEXT_ATTRS = new Set([
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt',
  'label',
]);
const LETTERS = /\p{L}/u;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'test' ? [] : files(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

function findHardcoded(path: string, text = readFileSync(path, 'utf8')): string[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const where = (node: ts.Node) =>
    `${relative(ROOT, path)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && LETTERS.test(node.getText())) {
      found.push(`${where(node)} text "${node.getText().trim()}"`);
    }
    if (ts.isJsxAttribute(node) && TEXT_ATTRS.has(node.name.getText())) {
      const init = node.initializer;
      const literal =
        init && ts.isStringLiteral(init)
          ? init.text
          : init &&
              ts.isJsxExpression(init) &&
              init.expression &&
              (ts.isStringLiteral(init.expression) ||
                ts.isNoSubstitutionTemplateLiteral(init.expression))
            ? init.expression.text
            : null;
      if (literal && LETTERS.test(literal)) {
        found.push(`${where(node)} ${node.name.getText()}="${literal}"`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test('components have no hard-coded UI strings', () => {
  const all = files(ROOT);
  expect(all.length).toBeGreaterThan(10);
  expect(all.flatMap((f) => findHardcoded(f))).toEqual([]);
});

test('the scanner catches hard-coded text and labels', () => {
  const hits = findHardcoded(
    join(ROOT, 'sample.tsx'),
    'const a = <button aria-label="Close" title={"Hi"} data-x="y">Save <b>{t("ok")}</b> 1:00</button>;',
  );
  expect(hits).toEqual([
    'sample.tsx:1 aria-label="Close"',
    'sample.tsx:1 title="Hi"',
    'sample.tsx:1 text "Save"',
  ]);
});
