import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PageStrip } from './PageStrip';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

function setup() {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  render(<PageStrip session={session} />);
  return { store, engine, session, user: userEvent.setup() };
}

test('shows the page counter and adds pages', async () => {
  const { store, user } = setup();
  expect(screen.getByTestId('page-counter')).toHaveTextContent('1 / 1');
  await user.click(screen.getByRole('button', { name: 'Add page' }));
  expect(store.pageCount()).toBe(2);
  expect(screen.getByTestId('page-counter')).toHaveTextContent('2 / 2');
  await user.click(screen.getByRole('button', { name: 'Previous page' }));
  expect(screen.getByTestId('page-counter')).toHaveTextContent('1 / 2');
});

test('strip lists pages; tapping a thumbnail opens it', async () => {
  const { session, user } = setup();
  session.addPage();
  session.addPage();
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  const thumbs = screen.getAllByTestId('page-thumb');
  expect(thumbs).toHaveLength(3);
  await user.click(screen.getByRole('button', { name: 'Page 1' }));
  expect(session.getState().currentIndex).toBe(0);
  expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
});

test('page menu duplicates, moves and deletes', async () => {
  const { store, session, user } = setup();
  const first = session.currentPageId;
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  await user.click(screen.getByRole('button', { name: 'Page 1 actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
  expect(store.pageCount()).toBe(2);

  await user.click(screen.getByRole('button', { name: 'Page 1 actions' }));
  const menu = screen.getByRole('menu');
  expect(within(menu).getByRole('menuitem', { name: 'Move earlier' })).toBeDisabled();
  await user.click(within(menu).getByRole('menuitem', { name: 'Move later' }));
  expect(store.pageIds()[1]).toBe(first);

  // The menu stays open after a move so a page can be moved several steps.
  expect(screen.getByRole('button', { name: 'Page 2 actions' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(store.pageCount()).toBe(1);
  expect(store.pageIds()).not.toContain(first);
});

test('a deleted page can be restored from "Recently deleted"', async () => {
  const { store, engine, session, user } = setup();
  const first = session.currentPageId;
  engine.userDraws();
  session.addPage();
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  expect(screen.queryByTestId('recently-deleted')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Page 1 actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(store.pageIds()).not.toContain(first);
  await user.click(screen.getByTestId('recently-deleted'));
  expect(screen.getByTestId('recently-deleted')).toHaveTextContent('Recently deleted (1)');
  await user.click(
    within(screen.getByTestId('deleted-pages')).getByRole('button', { name: 'Restore' }),
  );
  expect(store.pageIds()[0]).toBe(first);
  expect(session.currentPageId).toBe(first);
  expect(screen.queryByTestId('recently-deleted')).not.toBeInTheDocument();
});

test('page menu deletes all other pages, keeping that one', async () => {
  const { store, session, user } = setup();
  session.addPage();
  session.addPage();
  const second = store.pageIds()[1];
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  await user.click(screen.getByRole('button', { name: 'Page 2 actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Delete all other pages' }));
  expect(store.pageIds()).toEqual([second]);
  expect(session.currentPageId).toBe(second);
  expect(screen.getByTestId('page-counter')).toHaveTextContent('1 / 1');
  // With one page left there is nothing else to delete
  await user.click(screen.getByRole('button', { name: 'Page 1 actions' }));
  expect(screen.getByRole('menuitem', { name: 'Delete all other pages' })).toBeDisabled();
});

test('"Restore all" brings every deleted page back', async () => {
  const { store, engine, session, user } = setup();
  const ids = [session.currentPageId];
  engine.userDraws();
  for (let i = 0; i < 2; i++) {
    ids.push(session.addPage());
    engine.userDraws();
  }
  session.deleteOtherPages(ids[2]);
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  await user.click(screen.getByTestId('recently-deleted'));
  await user.click(screen.getByRole('button', { name: 'Restore all (2)' }));
  expect(store.pageIds()).toEqual(ids);
  expect(screen.queryByTestId('deleted-pages')).not.toBeInTheDocument();
  expect(screen.getByTestId('page-counter')).toHaveTextContent('3 / 3');
});

test('empty deleted pages are not offered for recovery', async () => {
  const { session, user } = setup();
  session.addPage();
  session.deletePage();
  await user.click(screen.getByRole('button', { name: 'Show pages' }));
  expect(screen.queryByTestId('recently-deleted')).not.toBeInTheDocument();
});
