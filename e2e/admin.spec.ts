import { expect, test, type Page } from '@playwright/test';
import { openBoard } from './helpers';

// One owner account on the server: the tests run one after the other
test.describe.configure({ mode: 'serial' });

const OWNER = { name: 'Test Owner', email: 'owner@e2e.example', password: 'correct horse battery' };

/** Open the console and sign in as the owner (making the account on a fresh server) */
async function signIn(page: Page) {
  await page.goto('/?admin');
  const form = page.getByTestId('admin-signin');
  await expect(form).toBeVisible();
  if (await form.getByLabel('Setup code').isVisible()) {
    await form.getByLabel('Setup code').fill('E2ETESTS');
    await form.getByLabel('Name').fill(OWNER.name);
  }
  await form.getByLabel('Email').fill(OWNER.email);
  await form.getByLabel('Password').fill(OWNER.password);
  await form.getByRole('button', { name: /Create account|Sign in/ }).click();
  await expect(page.getByTestId('admin-me')).toHaveText(OWNER.name);
}

test('an admin adds a school, gives it licences and assigns the seats; a panel connects', async ({
  page,
  browser,
}, testInfo) => {
  const run = Date.now().toString(36);
  const schoolName = `Sunrise Public School ${run}`;
  await signIn(page);

  // Add a school
  const add = page.getByTestId('add-school');
  await add.getByLabel('Name of the school or organisation').fill(schoolName);
  await add.getByLabel('Type').selectOption('school');
  await add.getByLabel('City').fill('Pune');
  await add.getByRole('button', { name: 'Add school' }).click();
  const school = page.getByTestId('admin-school');
  await expect(school.getByRole('heading', { name: schoolName })).toBeVisible();

  // One teacher seat, valid for a year
  const lic = school.getByTestId('add-licence');
  await lic.getByLabel('Seats for').selectOption('user');
  await lic.getByLabel('Seats', { exact: true }).fill('1');
  await lic.getByRole('button', { name: 'Add licence' }).click();
  const licences = school.getByTestId('admin-licences');
  await expect(licences).toContainText('0 of 1 seats used');

  // Two teachers: the first gets the seat, the second can't until it is freed
  const addUser = school.getByTestId('add-user');
  for (const [name, email] of [
    ['Asha Rao', `asha-${run}@e2e.example`],
    ['Ravi Kumar', `ravi-${run}@e2e.example`],
  ]) {
    await addUser.getByLabel('Name').fill(name);
    await addUser.getByLabel('Email').fill(email);
    await addUser.getByRole('button', { name: 'Add person' }).click();
    await expect(school.getByTestId('admin-users')).toContainText(name);
  }
  const teacherSeat = (name: string) =>
    school.getByTestId('admin-users').getByLabel(`Licence seat for ${name}`);
  const seatOption = /School · 0 of 1 seats used/;
  const seatId = await teacherSeat('Asha Rao')
    .locator('option', { hasText: seatOption })
    .getAttribute('value');
  await teacherSeat('Asha Rao').selectOption(seatId!);
  await expect(licences).toContainText('1 of 1 seats used');
  await teacherSeat('Ravi Kumar').selectOption(seatId!);
  await expect(school.getByRole('alert')).toHaveText(/All seats of this licence are taken/);
  await expect(teacherSeat('Ravi Kumar')).toHaveValue('');
  await page.screenshot({ path: testInfo.outputPath('school.png'), fullPage: true });

  // A panel seat, and a code for the panel
  await lic.getByLabel('Seats for').selectOption('panel');
  await lic.getByLabel('Seats', { exact: true }).fill('5');
  await lic.getByRole('button', { name: 'Add licence' }).click();
  await expect(licences).toContainText('0 of 5 seats used');
  await school.getByTestId('panel-code').click();
  const code = (await school.getByTestId('panel-code-value').locator('strong').textContent())!;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  // On the board: More → Connect to school
  const board = await browser.newPage();
  await openBoard(board);
  await board.getByRole('button', { name: 'More tools' }).click();
  await board.getByTestId('tool-search').fill('school');
  await board.getByTestId('more-panel').locator('[data-more-tool="connect-school"]').click();
  const dialog = board.getByTestId('school-connect');
  await dialog.getByTestId('school-code').fill(code.toLowerCase());
  await dialog.getByTestId('school-panel-name').fill('Room 7A');
  await dialog.getByTestId('school-connect-go').click();
  await expect(dialog.getByTestId('school-connected')).toHaveText(`Connected to ${schoolName}`);
  await expect(dialog.getByTestId('school-licence')).toHaveText('This panel has a licence seat.');
  // The first report goes out at once
  await expect(dialog).toContainText('Last report:');
  await board.screenshot({ path: testInfo.outputPath('panel.png') });

  // Back in the console: the panel is in the fleet, using a seat
  await page.getByRole('button', { name: 'All schools' }).click();
  await page
    .getByTestId('admin-schools')
    .getByRole('button', { name: new RegExp(schoolName) })
    .click();
  await expect(school.getByTestId('admin-panels')).toContainText('Room 7A');
  await expect(licences).toContainText('1 of 5 seats used');
  await expect(school.getByTestId('admin-usage')).toContainText('1 / 1');
  await board.close();

  // Signing out ends the session
  await page.getByTestId('admin-logout').click();
  await expect(page.getByTestId('admin-signin')).toBeVisible();
});

test('a wrong password is refused', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('admin-logout').click();
  const form = page.getByTestId('admin-signin');
  await form.getByLabel('Email').fill(OWNER.email);
  await form.getByLabel('Password').fill('not the password');
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(form.getByRole('alert')).toHaveText('Wrong email or password.');
});
