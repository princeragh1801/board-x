import type { CanvasEngine, Rect } from '../../canvas/types';
import { t } from '../../i18n';

export const REVEAL_ROLE = 'reveal-card';
export const REVEAL_COLOR = '#364fc7';

/** Where a reveal card goes: over the selection (with a margin) or in the middle of the view. */
export function revealCardRect(selection: Rect | null, view: Rect): Rect {
  if (selection) {
    const pad = 12;
    return {
      x: selection.x - pad,
      y: selection.y - pad,
      width: selection.width + pad * 2,
      height: selection.height + pad * 2,
    };
  }
  const width = view.width * 0.4;
  const height = view.height * 0.3;
  return {
    x: view.x + (view.width - width) / 2,
    y: view.y + (view.height - height) / 2,
    width,
    height,
  };
}

/**
 * Put a card on the board that hides what's under it (the selection, if any). It's a normal
 * object on the page: drag it away to reveal, Undo to put it back.
 */
export function insertRevealCard(engine: CanvasEngine): string[] {
  const rect = revealCardRect(engine.getSelectionBounds(), engine.getViewportRect());
  const ids = engine.addItems([
    {
      kind: 'rect',
      rect,
      backgroundColor: REVEAL_COLOR,
      strokeColor: '#283b8f',
      label: t('annotate.revealLabel'),
      labelColor: '#ffffff',
      role: REVEAL_ROLE,
    },
  ]);
  engine.select(ids.slice(0, 1));
  return ids;
}
