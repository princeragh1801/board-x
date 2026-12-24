import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toolbar, DEFAULT_TOOLBAR } from './Toolbar';
import { MODES } from '../tools/modes';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { allTools, registerTool, SHAPE_TOOLS } from '../tools/registry';
import { t } from '../i18n';

beforeEach(() => localStorage.clear());

function setup(onCommand = vi.fn()) {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  render(<Toolbar engine={engine} session={session} onCommand={onCommand} />);
  return { store, engine, session, onCommand, user: userEvent.setup() };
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

test('the hand (move board) is on the toolbar in every mode, next to undo', async () => {
  for (const mode of Object.values(MODES)) {
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    const { unmount } = render(
      <Toolbar engine={engine} session={new BoardSession(store, engine)} tools={mode.tools} />,
    );
    const toolbar = screen.getByTestId('toolbar');
    const ids = Array.from(toolbar.querySelectorAll<HTMLElement>(':scope > [data-tool]')).map(
      (b) => b.dataset.tool,
    );
    expect(
      ids.filter((id) => id === 'hand'),
      mode.id,
    ).toHaveLength(1);
    expect(ids[ids.indexOf('undo') - 1], mode.id).toBe('hand');
    // Still at most 8 mode tools: the hand is a fixed control like undo and redo
    expect(mode.tools.length).toBeLessThanOrEqual(8);

    const user = userEvent.setup();
    const hand = screen.getByRole('button', { name: 'Move board' });
    expect(hand).toHaveAttribute('aria-pressed', 'false');
    await user.click(hand);
    expect(engine.tool).toBe('hand');
    expect(hand).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Pen' }));
    expect(engine.tool).toBe('pen');
    unmount();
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

test('panel tools call onCommand', async () => {
  registerTool({
    id: 'test-widget',
    label: 'app.name',
    icon: 'grid',
    group: 'classroom',
    kind: 'panel',
  });
  const { onCommand, user } = setup();
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  await user.click(screen.getByRole('button', { name: 'BoardX' }));
  expect(onCommand).toHaveBeenCalledWith('test-widget');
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

test('arrow keys move along the toolbar, Home and End jump to the ends', async () => {
  const { user } = setup();
  const pen = screen.getByRole('button', { name: 'Pen' });
  pen.focus();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('button', { name: 'Highlighter' })).toHaveFocus();
  await user.keyboard('{ArrowUp}{ArrowUp}');
  expect(screen.getByRole('button', { name: 'Minimize toolbar' })).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(screen.getByRole('button', { name: 'Move toolbar' })).toHaveFocus();
  await user.keyboard('{End}');
  expect(screen.getByRole('button', { name: 'More tools' })).toHaveFocus();
  await user.keyboard('{Home}');
  expect(screen.getByRole('button', { name: 'Move toolbar' })).toHaveFocus();
});

test('"/" opens the tool search with the cursor in it; Escape closes it', async () => {
  const { user } = setup();
  await user.keyboard('/');
  expect(screen.getByTestId('tool-search')).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByTestId('more-panel')).not.toBeInTheDocument();
});

test('opening More by tap does not focus the search box (no on-screen keyboard pop-up)', async () => {
  const { user } = setup();
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  expect(screen.getByTestId('tool-search')).not.toHaveFocus();
});

test('tooltips show the keyboard shortcut', () => {
  setup();
  const pen = screen.getByRole('button', { name: 'Pen' });
  expect(pen).toHaveAttribute('title', 'Pen (P)');
  expect(pen).toHaveAttribute('aria-keyshortcuts', 'P');
});

describe('toolbar placement', () => {
  afterEach(() => vi.useRealTimers());

  function withInput() {
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    engine.inputElement = document.createElement('div');
    document.body.append(engine.inputElement);
    const session = new BoardSession(store, engine);
    const view = render(<Toolbar engine={engine} session={session} />);
    const bar = screen.getByTestId('toolbar');
    const stroke = (x: number, y: number) => {
      fireEvent.pointerDown(engine.inputElement!, { clientX: x, clientY: y });
      fireEvent.pointerUp(engine.inputElement!, { clientX: x, clientY: y });
      act(() => vi.advanceTimersByTime(1000));
    };
    return { engine, session, bar, stroke, view };
  }

  test('one row at the top centre; a place saved by the old column toolbar is not used', () => {
    localStorage.setItem('boardx.toolbar', JSON.stringify({ pos: { x: 300, y: 400 } }));
    const { bar, view } = withInput();
    expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
    // (jsdom measures nothing: the toolbar counts as 640 wide)
    expect(bar.style.transform).toBe(`translate(${(window.innerWidth - 640) / 2}px, 12px)`);
    view.unmount();
    // A place saved by this toolbar is used
    localStorage.setItem(
      'boardx.toolbar',
      JSON.stringify({ layout: 2, pos: { x: 100, y: window.innerHeight - 100 } }),
    );
    const again = withInput();
    expect(again.bar.style.transform).toBe(`translate(100px, ${window.innerHeight - 100}px)`);
    // Low on the screen, its pop-ups open upwards
    expect(again.bar).toHaveClass('is-low');
  });

  test('stays where it is while the user writes; follows the hand only when turned on', () => {
    vi.useFakeTimers();
    const { bar, stroke } = withInput();
    const start = bar.style.transform;
    expect(bar).toHaveAttribute('data-follow', 'false');
    stroke(window.innerWidth - 20, 500);
    expect(bar.style.transform).toBe(start);

    fireEvent.click(screen.getByRole('button', { name: 'More tools' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toolbar follows my hand' }));
    expect(bar).toHaveAttribute('data-follow', 'true');
    stroke(window.innerWidth - 20, 500);
    expect(bar.style.transform).not.toBe(start);
    // Choosing it again turns it off
    fireEvent.click(screen.getByRole('button', { name: 'More tools' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toolbar follows my hand' }));
    expect(bar).toHaveAttribute('data-follow', 'false');
  });

  test('minimizes to one button and expands again; remembered after a reload', async () => {
    const user = userEvent.setup();
    const { view } = withInput();
    await user.click(screen.getByRole('button', { name: 'Minimize toolbar' }));
    expect(screen.queryByRole('button', { name: 'Pen' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByTestId('toolbar')).toHaveAttribute('data-minimized', 'true');

    view.unmount();
    withInput();
    expect(screen.queryByRole('button', { name: 'Pen' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show toolbar' }));
    expect(screen.getByRole('button', { name: 'Pen' })).toBeInTheDocument();
  });

  test('a dragged toolbar keeps its place after a reload', () => {
    const { view } = withInput();
    const grip = screen.getByTestId('toolbar-grip');
    fireEvent.pointerDown(grip, { clientX: 20, clientY: 20 });
    fireEvent.pointerMove(grip, { clientX: 320, clientY: 220 });
    fireEvent.pointerUp(grip, { clientX: 320, clientY: 220 });
    const placed = screen.getByTestId('toolbar').style.transform;
    view.unmount();
    withInput();
    expect(screen.getByTestId('toolbar').style.transform).toBe(placed);
  });
});

test('on a dark board the pen writes white, and black again on a light one', async () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  const { rerender } = render(<Toolbar engine={engine} session={session} darkBoard />);
  expect(engine.getInkStyle().color).toBe('#ffffff');
  const user = userEvent.setup();
  // The pen's own colours (the settings panel has the same ones)
  const penColours = () => within(screen.getByRole('group', { name: 'Pen colour and size' }));
  await user.click(screen.getByRole('button', { name: 'Pen' })); // opens colours
  expect(penColours().getByRole('button', { name: 'White' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.queryByRole('button', { name: 'Black' })).toBeNull();
  // A colour the teacher picked is kept
  await user.click(penColours().getByRole('button', { name: 'Red' }));
  rerender(<Toolbar engine={engine} session={session} darkBoard={false} />);
  expect(engine.getInkStyle().color).toBe('#e03131');
  await user.click(screen.getByRole('button', { name: 'Pen' }));
  await user.click(screen.getByRole('button', { name: 'Pen' }));
  await user.click(penColours().getByRole('button', { name: 'Black' }));
  rerender(<Toolbar engine={engine} session={session} darkBoard />);
  expect(engine.getInkStyle().color).toBe('#ffffff');
});

test('the settings panel shows for the pen and for text, under the toolbar', async () => {
  const { user } = setup();
  const panel = () => screen.getByTestId('options-panel');
  expect(panel()).toHaveAccessibleName('Options: Pen');
  await user.click(screen.getByRole('button', { name: 'Text' }));
  expect(panel()).toHaveAccessibleName('Options: Text');
  // It sits on the left edge, off the toolbar's pop-ups: opening More keeps it
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  expect(panel()).toBeInTheDocument();
  // Minimizing the toolbar puts the panel away too
  await user.click(screen.getByRole('button', { name: 'More tools' }));
  await user.click(screen.getByRole('button', { name: 'Minimize toolbar' }));
  expect(screen.queryByTestId('options-panel')).toBeNull();
});
