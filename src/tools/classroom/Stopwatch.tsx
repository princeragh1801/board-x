import { useState } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { elapsed, formatDuration, isRunning, pause, start, stoppedClock } from './clock';
import { useNow } from './useNow';

/** Stopwatch with laps. */
export function Stopwatch() {
  const t = useT();
  const [clock, setClock] = useState(stoppedClock);
  const [laps, setLaps] = useState<number[]>([]);
  const running = isRunning(clock);
  const now = useNow(running);
  const time = elapsed(clock, running ? Math.max(now, clock.startedAt ?? 0) : now);
  const started = running || clock.banked > 0;

  return (
    <div className="bx-stopwatch">
      <div className="bx-timer__digits" role="timer" data-testid="stopwatch-time">
        {formatDuration(time, { tenths: true })}
      </div>
      <div className="bx-row">
        <button
          className="bx-btn bx-btn--primary"
          onClick={() => setClock((c) => (running ? pause(c, Date.now()) : start(c, Date.now())))}
        >
          <Icon name={running ? 'pause' : 'play'} />
          {running ? t('classroom.pause') : started ? t('classroom.resume') : t('classroom.start')}
        </button>
        <button
          className="bx-btn bx-btn--text"
          disabled={!running}
          onClick={() => setLaps((l) => [...l, elapsed(clock, Date.now())])}
        >
          {t('classroom.lap')}
        </button>
        <button
          className="bx-btn bx-btn--text"
          disabled={!started}
          onClick={() => {
            setClock(stoppedClock);
            setLaps([]);
          }}
        >
          <Icon name="restore" />
          {t('classroom.reset')}
        </button>
      </div>
      {laps.length > 0 && (
        <ol className="bx-laps">
          {laps.map((lap, i) => (
            <li key={i}>
              <span>{t('classroom.lapN', { n: i + 1 })}</span>
              <span>{formatDuration(lap - (laps[i - 1] ?? 0), { tenths: true })}</span>
              <span className="bx-muted">{formatDuration(lap, { tenths: true })}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
