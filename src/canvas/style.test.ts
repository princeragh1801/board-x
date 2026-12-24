import {
  DEFAULT_STYLE,
  fieldsFor,
  mergeProps,
  propsForTool,
  propsForType,
  readStyle,
} from './style';

test('each kind of object gets the settings that fit it', () => {
  expect(propsForType('freedraw')).toEqual(['strokeColor', 'strokeWidth', 'opacity']);
  expect(propsForType('rectangle')).toEqual([
    'strokeColor',
    'backgroundColor',
    'strokeWidth',
    'strokeStyle',
    'corners',
    'opacity',
  ]);
  expect(propsForType('diamond')).toContain('corners');
  // An ellipse has no corners
  expect(propsForType('ellipse')).not.toContain('corners');
  // Only an arrow has arrowheads; a plain line doesn't
  expect(propsForType('arrow')).toEqual([
    'strokeColor',
    'strokeWidth',
    'strokeStyle',
    'arrowheads',
    'opacity',
  ]);
  expect(propsForType('line')).toEqual(['strokeColor', 'strokeWidth', 'strokeStyle', 'opacity']);
  expect(propsForType('text')).toEqual([
    'strokeColor',
    'fontFamily',
    'fontSize',
    'bold',
    'italic',
    'underline',
    'strike',
    'highlight',
    'textAlign',
    'opacity',
  ]);
  // A picture can only be faded
  expect(propsForType('image')).toEqual(['opacity']);
  // A shape with a label: the shape's settings and the label's font
  expect(propsForType('ellipse', true)).toEqual([
    'strokeColor',
    'backgroundColor',
    'strokeWidth',
    'strokeStyle',
    'fontFamily',
    'fontSize',
    'bold',
    'italic',
    'underline',
    'strike',
    'highlight',
    'textAlign',
    'opacity',
  ]);
});

test('tools: the pen, shapes, lines and text have options; the eraser and hand none', () => {
  expect(propsForTool('pen')).toEqual(['strokeColor', 'strokeWidth', 'opacity']);
  expect(propsForTool('arrow')).toContain('arrowheads');
  expect(propsForTool('line')).not.toContain('arrowheads');
  expect(propsForTool('diamond')).toContain('backgroundColor');
  expect(propsForTool('line')).toContain('strokeStyle');
  expect(propsForTool('text')).toContain('fontSize');
  for (const tool of ['eraser', 'hand', 'laser', 'select', 'highlighter'] as const) {
    expect(propsForTool(tool)).toEqual([]);
  }
});

test('a mixed selection offers every setting, in a fixed order', () => {
  expect(mergeProps([propsForType('text'), propsForType('freedraw')])).toEqual([
    'strokeColor',
    'strokeWidth',
    'fontFamily',
    'fontSize',
    'bold',
    'italic',
    'underline',
    'strike',
    'highlight',
    'textAlign',
    'opacity',
  ]);
});

test('reading an object: fonts by name, odd widths to the nearest choice, gaps from the base', () => {
  expect(
    readStyle({
      type: 'text',
      fontFamily: 7,
      fontSize: 36,
      textAlign: 'center',
      strokeColor: '#e03131',
    }),
  ).toEqual({
    ...DEFAULT_STYLE,
    strokeColor: '#e03131',
    fontFamily: 'heading',
    fontSize: 36,
    textAlign: 'center',
  });
  // Old boards: Virgil reads as handwriting, Cascadia as code; width 3 is "bold"-ish
  expect(readStyle({ fontFamily: 1 }).fontFamily).toBe('hand');
  expect(readStyle({ fontFamily: 3 }).fontFamily).toBe('code');
  expect(readStyle({ strokeWidth: 3.5 }).strokeWidth).toBe(4);
  expect(readStyle({ strokeStyle: 'wavy' }).strokeStyle).toBe('solid');
});

test('a change touches only the fields that object has; a fill is drawn solid', () => {
  expect(fieldsFor('rectangle', { backgroundColor: '#ffec99', fontSize: 36 })).toEqual({
    backgroundColor: '#ffec99',
    fillStyle: 'solid',
  });
  expect(fieldsFor('rectangle', { backgroundColor: 'transparent' })).toEqual({
    backgroundColor: 'transparent',
  });
  expect(fieldsFor('text', { fontFamily: 'code', strokeWidth: 4 })).toEqual({ fontFamily: 8 });
  expect(fieldsFor('freedraw', { fontSize: 56 })).toBeNull();
  expect(fieldsFor('image', { strokeColor: '#000' })).toBeNull();
});

test('arrowheads: read from both ends, written as both ends', () => {
  expect(readStyle({ type: 'arrow', startArrowhead: null, endArrowhead: 'arrow' }).arrowheads).toBe(
    'end',
  );
  expect(readStyle({ startArrowhead: 'triangle', endArrowhead: 'arrow' }).arrowheads).toBe('both');
  expect(readStyle({ startArrowhead: 'arrow', endArrowhead: null }).arrowheads).toBe('start');
  expect(readStyle({ startArrowhead: null, endArrowhead: null }).arrowheads).toBe('none');
  // Things without ends keep the default
  expect(readStyle({ type: 'rectangle' }).arrowheads).toBe(DEFAULT_STYLE.arrowheads);
  expect(fieldsFor('arrow', { arrowheads: 'both' })).toEqual({
    startArrowhead: 'arrow',
    endArrowhead: 'arrow',
  });
  expect(fieldsFor('arrow', { arrowheads: 'none' })).toEqual({
    startArrowhead: null,
    endArrowhead: null,
  });
  expect(fieldsFor('line', { arrowheads: 'both' })).toBeNull();
});

test('opacity: any value (a slider), kept whole and in range; every kind of object can fade', () => {
  expect(readStyle({}).opacity).toBe(100);
  expect(readStyle({ opacity: 60 }).opacity).toBe(60);
  expect(readStyle({ opacity: 33.4 }).opacity).toBe(33);
  expect(readStyle({ opacity: 140 }).opacity).toBe(100);
  expect(fieldsFor('image', { opacity: 50 })).toEqual({ opacity: 50 });
  expect(fieldsFor('text', { opacity: 25 })).toEqual({ opacity: 25 });
  expect(fieldsFor('freedraw', { opacity: 75, fontSize: 56 })).toEqual({ opacity: 75 });
});

test('corners: rectangles and diamonds, read from their rounding, written in the engine form', () => {
  expect(readStyle({ type: 'rectangle', roundness: { type: 3 } }).corners).toBe('round');
  expect(readStyle({ type: 'rectangle', roundness: null }).corners).toBe('sharp');
  expect(readStyle({ type: 'text' }).corners).toBe(DEFAULT_STYLE.corners);
  expect(fieldsFor('rectangle', { corners: 'round' })).toEqual({ roundness: { type: 3 } });
  expect(fieldsFor('diamond', { corners: 'round' })).toEqual({ roundness: { type: 2 } });
  expect(fieldsFor('diamond', { corners: 'sharp' })).toEqual({ roundness: null });
  expect(fieldsFor('ellipse', { corners: 'sharp' })).toBeNull();
  expect(fieldsFor('arrow', { corners: 'sharp' })).toBeNull();
  expect(propsForTool('rectangle')).toContain('corners');
  expect(propsForTool('ellipse')).not.toContain('corners');
});

test('bold and italic: kept with the text, next to its other custom data', () => {
  expect(readStyle({ type: 'text', customData: { bold: true } })).toMatchObject({
    bold: true,
    italic: false,
  });
  expect(readStyle({ type: 'text' }, { ...DEFAULT_STYLE, bold: true }).bold).toBe(false);
  // Not text: the remembered value
  expect(readStyle({ type: 'rectangle' }, { ...DEFAULT_STYLE, italic: true }).italic).toBe(true);
  expect(fieldsFor('text', { bold: true, italic: false })).toEqual({
    customData: { bold: true, italic: false },
  });
  expect(fieldsFor('rectangle', { bold: true })).toBeNull();
  expect(propsForTool('text')).toEqual(expect.arrayContaining(['bold', 'italic']));
});

test('underline and strikethrough: kept with the text like bold and italic', () => {
  expect(readStyle({ type: 'text', customData: { underline: true } })).toMatchObject({
    underline: true,
    strike: false,
  });
  expect(fieldsFor('text', { strike: true })).toEqual({ customData: { strike: true } });
  expect(fieldsFor('arrow', { underline: true })).toBeNull();
});

test('highlight: a colour kept with the text; none is stored as nothing', () => {
  expect(readStyle({ type: 'text', customData: { highlight: '#ffec99' } }).highlight).toBe(
    '#ffec99',
  );
  expect(readStyle({ type: 'text', customData: { highlight: null } }).highlight).toBe(
    'transparent',
  );
  expect(fieldsFor('text', { highlight: '#b2f2bb' })).toEqual({
    customData: { highlight: '#b2f2bb' },
  });
  expect(fieldsFor('text', { highlight: 'transparent' })).toEqual({
    customData: { highlight: null },
  });
  expect(fieldsFor('rectangle', { highlight: '#b2f2bb' })).toBeNull();
});
