import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { drawStroke, openBoard } from './helpers';
import { fakeSpeech } from './speech';

/** Run axe (WCAG 2.1 A/AA rules) and fail with a readable list of problems. */
async function expectNoAxeViolations(page: Page, label: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const problems = result.violations.map(
    (v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(problems).toEqual([]);
}

async function openA11y(page: Page) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('access');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Accessibility' }).click();
}

test('axe: main screen, More panel, dialogs and widgets have no violations', async ({ page }) => {
  await openBoard(page);
  await expectNoAxeViolations(page, 'main screen');

  await page.getByRole('button', { name: 'More tools' }).click();
  await expectNoAxeViolations(page, 'More panel');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Show pages' }).click();
  await expectNoAxeViolations(page, 'page strip');
  await page.getByRole('button', { name: 'Hide pages' }).click();

  await page.getByTestId('toolbar').locator('[data-tool="timer"]').click();
  await page.getByTestId('toolbar').locator('[data-tool="name-picker"]').click();
  await expectNoAxeViolations(page, 'widgets');
  await page.getByTestId('widget-timer-close').click();
  await page.getByTestId('widget-name-picker-close').click();

  await openA11y(page);
  await expectNoAxeViolations(page, 'accessibility dialog');
});

test('axe: high contrast and large UI also pass, and the settings are remembered', async ({
  page,
}) => {
  await openBoard(page);
  await openA11y(page);
  const dialog = page.getByTestId('accessibility-dialog');
  await dialog.getByRole('switch', { name: /High contrast/ }).click();
  await dialog.getByRole('switch', { name: /Large buttons/ }).click();
  await expectNoAxeViolations(page, 'contrast dialog');
  await page.keyboard.press('Escape');

  const root = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  expect(root).toMatchObject({ theme: 'contrast', size: 'large' });
  const pen = await page.getByTestId('toolbar').locator('[data-tool="pen"]').boundingBox();
  expect(pen!.height).toBeGreaterThanOrEqual(64);
  // Every toolbar button stays on screen (the toolbar flows into two columns if needed).
  const viewport = page.viewportSize()!;
  for (const b of await page
    .getByTestId('toolbar')
    .locator(':scope > button')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
    expect(b.top).toBeGreaterThanOrEqual(0);
    expect(b.bottom).toBeLessThanOrEqual(viewport.height);
  }
  await expectNoAxeViolations(page, 'contrast + large main screen');

  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('contrast');
});

test('axe: the first-launch guide has no violations', async ({ page }) => {
  await openBoard(page, '/', { firstLaunch: true });
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await expectNoAxeViolations(page, 'onboarding');
});

test('keyboard only: pick tools, change page and search tools', async ({ page }) => {
  await openBoard(page);
  await page.keyboard.press('e');
  expect(await page.evaluate(() => window.__boardx!.engine!.getTool())).toBe('eraser');
  await expect(page.getByTestId('toolbar').locator('[data-tool="eraser"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('p');
  expect(await page.evaluate(() => window.__boardx!.engine!.getTool())).toBe('pen');

  await page.evaluate(() => window.__boardx!.session!.addPage());
  await page.keyboard.press('PageUp');
  await expect(page.getByText('1 / 2')).toBeVisible();
  await page.keyboard.press('PageDown');
  await expect(page.getByText('2 / 2')).toBeVisible();

  await page.keyboard.press('/');
  await expect(page.getByTestId('tool-search')).toBeFocused();
  await page.keyboard.type('timer');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('widget-timer')).toBeVisible();

  // Tab reaches the toolbar; arrow keys move along it; Enter activates.
  await page.getByTestId('toolbar').locator('[data-tool="pen"]').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__boardx!.engine!.getTool())).toBe('highlighter');
});

test('read aloud speaks the selected text in the UI language', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: { text: string; lang: string }[] = [];
    (window as unknown as { __spoken: typeof spoken }).__spoken = spoken;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        getVoices: () => [],
        speak: (u: SpeechSynthesisUtterance) => spoken.push({ text: u.text, lang: u.lang }),
      },
    });
  });
  await openBoard(page);

  // Nothing selected: a hint instead.
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('read');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Read aloud' }).click();
  await expect(page.getByTestId('notice')).toHaveText(/Select some text first/);

  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.addText({ text: 'Plants make food from sunlight', x: 300, y: 300 });
    engine.select(engine.elementIds());
  });
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('read');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Read aloud' }).click();
  const spoken = await page.evaluate(
    () => (window as unknown as { __spoken: { text: string; lang: string }[] }).__spoken,
  );
  expect(spoken).toEqual([{ text: 'Plants make food from sunlight', lang: 'en-IN' }]);
});

test('axe: live board sharing, the corner badge and joining have no violations', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('share');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Share board live' }).click();
  await expect(page.getByTestId('live-status')).toHaveText(/Waiting for others/);
  await expectNoAxeViolations(page, 'share dialog');
  await page.keyboard.press('Escape');
  await expectNoAxeViolations(page, 'live badge');
  await page.getByTestId('live-badge').click();
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('join');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Join a board' }).click();
  await page.getByRole('button', { name: 'Join', exact: true }).click(); // empty: shows the hint
  await expect(page.getByRole('alert')).toBeVisible();
  await expectNoAxeViolations(page, 'join dialog');
});

test('axe: the phone remote pairing dialog and the phone screen have no violations', async ({
  page,
  browser,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('remote');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Phone remote' }).click();
  await expectNoAxeViolations(page, 'remote dialog');
  const link = (await page.getByTestId('remote-link').textContent())!;

  const phone = await (
    await browser.newContext({ viewport: { width: 412, height: 915 } })
  ).newPage();
  await phone.goto(link);
  await expect(phone.getByTestId('remote-page')).toBeVisible();
  await expectNoAxeViolations(phone, 'phone remote');
});

test('axe: the quiz composer, board card, student sheet and reports have no violations', async ({
  page,
  browser,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('quiz');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
  await page.getByTestId('quiz-start').click(); // shows what's missing
  await expectNoAxeViolations(page, 'quiz composer');
  await page.getByRole('radio', { name: 'True or false' }).click();
  await page.getByTestId('quiz-question').fill('The Sun is a star');
  await page.getByRole('radio', { name: 'True', exact: true }).click();
  await page.getByTestId('quiz-start').click();
  await page.getByRole('button', { name: 'Scan answer cards' }).click();
  await expect(page.getByTestId('card-scanner')).toBeVisible();
  await expectNoAxeViolations(page, 'answer card scanner');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Let phones answer' }).click();
  const code = (await page.getByTestId('join-code').textContent())!.replace(' ', '');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Show results' }).click();
  await expectNoAxeViolations(page, 'quiz card');

  const student = await (
    await browser.newContext({ viewport: { width: 412, height: 915 } })
  ).newPage();
  await openBoard(student, `/?join=${code}`);
  await expect(student.getByTestId('student-activity')).toBeVisible();
  await expectNoAxeViolations(student, 'student name');
  await student.getByRole('textbox', { name: 'Your name' }).fill('Asha');
  await student.getByRole('button', { name: 'Continue' }).click();
  await student.getByRole('button', { name: 'True' }).click();
  await expectNoAxeViolations(student, 'student sheet');

  await page.getByRole('button', { name: 'Stop answers' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('report');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Quiz reports' }).click();
  await page.getByTestId('report').locator('summary').click();
  await expectNoAxeViolations(page, 'quiz reports');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('print');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Print answer cards' }).click();
  await expectNoAxeViolations(page, 'print answer cards');
});

test('axe: team zones have no violations', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('team');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Team zones' }).click();
  await page.getByRole('radio', { name: '4 teams' }).click();
  await expectNoAxeViolations(page, 'team zones');
});

test('axe: lesson recordings, the replay player and lesson sharing have no violations', async ({
  page,
}) => {
  // Headless Chromium crashes on on-device speech checks (real Chrome doesn't)
  await fakeSpeech(page);
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('record');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Record lesson' }).click();
  await expect(page.getByTestId('recording')).toBeVisible();
  await expectNoAxeViolations(page, 'recording badge');
  await drawStroke(page);
  await page.getByTestId('recording-stop').click();
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('recordings');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Lesson recordings' }).click();
  await expect(page.getByTestId('lesson-item')).toHaveCount(1);
  await expectNoAxeViolations(page, 'lesson recordings');
  await page.getByRole('button', { name: /^Play / }).click();
  await expect(page.getByTestId('replay')).toBeVisible();
  await expectNoAxeViolations(page, 'replay player');
  await page.getByRole('button', { name: 'Share this lesson' }).click();
  await expect(page.getByTestId('lesson-link')).toBeVisible();
  await expectNoAxeViolations(page, 'share lesson');
});

test('axe: lesson search and its results have no violations', async ({ page }) => {
  await openBoard(page);
  await page.evaluate(() =>
    window.__boardx!.engine!.addItems([
      { kind: 'text', text: 'Fractions', x: 300, y: 200, fontSize: 32 },
    ]),
  );
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('search');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Search lessons' }).click();
  await expect(page.getByTestId('search-status')).toHaveAttribute('data-status', 'ready', {
    timeout: 60_000,
  });
  await expectNoAxeViolations(page, 'lesson search');
  await page.getByTestId('search-input').fill('fraction');
  await expect(page.getByTestId('search-result')).toHaveCount(1);
  await expectNoAxeViolations(page, 'lesson search results');
});

test('axe: equation, grapher and the instruments have no violations', async ({ page }) => {
  await openBoard(page);
  const open = async (search: string, name: string) => {
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('tool-search').fill(search);
    await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
  };
  await open('equation', 'Equation');
  await expect(page.getByTestId('equation-preview')).toHaveAttribute('data-state', 'ok');
  await expectNoAxeViolations(page, 'equation');
  await page.keyboard.press('Escape');
  await open('graph', 'Graph a function');
  await expectNoAxeViolations(page, 'grapher');
  await page.keyboard.press('Escape');
  await open('ruler', 'Ruler');
  await open('protractor', 'Protractor');
  await open('compass', 'Compass');
  await expectNoAxeViolations(page, 'instruments');
});

test('axe: the template start card, templates, sticky notes and dot voting have no violations', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const key = 'boardx.settings';
    const s = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ ...s, mode: 'business' }));
  });
  await openBoard(page);
  await expect(page.getByTestId('template-start')).toBeVisible();
  await expectNoAxeViolations(page, 'template start');
  await page.getByTestId('template-start').getByTestId('template-swot').click();
  const toolbar = page.getByTestId('toolbar');
  await toolbar.getByRole('button', { name: /^Templates/ }).click();
  await expect(page.getByTestId('templates')).toBeVisible();
  await expectNoAxeViolations(page, 'templates dialog');
  await page.keyboard.press('Escape');
  await toolbar.getByRole('button', { name: /^Sticky note/ }).click();
  await page.getByTestId('sticky-text').fill('An idea');
  await page.getByTestId('sticky-text').press('Enter');
  await expectNoAxeViolations(page, 'sticky composer');
  await page.getByTestId('sticky-text').press('Escape');
  await toolbar.getByRole('button', { name: /^Dot voting/ }).click();
  await expectNoAxeViolations(page, 'voting');
  await page.getByTestId('voting-results').click();
  await expect(page.getByTestId('vote-results')).toBeVisible();
  await expectNoAxeViolations(page, 'vote results');
});

test('axe: class points (houses, students, editing houses, leaderboard) have no violations', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('points');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Class points' }).click();
  const widget = page.getByTestId('widget-class-progress');
  await widget.getByTestId('class-list-name').fill('Class 5B');
  await widget.getByTestId('class-list-names').fill('Asha\nRavi\nMeera');
  await widget.getByRole('button', { name: 'Save list' }).click();
  await widget.getByRole('button', { name: 'Give Red a point' }).click();
  await expectNoAxeViolations(page, 'houses');
  await widget.getByRole('radio', { name: 'Students' }).click();
  await widget.getByRole('button', { name: 'Sort into houses' }).click();
  await widget.getByRole('button', { name: 'Give Asha a point' }).click();
  await expectNoAxeViolations(page, 'students');
  await widget.getByRole('button', { name: 'Edit houses' }).click();
  await expectNoAxeViolations(page, 'editing houses');
  await widget.getByRole('button', { name: 'Done' }).click();
  await widget.getByRole('radio', { name: 'Leaderboard' }).click();
  await expectNoAxeViolations(page, 'leaderboard');
});

test('axe: handwriting to text and the smart shapes notice have no violations', async ({
  page,
}) => {
  await openBoard(page);
  const open = async (search: string, name: string) => {
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('tool-search').fill(search);
    await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
  };
  await open('shape', 'Smart shapes');
  await page.mouse.move(640, 320);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2.04;
    await page.mouse.move(540 + 100 * Math.cos(t), 320 + 100 * Math.sin(t));
  }
  await page.mouse.up();
  await expect(page.getByTestId('shape-toast')).toBeVisible();
  await expectNoAxeViolations(page, 'shape toast');
  await page.getByTestId('shape-undo').click();
  await open('handwriting', 'Handwriting to text');
  await expect(page.getByTestId('hw-status')).toHaveAttribute('data-status', 'done', {
    timeout: 30_000,
  });
  await expectNoAxeViolations(page, 'handwriting');
});

test('axe: the voice commands bar (listening, heard, asking about online speech) has no violations', async ({
  page,
}) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      // No on-device recognition: the bar asks before using the online service
      lang = '';
      continuous = false;
      interimResults = true;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend = null;
      onstart = null;
      start() {
        (window as unknown as { __rec: FakeRecognition }).__rec = this;
      }
      stop() {}
      abort() {}
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
  });
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('voice');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Voice commands' }).click();
  await expect(page.getByTestId('voice-online')).toBeVisible();
  await expectNoAxeViolations(page, 'voice consent');
  await page.getByTestId('voice-online').click();
  await expect(page.getByTestId('voice-status')).toContainText('Listening');
  await page.evaluate(() => {
    const rec = (window as unknown as { __rec: { onresult: (e: unknown) => void } }).__rec;
    rec.onresult({
      resultIndex: 0,
      results: [Object.assign([{ transcript: 'hello class' }], { isFinal: true })],
    });
  });
  await expect(page.getByTestId('voice-heard')).toBeVisible();
  await expectNoAxeViolations(page, 'voice listening');
});

test('axe: the language dialog (both pickers) and typing in your language have no violations', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('language');
  await page.getByTestId('more-panel').locator('[data-more-tool="language"]').click();
  await expect(page.getByTestId('second-language')).toBeVisible();
  await expectNoAxeViolations(page, 'language dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('type');
  await page.getByTestId('more-panel').locator('[data-more-tool="type-in-language"]').click();
  await page.getByTestId('typing-input').fill('namaste');
  await expect(page.getByTestId('typing-output')).toHaveText('नमस्ते');
  await expectNoAxeViolations(page, 'type in your language');
});

test('axe: the admin console sign-in and "Connect to school" have no violations', async ({
  page,
}) => {
  await page.goto('/?admin');
  await expect(page.getByTestId('admin-signin')).toBeVisible();
  await expectNoAxeViolations(page, 'admin sign-in');
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('school');
  await page.getByTestId('more-panel').locator('[data-more-tool="connect-school"]').click();
  await expect(page.getByTestId('school-connect')).toBeVisible();
  await expectNoAxeViolations(page, 'connect to school');
});

test('axe: lesson from textbook photo (start, review) and the quiz suggestions have no violations', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const shot = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await shot.setContent(
    `<div style="padding:60px;font:26px/1.5 Georgia,serif"><h1 style="font:bold 52px Arial">Magnets</h1>
     <h2 style="font:bold 34px Arial">1.1 Poles</h2><p>Every magnet has two poles. The end that points north is called the north pole.</p></div>`,
  );
  const photo = await shot.screenshot({ type: 'png' });
  await shot.close();

  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('textbook');
  await page.getByTestId('more-panel').locator('[data-more-tool="lesson-from-photo"]').click();
  await expect(page.getByTestId('lesson-photo-pick')).toBeVisible();
  await expectNoAxeViolations(page, 'lesson from photo: start');
  await page
    .getByTestId('lesson-photo-input')
    .setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: photo });
  await expect(page.getByTestId('lesson-photo-title')).toHaveValue('Magnets', { timeout: 60_000 });
  await expectNoAxeViolations(page, 'lesson from photo: review');
  await page.getByTestId('lesson-photo-make').click();

  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('quiz');
  await page.getByTestId('more-panel').locator('[data-more-tool="quiz"]').click();
  await page.getByText('Questions from your photo lesson').click();
  await expectNoAxeViolations(page, 'quiz suggestions');
});

test('axe: taking attendance (camera and checklist) has no violations', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('attendance');
  await page.getByTestId('more-panel').locator('[data-more-tool="attendance"]').click();
  await expect(page.getByTestId('card-scanner')).toBeVisible();
  await expectNoAxeViolations(page, 'attendance: camera');
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: 'Card 2', exact: true }).check();
  await expectNoAxeViolations(page, 'attendance: checklist');
});

test('axe: the recap for parents has no violations', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('parents');
  await page.getByTestId('more-panel').locator('[data-more-tool="recap"]').click();
  await expect(page.getByTestId('recap')).toBeVisible();
  await expectNoAxeViolations(page, 'recap: empty');
  await page.getByTestId('recap-homework').fill('Read page 4');
  await page.getByTestId('recap-qr-toggle').click();
  await expectNoAxeViolations(page, 'recap: message and QR');
});

test('axe: the settings panel for the pen, text and a selected shape has no violations', async ({
  page,
}) => {
  await openBoard(page);
  const panel = page.getByTestId('options-panel');
  await expect(panel).toBeVisible();
  await expectNoAxeViolations(page, 'options: pen');
  await page.getByTestId('toolbar').locator('[data-tool="text"]').click();
  await expect(panel).toHaveAccessibleName('Options: Text');
  await expectNoAxeViolations(page, 'options: text');
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.addItems([{ kind: 'rect', rect: { x: 600, y: 300, width: 160, height: 100 } } as never]);
    engine.select(engine.elementIds());
  });
  await expect(panel.getByRole('button', { name: 'Duplicate' })).toBeVisible();
  await expect(panel.getByRole('group', { name: 'Fill', exact: true })).toBeVisible();
  await expectNoAxeViolations(page, 'options: selection');
  await panel.getByRole('button', { name: 'Hide options' }).click();
  await expectNoAxeViolations(page, 'options: folded');
});
