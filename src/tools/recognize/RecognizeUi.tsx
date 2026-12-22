import { useEffect, useState } from 'react';
import type { CanvasEngine, InkStroke } from '../../canvas/types';
import { getLanguage, useT, type MessageKey } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import {
  HANDWRITING_LANGS,
  canReadHandwriting,
  defaultHandwritingLang,
  readHandwriting,
  renderInk,
  textItemFor,
  type HandwritingLang,
} from './handwriting';
import type { ShapeKind } from './shapes';
import type { ShapeNotice } from './useShapeRecognition';

const SHAPE_NAMES: Record<ShapeKind, MessageKey> = {
  line: 'shape.line',
  arrow: 'shape.arrow',
  circle: 'shape.circle',
  ellipse: 'shape.ellipse',
  triangle: 'shape.triangle',
  rectangle: 'shape.rectangle',
  diamond: 'shape.diamond',
};

const LANG_NAMES: Record<HandwritingLang, MessageKey> = {
  eng: 'hw.lang.eng',
  hin: 'hw.lang.hin',
};

/** "Recognised: circle", with one tap to get the drawing back. Goes away after a few seconds. */
export function ShapeToast({ notice, onUndo }: { notice: ShapeNotice; onUndo: () => void }) {
  const t = useT();
  const [hidden, setHidden] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setHidden(notice.key), 4000);
    return () => clearTimeout(timer);
  }, [notice.key]);
  if (hidden === notice.key) return null;
  return (
    <div className="bx-shape-toast bx-panel" role="status" data-testid="shape-toast">
      <span>{t('shape.recognised', { shape: t(SHAPE_NAMES[notice.kind]) })}</span>
      <button
        className="bx-btn bx-btn--text"
        onClick={() => {
          onUndo();
          setHidden(notice.key);
        }}
        data-testid="shape-undo"
      >
        <Icon name="undo" />
        {t('shape.keepDrawing')}
      </button>
    </div>
  );
}

type Status = 'reading' | 'done' | 'failed' | 'unsupported';

/** The handwriting to read: the selected strokes, or else every stroke on the page. */
function pickStrokes(engine: CanvasEngine): { strokes: InkStroke[]; selected: boolean } {
  const ids = engine.getSelectedIds();
  const selected = ids.length ? engine.inkStrokes(ids) : [];
  return selected.length
    ? { strokes: selected, selected: true }
    : { strokes: engine.inkStrokes(), selected: false };
}

/**
 * Handwriting to text, on this device: shows what was read, lets the teacher correct it, then
 * puts it on the board in place of the ink (one undo step).
 */
export function HandwritingDialog({
  engine,
  onClose,
}: {
  engine: CanvasEngine;
  onClose: () => void;
}) {
  const t = useT();
  const [{ strokes, selected }] = useState(() => pickStrokes(engine));
  const [image] = useState(() => (strokes.length ? renderInk(strokes) : null));
  const [preview] = useState(() => image?.toDataURL('image/png') ?? null);
  const [lang, setLang] = useState<HandwritingLang>(() => defaultHandwritingLang(getLanguage()));
  const supported = canReadHandwriting();
  const [result, setResult] = useState<{
    lang: HandwritingLang;
    status: Status;
    confidence: number;
  } | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    if (!image || !supported) return;
    let live = true;
    readHandwriting(image, lang).then(
      (r) => {
        if (!live) return;
        setText(r.text);
        setResult({ lang, status: 'done', confidence: r.confidence });
      },
      () => live && setResult({ lang, status: 'failed', confidence: 0 }),
    );
    return () => {
      live = false;
    };
  }, [image, lang, supported]);

  const status: Status = !supported
    ? 'unsupported'
    : result && result.lang === lang
      ? result.status
      : 'reading';
  const words = text.trim();

  return (
    <Dialog title={t('hw.title')} testId="handwriting" onClose={onClose}>
      {!strokes.length ? (
        <p>{t('hw.none')}</p>
      ) : (
        <div className="bx-handwriting">
          <p className="bx-muted">{t(selected ? 'hw.selected' : 'hw.wholePage')}</p>
          {preview && <img className="bx-handwriting__ink" src={preview} alt={t('hw.inkImage')} />}
          <div role="radiogroup" aria-label={t('hw.language')} className="bx-segmented">
            {HANDWRITING_LANGS.map((l) => (
              <button
                key={l}
                role="radio"
                aria-checked={lang === l}
                className="bx-btn"
                onClick={() => setLang(l)}
                data-testid={`hw-lang-${l}`}
              >
                {t(LANG_NAMES[l])}
              </button>
            ))}
          </div>
          <p className="bx-muted" role="status" data-testid="hw-status" data-status={status}>
            {status === 'reading' && t('hw.reading')}
            {status === 'failed' && t('hw.failed')}
            {status === 'unsupported' && t('hw.unsupported')}
            {status === 'done' && !words && t('hw.empty')}
            {status === 'done' && words && result && result.confidence < 60 && t('hw.unsure')}
            {status === 'done' && words && result && result.confidence >= 60 && t('hw.check')}
          </p>
          <label className="bx-field">
            <span>{t('hw.text')}</span>
            <textarea
              rows={3}
              value={status === 'done' ? text : ''}
              disabled={status !== 'done'}
              onChange={(e) => setText(e.target.value)}
              data-testid="hw-text"
              lang={lang === 'hin' ? 'hi' : 'en'}
            />
          </label>
          <div className="bx-row">
            <button
              className="bx-btn bx-btn--primary bx-btn--wide"
              disabled={status !== 'done' || !words}
              onClick={() => {
                engine.replaceElements(
                  strokes.map((s) => s.id),
                  [textItemFor(strokes, words)],
                );
                onClose();
              }}
              data-testid="hw-place"
            >
              <Icon name="check" />
              {t('hw.place')}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
