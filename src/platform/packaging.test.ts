import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import capacitor from '../../capacitor.config';

const root = resolve(__dirname, '../..');
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

// The Android and Windows apps wrap the same production build; keep their settings in step.
test('both native packages wrap the production build under one name and id', () => {
  const pkg = json('package.json');
  const tauri = json('src-tauri/tauri.conf.json');

  expect(capacitor.webDir).toBe('dist');
  expect(tauri.build.frontendDist).toBe('../dist');
  expect(tauri.build.beforeBuildCommand).toBe('npm run build');

  expect(tauri.identifier).toBe(capacitor.appId);
  expect(tauri.productName).toBe(capacitor.appName);
  expect(tauri.version).toBe(pkg.version);
});

test('the Windows app opens a full-size window that accepts dropped files', () => {
  const [win] = json('src-tauri/tauri.conf.json').app.windows;
  expect(win.maximized).toBe(true);
  // Tauri's own drop handling would swallow files dropped onto the board for import
  expect(win.dragDropEnabled).toBe(false);
  expect(win.title).toBe('BoardX');
});

test('the Android app id matches the Gradle project', () => {
  const gradle = readFileSync(resolve(root, 'android/app/build.gradle'), 'utf8');
  expect(gradle).toContain(`applicationId "${capacitor.appId}"`);
});
