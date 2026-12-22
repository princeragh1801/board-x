import { act, fireEvent, render, screen } from '@testing-library/react';
import { Onboarding } from './Onboarding';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import type { ModeId } from '../storage/settings';

function setup() {
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(new BoardStore(), engine);
  const calls = { mode: [] as ModeId[], language: [] as string[], finish: 0 };
  render(
    <Onboarding
      engine={engine}
      session={session}
      mode="school"
      language="en"
      onMode={(m) => calls.mode.push(m)}
      onLanguage={(l) => calls.language.push(l)}
      onFinish={() => calls.finish++}
    />,
  );
  const step = () => screen.getByTestId('onboarding').dataset.step;
  return { engine, session, calls, step };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('welcomes with the brand name and logo (OEM white-label)', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Welcome to BoardX' })).toBeInTheDocument();
  const logo = screen.getByTestId('brand-logo');
  expect(logo).toHaveAttribute('src', '/icon.svg');
  expect(logo).toHaveAttribute('alt', ''); // decorative: the name is right below it
});

test('walks through mode, language and three real gestures', () => {
  const { engine, session, calls, step } = setup();
  expect(step()).toBe('mode');
  fireEvent.click(screen.getByRole('radio', { name: /College \/ coaching/ }));
  expect(calls.mode).toEqual(['college']);

  expect(step()).toBe('language');
  fireEvent.click(screen.getByRole('radio', { name: 'English' }));
  expect(calls.language).toEqual(['en']);

  expect(step()).toBe('write');
  expect(screen.getByText('Write something with the pen')).toBeInTheDocument();
  act(() => engine.userDraws());
  expect(screen.getByText('Great!')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(900));

  expect(step()).toBe('erase');
  act(() => engine.deleteElements(engine.elementIds()));
  act(() => vi.advanceTimersByTime(900));

  expect(step()).toBe('page');
  act(() => session.addPage());
  act(() => vi.advanceTimersByTime(900));

  expect(step()).toBe('done');
  fireEvent.click(screen.getByRole('button', { name: 'Start using the board' }));
  expect(calls.finish).toBe(1);
});

test('a stroke still being drawn does not count until it is finished', () => {
  const { engine, step } = setup();
  fireEvent.click(screen.getByRole('radio', { name: /School/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'English' }));
  act(() => engine.userEdit({ elements: [{ id: 'x', version: 1 }], files: {} }, false));
  expect(screen.queryByText('Great!')).not.toBeInTheDocument();
  act(() => engine.userEdit({ elements: [{ id: 'x', version: 2 }], files: {} }, true));
  expect(screen.getByText('Great!')).toBeInTheDocument();
  expect(step()).toBe('write');
});

test('each gesture step can be skipped, and the whole flow can be skipped', () => {
  const { calls, step } = setup();
  fireEvent.click(screen.getByRole('radio', { name: /Business/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'English' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip this step' }));
  expect(step()).toBe('erase');
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  expect(calls.finish).toBe(1);
});

test('mode cards are a radio group that works with arrow keys', () => {
  const { calls } = setup();
  const school = screen.getByRole('radio', { name: /School/ });
  expect(school).toHaveAttribute('aria-checked', 'true');
  fireEvent.keyDown(school, { key: 'ArrowRight' });
  expect(calls.mode).toEqual(['college']);
});
