import type { Rect, SceneItem } from '../../canvas/types';
import type { MessageKey } from '../../i18n';

/**
 * Meeting frameworks as board content: locked frames and headings (so sticky notes can be
 * dragged over them without moving the frame), sized to fit the visible board.
 */

/** Role of template frames and banners on the board */
export const TEMPLATE_ROLE = 'template';

export type TemplateId = 'swot' | 'kanban' | 'journey';
export const TEMPLATE_IDS: readonly TemplateId[] = ['swot', 'kanban', 'journey'];

export const TEMPLATE_NAMES: Record<TemplateId, MessageKey> = {
  swot: 'template.swot',
  kanban: 'template.kanban',
  journey: 'template.journey',
};

/** Design size; templates are scaled to the visible area */
const W = 1600;
const H = 900;
const INK = '#1b1f24';

type Translate = (key: MessageKey) => string;

interface Frame {
  /** Places design coordinates on the board */
  r: (x: number, y: number, w: number, h: number) => Rect;
  s: number;
}

function frameFor(view: Rect): Frame {
  const s = Math.min((view.width * 0.92) / W, (view.height * 0.86) / H);
  const ox = view.x + (view.width - W * s) / 2;
  const oy = view.y + (view.height - H * s) / 2;
  return { s, r: (x, y, w, h) => ({ x: ox + x * s, y: oy + y * s, width: w * s, height: h * s }) };
}

function heading(
  f: Frame,
  text: string,
  x: number,
  y: number,
  size: number,
  color = INK,
): SceneItem {
  const p = f.r(x, y, 0, 0);
  return {
    kind: 'text',
    text,
    x: p.x,
    y: p.y,
    fontSize: size * f.s,
    color,
    font: 'sans',
    locked: true,
    role: undefined,
  } as SceneItem;
}

function zone(
  f: Frame,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
): SceneItem {
  return {
    kind: 'rect',
    rect: f.r(x, y, w, h),
    backgroundColor: fill,
    strokeColor: stroke,
    locked: true,
    role: TEMPLATE_ROLE,
  };
}

function banner(
  f: Frame,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  color: string,
): SceneItem {
  return {
    kind: 'rect',
    rect: f.r(x, y, w, h),
    backgroundColor: color,
    strokeColor: color,
    label: text,
    labelColor: '#ffffff',
    labelSize: 30 * f.s,
    locked: true,
    role: TEMPLATE_ROLE,
  };
}

function swot(f: Frame, t: Translate): SceneItem[] {
  const quads: [MessageKey, number, number, string, string][] = [
    ['swot.strengths', 0, 80, '#ebfbee', '#2b8a3e'],
    ['swot.weaknesses', 808, 80, '#fff5f5', '#c92a2a'],
    ['swot.opportunities', 0, 494, '#e7f5ff', '#1864ab'],
    ['swot.threats', 808, 494, '#fff9db', '#e67700'],
  ];
  return [
    heading(f, t('template.swot'), 0, 0, 48),
    ...quads.flatMap(([key, x, y, fill, stroke]) => [
      zone(f, x, y, 792, 406, fill, stroke),
      heading(f, t(key), x + 24, y + 20, 36, stroke),
    ]),
  ];
}

function kanban(f: Frame, t: Translate): SceneItem[] {
  const cols: [MessageKey, string][] = [
    ['kanban.todo', '#495057'],
    ['kanban.doing', '#1864ab'],
    ['kanban.done', '#2b8a3e'],
  ];
  const w = (W - 2 * 24) / 3;
  return [
    heading(f, t('template.kanban'), 0, 0, 48),
    ...cols.flatMap(([key, color], i) => [
      zone(f, i * (w + 24), 80, w, H - 80, '#f8f9fa', '#ced4da'),
      banner(f, i * (w + 24), 80, w, 70, t(key), color),
    ]),
  ];
}

function journey(f: Frame, t: Translate): SceneItem[] {
  const stages: MessageKey[] = [
    'journey.discover',
    'journey.consider',
    'journey.buy',
    'journey.use',
    'journey.recommend',
  ];
  const rows: MessageKey[] = [
    'journey.actions',
    'journey.thoughts',
    'journey.feelings',
    'journey.pains',
    'journey.ideas',
  ];
  const left = 220;
  const top = 160;
  const cw = (W - left) / stages.length;
  const rh = (H - top) / rows.length;
  const items: SceneItem[] = [heading(f, t('template.journey'), 0, 0, 48)];
  stages.forEach((key, i) =>
    items.push(banner(f, left + i * cw + 4, 80, cw - 8, 70, t(key), '#5f3dc4')),
  );
  rows.forEach((key, j) => {
    items.push(heading(f, t(key), 0, top + j * rh + rh / 2 - 16, 26, '#5f3dc4'));
    stages.forEach((_, i) =>
      items.push(
        zone(
          f,
          left + i * cw + 4,
          top + j * rh + 4,
          cw - 8,
          rh - 8,
          j % 2 ? '#f8f0fc' : '#f3f0ff',
          '#d0bfff',
        ),
      ),
    );
  });
  return items;
}

/** The template's items, fitted into `view` (scene coordinates), in the UI language. */
export function templateItems(id: TemplateId, t: Translate, view: Rect): SceneItem[] {
  const f = frameFor(view);
  if (id === 'swot') return swot(f, t);
  if (id === 'kanban') return kanban(f, t);
  return journey(f, t);
}
