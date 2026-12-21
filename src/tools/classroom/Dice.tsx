import { useState } from 'react';
import { useT } from '../../i18n';
import { rollDice } from './random';

/** Pip positions on a 3×3 grid (0–8, row by row) for each face. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Die({ value }: { value: number }) {
  const t = useT();
  return (
    <div className="bx-die" role="img" aria-label={t('classroom.die', { n: value })}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[value]?.includes(i) ? 'is-pip' : undefined} />
      ))}
    </div>
  );
}

/** One to three dice; tap Roll. */
export function Dice({ rng = Math.random }: { rng?: () => number }) {
  const t = useT();
  const [count, setCount] = useState(1);
  const [values, setValues] = useState<number[]>([1]);
  const [rolls, setRolls] = useState(0);
  const total = values.reduce((a, b) => a + b, 0);

  return (
    <div className="bx-dice">
      <div className="bx-chips" role="group" aria-label={t('classroom.diceCount')}>
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            className={`bx-chip${count === n ? ' is-active' : ''}`}
            aria-pressed={count === n}
            onClick={() => {
              setCount(n);
              setValues(rollDice(n, rng));
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="bx-dice__tray" key={rolls} data-rolling={rolls > 0 ? 'true' : undefined}>
        {values.map((v, i) => (
          <Die key={i} value={v} />
        ))}
      </div>
      <div className="bx-dice__total" aria-live="polite" data-testid="dice-total">
        {count > 1 ? t('classroom.diceTotal', { total }) : ''}
      </div>
      <button
        className="bx-btn bx-btn--primary bx-btn--wide"
        onClick={() => {
          setValues(rollDice(count, rng));
          setRolls((r) => r + 1);
        }}
      >
        {t('classroom.roll')}
      </button>
    </div>
  );
}
