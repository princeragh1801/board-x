import type { CanvasEngine, ToolId } from '../../canvas/types';
import type { BoardSession } from '../BoardSession';
import {
  GestureRecognizer,
  type GestureAction,
  type GestureOptions,
  type PointerKind,
  type PointerSample,
} from './GestureRecognizer';

/** Tools that put ink or shapes on the board: a finger hands these over to "select". */
const DRAWING_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  'pen',
  'highlighter',
  'eraser',
  'rectangle',
  'ellipse',
  'diamond',
  'arrow',
  'line',
  'laser',
]);

export interface GestureCallbacks {
  onLongPress?: (x: number, y: number) => void;
  /** Visual feedback for the palm eraser (null when it ends) */
  onPalm?: (p: { x: number; y: number; radius: number } | null) => void;
  /** Visual feedback for a recognised gesture */
  onRecognised?: (what: 'swipe-next' | 'swipe-previous' | 'pen' | 'highlighter') => void;
}

function toSample(e: PointerEvent): PointerSample {
  const kind: PointerKind =
    e.pointerType === 'pen' || e.pointerType === 'touch' ? e.pointerType : 'mouse';
  return {
    id: e.pointerId,
    kind,
    x: e.clientX,
    y: e.clientY,
    width: e.width || 0,
    height: e.height || 0,
    t: e.timeStamp || performance.now(),
  };
}

/**
 * Listen for gestures on the board's input element (capture phase, so gestures can keep events
 * away from the canvas engine). Returns a function that detaches everything.
 */
export function attachGestures(
  el: HTMLElement,
  engine: CanvasEngine,
  session: BoardSession,
  callbacks: GestureCallbacks = {},
  opts: Partial<GestureOptions> = {},
): () => void {
  let handedOverTool: ToolId | null = null;
  let lastLongPressAt = -Infinity;
  /** Element ids when each pen/touch pointer went down, to find dots a gesture drew by accident */
  const idsAtDown = new Map<number, string[]>();
  let lastPenIds: string[] | null = null;
  let prevPenIds: string[] | null = null;
  let cleanupOnUp: { pointerId: number; ids: string[] } | null = null;

  const discardNewSince = (before: string[]) => {
    // Let the engine finish the stroke this pointer-up ended, then remove what it added.
    setTimeout(() => {
      const known = new Set(before);
      session.discardElements(engine.elementIds().filter((id) => !known.has(id)));
    }, 0);
  };

  const handle = (a: GestureAction) => {
    switch (a.type) {
      case 'fingerDown': {
        const tool = engine.getTool();
        if (DRAWING_TOOLS.has(tool)) {
          handedOverTool = tool;
          engine.setTool('select', { immediate: true });
        }
        break;
      }
      case 'penDown':
        if (handedOverTool) {
          engine.setTool(handedOverTool, { immediate: true });
          handedOverTool = null;
        }
        break;
      case 'palmStart':
        engine.beginBatch();
        engine.eraseAt(a.x, a.y, a.radius);
        callbacks.onPalm?.({ x: a.x, y: a.y, radius: a.radius });
        break;
      case 'palmMove':
        engine.eraseAt(a.x, a.y, a.radius);
        callbacks.onPalm?.({ x: a.x, y: a.y, radius: a.radius });
        break;
      case 'palmEnd':
        engine.endBatch();
        callbacks.onPalm?.(null);
        break;
      case 'longPress': {
        lastLongPressAt = performance.now();
        const ids = idsAtDown.get(a.pointerId);
        if (ids) cleanupOnUp = { pointerId: a.pointerId, ids };
        callbacks.onLongPress?.(a.x, a.y);
        break;
      }
      case 'penDoubleTap': {
        if (prevPenIds) discardNewSince(prevPenIds);
        const next = engine.getTool() === 'pen' ? 'highlighter' : 'pen';
        engine.setTool(next);
        callbacks.onRecognised?.(next);
        break;
      }
      case 'swipe':
        if (a.direction === 'next') session.nextPage();
        else session.previousPage();
        callbacks.onRecognised?.(a.direction === 'next' ? 'swipe-next' : 'swipe-previous');
        break;
      case 'penSeen':
        break;
    }
  };

  const recognizer = new GestureRecognizer(handle, opts);

  const apply = (e: PointerEvent, block: boolean) => {
    if (!block) return;
    e.stopPropagation();
    e.preventDefault();
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'pen' || e.pointerType === 'touch') {
      const ids = engine.elementIds();
      idsAtDown.set(e.pointerId, ids);
      if (e.pointerType === 'pen') {
        prevPenIds = lastPenIds;
        lastPenIds = ids;
      }
    }
    apply(e, recognizer.down(toSample(e)).block);
  };
  const onMove = (e: PointerEvent) => apply(e, recognizer.move(toSample(e)).block);
  const onUp = (e: PointerEvent) => {
    apply(e, recognizer.up(toSample(e)).block);
    if (cleanupOnUp?.pointerId === e.pointerId) {
      discardNewSince(cleanupOnUp.ids);
      cleanupOnUp = null;
    }
    idsAtDown.delete(e.pointerId);
  };
  const onCancel = (e: PointerEvent) => {
    apply(e, recognizer.cancel(e.pointerId).block);
    idsAtDown.delete(e.pointerId);
  };
  // Right-click, and the OS press-and-hold for pens and touch, arrive as contextmenu.
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (performance.now() - lastLongPressAt < 1000) return;
    lastLongPressAt = performance.now();
    callbacks.onLongPress?.(e.clientX, e.clientY);
  };

  el.addEventListener('pointerdown', onDown, true);
  el.addEventListener('pointermove', onMove, true);
  el.addEventListener('pointerup', onUp, true);
  el.addEventListener('pointercancel', onCancel, true);
  el.addEventListener('contextmenu', onContextMenu, true);
  return () => {
    recognizer.dispose();
    el.removeEventListener('pointerdown', onDown, true);
    el.removeEventListener('pointermove', onMove, true);
    el.removeEventListener('pointerup', onUp, true);
    el.removeEventListener('pointercancel', onCancel, true);
    el.removeEventListener('contextmenu', onContextMenu, true);
  };
}
