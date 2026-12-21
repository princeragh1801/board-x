import { fromExcalidrawTool, HIGHLIGHTER_OPACITY, toExcalidrawTool } from './toolMapping';
import { ALL_TOOLS } from './types';

const ink = { color: '#123456', width: 2 as const };

test('pen uses freedraw with the ink colour', () => {
  expect(toExcalidrawTool('pen', ink)).toEqual({
    type: 'freedraw',
    strokeColor: '#123456',
    strokeWidth: 2,
    opacity: 100,
  });
});

test('highlighter is translucent freedraw and ignores ink colour', () => {
  const s = toExcalidrawTool('highlighter', ink);
  expect(s.type).toBe('freedraw');
  expect(s.opacity).toBe(HIGHLIGHTER_OPACITY);
  expect(s.strokeColor).not.toBe(ink.color);
});

test('every tool round-trips', () => {
  for (const tool of ALL_TOOLS) {
    const { type } = toExcalidrawTool(tool, ink);
    expect(fromExcalidrawTool(type, tool)).toBe(tool);
  }
});

test('freedraw maps to pen unless the previous tool was the highlighter', () => {
  expect(fromExcalidrawTool('freedraw', 'select')).toBe('pen');
  expect(fromExcalidrawTool('freedraw', 'highlighter')).toBe('highlighter');
  expect(fromExcalidrawTool('unknown-tool', 'pen')).toBe('select');
});
