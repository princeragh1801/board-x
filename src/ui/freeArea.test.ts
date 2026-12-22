import { describe, expect, it } from 'vitest';
import { largestFreeBox } from './freeArea';

const screen = { left: 0, top: 0, right: 1280, bottom: 720 };

describe('largestFreeBox', () => {
  it('keeps clear of a toolbar on the left and the page bar at the bottom', () => {
    const toolbar = { left: 12, top: 100, right: 70, bottom: 710 };
    const pageBar = { left: 504, top: 646, right: 776, bottom: 704 };
    expect(largestFreeBox(screen, [toolbar, pageBar])).toEqual({
      left: 86,
      top: 0,
      right: 1280,
      bottom: 630,
    });
  });

  it('cuts the right side when the toolbar has been moved there', () => {
    const toolbar = { left: 1200, top: 50, right: 1260, bottom: 600 };
    expect(largestFreeBox(screen, [toolbar]).right).toBe(1184);
  });

  it('ignores controls outside the screen', () => {
    expect(largestFreeBox(screen, [{ left: 2000, top: 0, right: 2100, bottom: 50 }])).toEqual(
      screen,
    );
  });
});
