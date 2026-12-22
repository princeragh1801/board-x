import { parseExpression, sampleCurve, tickStep, ExpressionError } from './expression';
import { renderLatex } from './latex';

describe('function expressions', () => {
  const at = (src: string, x: number) => parseExpression(src)(x);

  it('follows the usual order of operations', () => {
    expect(at('1 + 2 * 3', 0)).toBe(7);
    expect(at('2^3^2', 0)).toBe(512); // right to left
    expect(at('-x^2', 3)).toBe(-9);
    expect(at('(1 + 2) * 3', 0)).toBe(9);
    expect(at('10 / 4 / 5', 0)).toBe(0.5);
  });

  it('accepts how teachers write: y =, implicit multiplication, symbols', () => {
    expect(at('y = 2x + 1', 3)).toBe(7);
    expect(at('f(x) = 3(x - 1)', 2)).toBe(3);
    expect(at('x²', 4)).toBe(16);
    expect(at('2 × x − 1', 5)).toBe(9);
    expect(at('2πx', 1)).toBeCloseTo(2 * Math.PI);
    expect(at('sin x', Math.PI / 2)).toBeCloseTo(1);
    expect(at('sinx', Math.PI / 2)).toBeCloseTo(1);
    expect(at('sin(x)^2 + cos(x)^2', 0.7)).toBeCloseTo(1);
    expect(at('x sin x', Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(at('sin 2x', Math.PI / 4)).toBeCloseTo(1);
    expect(at('sin x^2', 2)).toBeCloseTo(Math.sin(4));
    expect(at('sin x cos x', 0.5)).toBeCloseTo(Math.sin(0.5) * Math.cos(0.5));
    expect(at('2 sin(x)^2', 1)).toBeCloseTo(2 * Math.sin(1) ** 2);
    expect(at('sqrt(x) + abs(-2)', 9)).toBe(5);
    expect(at('e^x', 1)).toBeCloseTo(Math.E);
    expect(at('exp(x)', 0)).toBe(1);
    expect(at('ln(e) + log(100)', 0)).toBe(3);
    expect(at('[x + 1]', 1)).toBe(2);
  });

  it('refuses anything that is not maths', () => {
    for (const bad of ['', 'alert(1)', 'x +', '(x', 'x)', '2 $ 3', 'foo(x)']) {
      expect(() => parseExpression(bad)).toThrow(ExpressionError);
    }
  });

  it('breaks curves at gaps and asymptotes', () => {
    const range = { x0: -10, x1: 10, y0: -10, y1: 10 };
    expect(sampleCurve(parseExpression('x'), range)).toHaveLength(1);
    expect(sampleCurve(parseExpression('1/x'), range)).toHaveLength(2);
    expect(sampleCurve(parseExpression('sqrt(x)'), range)[0][0].x).toBeGreaterThanOrEqual(0);
    expect(sampleCurve(parseExpression('tan x'), range).length).toBeGreaterThanOrEqual(6);
  });

  it('picks round tick steps', () => {
    expect(tickStep(20)).toBe(2);
    expect(tickStep(100)).toBe(10);
    expect(tickStep(7)).toBe(0.5);
    expect(tickStep(0.3)).toBeCloseTo(0.02);
  });
});

describe('LaTeX equations', () => {
  it('renders to a standalone SVG drawn with paths, in the chosen colour', async () => {
    const r = await renderLatex('\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}', {
      color: '#1971c2',
      fontSize: 32,
    });
    expect(r.svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(r.svg).toContain('<path');
    expect(r.svg).toContain('#1971c2');
    expect(r.svg).not.toContain('currentColor');
    expect(r.width).toBeGreaterThan(100);
    expect(r.height).toBeGreaterThan(40);
  });

  it('reports mistakes instead of drawing them', async () => {
    await expect(renderLatex('\\frac{1}{')).rejects.toThrow();
    await expect(renderLatex('\\notacommand x')).rejects.toThrow();
    await expect(renderLatex('   ')).rejects.toThrow('empty');
  });
});

describe('graphs on the board', () => {
  it('builds grid, axes, numbers, curves and labels in one group', async () => {
    const { graphItems, DEFAULT_RANGE } = await import('./graph');
    const items = graphItems(
      [{ label: 'y = x²', f: parseExpression('x^2'), color: '#1864ab' }],
      DEFAULT_RANGE,
      { x: 0, y: 0, width: 400, height: 400 },
      'g1',
    );
    expect(items.every((i) => i.group === 'g1')).toBe(true);
    const curves = items.filter((i) => i.kind === 'ink' && i.color === '#1864ab');
    expect(curves).toHaveLength(1);
    // Clipped at the top edge (y = 10 → screen y = 0), never drawn above it
    const pts = curves.flatMap((c) => (c.kind === 'ink' ? c.points : []));
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(0, 5);
    expect(items.some((i) => i.kind === 'text' && i.text === 'y = x²')).toBe(true);
    expect(items.some((i) => i.kind === 'text' && i.text === '4')).toBe(true);
  });

  it('clips lines to the range at the exact crossing', async () => {
    const { clipY, ticks, validRange } = await import('./graph');
    const parts = clipY(
      [
        { x: 0, y: 0 },
        { x: 1, y: 20 },
        { x: 2, y: 0 },
      ],
      -10,
      10,
    );
    expect(parts).toEqual([
      [
        { x: 0, y: 0 },
        { x: 0.5, y: 10 },
      ],
      [
        { x: 1.5, y: 10 },
        { x: 2, y: 0 },
      ],
    ]);
    expect(ticks(-10, 10)).toContain(0);
    expect(ticks(-1, 1)).toEqual([-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(validRange({ x0: 1, x1: 0, y0: 0, y1: 1 })).toBe(false);
  });
});
