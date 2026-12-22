import { useEffect, useState, useSyncExternalStore } from 'react';
import { tp, useT, type MessageKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import type { ClassListStore } from '../classroom/ClassListStore';
import { ClassListPicker, useClassLists } from '../classroom/ClassListPicker';
import {
  HOUSE_COLOR_NAMES,
  balancedHouses,
  dayKey,
  houseTotals,
  leaders,
  studentRows,
  type ClassProgress as Progress,
  type House,
  type PointEvent,
} from './model';
import { sharedProgress, sharedProgressReady, type ProgressStore } from './ProgressStore';

type View = 'houses' | 'students' | 'leaderboard';
const VIEWS: { id: View; label: MessageKey }[] = [
  { id: 'houses', label: 'progress.houses' },
  { id: 'students', label: 'progress.students' },
  { id: 'leaderboard', label: 'progress.leaderboard' },
];

const today = () => dayKey(Date.now());
const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Wait for saved progress before showing or changing anything (no double start). */
function useStore(given?: ProgressStore): ProgressStore | null {
  const [loaded, setLoaded] = useState<ProgressStore | null>(given ?? null);
  useEffect(() => {
    if (given) return;
    let live = true;
    void sharedProgressReady().then(() => live && setLoaded(sharedProgress()));
    return () => {
      live = false;
    };
  }, [given]);
  return loaded;
}

/**
 * House points, student points and streaks for the chosen class, kept on this device across
 * lessons. Tap a house or a student to give a point; the last point can always be taken back.
 */
export function ClassProgress({
  store: givenStore,
  classLists,
}: {
  store?: ProgressStore;
  classLists?: ClassListStore;
}) {
  const t = useT();
  const classes = useClassLists(classLists);
  const store = useStore(givenStore);
  const classId = classes.current?.id ?? null;
  const progress = useSyncExternalStore(
    (cb) => store?.subscribe(cb) ?? (() => undefined),
    () => (store && classId ? store.get(classId) : null),
  );
  useEffect(() => {
    if (store && classId) store.start(classId);
  }, [store, classId]);
  const [view, setView] = useState<View>('houses');
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState('');

  const houseName = (h: House) => {
    const i = progress?.houses.findIndex((x) => x.id === h.id) ?? 0;
    return h.name || t(`progress.house.${HOUSE_COLOR_NAMES[i] ?? 'red'}` as MessageKey);
  };
  const who = (e: PointEvent, p: Progress) => {
    const house = p.houses.find((h) => h.id === e.house);
    return e.student ?? (house ? houseName(house) : '');
  };

  const give = (points: number, target: { house?: string; student?: string }) => {
    if (!store || !classId) return;
    const e = store.award(classId, { points, ...target });
    if (e && progress)
      setStatus(t('progress.gave', { points: signed(points), name: who(e, progress) }));
  };
  const undo = () => {
    if (!store || !classId || !progress) return;
    const e = store.undoLast(classId);
    if (e) setStatus(t('progress.undone', { points: signed(e.points), name: who(e, progress) }));
  };

  const names = classes.current?.names ?? [];
  const rows = progress ? studentRows(progress, names, today()) : [];

  return (
    <div className="bx-progress" data-testid="progress">
      <ClassListPicker {...classes} />
      {classes.current && progress && (
        <>
          <div role="radiogroup" aria-label={t('progress.view')} className="bx-segmented">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                role="radio"
                aria-checked={view === v.id}
                className="bx-btn"
                onClick={() => setView(v.id)}
                data-testid={`progress-view-${v.id}`}
              >
                {t(v.label)}
              </button>
            ))}
          </div>

          {view === 'houses' && (
            <ul className="bx-houses">
              {progress.houses.map((h) => {
                const total = houseTotals(progress).find((x) => x.house.id === h.id)!.points;
                const name = houseName(h);
                return (
                  <li
                    key={h.id}
                    className="bx-house"
                    style={{ ['--house' as string]: h.color }}
                    data-testid="house"
                    data-house={h.id}
                  >
                    <span className="bx-house__name">{name}</span>
                    <strong className="bx-house__points" data-testid="house-points">
                      {total}
                    </strong>
                    <span className="bx-house__actions">
                      <button
                        className="bx-btn"
                        onClick={() => give(-1, { house: h.id })}
                        aria-label={t('progress.take', { name })}
                        title={t('progress.take', { name })}
                        data-testid="house-take"
                      >
                        <Icon name="minus" />
                      </button>
                      <button
                        className="bx-btn bx-btn--primary"
                        onClick={() => give(1, { house: h.id })}
                        aria-label={t('progress.give', { name })}
                        title={t('progress.give', { name })}
                        data-testid="house-give"
                      >
                        <Icon name="plus" />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {view === 'students' && (
            <>
              <div className="bx-row">
                <button
                  className="bx-btn bx-btn--text"
                  disabled={names.length === 0}
                  onClick={() => {
                    store?.setMembers(progress.classId, balancedHouses(names, progress.houses));
                  }}
                  data-testid="progress-sort"
                >
                  <Icon name="groups" />
                  {t('progress.sort')}
                </button>
                <button
                  className="bx-btn bx-btn--text"
                  aria-pressed={editing}
                  onClick={() => setEditing((e) => !e)}
                  data-testid="progress-edit"
                >
                  <Icon name={editing ? 'check' : 'edit'} />
                  {editing ? t('progress.done') : t('progress.editHouses')}
                </button>
              </div>
              {editing && (
                <div className="bx-house-names">
                  {progress.houses.map((h, i) => (
                    <label
                      key={h.id}
                      className="bx-field"
                      style={{ ['--house' as string]: h.color }}
                    >
                      <span>{t('progress.houseName', { n: i + 1 })}</span>
                      <input
                        defaultValue={h.name}
                        placeholder={houseName({ ...h, name: '' })}
                        onBlur={(e) => store?.renameHouse(progress.classId, h.id, e.target.value)}
                        data-testid="house-name"
                      />
                    </label>
                  ))}
                </div>
              )}
              <ul className="bx-pupils">
                {rows.map((r) => (
                  <li key={r.name} className="bx-pupil" data-testid="student" data-name={r.name}>
                    <span
                      className="bx-pupil__house"
                      style={{ background: r.house?.color ?? 'transparent' }}
                      aria-hidden="true"
                    />
                    <span className="bx-pupil__name">{r.name}</span>
                    {r.streak > 1 && (
                      <span className="bx-pupil__streak" data-testid="student-streak">
                        <Icon name="streak" aria-hidden="true" />
                        <span aria-hidden="true">{r.streak}</span>
                        <span className="bx-sr-only">{tp('progress.streak', r.streak)}</span>
                      </span>
                    )}
                    {editing ? (
                      <select
                        value={r.house?.id ?? ''}
                        aria-label={t('progress.houseOf', { name: r.name })}
                        onChange={(e) => store?.setMember(progress.classId, r.name, e.target.value)}
                      >
                        <option value="" disabled>
                          {t('progress.noHouse')}
                        </option>
                        {progress.houses.map((h) => (
                          <option key={h.id} value={h.id}>
                            {houseName(h)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <>
                        <strong className="bx-pupil__points" data-testid="student-points">
                          {r.points}
                        </strong>
                        <button
                          className="bx-btn"
                          onClick={() => give(1, { student: r.name })}
                          aria-label={t('progress.give', { name: r.name })}
                          title={t('progress.give', { name: r.name })}
                          data-testid="student-give"
                        >
                          <Icon name="plus" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {view === 'leaderboard' && (
            <Leaderboard progress={progress} rows={rows} houseName={houseName} />
          )}

          <label className="bx-check">
            <input
              type="checkbox"
              checked={progress.quizPoints}
              onChange={(e) => store?.setQuizPoints(progress.classId, e.target.checked)}
              data-testid="progress-quiz"
            />
            <span>{t('progress.quizPoints')}</span>
          </label>
          <div className="bx-row bx-progress__foot">
            <p className="bx-muted" role="status" data-testid="progress-status">
              {status}
            </p>
            <button
              className="bx-btn bx-btn--text"
              disabled={progress.events.length === 0}
              onClick={undo}
              data-testid="progress-undo"
            >
              <Icon name="undo" />
              {t('progress.undo')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Leaderboard({
  progress,
  rows,
  houseName,
}: {
  progress: Progress;
  rows: ReturnType<typeof studentRows>;
  houseName: (h: House) => string;
}) {
  const t = useT();
  const totals = houseTotals(progress);
  const top = Math.max(1, ...totals.map((x) => x.points));
  const best = leaders(rows);
  return (
    <div className="bx-leaderboard" data-testid="leaderboard">
      <ol className="bx-leaderboard__houses">
        {totals.map(({ house, points }) => (
          <li key={house.id} data-testid="leader-house" data-points={points}>
            <span className="bx-leaderboard__name">{houseName(house)}</span>
            <span className="bx-leaderboard__bar">
              <span
                style={{ width: `${(Math.max(0, points) / top) * 100}%`, background: house.color }}
              />
            </span>
            <strong>{points}</strong>
          </li>
        ))}
      </ol>
      <h3>{t('progress.topStudents')}</h3>
      {best.length === 0 ? (
        <p className="bx-muted">{t('progress.empty')}</p>
      ) : (
        <ol className="bx-leaderboard__students">
          {best.map((r) => (
            <li key={r.name} data-testid="leader-student">
              <span className="bx-leaderboard__name">{r.name}</span>
              <span className="bx-muted">{tp('progress.points', r.points)}</span>
              {r.streak > 1 && <span className="bx-muted">{tp('progress.streak', r.streak)}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
