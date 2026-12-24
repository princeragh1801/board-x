import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';
import { Choice, OverlayBar, loadChoice, saveChoice } from './OverlayBar';

const KEY = 'boardx.spotlight';
export const SPOT_SHAPES = ['circle', 'rect'] as const;
export const SPOT_DIMS = ['medium', 'light', 'dark'] as const;
type Shape = (typeof SPOT_SHAPES)[number];
type Dim = (typeof SPOT_DIMS)[number];
/** How dark the rest of the board gets */
export const DIM_ALPHA: Record<Dim, number> = { light: 0.55, medium: 0.78, dark: 0.94 };
const DIM_ORDER: readonly Dim[] = ['light', 'medium', 'dark'];

const MIN_R = 50;
const MIN_W = 60;
const MIN_H = 30;
const STEP = 20;

/**
 * Darkens the board except a circle or a rectangle (a strip for one line of text). Drag the move
 * handle to aim it and the edge handle to resize it; both also work with the arrow keys. You can
 * keep writing inside the light.
 */
export function Spotlight({ onClose }: { onClose: () => void }) {
  const t = useT();
  const mask = 'bx-spot-' + useId().replace(/[^\w-]/g, '');
  const [shape, setShape] = useState<Shape>(() => loadChoice(KEY, 'shape', SPOT_SHAPES));
  const [dim, setDim] = useState<Dim>(() => loadChoice(KEY, 'dim', SPOT_DIMS));
  const [c, setC] = useState(() => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 }));
  const [r, setR] = useState(() => Math.round(Math.min(window.innerWidth, window.innerHeight) / 5));
  const [half, setHalf] = useState(() => ({
    w: Math.round(window.innerWidth * 0.3),
    h: Math.round(window.innerHeight * 0.07),
  }));
  const origin = useRef({ c, r, half });
  const remember = () => (origin.current = { c, r, half });

  const move = useDrag(
    ({ dx, dy }) => setC({ x: origin.current.c.x + dx, y: origin.current.c.y + dy }),
    remember,
  );
  const resize = useDrag(({ x, y }) => {
    const o = origin.current.c;
    if (shape === 'circle') setR(Math.max(MIN_R, Math.hypot(x - o.x, y - o.y)));
    else setHalf({ w: Math.max(MIN_W, Math.abs(x - o.x)), h: Math.max(MIN_H, Math.abs(y - o.y)) });
  }, remember);

  const keyMove = (e: KeyboardEvent) => {
    const step = e.shiftKey ? STEP * 4 : STEP;
    const d = arrow(e.key);
    if (!d) return;
    e.preventDefault();
    setC((p) => ({
      x: Math.min(window.innerWidth, Math.max(0, p.x + d.x * step)),
      y: Math.min(window.innerHeight, Math.max(0, p.y + d.y * step)),
    }));
  };
  const keyResize = (e: KeyboardEvent) => {
    const d = arrow(e.key);
    if (!d) return;
    e.preventDefault();
    if (shape === 'circle') setR((v) => Math.max(MIN_R, v + (d.x - d.y) * STEP));
    else
      setHalf((v) => ({
        w: Math.max(MIN_W, v.w + d.x * STEP),
        h: Math.max(MIN_H, v.h - d.y * STEP),
      }));
  };

  const rx = shape === 'circle' ? r : half.w;
  const ry = shape === 'circle' ? r : half.h;
  const at = (x: number, y: number) => ({ left: x - 24, top: y - 24 });
  const moveAt =
    shape === 'circle'
      ? at(c.x + Math.cos(Math.PI * 0.75) * r, c.y + Math.sin(Math.PI * 0.75) * r)
      : at(c.x - rx, c.y + ry);
  const resizeAt =
    shape === 'circle'
      ? at(c.x + Math.cos(Math.PI * 0.25) * r, c.y + Math.sin(Math.PI * 0.25) * r)
      : at(c.x + rx, c.y + ry);

  const pickShape = (s: Shape) => {
    setShape(s);
    saveChoice(KEY, 'shape', s);
  };
  const pickDim = (d: Dim) => {
    setDim(d);
    saveChoice(KEY, 'dim', d);
  };

  return (
    <div
      className="bx-spotlight"
      data-testid="spotlight"
      data-shape={shape}
      data-dim={dim}
      role="region"
      aria-label={t('tool.spotlight')}
    >
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id={mask}>
            <rect width="100%" height="100%" fill="white" />
            {shape === 'circle' ? (
              <circle cx={c.x} cy={c.y} r={r} fill="black" />
            ) : (
              <rect x={c.x - rx} y={c.y - ry} width={rx * 2} height={ry * 2} rx={12} fill="black" />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill={`rgba(0,0,0,${DIM_ALPHA[dim]})`}
          mask={`url(#${mask})`}
        />
      </svg>
      <button
        className="bx-btn bx-handle"
        style={moveAt}
        aria-label={t('annotate.move')}
        data-testid="spotlight-move"
        onKeyDown={keyMove}
        {...move}
      >
        <Icon name="hand" />
      </button>
      <button
        className="bx-btn bx-handle"
        style={resizeAt}
        aria-label={t('annotate.resize')}
        data-testid="spotlight-resize"
        onKeyDown={keyResize}
        {...resize}
      >
        <Icon name="resize" />
      </button>
      <OverlayBar tool={t('tool.spotlight')} onClose={onClose}>
        <Choice
          label={t('annotate.shape.circle')}
          pressed={shape === 'circle'}
          onClick={() => pickShape('circle')}
        >
          <Icon name="ellipse" />
        </Choice>
        <Choice
          label={t('annotate.shape.rect')}
          pressed={shape === 'rect'}
          onClick={() => pickShape('rect')}
        >
          <Icon name="rectangle" />
        </Choice>
        {DIM_ORDER.map((d) => (
          <Choice
            key={d}
            label={t(`annotate.dim.${d}`)}
            pressed={dim === d}
            onClick={() => pickDim(d)}
          >
            <span
              className="bx-overlay-bar__dim"
              style={{ background: `rgba(0,0,0,${DIM_ALPHA[d]})` }}
              aria-hidden="true"
            />
          </Choice>
        ))}
      </OverlayBar>
      <span className="bx-sr-only" data-testid="spotlight-state">
        {shape === 'circle'
          ? `${Math.round(c.x)},${Math.round(c.y)},${Math.round(r)}`
          : `${Math.round(c.x)},${Math.round(c.y)},${Math.round(rx)},${Math.round(ry)}`}
      </span>
    </div>
  );
}

function arrow(key: string): { x: number; y: number } | null {
  return (
    {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    }[key] ?? null
  );
}
