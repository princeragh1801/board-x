import { useEffect } from 'react';
import type { CanvasEngine, ToolId } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';

/** Single-key tool shortcuts (shown in tooltips and announced via aria-keyshortcuts). */
export const TOOL_KEYS: Record<string, ToolId> = {
  p: 'pen',
  h: 'highlighter',
  e: 'eraser',
  t: 'text',
  v: 'select',
  r: 'rectangle',
  o: 'ellipse',
  d: 'diamond',
  a: 'arrow',
  l: 'line',
  k: 'laser',
};

export function shortcutFor(tool: string): string | undefined {
  return Object.entries(TOOL_KEYS)
    .find(([, id]) => id === tool)?.[0]
    .toUpperCase();
}

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    el.isContentEditable ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    (el.tagName === 'INPUT' &&
      !['button', 'checkbox', 'radio'].includes((el as HTMLInputElement).type))
  );
}

/**
 * Keyboard control for USB keyboards in the room: letter keys pick tools, Page Up / Page Down
 * change page ("/" for the tool search lives in the toolbar). Ignored while typing, and when
 * Ctrl/⌘/Alt is held (undo and redo have their own shortcuts).
 */
export function useToolShortcuts(engine: CanvasEngine | null, session: BoardSession | null) {
  useEffect(() => {
    if (!engine || !session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
      let handled = true;
      const tool = TOOL_KEYS[e.key.toLowerCase()];
      if (tool && !e.shiftKey) engine.setTool(tool, { immediate: true });
      else if (e.key === 'PageDown') session.nextPage();
      else if (e.key === 'PageUp') session.previousPage();
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Capture phase: the canvas has its own single-key shortcuts that would disagree with ours.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [engine, session]);
}
