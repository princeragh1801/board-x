/** BCP-47 tags to ask the speech engine for, per UI language (Indian English by default). */
const VOICE_LANG: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
  bn: 'bn-IN',
};

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Best installed voice for a language: exact tag, then same language, else the default. */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: string,
): SpeechSynthesisVoice | undefined {
  const tag = (VOICE_LANG[lang] ?? lang).toLowerCase();
  const base = tag.split('-')[0];
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  return (
    voices.find((v) => norm(v) === tag && v.localService) ??
    voices.find((v) => norm(v) === tag) ??
    voices.find((v) => norm(v).split('-')[0] === base)
  );
}

/**
 * Read text aloud with the device's own speech engine (works offline where the OS has voices).
 * Returns false when there is nothing to read or speech isn't available.
 */
export function speak(text: string, lang: string): boolean {
  const clean = text.trim();
  if (!clean || !speechSupported()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = VOICE_LANG[lang] ?? lang;
  const voice = pickVoice(synth.getVoices(), lang);
  if (voice) utterance.voice = voice;
  utterance.rate = 0.95;
  synth.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}
