export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}

const GAP = 14;
const MARGIN = 8;

const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Where the options bar goes (its top-left corner, in screen pixels). For a selection: centred
 * just above it, or just below when there is no room above, so it never covers what is selected.
 * For a tool: beside the main toolbar, level with its top, on the side facing the board.
 */
export function placeOptions(
  bar: Size,
  view: Size,
  where: { selection: Box } | { toolbar: Box },
): { x: number; y: number } {
  const maxX = view.width - bar.width - MARGIN;
  const maxY = view.height - bar.height - MARGIN;
  if ('selection' in where) {
    const s = where.selection;
    const x = clamp((s.left + s.right) / 2 - bar.width / 2, MARGIN, maxX);
    const above = s.top - GAP - bar.height;
    const below = s.bottom + GAP;
    const y = above >= MARGIN ? above : below <= maxY ? below : MARGIN;
    return { x, y };
  }
  const tb = where.toolbar;
  const onLeft = (tb.left + tb.right) / 2 < view.width / 2;
  const x = onLeft ? tb.right + 10 : tb.left - 10 - bar.width;
  return { x: clamp(x, MARGIN, maxX), y: clamp(tb.top, MARGIN, maxY) };
}
