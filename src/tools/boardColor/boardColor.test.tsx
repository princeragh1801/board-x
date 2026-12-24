import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Y from 'yjs';
import { BoardStore } from '../../storage/BoardStore';
import { BoardColorDialog } from './BoardColorDialog';
import {
  BOARD_COLORS,
  boardBackground,
  isDarkColor,
  onBoardBackground,
  setBoardBackground,
} from './boardColor';

test('dark colours are told apart from light ones', () => {
  expect(BOARD_COLORS.filter((c) => isDarkColor(c.color)).map((c) => c.label)).toEqual([
    'boardColor.chalkboard',
    'boardColor.blackboard',
  ]);
  expect(isDarkColor('not a colour')).toBe(false);
});

test('the colour is kept in the board, travels with it, and is reported when it changes', () => {
  const store = new BoardStore();
  expect(boardBackground(store)).toBe('#ffffff');
  const seen: string[] = [];
  const off = onBoardBackground(store, (c) => seen.push(c));
  setBoardBackground(store, '#1f3d2b');
  setBoardBackground(store, '#1f3d2b'); // no change, no report
  setBoardBackground(store, 'red'); // not one of the choices
  expect(boardBackground(store)).toBe('#1f3d2b');
  expect(seen).toEqual(['#1f3d2b']);
  off();

  // A live board (another copy of the document) gets the same colour
  const copy = new BoardStore(new Y.Doc());
  Y.applyUpdate(copy.doc, Y.encodeStateAsUpdate(store.doc));
  expect(boardBackground(copy)).toBe('#1f3d2b');

  store.meta.set('background', '#123456'); // unknown: back to white
  expect(boardBackground(store)).toBe('#ffffff');
});

test('the dialog marks the current colour and picks another', async () => {
  const onPick = vi.fn();
  render(<BoardColorDialog current="#ffffff" onPick={onPick} onClose={() => {}} />);
  expect(screen.getByRole('button', { name: 'White' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Green chalkboard' }));
  expect(onPick).toHaveBeenCalledWith('#1f3d2b');
});
