import { test, expect, type Page } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

const count = (page: Page) => elementCount(page);

test('a student joins by code; both edit live and catch up after going offline', async ({
  browser,
}) => {
  const teacherCtx = await browser.newContext();
  const studentCtx = await browser.newContext();
  const teacher = await teacherCtx.newPage();
  const student = await studentCtx.newPage();

  await openBoard(teacher);
  await drawStroke(teacher, 400, 300); // already on the board before sharing
  await openTool(teacher, 'share', 'Share board live');
  const dialog = teacher.getByTestId('share-dialog');
  await expect(dialog.getByTestId('live-status')).toHaveText(/Waiting for others/);
  const code = (await dialog.getByTestId('join-code').textContent())!.replace(' ', '');
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await expect(dialog.getByTestId('join-qr')).toBeVisible();

  // The student types the code (the QR code opens the same thing as a link).
  await openBoard(student);
  await openTool(student, 'join', 'Join a board');
  await student.getByRole('textbox', { name: 'Board code' }).fill(code.toLowerCase());
  await student.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(student.getByTestId('live-badge')).toHaveAttribute('data-status', 'live');
  await expect.poll(() => count(student)).toBe(1);
  await expect(dialog.getByTestId('live-status')).toHaveText('1 other device on this board');
  await teacher.keyboard.press('Escape');
  await expect(teacher.getByTestId('live-badge')).toHaveAttribute('data-others', '1');

  // Live both ways
  await drawStroke(student, 600, 400);
  await expect.poll(() => count(teacher)).toBe(2);
  await drawStroke(teacher, 800, 300);
  await expect.poll(() => count(student)).toBe(3);

  // The student's network drops; both keep writing; everything merges on reconnect.
  await studentCtx.setOffline(true);
  await expect(student.getByTestId('live-badge')).toHaveAttribute('data-status', 'offline');
  await drawStroke(student, 500, 550);
  await drawStroke(teacher, 300, 550);
  expect(await count(student)).toBe(4);
  expect(await count(teacher)).toBe(4);
  await studentCtx.setOffline(false);
  await expect(student.getByTestId('live-badge')).toHaveAttribute('data-status', 'live', {
    timeout: 15_000,
  });
  await expect.poll(() => count(student)).toBe(5);
  await expect.poll(() => count(teacher)).toBe(5);

  // Leaving takes the student back to their own (empty) board.
  await student.getByTestId('live-badge').click();
  await student.getByRole('button', { name: 'Leave board' }).click();
  await expect(student.getByTestId('live-badge')).toHaveCount(0);
  await expect.poll(() => count(student)).toBe(0);

  await teacherCtx.close();
  await studentCtx.close();
});

test('opening a join link joins straight away and adds no extra page', async ({ browser }) => {
  const teacherCtx = await browser.newContext();
  const teacher = await teacherCtx.newPage();
  await openBoard(teacher);
  await teacher.getByTestId('add-page').click();
  await openTool(teacher, 'share', 'Share board live');
  const link = await teacher.getByTestId('join-link').textContent();
  const url = new URL(link!);

  const studentCtx = await browser.newContext();
  const student = await studentCtx.newPage();
  await openBoard(student, `/${url.search}`, { firstLaunch: true });
  await expect(student.getByTestId('live-badge')).toHaveAttribute('data-status', 'live');
  await expect(student.getByTestId('page-counter')).toHaveText(/^1 \/ 2/); // no stray page
  expect(student.url()).not.toContain('join='); // a reload after leaving won't re-join
  await expect(student.getByTestId('onboarding')).toHaveCount(0); // students skip the guide
  await expect(teacher.getByTestId('page-counter')).toHaveText(/^2 \/ 2/);

  await teacherCtx.close();
  await studentCtx.close();
});
