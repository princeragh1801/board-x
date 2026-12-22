import { useMemo, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { parseExpression, type Expr } from './expression';
import {
  clipY,
  DEFAULT_RANGE,
  graphItems,
  LINE_COLORS,
  ticks,
  validRange,
  type GraphRange,
} from './graph';
import { sampleCurve } from './expression';

const PREVIEW = 320;
/** Maths, the same in every language */
const EXAMPLE = 'y = sin x';

let graphCount = 0;
function newGraphId(): string {
  graphCount += 1;
  return `graph-${Date.now().toString(36)}-${graphCount}`;
}

function tryParse(src: string): Expr | 'error' | null {
  if (!src.trim()) return null;
  try {
    return parseExpression(src);
  } catch {
    return 'error';
  }
}

/** Type y = f(x) (up to three), see the graph, put it on the board as editable ink. */
export function GrapherDialog({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [sources, setSources] = useState(['x^2 - 2x - 3', '', '']);
  const [range, setRange] = useState<GraphRange>(DEFAULT_RANGE);
  const [rangeText, setRangeText] = useState(() =>
    Object.fromEntries(Object.entries(DEFAULT_RANGE).map(([k, v]) => [k, String(v)])),
  );
  const parsed = useMemo(() => sources.map(tryParse), [sources]);
  const lines = parsed.flatMap((f, i) =>
    f && f !== 'error'
      ? [
          {
            f,
            color: LINE_COLORS[i],
            label: `y = ${sources[i].replace(/^\s*y\s*=\s*/i, '').trim()}`,
          },
        ]
      : [],
  );
  const canPlace = lines.length > 0 && !parsed.includes('error') && validRange(range);

  const setRangeField = (key: keyof GraphRange, text: string) => {
    const nextText = { ...rangeText, [key]: text };
    setRangeText(nextText);
    const next = { ...range, [key]: Number(text) };
    if (text.trim() !== '' && validRange(next)) setRange(next);
  };

  const place = () => {
    const view = engine.getViewportRect();
    const size = Math.min(view.width * 0.6, view.height * 0.7, 720);
    const rect = {
      x: view.x + (view.width - size) / 2,
      y: view.y + (view.height - size) / 2,
      width: size,
      height: size,
    };
    engine.addItems(graphItems(lines, range, rect, newGraphId()));
    onClose();
  };

  // Preview in SVG with the same maths as the board version
  const sx = (x: number) => ((x - range.x0) / (range.x1 - range.x0)) * PREVIEW;
  const sy = (y: number) => ((range.y1 - y) / (range.y1 - range.y0)) * PREVIEW;
  const path = (f: Expr) =>
    sampleCurve(f, range, PREVIEW)
      .flatMap((part) => clipY(part, range.y0, range.y1))
      .map((part) =>
        part.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(''),
      )
      .join('');
  const ax = Math.min(Math.max(0, range.x0), range.x1);
  const ay = Math.min(Math.max(0, range.y0), range.y1);

  return (
    <Dialog title={t('stem.grapher')} testId="grapher" onClose={onClose}>
      <div className="bx-grapher">
        <div className="bx-grapher__form">
          {sources.map((src, i) => (
            <label key={i} className="bx-field">
              <span>
                <span
                  className="bx-color__dot bx-grapher__dot"
                  style={{ background: LINE_COLORS[i] }}
                  aria-hidden="true"
                />
                {t('stem.functionN', { n: i + 1 })}
              </span>
              <input
                value={src}
                onChange={(e) =>
                  setSources((prev) => prev.map((s, j) => (j === i ? e.target.value : s)))
                }
                aria-invalid={parsed[i] === 'error'}
                spellCheck={false}
                autoCapitalize="off"
                placeholder={i === 0 ? EXAMPLE : undefined}
                data-testid={`grapher-f${i + 1}`}
              />
              {parsed[i] === 'error' && (
                <span className="bx-field__error">{t('stem.functionError')}</span>
              )}
            </label>
          ))}
          <p className="bx-share__help">{t('stem.functionHelp')}</p>
          <fieldset className="bx-grapher__range">
            <legend>{t('stem.range')}</legend>
            {(['x0', 'x1', 'y0', 'y1'] as const).map((k) => (
              <label key={k} className="bx-field">
                {t(`stem.${k}`)}
                <input
                  type="number"
                  value={rangeText[k]}
                  onChange={(e) => setRangeField(k, e.target.value)}
                />
              </label>
            ))}
          </fieldset>
        </div>
        <svg
          className="bx-grapher__preview"
          viewBox={`0 0 ${PREVIEW} ${PREVIEW}`}
          role="img"
          aria-label={t('stem.preview')}
          data-testid="grapher-preview"
        >
          {ticks(range.x0, range.x1).map((x) => (
            <line
              key={`x${x}`}
              x1={sx(x)}
              x2={sx(x)}
              y1={0}
              y2={PREVIEW}
              className="bx-grapher__grid"
            />
          ))}
          {ticks(range.y0, range.y1).map((y) => (
            <line
              key={`y${y}`}
              y1={sy(y)}
              y2={sy(y)}
              x1={0}
              x2={PREVIEW}
              className="bx-grapher__grid"
            />
          ))}
          <line x1={0} x2={PREVIEW} y1={sy(ay)} y2={sy(ay)} className="bx-grapher__axis" />
          <line x1={sx(ax)} x2={sx(ax)} y1={0} y2={PREVIEW} className="bx-grapher__axis" />
          {lines.map((l, i) => (
            <path key={i} d={path(l.f)} stroke={l.color} className="bx-grapher__curve" />
          ))}
        </svg>
      </div>
      <div className="bx-share__actions">
        <button
          className="bx-btn bx-btn--primary"
          onClick={place}
          disabled={!canPlace}
          data-testid="grapher-place"
        >
          <Icon name="check" />
          {t('stem.putOnBoard')}
        </button>
      </div>
    </Dialog>
  );
}
