import { fireEvent, render, screen } from '@testing-library/react';
import { t } from '../../i18n';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';
import { DotVoting, StickyComposer, TemplateStart, DOTS_PER_PERSON } from './BusinessUi';
import {
  dotItem,
  nextStickySlot,
  noteAt,
  stickyItem,
  stickyPosition,
  tallyVotes,
  STICKY_SIZE,
} from './sticky';
import { TEMPLATE_IDS, templateItems } from './templates';

const view = { x: 100, y: 50, width: 1280, height: 720 };

describe('templates', () => {
  it.each(TEMPLATE_IDS)('%s fits the visible board, is locked, and is in the UI language', (id) => {
    const items = templateItems(id, t, view);
    expect(items.length).toBeGreaterThan(4);
    for (const item of items) {
      if (item.kind === 'rect') {
        expect(item.locked).toBe(true);
        expect(item.rect.x).toBeGreaterThanOrEqual(view.x);
        expect(item.rect.y).toBeGreaterThanOrEqual(view.y);
        expect(item.rect.x + item.rect.width).toBeLessThanOrEqual(view.x + view.width + 0.01);
        expect(item.rect.y + item.rect.height).toBeLessThanOrEqual(view.y + view.height + 0.01);
      }
    }
    const words = items
      .map((i) => (i.kind === 'text' ? i.text : i.kind === 'rect' ? i.label : ''))
      .join(' ');
    const expected = { swot: 'Opportunities', kanban: 'Doing', journey: 'Pain points' }[id];
    expect(words).toContain(expected);
  });
});

describe('sticky notes and votes', () => {
  it('places notes in a grid across the view, never exactly on top of each other', () => {
    const spots = Array.from({ length: 40 }, (_, i) => stickyPosition(i, view));
    expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(40);
    expect(spots[0]).toEqual({ x: view.x + 24, y: view.y + 24 });
    expect(spots[1].x - spots[0].x).toBe(STICKY_SIZE + 24);
  });

  it('puts new notes in the template zones in reading order, then across the free area', () => {
    const free = { x: 100, y: 0, width: 1100, height: 600 };
    // Three Kanban columns: notes go in "To do" (the leftmost), below its banner
    const cols = [0, 1, 2].map((i) => ({ x: 100 + i * 360, y: 50, width: 340, height: 560 }));
    const first = nextStickySlot([], [cols[2], cols[0], cols[1]], free);
    expect(first.x).toBeGreaterThanOrEqual(cols[0].x);
    expect(first.x + first.size).toBeLessThanOrEqual(cols[0].x + cols[0].width);
    expect(first.y).toBeGreaterThan(cols[0].y + 100);
    expect(first.size).toBe(STICKY_SIZE);

    const taken = (s: { x: number; y: number; size: number }) => ({
      x: s.x,
      y: s.y,
      width: s.size,
      height: s.size,
    });
    const second = nextStickySlot([taken(first)], cols, free);
    expect(second.x).toBe(first.x);
    expect(second.y).toBeGreaterThan(first.y + first.size);

    // "To do" is full after two notes: the next one goes into the next column, not over a banner
    const third = nextStickySlot([taken(first), taken(second)], cols, free);
    expect(third).toEqual({ ...first, x: first.x + 360 });

    // With every zone full, notes go across the free area, on no other note
    const full = cols.flatMap((c) => [{ x: c.x, y: c.y, width: c.width, height: c.height }]);
    const spare = nextStickySlot(full, cols, { x: 100, y: 0, width: 1100, height: 1000 });
    expect(spare).toMatchObject({ y: 24 + 3 * 224, size: STICKY_SIZE });

    // A note dragged away frees its spot again
    expect(nextStickySlot([taken(second)], cols, free)).toEqual(first);
  });

  it('skips zones too small for a readable note and shrinks notes to fit a smaller zone', () => {
    const free = { x: 0, y: 0, width: 1000, height: 600 };
    const tiny = { x: 0, y: 0, width: 120, height: 90 };
    expect(nextStickySlot([], [tiny], free)).toEqual({ x: 24, y: 24, size: STICKY_SIZE });
    const box = { x: 0, y: 300, width: 500, height: 210 };
    const slot = nextStickySlot([], [box], free);
    expect(slot.size).toBeGreaterThanOrEqual(140);
    expect(slot.size).toBeLessThan(STICKY_SIZE);
    expect(slot.y + slot.size).toBeLessThanOrEqual(box.y + box.height);
    expect(stickyItem('Idea', '#fff', slot, 150)).toMatchObject({ labelSize: 23 });
  });

  it('counts each dot for the note under it and ranks the notes', () => {
    const note = (id: string, x: number, text: string) => ({
      id,
      text,
      rect: { x, y: 0, width: 200, height: 200 },
    });
    const notes = [note('a', 0, 'Hire'), note('b', 300, 'Launch'), note('c', 600, 'Wait')];
    const dot = (x: number) => ({
      id: `d${x}`,
      text: '',
      rect: { x: x - 14, y: 86, width: 28, height: 28 },
    });
    const result = tallyVotes(notes, [dot(100), dot(400), dot(420), dot(450), dot(1000)]);
    expect(result.map((r) => [r.note.text, r.votes])).toEqual([
      ['Launch', 3],
      ['Hire', 1],
    ]);
    expect(noteAt(notes, { x: 250, y: 100 })).toBeNull();
    expect(
      stickyItem('A much longer idea that needs a smaller font to fit', '#fff', { x: 0, y: 0 }),
    ).toMatchObject({
      labelSize: 24,
      role: 'sticky',
    });
    expect(dotItem({ x: 50, y: 50 })).toMatchObject({ kind: 'ellipse', role: 'vote' });
  });
});

describe('business UI', () => {
  it('Enter adds a note and keeps the composer open for the next idea', () => {
    const engine = new FakeCanvasEngine();
    render(<StickyComposer engine={engine} onClose={() => undefined} />);
    const box = screen.getByTestId('sticky-text');
    fireEvent.change(box, { target: { value: 'Cut costs' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.change(box, { target: { value: 'Hire a designer' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Colour 3' }));
    fireEvent.click(screen.getByTestId('sticky-add'));
    const notes = engine.itemsWithRole('sticky');
    expect(notes.map((n) => n.text)).toEqual(['Cut costs', 'Hire a designer']);
    expect(notes[0].rect.x).not.toBe(notes[1].rect.x);
    expect(box).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('2 notes added');
  });

  it('dot voting: three dots each, only on notes, handed on, then ranked', () => {
    const engine = new FakeCanvasEngine();
    engine.addItems([
      stickyItem('Launch', '#ffec99', { x: 0, y: 0 }),
      stickyItem('Wait', '#ffec99', { x: 300, y: 0 }),
    ]);
    render(<DotVoting engine={engine} onClose={() => undefined} />);
    const layer = screen.getByTestId('voting-layer');
    const tap = (x: number) =>
      fireEvent.pointerDown(layer, { clientX: x, clientY: 100, pointerType: 'touch' });
    tap(250); // between notes
    expect(screen.getByTestId('voting-status')).toHaveTextContent('Tap on a sticky note');
    tap(100);
    tap(110);
    tap(400);
    expect(screen.getByTestId('voting-status')).toHaveTextContent('all dots used');
    tap(120); // no dots left
    expect(engine.itemsWithRole('vote')).toHaveLength(DOTS_PER_PERSON);
    fireEvent.click(screen.getByRole('button', { name: 'Undo dot' }));
    expect(engine.itemsWithRole('vote')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('voting-next'));
    expect(screen.getByTestId('voting-status')).toHaveTextContent('Person 2');
    tap(420);
    tap(430);
    fireEvent.click(screen.getByTestId('voting-results'));
    const rows = screen.getAllByTestId('vote-result');
    // A tie keeps the notes in board order
    expect(rows.map((r) => [r.textContent, r.dataset.votes])).toEqual([
      ['Launch2 votes', '2'],
      ['Wait2 votes', '2'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear the dots' }));
    expect(engine.itemsWithRole('vote')).toHaveLength(0);
  });

  it('the start screen offers blank and every template', () => {
    const onPick = vi.fn();
    render(<TemplateStart onPick={onPick} />);
    expect(screen.getAllByRole('button')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: /Kanban/ }));
    expect(onPick).toHaveBeenCalledWith('kanban');
  });
});
