import { useRef, useState } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';

/**
 * Darkens the board except a circle. Drag the circle's move handle to aim it, the edge handle to
 * resize it. You can keep writing inside the light.
 */
export function Spotlight({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [c, setC] = useState(() => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 }));
  const [r, setR] = useState(() => Math.round(Math.min(window.innerWidth, window.innerHeight) / 5));
  const origin = useRef({ c, r });
  const move = useDrag(
    ({ dx, dy }) => setC({ x: origin.current.c.x + dx, y: origin.current.c.y + dy }),
    () => (origin.current = { c, r }),
  );
  const resize = useDrag(
    ({ x, y }) => setR(Math.max(50, Math.hypot(x - origin.current.c.x, y - origin.current.c.y))),
    () => (origin.current = { c, r }),
  );
  const handle = (angle: number) => ({
    left: c.x + Math.cos(angle) * r - 24,
    top: c.y + Math.sin(angle) * r - 24,
  });

  return (
    <div
      className="bx-spotlight"
      data-testid="spotlight"
      role="region"
      aria-label={t('tool.spotlight')}
    >
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id="bx-spot-mask">
            <rect width="100%" height="100%" fill="white" />
            <circle cx={c.x} cy={c.y} r={r} fill="black" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,0.78)" mask="url(#bx-spot-mask)" />
      </svg>
      <button
        className="bx-btn bx-overlay-close"
        onClick={onClose}
        aria-label={t('annotate.close', { tool: t('tool.spotlight') })}
      >
        <Icon name="close" />
      </button>
      <button
        className="bx-btn bx-handle"
        style={handle(Math.PI * 0.75)}
        aria-label={t('annotate.move')}
        data-testid="spotlight-move"
        {...move}
      >
        <Icon name="hand" />
      </button>
      <button
        className="bx-btn bx-handle"
        style={handle(Math.PI * 0.25)}
        aria-label={t('annotate.resize')}
        data-testid="spotlight-resize"
        {...resize}
      >
        <Icon name="resize" />
      </button>
      <span className="bx-sr-only" data-testid="spotlight-state">
        {Math.round(c.x)},{Math.round(c.y)},{Math.round(r)}
      </span>
    </div>
  );
}
