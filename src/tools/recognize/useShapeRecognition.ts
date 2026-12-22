import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import type { BoardSession } from '../../board/BoardSession';
import { recognizeShape, type ShapeKind } from './shapes';

export const SMART_SHAPES_KEY = 'boardx.smartShapes';

export function readSmartShapes(): boolean {
  try {
    return localStorage.getItem(SMART_SHAPES_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSmartShapes(on: boolean): void {
  try {
    localStorage.setItem(SMART_SHAPES_KEY, on ? '1' : '0');
  } catch {
    // Remembering the setting is optional
  }
}

/** A pen stroke this thick (1, 2 or 4) looks about as heavy as a shape outline this thick. */
export const shapeWidth = (inkWidth: number) => inkWidth * 2;

export interface ShapeNotice {
  kind: ShapeKind;
  key: number;
}

/**
 * While smart shapes are on, each new pen stroke that looks like a shape is replaced by the clean
 * shape, as its own undo step (so one undo brings the drawing back). Handwriting, scribbles and
 * anything unclear stay as they are.
 */
export function useShapeRecognition(
  engine: CanvasEngine | null,
  session: BoardSession | null,
  on: boolean,
): ShapeNotice | null {
  const [notice, setNotice] = useState<ShapeNotice | null>(null);
  useEffect(() => {
    if (!engine || !session || !on) return;
    // Every element ever seen on this page: a stroke brought back by undo isn't new
    let page = session.currentPageId;
    let known = new Set(engine.elementIds());
    const offSession = session.subscribe(() => {
      if (session.currentPageId === page) return;
      page = session.currentPageId;
      known = new Set(engine.elementIds());
    });
    const offScene = engine.onSceneChange((_scene, info) => {
      if (!info.settled) return;
      const fresh = engine.elementIds().filter((id) => !known.has(id));
      fresh.forEach((id) => known.add(id));
      // One new stroke drawn with the pen (not an insert of many items, or another tool)
      if (fresh.length !== 1 || engine.getTool() !== 'pen') return;
      const [stroke] = engine.inkStrokes(fresh);
      if (!stroke) return;
      const shape = recognizeShape(stroke.points, stroke.color, shapeWidth(stroke.width));
      if (!shape) return;
      engine.replaceElements([stroke.id], [shape.item]).forEach((id) => known.add(id));
      setNotice({ kind: shape.kind, key: Date.now() });
    });
    return () => {
      offSession();
      offScene();
    };
  }, [engine, session, on]);
  return notice;
}
