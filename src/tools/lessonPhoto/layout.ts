import type { Rect, SceneItem } from '../../canvas/types';
import { approxMeasure, wrapLines, type Measure } from '../import/slideToScene';
import type { LessonOutline } from './outline';

/** Texts for the pages, already translated */
export interface LessonLabels {
  untitled: string;
  overview: string;
  quickCheck: string;
  photo: string;
  part: (n: number) => string;
  continued: (heading: string) => string;
}

export interface LessonPhoto {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface LessonChoices {
  /** The title as the teacher edited it */
  title: string;
  /** Which sections to make pages for (all when not given) */
  include?: readonly boolean[];
  quickCheck: boolean;
  photos: readonly LessonPhoto[];
}

/** Design size of a page; everything is scaled into the real frame */
const W = 1600;
const H = 900;
const MARGIN = 90;
/** Key points use the left part of the page; the rest is space to explain and draw */
const TEXT_WIDTH = 0.62;
const TITLE = 72;
const HEADING = 52;
const BODY = 34;
const LINE = 1.3;
const MAX_POINTS = 5;
const INK = '#1e1e1e';
const BULLET = '•  ';
const ACCENT = '#1f3a5f';

/** A 16:9 frame centred in the visible board area */
export function lessonFrame(view: Rect): Rect {
  const scale = Math.min((view.width * 0.94) / W, (view.height * 0.94) / H);
  return {
    x: view.x + (view.width - W * scale) / 2,
    y: view.y + (view.height - H * scale) / 2,
    width: W * scale,
    height: H * scale,
  };
}

/** The items of every page of the lesson, in order. */
export function lessonPages(
  outline: LessonOutline,
  choices: LessonChoices,
  labels: LessonLabels,
  frame: Rect,
  measure: Measure = approxMeasure,
): SceneItem[][] {
  const k = frame.width / W;
  const X = (x: number) => frame.x + x * k;
  const Y = (y: number) => frame.y + y * k;
  const text = (t: string, x: number, y: number, size: number, color = INK): SceneItem => ({
    kind: 'text',
    text: t,
    x: X(x),
    y: Y(y),
    fontSize: Math.round(size * k),
    color,
    font: 'sans',
  });
  /** Wrap in design units (measure works in any unit, it scales with the font size) */
  const wrap = (t: string, width: number, size: number) => wrapLines(t, width, size, measure);

  const sections = outline.sections
    .map((s, i) => ({ ...s, heading: s.heading ?? labels.part(i + 1) }))
    .filter((_, i) => choices.include?.[i] ?? true);
  const title = choices.title.trim() || outline.title || labels.untitled;
  const pages: SceneItem[][] = [];

  // Title page: the title and what the lesson covers
  const cover: SceneItem[] = [];
  let y = 200;
  for (const line of wrap(title, W - MARGIN * 2, TITLE).slice(0, 3)) {
    cover.push(text(line, MARGIN, y, TITLE, ACCENT));
    y += TITLE * LINE;
  }
  if (sections.length) {
    y += 40;
    cover.push(text(labels.overview, MARGIN, y, BODY * 1.1, ACCENT));
    y += BODY * 1.1 * LINE + 10;
    for (const s of sections.slice(0, 8)) {
      cover.push(
        text(`${BULLET}${wrap(s.heading, W - MARGIN * 2 - 40, BODY)[0]}`, MARGIN, y, BODY),
      );
      y += BODY * LINE;
    }
  }
  pages.push(cover);

  // One or more pages per section: heading, then up to five key points
  const bodyWidth = (W - MARGIN * 2) * TEXT_WIDTH;
  // Wrapped lines start under the text, not under the bullet
  const indent = measure(BULLET, BODY);
  const bottom = H - MARGIN;
  for (const s of sections) {
    let page: SceneItem[] = [];
    let first = true;
    let count = 0;
    const start = () => {
      const heading = first ? s.heading : labels.continued(s.heading);
      page = [];
      let hy = MARGIN;
      for (const line of wrap(heading, W - MARGIN * 2, HEADING).slice(0, 2)) {
        page.push(text(line, MARGIN, hy, HEADING, ACCENT));
        hy += HEADING * LINE;
      }
      pages.push(page);
      first = false;
      count = 0;
      return hy + 30;
    };
    y = start();
    for (const point of s.points) {
      const lines = wrap(point, bodyWidth - indent, BODY);
      const height = lines.length * BODY * LINE + 22;
      if (count >= MAX_POINTS || (count > 0 && y + height > bottom)) y = start();
      lines.forEach((line, i) => {
        page.push(text(i === 0 ? `${BULLET}${line}` : line, MARGIN + (i ? indent : 0), y, BODY));
        y += BODY * LINE;
      });
      y += 22;
      count++;
    }
  }

  // Quick check: the fill-in-the-blank questions (the answers are in the Quiz tool)
  if (choices.quickCheck && outline.questions.length) {
    const page: SceneItem[] = [text(labels.quickCheck, MARGIN, MARGIN, HEADING, ACCENT)];
    y = MARGIN + HEADING * LINE + 30;
    outline.questions.forEach((q, i) => {
      const lines = wrap(`${i + 1}.  ${q.question}`, W - MARGIN * 2, BODY);
      for (const line of lines) {
        page.push(text(line, MARGIN, y, BODY));
        y += BODY * LINE;
      }
      y += 28;
    });
    pages.push(page);
  }

  // The photos themselves, to point at while teaching
  for (const p of choices.photos) {
    const top = MARGIN + HEADING * LINE;
    const room = { w: W - MARGIN * 2, h: H - top - 40 };
    const scale = Math.min(room.w / p.width, room.h / p.height);
    const w = p.width * scale;
    const h = p.height * scale;
    pages.push([
      text(labels.photo, MARGIN, MARGIN * 0.6, HEADING * 0.8, ACCENT),
      {
        kind: 'image',
        dataUrl: p.dataUrl,
        mimeType: p.mimeType,
        rect: { x: X((W - w) / 2), y: Y(top), width: w * k, height: h * k },
        locked: true,
      },
    ]);
  }
  return pages;
}
