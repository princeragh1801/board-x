import type { SpokenLine } from '../../replay/lesson';
import { VoiceListener, onlineAllowed, voiceAvailability } from '../voice/recognizer';
import { onHeard, onVoiceCommandsListening, voiceCommandsListening } from '../voice/speechTap';

/** Speech recognition languages for transcripts (Indian English for English) */
const TRANSCRIPT_LANGS: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  bn: 'bn-IN',
};

export function transcriptLang(uiLanguage: string): string {
  return TRANSCRIPT_LANGS[uiLanguage] ?? 'en-IN';
}

/**
 * A phrase is reported when it ends; it is placed this much earlier, so jumping to it in the
 * replay plays it from about its start.
 */
export const PHRASE_LEAD_MS = 3000;

/**
 * Turns what the teacher says during a recording into text, phrase by phrase, so the lesson can
 * be searched later. Uses on-device recognition; the online service only if the teacher already
 * agreed to it for voice commands. Without either it records no transcript.
 */
export class LessonTranscriber {
  private readonly lines: SpokenLine[] = [];
  private readonly t0: number;
  private own: VoiceListener | null = null;
  private failed = false;
  private stopped = false;
  private readonly unsubs: (() => void)[] = [];

  constructor(
    private readonly lang: string,
    /** How this device can listen: null means only through voice commands */
    private readonly mode: 'local' | 'online' | null,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.t0 = now();
    this.unsubs.push(onHeard((text) => this.add(text)));
    this.unsubs.push(onVoiceCommandsListening(() => this.update()));
    this.update();
  }

  /** Start for the UI language, checking how this device can listen. */
  static async start(uiLanguage: string): Promise<LessonTranscriber> {
    const lang = transcriptLang(uiLanguage);
    const a = await voiceAvailability(lang).catch(() => 'none' as const);
    const mode = a === 'local' ? 'local' : a !== 'none' && onlineAllowed() ? 'online' : null;
    return new LessonTranscriber(lang, mode);
  }

  private add(text: string): void {
    const clean = text.trim();
    if (this.stopped || !clean) return;
    this.lines.push({
      t: Math.max(0, Math.round(this.now() - this.t0 - PHRASE_LEAD_MS)),
      text: clean,
    });
  }

  /** Listen ourselves unless voice commands are listening already */
  private update(): void {
    const want = !this.stopped && !this.failed && !!this.mode && !voiceCommandsListening();
    if (want && !this.own) {
      this.own = new VoiceListener(
        this.lang,
        this.mode === 'local',
        (alts) => this.add(alts[0]),
        () => {
          this.failed = true;
          this.own = null;
        },
      );
      this.own.start();
    } else if (!want && this.own) {
      this.own.stop();
      this.own = null;
    }
  }

  /** Is anything being turned into text? */
  get listening(): boolean {
    return !!this.own || voiceCommandsListening();
  }

  stop(): SpokenLine[] {
    this.stopped = true;
    this.update();
    this.unsubs.forEach((u) => u());
    return [...this.lines];
  }
}
