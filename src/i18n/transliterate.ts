/**
 * Phonetic typing: Latin letters typed on any keyboard become an Indian script ("namaste" →
 * नमस्ते, નમસ્તે, நமஸ்தே, نمستے). Works offline, by rules — no dictionary, so it spells what is
 * typed rather than guessing words.
 *
 * Scheme (the same for every language): vowels a aa i ee u oo e ai o au; consonants as they
 * sound (k kh g gh ch chh j jh t th d dh n p ph f b bh m y r l v/w sh s h); capitals for the
 * hard sounds (T Th D Dh N for ट ठ ड ढ ण, Sh for ष, L for ळ, R for ड़); x = क्ष, gy = ज्ञ;
 * M, H and ~ for the nasal and breath marks; | and || for full stops in Brahmic scripts.
 * Two consonants in a row join ("namaste": स्त).
 */

type VowelForms = readonly [independent: string, sign: string];

interface Abugida {
  kind: 'abugida';
  consonants: Record<string, string>;
  vowels: Record<string, VowelForms>;
  marks: Record<string, string>;
  virama: string;
  /** A consonant ending a word keeps its inherent "a" (Hindi "kamal" कमल) or gets a virama */
  finalInherent: boolean;
  /** Letters for a consonant that closes a syllable (Meetei Mayek lonsum) */
  closing?: Record<string, string>;
}

interface Alphabet {
  kind: 'alphabet';
  /** Latin → letters; longest match first */
  letters: Record<string, string>;
  /** Arabic script: vowels written differently at the start, middle and end of a word */
  vowels?: Record<string, readonly [initial: string, medial: string, final: string]>;
}

type Scheme = Abugida | Alphabet;

// Devanagari: the model for the other Brahmic scripts --------------------------------------
const DEV_CONSONANTS: Record<string, string> = {
  k: 'क',
  kh: 'ख',
  g: 'ग',
  gh: 'घ',
  NG: 'ङ',
  c: 'च',
  ch: 'च',
  chh: 'छ',
  Ch: 'छ',
  j: 'ज',
  jh: 'झ',
  NY: 'ञ',
  T: 'ट',
  Th: 'ठ',
  D: 'ड',
  Dh: 'ढ',
  N: 'ण',
  t: 'त',
  th: 'थ',
  d: 'द',
  dh: 'ध',
  n: 'न',
  p: 'प',
  ph: 'फ',
  f: 'फ़',
  b: 'ब',
  bh: 'भ',
  m: 'म',
  y: 'य',
  r: 'र',
  l: 'ल',
  L: 'ळ',
  v: 'व',
  w: 'व',
  sh: 'श',
  Sh: 'ष',
  s: 'स',
  h: 'ह',
  x: 'क्ष',
  gy: 'ज्ञ',
  z: 'ज़',
  q: 'क़',
  R: 'ड़',
  Rh: 'ढ़',
};
const DEV_VOWELS: Record<string, VowelForms> = {
  a: ['अ', ''],
  aa: ['आ', 'ा'],
  A: ['आ', 'ा'],
  i: ['इ', 'ि'],
  ee: ['ई', 'ी'],
  ii: ['ई', 'ी'],
  I: ['ई', 'ी'],
  u: ['उ', 'ु'],
  oo: ['ऊ', 'ू'],
  uu: ['ऊ', 'ू'],
  U: ['ऊ', 'ू'],
  e: ['ए', 'े'],
  ai: ['ऐ', 'ै'],
  o: ['ओ', 'ो'],
  au: ['औ', 'ौ'],
  ou: ['औ', 'ौ'],
  '.r': ['ऋ', 'ृ'],
};
const DEV_MARKS: Record<string, string> = { M: 'ं', H: 'ः', '~': 'ँ', '||': '॥', '|': '।' };

const devanagari = (finalInherent: boolean): Abugida => ({
  kind: 'abugida',
  consonants: DEV_CONSONANTS,
  vowels: DEV_VOWELS,
  marks: DEV_MARKS,
  virama: '्',
  finalInherent,
});

/** Brahmic scripts share Devanagari's layout, each in its own Unicode block */
const BLOCKS: Record<string, number> = {
  Bengali: 0x0980,
  Gurmukhi: 0x0a00,
  Gujarati: 0x0a80,
  Oriya: 0x0b00,
  Tamil: 0x0b80,
  Telugu: 0x0c00,
  Kannada: 0x0c80,
  Malayalam: 0x0d00,
};

/** Sounds a script doesn't have, written with the nearest one it does (Devanagari letters) */
const NEAREST: Record<string, string> = {
  ष: 'श',
  श: 'स',
  ळ: 'ल',
  व: 'ब',
  ऋ: 'रि',
  'ृ': 'ि',
  'ँ': 'ं',
  ङ: 'न',
  ञ: 'न',
  'ं': 'म्',
};
/** Tamil writes each group of stops with one letter */
const TAMIL_FOLD: Record<string, string> = {
  ख: 'क',
  ग: 'क',
  घ: 'क',
  छ: 'च',
  झ: 'ज',
  ठ: 'ट',
  ड: 'ट',
  ढ: 'ट',
  थ: 'त',
  द: 'त',
  ध: 'त',
  फ: 'प',
  ब: 'प',
  भ: 'प',
  ड़: 'ट',
  ढ़: 'ट',
  फ़: 'प',
  ज़: 'ज',
  क़: 'क',
  'ं': 'म्',
  'ँ': 'म्',
};

/** Rewrite Devanagari letters into another Brahmic script */
function fromDevanagari(
  text: string,
  script: string,
  overrides: Record<string, string> = {},
): string {
  const base = BLOCKS[script];
  const isScript = new RegExp(`^\\p{Script=${script}}$|^\\p{M}$`, 'u');
  const one = (ch: string, depth = 0): string => {
    if (overrides[ch] !== undefined) return overrides[ch];
    const code = ch.codePointAt(0)!;
    if (code < 0x0900 || code > 0x097f) return ch;
    const mapped = String.fromCodePoint(base + code - 0x0900);
    // An unassigned code point has no script: use the nearest sound instead
    if (isScript.test(mapped) && new RegExp(`\\p{Script=${script}}`, 'u').test(mapped))
      return mapped;
    const near = NEAREST[ch];
    if (near && depth < 3) return [...near].map((c) => one(c, depth + 1)).join('');
    return '';
  };
  const folded = script === 'Tamil' ? [...text].map((c) => TAMIL_FOLD[c] ?? c).join('') : text;
  // Nukta letters (फ़) come apart into letter + nukta first
  return [...folded.normalize('NFD')]
    .map((c) => one(c))
    .join('')
    .normalize('NFC');
}

function brahmic(
  script: string,
  finalInherent: boolean,
  overrides: Record<string, string> = {},
): Abugida {
  const conv = (s: string) => fromDevanagari(s, script, overrides);
  const consonants = Object.fromEntries(
    Object.entries(DEV_CONSONANTS).map(([k, v]) => [k, conv(v)]),
  );
  const vowels = Object.fromEntries(
    Object.entries(DEV_VOWELS).map(([k, [ind, sign]]) => [k, [conv(ind), conv(sign)] as const]),
  );
  const marks: Record<string, string> = {
    ...Object.fromEntries(Object.entries(DEV_MARKS).map(([k, v]) => [k, conv(v)])),
    // Most of these scripts use the danda from Devanagari
    '|': '।',
    '||': '॥',
  };
  if (script === 'Tamil' || script === 'Malayalam' || script === 'Telugu' || script === 'Kannada') {
    marks['|'] = '.';
    marks['||'] = '.';
  }
  return { kind: 'abugida', consonants, vowels, marks, virama: conv('्'), finalInherent };
}

// Tamil: "n" is ந at the start of a word and ன inside it (handled in `transliterate`)
const TAMIL_EXTRA = { zh: 'ழ', rr: 'ற' };

// Meetei Mayek -------------------------------------------------------------------------------
const MEETEI: Abugida = {
  kind: 'abugida',
  consonants: {
    k: 'ꯀ',
    kh: 'ꯈ',
    g: 'ꯒ',
    gh: 'ꯘ',
    ng: 'ꯉ',
    c: 'ꯆ',
    ch: 'ꯆ',
    j: 'ꯖ',
    jh: 'ꯓ',
    t: 'ꯇ',
    th: 'ꯊ',
    T: 'ꯇ',
    Th: 'ꯊ',
    d: 'ꯗ',
    dh: 'ꯙ',
    D: 'ꯗ',
    Dh: 'ꯙ',
    n: 'ꯅ',
    N: 'ꯅ',
    p: 'ꯄ',
    ph: 'ꯐ',
    f: 'ꯐ',
    b: 'ꯕ',
    bh: 'ꯚ',
    m: 'ꯃ',
    y: 'ꯌ',
    r: 'ꯔ',
    l: 'ꯂ',
    v: 'ꯋ',
    w: 'ꯋ',
    s: 'ꯁ',
    sh: 'ꯁ',
    Sh: 'ꯁ',
    h: 'ꯍ',
  },
  vowels: {
    a: ['ꯑ', ''],
    aa: ['ꯑꯥ', 'ꯥ'],
    A: ['ꯑꯥ', 'ꯥ'],
    i: ['ꯏ', 'ꯤ'],
    ee: ['ꯏ', 'ꯤ'],
    I: ['ꯏ', 'ꯤ'],
    u: ['ꯎ', 'ꯨ'],
    oo: ['ꯎ', 'ꯨ'],
    U: ['ꯎ', 'ꯨ'],
    e: ['ꯑꯦ', 'ꯦ'],
    ei: ['ꯑꯩ', 'ꯩ'],
    ai: ['ꯑꯩ', 'ꯩ'],
    o: ['ꯑꯣ', 'ꯣ'],
    ou: ['ꯑꯧ', 'ꯧ'],
    au: ['ꯑꯧ', 'ꯧ'],
  },
  marks: { M: 'ꯪ', '|': '꯫', '||': '꯫' },
  virama: '꯭',
  finalInherent: false,
  closing: { k: 'ꯛ', l: 'ꯜ', m: 'ꯝ', p: 'ꯞ', n: 'ꯟ', t: 'ꯠ', ng: 'ꯡ' },
};

// Ol Chiki (Santali): every sound is a letter ---------------------------------------------
const OL_CHIKI: Alphabet = {
  kind: 'alphabet',
  letters: {
    a: 'ᱟ',
    aa: 'ᱟ',
    o: 'ᱳ',
    O: 'ᱚ',
    i: 'ᱤ',
    ee: 'ᱤ',
    u: 'ᱩ',
    oo: 'ᱩ',
    e: 'ᱮ',
    k: 'ᱠ',
    g: 'ᱜ',
    ng: 'ᱝ',
    c: 'ᱪ',
    ch: 'ᱪ',
    j: 'ᱡ',
    ny: 'ᱧ',
    t: 'ᱛ',
    T: 'ᱴ',
    d: 'ᱫ',
    D: 'ᱰ',
    n: 'ᱱ',
    N: 'ᱬ',
    p: 'ᱯ',
    b: 'ᱵ',
    m: 'ᱢ',
    y: 'ᱭ',
    r: 'ᱨ',
    R: 'ᱲ',
    rr: 'ᱲ',
    l: 'ᱞ',
    w: 'ᱣ',
    v: 'ᱶ',
    s: 'ᱥ',
    sh: 'ᱥ',
    h: 'ᱦ',
    kh: 'ᱠᱷ',
    gh: 'ᱜᱷ',
    chh: 'ᱪᱷ',
    jh: 'ᱡᱷ',
    th: 'ᱛᱷ',
    Th: 'ᱴᱷ',
    dh: 'ᱫᱷ',
    Dh: 'ᱰᱷ',
    ph: 'ᱯᱷ',
    bh: 'ᱵᱷ',
    '.': '᱾',
    '?': '?',
  },
};

// Perso-Arabic: Urdu, and Kashmiri and Sindhi with their own letters ------------------------
const URDU_LETTERS: Record<string, string> = {
  b: 'ب',
  bh: 'بھ',
  p: 'پ',
  ph: 'پھ',
  t: 'ت',
  th: 'تھ',
  T: 'ٹ',
  Th: 'ٹھ',
  s: 'س',
  sh: 'ش',
  j: 'ج',
  jh: 'جھ',
  ch: 'چ',
  chh: 'چھ',
  c: 'چ',
  h: 'ہ',
  kh: 'کھ',
  Kh: 'خ',
  d: 'د',
  dh: 'دھ',
  D: 'ڈ',
  Dh: 'ڈھ',
  z: 'ز',
  zh: 'ژ',
  r: 'ر',
  R: 'ڑ',
  gh: 'گھ',
  Gh: 'غ',
  f: 'ف',
  q: 'ق',
  k: 'ک',
  g: 'گ',
  l: 'ل',
  m: 'م',
  n: 'ن',
  N: 'ں',
  v: 'و',
  w: 'و',
  y: 'ی',
  x: 'کش',
  ',': '،',
  '?': '؟',
  ';': '؛',
  '.': '۔',
};
const URDU_VOWELS: Record<string, readonly [string, string, string]> = {
  a: ['ا', '', 'ا'],
  aa: ['آ', 'ا', 'ا'],
  A: ['آ', 'ا', 'ا'],
  i: ['ا', '', 'ی'],
  ee: ['ای', 'ی', 'ی'],
  ii: ['ای', 'ی', 'ی'],
  I: ['ای', 'ی', 'ی'],
  u: ['ا', '', 'و'],
  oo: ['او', 'و', 'و'],
  uu: ['او', 'و', 'و'],
  U: ['او', 'و', 'و'],
  e: ['اے', 'ی', 'ے'],
  ai: ['اے', 'ی', 'ے'],
  o: ['او', 'و', 'و'],
  au: ['او', 'و', 'و'],
};
const urdu = (letters: Record<string, string> = {}): Alphabet => ({
  kind: 'alphabet',
  letters: { ...URDU_LETTERS, ...letters },
  vowels: URDU_VOWELS,
});

const SCHEMES: Record<string, () => Scheme> = {
  devanagari: () => devanagari(true),
  sanskrit: () => devanagari(false),
  bengali: () => brahmic('Bengali', true),
  assamese: () => brahmic('Bengali', true, { र: 'ৰ', व: 'ৱ' }),
  gurmukhi: () => brahmic('Gurmukhi', true),
  gujarati: () => brahmic('Gujarati', true),
  oriya: () => brahmic('Oriya', true, { व: 'ୱ', य: 'ୟ' }),
  tamil: () => {
    const s = brahmic('Tamil', false);
    return { ...s, consonants: { ...s.consonants, ...TAMIL_EXTRA, L: 'ள' } };
  },
  telugu: () => brahmic('Telugu', false),
  kannada: () => brahmic('Kannada', false),
  malayalam: () => brahmic('Malayalam', false),
  meetei: () => MEETEI,
  olchiki: () => OL_CHIKI,
  urdu: () => urdu(),
  kashmiri: () => urdu({ ts: 'ژ' }),
  sindhi: () => urdu({ k: 'ڪ', kh: 'کھ', h: 'ھ', bb: 'ٻ', jj: 'ڄ', gg: 'ڳ', dd: 'ڏ', ny: 'ڃ' }),
};

/** Which typing scheme each language uses (English has none) */
const LANGUAGE_SCHEME: Record<string, keyof typeof SCHEMES> = {
  hi: 'devanagari',
  mr: 'devanagari',
  ne: 'devanagari',
  kok: 'devanagari',
  mai: 'devanagari',
  brx: 'devanagari',
  doi: 'devanagari',
  sa: 'sanskrit',
  bn: 'bengali',
  as: 'assamese',
  pa: 'gurmukhi',
  gu: 'gujarati',
  or: 'oriya',
  ta: 'tamil',
  te: 'telugu',
  kn: 'kannada',
  ml: 'malayalam',
  mni: 'meetei',
  sat: 'olchiki',
  ur: 'urdu',
  ks: 'kashmiri',
  sd: 'sindhi',
};

const built = new Map<string, Scheme>();
function schemeFor(lang: string): Scheme | null {
  const id = LANGUAGE_SCHEME[lang];
  if (!id) return null;
  if (!built.has(id)) built.set(id, SCHEMES[id]());
  return built.get(id)!;
}

export function canTransliterate(lang: string): boolean {
  return lang in LANGUAGE_SCHEME;
}

/** Split into the longest Latin keys the scheme knows; anything else passes through. */
function tokens(text: string, keys: ReadonlySet<string>, maxLen: number): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    let len = Math.min(maxLen, text.length - i);
    for (; len > 0; len--) {
      const piece = text.slice(i, i + len);
      if (keys.has(piece)) break;
      // Lower-case typing works too: "kh" matches "Kh" only if there is no lower-case key
      if (keys.has(piece.toLowerCase()) && !keys.has(piece)) break;
    }
    if (len === 0) len = 1;
    const piece = text.slice(i, i + len);
    out.push(keys.has(piece) ? piece : keys.has(piece.toLowerCase()) ? piece.toLowerCase() : piece);
    i += len;
  }
  return out;
}

function abugida(text: string, s: Abugida, lang: string): string {
  const keys = new Set([
    ...Object.keys(s.consonants),
    ...Object.keys(s.vowels),
    ...Object.keys(s.marks),
  ]);
  const out: string[] = [];
  /** The last consonant is waiting for its vowel: [latin key, index in out] */
  let pending: [string, number] | null = null;
  let wordStart = true;
  const close = (endOfWord: boolean) => {
    if (!pending) return;
    const [key, at] = pending;
    if (s.closing?.[key]) out[at] = s.closing[key];
    else if (!endOfWord || !s.finalInherent) out.splice(at + 1, 0, s.virama);
    pending = null;
  };
  for (const tok of tokens(text, keys, 3)) {
    if (tok in s.consonants) {
      close(false);
      let letter = s.consonants[tok];
      // Tamil: ந starts a word, ன is used inside it
      if (lang === 'ta' && tok === 'n' && !wordStart) letter = 'ன';
      out.push(letter);
      pending = [tok, out.length - 1];
      wordStart = false;
    } else if (tok in s.vowels) {
      const [ind, sign] = s.vowels[tok];
      out.push(pending ? sign : ind);
      pending = null;
      wordStart = false;
    } else if (tok in s.marks) {
      pending = null;
      out.push(s.marks[tok]);
    } else {
      close(true);
      out.push(tok);
      wordStart = true;
    }
  }
  close(true);
  return out.join('');
}

function alphabet(text: string, s: Alphabet): string {
  const vowels = s.vowels ?? {};
  const keys = new Set([...Object.keys(s.letters), ...Object.keys(vowels)]);
  const toks = tokens(text, keys, 3);
  const isLetter = (t: string | undefined) =>
    !!t && (t in s.letters || t in vowels) && /\w/.test(t);
  return toks
    .map((tok, i) => {
      if (tok in vowels) {
        const [initial, medial, final] = vowels[tok];
        if (!isLetter(toks[i - 1])) return initial;
        return isLetter(toks[i + 1]) ? medial : final;
      }
      return s.letters[tok] ?? tok;
    })
    .join('');
}

/** Latin typing → the language's script. Text in other scripts is left as it is. */
export function transliterate(text: string, lang: string): string {
  const s = schemeFor(lang);
  if (!s) return text;
  return s.kind === 'abugida' ? abugida(text, s, lang) : alphabet(text, s);
}
