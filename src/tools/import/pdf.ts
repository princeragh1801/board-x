/**
 * Renders PDF pages to images with pdf.js (bundled locally, so it works offline). pdf.js is loaded
 * on first use to keep the initial app small.
 */
export interface RenderedPage {
  dataUrl: string;
  mimeType: string;
  /** Size of the page in CSS px at 100 % (PDF points × 96/72) */
  width: number;
  height: number;
}

export interface PdfRenderOptions {
  /** Longest side of the rendered image in px */
  maxSize?: number;
  /** JPEG quality 0–1 */
  quality?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  return pdfjs;
}

export async function renderPdf(
  data: ArrayBuffer,
  opts: PdfRenderOptions = {},
): Promise<RenderedPage[]> {
  const { maxSize = 1800, quality = 0.85, onProgress, signal } = opts;
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const pdf = await task.promise;
  const pages: RenderedPage[] = [];
  const canvas = document.createElement('canvas');
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      if (signal?.aborted) throw new DOMException('Import cancelled', 'AbortError');
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(maxSize / Math.max(base.width, base.height), 4);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pages.push({
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        mimeType: 'image/jpeg',
        width: (base.width * 96) / 72,
        height: (base.height * 96) / 72,
      });
      page.cleanup();
      onProgress?.(n, pdf.numPages);
    }
  } finally {
    await task.destroy();
  }
  return pages;
}
