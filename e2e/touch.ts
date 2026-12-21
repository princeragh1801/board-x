import type { CDPSession, Page } from '@playwright/test';

/** Multi-touch and pen input through the Chrome DevTools Protocol. */
export interface TouchPoint {
  x: number;
  y: number;
  id: number;
  /** Contact radius in px (palm ≈ 40) */
  radius?: number;
}

export async function cdp(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}

export async function touch(
  client: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  points: TouchPoint[],
) {
  await client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p) => ({
      x: p.x,
      y: p.y,
      id: p.id,
      radiusX: p.radius ?? 5,
      radiusY: p.radius ?? 5,
      force: 1,
    })),
  });
}

/** Move a set of fingers from their start points by (dx, dy) in steps. */
export async function touchDrag(
  client: CDPSession,
  start: TouchPoint[],
  dx: number,
  dy: number,
  steps = 8,
) {
  await touch(client, 'touchStart', start);
  for (let i = 1; i <= steps; i++) {
    await touch(
      client,
      'touchMove',
      start.map((p) => ({ ...p, x: p.x + (dx * i) / steps, y: p.y + (dy * i) / steps })),
    );
  }
  await touch(client, 'touchEnd', []);
}

export async function pen(
  client: CDPSession,
  type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
  x: number,
  y: number,
) {
  await client.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: 'left',
    buttons: type === 'mouseReleased' ? 0 : 1,
    clickCount: 1,
    pointerType: 'pen',
    force: type === 'mouseReleased' ? 0 : 0.5,
  });
}

export async function penStroke(client: CDPSession, x: number, y: number, dx = 120, dy = 40) {
  await pen(client, 'mousePressed', x, y);
  for (let i = 1; i <= 8; i++) await pen(client, 'mouseMoved', x + (dx * i) / 8, y + (dy * i) / 8);
  await pen(client, 'mouseReleased', x + dx, y + dy);
}
