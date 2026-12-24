export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}

export const EDGE_MARGIN = 12;

/**
 * Where the floating toolbar should go after the user works at `hand`: on the screen edge nearest
 * the hand (so it never covers the middle of the board), centred on the hand so short teachers and
 * young students can reach it, clamped inside the viewport. A row toolbar goes to the top or
 * bottom edge, a column one to the left or right edge.
 */
export function followPosition(hand: Point, toolbar: Size, viewport: Size): Point {
  if (toolbar.width > toolbar.height) {
    const top = hand.y < viewport.height / 2;
    const y = top ? EDGE_MARGIN : viewport.height - toolbar.height - EDGE_MARGIN;
    return clampPosition({ x: hand.x - toolbar.width / 2, y }, toolbar, viewport);
  }
  const left = hand.x < viewport.width / 2;
  const x = left ? EDGE_MARGIN : viewport.width - toolbar.width - EDGE_MARGIN;
  return clampPosition({ x, y: hand.y - toolbar.height / 2 }, toolbar, viewport);
}

export function clampPosition(p: Point, toolbar: Size, viewport: Size): Point {
  const maxX = Math.max(EDGE_MARGIN, viewport.width - toolbar.width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, viewport.height - toolbar.height - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(p.x, EDGE_MARGIN), maxX),
    y: Math.min(Math.max(p.y, EDGE_MARGIN), maxY),
  };
}
