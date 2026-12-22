/**
 * LaTeX → SVG with MathJax (Apache-2.0), loaded only when first used. The SVG draws every glyph
 * as a path (no fonts), so it works offline and looks the same on every device.
 */

export interface RenderedMath {
  /** Standalone SVG document */
  svg: string;
  /** Size in CSS px at the given font size */
  width: number;
  height: number;
}

type Converter = (latex: string, display: boolean) => string;
let converter: Promise<Converter> | null = null;

async function loadConverter(): Promise<Converter> {
  const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }, { AllPackages }] =
    await Promise.all([
      import('mathjax-full/js/mathjax.js'),
      import('mathjax-full/js/input/tex.js'),
      import('mathjax-full/js/output/svg.js'),
      import('mathjax-full/js/adaptors/liteAdaptor.js'),
      import('mathjax-full/js/handlers/html.js'),
      import('mathjax-full/js/input/tex/AllPackages.js'),
    ]);
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const tex = new TeX({
    // Without noerrors/noundefined, mistakes are reported instead of drawn
    packages: AllPackages.filter(
      (p: string) => !['bussproofs', 'noerrors', 'noundefined'].includes(p),
    ),
    // Report mistakes to the user instead of drawing red error boxes
    formatError: (_jax: unknown, err: Error) => {
      throw err;
    },
  });
  const svg = new SVG({ fontCache: 'none' });
  const doc = mathjax.document('', { InputJax: tex, OutputJax: svg });
  return (latex, display) => {
    const node = doc.convert(latex, { display });
    return adaptor.innerHTML(node);
  };
}

/** MathJax sizes are in ex; one ex is about half the font size. */
function exToPx(value: string | null, fontSize: number): number {
  const n = parseFloat(value ?? '0');
  return Number.isFinite(n) ? n * fontSize * 0.5 : 0;
}

/** Render LaTeX to SVG. Throws an Error with MathJax's message if the LaTeX is wrong. */
export async function renderLatex(
  latex: string,
  opts: { color?: string; fontSize?: number; display?: boolean } = {},
): Promise<RenderedMath> {
  const source = latex.trim();
  if (!source) throw new Error('empty');
  converter ??= loadConverter();
  const convert = await converter;
  const fontSize = opts.fontSize ?? 32;
  let svg = convert(source, opts.display ?? true);
  const width = exToPx(/width="([\d.]+)ex"/.exec(svg)?.[1] ?? null, fontSize);
  const height = exToPx(/height="([\d.]+)ex"/.exec(svg)?.[1] ?? null, fontSize);
  svg = svg
    .replace(/width="[\d.]+ex"/, `width="${width.toFixed(2)}"`)
    .replace(/height="[\d.]+ex"/, `height="${height.toFixed(2)}"`)
    .replace(/\s*style="[^"]*"/, '')
    .replace(/currentColor/g, opts.color ?? '#1e1e1e');
  if (!svg.includes('xmlns="http://www.w3.org/2000/svg"')) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return { svg, width, height };
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}
