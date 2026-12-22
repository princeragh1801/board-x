import { classOf, renderClassPhoto } from '../../test/answerCardPhoto';
import { CARD_CODES, CODE_MIN_DISTANCE } from './codes';
import { detectCards } from './detect';
import { homography, invert, project } from './homography';
import { decodeBits, markerCells, rotateCode, MAX_CARDS } from './marker';

const popcount = (x: number) => x.toString(2).replace(/0/g, '').length;

test('every pair of cards differs in at least 8 cells in every rotation', () => {
  expect(MAX_CARDS).toBe(64);
  const rotations = (c: number) => [
    c,
    rotateCode(c),
    rotateCode(rotateCode(c)),
    rotateCode(rotateCode(rotateCode(c))),
  ];
  for (let i = 0; i < CARD_CODES.length; i++) {
    const own = rotations(CARD_CODES[i]);
    for (let t = 1; t < 4; t++)
      expect(popcount(own[0] ^ own[t])).toBeGreaterThanOrEqual(CODE_MIN_DISTANCE);
    for (let j = i + 1; j < CARD_CODES.length; j++) {
      for (const r of own)
        expect(popcount(r ^ CARD_CODES[j])).toBeGreaterThanOrEqual(CODE_MIN_DISTANCE);
    }
  }
});

test('a card is read in any rotation, even with two cells misread', () => {
  const code = CARD_CODES[11];
  expect(decodeBits(code)).toEqual({ id: 12, turns: 0, errors: 0 });
  const turned = rotateCode(code);
  expect(decodeBits(turned)).toMatchObject({ id: 12, turns: 3 });
  expect(decodeBits(code ^ 0b101)).toMatchObject({ id: 12, errors: 2 });
  expect(decodeBits(code ^ 0b10101)).toBeNull(); // three wrong cells: refuse rather than guess
  const cells = markerCells(1);
  expect(cells[0].every(Boolean)).toBe(true);
  expect(cells.every((row) => row[0] && row[6])).toBe(true);
});

test('homographies map a square onto a quadrilateral and back', () => {
  const sq = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const quad = [
    { x: 10, y: 20 },
    { x: 110, y: 30 },
    { x: 100, y: 140 },
    { x: 5, y: 120 },
  ];
  const h = homography(sq, quad)!;
  quad.forEach((p, i) => {
    const q = project(h, sq[i].x, sq[i].y);
    expect(q.x).toBeCloseTo(p.x, 6);
    expect(q.y).toBeCloseTo(p.y, 6);
  });
  const back = project(invert(h)!, 100, 140);
  expect(back.x).toBeCloseTo(1, 6);
  expect(back.y).toBeCloseTo(1, 6);
});

test('a photo of 30 cards is read correctly: every card and every answer', () => {
  const cards = classOf(30);
  const photo = renderClassPhoto(cards, { seed: 11 });
  const found = detectCards(photo);
  expect(found.map((c) => [c.id, 'ABCD'[c.answer]])).toEqual(
    cards.map((c) => [c.id, 'ABCD'[c.answer]]),
  );
});

test('it also copes with small, very tilted cards and a noisy camera', () => {
  const cards = classOf(40, 9);
  for (const minCard of [40, 60]) {
    // 40 px cards: the marker is about 28 px, 4 px per cell
    const photo = renderClassPhoto(cards, {
      seed: 5,
      minCard,
      maxCard: minCard + 20,
      maxTilt: 30,
      noise: 14,
    });
    const found = detectCards(photo);
    expect(found.map((c) => [c.id, c.answer])).toEqual(cards.map((c) => [c.id, c.answer]));
  }
});

test('a picture with no cards finds nothing', () => {
  const photo = renderClassPhoto([], { seed: 2 });
  expect(detectCards(photo)).toEqual([]);
});
