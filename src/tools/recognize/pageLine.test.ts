import { pageLine } from './handwriting';

const word = (text: string, confidence: number, h = 30) => ({
  text,
  confidence,
  bbox: { y0: 100, y1: 100 + h },
});

test('unsure words are left out, not the whole line', () => {
  // The Hindi reader misreads "1.1" as noise: the heading words stay
  expect(pageLine([word('".".', 2), word('पत्तियों', 95), word('का', 96), word('काम', 94)])).toEqual({
    text: 'पत्तियों का काम',
    height: 30,
    confidence: 95,
  });
  expect(pageLine([word('~~', 5), word(' ', 99)])).toBeNull();
});

test('a line’s size is its typical word height (a tilted photo makes long lines tall)', () => {
  const line = pageLine([word('Green', 90, 26), word('plants', 90, 28), word('make', 90, 70)]);
  expect(line?.height).toBe(28);
});
