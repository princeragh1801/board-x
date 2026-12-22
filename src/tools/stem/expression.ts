/**
 * A small, safe maths expression parser for the function grapher (no eval). Supports numbers,
 * x, + − × ÷ ^, brackets, implicit multiplication (2x, 3(x+1), x sin x), the constants pi and e,
 * and common functions.
 */

export type Expr = (x: number) => number;

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E };

type Token =
  | { k: 'num'; v: number }
  | { k: 'id'; v: string }
  | { k: 'op'; v: string }
  | { k: '('; v: string }
  | { k: ')'; v: string };

export class ExpressionError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}

function tokenize(src: string): Token[] {
  const s = src
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .toLowerCase();
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(s.slice(i))!;
      if (!m) throw new ExpressionError('number', i);
      out.push({ k: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if (/[a-zπ]/.test(c)) {
      // The longest known name wins (so "sinx" is sin x, "exp" is not e·x·p)
      const rest = s.slice(i).match(/^[a-zπ]+/)![0];
      let j = rest.length;
      while (
        j > 0 &&
        !(rest.slice(0, j) in FUNCS) &&
        !(rest.slice(0, j) in CONSTS) &&
        rest.slice(0, j) !== 'x'
      )
        j--;
      if (j === 0) throw new ExpressionError(`unknown: ${rest}`, i);
      out.push({ k: 'id', v: rest.slice(0, j) });
      i += j;
    } else if ('+-*/^'.includes(c)) {
      out.push({ k: 'op', v: c });
      i++;
    } else if (c === '(' || c === '[') {
      out.push({ k: '(', v: '(' });
      i++;
    } else if (c === ')' || c === ']') {
      out.push({ k: ')', v: ')' });
      i++;
    } else {
      throw new ExpressionError(`unexpected: ${c}`, i);
    }
  }
  return out;
}

/**
 * Parse "y = …" (the "y =" is optional). Grammar:
 *   sum := product (('+'|'-') product)*
 *   product := unary (('*'|'/')? unary)*       (no operator = implicit multiplication)
 *   unary := '-' unary | power
 *   power := atom ('^' unary)?
 *   atom := num | x | const | func atom | '(' sum ')'
 */
export function parseExpression(source: string): Expr {
  const src = source.replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, '');
  const tokens = tokenize(src);
  if (!tokens.length) throw new ExpressionError('empty', 0);
  let p = 0;
  const peek = () => tokens[p];
  const startsAtom = (t: Token | undefined) =>
    !!t && (t.k === 'num' || t.k === 'id' || t.k === '(');

  function sum(): Expr {
    let left = product();
    while (peek()?.k === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = tokens[p++].v;
      const a = left;
      const b = product();
      left = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  }
  function product(): Expr {
    let left = unary();
    for (;;) {
      const t = peek();
      if (t?.k === 'op' && (t.v === '*' || t.v === '/')) {
        p++;
        const a = left;
        const b = unary();
        left = t.v === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (startsAtom(t)) {
        const a = left;
        const b = power();
        left = (x) => a(x) * b(x);
      } else return left;
    }
  }
  function unary(): Expr {
    if (peek()?.k === 'op' && (peek().v === '-' || peek().v === '+')) {
      const neg = tokens[p++].v === '-';
      const a = unary();
      return neg ? (x) => -a(x) : a;
    }
    return power();
  }
  function power(): Expr {
    const base = atom();
    if (peek()?.k === 'op' && peek().v === '^') {
      p++;
      const exp = unary();
      return (x) => Math.pow(base(x), exp(x));
    }
    return base;
  }
  function atom(): Expr {
    const t = tokens[p++];
    if (!t) throw new ExpressionError('incomplete', src.length);
    if (t.k === 'num') return () => t.v;
    if (t.k === '(') {
      const inner = sum();
      if (tokens[p++]?.k !== ')') throw new ExpressionError('bracket', src.length);
      return inner;
    }
    if (t.k === 'id') {
      if (t.v === 'x') return (x) => x;
      if (t.v in CONSTS) return () => CONSTS[t.v];
      const f = FUNCS[t.v];
      // sin(x)^2 = (sin x)²: a bracket right after the name is the whole argument.
      // Without brackets the argument runs over numbers, x and constants written together:
      // sin 2x = sin(2x), sin x^2 = sin(x²), sin x cos x = sin(x)·cos(x)
      if (peek()?.k === '(') {
        const inner = atom();
        return (x) => f(inner(x));
      }
      let arg = power();
      while (peek()?.k === 'num' || (peek()?.k === 'id' && !(peek().v in FUNCS))) {
        const a = arg;
        const b = power();
        arg = (x) => a(x) * b(x);
      }
      return (x) => f(arg(x));
    }
    throw new ExpressionError('unexpected', 0);
  }

  const expr = sum();
  if (p < tokens.length) throw new ExpressionError('unexpected', 0);
  return expr;
}

/**
 * Sample a function across [x0, x1] into polylines, breaking where it is undefined, leaves the
 * y range, or jumps (asymptotes such as tan x or 1/x).
 */
export function sampleCurve(
  f: Expr,
  range: { x0: number; x1: number; y0: number; y1: number },
  samples = 600,
): { x: number; y: number }[][] {
  const { x0, x1, y0, y1 } = range;
  const span = y1 - y0;
  const lines: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  let prev: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const x = x0 + ((x1 - x0) * i) / samples;
    const y = f(x);
    const ok = Number.isFinite(y) && y >= y0 - span && y <= y1 + span;
    const jump = prev !== null && ok && Math.abs(y - prev) > span;
    if (!ok || jump) {
      if (cur.length > 1) lines.push(cur);
      cur = [];
    }
    if (ok) cur.push({ x, y });
    prev = ok ? y : null;
  }
  if (cur.length > 1) lines.push(cur);
  return lines;
}

/** Nice tick spacing for an axis range (1, 2 or 5 × a power of ten), about `target` ticks. */
export function tickStep(span: number, target = 10): number {
  const raw = span / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
}
