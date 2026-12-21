import { parsePptx } from './pptx';
import { approxMeasure, slideToItems, wrapLines } from './slideToScene';
import { makeSampleDeck } from '../../test/makePptx';

let deckBytes: Uint8Array;
beforeAll(async () => {
  deckBytes = await makeSampleDeck();
});

test('reads slide size and every slide in order', () => {
  const deck = parsePptx(deckBytes);
  expect(deck.width).toBeCloseTo(960, 0); // 10 in × 96 px
  expect(deck.height).toBeCloseTo(540, 0);
  expect(deck.slides).toHaveLength(4);
});

test('keeps text with size, weight, colour, alignment and bullets', () => {
  const deck = parsePptx(deckBytes);
  const texts = (i: number) =>
    deck.slides[i].items.flatMap((it) => (it.kind === 'text' ? it.paragraphs : []));
  const title = texts(0)[0];
  expect(title).toMatchObject({ text: 'Photosynthesis', bold: true, align: 'center' });
  expect(title.fontSize).toBeCloseTo((44 * 96) / 72, 0);
  expect(texts(1).map((p) => p.text)).toEqual([
    'What plants need',
    'Sunlight',
    'Water from the roots',
    'Carbon dioxide from the air',
  ]);
  expect(texts(1)[1].bullet).toBe(true);
  expect(texts(2)[0].color).toBe('#c92a2a');
});

test('reads pictures and backgrounds', () => {
  const deck = parsePptx(deckBytes);
  const img = deck.slides[2].items.find((i) => i.kind === 'image');
  expect(img).toMatchObject({ kind: 'image', mimeType: 'image/png' });
  expect(img!.box.width).toBeCloseTo(384, 0); // 4 in
  expect(deck.slides[3].background).toBe('#fff3bf');
});

test('rejects files that are not presentations', () => {
  expect(() => parsePptx(new Uint8Array([80, 75, 5, 6, ...new Array(18).fill(0)]))).toThrow();
});

test('wrapLines wraps at word boundaries and keeps hard breaks', () => {
  const m = (t: string) => t.length * 10;
  expect(wrapLines('aaa bbb ccc', 75, 10, m)).toEqual(['aaa bbb', 'ccc']);
  expect(wrapLines('one\ntwo', 1000, 10, m)).toEqual(['one', 'two']);
});

test('slides become a locked outline, pictures and editable text scaled into the target', () => {
  const deck = parsePptx(deckBytes);
  const target = { x: 100, y: 50, width: 480, height: 270 }; // half size
  const items = slideToItems(deck.slides[1], deck, target, approxMeasure);
  expect(items[0]).toMatchObject({ kind: 'rect', rect: target, locked: true });
  const texts = items.filter((i) => i.kind === 'text');
  expect(texts.map((t) => (t.kind === 'text' ? t.text : ''))).toEqual([
    'What plants need',
    '• Sunlight',
    '• Water from the roots',
    '• Carbon dioxide from the air',
  ]);
  const first = texts[0];
  if (first.kind !== 'text') throw new Error();
  expect(first.fontSize).toBeCloseTo(((32 * 96) / 72) * 0.5, 0);
  expect(first.locked).toBeFalsy(); // editable
  expect(first.x).toBeCloseTo(100 + 48 * 0.5, 0);
  // Paragraphs are stacked downwards.
  const ys = texts.map((t) => (t.kind === 'text' ? t.y : 0));
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
});
