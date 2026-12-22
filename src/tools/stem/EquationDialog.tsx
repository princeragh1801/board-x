import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { renderLatex, svgDataUrl, type RenderedMath } from './latex';

/** Common building blocks, inserted at the cursor (labels are maths, the same in every language) */
const SNIPPETS: { label: string; tex: string }[] = [
  { label: 'a/b', tex: '\\frac{a}{b}' },
  { label: '√', tex: '\\sqrt{x}' },
  { label: 'xⁿ', tex: 'x^{n}' },
  { label: 'xᵢ', tex: 'x_{i}' },
  { label: '∑', tex: '\\sum_{i=1}^{n}' },
  { label: '∫', tex: '\\int_{a}^{b}' },
  { label: 'lim', tex: '\\lim_{x \\to 0}' },
  { label: '±', tex: '\\pm' },
  { label: '×', tex: '\\times' },
  { label: '≤', tex: '\\le' },
  { label: '≠', tex: '\\ne' },
  { label: 'π', tex: '\\pi' },
  { label: 'θ', tex: '\\theta' },
  { label: 'Δ', tex: '\\Delta' },
  { label: '→', tex: '\\rightarrow' },
  { label: '( )', tex: '\\left( x \\right)' },
];

type Preview = { kind: 'ok'; math: RenderedMath } | { kind: 'error' } | { kind: 'empty' };

/** Type an equation in LaTeX (or with the buttons), see it, put it on the board. */
export function EquationDialog({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [tex, setTex] = useState('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  const [preview, setPreview] = useState<Preview>({ kind: 'empty' });
  const color = engine.getInkStyle().color;

  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      renderLatex(tex, { color, fontSize: 40 }).then(
        (math) => live && setPreview({ kind: 'ok', math }),
        () => live && setPreview(tex.trim() ? { kind: 'error' } : { kind: 'empty' }),
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [tex, color]);

  const insert = (snippet: string) => {
    const el = document.getElementById('bx-equation-tex') as HTMLTextAreaElement | null;
    const start = el?.selectionStart ?? tex.length;
    const end = el?.selectionEnd ?? tex.length;
    setTex(tex.slice(0, start) + snippet + tex.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const place = async () => {
    if (preview.kind !== 'ok') return;
    const { svg, width, height } = preview.math;
    const view = engine.getViewportRect();
    // Readable from the back of the room: at least a third of the view wide when it's long
    const scale = Math.min(1.5, (view.width * 0.6) / width);
    const w = width * scale;
    const h = height * scale;
    await engine.addImage({
      dataUrl: svgDataUrl(svg),
      mimeType: 'image/svg+xml',
      rect: {
        x: view.x + (view.width - w) / 2,
        y: view.y + (view.height - h) / 2,
        width: w,
        height: h,
      },
    });
    onClose();
  };

  return (
    <Dialog title={t('stem.equation')} testId="equation" onClose={onClose}>
      <div className="bx-equation__snippets" role="group" aria-label={t('stem.symbols')}>
        {SNIPPETS.map((s) => (
          <button key={s.tex} className="bx-btn" onClick={() => insert(s.tex)} title={s.tex}>
            {s.label}
          </button>
        ))}
      </div>
      <label className="bx-field">
        {t('stem.latex')}
        <textarea
          id="bx-equation-tex"
          value={tex}
          onChange={(e) => setTex(e.target.value)}
          rows={3}
          spellCheck={false}
          autoCapitalize="off"
          data-testid="equation-tex"
        />
      </label>
      <div
        className="bx-equation__preview"
        aria-live="polite"
        data-testid="equation-preview"
        data-state={preview.kind}
      >
        {preview.kind === 'ok' && (
          <img src={svgDataUrl(preview.math.svg)} alt={tex} style={{ maxWidth: '100%' }} />
        )}
        {preview.kind === 'error' && <p className="bx-field__error">{t('stem.latexError')}</p>}
      </div>
      <div className="bx-share__actions">
        <button
          className="bx-btn bx-btn--primary"
          onClick={() => void place()}
          disabled={preview.kind !== 'ok'}
          data-testid="equation-place"
        >
          <Icon name="check" />
          {t('stem.putOnBoard')}
        </button>
      </div>
    </Dialog>
  );
}
