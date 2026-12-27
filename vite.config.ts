/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { brandManifest, brandPlugin, loadBrand } from './scripts/brand.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// OEM white-label: BRAND=<folder in brands/> picks the name, colours and icons (T41)
const brand = loadBrand(process.env.BRAND || undefined);

export default defineConfig({
  // The app's version, reported by school panels to the admin console
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    brandPlugin(brand),
    VitePWA({
      // Never reload by itself in the middle of a lesson: the app shows "Update now" instead.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        ...brandManifest(brand.brand),
        start_url: '.',
        scope: '.',
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'any',
        categories: ['education', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // ocr/: the handwriting reader and its English and Hindi data (~8 MB), so it works offline
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm,mjs}', 'ocr/**/*'],
        // Parts of the canvas library BoardX never loads (Mermaid diagrams, the library's own UI
        // translations) are left out of the install download (~3 MB); the runtime cache below
        // still keeps them if they are ever used.
        globIgnores: [
          '**/assets/*{Diagram,diagram}*',
          '**/assets/{mermaid,cytoscape,swimlanes,cose-bilkent}*',
        ],
        // The library's UI translations (e.g. ar-SA-G6X2FPQ2-LSKB-wLh.js). Matched here, case
        // sensitive: globs ignore case on macOS, and a hash like svg-uG-YuXHZ.js (MathJax) then
        // looked like a translation and was left out, so equations broke offline.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.filter(
              (e) => !/(^|\/)assets\/[a-z]{2,3}-[A-Z]{2}-[A-Z0-9]{8}-[\w-]{8}\.js$/.test(e.url),
            ),
            warnings: [],
          }),
        ],
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.includes('/assets/'),
            handler: 'CacheFirst',
            options: { cacheName: 'boardx-assets', expiration: { maxEntries: 200 } },
          },
        ],
      },
    }),
  ],
  build: {
    // The canvas library is one large chunk by design (loaded once, then cached offline).
    chunkSizeWarningLimit: 2500,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
    css: false,
  },
  server: {
  host: '0.0.0.0',
  allowedHosts: ['boardx.xceleris.in'],
}
});
