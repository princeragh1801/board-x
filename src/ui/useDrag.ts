import { useRef } from 'react';

export interface DragDelta {
  dx: number;
  dy: number;
  x: number;
  y: number;
}

/**
 * Pointer-capture drag for handles (works with touch, pen and mouse). `onDrag` gets the movement
 * since the drag started plus the current pointer position.
 */
export function useDrag(onDrag: (d: DragDelta) => void, onStart?: () => void, onEnd?: () => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      onStart?.();
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!start.current || start.current.id !== e.pointerId) return;
      e.stopPropagation();
      onDrag({
        dx: e.clientX - start.current.x,
        dy: e.clientY - start.current.y,
        x: e.clientX,
        y: e.clientY,
      });
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!start.current || start.current.id !== e.pointerId) return;
      start.current = null;
      onEnd?.();
    },
    onPointerCancel: () => {
      start.current = null;
      onEnd?.();
    },
  };
}
