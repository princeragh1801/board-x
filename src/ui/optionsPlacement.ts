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

/** Space between the panel and the screen edge or the toolbar */
const GAP = 12;

/**
 * Where the options panel goes: on the left edge of the screen, under the main toolbar (or above
 * it when the toolbar was moved to the lower half), never covering it, as tall as the room allows
 * (it scrolls beyond that). `top` or `bottom` is set, in pixels from that screen edge.
 */
export function placePanel(
  view: Size,
  toolbar: Box | null,
): { left: number; top: number | null; bottom: number | null; maxHeight: number } {
  const left = GAP;
  if (!toolbar) return { left, top: GAP, bottom: null, maxHeight: view.height - 2 * GAP };
  const lowerHalf = (toolbar.top + toolbar.bottom) / 2 > view.height / 2;
  if (lowerHalf) {
    const bottom = view.height - toolbar.top + GAP;
    return { left, top: null, bottom, maxHeight: Math.max(0, toolbar.top - 2 * GAP) };
  }
  const top = toolbar.bottom + GAP;
  return { left, top, bottom: null, maxHeight: Math.max(0, view.height - top - GAP) };
}
