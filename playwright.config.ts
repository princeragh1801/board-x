import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:5199' },
  webServer: [
    {
      // Realtime sync server for the live board tests (the app's default address).
      command: 'node server/index.ts',
      url: 'http://localhost:1234/health',
      reuseExistingServer: true,
      // The admin console tests make the first admin account with this known setup code
      env: { ADMIN_DIR: join(tmpdir(), 'boardx-admin-e2e'), ADMIN_SETUP_CODE: 'E2ETESTS' },
    },
    {
      // --bypass-lock: tests still run while a developer's own dev server is open
      command: 'npm run dev -- --port 5199 --strictPort --bypass-lock',
      url: 'http://localhost:5199',
      reuseExistingServer: true,
    },
    {
      // Production build with the service worker, for the offline/install tests.
      command: 'npm run build && npx vite preview --port 5200 --strictPort',
      url: 'http://localhost:5200',
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
