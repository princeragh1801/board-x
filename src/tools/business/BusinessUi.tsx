import { useEffect, useRef, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { tp, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { freeArea } from '../../ui/freeArea';
import { TEMPLATE_IDS, TEMPLATE_NAMES, TEMPLATE_ROLE, type TemplateId } from './templates';
import {
  dotItem,
  noteAt,
  STICKY_COLORS,
  STICKY_ROLE,
  stickyItem,
  nextStickySlot,
  tallyVotes,
  VOTE_ROLE,
} from './sticky';

/** Small drawings of each template, so they can be told apart without reading. */
function TemplateThumb({ id }: { id: TemplateId | 'blank' }) {
  const cells =
    id === 'swot'
      ? [
          [2, 8, 27, 16, '#b2f2bb'],
          [31, 8, 27, 16, '#ffc9c9'],
          [2, 26, 27, 16, '#a5d8ff'],
          [31, 26, 27, 16, '#ffec99'],
        ]
      : id === 'kanban'
        ? [
            [2, 8, 18, 34, '#e9ecef'],
            [21, 8, 18, 34, '#d0ebff'],
            [40, 8, 18, 34, '#d3f9d8'],
          ]
        : id === 'journey'
          ? Array.from({ length: 15 }, (_, i) => [
              12 + (i % 5) * 9.4,
              10 + Math.floor(i / 5) * 11,
              8.4,
              10,
              '#e5dbff',
            ])
          : [];
  return (
    <svg viewBox="0 0 60 44" className="bx-template__thumb" aria-hidden="true">
      <rect x="0.5" y="0.5" width="59" height="43" rx="3" className="bx-template__paper" />
      {cells.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="1.5" fill={c as string} />
      ))}
      {id === 'blank' && <path d="M18 30c6-10 10-12 14-6s8 4 10-4" className="bx-template__ink" />}
    </svg>
  );
}

/** Blank, SWOT, kanban, journey map. */
export function TemplatePicker({
  onPick,
  withBlank,
}: {
  onPick: (id: TemplateId | 'blank') => void;
  withBlank?: boolean;
}) {
  const t = useT();
  const ids: (TemplateId | 'blank')[] = withBlank ? ['blank', ...TEMPLATE_IDS] : [...TEMPLATE_IDS];
  return (
    <div className="bx-templates" role="group" aria-label={t('template.choose')}>
      {ids.map((id) => (
        <button
          key={id}
          className="bx-btn bx-template"
          onClick={() => onPick(id)}
          data-testid={`template-${id}`}
        >
          <TemplateThumb id={id} />
          <span>{t(id === 'blank' ? 'template.blank' : TEMPLATE_NAMES[id])}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Business mode's start screen: on a blank board, offer the meeting templates. It never blocks
 * the board: drawing anything (or choosing Blank) puts it away.
 */
export function TemplateStart({ onPick }: { onPick: (id: TemplateId | 'blank') => void }) {
  const t = useT();
  return (
    <section
      className="bx-template-start bx-panel"
      aria-label={t('template.start')}
      data-testid="template-start"
    >
      <h2>{t('template.start')}</h2>
      <TemplatePicker onPick={onPick} withBlank />
    </section>
  );
}

export function TemplatesDialog({
  onPick,
  onClose,
}: {
  onPick: (id: TemplateId) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={t('template.choose')} testId="templates" onClose={onClose}>
      <p className="bx-share__help">{t('template.help')}</p>
      <TemplatePicker onPick={(id) => id !== 'blank' && onPick(id)} />
    </Dialog>
  );
}

/** Type a note, Enter adds it, type the next one: fast for brainstorming. */
export function StickyComposer({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [color, setColor] = useState<string>(STICKY_COLORS[0]);
  const [added, setAdded] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const add = () => {
    const words = text.trim();
    if (!words) return;
    const notes = engine.itemsWithRole(STICKY_ROLE).map((n) => n.rect);
    // Template zones are the unlabelled frames (banners carry their title as a label)
    const zones = engine
      .itemsWithRole(TEMPLATE_ROLE)
      .filter((z) => !z.text)
      .map((z) => z.rect);
    const slot = nextStickySlot(notes, zones, freeArea(engine));
    engine.addItems([stickyItem(words, color, slot, slot.size)]);
    setText('');
    setAdded((n) => n + 1);
    ref.current?.focus();
  };

  return (
    <section
      className="bx-sticky-composer bx-panel"
      aria-label={t('sticky.title')}
      data-testid="sticky-composer"
    >
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            add();
          } else if (e.key === 'Escape') onClose();
        }}
        placeholder={t('sticky.placeholder')}
        aria-label={t('sticky.text')}
        rows={2}
        maxLength={140}
        style={{ background: color }}
        data-testid="sticky-text"
      />
      <div className="bx-sticky-composer__row">
        <div role="radiogroup" aria-label={t('sticky.colour')} className="bx-popover__row">
          {STICKY_COLORS.map((c, i) => (
            <button
              key={c}
              role="radio"
              aria-checked={color === c}
              aria-label={t('sticky.colourN', { n: i + 1 })}
              className="bx-btn bx-color"
              onClick={() => setColor(c)}
            >
              <span className="bx-color__dot" style={{ background: c }} />
            </button>
          ))}
        </div>
        <button
          className="bx-btn bx-btn--primary"
          onClick={add}
          disabled={!text.trim()}
          data-testid="sticky-add"
        >
          <Icon name="plus" />
          {t('sticky.add')}
        </button>
        <button className="bx-btn" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="close" />
        </button>
      </div>
      {added > 0 && (
        <p className="bx-share__help" role="status">
          {tp('sticky.added', added)}
        </p>
      )}
    </section>
  );
}

export const DOTS_PER_PERSON = 3;

/**
 * Dot voting on the sticky notes: each person taps the notes they like (3 dots), hands over
 * ("Next person"), and the results rank the notes.
 */
export function DotVoting({ engine, onClose }: { engine: CanvasEngine; onClose: () => void }) {
  const t = useT();
  const [person, setPerson] = useState(1);
  const [mine, setMine] = useState<string[]>([]);
  const [hint, setHint] = useState(false);
  const [results, setResults] = useState<ReturnType<typeof tallyVotes> | null>(null);
  const left = DOTS_PER_PERSON - mine.length;

  const vote = (clientX: number, clientY: number) => {
    const p = engine.clientToScene(clientX, clientY);
    const note = noteAt(engine.itemsWithRole(STICKY_ROLE), p);
    if (!note) {
      setHint(true);
      return;
    }
    setHint(false);
    if (left <= 0) return;
    const [id] = engine.addItems([dotItem(p)]);
    setMine((m) => [...m, id]);
  };

  const showResults = () =>
    setResults(tallyVotes(engine.itemsWithRole(STICKY_ROLE), engine.itemsWithRole(VOTE_ROLE)));

  return (
    <>
      <div
        className="bx-voting-layer"
        data-testid="voting-layer"
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          vote(e.clientX, e.clientY);
        }}
      />
      <section className="bx-voting bx-panel" aria-label={t('vote.title')} data-testid="voting">
        <p className="bx-voting__status" role="status" data-testid="voting-status">
          <span className="bx-voting__dots" aria-hidden="true">
            {Array.from({ length: DOTS_PER_PERSON }, (_, i) => (
              <span key={i} className={i < left ? 'is-left' : ''} />
            ))}
          </span>
          {hint
            ? t('vote.tapNote')
            : left
              ? tp('vote.left', left, { person })
              : t('vote.none', { person })}
        </p>
        <div className="bx-voting__actions">
          <button
            className="bx-btn bx-btn--text"
            disabled={!mine.length}
            onClick={() => {
              engine.deleteElements([mine[mine.length - 1]]);
              setMine((m) => m.slice(0, -1));
            }}
          >
            <Icon name="undo" />
            {t('vote.undo')}
          </button>
          <button
            className="bx-btn bx-btn--text"
            onClick={() => {
              setPerson((p) => p + 1);
              setMine([]);
              setHint(false);
            }}
            data-testid="voting-next"
          >
            <Icon name="arrowRight" />
            {t('vote.next')}
          </button>
          <button
            className="bx-btn bx-btn--primary"
            onClick={showResults}
            data-testid="voting-results"
          >
            <Icon name="check" />
            {t('vote.results')}
          </button>
          <button
            className="bx-btn"
            onClick={onClose}
            aria-label={t('vote.stop')}
            title={t('vote.stop')}
          >
            <Icon name="close" />
          </button>
        </div>
      </section>
      {results && (
        <Dialog
          title={t('vote.resultsTitle')}
          testId="vote-results"
          onClose={() => setResults(null)}
        >
          {results.length === 0 && <p className="bx-share__help">{t('vote.noVotes')}</p>}
          <ol className="bx-vote-results">
            {results.map(({ note, votes }) => (
              <li key={note.id} data-testid="vote-result" data-votes={votes}>
                <span className="bx-vote-results__text">{note.text || t('vote.untitled')}</span>
                <strong>{tp('vote.count', votes)}</strong>
              </li>
            ))}
          </ol>
          <div className="bx-share__actions">
            <button
              className="bx-btn bx-btn--text"
              onClick={() => {
                engine.deleteElements(engine.itemsWithRole(VOTE_ROLE).map((d) => d.id));
                setResults(null);
                setMine([]);
              }}
            >
              <Icon name="trash" />
              {t('vote.clear')}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
