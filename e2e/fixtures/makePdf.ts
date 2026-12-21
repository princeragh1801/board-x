import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/** Build an A4 PDF with `pages` pages of text and shapes, like a typical lesson handout. */
export async function makePdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Chapter ${i}: Motion and force`, { x: 50, y: 780, size: 26, font });
    for (let line = 0; line < 25; line++) {
      page.drawText(
        `Line ${line + 1}: Newton's second law says F = m × a. Example ${i}.${line}`.replace(
          '×',
          'x',
        ),
        {
          x: 50,
          y: 730 - line * 24,
          size: 13,
          font,
          color: rgb(0.1, 0.1, 0.2),
        },
      );
    }
    page.drawRectangle({
      x: 50,
      y: 60,
      width: 495,
      height: 60,
      borderColor: rgb(0.2, 0.4, 0.8),
      borderWidth: 2,
    });
  }
  return Buffer.from(await doc.save());
}
