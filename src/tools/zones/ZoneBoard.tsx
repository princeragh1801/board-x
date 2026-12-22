import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { CanvasEngine, SceneItem } from '../../canvas/types';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import {
  addStroke,
  BLACK_INK,
  canUndo,
  clearZone,
  EMPTY_ZONE,
  ERASER_RADIUS,
  eraseAt,
  MAX_ZONES,
  minZoneCount,
  newStrokeId,
  PEN_PX,
  pxPerUnit,
  simplify,
  TEAM_COLORS,
  undo,
  ZONE_COUNTS,
  type Point,
  type Stroke,
  type ZoneCount,
  type ZoneInk,
} from './model';

type ZoneTool = 'team' | 'black' | 'eraser';

/** Draw a stroke; `unit` is screen px per zone unit (line widths stay in screen px). */
function drawStroke(
  ctx: CanvasRenderingContext2D,
  s: Pick<Stroke, 'color' | 'width' | 'points'>,
  unit: number,
) {
  const pts = s.points.map((p) => ({ x: p.x * unit, y: p.y * unit }));
  if (!pts.length) return;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = PEN_PX[s.width];
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, PEN_PX[s.width] / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

/** One team's area: its own canvas, pens, eraser, undo, clear and score. */
function Zone({
  index,
  ink,
  setInk,
  score,
  setScore,
  canvasRef,
}: {
  index: number;
  ink: ZoneInk;
  setInk: (update: (z: ZoneInk) => ZoneInk) => void;
  score: number;
  setScore: (n: number) => void;
  canvasRef: (el: HTMLCanvasElement | null) => void;
}) {
  const t = useT();
  const team = t('zones.team', { n: index + 1 });
  const color = TEAM_COLORS[index];
  const [tool, setTool] = useState<ZoneTool>('team');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Pointers drawing in this zone right now (several people can write at once)
  const live = useRef(new Map<number, { points: Point[]; group: string }>());

  useEffect(() => {
    const el = canvas.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The pen's ink, or null while erasing
  const penColor = tool === 'eraser' ? null : tool === 'team' ? color : BLACK_INK;
  const penStyle = (): Pick<Stroke, 'color' | 'width'> | null =>
    penColor ? { color: penColor, width: 2 } : null;

  const redraw = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const unit = pxPerUnit(size.w, size.h);
    for (const s of ink.strokes) drawStroke(ctx, s, unit);
    if (penColor) {
      for (const { points } of live.current.values()) {
        drawStroke(ctx, { color: penColor, width: 2, points }, unit);
      }
    }
  }, [ink, penColor, size]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(size.w * dpr);
    el.height = Math.round(size.h * dpr);
    redraw();
  }, [size, redraw]);

  useEffect(redraw, [redraw]);

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = canvas.current!.getBoundingClientRect();
    const unit = pxPerUnit(r.width, r.height);
    return { x: (e.clientX - r.left) / unit, y: (e.clientY - r.top) / unit };
  };

  const eraserRadius = () => {
    const r = canvas.current!.getBoundingClientRect();
    return ERASER_RADIUS / pxPerUnit(r.width, r.height);
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      // Keep this finger's stroke in this zone even if it slides over the next one
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone (or synthetic): the stroke still ends on pointerup/cancel.
    }
    const p = local(e);
    const group = `${e.pointerId}-${Date.now()}`;
    live.current.set(e.pointerId, { points: [p], group });
    if (tool === 'eraser') setInk((z) => eraseAt(z, p, eraserRadius(), group));
    else redraw();
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cur = live.current.get(e.pointerId);
    if (!cur) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const pts = (events.length ? events : [e]).map(local);
    if (tool === 'eraser') {
      const radius = eraserRadius();
      setInk((z) => pts.reduce((acc, p) => eraseAt(acc, p, radius, cur.group), z));
      return;
    }
    // Draw just the new segment now (fast), the full redraw happens when the stroke ends
    const ctx = canvas.current?.getContext('2d');
    const pen = penStyle();
    if (ctx && pen)
      drawStroke(
        ctx,
        { ...pen, points: [cur.points[cur.points.length - 1], ...pts] },
        pxPerUnit(size.w, size.h),
      );
    cur.points.push(...pts);
  };

  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cur = live.current.get(e.pointerId);
    if (!cur) return;
    live.current.delete(e.pointerId);
    const pen = penStyle();
    if (pen)
      setInk((z) => addStroke(z, { id: newStrokeId(), ...pen, points: simplify(cur.points) }));
  };

  const tools: { id: ZoneTool; label: string; swatch?: string; icon?: 'eraser' }[] = [
    { id: 'team', label: t('zones.teamPen', { team }), swatch: color },
    { id: 'black', label: t('zones.blackPen'), swatch: BLACK_INK },
    { id: 'eraser', label: t('tool.eraser'), icon: 'eraser' },
  ];

  return (
    <section
      className="bx-zone"
      style={{ ['--bx-zone' as string]: color }}
      aria-label={team}
      data-testid="zone"
      data-strokes={ink.strokes.length}
    >
      <header className="bx-zone__head">
        <h2 className="bx-zone__team">{team}</h2>
        <div className="bx-zone__score" role="group" aria-label={t('zones.score')}>
          <button
            className="bx-btn"
            onClick={() => setScore(Math.max(0, score - 1))}
            disabled={score === 0}
            aria-label={t('zones.removePoint', { team })}
          >
            <Icon name="minus" />
          </button>
          <output
            aria-live="polite"
            aria-label={t('zones.points', { team, n: score })}
            data-testid="zone-score"
          >
            {score}
          </output>
          <button
            className="bx-btn"
            onClick={() => setScore(score + 1)}
            aria-label={t('zones.addPoint', { team })}
          >
            <Icon name="plus" />
          </button>
        </div>
      </header>
      <canvas
        ref={(el) => {
          canvas.current = el;
          canvasRef(el);
        }}
        className={`bx-zone__canvas${tool === 'eraser' ? ' is-erasing' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        data-testid="zone-canvas"
      />
      <div
        className="bx-zone__tools bx-panel"
        role="toolbar"
        aria-label={t('zones.tools', { team })}
      >
        {tools.map((x) => (
          <button
            key={x.id}
            className="bx-btn bx-color"
            aria-pressed={tool === x.id}
            aria-label={x.label}
            title={x.label}
            onClick={() => setTool(x.id)}
          >
            {x.swatch ? (
              <span className="bx-color__dot" style={{ background: x.swatch }} aria-hidden="true" />
            ) : (
              <Icon name={x.icon!} />
            )}
          </button>
        ))}
        <button
          className="bx-btn"
          aria-label={t('tool.undo')}
          title={t('tool.undo')}
          disabled={!canUndo(ink)}
          onClick={() => setInk(undo)}
        >
          <Icon name="undo" />
        </button>
        <button
          className="bx-btn"
          aria-label={t('zones.clear', { team })}
          title={t('zones.clear', { team })}
          disabled={!ink.strokes.length}
          onClick={() => setInk(clearZone)}
        >
          <Icon name="trash" />
        </button>
      </div>
    </section>
  );
}

/**
 * Team zones over the board: 2–4 areas where teams write at the same time, each with its own
 * tools and score. Finishing puts every team's ink on the board page (one undo step).
 */
export function ZoneBoard({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [count, setCount] = useState<ZoneCount>(2);
  const [inks, setInks] = useState<ZoneInk[]>(() => Array(MAX_ZONES).fill(EMPTY_ZONE));
  const [scores, setScores] = useState<number[]>(() => Array(MAX_ZONES).fill(0));
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const fewest = minZoneCount(inks);

  const finish = () => {
    const items: SceneItem[] = [];
    inks.slice(0, count).forEach((z, i) => {
      const el = canvases.current[i];
      if (!el || !z.strokes.length) return;
      const r = el.getBoundingClientRect();
      const unit = pxPerUnit(r.width, r.height);
      for (const s of z.strokes) {
        items.push({
          kind: 'ink',
          color: s.color,
          width: s.width,
          points: s.points.map((p) =>
            engine.clientToScene(r.left + p.x * unit, r.top + p.y * unit),
          ),
        });
      }
    });
    if (items.length) engine.addItems(items);
    onClose();
  };

  return (
    <div className="bx-zones" data-count={count} data-testid="zones">
      <div className="bx-zones__top">
        <div className="bx-zones__bar bx-panel" role="toolbar" aria-label={t('tool.zones')}>
          <div className="bx-seg" role="radiogroup" aria-label={t('zones.count')}>
            {ZONE_COUNTS.map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={count === n}
                className={`bx-btn${count === n ? ' is-active' : ''}`}
                disabled={n < fewest}
                onClick={() => setCount(n)}
                aria-label={t('zones.countN', { n })}
                title={n < fewest ? t('zones.countLocked') : undefined}
              >
                {n}
              </button>
            ))}
          </div>
          <button className="bx-btn bx-btn--primary" onClick={finish} data-testid="zones-finish">
            <Icon name="check" />
            {t('zones.finish')}
          </button>
        </div>
      </div>
      <div className="bx-zones__grid">
        {inks.slice(0, count).map((ink, i) => (
          <Zone
            key={i}
            index={i}
            ink={ink}
            setInk={(update) => setInks((prev) => prev.map((z, j) => (j === i ? update(z) : z)))}
            score={scores[i]}
            setScore={(n) => setScores((prev) => prev.map((s, j) => (j === i ? n : s)))}
            canvasRef={(el) => (canvases.current[i] = el)}
          />
        ))}
      </div>
    </div>
  );
}
