import { useState } from 'react';
import { useT } from '../../i18n';
import type { ClassListStore } from './ClassListStore';
import { ClassListPicker, useClassLists } from './ClassListPicker';
import { pickName } from './random';

/** Picks a random student; everyone gets a turn before anyone is picked twice. */
export function NamePicker({
  store,
  rng = Math.random,
}: {
  store?: ClassListStore;
  rng?: () => number;
}) {
  const t = useT();
  const classes = useClassLists(store);
  const names = classes.current?.names ?? [];
  // The round belongs to one list; switching or editing the list starts a new round.
  const roundKey = `${classes.current?.id}:${classes.current?.updatedAt}`;
  const [round, setRound] = useState<{ key: string; picked: number[] }>({ key: '', picked: [] });
  const picked = round.key === roundKey ? round.picked : [];
  const last = picked.length > 0 ? names[picked[picked.length - 1]] : null;

  return (
    <div className="bx-picker">
      <ClassListPicker {...classes} />
      {classes.current && (
        <>
          <div className="bx-picker__name" aria-live="assertive" data-testid="picked-name">
            {last ?? '?'}
          </div>
          <span className="bx-sr-only">{last ? t('classroom.picked', { name: last }) : ''}</span>
          <p className="bx-muted">
            {names.length === 0
              ? t('classroom.emptyList')
              : t('classroom.remaining', {
                  left: names.length - picked.length,
                  total: names.length,
                })}
          </p>
          <div className="bx-row">
            <button
              className="bx-btn bx-btn--primary bx-btn--wide"
              disabled={names.length === 0}
              onClick={() => {
                const r = pickName(names.length, picked, rng);
                if (r) setRound({ key: roundKey, picked: r.picked });
              }}
            >
              {t('classroom.pick')}
            </button>
            <button
              className="bx-btn bx-btn--text"
              disabled={picked.length === 0}
              onClick={() => setRound({ key: roundKey, picked: [] })}
            >
              {t('classroom.newRound')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
