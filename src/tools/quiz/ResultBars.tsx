import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';

/** Horizontal bars, one per option, with the count and share of answers. */
export function ResultBars({
  labels,
  counts,
  correct,
}: {
  labels: string[];
  counts: number[];
  /** Index of the right option, once revealed */
  correct?: number;
}) {
  const t = useT();
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <ul className="bx-bars" data-testid="result-bars">
      {labels.map((label, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0;
        const right = correct === i;
        return (
          <li
            key={i}
            className={`bx-bars__row ${right ? 'is-correct' : ''}`}
            data-count={counts[i]}
          >
            <span className="bx-bars__label">
              {right && <Icon name="check" />}
              {right && <span className="bx-sr-only">{t('quiz.correctAnswer')}</span>}
              {label}
            </span>
            <span className="bx-bars__track" aria-hidden="true">
              <span className="bx-bars__fill" style={{ width: `${pct}%` }} />
            </span>
            <span className="bx-bars__value">{`${counts[i]} (${pct}%)`}</span>
          </li>
        );
      })}
    </ul>
  );
}
