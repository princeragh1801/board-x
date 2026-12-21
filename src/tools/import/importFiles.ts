import type { CanvasEngine, Rect } from '../../canvas/types';
import type { BoardSession } from '../../board/BoardSession';
import { readImageFile, type LoadedImage } from './images';
import type { RenderedPage } from './pdf';
import { slideToItems } from './slideToScene';
import { decodeBoardFile, isBoardFile } from '../../storage/boardFile';

export type ImportKind = 'board' | 'pdf' | 'pptx' | 'image' | 'unsupported';

export function importKind(file: { name: string; type: string }): ImportKind {
  const name = file.name.toLowerCase();
  if (isBoardFile(file)) return 'board';
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (
    name.endsWith('.pptx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  )
    return 'pptx';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(name))
    return 'image';
  return 'unsupported';
}

export interface ImportProgress {
  fileName: string;
  done: number;
  total: number;
}

export interface ImportResult {
  pages: number;
  images: number;
  failed: string[];
  unsupported: string[];
  /** Name of a board file that was opened (it replaced the board) */
  opened?: string;
}

export interface ImportDeps {
  engine: CanvasEngine;
  session: BoardSession;
  renderPdf?: (
    data: ArrayBuffer,
    opts: { onProgress?: (d: number, t: number) => void },
  ) => Promise<RenderedPage[]>;
  readImage?: (file: File) => Promise<LoadedImage>;
  onProgress?: (p: ImportProgress) => void;
}

/** Fit a page/image of `size` into the visible board area (so it opens fully in view). */
export function fitInto(size: { width: number; height: number }, view: Rect, margin = 0.94): Rect {
  const scale = Math.min((view.width * margin) / size.width, (view.height * margin) / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  return {
    x: view.x + (view.width - width) / 2,
    y: view.y + (view.height - height) / 2,
    width,
    height,
  };
}

/**
 * Import dropped or picked files: every PDF page becomes a new board page (a locked background
 * image you can write over); images are placed on the current page; a `.boardx` file opens as the
 * board (the old pages stay recoverable).
 */
export async function importFiles(files: readonly File[], deps: ImportDeps): Promise<ImportResult> {
  const { engine, session, onProgress } = deps;
  const result: ImportResult = { pages: 0, images: 0, failed: [], unsupported: [] };
  const renderPdf = deps.renderPdf ?? (async (d, o) => (await import('./pdf')).renderPdf(d, o));
  const readImage = deps.readImage ?? readImageFile;

  for (const file of files) {
    const kind = importKind(file);
    if (kind === 'unsupported') {
      result.unsupported.push(file.name);
      continue;
    }
    try {
      if (kind === 'board') {
        onProgress?.({ fileName: file.name, done: 0, total: 0 });
        const pages = decodeBoardFile(new Uint8Array(await file.arrayBuffer()));
        session.replaceAllPages(pages);
        result.opened = file.name;
      } else if (kind === 'pdf') {
        onProgress?.({ fileName: file.name, done: 0, total: 0 });
        const pages = await renderPdf(await file.arrayBuffer(), {
          onProgress: (done, total) => onProgress?.({ fileName: file.name, done, total }),
        });
        const view = engine.getViewportRect();
        const scenes = pages.map((p) =>
          engine.createImageScene([
            { dataUrl: p.dataUrl, mimeType: p.mimeType, rect: fitInto(p, view), locked: true },
          ]),
        );
        session.insertPages(scenes);
        result.pages += scenes.length;
      } else if (kind === 'pptx') {
        onProgress?.({ fileName: file.name, done: 0, total: 0 });
        const { parsePptx } = await import('./pptx');
        const deck = parsePptx(await file.arrayBuffer());
        await engine.loadFonts();
        const view = engine.getViewportRect();
        const target = fitInto(deck, view);
        const scenes = deck.slides.map((slide, i) => {
          onProgress?.({ fileName: file.name, done: i + 1, total: deck.slides.length });
          return engine.createScene(slideToItems(slide, deck, target));
        });
        session.insertPages(scenes);
        result.pages += scenes.length;
      } else {
        onProgress?.({ fileName: file.name, done: 0, total: 1 });
        const img = await readImage(file);
        const view = engine.getViewportRect();
        const rect = fitInto(img, view, 0.7);
        // Don't blow small images up beyond their natural size.
        const scale = Math.min(1, img.width / rect.width);
        const w = rect.width * scale;
        const h = rect.height * scale;
        await engine.addImage({
          dataUrl: img.dataUrl,
          mimeType: img.mimeType,
          rect: {
            x: rect.x + (rect.width - w) / 2,
            y: rect.y + (rect.height - h) / 2,
            width: w,
            height: h,
          },
        });
        result.images += 1;
        onProgress?.({ fileName: file.name, done: 1, total: 1 });
      }
    } catch (err) {
      console.warn('Import failed', file.name, err);
      result.failed.push(file.name);
    }
  }
  return result;
}
