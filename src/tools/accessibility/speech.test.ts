import { pickVoice, speak, speechSupported } from './speech';

const voice = (lang: string, localService = true, name = lang) =>
  ({ lang, localService, name }) as SpeechSynthesisVoice;

test('picks the best installed voice for the UI language', () => {
  const voices = [
    voice('en-US'),
    voice('en-IN'),
    voice('hi-IN', false),
    voice('hi_IN'),
    voice('ta'),
  ];
  expect(pickVoice(voices, 'en')!.lang).toBe('en-IN');
  expect(pickVoice(voices, 'hi')!.lang).toBe('hi_IN');
  expect(pickVoice(voices, 'ta')!.lang).toBe('ta');
  expect(pickVoice(voices, 'bn')).toBeUndefined();
});

describe('speak', () => {
  const spoken: SpeechSynthesisUtterance[] = [];
  beforeEach(() => {
    spoken.length = 0;
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        lang = '';
        voice: SpeechSynthesisVoice | null = null;
        rate = 1;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: (u: SpeechSynthesisUtterance) => spoken.push(u),
        getVoices: () => [voice('hi-IN')],
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  });

  it('reads the text in the UI language with a matching voice', () => {
    expect(speechSupported()).toBe(true);
    expect(speak('  नमस्ते  ', 'hi')).toBe(true);
    expect(spoken[0]).toMatchObject({ text: 'नमस्ते', lang: 'hi-IN' });
    expect(spoken[0].voice!.lang).toBe('hi-IN');
  });

  it('does nothing when there is no text', () => {
    expect(speak('   ', 'en')).toBe(false);
    expect(spoken).toHaveLength(0);
  });
});

test('reports when speech is not available', () => {
  expect(speechSupported()).toBe(false);
  expect(speak('hello', 'en')).toBe(false);
});
