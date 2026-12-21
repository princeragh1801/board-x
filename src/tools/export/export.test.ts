import { PDFDocument } from 'pdf-lib';
import { exportPdf, placeOnPage, PDF_PAGE } from './exportPdf';
import { exportBaseName } from './download';

// 1×1 transparent PNG.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (c) => c.charCodeAt(0),
);

test('pictures are fitted into an A4 landscape page, centred, keeping their shape', () => {
  const wide = placeOnPage(2000, 500);
  expect(wide.width / wide.height).toBeCloseTo(4);
  expect(wide.x).toBeCloseTo(24);
  expect(wide.y + wide.height / 2).toBeCloseTo(PDF_PAGE.height / 2);
  const tall = placeOnPage(500, 2000);
  expect(tall.height).toBeCloseTo(PDF_PAGE.height - 48);
});

test('every board page becomes one PDF page, blank pages included', async () => {
  const pages = [
    { elements: [{ id: 'a' }], files: {} },
    { elements: [], files: {} },
    { elements: [{ id: 'b' }], files: {} },
  ];
  const progress: number[] = [];
  const bytes = await exportPdf(
    pages,
    async (scene) =>
      scene.elements.length ? new Blob([PNG as BlobPart], { type: 'image/png' }) : null,
    { title: 'Lesson', onProgress: (d) => progress.push(d) },
  );
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(3);
  expect(pdf.getTitle()).toBe('Lesson');
  expect(progress).toEqual([1, 2, 3]);
});

test('file names use the local date and are safe on every file system', () => {
  expect(exportBaseName('BoardX', new Date(2026, 11, 22))).toBe('BoardX 2026-12-22');
  expect(exportBaseName('A/B:C', new Date(2026, 0, 5))).toBe('A-B-C 2026-01-05');
});
