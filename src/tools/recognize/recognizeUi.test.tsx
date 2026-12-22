import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BoardSession } from '../../board/BoardSession';
import type { InkStroke } from '../../canvas/types';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';
import {
  cleanReading,
  countLines,
  defaultHandwritingLang,
  inkLayout,
  textItemFor,
} from './handwriting';
import { useShapeRecognition } from './useShapeRecognition';

const readHandwriting = vi.fn();
vi.mock('./handwriting', async (original) => ({
  ...(await original<typeof import('./handwriting')>()),
  canReadHandwriting: () => true,
  readHandwriting: (...args: unknown[]) => readHandwriting(...args),
}));

const { HandwritingDialog } = await import('./RecognizeUi');

const stroke = (id: string, x: number, y: number, h: number): InkStroke => ({
  id,
  color: '#1864ab',
  width: 2,
  points: [
    { x, y },
    { x: x + 10, y: y + h },
  ],
});

describe('reading handwriting', () => {
  it('counts lines of writing, keeping dots and matras with their line', () => {
    // Two lines of 40 px letters; a dot just above the first line
    const strokes = [
      stroke('a', 0, 0, 40),
      stroke('b', 30, 2, 38),
      stroke('dot', 60, -12, 4),
      stroke('c', 0, 80, 40),
    ];
    expect(countLines(strokes)).toBe(2);
    expect(countLines([stroke('a', 0, 0, 40)])).toBe(1);
    // Level strokes close together (an "=" sign, shading, dense writing) are one line, not many
    const level = (y: number): InkStroke => ({
      id: `l${y}`,
      color: '#000',
      width: 2,
      points: [
        { x: 0, y },
        { x: 80, y },
      ],
    });
    expect(countLines([0, 4, 8, 12, 16, 20, 24].map(level))).toBe(1);
    expect(countLines([])).toBe(0);
  });

  it('scales the writing so each line is about 64 px tall', () => {
    const l = inkLayout([stroke('a', 100, 100, 20), stroke('b', 140, 100, 20)]);
    expect(l.scale).toBeCloseTo(3.2);
    expect(l.height).toBe(Math.ceil(20 * 3.2 + 48));
  });

  it('puts the text where the writing was, in the ink colour, about as big', () => {
    expect(textItemFor([stroke('a', 50, 60, 80)], 'Hello')).toMatchObject({
      kind: 'text',
      text: 'Hello',
      x: 50,
      y: 60,
      fontSize: 60,
      color: '#1864ab',
    });
    expect(cleanReading('  Hello   world \n\n  २ + २  \n')).toBe('Hello world\n२ + २');
    expect(defaultHandwritingLang('hi')).toBe('hin');
    expect(defaultHandwritingLang('ta')).toBe('eng');
  });

  it('shows what was read, lets you correct it, and replaces the ink with text', async () => {
    const user = userEvent.setup();
    readHandwriting.mockImplementation(async (_img: unknown, lang: string) =>
      lang === 'hin' ? { text: 'नमस्ते', confidence: 91 } : { text: 'He11o', confidence: 40 },
    );
    const engine = new FakeCanvasEngine();
    engine.addItems([
      {
        kind: 'ink',
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 40 },
        ],
        color: '#000',
        width: 2,
      },
      {
        kind: 'ink',
        points: [
          { x: 30, y: 0 },
          { x: 50, y: 40 },
        ],
        color: '#000',
        width: 2,
      },
    ]);
    const onClose = vi.fn();
    render(<HandwritingDialog engine={engine} onClose={onClose} />);
    expect(screen.getByText('Reading all the handwriting on this page.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('hw-text')).toHaveValue('He11o'));
    expect(screen.getByTestId('hw-status')).toHaveTextContent('Not sure about this');

    // Hindi writing: read again in Hindi
    await user.click(screen.getByRole('radio', { name: 'Hindi' }));
    await waitFor(() => expect(screen.getByTestId('hw-text')).toHaveValue('नमस्ते'));
    expect(readHandwriting).toHaveBeenLastCalledWith(expect.anything(), 'hin');

    await user.click(screen.getByRole('radio', { name: 'English' }));
    await waitFor(() => expect(screen.getByTestId('hw-text')).toHaveValue('He11o'));
    await user.clear(screen.getByTestId('hw-text'));
    await user.type(screen.getByTestId('hw-text'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'Put text on the board' }));
    expect(engine.scene.elements.map((e) => [e.type, e.text])).toEqual([['text', 'Hello']]);
    expect(onClose).toHaveBeenCalled();
  });

  it('reads only the selected strokes when some are selected, and says when there is nothing', () => {
    readHandwriting.mockResolvedValue({ text: 'x', confidence: 90 });
    const engine = new FakeCanvasEngine();
    const [a] = engine.addItems([
      {
        kind: 'ink',
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 40 },
        ],
        color: '#000',
        width: 2,
      },
      {
        kind: 'ink',
        points: [
          { x: 30, y: 0 },
          { x: 50, y: 40 },
        ],
        color: '#000',
        width: 2,
      },
    ]);
    engine.select([a]);
    const { unmount } = render(<HandwritingDialog engine={engine} onClose={() => undefined} />);
    expect(screen.getByText('Reading the selected handwriting.')).toBeInTheDocument();
    unmount();
    render(<HandwritingDialog engine={new FakeCanvasEngine()} onClose={() => undefined} />);
    expect(screen.getByText(/There is no handwriting on this page yet/)).toBeInTheDocument();
  });
});

describe('smart shapes', () => {
  const circle = Array.from({ length: 60 }, (_, i) => {
    const t = (i / 59) * Math.PI * 2.05;
    return { x: 300 + 100 * Math.cos(t), y: 300 + 100 * Math.sin(t) };
  });
  const session = (page = 'p1') =>
    ({ currentPageId: page, subscribe: () => () => undefined }) as unknown as BoardSession;

  it('replaces a new pen stroke that looks like a shape, and leaves writing alone', () => {
    const engine = new FakeCanvasEngine();
    engine.addItems([{ kind: 'ink', points: circle, color: '#000', width: 2 }]);
    const { result } = renderHook(() => useShapeRecognition(engine, session(), true));
    // Already on the page before smart shapes were on: left alone
    expect(engine.scene.elements.map((e) => e.type)).toEqual(['freedraw']);

    act(() => {
      engine.addItems([{ kind: 'ink', points: circle, color: '#e03131', width: 2 }]);
    });
    expect(engine.scene.elements.map((e) => e.type)).toEqual(['freedraw', 'ellipse']);
    expect(result.current?.kind).toBe('circle');

    // A scribble stays ink
    act(() => {
      engine.addItems([
        {
          kind: 'ink',
          points: Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: (i % 2) * 60 })),
          color: '#000',
          width: 2,
        },
      ]);
    });
    expect(engine.scene.elements.map((e) => e.type)).toEqual(['freedraw', 'ellipse', 'freedraw']);
  });

  it('does nothing when off, or with another tool', () => {
    const engine = new FakeCanvasEngine();
    renderHook(() => useShapeRecognition(engine, session(), false));
    act(() => {
      engine.addItems([{ kind: 'ink', points: circle, color: '#000', width: 2 }]);
    });
    const other = new FakeCanvasEngine();
    other.setTool('select');
    renderHook(() => useShapeRecognition(other, session(), true));
    act(() => {
      other.addItems([{ kind: 'ink', points: circle, color: '#000', width: 2 }]);
    });
    expect([...engine.scene.elements, ...other.scene.elements].map((e) => e.type)).toEqual([
      'freedraw',
      'freedraw',
    ]);
  });
});
