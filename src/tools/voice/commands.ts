/**
 * Voice commands (T34): what the teacher said → a board action. English and Hindi, including
 * English words heard by a Hindi recogniser and written in Devanagari ("नेक्स्ट पेज"), which
 * is how many teachers really speak. Pure text matching: works the same with any recogniser.
 */

export type VoiceCommandId =
  | 'next-page'
  | 'previous-page'
  | 'new-page'
  | 'timer'
  | 'stopwatch'
  | 'undo'
  | 'redo'
  | 'highlighter'
  | 'pen'
  | 'eraser'
  | 'pick-name'
  | 'spinner'
  | 'dice'
  | 'spotlight'
  | 'graph-paper'
  | 'stop-listening';

export interface VoiceCommand {
  id: VoiceCommandId;
  /** For the timer: how long, if said (default 5 minutes) */
  ms?: number;
}

/** Lower case, no punctuation, one space; Hindi spelling variants made the same. */
export function normalizeSpeech(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u093c/g, '') // nukta: ज़ → ज, ड़ → ड
    .replace(/\u0901/g, '\u0902') // chandrabindu → anusvara: पाँच → पांच
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[.,!?;:।॥"'’‘“”()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  छह: 6,
  छः: 6,
  छे: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  ग्यारह: 11,
  बारह: 12,
  पंद्रह: 15,
  पन्द्रह: 15,
  बीस: 20,
  पच्चीस: 25,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  साठ: 60,
};

const MINUTE = /^(minutes?|mins?|मिनट|मिनिट)$/;
const SECOND = /^(seconds?|secs?|सेकंड|सेकेंड|सेकण्ड)$/;

/** "5 minute", "two minutes", "पांच मिनट", "30 seconds" → milliseconds, or null. */
export function spokenDuration(text: string): number | null {
  const words = normalizeSpeech(text).split(' ');
  for (let i = 0; i < words.length; i++) {
    const unit = MINUTE.test(words[i]) ? 60_000 : SECOND.test(words[i]) ? 1000 : 0;
    if (!unit || i === 0) continue;
    const w = words[i - 1];
    const n = /^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w];
    if (n) return n * unit;
  }
  return null;
}

// Written in normalised form (no nukta, anusvara for chandrabindu). Order matters: the first match
// wins, so "stopwatch" comes before "stop listening" and "highlighter pen" before "pen".
const PATTERNS: [VoiceCommandId, RegExp][] = [
  ['stopwatch', /stop ?watch|स्टॉप ?वॉच|स्टाप ?वाच/],
  ['stop-listening', /\bstop listening\b|\bstop voice\b|सुनना बंद|आवाज बंद/],
  ['timer', /\btimer\b|\bcount ?down\b|टाइमर|टाईमर/],
  [
    'next-page',
    /\bnext( page| slide)?\b|\bpage forward\b|अगल[ाे] (पेज|पन्ना|पन्ने|पृष्ठ|स्लाइड)|आगे (जाओ|चलो|बढो)|नेक्स्ट/,
  ],
  [
    'previous-page',
    /\b(previous|last)( page| slide)\b|\bgo back\b|\bprevious\b|पिछल[ाे] (पेज|पन्ना|पन्ने|पृष्ठ|स्लाइड)|पीछे (जाओ|चलो)|प्रीवियस/,
  ],
  ['new-page', /\b(new|blank|add a|another) page\b|नया (पेज|पन्ना|पृष्ठ)|पेज जोडो|न्यू पेज/],
  ['undo', /\bundo\b|अन ?डू|वापस (करो|लो|लें)|पहले जैसा/],
  ['redo', /\bredo\b|री ?डू|दोबारा करो|फिर से करो/],
  ['highlighter', /\bhighlight(er)?\b|हाइलाइट|हाईलाइट/],
  ['eraser', /\b(eraser|rubber|erase)\b|रबर|इरेजर|मिटाओ|मिटाने/],
  ['pen', /\b(pen|marker)\b|पेन|कलम/],
  [
    'pick-name',
    /\b(pick|choose)( a)? (name|student)\b|\bname picker\b|नाम (चुनो|निकालो)|किसी को चुनो|नेम पिकर/,
  ],
  ['spinner', /\bspin(ner)?\b|\bwheel\b|स्पिनर|पहिया|चक्र घुमाओ/],
  ['dice', /\b(dice|die)\b|\broll\b|पासा|डाइस/],
  ['spotlight', /\bspot ?light\b|स्पॉटलाइट|स्पाटलाइट/],
  ['graph-paper', /\bgraph paper\b|\bgrid\b|ग्राफ पेपर/],
];

/** The command in what was said, or null if there isn't one. */
export function matchCommand(said: string): VoiceCommand | null {
  const text = normalizeSpeech(said);
  if (!text) return null;
  for (const [id, re] of PATTERNS) {
    if (!re.test(text)) continue;
    if (id === 'timer') return { id, ms: spokenDuration(text) ?? 5 * 60_000 };
    return { id };
  }
  return null;
}

/** Every command, for tests and help */
export const VOICE_COMMANDS: readonly VoiceCommandId[] = PATTERNS.map(([id]) => id);
