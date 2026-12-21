import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android app: wraps the production web build (`dist/`). The files are served from inside the
 * package (https://localhost), so the board works offline from the first launch.
 */
const config: CapacitorConfig = {
  appId: 'app.boardx.board',
  appName: 'BoardX',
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
