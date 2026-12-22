// OEM white-label (T41): each brand is a folder in brands/ with brand.json and its icons.
// Pick one at build time with BRAND=<folder> (default boardx). The same code builds every brand.
// Runs in Node (vite.config.ts, scripts) with type stripping: keep imports of types type-only.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export interface BrandColors {
  /** Browser and system bars, splash screen (theme colour) */
  primary: string;
  /** Buttons, selection and links */
  accent: string;
  /** Light background for selected items */
  accentSoft: string;
  /** Text and icons on the accent colour */
  onAccent: string;
  /** Page background while the app loads */
  background: string;
}

export interface Brand {
  id: string;
  /** Full name, shown in the app, the title bar and the installed app */
  name: string;
  /** Under the icon on home screens (at most 12 letters) */
  shortName: string;
  description: string;
  /** Android package and Windows identifier, reverse domain (com.example.board) */
  appId: string;
  colors: BrandColors;
}

/** Files every brand folder has, as served by the app (the logo is icon.svg) */
export const BRAND_ASSETS = [
  'icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
] as const;

export const DEFAULT_BRAND = 'boardx';
const HEX = /^#[0-9a-f]{6}$/i;
const APP_ID = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const COLOR_KEYS = ['primary', 'accent', 'accentSoft', 'onAccent', 'background'] as const;

/** WCAG contrast ratio of two #rrggbb colours (1 to 21) */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Problems with a brand.json (empty when it is fine) */
export function brandProblems(raw: unknown): string[] {
  const b = (raw ?? {}) as Record<string, unknown>;
  const p: string[] = [];
  const text = (k: string, max: number) => {
    const v = b[k];
    if (typeof v !== 'string' || !v.trim()) p.push(`${k} is missing`);
    else if (v.length > max) p.push(`${k} is longer than ${max} letters`);
  };
  text('name', 30);
  text('shortName', 12);
  text('description', 200);
  if (typeof b.appId !== 'string' || !APP_ID.test(b.appId)) {
    p.push('appId must look like com.example.board');
  }
  const c = (b.colors ?? {}) as Record<string, unknown>;
  for (const k of COLOR_KEYS) {
    if (typeof c[k] !== 'string' || !HEX.test(c[k] as string))
      p.push(`colors.${k} must be #rrggbb`);
  }
  if (!p.some((x) => x.startsWith('colors.'))) {
    const colors = c as unknown as BrandColors;
    // Readable from the back of the room: normal-text contrast (WCAG AA, 4.5:1)
    if (contrast(colors.accent, colors.onAccent) < 4.5) {
      p.push('colors.onAccent is hard to read on colors.accent (needs 4.5:1)');
    }
    if (contrast(colors.accent, '#ffffff') < 4.5) {
      p.push('colors.accent is hard to read on white panels (needs 4.5:1)');
    }
    if (contrast(colors.accentSoft, '#1b1f24') < 4.5) {
      p.push('colors.accentSoft is too dark for text on it (needs 4.5:1)');
    }
  }
  return p;
}

export interface LoadedBrand {
  brand: Brand;
  dir: string;
  /** Served path → file on disk */
  assets: Record<string, string>;
}

/** Read and check brands/<id>; throws with every problem listed. */
export function loadBrand(id: string = DEFAULT_BRAND, root = 'brands'): LoadedBrand {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Brand "${id}": use lower-case letters and -`);
  const dir = resolve(root, id);
  const file = join(dir, 'brand.json');
  if (!existsSync(file)) throw new Error(`Brand "${id}": ${file} not found`);
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Omit<Brand, 'id'>;
  const problems = brandProblems(raw);
  const assets: Record<string, string> = {};
  for (const a of BRAND_ASSETS) {
    const path = join(dir, a);
    if (existsSync(path)) assets[a] = path;
    else problems.push(`${a} is missing`);
  }
  if (problems.length) throw new Error(`Brand "${id}":\n- ${problems.join('\n- ')}`);
  return { brand: { id, ...raw }, dir, assets };
}

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The brand's colours as CSS. `html:root` beats the app's defaults but not high contrast. */
export function brandCss({ colors }: Brand): string {
  return (
    `html:root{--bx-accent:${colors.accent};--bx-accent-soft:${colors.accentSoft};` +
    `--bx-on-accent:${colors.onAccent};--bx-brand:${colors.primary}}`
  );
}

/** index.html with the brand's name, description, theme colour and colours */
export function brandHtml(html: string, brand: Brand): string {
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(brand.name)}</title>`)
    .replace(
      /<meta name="theme-color" content="[^"]*"/,
      `<meta name="theme-color" content="${brand.colors.primary}"`,
    )
    .replace(
      /<meta name="description" content="[^"]*"/,
      `<meta name="description" content="${escape(brand.description)}"`,
    )
    .replace('</head>', `  <style id="bx-brand">${brandCss(brand)}</style>\n  </head>`);
}

/** The brand's part of the web app manifest */
export function brandManifest(brand: Brand) {
  return {
    name: brand.name,
    short_name: brand.shortName,
    description: brand.description,
    theme_color: brand.colors.primary,
    background_color: brand.colors.background,
  };
}

const TYPES: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png' };

/** Puts the brand into the app: __BRAND__ in the code, the page, and the icons as files. */
export function brandPlugin({ brand, assets }: LoadedBrand): Plugin {
  return {
    name: 'boardx-brand',
    config: () => ({ define: { __BRAND__: JSON.stringify(brand) } }),
    transformIndexHtml: (html) => brandHtml(html, brand),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].replace(/^\//, '');
        const file = assets[path];
        if (!file) return next();
        res.setHeader(
          'content-type',
          TYPES[path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream',
        );
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(assets)) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
  };
}
