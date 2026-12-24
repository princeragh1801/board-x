import {
  DEFAULT_STYLE,
  fieldsFor,
  mergeProps,
  propsForTool,
  propsForType,
  readStyle,
} from './style';

test('each kind of object gets the settings that fit it', () => {
  expect(propsForType('freedraw')).toEqual(['strokeColor', 'strokeWidth']);
  expect(propsForType('rectangle')).toEqual([
    'strokeColor',
    'backgroundColor',
    'strokeWidth',
    'strokeStyle',
  ]);
  expect(propsForType('arrow')).toEqual(['strokeColor', 'strokeWidth', 'strokeStyle']);
  expect(propsForType('text')).toEqual(['strokeColor', 'fontFamily', 'fontSize', 'textAlign']);
  expect(propsForType('image')).toEqual([]);
  // A shape with a label: the shape's settings and the label's font
  expect(propsForType('ellipse', true)).toEqual([
    'strokeColor',
    'backgroundColor',
    'strokeWidth',
    'strokeStyle',
    'fontFamily',
    'fontSize',
    'textAlign',
  ]);
});

test('tools: the pen, shapes, lines and text have options; the eraser and hand none', () => {
  expect(propsForTool('pen')).toEqual(['strokeColor', 'strokeWidth']);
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
    'textAlign',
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
