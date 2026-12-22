import { useEffect, useRef, useState } from 'react';
import { useT, type MessageKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { elapsed, formatDuration, isRunning, pause, remaining, start, stoppedClock } from './clock';
import { chime, useNow } from './useNow';
import { clearTimerRequest, useTimerRequest } from './timerRequests';

const PRESETS = [1, 2, 3, 5, 10];
const ADJUSTMENTS: { delta: number; text: string; label: MessageKey }[] = [
  { delta: -60_000, text: '−1:00', label: 'classroom.removeMinute' },
  { delta: -10_000, text: '−0:10', label: 'classroom.removeSeconds' },
  { delta: 10_000, text: '+0:10', label: 'classroom.addSeconds' },
  { delta: 60_000, text: '+1:00', label: 'classroom.addMinute' },
];
const MAX = 99 * 60_000;

/** Countdown timer with presets, big digits, and a flash + chime when time is up. */
export function Timer() {
  const t = useT();
  const [duration, setDuration] = useState(5 * 60_000);
  const [clock, setClock] = useState(stoppedClock);
  const now = useNow(isRunning(clock));
  const left = remaining(duration, clock, now);
  const started = isRunning(clock) || clock.banked > 0;
  const done = started && left === 0;
  const running = isRunning(clock) && !done;

  // "Start a 5 minute timer" (voice): set the time and start counting straight away
  const request = useTimerRequest();
  useEffect(() => {
    if (!request) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDuration(Math.min(MAX, Math.max(10_000, request.ms)));
    setClock(start(stoppedClock, request.at));
    clearTimerRequest();
  }, [request]);

  const chimed = useRef(false);
  useEffect(() => {
    if (done && !chimed.current) chime();
    chimed.current = done;
  }, [done]);

  /** Change the time; once time is up, extra time counts from now. Keeps at least 10 s. */
  const adjust = (delta: number) => {
    const spent = elapsed(clock, now);
    setDuration((d) => {
      const base = done ? spent : d;
      return Math.min(MAX, Math.max(10_000, spent + 1000, base + delta));
    });
  };

  return (
    <div className={`bx-timer${done ? ' is-done' : ''}`}>
      <div className="bx-timer__digits" role="timer" aria-label={t('classroom.timeLeft')}>
        {formatDuration(left, { roundUp: true })}
      </div>
      <div className="bx-timer__status" aria-live="assertive">
        {done ? t('classroom.timeUp') : ''}
      </div>
      {!started && (
        <div className="bx-chips">
          {PRESETS.map((m) => (
            <button
              key={m}
              className={`bx-chip${duration === m * 60_000 ? ' is-active' : ''}`}
              onClick={() => setDuration(m * 60_000)}
            >
              {t('classroom.minutes', { n: m })}
            </button>
          ))}
        </div>
      )}
      <div className="bx-row">
        {ADJUSTMENTS.map(({ delta, text, label }) => (
          <button
            key={delta}
            className="bx-btn bx-btn--text"
            onClick={() => adjust(delta)}
            title={t(label)}
          >
            {/* The visible text stays part of the name, so "click plus one" works with voice control. */}
            {text}
            <span className="bx-sr-only">, {t(label)}</span>
          </button>
        ))}
      </div>
      <div className="bx-row">
        {!done && (
          <button
            className="bx-btn bx-btn--primary"
            onClick={() => setClock((c) => (running ? pause(c, Date.now()) : start(c, Date.now())))}
          >
            <Icon name={running ? 'pause' : 'play'} />
            {running
              ? t('classroom.pause')
              : started
                ? t('classroom.resume')
                : t('classroom.start')}
          </button>
        )}
        <button
          className="bx-btn bx-btn--text"
          onClick={() => setClock(stoppedClock)}
          disabled={!started}
        >
          <Icon name="restore" />
          {t('classroom.reset')}
        </button>
      </div>
    </div>
  );
}
