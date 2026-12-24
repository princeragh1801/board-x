import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ScreenShade, clampShade } from './ScreenShade';
import { Spotlight } from './Spotlight';
import { Magnifier, lensSource } from './Magnifier';
import { insertRevealCard, revealCardRect, REVEAL_ROLE } from './revealCard';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';

function drag(el: Element, from: [number, number], to: [number, number]) {
  const ev = (type: string, x: number, y: number) =>
    fireEvent(
      el,
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), {
        pointerId: 1,
      }),
    );
  ev('pointerdown', ...from);
  ev('pointermove', ...to);
  ev('pointerup', ...to);
}

beforeEach(() => {
  window.innerWidth = 1000;
  window.innerHeight = 800;
  localStorage.clear();
});

test('screen shade covers most of the board and reveals as its handle is dragged up', async () => {
  const onClose = vi.fn();
  render(<ScreenShade onClose={onClose} />);
  const shade = screen.getByTestId('screen-shade');
  expect(shade.style.height).toBe('680px');
  drag(screen.getByTestId('shade-handle'), [500, 680], [500, 380]);
  expect(shade.style.height).toBe('380px');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Close Screen shade' }));
  expect(onClose).toHaveBeenCalled();
});

test('shade handle can also be moved with the keyboard and stays on screen', () => {
  render(<ScreenShade onClose={() => undefined} />);
  const handle = screen.getByTestId('shade-handle');
  fireEvent.keyDown(handle, { key: 'ArrowDown' });
  expect(screen.getByTestId('screen-shade').style.height).toBe('640px');
  expect(clampShade(-100)).toBe(56);
  expect(clampShade(5000)).toBe(800);
});

test('spotlight moves and resizes with its handles', () => {
  render(<Spotlight onClose={() => undefined} />);
  const state = () => screen.getByTestId('spotlight-state').textContent;
  expect(state()).toBe('500,400,160');
  drag(screen.getByTestId('spotlight-move'), [0, 0], [100, -50]);
  expect(state()).toBe('600,350,160');
  drag(screen.getByTestId('spotlight-resize'), [0, 0], [600, 650]);
  expect(state()).toBe('600,350,300');
});

test('the shade can come from any side; the side is remembered', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<ScreenShade onClose={() => undefined} />);
  const shade = () => screen.getByTestId('screen-shade');
  await user.click(screen.getByRole('button', { name: 'Shade from the left' }));
  expect(shade().dataset.side).toBe('left');
  expect(shade().style.width).toBe('850px');
  expect(shade().style.left).toBe('0px');
  drag(screen.getByTestId('shade-handle'), [850, 400], [550, 420]);
  expect(shade().style.width).toBe('550px');
  expect(screen.getByTestId('shade-handle')).toHaveAttribute('aria-orientation', 'horizontal');

  await user.click(screen.getByRole('button', { name: 'Shade from the bottom' }));
  expect(shade().style.bottom).toBe('0px');
  expect(shade().style.height).toBe('680px');
  // From the bottom, dragging the handle down reveals more
  drag(screen.getByTestId('shade-handle'), [500, 120], [500, 420]);
  expect(shade().style.height).toBe('380px');
  expect(screen.getByRole('button', { name: 'Shade from the bottom' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  unmount();
  render(<ScreenShade onClose={() => undefined} />);
  expect(shade().dataset.side).toBe('bottom');
  expect(clampShade(5000, 'right')).toBe(1000);
});

test('a strip spotlight for one line: moves, resizes and remembers its shape', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<Spotlight onClose={() => undefined} />);
  const state = () => screen.getByTestId('spotlight-state').textContent;
  await user.click(screen.getByRole('button', { name: 'Strip spotlight' }));
  expect(screen.getByTestId('spotlight').dataset.shape).toBe('rect');
  expect(state()).toBe('500,400,300,56');
  drag(screen.getByTestId('spotlight-move'), [0, 0], [0, 100]);
  expect(state()).toBe('500,500,300,56');
  drag(screen.getByTestId('spotlight-resize'), [0, 0], [900, 540]);
  expect(state()).toBe('500,500,400,40');
  // Never smaller than its handles
  drag(screen.getByTestId('spotlight-resize'), [0, 0], [500, 500]);
  expect(state()).toBe('500,500,60,30');
  unmount();
  render(<Spotlight onClose={() => undefined} />);
  expect(screen.getByTestId('spotlight').dataset.shape).toBe('rect');
});

test('spotlight darkness has three steps and is remembered', async () => {
  const user = userEvent.setup();
  const { unmount, container } = render(<Spotlight onClose={() => undefined} />);
  const fill = () => container.querySelector('svg > rect')!.getAttribute('fill');
  expect(fill()).toBe('rgba(0,0,0,0.78)');
  await user.click(screen.getByRole('button', { name: 'Dim almost black' }));
  expect(fill()).toBe('rgba(0,0,0,0.94)');
  expect(screen.getByRole('button', { name: 'Dim almost black' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  unmount();
  render(<Spotlight onClose={() => undefined} />);
  expect(screen.getByTestId('spotlight').dataset.dim).toBe('dark');
});

test('spotlight works from the keyboard: arrows move it and resize it', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<Spotlight onClose={onClose} />);
  const state = () => screen.getByTestId('spotlight-state').textContent;
  const move = screen.getByTestId('spotlight-move');
  fireEvent.keyDown(move, { key: 'ArrowRight' });
  fireEvent.keyDown(move, { key: 'ArrowUp', shiftKey: true });
  expect(state()).toBe('520,320,160');
  fireEvent.keyDown(screen.getByTestId('spotlight-resize'), { key: 'ArrowUp' });
  expect(state()).toBe('520,320,180');
  fireEvent.keyDown(screen.getByTestId('spotlight-resize'), { key: 'ArrowLeft' });
  expect(state()).toBe('520,320,160');
  await user.click(screen.getByRole('button', { name: 'Close Spotlight' }));
  expect(onClose).toHaveBeenCalled();
});

test('magnifier reads the area under the lens at 2×, in surface pixels', () => {
  const src = lensSource(
    { x: 500, y: 400 },
    { left: 0, top: 0, width: 1000, height: 800, pixelWidth: 2000 },
    200,
    2,
  );
  expect(src).toEqual({ sx: 900, sy: 700, sw: 200, sh: 200 });
});

test('magnifier renders a lens and closes', async () => {
  const onClose = vi.fn();
  render(<Magnifier getSurface={() => null} onClose={onClose} />);
  expect(screen.getByTestId('magnifier-lens')).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Close Magnifier' }));
  expect(onClose).toHaveBeenCalled();
});

test('reveal card covers the selection, or sits in the middle of the view', () => {
  expect(
    revealCardRect(
      { x: 10, y: 20, width: 100, height: 50 },
      { x: 0, y: 0, width: 1000, height: 800 },
    ),
  ).toEqual({
    x: -2,
    y: 8,
    width: 124,
    height: 74,
  });
  expect(revealCardRect(null, { x: 0, y: 0, width: 1000, height: 800 })).toEqual({
    x: 300,
    y: 280,
    width: 400,
    height: 240,
  });
});

test('inserting a reveal card adds a labelled card and selects it for dragging', () => {
  const engine = new FakeCanvasEngine();
  engine.selectionBounds = { x: 0, y: 0, width: 50, height: 50 };
  const ids = insertRevealCard(engine);
  expect(engine.scene.elements).toHaveLength(1);
  expect(engine.scene.elements[0]).toMatchObject({
    type: 'rectangle',
    label: 'Drag me to reveal',
    customData: { role: REVEAL_ROLE },
  });
  expect(engine.selectedIds).toEqual(ids);
  expect(engine.tool).toBe('select');
});
