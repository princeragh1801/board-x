import { useState } from 'react';
import { useT } from '../../i18n';
import type { ClassListStore } from './ClassListStore';
import { ClassListPicker, useClassLists } from './ClassListPicker';
import { Stepper } from './Widget';
import { makeGroups, type GroupMode } from './random';

/** Splits a class list into random groups, by number of groups or by group size. */
export function GroupMaker({
  store,
  rng = Math.random,
}: {
  store?: ClassListStore;
  rng?: () => number;
}) {
  const t = useT();
  const classes = useClassLists(store);
  const names = classes.current?.names ?? [];
  const [mode, setMode] = useState<GroupMode>('count');
  const [value, setValue] = useState(4);
  const [groups, setGroups] = useState<string[][]>([]);

  return (
    <div className="bx-groups">
      <ClassListPicker {...classes} />
      {classes.current && (
        <>
          <div className="bx-chips" role="group" aria-label={t('classroom.groupMode')}>
            {(['count', 'size'] as const).map((m) => (
              <button
                key={m}
                className={`bx-chip${mode === m ? ' is-active' : ''}`}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {t(m === 'count' ? 'classroom.groupCount' : 'classroom.groupsOf')}
              </button>
            ))}
          </div>
          <Stepper
            label={t(mode === 'count' ? 'classroom.groupCount' : 'classroom.groupsOf')}
            value={value}
            min={2}
            max={Math.max(2, Math.min(20, names.length))}
            onChange={setValue}
          />
          <button
            className="bx-btn bx-btn--primary bx-btn--wide"
            disabled={names.length < 2}
            onClick={() => setGroups(makeGroups(names, mode, value, rng))}
          >
            {t('classroom.makeGroups')}
          </button>
          {groups.length > 0 && (
            <div className="bx-groups__grid" data-testid="groups">
              {groups.map((g, i) => (
                <div key={i} className="bx-groups__card">
                  <h3>{t('classroom.groupN', { n: i + 1 })}</h3>
                  <ul>
                    {g.map((n, j) => (
                      <li key={j}>{n}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
