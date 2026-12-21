import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

// The Android app and phone browsers get the canvas library's mobile layout. Only BoardX's own
// toolbar may show; the library's toolbar, menus and hints stay hidden (same layout everywhere).
test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

test('on a phone only the BoardX toolbar shows and the pen is ready', async ({ page }) => {
  await openBoard(page);
  const libraryUi = page.locator(
    '.bx-canvas :is(.App-toolbar, .App-top-bar, .App-mobile-menu, .HintViewer, .mobile-misc-tools-container, .layer-ui__wrapper)',
  );
  expect(await libraryUi.count()).toBeGreaterThan(0); // the selectors still match the library
  for (const el of await libraryUi.all()) await expect(el).toBeHidden();
  await expect(page.getByRole('toolbar').first()).toBeVisible();
  await drawStroke(page, 260, 450, 120);
  expect(await elementCount(page)).toBe(1);
});
