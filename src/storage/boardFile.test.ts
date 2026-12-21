import { strToU8, zipSync } from 'fflate';
import {
  BoardFileError,
  decodeBoardFile,
  encodeBoardFile,
  isBoardFile,
  BOARD_FILE_VERSION,
} from './boardFile';
import type { BoardScene } from '../canvas/types';

const pages: BoardScene[] = [
  {
    elements: [
      {
        id: 'a',
        version: 3,
        index: 'a0',
        type: 'freedraw',
        points: [
          [0, 0],
          [5, 7],
        ],
      },
      { id: 'img', version: 1, index: 'a1', type: 'image', fileId: 'f1', locked: true },
    ],
    files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAAA' } },
  },
  { elements: [{ id: 't', version: 2, index: 'a0', type: 'text', text: 'नमस्ते' }], files: {} },
  { elements: [], files: {} },
];

test('a saved board reopens identically', () => {
  const bytes = encodeBoardFile(pages);
  expect(bytes[0]).toBe(0x50); // "PK": a zip
  expect(decodeBoardFile(bytes)).toEqual(pages);
});

test('recognises board files by extension or type', () => {
  expect(isBoardFile({ name: 'Lesson 4.BOARDX' })).toBe(true);
  expect(isBoardFile({ name: 'x.bin', type: 'application/vnd.boardx+zip' })).toBe(true);
  expect(isBoardFile({ name: 'lesson.pdf', type: 'application/pdf' })).toBe(false);
});

test('rejects files that are not boards, are empty, or come from a newer version', () => {
  const zip = (json: unknown) => zipSync({ 'board.json': strToU8(JSON.stringify(json)) });
  const reason = (bytes: Uint8Array) => {
    try {
      decodeBoardFile(bytes);
      return 'ok';
    } catch (e) {
      return (e as BoardFileError).reason;
    }
  };
  expect(reason(strToU8('hello'))).toBe('not-a-board');
  expect(reason(zip({ format: 'other', version: 1, pages: [] }))).toBe('not-a-board');
  expect(reason(zip({ format: 'boardx', version: 1, pages: [{ nope: 1 }] }))).toBe('not-a-board');
  expect(reason(zip({ format: 'boardx', version: 1, pages: [] }))).toBe('empty');
  expect(reason(zip({ format: 'boardx', version: BOARD_FILE_VERSION + 1, pages }))).toBe(
    'newer-version',
  );
});
