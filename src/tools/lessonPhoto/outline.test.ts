import {
  BLANK,
  buildOutline,
  cleanLine,
  clozeFrom,
  clozeQuestions,
  isHeading,
  joinLines,
  sentences,
  type OcrLine,
} from './outline';

/** Lines of a page: [text, height, paragraph]; confidence 90 unless given */
function page(rows: [string, number, number, number?][]): OcrLine[] {
  return rows.map(([text, height, paragraph, confidence = 90], i) => ({
    text,
    height,
    paragraph,
    confidence,
    top: i * 40,
  }));
}

describe('headings', () => {
  test('big, numbered, capitals or a heading word', () => {
    expect(isHeading({ text: 'Life Processes', height: 60 }, 30)).toBe(true);
    expect(isHeading({ text: '6.1 What are life processes?', height: 30 }, 30)).toBe(true);
    expect(isHeading({ text: 'NUTRITION', height: 30 }, 30)).toBe(true);
    expect(isHeading({ text: 'Activity 6.2', height: 30 }, 30)).toBe(true);
    expect(isHeading({ text: 'अध्याय 6 जैव प्रक्रम', height: 30 }, 30)).toBe(true);
  });

  test('body text is not a heading, even when short or numbered', () => {
    expect(isHeading({ text: 'Plants make their own food', height: 30 }, 30)).toBe(false);
    expect(isHeading({ text: '1. Plants need water.', height: 30 }, 30)).toBe(false);
    expect(isHeading({ text: 'Big text that ends like a sentence.', height: 60 }, 30)).toBe(false);
    const long = 'This line is far too long to be any kind of heading on a page at all';
    expect(isHeading({ text: long, height: 60 }, 30)).toBe(false);
  });
});

describe('text', () => {
  test('cleanLine removes bullets and stray marks', () => {
    expect(cleanLine('•  Plants   need  light |')).toBe('Plants need light');
    expect(cleanLine('- 12 apples')).toBe('12 apples');
  });

  test('joinLines mends hyphenated words', () => {
    expect(joinLines(['Plants make food by photo-', 'synthesis in leaves.'])).toBe(
      'Plants make food by photosynthesis in leaves.',
    );
    expect(joinLines(['North-', 'East India'])).toBe('North- East India');
  });

  test('sentences split on . ? ! and the danda, keeping e.g. whole', () => {
    expect(sentences('Leaves are green. Why? Because of chlorophyll!')).toEqual([
      'Leaves are green.',
      'Why?',
      'Because of chlorophyll!',
    ]);
    expect(sentences('Some plants, e.g. cactus, store water. They live in deserts.')).toEqual([
      'Some plants, e.g. cactus, store water.',
      'They live in deserts.',
    ]);
    expect(sentences('पौधे भोजन बनाते हैं। पत्तियाँ हरी होती हैं।')).toEqual([
      'पौधे भोजन बनाते हैं।',
      'पत्तियाँ हरी होती हैं।',
    ]);
  });
});

describe('fill-in-the-blank questions', () => {
  test('"is called" sentences blank the name', () => {
    expect(clozeFrom('The green pigment in leaves is called chlorophyll.')).toEqual({
      question: `The green pigment in leaves is called ${BLANK}.`,
      answer: 'chlorophyll',
    });
    expect(clozeFrom('Tiny pores on the leaf are known as stomata.')).toEqual({
      question: `Tiny pores on the leaf are known as ${BLANK}.`,
      answer: 'stomata',
    });
  });

  test('definitions blank the term being defined', () => {
    expect(
      clozeFrom('Photosynthesis is the process by which green plants make their food.'),
    ).toEqual({
      question: `${BLANK} is the process by which green plants make their food.`,
      answer: 'Photosynthesis',
    });
    expect(clozeFrom('The heart is an organ that pumps blood around the body.')).toEqual({
      question: `The ${BLANK} is an organ that pumps blood around the body.`,
      answer: 'heart',
    });
  });

  test('Hindi definitions', () => {
    expect(clozeFrom('पौधों द्वारा भोजन बनाने की प्रक्रिया को प्रकाश संश्लेषण कहते हैं।')).toEqual({
      question: `पौधों द्वारा भोजन बनाने की प्रक्रिया को ${BLANK} कहते हैं।`,
      answer: 'प्रकाश संश्लेषण',
    });
    expect(clozeFrom('भोजन बनाने की यह प्रक्रिया प्रकाश संश्लेषण कहलाती है।')).toEqual({
      question: `भोजन बनाने की यह प्रक्रिया ${BLANK} कहलाती है।`,
      answer: 'प्रकाश संश्लेषण',
    });
  });

  test('no question when there is nothing to blank sensibly', () => {
    expect(clozeFrom('Plants need sunlight and water to grow.')).toBeNull();
    expect(clozeFrom('It is the most important process on Earth.')).toBeNull();
    expect(
      clozeFrom('The process is called the movement of water from the roots up through the plant.'),
    ).toBeNull(); // answer too long
  });

  test('at most five, each answer once', () => {
    const many = Array.from({ length: 8 }, (_, i) => `Thing ${i} is called word${i}.`);
    expect(clozeQuestions(many)).toHaveLength(5);
    const twice = ['Leaves are called fronds.', 'Fern leaves are known as fronds.'];
    expect(clozeQuestions(twice)).toHaveLength(1);
  });
});

describe('buildOutline', () => {
  test('a textbook page becomes a title, sections and questions', () => {
    const outline = buildOutline(
      page([
        ['Chapter 6', 50, 1],
        ['Life Processes', 64, 2],
        ['6.1 Nutrition', 40, 3],
        ['Living things need food for energy. Green plants make', 28, 4],
        ['their own food. Photosynthesis is the process by which', 28, 4],
        ['green plants make food using sunlight.', 28, 4],
        ['The green pigment in leaves is called chlorophyll.', 28, 5],
        ['6.2 Respiration', 40, 6],
        ['Food is broken down to release energy. This happens in', 28, 7],
        ['every cell of the body.', 28, 7],
        ['84', 22, 8],
      ]),
    );
    expect(outline.title).toBe('Chapter 6 · Life Processes');
    expect(outline.sections).toEqual([
      {
        heading: '6.1 Nutrition',
        points: [
          'Living things need food for energy.',
          'Green plants make their own food.',
          'Photosynthesis is the process by which green plants make food using sunlight.',
          'The green pigment in leaves is called chlorophyll.',
        ],
      },
      {
        heading: '6.2 Respiration',
        points: [
          'Food is broken down to release energy.',
          'This happens in every cell of the body.',
        ],
      },
    ]);
    expect(outline.questions.map((q) => q.answer)).toEqual(['Photosynthesis', 'chlorophyll']);
    expect(outline.confidence).toBe(90);
  });

  test('text without headings is cut into parts of four points', () => {
    const text = Array.from({ length: 10 }, (_, i) => `Sentence number ${i + 1} is here.`);
    const outline = buildOutline(page(text.map((s) => [s, 28, 1] as [string, number, number])));
    expect(outline.title).toBe('');
    expect(outline.sections.map((s) => [s.heading, s.points.length])).toEqual([
      [null, 4],
      [null, 4],
      [null, 2],
    ]);
  });

  test('unsure lines and stray marks are left out; confidence is reported', () => {
    const outline = buildOutline(
      page([
        ['Plants need light to make food.', 28, 1, 80],
        ['~~ ;; %%', 28, 1, 90],
        ['xq zzv kkp wq', 28, 1, 20],
      ]),
    );
    expect(outline.sections[0].points).toEqual(['Plants need light to make food.']);
    expect(outline.confidence).toBe(80);
  });

  test('a wrapped heading stays one heading; a heading with no text keeps its page', () => {
    const outline = buildOutline(
      page([
        ['Our Environment', 64, 1],
        ['Some text about the environment here.', 28, 2],
        ['WHAT HAPPENS WHEN WE ADD OUR', 30, 3],
        ['WASTE TO THE ENVIRONMENT', 30, 3],
        ['Waste can harm plants and animals.', 28, 4],
        ['Exercises', 40, 5],
      ]),
    );
    expect(outline.title).toBe('Our Environment');
    expect(outline.sections.map((s) => s.heading)).toEqual([
      null,
      'WHAT HAPPENS WHEN WE ADD OUR WASTE TO THE ENVIRONMENT',
      'Exercises',
    ]);
    expect(outline.sections[2].points).toEqual([]);
  });

  test('a short line on its own is a heading even at text size (bold headings)', () => {
    const outline = buildOutline(
      page([
        ['पौधे भोजन कैसे बनाते हैं', 70, 1],
        ['पत्तियों का काम', 32, 2],
        ['हरे पौधे अपना भोजन स्वयं बनाते हैं।', 31, 3],
        ['पत्तियों का हरा वर्णक पर्णहरित कहलाता है।', 30, 4],
        ['Plants are amazing!', 30, 5],
        // The reader often joins a heading to the paragraph under it
        ['हवा लेना', 32, 6],
        ['पत्तियों की सतह पर छोटे छिद्र होते हैं। इन छिद्रों को रंध्र कहते हैं।', 30, 6],
        // A paragraph's short last line is not a heading
        ['पत्तियों की सतह पर छोटे छिद्र होते हैं और हवा अंदर जाती है', 30, 7],
        ['और बाहर आती है', 30, 7],
      ]),
    );
    expect(outline.title).toBe('पौधे भोजन कैसे बनाते हैं');
    expect(outline.sections).toEqual([
      {
        heading: 'पत्तियों का काम',
        points: [
          'हरे पौधे अपना भोजन स्वयं बनाते हैं।',
          'पत्तियों का हरा वर्णक पर्णहरित कहलाता है।',
          'Plants are amazing!',
        ],
      },
      {
        heading: 'हवा लेना',
        points: [
          'पत्तियों की सतह पर छोटे छिद्र होते हैं।',
          'इन छिद्रों को रंध्र कहते हैं।',
          'पत्तियों की सतह पर छोटे छिद्र होते हैं और हवा अंदर जाती है और बाहर आती है',
        ],
      },
    ]);
  });

  test('nothing readable gives no sections', () => {
    expect(buildOutline([]).sections).toEqual([]);
    expect(buildOutline(page([['%% ||', 28, 1]])).sections).toEqual([]);
  });
});
