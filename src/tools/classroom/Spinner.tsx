import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import type { ClassListStore } from './ClassListStore';
import { ClassListPicker, useClassLists } from './ClassListPicker';
import { Stepper } from './Widget';
import { randomInt, spinRotation } from './random';

const COLORS = [
  '#e03131',
  '#1971c2',
  '#2f9e44',
  '#f08c00',
  '#9c36b5',
  '#0c8599',
  '#e8590c',
  '#5c940d',
];
const SIZE = 260;
const SPIN_MS = 3000;

function slicePath(i: number, n: number, r: number): string {
  if (n === 1) return `M ${r} 0 A ${r} ${r} 0 1 1 ${r - 0.01} 0 Z`;
  const a0 = (i / n) * 2 * Math.PI;
  const a1 = ((i + 1) / n) * 2 * Math.PI;
  const p = (a: number) => `${r + r * Math.sin(a)} ${r - r * Math.cos(a)}`;
  return `M ${r} ${r} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
}

/** A wheel of numbers or class-list names; Spin picks one at random. */
export function Spinner({
  store,
  rng = Math.random,
}: {
  store?: ClassListStore;
  rng?: () => number;
}) {
  const t = useT();
  const classes = useClassLists(store);
  const [source, setSource] = useState<'numbers' | 'names'>('numbers');
  const [count, setCount] = useState(6);
  const labels =
    source === 'names'
      ? (classes.current?.names ?? [])
      : Array.from({ length: count }, (_, i) => String(i + 1));
  const n = labels.length;
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduced ? 300 : SPIN_MS;

  const spin = () => {
    if (n === 0 || spinning) return;
    const index = randomInt(n, rng);
    setResult(null);
    setSpinning(true);
    setRotation((r) => spinRotation(r, n, index));
    timer.current = window.setTimeout(() => {
      setSpinning(false);
      setResult(labels[index]);
    }, duration);
  };

  const r = SIZE / 2;
  const fontSize = n > 16 ? 10 : n > 10 ? 13 : 18;

  return (
    <div className="bx-spinner">
      <div className="bx-chips" role="group" aria-label={t('classroom.wheelSource')}>
        <button
          className={`bx-chip${source === 'numbers' ? ' is-active' : ''}`}
          aria-pressed={source === 'numbers'}
          onClick={() => setSource('numbers')}
        >
          {t('classroom.numbers', { n: count })}
        </button>
        <button
          className={`bx-chip${source === 'names' ? ' is-active' : ''}`}
          aria-pressed={source === 'names'}
          onClick={() => setSource('names')}
        >
          {t('classroom.classList')}
        </button>
      </div>
      {source === 'numbers' ? (
        <Stepper label={t('classroom.slices')} value={count} min={2} max={20} onChange={setCount} />
      ) : (
        <ClassListPicker {...classes} />
      )}
      <div className="bx-spinner__stage">
        <div className="bx-spinner__pointer" aria-hidden="true" />
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="bx-spinner__wheel"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: spinning
              ? `transform ${duration}ms cubic-bezier(0.15, 0.7, 0.2, 1)`
              : 'none',
          }}
          aria-hidden="true"
          data-testid="spinner-wheel"
        >
          {labels.map((label, i) => {
            const mid = ((i + 0.5) / n) * 360;
            return (
              <g key={i}>
                <path
                  d={slicePath(i, n, r)}
                  fill={COLORS[i % COLORS.length]}
                  stroke="#fff"
                  strokeWidth={2}
                />
                <text
                  x={r}
                  y={r * 0.28}
                  transform={`rotate(${mid} ${r} ${r})`}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#fff"
                  fontSize={fontSize}
                  fontWeight={700}
                >
                  {label.length > 12 ? `${label.slice(0, 11)}…` : label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="bx-spinner__result" aria-live="assertive" data-testid="spinner-result">
        {result ?? ''}
      </div>
      <span className="bx-sr-only">{result ? t('classroom.spinResult', { result }) : ''}</span>
      <button
        className="bx-btn bx-btn--primary bx-btn--wide"
        onClick={spin}
        disabled={n === 0 || spinning}
      >
        {t('classroom.spin')}
      </button>
    </div>
  );
}
