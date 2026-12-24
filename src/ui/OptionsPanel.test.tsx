import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { OptionsPanel } from './OptionsPanel';
import { PEN_COLORS } from './Toolbar';
import { placePanel } from './optionsPlacement';

beforeEach(() => localStorage.clear());

function setup() {
  const engine = new FakeCanvasEngine();
  const view = render(<OptionsPanel engine={engine} colors={PEN_COLORS} toolbar={createRef()} />);
  return { engine, view, user: userEvent.setup() };
}
const panel = () => screen.getByTestId('options-panel');
/** One headed section of the panel (its buttons are a group named by the heading) */
const section = (name: string) => within(within(panel()).getByRole('group', { name }));
const pick = (group: string, choice: string) =>
  userEvent.click(section(group).getByRole('button', { name: choice }));

test('the pen: headed sections with every choice in view', async () => {
  const { engine, user } = setup();
  expect(panel()).toHaveAccessibleName('Options: Pen');
  expect(within(panel()).getByText('Colour')).toBeInTheDocument();
  expect(section('Colour').getAllByRole('button')).toHaveLength(PEN_COLORS.length);
  expect(section('Colour').getByRole('button', { name: 'Black' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await user.click(section('Colour').getByRole('button', { name: 'Red' }));
  expect(engine.getInkStyle().color).toBe('#e03131');
  expect(section('Colour').getByRole('button', { name: 'Red' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick('Thickness', 'Bold');
  expect(engine.getInkStyle().width).toBe(4);
  // No menus to open
  expect(within(panel()).queryByRole('button', { expanded: false, name: /Colour/ })).toBeNull();
});

test('the text tool has font, size, text style and alignment; the eraser has no panel', async () => {
  const { engine } = setup();
  act(() => engine.setTool('text'));
  for (const name of ['Colour', 'Font', 'Text size', 'Text style', 'Highlight', 'Alignment']) {
    expect(within(panel()).getByRole('group', { name })).toBeInTheDocument();
  }
  await pick('Font', 'Code');
  await pick('Text size', 'Extra large');
  await pick('Alignment', 'Align centre');
  expect(engine.item).toMatchObject({ fontFamily: 'code', fontSize: 56, textAlign: 'center' });
  act(() => engine.setTool('eraser'));
  expect(screen.queryByTestId('options-panel')).toBeNull();
});

test('a selected shape: fill, line style and the arrange actions', async () => {
  const { engine } = setup();
  engine.scene = {
    elements: [
      { id: 'r', type: 'rectangle', strokeColor: '#1971c2' },
      { id: 'p', type: 'freedraw' },
    ],
    files: {},
  };
  act(() => engine.select(['r', 'p']));
  expect(panel()).toHaveAccessibleName('Options: 2 selected');
  expect(section('Colour').getByRole('button', { name: 'Blue' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick('Fill', 'Light yellow');
  expect(engine.scene.elements.find((e) => e.id === 'r')).toMatchObject({
    backgroundColor: '#ffec99',
    fillStyle: 'solid',
  });
  // The pen stroke has no fill
  expect(engine.scene.elements.find((e) => e.id === 'p')!.backgroundColor).toBeUndefined();
  await pick('Line style', 'Dashed line');
  await pick('Arrange', 'Duplicate');
  await pick('Arrange', 'Bring to front');
  await pick('Arrange', 'Send to back');
  expect(engine.arranged).toEqual(['duplicate', 'front', 'back']);
  await pick('Arrange', 'Delete');
  expect(engine.scene.elements).toEqual([]);
});

test('no arrange actions for a tool, only for a selection', () => {
  setup();
  expect(within(panel()).queryByRole('group', { name: 'Arrange' })).toBeNull();
});

test('an arrow: its heads, and opacity on a slider that changes it once, when let go', async () => {
  const { engine } = setup();
  engine.scene = {
    elements: [{ id: 'a', type: 'arrow', startArrowhead: null, endArrowhead: 'arrow' }],
    files: {},
  };
  act(() => engine.select(['a']));
  expect(section('Arrowheads').getAllByRole('button')).toHaveLength(4);
  await pick('Arrowheads', 'Arrowheads at both ends');
  expect(engine.scene.elements[0]).toMatchObject({
    startArrowhead: 'arrow',
    endArrowhead: 'arrow',
  });
  const slider = section('Opacity').getByRole('slider', { name: 'Opacity' });
  expect(slider).toHaveValue('100');
  const spy = vi.spyOn(engine, 'setStyle');
  // Dragging shows the value; the object changes when the slider is let go
  fireEvent.input(slider, { target: { value: '60' } });
  expect(within(panel()).getByText('60%')).toBeInTheDocument();
  expect(slider).toHaveAttribute('aria-valuetext', '60%');
  act(() => {
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(engine.scene.elements[0].opacity).toBe(60);
  expect(spy).toHaveBeenCalledTimes(1);
});

test('a selected box: sharp or rounded corners; an ellipse has no corner setting', async () => {
  const { engine } = setup();
  engine.scene = {
    elements: [
      { id: 'r', type: 'rectangle', roundness: { type: 3 } },
      { id: 'e', type: 'ellipse' },
    ],
    files: {},
  };
  act(() => engine.select(['r']));
  expect(section('Corners').getByRole('button', { name: 'Rounded corners' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick('Corners', 'Sharp corners');
  expect(engine.scene.elements[0].roundness).toBeNull();
  act(() => engine.select(['e']));
  expect(within(panel()).queryByRole('group', { name: 'Corners' })).toBeNull();
});

test('text style: bold, italic, underline and strikethrough switch on and off', async () => {
  const { engine } = setup();
  engine.scene = { elements: [{ id: 't', type: 'text', text: 'Hi' }], files: {} };
  act(() => engine.select(['t']));
  expect(section('Text style').getAllByRole('button')).toHaveLength(4);
  const button = (name: string) => section('Text style').getByRole('button', { name });
  expect(button('Bold')).toHaveAttribute('aria-pressed', 'false');
  await pick('Text style', 'Bold');
  expect(engine.scene.elements[0].customData).toEqual({ bold: true });
  expect(button('Bold')).toHaveAttribute('aria-pressed', 'true');
  await pick('Text style', 'Italic');
  await pick('Text style', 'Bold');
  expect(engine.scene.elements[0].customData).toEqual({ bold: false, italic: true });
  await pick('Text style', 'Underline');
  await pick('Text style', 'Strikethrough');
  expect(engine.scene.elements[0].customData).toMatchObject({ underline: true, strike: true });
  expect(button('Strikethrough')).toHaveAttribute('aria-pressed', 'true');
});

test('text: a highlight colour behind the words, or none', async () => {
  const { engine } = setup();
  engine.scene = { elements: [{ id: 't', type: 'text', text: 'Hi' }], files: {} };
  act(() => engine.select(['t']));
  expect(section('Highlight').getByRole('button', { name: 'No highlight' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pick('Highlight', 'Light yellow');
  expect(engine.scene.elements[0].customData).toEqual({ highlight: '#ffec99' });
  await pick('Highlight', 'No highlight');
  expect(engine.scene.elements[0].customData).toEqual({ highlight: null });
});

test('folds to its title and opens again; remembered', async () => {
  const { view, user } = setup();
  await user.click(within(panel()).getByRole('button', { name: 'Hide options' }));
  expect(within(panel()).queryByRole('group', { name: 'Colour' })).toBeNull();
  expect(panel()).toHaveAccessibleName('Options: Pen');
  view.unmount();
  setup();
  const show = within(panel()).getByRole('button', { name: 'Show options' });
  expect(show).toHaveAttribute('aria-expanded', 'false');
  await user.click(show);
  expect(within(panel()).getByRole('group', { name: 'Colour' })).toBeInTheDocument();
});

test('starts folded on a phone-sized screen', () => {
  const width = window.innerWidth;
  window.innerWidth = 390;
  try {
    setup();
    expect(within(panel()).getByRole('button', { name: 'Show options' })).toBeInTheDocument();
  } finally {
    window.innerWidth = width;
  }
});

describe('placement', () => {
  const view = { width: 1280, height: 800 };

  test('on the left edge, under the toolbar, as tall as the room below', () => {
    expect(placePanel(view, { left: 300, top: 12, right: 980, bottom: 68 })).toEqual({
      left: 12,
      top: 80,
      bottom: null,
      maxHeight: 708,
    });
  });

  test('above the toolbar when it was moved to the lower half', () => {
    expect(placePanel(view, { left: 300, top: 700, right: 980, bottom: 756 })).toEqual({
      left: 12,
      top: null,
      bottom: 112,
      maxHeight: 676,
    });
  });

  test('the top-left corner when there is no toolbar', () => {
    expect(placePanel(view, null)).toEqual({ left: 12, top: 12, bottom: null, maxHeight: 776 });
  });
});
