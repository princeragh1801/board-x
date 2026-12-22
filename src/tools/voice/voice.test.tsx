import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Timer } from '../classroom/Timer';
import { requestTimer } from '../classroom/timerRequests';
import { matchCommand, normalizeSpeech, spokenDuration, VOICE_COMMANDS } from './commands';
import { VoiceBar } from './VoiceControl';
import { speechLang } from './recognizer';

describe('voice commands', () => {
  const cases: [string, string, number?][] = [
    // English
    ['Next page', 'next-page'],
    ['go to the next slide please', 'next-page'],
    ['previous page', 'previous-page'],
    ['go back', 'previous-page'],
    ['add a page', 'new-page'],
    ['start a 5 minute timer', 'timer', 5 * 60_000],
    ['timer for two minutes', 'timer', 2 * 60_000],
    ['30 second timer', 'timer', 30_000],
    ['start the stopwatch', 'stopwatch'],
    ['undo', 'undo'],
    ['redo that', 'redo'],
    ['pen', 'pen'],
    ['highlighter pen', 'highlighter'],
    ['eraser', 'eraser'],
    ['pick a name', 'pick-name'],
    ['spin the wheel', 'spinner'],
    ['roll the dice', 'dice'],
    ['spotlight', 'spotlight'],
    ['show graph paper', 'graph-paper'],
    ['stop listening', 'stop-listening'],
    // Hindi
    ['अगला पेज', 'next-page'],
    ['अगले पन्ने पर जाओ', 'next-page'],
    ['पिछला पेज', 'previous-page'],
    ['नया पेज', 'new-page'],
    ['पाँच मिनट का टाइमर', 'timer', 5 * 60_000],
    ['टाइमर १० मिनट', 'timer', 10 * 60_000],
    ['वापस करो', 'undo'],
    ['रबर', 'eraser'],
    ['नाम चुनो', 'pick-name'],
    ['पासा फेंको', 'dice'],
    ['सुनना बंद करो', 'stop-listening'],
    // English words heard by a Hindi recogniser (written in Devanagari)
    ['नेक्स्ट पेज', 'next-page'],
    ['इरेज़र', 'eraser'],
    ['स्टॉपवॉच', 'stopwatch'],
  ];

  it.each(cases)('“%s” → %s', (said, id, ms) => {
    const c = matchCommand(said);
    expect(c?.id).toBe(id);
    if (ms) expect(c?.ms).toBe(ms);
  });

  it('has more than ten commands, in English and Hindi', () => {
    expect(VOICE_COMMANDS.length).toBeGreaterThanOrEqual(10);
    const hit = new Set(cases.map(([said]) => matchCommand(said)?.id).filter(Boolean));
    expect(hit.size).toBe(VOICE_COMMANDS.length);
  });

  it('ignores ordinary speech, and a timer with no time is 5 minutes', () => {
    for (const said of [
      'the mitochondria is the powerhouse of the cell',
      'नमस्ते बच्चों',
      '',
      'open',
    ]) {
      expect(matchCommand(said)).toBeNull();
    }
    expect(matchCommand('start a timer')).toEqual({ id: 'timer', ms: 5 * 60_000 });
    expect(spokenDuration('in a minute')).toBe(60_000);
    expect(normalizeSpeech('  Next,  PAGE! ')).toBe('next page');
    expect(normalizeSpeech('पाँच ज़रा')).toBe('पांच जरा');
    expect(speechLang('hi')).toBe('hi-IN');
    expect(speechLang('ta')).toBe('en-IN');
  });
});

/** A stand-in for the browser's speech recognition */
class FakeRecognition {
  static instance: FakeRecognition | null = null;
  static available: ((o: unknown) => Promise<string>) | undefined = async () => 'available';
  lang = '';
  continuous = false;
  interimResults = true;
  maxAlternatives = 1;
  processLocally?: boolean;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  start() {
    FakeRecognition.instance = this;
  }
  stop() {}
  abort() {
    FakeRecognition.instance = null;
  }
  say(...alternatives: string[]) {
    const result = Object.assign(
      alternatives.map((transcript) => ({ transcript })),
      { isFinal: true },
    );
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
}

describe('voice bar', () => {
  beforeEach(() => {
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
    FakeRecognition.available = async () => 'available';
    localStorage.clear();
  });
  afterEach(() => {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it('listens on the device, runs commands and says what it heard', async () => {
    const onCommand = vi.fn();
    render(<VoiceBar uiLanguage="hi" onCommand={onCommand} onClose={() => undefined} />);
    expect(await screen.findByText(/Listening/)).toBeInTheDocument();
    const rec = FakeRecognition.instance!;
    expect(rec).toMatchObject({ lang: 'hi-IN', continuous: true, processLocally: true });

    act(() => rec.say('अगला पेज'));
    expect(onCommand).toHaveBeenLastCalledWith({ id: 'next-page' });
    expect(screen.getByTestId('voice-heard')).toHaveAttribute('data-ok', 'true');
    // The best alternative that is a command wins
    act(() => rec.say('next age', 'next page'));
    expect(onCommand).toHaveBeenCalledTimes(2);
    act(() => rec.say('नमस्ते बच्चों'));
    expect(onCommand).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('voice-heard')).toHaveAttribute('data-ok', 'false');
  });

  it('asks before using the online speech service, and remembers the answer', async () => {
    const user = userEvent.setup();
    FakeRecognition.available = undefined;
    const { unmount } = render(
      <VoiceBar uiLanguage="en" onCommand={() => undefined} onClose={() => undefined} />,
    );
    expect(await screen.findByText(/sent to that service/)).toBeInTheDocument();
    expect(FakeRecognition.instance).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Use online speech' }));
    expect(await screen.findByText(/online speech$/)).toBeInTheDocument();
    expect(FakeRecognition.instance?.processLocally).toBeUndefined();
    unmount();
    expect(FakeRecognition.instance).toBeNull();

    render(<VoiceBar uiLanguage="en" onCommand={() => undefined} onClose={() => undefined} />);
    expect(await screen.findByText(/Listening/)).toBeInTheDocument();
  });

  it('says so when the microphone is blocked or the browser cannot listen', async () => {
    render(<VoiceBar uiLanguage="en" onCommand={() => undefined} onClose={() => undefined} />);
    await screen.findByText(/Listening/);
    act(() => FakeRecognition.instance!.onerror!({ error: 'not-allowed' }));
    expect(screen.getByTestId('voice-status')).toHaveTextContent('microphone is blocked');
  });
});

describe('timer from a voice command', () => {
  it('starts counting down from the time asked for', () => {
    requestTimer(2 * 60_000);
    render(<Timer />);
    expect(screen.getByRole('timer')).toHaveTextContent('2:00');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });
});
