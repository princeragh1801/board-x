import type { BoardScene, CanvasEngine } from '../../canvas/types';
import type { BoardSession } from '../../board/BoardSession';
import { BOARD_FILE_EXTENSION, BOARD_FILE_MIME, encodeBoardFile } from '../../storage/boardFile';
import { downloadBlob } from './download';
import { exportPdf } from './exportPdf';

function hasContent(scene: BoardScene): boolean {
  return scene.elements.some((e) => !(e as { isDeleted?: boolean }).isDeleted);
}

/** Save every page as a `.boardx` file. */
export function saveBoardFile(session: BoardSession, baseName: string): Blob {
  const bytes = encodeBoardFile(session.allPageScenes());
  const blob = new Blob([bytes as BlobPart], { type: BOARD_FILE_MIME });
  downloadBlob(blob, `${baseName}${BOARD_FILE_EXTENSION}`);
  return blob;
}

/** The current page as a PNG. Returns null (and saves nothing) for a blank page. */
export async function exportPagePng(
  engine: CanvasEngine,
  session: BoardSession,
  baseName: string,
): Promise<Blob | null> {
  const { currentIndex } = session.getState();
  const scene = session.allPageScenes()[currentIndex];
  if (!hasContent(scene)) return null;
  const blob = await engine.exportPng(scene, { scale: 2 });
  downloadBlob(blob, `${baseName} - ${currentIndex + 1}.png`);
  return blob;
}

/** All pages as one PDF (one A4 landscape page per board page). */
export async function exportBoardPdf(
  engine: CanvasEngine,
  session: BoardSession,
  baseName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const bytes = await exportPdf(
    session.allPageScenes(),
    (scene) => (hasContent(scene) ? engine.exportPng(scene, { scale: 2 }) : Promise.resolve(null)),
    { title: baseName, onProgress },
  );
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  downloadBlob(blob, `${baseName}.pdf`);
  return blob;
}
