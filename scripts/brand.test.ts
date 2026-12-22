// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BRAND_ASSETS,
  brandCss,
  brandHtml,
  brandManifest,
  brandProblems,
  contrast,
  loadBrand,
} from './brand';

const good = {
  name: 'Acme Board',
  shortName: 'Acme',
  description: 'A test brand.',
  appId: 'com.acme.board',
  colors: {
    primary: '#112233',
    accent: '#1f6feb',
    accentSoft: '#dbe8ff',
    onAccent: '#ffffff',
    background: '#ffffff',
  },
};

describe('contrast', () => {
  test('matches WCAG ratios', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 1);
  });
});

describe('brandProblems', () => {
  test('a good brand has none', () => {
    expect(brandProblems(good)).toEqual([]);
  });

  test('missing and malformed fields are listed', () => {
    expect(brandProblems({})).toEqual(
      expect.arrayContaining([
        'name is missing',
        'shortName is missing',
        'appId must look like com.example.board',
        'colors.accent must be #rrggbb',
      ]),
    );
    expect(brandProblems({ ...good, shortName: 'A very long short name' })).toEqual([
      'shortName is longer than 12 letters',
    ]);
    expect(brandProblems({ ...good, appId: 'Acme Board' })).toHaveLength(1);
    expect(brandProblems({ ...good, colors: { ...good.colors, accent: 'blue' } })).toEqual([
      'colors.accent must be #rrggbb',
    ]);
  });

  test('colours that are hard to read from the back of the room are refused', () => {
    const pale = { ...good, colors: { ...good.colors, accent: '#ffd43b' } };
    expect(brandProblems(pale)).toEqual([
      'colors.onAccent is hard to read on colors.accent (needs 4.5:1)',
      'colors.accent is hard to read on white panels (needs 4.5:1)',
    ]);
    const darkSoft = { ...good, colors: { ...good.colors, accentSoft: '#334455' } };
    expect(brandProblems(darkSoft)).toEqual([
      'colors.accentSoft is too dark for text on it (needs 4.5:1)',
    ]);
  });
});

describe('loadBrand', () => {
  test('the two shipped brands are valid and different', () => {
    const a = loadBrand('boardx');
    const b = loadBrand('demo');
    expect(a.brand.name).toBe('BoardX');
    expect(b.brand.name).not.toBe(a.brand.name);
    expect(b.brand.colors.accent).not.toBe(a.brand.colors.accent);
    expect(Object.keys(a.assets)).toEqual([...BRAND_ASSETS]);
    expect(readFileSync(b.assets['icon.svg'])).not.toEqual(readFileSync(a.assets['icon.svg']));
  });

  test('the default is BoardX', () => {
    expect(loadBrand().brand.id).toBe('boardx');
  });

  test('an unknown, unsafe or broken brand stops the build with every problem', () => {
    expect(() => loadBrand('nope')).toThrow(/not found/);
    expect(() => loadBrand('../etc')).toThrow(/lower-case/);
    const root = mkdtempSync(join(tmpdir(), 'boardx-brand-'));
    mkdirSync(join(root, 'half'));
    writeFileSync(join(root, 'half', 'brand.json'), JSON.stringify({ ...good, name: '' }));
    expect(() => loadBrand('half', root)).toThrow(/name is missing[\s\S]*icon\.svg is missing/);
  });
});

describe('the page and manifest', () => {
  const brand = { id: 'acme', ...good, name: 'Acme <Board>' };
  const html = `<!doctype html><html><head>
    <meta name="theme-color" content="#1f3a5f" />
    <meta name="description" content="The smart board app." />
    <title>BoardX</title>
  </head><body></body></html>`;

  test('the page gets the name, description, theme colour and colours', () => {
    const out = brandHtml(html, brand);
    expect(out).toContain('<title>Acme &lt;Board&gt;</title>');
    expect(out).toContain('<meta name="theme-color" content="#112233"');
    expect(out).toContain('<meta name="description" content="A test brand."');
    expect(out).toContain(`<style id="bx-brand">${brandCss(brand)}</style>`);
    expect(out).not.toContain('BoardX');
  });

  test('brand colours win over the defaults but not over high contrast', () => {
    // html:root (0,1,1) > :root (0,1,0), and < :root[data-theme='contrast'] (0,2,0)
    expect(brandCss(brand)).toMatch(/^html:root\{--bx-accent:#1f6feb;/);
    expect(brandCss(brand)).toContain('--bx-on-accent:#ffffff');
  });

  test('the manifest gets the names and colours', () => {
    expect(brandManifest(brand)).toEqual({
      name: 'Acme <Board>',
      short_name: 'Acme',
      description: 'A test brand.',
      theme_color: '#112233',
      background_color: '#ffffff',
    });
  });
});
