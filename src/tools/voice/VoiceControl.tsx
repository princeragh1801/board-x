import { useEffect, useRef, useState } from 'react';
import { useT, type MessageKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { matchCommand, type VoiceCommand } from './commands';
import {
  VoiceListener,
  installLocalVoice,
  speechLang,
  voiceAvailability,
  type ListenerError,
} from './recognizer';

const ONLINE_KEY = 'boardx.voice.online';

function onlineAllowed(): boolean {
  try {
    return localStorage.getItem(ONLINE_KEY) === '1';
  } catch {
    return false;
  }
}

function allowOnline(): void {
  try {
    localStorage.setItem(ONLINE_KEY, '1');
  } catch {
    // Asked again next time
  }
}

type Phase = 'checking' | 'downloading' | 'consent' | 'listening' | 'unavailable' | ListenerError;

const PHASE_TEXT: Record<Phase, MessageKey> = {
  checking: 'voice.checking',
  downloading: 'voice.downloading',
  consent: 'voice.consentTitle',
  listening: 'voice.listening',
  unavailable: 'voice.unavailable',
  denied: 'voice.denied',
  network: 'voice.network',
  unsupported: 'voice.unsupported',
  failed: 'voice.failed',
};

/**
 * Shown while voice commands are on: listens, says what it heard, and runs commands. It uses
 * on-device recognition when the browser has it; the online speech service only after the
 * teacher agrees.
 */
export function VoiceBar({
  uiLanguage,
  onCommand,
  onClose,
}: {
  uiLanguage: string;
  onCommand: (c: VoiceCommand) => void;
  onClose: () => void;
}) {
  const t = useT();
  const lang = speechLang(uiLanguage);
  const [phase, setPhase] = useState<Phase>('checking');
  const [mode, setMode] = useState<'local' | 'online' | null>(null);
  const [heard, setHeard] = useState<{ text: string; ok: boolean; key: number } | null>(null);
  const run = useRef(onCommand);
  useEffect(() => {
    run.current = onCommand;
  }, [onCommand]);

  useEffect(() => {
    let live = true;
    const online = () => (onlineAllowed() ? setMode('online') : setPhase('consent'));
    void voiceAvailability(lang).then(async (a) => {
      if (!live) return;
      if (a === 'local') setMode('local');
      else if (a === 'online') online();
      else if (a === 'none') setPhase('unavailable');
      else {
        setPhase('downloading');
        const ok = await installLocalVoice(lang);
        if (!live) return;
        if (ok) setMode('local');
        else online();
      }
    });
    return () => {
      live = false;
    };
  }, [lang]);

  useEffect(() => {
    if (!mode) return;
    let n = 0;
    const listener = new VoiceListener(
      lang,
      mode === 'local',
      (alternatives) => {
        // The first alternative that is a command wins ("next page" over "next age")
        const hit = alternatives
          .map((text) => ({ text, command: matchCommand(text) }))
          .find((x) => x.command);
        if (hit?.command) run.current(hit.command);
        setHeard({ text: hit?.text ?? alternatives[0], ok: !!hit, key: ++n });
      },
      (e) => setPhase(e),
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase('listening');
    listener.start();
    return () => listener.stop();
  }, [mode, lang]);

  return (
    <section
      className="bx-voice bx-panel"
      aria-label={t('voice.title')}
      data-testid="voice"
      data-phase={phase}
    >
      <span className="bx-voice__mic" aria-hidden="true">
        <Icon name="mic" />
      </span>
      <div className="bx-voice__text">
        <strong role="status" data-testid="voice-status">
          {t(PHASE_TEXT[phase])}
          {phase === 'listening' && mode && (
            <span className="bx-voice__mode">
              {' '}
              · {t(mode === 'local' ? 'voice.local' : 'voice.online')}
            </span>
          )}
        </strong>
        {phase === 'consent' ? (
          <span>{t('voice.consent')}</span>
        ) : heard ? (
          <span key={heard.key} data-testid="voice-heard" data-ok={heard.ok}>
            {t(heard.ok ? 'voice.heard' : 'voice.notCommand', { text: heard.text })}
          </span>
        ) : (
          phase === 'listening' && <span className="bx-muted">{t('voice.examples')}</span>
        )}
      </div>
      {phase === 'consent' && (
        <button
          className="bx-btn bx-btn--primary"
          onClick={() => {
            allowOnline();
            setMode('online');
          }}
          data-testid="voice-online"
        >
          {t('voice.useOnline')}
        </button>
      )}
      <button
        className="bx-btn"
        onClick={onClose}
        aria-label={t('voice.stop')}
        title={t('voice.stop')}
        data-testid="voice-stop"
      >
        <Icon name="close" />
      </button>
    </section>
  );
}
