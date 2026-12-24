import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { OptionsBar } from './OptionsBar';
import { PEN_COLORS } from './Toolbar';
import { placeOptions } from './optionsPlacement';

function setup() {
  const engine = new FakeCanvasEngine();
  render(<OptionsBar engine={engine} colors={PEN_COLORS} toolbar={createRef()} />);
  return { engine, user: userEvent.setup() };
}
const bar = () => screen.getByTestId('options-bar');
const chip = (name: RegExp) => within(bar()).getByRole('button', { name });

test('one row of settings, each showing its value; a tap opens the choices', async () => {
  const { engine, user } = setup();
  expect(bar()).toHaveAccessibleName('Options: Pen');
  await user.click(chip(/^Colour: Black/));
  await user.click(within(bar()).getByRole('button', { name: 'Red' }));
  expect(engine.getInkStyle().color).toBe('#e03131');
  // Picking closes the choices and the setting shows the new value
  expect(within(bar()).queryByRole('group', { name: 'Colour' })).toBeNull();
  expect(chip(/^Colour: Red/)).toBeInTheDocument();
  await user.click(chip(/^Thickness/));
  await user.click(within(bar()).getByRole('button', { name: 'Bold' }));
  expect(engine.getInkStyle().width).toBe(4);
});

test('the text tool has font, size and alignment; the eraser has no bar', async () => {
  const { engine, user } = setup();
  act(() => engine.setTool('text'));
  for (const name of [
    /^Colour/,
    /^Font: Handwriting/,
    /^Text size: Small/,
    /^Alignment: Align left/,
  ]) {
    expect(chip(name)).toBeInTheDocument();
  }
  await user.click(chip(/^Font/));
  expect(within(bar()).getByRole('group', { name: 'Font' })).toBeInTheDocument();
  await user.click(within(bar()).getByRole('button', { name: 'Code' }));
  await user.click(chip(/^Text size/));
  await user.click(within(bar()).getByRole('button', { name: 'Extra large' }));
  await user.click(chip(/^Alignment/));
  await user.click(within(bar()).getByRole('button', { name: 'Align centre' }));
  expect(engine.item).toMatchObject({ fontFamily: 'code', fontSize: 56, textAlign: 'center' });
  // Escape closes open choices
  await user.click(chip(/^Font/));
  await user.keyboard('{Escape}');
  expect(within(bar()).queryByRole('group', { name: 'Font' })).toBeNull();
  act(() => engine.setTool('eraser'));
  expect(screen.queryByTestId('options-bar')).toBeNull();
});

test('a selected shape: fill, line style and arrange actions', async () => {
  const { engine, user } = setup();
  engine.scene = {
    elements: [
      { id: 'r', type: 'rectangle', strokeColor: '#1971c2' },
      { id: 'p', type: 'freedraw' },
    ],
    files: {},
  };
  act(() => engine.select(['r', 'p']));
  expect(bar()).toHaveAccessibleName('Options: 2 selected');
  expect(chip(/^Colour: Blue/)).toBeInTheDocument();
  await user.click(chip(/^Fill: No fill/));
  await user.click(within(bar()).getByRole('button', { name: 'Light yellow' }));
  expect(engine.scene.elements.find((e) => e.id === 'r')).toMatchObject({
    backgroundColor: '#ffec99',
    fillStyle: 'solid',
  });
  // The pen stroke has no fill
  expect(engine.scene.elements.find((e) => e.id === 'p')!.backgroundColor).toBeUndefined();
  await user.click(chip(/^Line style/));
  await user.click(within(bar()).getByRole('button', { name: 'Dashed line' }));
  await user.click(within(bar()).getByRole('button', { name: 'Duplicate' }));
  await user.click(within(bar()).getByRole('button', { name: 'Bring to front' }));
  await user.click(within(bar()).getByRole('button', { name: 'Send to back' }));
  expect(engine.arranged).toEqual(['duplicate', 'front', 'back']);
  await user.click(within(bar()).getByRole('button', { name: 'Delete' }));
  expect(engine.scene.elements).toEqual([]);
});

describe('placement', () => {
  const view = { width: 1280, height: 800 };
  const size = { width: 400, height: 56 };

  test('above the selection, centred; below it when there is no room above', () => {
    expect(
      placeOptions(size, view, { selection: { left: 500, top: 300, right: 700, bottom: 400 } }),
    ).toEqual({ x: 400, y: 230 });
    expect(
      placeOptions(size, view, { selection: { left: 500, top: 30, right: 700, bottom: 100 } }),
    ).toEqual({ x: 400, y: 114 });
    // Near an edge it stays on screen
    expect(
      placeOptions(size, view, { selection: { left: 0, top: 300, right: 50, bottom: 350 } }).x,
    ).toBe(8);
  });

  test('beside the toolbar, on the side facing the board', () => {
    expect(
      placeOptions(size, view, { toolbar: { left: 12, top: 40, right: 76, bottom: 700 } }),
    ).toEqual({ x: 86, y: 40 });
    expect(
      placeOptions(size, view, { toolbar: { left: 1200, top: 40, right: 1264, bottom: 700 } }),
    ).toEqual({ x: 790, y: 40 });
  });
});

test('an arrow: choose its heads and how see-through it is', async () => {
  const { engine, user } = setup();
  engine.scene = {
    elements: [{ id: 'a', type: 'arrow', startArrowhead: null, endArrowhead: 'arrow' }],
    files: {},
  };
  act(() => engine.select(['a']));
  await user.click(chip(/^Arrowheads: Arrowhead at the end/));
  const heads = within(bar()).getByRole('group', { name: 'Arrowheads' });
  expect(within(heads).getAllByRole('button')).toHaveLength(4);
  await user.click(within(heads).getByRole('button', { name: 'Arrowheads at both ends' }));
  expect(engine.scene.elements[0]).toMatchObject({
    startArrowhead: 'arrow',
    endArrowhead: 'arrow',
  });
  await user.click(chip(/^Opacity: 100%/));
  await user.click(within(bar()).getByRole('button', { name: '50%' }));
  expect(engine.scene.elements[0].opacity).toBe(50);
});

test('a selected box: sharp or rounded corners; an ellipse has no corner setting', async () => {
  const { engine, user } = setup();
  engine.scene = {
    elements: [
      { id: 'r', type: 'rectangle', roundness: { type: 3 } },
      { id: 'e', type: 'ellipse' },
    ],
    files: {},
  };
  act(() => engine.select(['r']));
  await user.click(chip(/^Corners: Rounded corners/));
  await user.click(within(bar()).getByRole('button', { name: 'Sharp corners' }));
  expect(engine.scene.elements[0].roundness).toBeNull();
  expect(chip(/^Corners: Sharp corners/)).toBeInTheDocument();
  act(() => engine.select(['e']));
  expect(within(bar()).queryByRole('button', { name: /^Corners/ })).toBeNull();
});

test('text: bold and italic switch on and off with one tap', async () => {
  const { engine, user } = setup();
  engine.scene = { elements: [{ id: 't', type: 'text', text: 'Hi' }], files: {} };
  act(() => engine.select(['t']));
  const bold = within(bar()).getByRole('button', { name: 'Bold' });
  expect(bold).toHaveAttribute('aria-pressed', 'false');
  await user.click(bold);
  expect(engine.scene.elements[0].customData).toEqual({ bold: true });
  expect(within(bar()).getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.click(within(bar()).getByRole('button', { name: 'Italic' }));
  await user.click(within(bar()).getByRole('button', { name: 'Bold' }));
  expect(engine.scene.elements[0].customData).toEqual({ bold: false, italic: true });
});

test('text: underline and strikethrough are toggles too', async () => {
  const { engine, user } = setup();
  engine.scene = { elements: [{ id: 't', type: 'text', text: 'Hi' }], files: {} };
  act(() => engine.select(['t']));
  await user.click(within(bar()).getByRole('button', { name: 'Underline' }));
  await user.click(within(bar()).getByRole('button', { name: 'Strikethrough' }));
  expect(engine.scene.elements[0].customData).toEqual({ underline: true, strike: true });
  expect(within(bar()).getByRole('button', { name: 'Strikethrough' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('text: a highlight colour behind the words, or none', async () => {
  const { engine, user } = setup();
  engine.scene = { elements: [{ id: 't', type: 'text', text: 'Hi' }], files: {} };
  act(() => engine.select(['t']));
  await user.click(chip(/^Highlight: No highlight/));
  await user.click(within(bar()).getByRole('button', { name: 'Light yellow' }));
  expect(engine.scene.elements[0].customData).toEqual({ highlight: '#ffec99' });
  expect(chip(/^Highlight: Light yellow/)).toBeInTheDocument();
  await user.click(chip(/^Highlight/));
  await user.click(within(bar()).getByRole('button', { name: 'No highlight' }));
  expect(engine.scene.elements[0].customData).toEqual({ highlight: null });
});
