import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';
import { t as translate, useT } from '../i18n';
import { availableLanguages } from '../i18n/languages';
import type { ModeId } from '../storage/settings';
import { Icon } from './icons';
import { ModePicker } from './ModePicker';

export const ONBOARDING_STEPS = ['mode', 'language', 'write', 'erase', 'page', 'done'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
type GestureStep = 'write' | 'erase' | 'page';

const STEP_TEXT: Record<
  GestureStep,
  { title: Parameters<typeof translate>[0]; hint: Parameters<typeof translate>[0] }
> = {
  write: { title: 'onboarding.write', hint: 'onboarding.writeHint' },
  erase: { title: 'onboarding.erase', hint: 'onboarding.eraseHint' },
  page: { title: 'onboarding.page', hint: 'onboarding.pageHint' },
};

/**
 * Watches the board for the action a guided step asks for: a finished stroke (write), something
 * removed (erase), or a new or different page (page). Calls `onDone` once.
 */
export function watchGesture(
  step: GestureStep,
  engine: CanvasEngine,
  session: BoardSession,
  onDone: () => void,
): () => void {
  let fired = false;
  const done = () => {
    if (fired) return;
    fired = true;
    onDone();
  };
  if (step === 'page') {
    const start = session.getState();
    return session.subscribe(() => {
      const s = session.getState();
      if (s.pageIds.length !== start.pageIds.length || s.currentPageId !== start.currentPageId)
        done();
    });
  }
  const baseline = engine.elementIds().length;
  return engine.onSceneChange((_scene, info) => {
    if (!info.settled) return;
    const count = engine.elementIds().length;
    if (step === 'write' ? count > baseline : count < baseline) done();
  });
}

interface Props {
  engine: CanvasEngine;
  session: BoardSession;
  mode: ModeId;
  language: string;
  onMode: (m: ModeId) => void;
  onLanguage: (lang: string) => void;
  /** Finished or skipped */
  onFinish: () => void;
}

/**
 * The 60-second first-launch flow: pick a mode, pick a language, try three gestures. It floats at
 * the top and never blocks the board, so the pen works from the first second and the guided steps
 * use the real board. Skip ends it at any time.
 */
export function Onboarding({
  engine,
  session,
  mode,
  language,
  onMode,
  onLanguage,
  onFinish,
}: Props) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [success, setSuccess] = useState(false);
  const step = ONBOARDING_STEPS[index];
  const next = () => {
    setSuccess(false);
    setIndex((i) => Math.min(i + 1, ONBOARDING_STEPS.length - 1));
  };

  useEffect(() => {
    if (step !== 'write' && step !== 'erase' && step !== 'page') return;
    let timer = 0;
    const stop = watchGesture(step, engine, session, () => {
      setSuccess(true);
      timer = window.setTimeout(() => {
        setSuccess(false);
        setIndex((i) => i + 1);
      }, 900);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [step, engine, session]);

  const languages = availableLanguages();
  const total = ONBOARDING_STEPS.length - 1;

  return (
    <section
      className={`bx-onboarding bx-panel bx-onboarding--${step}`}
      role="dialog"
      aria-modal="false"
      aria-label={t('onboarding.label')}
      data-testid="onboarding"
      data-step={step}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {step !== 'done' && (
        <div className="bx-onboarding__top">
          <span className="bx-muted">{t('onboarding.step', { n: index + 1, total })}</span>
          <ol className="bx-dots" aria-hidden="true">
            {ONBOARDING_STEPS.slice(0, total).map((s, i) => (
              <li
                key={s}
                className={i < index ? 'is-done' : i === index ? 'is-current' : undefined}
              />
            ))}
          </ol>
          <button className="bx-btn bx-btn--text" onClick={onFinish}>
            {t('onboarding.skip')}
          </button>
        </div>
      )}

      {step === 'mode' && (
        <>
          <h2>{t('onboarding.welcome', { app: t('app.name') })}</h2>
          <p>{t('onboarding.modeQuestion')}</p>
          <ModePicker
            value={mode}
            onChange={(m) => {
              onMode(m);
              next();
            }}
          />
        </>
      )}

      {step === 'language' && (
        <>
          <h2>{t('onboarding.languageQuestion')}</h2>
          <div className="bx-chips" role="radiogroup" aria-label={t('onboarding.languageQuestion')}>
            {languages.map((l) => (
              <button
                key={l.code}
                role="radio"
                aria-checked={l.code === language}
                lang={l.code}
                className={`bx-chip bx-chip--big${l.code === language ? ' is-active' : ''}`}
                onClick={() => {
                  onLanguage(l.code);
                  next();
                }}
              >
                {l.name}
              </button>
            ))}
          </div>
        </>
      )}

      {(step === 'write' || step === 'erase' || step === 'page') && (
        <div className="bx-onboarding__gesture" aria-live="polite">
          {success ? (
            <h2 className="bx-onboarding__great">
              <Icon name="check" width={32} height={32} /> {t('onboarding.great')}
            </h2>
          ) : (
            <>
              <h2>{t(STEP_TEXT[step].title)}</h2>
              <p>{t(STEP_TEXT[step].hint)}</p>
              <div className="bx-row">
                <button className="bx-btn bx-btn--text" onClick={next}>
                  {t('onboarding.skipStep')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'done' && (
        <>
          <h2>
            <Icon name="check" width={32} height={32} /> {t('onboarding.doneTitle')}
          </h2>
          <p>{t('onboarding.doneHint')}</p>
          <button className="bx-btn bx-btn--primary bx-btn--wide" onClick={onFinish} autoFocus>
            {t('onboarding.start')}
          </button>
        </>
      )}
    </section>
  );
}
