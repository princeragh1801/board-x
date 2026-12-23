import { useRef, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import type { BoardSession } from '../../board/BoardSession';
import { tp, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { canvasMeasure } from '../import/slideToScene';
import {
  canReadHandwriting,
  defaultHandwritingLang,
  HANDWRITING_LANGS,
  readPrintedPage,
  type HandwritingLang,
} from '../recognize/handwriting';
import { lessonFrame, lessonPages, type LessonPhoto } from './layout';
import { buildOutline, type LessonOutline, type OcrLine } from './outline';
import { preparePhoto } from './photo';
import { saveLessonQuestions } from './questions';

/** At most this many photos (pages of a chapter) at once */
const MAX_PHOTOS = 6;
/** Below this the reader likely got words wrong: say so */
const SURE = 70;

export interface PhotoReader {
  canRead(): boolean;
  /** Read the photos in order; reports each finished photo */
  read(
    files: readonly File[],
    lang: HandwritingLang,
    onPhoto: (done: number) => void,
  ): Promise<{ lines: OcrLine[]; photos: LessonPhoto[] }>;
}

/** Reads on this device with the bundled reader (works offline) */
export const deviceReader: PhotoReader = {
  canRead: canReadHandwriting,
  async read(files, lang, onPhoto) {
    const lines: OcrLine[] = [];
    const photos: LessonPhoto[] = [];
    let offset = 0;
    for (const [i, file] of files.entries()) {
      const { photo, forReading } = await preparePhoto(file);
      const read = await readPrintedPage(forReading, lang);
      // Paragraph numbers continue across photos
      lines.push(...read.map((l) => ({ ...l, paragraph: l.paragraph + offset })));
      offset += read.reduce((n, l) => Math.max(n, l.paragraph), 0);
      photos.push(photo);
      onPhoto(i + 1);
    }
    return { lines, photos };
  },
};

type Step =
  | { kind: 'pick' }
  | { kind: 'reading'; done: number; total: number }
  | { kind: 'review'; outline: LessonOutline; photos: LessonPhoto[] }
  | { kind: 'problem'; message: 'unsupported' | 'nothing' | 'failed' };

const PROBLEM = {
  unsupported: 'lessonPhoto.unsupported',
  nothing: 'lessonPhoto.nothing',
  failed: 'lessonPhoto.failed',
} as const;

/**
 * Lesson from a textbook photo, offline: photos of textbook pages become board pages (a title,
 * the key points of each section with room to explain, a quick check and the photos), read on
 * this device. The teacher checks the outline first; the pages are one undo step.
 */
export function LessonFromPhoto({
  engine,
  session,
  uiLanguage,
  onClose,
  reader = deviceReader,
}: {
  engine: CanvasEngine;
  session: BoardSession;
  uiLanguage: string;
  onClose: () => void;
  reader?: PhotoReader;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<HandwritingLang>(() => defaultHandwritingLang(uiLanguage));
  const [step, setStep] = useState<Step>(() =>
    reader.canRead() ? { kind: 'pick' } : { kind: 'problem', message: 'unsupported' },
  );
  const [title, setTitle] = useState('');
  const [include, setInclude] = useState<boolean[]>([]);
  const [quickCheck, setQuickCheck] = useState(true);
  const [addPhotos, setAddPhotos] = useState(true);

  const read = async (list: FileList | null) => {
    const files = Array.from(list ?? [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, MAX_PHOTOS);
    if (!files.length) return;
    setStep({ kind: 'reading', done: 0, total: files.length });
    try {
      const { lines, photos } = await reader.read(files, lang, (done) =>
        setStep({ kind: 'reading', done, total: files.length }),
      );
      const outline = buildOutline(lines);
      if (!outline.sections.length) {
        setStep({ kind: 'problem', message: 'nothing' });
        return;
      }
      setTitle(outline.title);
      setInclude(outline.sections.map(() => true));
      setQuickCheck(outline.questions.length > 0);
      setStep({ kind: 'review', outline, photos });
    } catch (err) {
      console.warn('Lesson from photo failed', err);
      setStep({ kind: 'problem', message: 'failed' });
    }
  };

  const make = async (outline: LessonOutline, photos: LessonPhoto[]) => {
    await engine.loadFonts();
    const pages = lessonPages(
      outline,
      { title, include, quickCheck, photos: addPhotos ? photos : [] },
      {
        untitled: t('lessonPhoto.untitled'),
        overview: t('lessonPhoto.overview'),
        quickCheck: t('lessonPhoto.quickCheck'),
        photo: t('lessonPhoto.photo'),
        part: (n) => t('lessonPhoto.part', { n }),
        continued: (heading) => t('lessonPhoto.continued', { heading }),
      },
      lessonFrame(engine.getViewportRect()),
      canvasMeasure,
    );
    session.insertPages(pages.map((items) => engine.createScene(items)));
    if (quickCheck) saveLessonQuestions(outline.questions);
    onClose();
  };

  const choose = () => fileRef.current?.click();
  const picker = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      multiple
      hidden
      data-testid="lesson-photo-input"
      onChange={(e) => {
        void read(e.target.files);
        e.target.value = '';
      }}
    />
  );

  return (
    <Dialog title={t('tool.lessonFromPhoto')} testId="lesson-photo" onClose={onClose}>
      <div className="bx-lessonphoto" data-step={step.kind}>
        {step.kind === 'pick' && (
          <>
            <p className="bx-share__help">{t('lessonPhoto.intro')}</p>
            <div role="radiogroup" aria-label={t('lessonPhoto.language')} className="bx-segmented">
              {HANDWRITING_LANGS.map((l) => (
                <button
                  key={l}
                  role="radio"
                  aria-checked={lang === l}
                  className="bx-btn"
                  onClick={() => setLang(l)}
                  data-testid={`lesson-photo-lang-${l}`}
                >
                  {t(l === 'eng' ? 'hw.lang.eng' : 'hw.lang.hin')}
                </button>
              ))}
            </div>
            <button
              className="bx-btn bx-btn--primary bx-btn--wide"
              onClick={choose}
              data-testid="lesson-photo-pick"
            >
              <Icon name="camera" />
              {t('lessonPhoto.pick')}
            </button>
            <p className="bx-share__help">{t('lessonPhoto.tips')}</p>
          </>
        )}

        {step.kind === 'reading' && (
          <p role="status" aria-live="polite" data-testid="lesson-photo-status">
            {t('lessonPhoto.reading', {
              n: Math.min(step.done + 1, step.total),
              total: step.total,
            })}
          </p>
        )}

        {step.kind === 'problem' && (
          <>
            <p role="alert" data-testid="lesson-photo-problem">
              {t(PROBLEM[step.message])}
            </p>
            {step.message !== 'unsupported' && (
              <div className="bx-share__actions">
                <button className="bx-btn bx-btn--primary" onClick={choose}>
                  <Icon name="camera" />
                  {t('lessonPhoto.again')}
                </button>
              </div>
            )}
          </>
        )}

        {step.kind === 'review' && (
          <>
            {step.outline.confidence < SURE && (
              <p className="bx-lessonphoto__warn" role="status" data-testid="lesson-photo-unsure">
                {t('lessonPhoto.lowConfidence')}
              </p>
            )}
            <label className="bx-field">
              <span>{t('lessonPhoto.title')}</span>
              <input
                value={title}
                placeholder={t('lessonPhoto.untitled')}
                onChange={(e) => setTitle(e.target.value)}
                data-testid="lesson-photo-title"
              />
            </label>
            <fieldset className="bx-lessonphoto__sections">
              <legend>{t('lessonPhoto.sections')}</legend>
              {step.outline.sections.map((s, i) => (
                <label key={i} className="bx-check" data-testid="lesson-photo-section">
                  <input
                    type="checkbox"
                    checked={include[i] ?? true}
                    onChange={(e) =>
                      setInclude((prev) => prev.map((v, j) => (j === i ? e.target.checked : v)))
                    }
                  />
                  <span>
                    <strong>{s.heading ?? t('lessonPhoto.part', { n: i + 1 })}</strong>
                    <span className="bx-muted">
                      {' · '}
                      {tp('lessonPhoto.points', s.points.length)}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            {step.outline.questions.length > 0 && (
              <label className="bx-check">
                <input
                  type="checkbox"
                  checked={quickCheck}
                  onChange={(e) => setQuickCheck(e.target.checked)}
                  data-testid="lesson-photo-quick"
                />
                <span>{tp('lessonPhoto.questions', step.outline.questions.length)}</span>
              </label>
            )}
            <label className="bx-check">
              <input
                type="checkbox"
                checked={addPhotos}
                onChange={(e) => setAddPhotos(e.target.checked)}
              />
              <span>{t('lessonPhoto.addPhoto')}</span>
            </label>
            <div className="bx-share__actions">
              <button className="bx-btn" onClick={choose}>
                <Icon name="camera" />
                {t('lessonPhoto.again')}
              </button>
              <button
                className="bx-btn bx-btn--primary"
                onClick={() => void make(step.outline, step.photos)}
                data-testid="lesson-photo-make"
              >
                <Icon name="pages" />
                {t('lessonPhoto.make')}
              </button>
            </div>
          </>
        )}
        {picker}
      </div>
    </Dialog>
  );
}
