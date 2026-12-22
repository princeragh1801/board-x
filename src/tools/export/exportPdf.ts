import type { BoardScene } from '../../canvas/types';
import { brand } from '../../brand';

/** A4 landscape in PDF points. Every board page becomes one PDF page, picture centred. */
export const PDF_PAGE = { width: 841.89, height: 595.28 };
const MARGIN = 24;

/** Where a w×h picture goes on the PDF page: as large as fits, keeping its shape, centred. */
export function placeOnPage(w: number, h: number, page = PDF_PAGE, margin = MARGIN) {
  const scale = Math.min((page.width - 2 * margin) / w, (page.height - 2 * margin) / h);
  const width = w * scale;
  const height = h * scale;
  return { x: (page.width - width) / 2, y: (page.height - height) / 2, width, height };
}

/**
 * Build a PDF of all pages. `render` turns a page into a PNG (null for a blank page, which becomes
 * a blank PDF page so page numbers still match the board).
 */
export async function exportPdf(
  pages: readonly BoardScene[],
  render: (scene: BoardScene) => Promise<Blob | null>,
  opts: { title?: string; onProgress?: (done: number, total: number) => void } = {},
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  if (opts.title) pdf.setTitle(opts.title);
  pdf.setCreator(brand.name);
  for (let i = 0; i < pages.length; i++) {
    const page = pdf.addPage([PDF_PAGE.width, PDF_PAGE.height]);
    const png = await render(pages[i]);
    if (png) {
      const image = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
      page.drawImage(image, placeOnPage(image.width, image.height));
    }
    opts.onProgress?.(i + 1, pages.length);
  }
  return pdf.save();
}
