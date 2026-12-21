import { render } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { useUndoShortcuts } from './useUndoShortcuts';
import type { BoardSession } from '../board/BoardSession';

function Host({ session }: { session: BoardSession }) {
  useUndoShortcuts(session);
  return <input data-testid="field" />;
}

test('ctrl+z undoes, ctrl+shift+z and ctrl+y redo, text fields are left alone', () => {
  const session = { undo: vi.fn(), redo: vi.fn() } as unknown as BoardSession;
  const { getByTestId } = render(<Host session={session} />);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true });
  fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
  fireEvent.keyDown(getByTestId('field'), { key: 'z', ctrlKey: true });
  expect(session.undo).toHaveBeenCalledTimes(1);
  expect(session.redo).toHaveBeenCalledTimes(2);
});
