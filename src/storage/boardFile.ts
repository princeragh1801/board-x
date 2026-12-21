import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { BoardScene } from '../canvas/types';

/**
 * The `.boardx` file: a zip holding `board.json` — every page's elements and files (pictures as
 * data URLs), in page order. Lessons made at home open on the board exactly as they were built.
 */
export const BOARD_FILE_EXTENSION = '.boardx';
export const BOARD_FILE_MIME = 'application/vnd.boardx+zip';
export const BOARD_FILE_VERSION = 1;

export interface BoardFileContent {
  format: 'boardx';
  version: number;
  savedAt: string;
  pages: BoardScene[];
}

export class BoardFileError extends Error {
  constructor(readonly reason: 'not-a-board' | 'newer-version' | 'empty') {
    super(`Not a usable board file: ${reason}`);
  }
}

export function isBoardFile(file: { name: string; type?: string }): boolean {
  return file.name.toLowerCase().endsWith(BOARD_FILE_EXTENSION) || file.type === BOARD_FILE_MIME;
}

export function encodeBoardFile(pages: readonly BoardScene[], now = new Date()): Uint8Array {
  const content: BoardFileContent = {
    format: 'boardx',
    version: BOARD_FILE_VERSION,
    savedAt: now.toISOString(),
    pages: pages.map((p) => ({ elements: p.elements, files: p.files })),
  };
  return zipSync({ 'board.json': strToU8(JSON.stringify(content)) }, { level: 6 });
}

export function decodeBoardFile(bytes: Uint8Array): BoardScene[] {
  let content: Partial<BoardFileContent>;
  try {
    content = JSON.parse(strFromU8(unzipSync(bytes)['board.json']));
  } catch {
    throw new BoardFileError('not-a-board');
  }
  if (content?.format !== 'boardx' || !Array.isArray(content.pages)) {
    throw new BoardFileError('not-a-board');
  }
  if (typeof content.version !== 'number' || content.version > BOARD_FILE_VERSION) {
    throw new BoardFileError('newer-version');
  }
  const pages = content.pages.map((p) => {
    if (!p || !Array.isArray(p.elements)) throw new BoardFileError('not-a-board');
    return {
      elements: p.elements,
      files: p.files && typeof p.files === 'object' ? p.files : {},
    };
  });
  if (pages.length === 0) throw new BoardFileError('empty');
  return pages;
}
