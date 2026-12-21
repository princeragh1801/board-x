import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';
import { attachGestures } from '../board/gestures/attachGestures';

export interface GestureUiState {
  menu: { x: number; y: number } | null;
  palm: { x: number; y: number; radius: number } | null;
  toast: { what: string; key: number } | null;
}

/** Connects board gestures to React state for the context menu and visual feedback. */
export function useGestures(engine: CanvasEngine | null, session: BoardSession | null) {
  const [menu, setMenu] = useState<GestureUiState['menu']>(null);
  const [palm, setPalm] = useState<GestureUiState['palm']>(null);
  const [toast, setToast] = useState<GestureUiState['toast']>(null);

  useEffect(() => {
    const el = engine?.getInputElement();
    if (!engine || !session || !el) return;
    return attachGestures(el, engine, session, {
      onLongPress: (x, y) => setMenu({ x, y }),
      onPalm: setPalm,
      onRecognised: (what) => setToast({ what, key: Date.now() }),
    });
  }, [engine, session]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 900);
    return () => clearTimeout(id);
  }, [toast]);

  return { menu, closeMenu: () => setMenu(null), palm, toast };
}
