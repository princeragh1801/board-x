import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { TypeInLanguage, defaultTypingLanguage } from '../tools/typing/TypeInLanguage';
import { LANGUAGES } from './languages';
import { canTransliterate, transliterate } from './transliterate';

describe('phonetic typing', () => {
  it('writes Hindi the way it sounds, joining consonants', () => {
    expect(transliterate('namaste', 'hi')).toBe('नमस्ते');
    expect(transliterate('kamal', 'hi')).toBe('कमल');
    expect(transliterate('bhaarat', 'hi')).toBe('भारत');
    expect(transliterate('vidyaalaya', 'hi')).toBe('विद्यालय');
    expect(transliterate('shikShak', 'hi')).toBe('शिक्षक');
    // n before g joins (न्ग); the nasal mark is typed with M
    expect(transliterate('aaj ham padhenge|', 'hi')).toBe('आज हम पधेन्गे।');
    expect(transliterate('hiMdee', 'hi')).toBe('हिंदी');
  });

  it('ends Sanskrit words with a virama', () => {
    expect(transliterate('bhagavaan', 'sa')).toBe('भगवान्');
  });

  it('writes every Brahmic script with its own letters', () => {
    expect(transliterate('namaste', 'bn')).toBe('নমস্তে');
    expect(transliterate('ghar', 'as')).toBe('ঘৰ');
    expect(transliterate('bhaarat', 'pa')).toBe('ਭਾਰਤ');
    expect(transliterate('namaste', 'gu')).toBe('નમસ્તે');
    expect(transliterate('vidyaalaya', 'or')).toBe('ୱିଦ୍ୟାଲୟ');
    expect(transliterate('namaste', 'te')).toBe('నమస్తే');
    expect(transliterate('kamal', 'kn')).toBe('ಕಮಲ್');
    expect(transliterate('namaste', 'ml')).toBe('നമസ്തേ');
  });

  it('follows Tamil spelling: one letter per group of stops, ந and ன', () => {
    expect(transliterate('bhaarat', 'ta')).toBe('பாரத்');
    expect(transliterate('avan', 'ta')).toBe('அவன்');
    expect(transliterate('naan', 'ta')).toBe('நான்');
    expect(transliterate('tamizh', 'ta')).toBe('தமிழ்');
  });

  it('writes Meetei Mayek with closing letters, and Ol Chiki letter by letter', () => {
    expect(transliterate('meeteilon', 'mni')).toBe('ꯃꯤꯇꯩꯂꯣꯟ');
    expect(transliterate('kamal', 'mni')).toBe('ꯀꯃꯜ');
    expect(transliterate('santaRi', 'sat')).toBe('ᱥᱟᱱᱛᱟᱲᱤ');
    expect(transliterate('ghar', 'sat')).toBe('ᱜᱷᱟᱨ');
  });

  it('writes Urdu, Sindhi and Kashmiri in Perso-Arabic, vowels by position', () => {
    expect(transliterate('kitaab', 'ur')).toBe('کتاب');
    expect(transliterate('ghar', 'ur')).toBe('گھر');
    expect(transliterate('aaj', 'ur')).toBe('آج');
    expect(transliterate('kya?', 'ur')).toBe('کیا؟');
    expect(transliterate('kitaab', 'sd')).toBe('ڪتاب');
    expect(transliterate('kitaab', 'ks')).toBe('کتاب');
  });

  it('leaves other text alone, and English has no typing scheme', () => {
    expect(transliterate('नमस्ते 123, ok', 'hi')).toBe('नमस्ते 123, ओक');
    expect(transliterate('hello', 'en')).toBe('hello');
    expect(canTransliterate('en')).toBe(false);
    for (const l of LANGUAGES.filter((x) => x.code !== 'en')) {
      expect(canTransliterate(l.code)).toBe(true);
      // Every language's output is in its own script
      expect(transliterate('namaste', l.code)).toMatch(new RegExp(`\\p{Script=${l.script}}`, 'u'));
    }
  });
});

describe('type in your language', () => {
  it('starts in the UI language (Hindi for English), shows the script and puts it on the board', async () => {
    expect(defaultTypingLanguage('ta')).toBe('ta');
    expect(defaultTypingLanguage('en')).toBe('hi');
    const user = userEvent.setup();
    const engine = new FakeCanvasEngine();
    const add = vi.spyOn(engine, 'addItems');
    const onClose = vi.fn();
    render(<TypeInLanguage engine={engine} uiLanguage="en" onClose={onClose} />);
    expect(screen.getByTestId('typing-place')).toBeDisabled();
    expect(screen.getByText(/“namaste” becomes नमस्ते/)).toBeInTheDocument();
    await user.type(screen.getByTestId('typing-input'), 'bhaarat');
    expect(screen.getByTestId('typing-output')).toHaveTextContent('भारत');
    await user.selectOptions(screen.getByTestId('typing-lang'), 'ur');
    const out = screen.getByTestId('typing-output');
    expect(out).toHaveTextContent('بھارت');
    expect(out).toHaveAttribute('dir', 'rtl');
    expect(out).toHaveAttribute('lang', 'ur');
    await user.click(screen.getByTestId('typing-place'));
    expect(add).toHaveBeenCalledWith([
      expect.objectContaining({ kind: 'text', text: 'بھارت', font: 'sans' }),
    ]);
    expect(onClose).toHaveBeenCalled();
  });
});
