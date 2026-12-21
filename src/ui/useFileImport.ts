import { useCallback, useEffect, useRef, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';
import { importFiles, type ImportProgress, type ImportResult } from '../tools/import/importFiles';

export const IMPORT_ACCEPT =
  'application/pdf,.pdf,image/*,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.boardx';

export interface FileImportState {
  dragging: boolean;
  progress: ImportProgress | null;
  result: ImportResult | null;
}

/**
 * File import: a hidden file picker (`openPicker`) and drag-and-drop of PDFs and pictures onto the
 * board (taking precedence over the canvas engine's own drop handling).
 */
export function useFileImport(engine: CanvasEngine | null, session: BoardSession | null) {
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const run = useCallback(
    async (files: File[]) => {
      if (!engine || !session || !files.length) return;
      setResult(null);
      setProgress({ fileName: files[0].name, done: 0, total: 0 });
      try {
        setResult(await importFiles(files, { engine, session, onProgress: setProgress }));
      } finally {
        setProgress(null);
      }
    },
    [engine, session],
  );

  useEffect(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = IMPORT_ACCEPT;
    input.multiple = true;
    input.style.display = 'none';
    input.dataset.testid = 'file-input';
    input.addEventListener('change', () => {
      void run(Array.from(input.files ?? []));
      input.value = '';
    });
    document.body.appendChild(input);
    inputRef.current = input;
    return () => input.remove();
  }, [run]);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      setDragging(false);
      void run(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener('dragenter', onEnter, true);
    window.addEventListener('dragleave', onLeave, true);
    window.addEventListener('dragover', onOver, true);
    window.addEventListener('drop', onDrop, true);
    return () => {
      window.removeEventListener('dragenter', onEnter, true);
      window.removeEventListener('dragleave', onLeave, true);
      window.removeEventListener('dragover', onOver, true);
      window.removeEventListener('drop', onDrop, true);
    };
  }, [run]);

  useEffect(() => {
    if (!result) return;
    const id = setTimeout(() => setResult(null), 5000);
    return () => clearTimeout(id);
  }, [result]);

  return {
    dragging,
    progress,
    result,
    openPicker: () => inputRef.current?.click(),
    importFiles: run,
  };
}
