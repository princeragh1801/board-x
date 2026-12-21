import { fireEvent, render } from '@testing-library/react';
import { useToolShortcuts, shortcutFor, TOOL_KEYS } from './useToolShortcuts';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

function setup() {
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(new BoardStore(), engine);
  function Host() {
    useToolShortcuts(engine, session);
    return <input data-testid="field" />;
  }
  const view = render(<Host />);
  return { engine, session, ...view };
}

test('letter keys pick tools', () => {
  const { engine } = setup();
  fireEvent.keyDown(window, { key: 'h' });
  expect(engine.getTool()).toBe('highlighter');
  fireEvent.keyDown(window, { key: 'E' });
  expect(engine.getTool()).toBe('eraser');
  fireEvent.keyDown(window, { key: 'v' });
  expect(engine.getTool()).toBe('select');
});

test('keys are ignored while typing or with Ctrl/⌘ held', () => {
  const { engine, getByTestId } = setup();
  fireEvent.keyDown(getByTestId('field'), { key: 'e' });
  expect(engine.getTool()).toBe('pen');
  fireEvent.keyDown(window, { key: 'e', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'e', metaKey: true });
  expect(engine.getTool()).toBe('pen');
});

test('Page Up and Page Down change page', () => {
  const { session } = setup();
  session.addPage();
  expect(session.getState().currentIndex).toBe(1);
  fireEvent.keyDown(window, { key: 'PageUp' });
  expect(session.getState().currentIndex).toBe(0);
  fireEvent.keyDown(window, { key: 'PageDown' });
  expect(session.getState().currentIndex).toBe(1);
});

test('every shortcut is a different tool', () => {
  expect(new Set(Object.values(TOOL_KEYS)).size).toBe(Object.keys(TOOL_KEYS).length);
  expect(shortcutFor('pen')).toBe('P');
  expect(shortcutFor('timer')).toBeUndefined();
});
