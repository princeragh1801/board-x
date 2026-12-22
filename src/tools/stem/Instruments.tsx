import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import {
  angleDelta,
  angleOf,
  arcPoints,
  distance,
  oneDecimal,
  projectOnRulerEdge,
  PROTRACTOR_RADIUS,
  PX_PER_CM,
  RULER_CM,
  RULER_LENGTH,
  RULER_WIDTH,
  snapAngle,
  toLocal,
  toScreen,
  type Pt,
} from './geometry';

export type InstrumentId = 'ruler' | 'protractor' | 'compass';

/** Put a stroke (screen points) on the board in the current pen colour and size. */
function drawInk(engine: CanvasEngine, points: Pt[]) {
  const { color, width } = engine.getInkStyle();
  engine.addItems([
    { kind: 'ink', color, width, points: points.map((p) => engine.clientToScene(p.x, p.y)) },
  ]);
}

function capture(e: ReactPointerEvent) {
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    // Synthetic or finished pointer: dragging still works while it stays over the handle.
  }
}

const client = (e: { clientX: number; clientY: number }): Pt => ({ x: e.clientX, y: e.clientY });

/** Drag to move (the whole instrument follows the pointer). */
function useMove(centre: Pt, setCentre: (p: Pt) => void) {
  const from = useRef<{ start: Pt; centre: Pt } | null>(null);
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      // The body itself, or a part marked as grabbable (e.g. the protractor's half disc)
      const grab =
        e.target === e.currentTarget ||
        (e.target as Element).classList?.contains('bx-instrument__grab');
      if (!grab) return;
      capture(e);
      from.current = { start: client(e), centre };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const f = from.current;
      if (f)
        setCentre({ x: f.centre.x + e.clientX - f.start.x, y: f.centre.y + e.clientY - f.start.y });
    },
    onPointerUp: () => (from.current = null),
    onPointerCancel: () => (from.current = null),
  };
}

/**
 * A knob that turns the instrument when dragged (snapping to 15° steps nearby) and turns it by
 * 15° when tapped or pressed with the keyboard.
 */
function RotateKnob({
  centre,
  angle,
  setAngle,
}: {
  centre: Pt;
  angle: number;
  setAngle: (a: number) => void;
}) {
  const t = useT();
  const drag = useRef<{ pointer: number; base: number; moved: boolean } | null>(null);
  return (
    <button
      className="bx-btn bx-instrument__knob"
      aria-label={t('stem.rotate')}
      title={t('stem.rotate')}
      onPointerDown={(e) => {
        capture(e);
        drag.current = { pointer: angleOf(centre, client(e)), base: angle, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const delta = angleDelta(d.pointer, angleOf(centre, client(e)));
        if (Math.abs(delta) > 1) d.moved = true;
        if (d.moved) setAngle(snapAngle(d.base + delta));
      }}
      onPointerUp={() => setTimeout(() => (drag.current = null))}
      onClick={() => {
        if (drag.current?.moved) return;
        setAngle((Math.round(angle / 15) * 15 + 15) % 360);
      }}
    >
      <Icon name="restore" />
    </button>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <button
      className="bx-btn"
      onClick={onClose}
      aria-label={t('stem.closeTool')}
      title={t('stem.closeTool')}
    >
      <Icon name="close" />
    </button>
  );
}

/** Full-screen layer for the line being drawn (never catches the pointer). */
function Preview({ children }: { children: ReactNode }) {
  return (
    <svg className="bx-instrument__preview" aria-hidden="true">
      {children}
    </svg>
  );
}

function initialCentre(dy = 0): Pt {
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 + dy };
}

/** A 20 cm ruler. Draw along its top edge for a straight line; drag the body to move it. */
export function Ruler({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [centre, setCentre] = useState(() => initialCentre());
  const [angle, setAngle] = useState(0);
  const [line, setLine] = useState<{ a: Pt; b: Pt } | null>(null);
  const move = useMove(centre, setCentre);
  const ticks = Array.from({ length: RULER_CM * 10 + 1 }, (_, mm) => mm);
  const lengthCm = line ? distance(line.a, line.b) / PX_PER_CM : 0;

  return (
    <>
      {line && (
        <Preview>
          <line
            x1={line.a.x}
            y1={line.a.y}
            x2={line.b.x}
            y2={line.b.y}
            className="bx-instrument__ink"
          />
        </Preview>
      )}
      <div
        className="bx-instrument bx-ruler"
        role="group"
        aria-label={t('stem.ruler')}
        data-testid="ruler"
        data-angle={angle}
        style={{
          left: centre.x - RULER_LENGTH / 2,
          top: centre.y - RULER_WIDTH / 2,
          width: RULER_LENGTH,
          height: RULER_WIDTH,
          transform: `rotate(${angle}deg)`,
        }}
        {...move}
      >
        <svg
          className="bx-ruler__scale"
          width={RULER_LENGTH}
          height={RULER_WIDTH}
          aria-hidden="true"
        >
          {ticks.map((mm) => {
            const x = Math.min(RULER_LENGTH - 0.5, Math.max(0.5, (mm / 10) * PX_PER_CM));
            const h = mm % 10 === 0 ? 20 : mm % 5 === 0 ? 14 : 8;
            return <line key={mm} x1={x} x2={x} y1={0} y2={h} />;
          })}
          {Array.from({ length: RULER_CM + 1 }, (_, cm) => (
            <text key={cm} x={Math.max(6, Math.min(RULER_LENGTH - 6, cm * PX_PER_CM))} y={34}>
              {cm}
            </text>
          ))}
        </svg>
        {/* The drawing edge: a pen here draws a straight line along the ruler */}
        <div
          className="bx-ruler__edge"
          data-testid="ruler-edge"
          onPointerDown={(e) => {
            capture(e);
            const a = projectOnRulerEdge(client(e), centre, angle);
            setLine({ a, b: a });
          }}
          onPointerMove={(e) =>
            line && setLine({ a: line.a, b: projectOnRulerEdge(client(e), centre, angle) })
          }
          onPointerUp={() => {
            if (line && distance(line.a, line.b) > 3) drawInk(engine, [line.a, line.b]);
            setLine(null);
          }}
          onPointerCancel={() => setLine(null)}
        />
        <div className="bx-instrument__bar">
          <CloseButton onClose={onClose} />
          <span className="bx-instrument__readout" aria-live="polite">
            {line
              ? t('stem.cm', { n: oneDecimal(lengthCm) })
              : `${Math.round(((angle % 360) + 360) % 360)}°`}
          </span>
          <RotateKnob centre={centre} angle={angle} setAngle={setAngle} />
        </div>
      </div>
    </>
  );
}

/** A protractor: turn its arm to measure or draw an angle. */
export function Protractor({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const R = PROTRACTOR_RADIUS;
  const [centre, setCentre] = useState(() => initialCentre(R / 2));
  const [angle, setAngle] = useState(0);
  const [arm, setArm] = useState(60);
  const dragging = useRef(false);
  const move = useMove(centre, setCentre);
  // Local frame: origin at the middle of the straight edge, degrees counted anticlockwise
  const dir = (deg: number, r: number) => ({
    x: r * Math.cos((-deg * Math.PI) / 180),
    y: r * Math.sin((-deg * Math.PI) / 180),
  });
  const local = (p: Pt) => ({ x: p.x + R, y: p.y + R });
  const armEnd = local(dir(arm, R - 8));
  const armHandle = local(dir(arm, R - 26));

  const drawAngle = () => {
    const at = (p: Pt) => toScreen(p, centre, angle);
    drawInk(engine, [at({ x: 0, y: 0 }), at(dir(0, R))]);
    drawInk(engine, [at({ x: 0, y: 0 }), at(dir(arm, R))]);
    // A small arc marking the angle
    const n = Math.max(2, Math.ceil(arm / 3));
    if (arm > 0)
      drawInk(
        engine,
        Array.from({ length: n }, (_, i) => at(dir((arm * i) / (n - 1), 36))),
      );
  };

  return (
    <div
      className="bx-instrument bx-protractor"
      role="group"
      aria-label={t('stem.protractor')}
      data-testid="protractor"
      data-arm={arm}
      style={{
        left: centre.x - R,
        top: centre.y - R,
        width: 2 * R,
        height: R + 60,
        transformOrigin: `${R}px ${R}px`,
        transform: `rotate(${angle}deg)`,
      }}
      {...move}
    >
      <svg width={2 * R} height={R + 2} className="bx-protractor__scale" aria-hidden="true">
        <path
          d={`M0 ${R} A${R} ${R} 0 0 1 ${2 * R} ${R} Z`}
          className="bx-protractor__body bx-instrument__grab"
        />
        {Array.from({ length: 181 }, (_, d) => {
          const len = d % 10 === 0 ? 18 : d % 5 === 0 ? 12 : 6;
          const a = local(dir(d, R));
          const b = local(dir(d, R - len));
          return <line key={d} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        {Array.from({ length: 19 }, (_, i) => {
          const d = i * 10;
          const outer = local(dir(d, R - 30));
          const inner = local(dir(d, R - 52));
          return (
            <g key={d}>
              <text x={outer.x} y={outer.y}>
                {d}
              </text>
              <text x={inner.x} y={inner.y} className="bx-protractor__inner">
                {180 - d}
              </text>
            </g>
          );
        })}
        <line x1={R} y1={R} x2={armEnd.x} y2={armEnd.y} className="bx-protractor__arm" />
        <circle cx={R} cy={R} r={4} className="bx-protractor__arm" />
        <text x={R} y={R - 70} className="bx-protractor__readout">{`${arm}°`}</text>
      </svg>
      {/* Arm handle: drag to set the angle */}
      <div
        className="bx-protractor__handle"
        role="slider"
        tabIndex={0}
        aria-label={t('stem.angle')}
        aria-valuemin={0}
        aria-valuemax={180}
        aria-valuenow={arm}
        aria-valuetext={`${arm}°`}
        data-testid="protractor-arm"
        style={{ left: armHandle.x - 24, top: armHandle.y - 24 }}
        onPointerDown={(e) => {
          capture(e);
          dragging.current = true;
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          const p = toLocal(client(e), centre, angle);
          setArm(Math.max(0, Math.min(180, Math.round((-Math.atan2(p.y, p.x) * 180) / Math.PI))));
        }}
        onPointerUp={() => (dragging.current = false)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 1;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setArm((a) => Math.min(180, a + step));
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setArm((a) => Math.max(0, a - step));
        }}
      />
      <div className="bx-instrument__bar bx-protractor__bar">
        <CloseButton onClose={onClose} />
        <button className="bx-btn bx-btn--text" onClick={drawAngle} data-testid="protractor-draw">
          <Icon name="pen" />
          {t('stem.drawAngle', { n: arm })}
        </button>
        <RotateKnob centre={centre} angle={angle} setAngle={setAngle} />
      </div>
    </div>
  );
}

/** A compass: move the point, set the radius, swing the pencil to draw an arc or a circle. */
export function Compass({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [pin, setPin] = useState(() => initialCentre());
  const [radius, setRadius] = useState(4 * PX_PER_CM);
  const [pencil, setPencil] = useState(0);
  const [arc, setArc] = useState<{ start: number; sweep: number } | null>(null);
  const drag = useRef<'pin' | 'radius' | null>(null);
  const pinFrom = useRef<{ start: Pt; pin: Pt } | null>(null);
  const tip = {
    x: pin.x + radius * Math.cos((pencil * Math.PI) / 180),
    y: pin.y + radius * Math.sin((pencil * Math.PI) / 180),
  };
  const mid = { x: (pin.x + tip.x) / 2, y: (pin.y + tip.y) / 2 };
  const arcPath = arc
    ? arcPoints(pin, radius, arc.start, arc.sweep)
        .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join('')
    : '';

  // Shared by the pin (move) and radius handles; data-handle says which one is held
  const handlers = {
    onPointerDown: (e: ReactPointerEvent<SVGElement>) => {
      capture(e);
      drag.current = e.currentTarget.dataset.handle === 'radius' ? 'radius' : 'pin';
      pinFrom.current = { start: client(e), pin };
    },
    onPointerMove: (e: ReactPointerEvent<SVGElement>) => {
      if (drag.current === 'pin' && pinFrom.current) {
        const f = pinFrom.current;
        setPin({ x: f.pin.x + e.clientX - f.start.x, y: f.pin.y + e.clientY - f.start.y });
      } else if (drag.current === 'radius') {
        setRadius(Math.max(PX_PER_CM * 0.5, 2 * distance(pin, client(e))));
        setPencil(angleOf(pin, client(e)));
      }
    },
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
  };

  return (
    <>
      <svg
        className="bx-instrument__preview bx-compass"
        role="group"
        aria-label={t('stem.compass')}
        data-testid="compass"
        data-radius={radius}
      >
        <circle cx={pin.x} cy={pin.y} r={radius} className="bx-compass__guide" />
        {arc && <path d={arcPath} className="bx-instrument__ink" />}
        <line x1={pin.x} y1={pin.y} x2={tip.x} y2={tip.y} className="bx-compass__leg" />
        <circle
          cx={pin.x}
          cy={pin.y}
          r={24}
          className="bx-compass__handle"
          data-testid="compass-pin"
          data-handle="pin"
          {...handlers}
        />
        <circle cx={pin.x} cy={pin.y} r={5} className="bx-compass__point" />
        <rect
          x={mid.x - 18}
          y={mid.y - 18}
          width={36}
          height={36}
          rx={6}
          className="bx-compass__handle"
          data-testid="compass-radius"
          data-handle="radius"
          {...handlers}
        />
        <circle
          cx={tip.x}
          cy={tip.y}
          r={26}
          className="bx-compass__pencil"
          data-testid="compass-pencil"
          onPointerDown={(e) => {
            capture(e);
            setArc({ start: pencil, sweep: 0 });
          }}
          onPointerMove={(e) => {
            if (!arc) return;
            const next = angleOf(pin, client(e));
            const sweep = Math.max(-360, Math.min(360, arc.sweep + angleDelta(pencil, next)));
            setPencil(next);
            setArc({ start: arc.start, sweep });
          }}
          onPointerUp={() => {
            if (arc && Math.abs(arc.sweep) >= 2)
              drawInk(engine, arcPoints(pin, radius, arc.start, arc.sweep));
            setArc(null);
          }}
          onPointerCancel={() => setArc(null)}
        />
      </svg>
      <div
        className="bx-instrument__bar bx-compass__bar bx-panel"
        style={{ left: pin.x - 150, top: pin.y + 36 }}
      >
        <CloseButton onClose={onClose} />
        <span className="bx-instrument__readout" aria-live="polite" data-testid="compass-readout">
          {t('stem.radius', { n: oneDecimal(radius / PX_PER_CM) })}
        </span>
        <button
          className="bx-btn bx-btn--text"
          onClick={() => drawInk(engine, arcPoints(pin, radius, 0, 360))}
          data-testid="compass-circle"
        >
          <Icon name="ellipse" />
          {t('stem.drawCircle')}
        </button>
      </div>
    </>
  );
}

export const INSTRUMENTS: Record<InstrumentId, typeof Ruler> = {
  ruler: Ruler,
  protractor: Protractor,
  compass: Compass,
};
