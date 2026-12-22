import type { Page } from '@playwright/test';

/**
 * The browser's speech recognition, faked: on-device recognition is "available", and the test
 * says phrases with `window.__say(...)` as if the teacher had spoken them.
 */
export async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      static available = async () => 'available';
      lang = '';
      continuous = false;
      interimResults = true;
      maxAlternatives = 1;
      processLocally = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        (window as unknown as { __rec: FakeRecognition | null }).__rec = this;
      }
      stop() {}
      abort() {
        (window as unknown as { __rec: FakeRecognition | null }).__rec = null;
      }
    }
    const w = window as unknown as Record<string, unknown>;
    w.SpeechRecognition = FakeRecognition;
    w.__say = (text: string) => {
      const rec = w.__rec as FakeRecognition | null;
      const result = Object.assign([{ transcript: text }], { isFinal: true });
      rec?.onresult?.({ resultIndex: 0, results: [result] });
      return !!rec;
    };
  });
}
