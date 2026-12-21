import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toolbar, DEFAULT_TOOLBAR } from './Toolbar';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { allTools, registerTool, SHAPE_TOOLS } from '../tools/registry';
import { t } from '../i18n';

function setup(onOpenPanel = vi.fn()) {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  render(<Toolbar engine={engine} session={session} onOpenPanel={onOpenPanel} />);
  return { store, engine, session, onOpenPanel, user: userEvent.setup() };
}

test('opens with the pen selected', () => {
  setup();
  expect(screen.getByRole('button', { name: 'Pen' })).toHaveAttribute('aria-pressed', 'true');
});

test('shows at most 8 default tools', () => {
  expect(DEFAULT_TOOLBAR.length).toBeLessThanOrEqual(8);
});

test('toolbar buttons switch tools', async () => {
  const { engine, user } = setup();
  for (const [name, tool] of [
    ['Highlighter', 'highlighter'],
    ['Eraser', 'eraser'],
    ['Text', 'text'],
    ['Select', 'select'],
    ['Pen', 'pen'],
  ] as const) {
    await user.click(screen.getByRole('button', { name }));
    expect(engine.tool).toBe(tool);
  }
});

test('shapes button opens the shape choices', async () => {
  const { engine, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Shapes' }));
  const group = screen.getByRole('group', { name: 'Shapes' });
  await user.click(within(group).getByRole('button', { name: 'Circle' }));
  expect(engine.tool).toBe('ellipse');
  expect(screen.queryByRole('group', { name: 'Shapes' })).not.toBeInTheDocument();
});

test('tapping the active pen opens colour and size', async () => {
  const { engine, user } = setup();
  await user.click(screen.getByRole('button', { name: 'Pen' }));
  const group = screen.getByRole('group', { name: 'Pen colour and size' });
  await user.click(within(group).getByRole('button', { name: 'Red' }));
  await user.click(within(group).getByRole('button', { name: 'Bold' }));
  expect(engine.ink).toEqual({ color: '#e03131', width: 4 });
});

test('undo and redo buttons follow history', async () => {
  const { engine, session, user } = setup();
  const undo = screen.getByRole('button', { name: 'Undo' });
  const redo = screen.getByRole('button', { name: 'Redo' });
  expect(undo).toBeDisabled();
  act(() => {
    engine.userDraws();
  });
  expect(undo).toBeEnabled();
  await user.click(undo);
  expect(engine.scene.elements).toHaveLength(0);
  expect(redo).toBeEnabled();
  await user.click(redo);
  expect(engine.scene.elements).toHaveLength(1);
  expect(session.getState().canRedo).toBe(false);
});

test('More search finds tools by name and keyword', async () => {
  const { engine, user } = setup();
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  const panel = screen.getByTestId('more-panel');
  await user.type(within(panel).getByTestId('tool-search'), 'rubber');
  expect(
    within(panel)
      .getAllByRole('button')
      .map((b) => b.textContent),
  ).toEqual(['Eraser']);
  await user.click(within(panel).getByRole('button', { name: 'Eraser' }));
  expect(engine.tool).toBe('eraser');
  expect(screen.queryByTestId('more-panel')).not.toBeInTheDocument();
});

test('panel tools call onOpenPanel', async () => {
  registerTool({
    id: 'test-widget',
    label: 'app.name',
    icon: 'grid',
    group: 'classroom',
    kind: 'panel',
  });
  const { onOpenPanel, user } = setup();
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  await user.click(screen.getByRole('button', { name: 'BoardX' }));
  expect(onOpenPanel).toHaveBeenCalledWith('test-widget');
});

test('every tool is reachable in 1 tap on the toolbar or 2 taps via More', async () => {
  const { user } = setup();
  const toolbar = screen.getByTestId('toolbar');
  const direct = new Set(
    Array.from(toolbar.querySelectorAll<HTMLElement>(':scope > [data-tool]')).map(
      (b) => b.dataset.tool!,
    ),
  );
  await user.click(screen.getByRole('button', { name: 'More tools' })); // tap 1
  const inMore = new Set(
    Array.from(document.querySelectorAll<HTMLElement>('[data-more-tool]')).map(
      (b) => b.dataset.moreTool!,
    ),
  );
  for (const tool of allTools()) {
    expect(direct.has(tool.id) || inMore.has(tool.id), `${tool.id} unreachable`).toBe(true);
  }
  // Shapes behind the shapes button are also 2 taps away.
  expect(direct.has('shapes')).toBe(true);
  for (const s of SHAPE_TOOLS) expect(inMore.has(s)).toBe(true);
});

test('every tool label is translated', () => {
  for (const tool of allTools()) expect(t(tool.label)).not.toBe(tool.label);
});
