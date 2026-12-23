import { useMemo, useState, type ComponentProps, type ComponentType } from 'react';
import { getLanguage, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { downloadBlob } from '../export/download';
import { CardScanner } from '../cards/CardScanner';
import { DEFAULT_CLASS_SIZE } from '../cards/CardScanSession';
import { MAX_CARDS } from '../cards/marker';
import { loadRoster } from '../cards/printCards';
import { dayKey, loadDays, registerCsv, saveDay, savedDay } from './attendance';

type Scanner = ComponentType<ComponentProps<typeof CardScanner>>;

/**
 * Take attendance with the answer cards: everyone holds up their card and the camera marks them
 * present; then the teacher checks the list (a forgotten card is one tap) and saves the day.
 */
export function AttendanceDialog({
  onClose,
  Scanner = CardScanner,
  today = new Date(),
}: {
  onClose: () => void;
  /** The camera scanner (replaced in tests) */
  Scanner?: Scanner;
  today?: Date;
}) {
  const t = useT();
  const date = dayKey(today);
  const roster = useMemo(() => loadRoster(), []);
  const earlier = useMemo(() => savedDay(date) ?? loadDays().at(-1), [date]);
  const [total, setTotal] = useState(() => roster.length || earlier?.total || DEFAULT_CLASS_SIZE);
  // Taking it again today starts from what was saved; otherwise from nobody
  const [present, setPresent] = useState<Set<number>>(
    () => new Set(earlier?.date === date ? earlier.present : []),
  );
  const [phase, setPhase] = useState<'scan' | 'check'>(() =>
    earlier?.date === date ? 'check' : 'scan',
  );
  const [saved, setSaved] = useState(false);
  const [sizeText, setSizeText] = useState(String(total));
  // A card beyond the class grows it: show the new size
  const [shownTotal, setShownTotal] = useState(total);
  if (shownTotal !== total) {
    setShownTotal(total);
    if (Number(sizeText) !== total) setSizeText(String(total));
  }

  const name = (id: number) => roster[id - 1] || t('cards.cardN', { n: id });
  const ids = Array.from({ length: total }, (_, i) => i + 1);
  const absent = ids.filter((id) => !present.has(id));
  const change = (next: Set<number>) => {
    setPresent(next);
    setSaved(false);
  };
  const toggle = (id: number) => {
    const next = new Set(present);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    change(next);
  };

  const save = () => {
    saveDay({ date, present: [...present].filter((id) => id <= total), total, names: roster });
    setSaved(true);
  };

  const downloadRegister = () => {
    const days = saved
      ? loadDays()
      : saveDay({ date, present: [...present], total, names: roster });
    setSaved(true);
    const month = date.slice(0, 7);
    const csv = registerCsv(days, month, {
      card: t('attendance.csv.card'),
      student: t('attendance.csv.student'),
      present: t('attendance.csv.present'),
      absent: t('attendance.csv.absent'),
      days: t('attendance.csv.days'),
      total: t('attendance.csv.total'),
    });
    // A byte-order mark so spreadsheet apps read Indian scripts correctly
    downloadBlob(
      new Blob(['\ufeff', csv], { type: 'text/csv' }),
      `${t('attendance.csv.file', { month })}.csv`,
    );
  };

  if (phase === 'scan') {
    return (
      <Scanner
        title={t('attendance.scanTitle')}
        help={t('attendance.scanHelp')}
        scannedIds={present}
        total={total}
        roster={roster}
        onScan={(id) => {
          if (id > MAX_CARDS) return false;
          // One camera frame reads many cards: build on the latest list, not this render's
          setPresent((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
          setTotal((n) => Math.max(n, id));
          setSaved(false);
          return true;
        }}
        onClose={() => setPhase('check')}
      />
    );
  }

  const longDate = today.toLocaleDateString(getLanguage(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return (
    <Dialog title={t('tool.attendance')} testId="attendance" onClose={onClose}>
      <div className="bx-attendance">
        <p className="bx-attendance__date">{t('attendance.date', { date: longDate })}</p>
        <p className="bx-attendance__summary" role="status" data-testid="attendance-summary">
          {t('attendance.summary', { present: present.size, absent: absent.length })}
        </p>
        {!roster.length && (
          <label className="bx-field bx-attendance__size">
            <span>{t('attendance.classSize')}</span>
            <input
              type="number"
              min={1}
              max={MAX_CARDS}
              value={sizeText}
              onChange={(e) => {
                // Let the box be empty while a new number is typed; use it once it is valid
                setSizeText(e.target.value);
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 1 && n <= MAX_CARDS) setTotal(n);
              }}
              data-testid="attendance-size"
            />
          </label>
        )}
        <fieldset className="bx-attendance__list">
          <legend>{t('attendance.tick')}</legend>
          {ids.map((id) => (
            <label
              key={id}
              className={`bx-attendance__student${present.has(id) ? ' is-present' : ''}`}
              data-testid="attendance-student"
            >
              <input
                type="checkbox"
                checked={present.has(id)}
                onChange={() => toggle(id)}
                aria-label={roster[id - 1] ? `${id} ${roster[id - 1]}` : name(id)}
              />
              <span className="bx-attendance__num">{id}</span>
              <span>{roster[id - 1] ?? ''}</span>
            </label>
          ))}
        </fieldset>
        <p className="bx-share__help" data-testid="attendance-absent">
          {absent.length
            ? t('attendance.absentList', { names: absent.map(name).join(', ') })
            : t('attendance.allPresent')}
        </p>
        {!roster.length && <p className="bx-share__help">{t('attendance.noNames')}</p>}
        <div className="bx-share__actions">
          <button className="bx-btn" onClick={() => setPhase('scan')}>
            <Icon name="camera" />
            {t('attendance.scan')}
          </button>
          <button className="bx-btn" onClick={() => change(new Set(ids))}>
            <Icon name="check" />
            {t('attendance.markAll')}
          </button>
          <button className="bx-btn bx-btn--primary" onClick={save} data-testid="attendance-save">
            <Icon name="save" />
            {t('attendance.save')}
          </button>
          <button className="bx-btn bx-btn--text" onClick={downloadRegister}>
            <Icon name="import" />
            {t('attendance.register')}
          </button>
        </div>
        {saved && (
          <p className="bx-share__help" role="status" data-testid="attendance-saved">
            {t('attendance.saved')}
          </p>
        )}
      </div>
    </Dialog>
  );
}
