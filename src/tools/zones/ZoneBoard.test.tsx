import { fireEvent, render, screen, within } from '@testing-library/react';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';
import { ZoneBoard } from './ZoneBoard';

function stroke(canvas: HTMLElement, pointerId: number, x: number, y: number) {
  fireEvent.pointerDown(canvas, { pointerId, clientX: x, clientY: y, pointerType: 'touch' });
  fireEvent.pointerMove(canvas, {
    pointerId,
    clientX: x + 40,
    clientY: y + 10,
    pointerType: 'touch',
  });
  fireEvent.pointerUp(canvas, {
    pointerId,
    clientX: x + 40,
    clientY: y + 10,
    pointerType: 'touch',
  });
}

function setup() {
  const engine = new FakeCanvasEngine();
  const onClose = vi.fn();
  render(<ZoneBoard engine={engine} onClose={onClose} />);
  return { engine, onClose };
}

test('two teams write at the same time, each pointer stays in its own zone', () => {
  setup();
  const [z1, z2] = screen.getAllByTestId('zone');
  const c1 = within(z1).getByTestId('zone-canvas');
  const c2 = within(z2).getByTestId('zone-canvas');
  // Interleaved: both fingers are down together
  fireEvent.pointerDown(c1, { pointerId: 1, clientX: 10, clientY: 10, pointerType: 'touch' });
  fireEvent.pointerDown(c2, { pointerId: 2, clientX: 20, clientY: 20, pointerType: 'pen' });
  fireEvent.pointerMove(c1, { pointerId: 1, clientX: 60, clientY: 30, pointerType: 'touch' });
  fireEvent.pointerMove(c2, { pointerId: 2, clientX: 80, clientY: 50, pointerType: 'pen' });
  fireEvent.pointerUp(c2, { pointerId: 2, clientX: 80, clientY: 50, pointerType: 'pen' });
  fireEvent.pointerUp(c1, { pointerId: 1, clientX: 60, clientY: 30, pointerType: 'touch' });
  expect(z1).toHaveAttribute('data-strokes', '1');
  expect(z2).toHaveAttribute('data-strokes', '1');
});

test('each zone has its own undo, clear and score', () => {
  setup();
  const [z1, z2] = screen.getAllByTestId('zone');
  stroke(within(z1).getByTestId('zone-canvas'), 1, 10, 10);
  stroke(within(z1).getByTestId('zone-canvas'), 1, 10, 60);
  stroke(within(z2).getByTestId('zone-canvas'), 2, 10, 10);
  fireEvent.click(within(z1).getByRole('button', { name: 'Undo' }));
  expect(z1).toHaveAttribute('data-strokes', '1');
  expect(z2).toHaveAttribute('data-strokes', '1');
  fireEvent.click(within(z2).getByRole('button', { name: 'Clear Team 2’s zone' }));
  expect(z2).toHaveAttribute('data-strokes', '0');
  fireEvent.click(within(z2).getByRole('button', { name: 'Undo' }));
  expect(z2).toHaveAttribute('data-strokes', '1');

  const add = within(z1).getByRole('button', { name: 'Give Team 1 a point' });
  fireEvent.click(add);
  fireEvent.click(add);
  expect(within(z1).getByTestId('zone-score')).toHaveTextContent('2');
  expect(within(z2).getByTestId('zone-score')).toHaveTextContent('0');
  expect(within(z2).getByRole('button', { name: 'Take a point from Team 2' })).toBeDisabled();
});

test('the eraser removes strokes it touches', () => {
  setup();
  const [z1] = screen.getAllByTestId('zone');
  const canvas = within(z1).getByTestId('zone-canvas');
  stroke(canvas, 1, 10, 10);
  fireEvent.click(within(z1).getByRole('button', { name: 'Eraser' }));
  fireEvent.pointerDown(canvas, { pointerId: 3, clientX: 30, clientY: 15, pointerType: 'touch' });
  fireEvent.pointerUp(canvas, { pointerId: 3, clientX: 30, clientY: 15, pointerType: 'touch' });
  expect(z1).toHaveAttribute('data-strokes', '0');
});

test('2, 3 or 4 teams; fewer is locked while a hidden zone has ink', () => {
  setup();
  fireEvent.click(screen.getByRole('radio', { name: '4 teams' }));
  expect(screen.getAllByTestId('zone')).toHaveLength(4);
  stroke(within(screen.getAllByTestId('zone')[3]).getByTestId('zone-canvas'), 1, 5, 5);
  expect(screen.getByRole('radio', { name: '2 teams' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: '3 teams' })).toBeDisabled();
});

test('finish puts every team’s ink on the board in one change and closes', () => {
  const { engine, onClose } = setup();
  const [z1, z2] = screen.getAllByTestId('zone');
  stroke(within(z1).getByTestId('zone-canvas'), 1, 10, 10);
  stroke(within(z2).getByTestId('zone-canvas'), 2, 10, 10);
  const changes = vi.fn();
  engine.onSceneChange(changes);
  fireEvent.click(screen.getByTestId('zones-finish'));
  const inks = engine.getScene().elements.filter((e) => e.type === 'freedraw');
  expect(inks).toHaveLength(2);
  expect(inks.map((e) => e.strokeColor)).toEqual(['#1864ab', '#d9480f']);
  expect(changes).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalled();
});
