/**
 * Listening for voice commands with the browser's speech recognition (Web Speech API).
 * On-device recognition is used whenever the browser offers it (no audio leaves the device);
 * the browser's online speech service is used only if the teacher agreed to it.
 */

interface Alternative {
  transcript: string;
}
interface ResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [i: number]: Alternative;
}
interface ResultEvent {
  resultIndex: number;
  results: { readonly length: number; readonly [i: number]: ResultLike };
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: ResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = (new () => RecognitionLike) & {
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The recogniser language for the UI language (commands exist in English and Hindi). */
export function speechLang(uiLanguage: string): string {
  return uiLanguage === 'hi' || uiLanguage === 'mr' ? 'hi-IN' : 'en-IN';
}

/**
 * - local: on-device recognition is ready
 * - download: on-device recognition can be downloaded once (needs the internet that one time)
 * - online: only the browser's online speech service is available
 * - none: this browser can't listen
 */
export type VoiceAvailability = 'local' | 'download' | 'online' | 'none';

export async function voiceAvailability(lang: string): Promise<VoiceAvailability> {
  const C = recognitionClass();
  if (!C) return 'none';
  if (typeof C.available === 'function') {
    try {
      const state = await C.available({ langs: [lang], processLocally: true });
      if (state === 'available') return 'local';
      if (state === 'downloadable' || state === 'downloading') return 'download';
    } catch {
      // Older browsers: fall through to the online service
    }
  }
  return 'online';
}

/** Download on-device recognition for a language. */
export async function installLocalVoice(lang: string): Promise<boolean> {
  const C = recognitionClass();
  if (!C?.install) return false;
  try {
    return await C.install({ langs: [lang], processLocally: true });
  } catch {
    return false;
  }
}

const ONLINE_KEY = 'boardx.voice.online';

/** The teacher agreed to the browser's online speech service (asked once, for voice commands). */
export function onlineAllowed(): boolean {
  try {
    return localStorage.getItem(ONLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function allowOnline(): void {
  try {
    localStorage.setItem(ONLINE_KEY, '1');
  } catch {
    // Asked again next time
  }
}

export type ListenerError = 'denied' | 'network' | 'unsupported' | 'failed';

/**
 * Keeps listening until stopped (browsers end a session after some silence; it starts again).
 * Each finished phrase is reported with its alternative transcripts, best first.
 */
export class VoiceListener {
  private rec: RecognitionLike | null = null;
  private wanted = false;

  constructor(
    private readonly lang: string,
    private readonly local: boolean,
    private readonly onHeard: (alternatives: string[]) => void,
    private readonly onError: (e: ListenerError) => void,
  ) {}

  start(): void {
    const C = recognitionClass();
    if (!C) {
      this.onError('unsupported');
      return;
    }
    this.wanted = true;
    const rec = new C();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    if (this.local) rec.processLocally = true;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r.isFinal) continue;
        const alts = Array.from({ length: r.length }, (_, k) => r[k].transcript).filter(Boolean);
        if (alts.length) this.onHeard(alts);
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.wanted = false;
      this.onError(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'denied'
          : e.error === 'network'
            ? 'network'
            : e.error === 'language-not-supported'
              ? 'unsupported'
              : 'failed',
      );
    };
    rec.onend = () => {
      if (this.wanted && this.rec === rec) {
        try {
          rec.start();
        } catch {
          this.wanted = false;
          this.onError('failed');
        }
      }
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.wanted = false;
      this.onError('failed');
    }
  }

  stop(): void {
    this.wanted = false;
    const rec = this.rec;
    this.rec = null;
    try {
      rec?.abort();
    } catch {
      // Already stopped
    }
  }
}
