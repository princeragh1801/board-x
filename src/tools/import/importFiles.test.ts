import { fitInto, importFiles, importKind } from './importFiles';
import { BoardSession } from '../../board/BoardSession';
import { BoardStore } from '../../storage/BoardStore';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';

const file = (name: string, type: string) => new File(['x'], name, { type });

function setup() {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  const renderPdf = vi.fn(
    async (_d: ArrayBuffer, o: { onProgress?: (d: number, t: number) => void }) => {
      const pages = [1, 2, 3].map((n) => ({
        dataUrl: `data:image/jpeg;base64,${n}`,
        mimeType: 'image/jpeg',
        width: 816,
        height: 1056,
      }));
      pages.forEach((_, i) => o.onProgress?.(i + 1, pages.length));
      return pages;
    },
  );
  const readImage = vi.fn(async () => ({
    dataUrl: 'data:image/png;base64,AA',
    mimeType: 'image/png',
    width: 400,
    height: 300,
  }));
  return { store, engine, session, renderPdf, readImage };
}

test('recognises file kinds', () => {
  expect(importKind(file('a.PDF', ''))).toBe('pdf');
  expect(importKind(file('a', 'application/pdf'))).toBe('pdf');
  expect(importKind(file('photo.jpg', 'image/jpeg'))).toBe('image');
  expect(importKind(file('deck.pptx', ''))).toBe('pptx');
  expect(importKind(file('deck.key', ''))).toBe('unsupported');
});

test('each PDF page becomes a new board page with a locked image, opened at the first', async () => {
  const { store, session, engine, renderPdf, readImage } = setup();
  const first = session.currentPageId;
  const progress = vi.fn();
  const result = await importFiles([file('notes.pdf', 'application/pdf')], {
    engine,
    session,
    renderPdf,
    readImage,
    onProgress: progress,
  });
  expect(result).toEqual({ pages: 3, images: 0, failed: [], unsupported: [] });
  const ids = store.pageIds();
  expect(ids).toHaveLength(4);
  expect(ids[0]).toBe(first);
  expect(session.currentPageId).toBe(ids[1]);
  const scene = store.getPageScene(ids[2]);
  expect(scene.elements).toEqual([expect.objectContaining({ type: 'image', locked: true })]);
  expect(Object.keys(scene.files)).toHaveLength(1);
  expect(progress).toHaveBeenLastCalledWith({ fileName: 'notes.pdf', done: 3, total: 3 });

  // One undo removes the whole import.
  session.undo();
  expect(store.pageIds()).toEqual([first]);
  session.redo();
  expect(store.pageIds()).toEqual(ids);
});

test('pictures go on the current page, fitted and not enlarged', async () => {
  const { store, session, engine, renderPdf, readImage } = setup();
  await importFiles([file('cat.png', 'image/png')], { engine, session, renderPdf, readImage });
  expect(store.pageCount()).toBe(1);
  const [img] = engine.scene.elements;
  expect(img).toMatchObject({ type: 'image', width: 400, height: 300 });
});

test('unsupported and broken files are reported, others still import', async () => {
  const { session, engine, renderPdf, readImage } = setup();
  readImage.mockRejectedValueOnce(new Error('bad'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const result = await importFiles(
    [file('broken.png', 'image/png'), file('deck.key', ''), file('a.pdf', 'application/pdf')],
    { engine, session, renderPdf, readImage },
  );
  expect(result).toEqual({
    pages: 3,
    images: 0,
    failed: ['broken.png'],
    unsupported: ['deck.key'],
  });
});

test('fitInto centres and fits', () => {
  expect(
    fitInto({ width: 200, height: 100 }, { x: 0, y: 0, width: 1000, height: 1000 }, 1),
  ).toEqual({
    x: 0,
    y: 250,
    width: 1000,
    height: 500,
  });
});

test('a PowerPoint deck becomes one page per slide with its text', async () => {
  const { makeSampleDeck } = await import('../../test/makePptx');
  const { store, session, engine, renderPdf, readImage } = setup();
  const bytes = await makeSampleDeck();
  const deck = new File([bytes as BlobPart], 'lesson.pptx', { type: '' });
  const result = await importFiles([deck], { engine, session, renderPdf, readImage });
  expect(result.pages).toBe(4);
  const ids = store.pageIds();
  const texts = store
    .getPageScene(ids[1])
    .elements.filter((e) => e.type === 'text')
    .map((e) => e.text);
  expect(texts).toEqual(['Photosynthesis', 'Class 7 Science']);
});

describe('board files', () => {
  it('a .boardx file opens as the board', async () => {
    const { encodeBoardFile } = await import('../../storage/boardFile');
    const { BoardStore } = await import('../../storage/BoardStore');
    const { BoardSession } = await import('../../board/BoardSession');
    const { FakeCanvasEngine } = await import('../../test/FakeCanvasEngine');
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(new BoardStore(), engine);
    const pages = [
      { elements: [{ id: 'x', version: 1, index: 'a0' }], files: {} },
      { elements: [{ id: 'y', version: 1, index: 'a0' }], files: {} },
    ];
    const bytes = encodeBoardFile(pages);
    const file = new File([bytes as BlobPart], 'Lesson.boardx');
    const result = await importFiles([file], { engine, session });
    expect(result).toMatchObject({ opened: 'Lesson.boardx', pages: 0, failed: [] });
    expect(session.allPageScenes()).toEqual(pages);
  });

  it('a damaged board file is reported, and the board is untouched', async () => {
    const { BoardStore } = await import('../../storage/BoardStore');
    const { BoardSession } = await import('../../board/BoardSession');
    const { FakeCanvasEngine } = await import('../../test/FakeCanvasEngine');
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(new BoardStore(), engine);
    const before = session.getState().pageIds;
    const result = await importFiles([new File(['nonsense'], 'broken.boardx')], {
      engine,
      session,
    });
    expect(result.failed).toEqual(['broken.boardx']);
    expect(session.getState().pageIds).toEqual(before);
  });
});
