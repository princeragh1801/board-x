import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import { useT } from '../i18n';
import { Icon } from '../ui/icons';
import { formatDuration, type Lesson } from './lesson';
import { TimelinePlayer, type ReplayFrame } from './timeline';

export const SPEEDS = [1, 1.5, 2] as const;
const SKIP_MS = 10_000;

/**
 * Plays a recorded lesson on the board, stroke by stroke. With a voice recording the audio is
 * the clock, so the ink always matches what is being said, even after seeking or a stall.
 */
export function ReplayPlayer({
  lesson,
  engine,
  onClose,
  onShare,
  startAt = 0,
}: {
  lesson: Lesson;
  /** ms: where to start (e.g. a moment found by search) */
  startAt?: number;
  engine: CanvasEngine;
  onClose: () => void;
  onShare?: () => void;
}) {
  const t = useT();
  const duration = lesson.duration;
  const player = useMemo(() => new TimelinePlayer(lesson.timeline), [lesson]);
  // The blob URL is made and revoked in the same effect, so a remount never leaves a dead URL
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!lesson.audio) return;
    const url = URL.createObjectURL(lesson.audio);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAudioUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setAudioUrl(null);
    };
  }, [lesson]);
  const audio = useRef<HTMLAudioElement>(null);
  // Clock for lessons without a voice
  const start = Math.max(0, Math.min(lesson.duration, startAt));
  const clock = useRef({ base: start, startedAt: 0, running: false, speed: 1 });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(start);
  const [speed, setSpeed] = useState<number>(1);
  const [pageIndex, setPageIndex] = useState(0);

  const now = useCallback((): number => {
    if (audioUrl && audio.current) return audio.current.currentTime * 1000;
    const c = clock.current;
    return c.running ? c.base + (performance.now() - c.startedAt) * c.speed : c.base;
  }, [audioUrl]);

  const pause = useCallback(() => {
    if (audioUrl) audio.current?.pause();
    const c = clock.current;
    c.base = now();
    c.running = false;
    setPlaying(false);
  }, [audioUrl, now]);

  const seek = useCallback(
    (ms: number) => {
      const target = Math.max(0, Math.min(duration, ms));
      if (audioUrl && audio.current) audio.current.currentTime = target / 1000;
      clock.current.base = target;
      clock.current.startedAt = performance.now();
      setTime(target);
    },
    [audioUrl, duration],
  );

  const play = useCallback(() => {
    if (now() >= duration - 50) seek(0);
    if (audioUrl && audio.current) {
      // Autoplay may be refused until the viewer taps: then it simply stays paused.
      audio.current.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      );
      return;
    }
    clock.current.startedAt = performance.now();
    clock.current.running = true;
    setPlaying(true);
  }, [audioUrl, duration, now, seek]);

  const changeSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
    const c = clock.current;
    c.base = now();
    c.startedAt = performance.now();
    c.speed = next;
    if (audio.current) audio.current.playbackRate = next;
    setSpeed(next);
  };

  // Draw the board for the current moment on every animation frame
  useEffect(() => {
    let raf = 0;
    let last: ReplayFrame | null = null;
    let fitted: string | null | undefined;
    const tick = () => {
      const ms = Math.min(now(), duration);
      const frame = player.frameAt(ms);
      if (frame !== last) {
        last = frame;
        engine.loadScene(frame.scene);
        // Bring each page's ink into view (the viewer's screen may differ from the teacher's)
        if (fitted !== frame.pageId && frame.scene.elements.length) {
          fitted = frame.pageId;
          engine.scrollToContent();
        }
        setPageIndex(frame.pageIndex);
      }
      setTime((prev) => (Math.abs(prev - ms) >= 50 ? ms : prev));
      if (ms >= duration && clock.current.running) pause();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, engine, now, pause, player]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (playing) pause();
        else play();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pause, play, playing]);

  const times = `${formatDuration(time)} / ${formatDuration(duration)}`;
  return (
    <>
      {/* The board can't be edited during a replay */}
      <div className="bx-replay-shield" aria-hidden="true" data-testid="replay-shield" />
      <div
        className="bx-replay bx-panel"
        role="region"
        aria-label={t('replay.player', { title: lesson.title })}
        data-testid="replay"
        data-time={Math.round(time)}
        data-page={pageIndex + 1}
      >
        {audioUrl && (
          <audio
            ref={audio}
            src={audioUrl}
            preload="auto"
            onEnded={() => setPlaying(false)}
            onLoadedMetadata={(e) => {
              // Start where asked, once (later loads keep the viewer's place)
              if (start && !e.currentTarget.currentTime) e.currentTarget.currentTime = start / 1000;
            }}
          />
        )}
        <p className="bx-replay__title">{lesson.title}</p>
        <div className="bx-replay__row">
          <button
            className="bx-btn"
            onClick={() => seek(now() - SKIP_MS)}
            aria-label={t('replay.back')}
            title={t('replay.back')}
          >
            <Icon name="undo" />
          </button>
          <button
            className="bx-btn bx-btn--primary"
            onClick={playing ? pause : play}
            aria-label={t(playing ? 'replay.pause' : 'replay.play')}
            data-testid="replay-play"
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button
            className="bx-btn"
            onClick={() => seek(now() + SKIP_MS)}
            aria-label={t('replay.forward')}
            title={t('replay.forward')}
          >
            <Icon name="redo" />
          </button>
          <input
            className="bx-replay__seek"
            type="range"
            min={0}
            max={duration}
            step={100}
            value={Math.round(time)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label={t('replay.seek')}
            aria-valuetext={times}
            data-testid="replay-seek"
          />
          <span className="bx-replay__time" data-testid="replay-time">
            {times}
          </span>
          <button
            className="bx-btn"
            onClick={changeSpeed}
            aria-label={t('replay.speed', { speed })}
            data-testid="replay-speed"
          >
            {`${speed}×`}
          </button>
          {onShare && (
            <button
              className="bx-btn"
              onClick={onShare}
              aria-label={t('replay.share')}
              title={t('replay.share')}
            >
              <Icon name="qr" />
            </button>
          )}
          <button
            className="bx-btn"
            onClick={onClose}
            aria-label={t('replay.close')}
            title={t('replay.close')}
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="bx-replay__meta">
          {t('replay.page', { n: Math.max(1, pageIndex + 1) })}
          {!audioUrl && ` · ${t('replay.noVoice')}`}
        </p>
      </div>
    </>
  );
}
