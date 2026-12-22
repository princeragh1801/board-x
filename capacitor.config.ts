import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';

// OEM white-label (T41): the package name and app name come from brands/<BRAND>/brand.json
const brand = JSON.parse(
  readFileSync(`brands/${process.env.BRAND || 'boardx'}/brand.json`, 'utf8'),
) as { name: string; appId: string };

/**
 * Android app: wraps the production web build (`dist/`). The files are served from inside the
 * package (https://localhost), so the board works offline from the first launch.
 */
const config: CapacitorConfig = {
  appId: brand.appId,
  appName: brand.name,
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    // Hardware keyboards on panels: send keys straight to the web view (tool shortcuts).
    captureInput: true,
    // Chrome DevTools can inspect development builds (chrome://inspect), not release builds.
    webContentsDebuggingEnabled: process.env.NODE_ENV !== 'production',
  },
};

export default config;
