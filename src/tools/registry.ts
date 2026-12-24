import type { ToolId } from '../canvas/types';
import type { MessageKey } from '../i18n';
import type { IconName } from '../ui/icons';

/**
 * Every tool the user can reach. The floating toolbar shows a mode's default tools; all others are
 * in "More" with search. Later tasks register more tools here (annotation, classroom, STEM…).
 */
export interface ToolDef {
  id: string;
  label: MessageKey;
  icon: IconName;
  /** Extra search words (English; translations are searched through the label) */
  keywords?: string[];
  /** Grouping in the More panel */
  group: ToolGroup;
  /** A canvas tool switches the drawing tool; an action runs once; a panel opens a widget. */
  kind: 'canvas' | 'action' | 'panel';
  canvasTool?: ToolId;
}

export type ToolGroup =
  | 'draw'
  | 'shapes'
  | 'edit'
  | 'insert'
  | 'present'
  | 'classroom'
  | 'stem'
  | 'business'
  | 'file'
  | 'settings';

const tools: ToolDef[] = [];

export function registerTool(def: ToolDef): void {
  const i = tools.findIndex((t) => t.id === def.id);
  if (i >= 0) tools[i] = def;
  else tools.push(def);
}

export function allTools(): readonly ToolDef[] {
  return tools;
}

export function getTool(id: string): ToolDef | undefined {
  return tools.find((t) => t.id === id);
}

const canvas = (
  id: ToolId,
  label: MessageKey,
  icon: IconName,
  group: ToolGroup,
  keywords: string[] = [],
): ToolDef => ({ id, label, icon, group, kind: 'canvas', canvasTool: id, keywords });

const builtIn: ToolDef[] = [
  canvas('pen', 'tool.pen', 'pen', 'draw', ['write', 'draw', 'ink', 'marker']),
  canvas('highlighter', 'tool.highlighter', 'highlighter', 'draw', ['highlight', 'marker']),
  canvas('eraser', 'tool.eraser', 'eraser', 'draw', ['erase', 'rubber', 'delete']),
  canvas('select', 'tool.select', 'select', 'edit', ['move', 'pick', 'choose', 'pointer']),
  canvas('hand', 'tool.hand', 'hand', 'edit', ['pan', 'scroll', 'move board']),
  canvas('text', 'tool.text', 'text', 'draw', ['type', 'keyboard', 'words', 'label']),
  canvas('rectangle', 'tool.rectangle', 'rectangle', 'shapes', ['square', 'box', 'shape']),
  canvas('ellipse', 'tool.ellipse', 'ellipse', 'shapes', ['circle', 'oval', 'shape']),
  canvas('diamond', 'tool.diamond', 'diamond', 'shapes', ['rhombus', 'shape']),
  canvas('arrow', 'tool.arrow', 'arrow', 'shapes', ['pointer', 'shape']),
  canvas('line', 'tool.line', 'line', 'shapes', ['straight', 'ruler', 'shape']),
  canvas('laser', 'tool.laser', 'laser', 'present', ['pointer', 'present', 'show']),
  {
    id: 'undo',
    label: 'tool.undo',
    icon: 'undo',
    group: 'edit',
    kind: 'action',
    keywords: ['back', 'oops'],
  },
  {
    id: 'redo',
    label: 'tool.redo',
    icon: 'redo',
    group: 'edit',
    kind: 'action',
    keywords: ['again'],
  },
  {
    id: 'import',
    label: 'tool.import',
    icon: 'import',
    group: 'insert',
    kind: 'action',
    keywords: [
      'pdf',
      'image',
      'picture',
      'photo',
      'open',
      'file',
      'upload',
      'insert',
      'powerpoint',
      'pptx',
      'slides',
      'ppt',
    ],
  },
  {
    id: 'shade',
    label: 'tool.shade',
    icon: 'shade',
    group: 'present',
    kind: 'panel',
    keywords: ['cover', 'hide', 'blind', 'curtain', 'reveal'],
  },
  {
    id: 'spotlight',
    label: 'tool.spotlight',
    icon: 'spotlight',
    group: 'present',
    kind: 'panel',
    keywords: ['focus', 'highlight', 'torch', 'light'],
  },
  {
    id: 'magnifier',
    label: 'tool.magnifier',
    icon: 'magnifier',
    group: 'present',
    kind: 'panel',
    keywords: ['zoom', 'lens', 'enlarge', 'bigger'],
  },
  {
    id: 'reveal-card',
    label: 'tool.revealCard',
    icon: 'reveal',
    group: 'present',
    kind: 'action',
    keywords: ['hide', 'cover', 'answer', 'surprise', 'card'],
  },
  {
    id: 'timer',
    label: 'tool.timer',
    icon: 'timer',
    group: 'classroom',
    kind: 'panel',
    keywords: ['countdown', 'clock', 'time', 'minutes', 'alarm'],
  },
  {
    id: 'stopwatch',
    label: 'tool.stopwatch',
    icon: 'stopwatch',
    group: 'classroom',
    kind: 'panel',
    keywords: ['clock', 'time', 'count up', 'lap', 'race'],
  },
  {
    id: 'spinner',
    label: 'tool.spinner',
    icon: 'spinner',
    group: 'classroom',
    kind: 'panel',
    keywords: ['wheel', 'spin', 'random', 'lucky', 'chance'],
  },
  {
    id: 'dice',
    label: 'tool.dice',
    icon: 'dice',
    group: 'classroom',
    kind: 'panel',
    keywords: ['die', 'roll', 'random', 'number', 'game'],
  },
  {
    id: 'name-picker',
    label: 'tool.namePicker',
    icon: 'namePicker',
    group: 'classroom',
    kind: 'panel',
    keywords: ['random', 'student', 'pick', 'choose', 'class list', 'names', 'who'],
  },
  {
    id: 'group-maker',
    label: 'tool.groupMaker',
    icon: 'groups',
    group: 'classroom',
    kind: 'panel',
    keywords: ['teams', 'groups', 'pairs', 'random', 'class list', 'split'],
  },
  {
    id: 'save-board',
    label: 'tool.saveBoard',
    icon: 'save',
    group: 'file',
    kind: 'action',
    keywords: ['save', 'download', 'file', 'boardx', 'lesson', 'backup', 'keep'],
  },
  {
    id: 'open-board',
    label: 'tool.openBoard',
    icon: 'folder',
    group: 'file',
    kind: 'action',
    keywords: ['open', 'load', 'file', 'boardx', 'lesson'],
  },
  {
    id: 'export-pdf',
    label: 'tool.exportPdf',
    icon: 'filePdf',
    group: 'file',
    kind: 'action',
    keywords: ['pdf', 'export', 'print', 'share', 'notes', 'download'],
  },
  {
    id: 'export-png',
    label: 'tool.exportPng',
    icon: 'image',
    group: 'file',
    kind: 'action',
    keywords: ['png', 'image', 'picture', 'photo', 'export', 'screenshot', 'share'],
  },
  {
    id: 'share',
    label: 'tool.share',
    icon: 'qr',
    group: 'present',
    kind: 'panel',
    keywords: ['share', 'live', 'qr', 'code', 'students', 'join', 'collaborate', 'sync', 'room'],
  },
  {
    id: 'join',
    label: 'tool.join',
    icon: 'join',
    group: 'present',
    kind: 'panel',
    keywords: ['join', 'code', 'qr', 'live', 'connect', 'room', 'collaborate'],
  },
  {
    id: 'remote',
    label: 'tool.remote',
    icon: 'phone',
    group: 'present',
    kind: 'panel',
    keywords: ['remote', 'phone', 'mobile', 'notes', 'photo', 'camera', 'control', 'clicker'],
  },
  {
    id: 'quiz',
    label: 'tool.quiz',
    icon: 'quiz',
    group: 'classroom',
    kind: 'panel',
    keywords: ['quiz', 'poll', 'question', 'mcq', 'vote', 'test', 'exit ticket', 'assessment'],
  },
  {
    id: 'quiz-reports',
    label: 'tool.quizReports',
    icon: 'grid',
    group: 'classroom',
    kind: 'panel',
    keywords: ['report', 'results', 'marks', 'scores', 'quiz', 'csv', 'spreadsheet'],
  },
  {
    id: 'sticky',
    label: 'tool.sticky',
    icon: 'sticky',
    group: 'business',
    kind: 'panel',
    keywords: ['sticky', 'note', 'post-it', 'idea', 'brainstorm', 'card'],
  },
  {
    id: 'templates',
    label: 'tool.templates',
    icon: 'templates',
    group: 'business',
    kind: 'panel',
    keywords: ['template', 'swot', 'kanban', 'journey', 'framework', 'retro', 'layout'],
  },
  {
    id: 'voting',
    label: 'tool.voting',
    icon: 'voting',
    group: 'business',
    kind: 'panel',
    keywords: ['vote', 'voting', 'dot', 'prioritise', 'prioritize', 'rank', 'decide'],
  },
  {
    id: 'equation',
    label: 'tool.equation',
    icon: 'equation',
    group: 'stem',
    kind: 'panel',
    keywords: ['equation', 'latex', 'formula', 'maths', 'math', 'fraction', 'integral', 'symbol'],
  },
  {
    id: 'grapher',
    label: 'tool.grapher',
    icon: 'grapher',
    group: 'stem',
    kind: 'panel',
    keywords: ['graph', 'function', 'plot', 'curve', 'parabola', 'sine', 'axes', 'maths'],
  },
  {
    id: 'smart-shapes',
    label: 'tool.smartShapes',
    icon: 'smartShapes',
    group: 'draw',
    kind: 'action',
    keywords: [
      'shape recognition',
      'clean up',
      'neat',
      'circle',
      'square',
      'straight line',
      'auto shape',
      'magic',
    ],
  },
  {
    id: 'ink-to-text',
    label: 'tool.inkToText',
    icon: 'handwriting',
    group: 'draw',
    kind: 'panel',
    keywords: ['handwriting', 'ocr', 'recognise', 'convert', 'type', 'text', 'hindi', 'read'],
  },
  {
    id: 'connect-school',
    label: 'tool.connectSchool',
    icon: 'school',
    group: 'settings',
    kind: 'panel',
    keywords: ['school', 'admin', 'licence', 'license', 'enrol', 'panel', 'fleet', 'organisation'],
  },
  {
    id: 'lesson-from-photo',
    label: 'tool.lessonFromPhoto',
    icon: 'camera',
    group: 'insert',
    kind: 'panel',
    keywords: [
      'textbook',
      'book',
      'photo',
      'camera',
      'scan',
      'chapter',
      'page',
      'lesson',
      'notes',
      'read',
      'पाठ',
      'किताब',
    ],
  },
  {
    id: 'type-in-language',
    label: 'tool.typeInLanguage',
    icon: 'language',
    group: 'insert',
    kind: 'panel',
    keywords: [
      'type',
      'keyboard',
      'transliterate',
      'hindi',
      'script',
      'language',
      'phonetic',
      'text',
    ],
  },
  {
    id: 'graph-paper',
    label: 'tool.graphPaper',
    icon: 'grid',
    group: 'stem',
    kind: 'action',
    keywords: ['graph paper', 'grid', 'squared', 'background', 'lines', 'maths'],
  },
  {
    id: 'ruler',
    label: 'tool.ruler',
    icon: 'ruler',
    group: 'stem',
    kind: 'panel',
    keywords: ['ruler', 'scale', 'straight line', 'measure', 'cm', 'geometry'],
  },
  {
    id: 'protractor',
    label: 'tool.protractor',
    icon: 'protractor',
    group: 'stem',
    kind: 'panel',
    keywords: ['protractor', 'angle', 'degrees', 'measure', 'geometry'],
  },
  {
    id: 'compass',
    label: 'tool.compass',
    icon: 'compass',
    group: 'stem',
    kind: 'panel',
    keywords: ['compass', 'circle', 'arc', 'radius', 'geometry'],
  },
  {
    id: 'record',
    label: 'tool.record',
    icon: 'record',
    group: 'present',
    kind: 'action',
    keywords: ['record', 'recording', 'replay', 'lecture', 'voice', 'audio', 'video', 'lesson'],
  },
  {
    id: 'lessons',
    label: 'tool.lessons',
    icon: 'play',
    group: 'present',
    kind: 'panel',
    keywords: ['recordings', 'replay', 'lessons', 'watch', 'playback', 'share', 'lecture'],
  },
  {
    id: 'search-lessons',
    label: 'tool.search',
    icon: 'search',
    group: 'present',
    kind: 'panel',
    keywords: ['search', 'find', 'lessons', 'transcript', 'said', 'written', 'recordings', 'खोज'],
  },
  {
    id: 'class-progress',
    label: 'tool.classPoints',
    icon: 'trophy',
    group: 'classroom',
    kind: 'panel',
    keywords: [
      'house points',
      'points',
      'streak',
      'leaderboard',
      'rewards',
      'score',
      'houses',
      'merit',
    ],
  },
  {
    id: 'zones',
    label: 'tool.zones',
    icon: 'zones',
    group: 'classroom',
    kind: 'panel',
    keywords: ['team', 'teams', 'zones', 'split', 'race', 'game', 'competition', 'groups', 'multi'],
  },
  {
    id: 'scan-cards',
    label: 'tool.scanCards',
    icon: 'camera',
    group: 'classroom',
    kind: 'panel',
    keywords: ['cards', 'answer cards', 'scan', 'camera', 'qr', 'no phones', 'mcq'],
  },
  {
    id: 'attendance',
    label: 'tool.attendance',
    icon: 'attendance',
    group: 'classroom',
    kind: 'panel',
    keywords: [
      'attendance',
      'register',
      'roll call',
      'present',
      'absent',
      'cards',
      'हाजिरी',
      'उपस्थिति',
    ],
  },
  {
    id: 'recap',
    label: 'tool.recap',
    icon: 'recap',
    group: 'classroom',
    kind: 'panel',
    keywords: [
      'recap',
      'parents',
      'whatsapp',
      'homework',
      'summary',
      'message',
      'diary',
      'अभिभावक',
      'गृहकार्य',
    ],
  },
  {
    id: 'print-cards',
    label: 'tool.printCards',
    icon: 'filePdf',
    group: 'classroom',
    kind: 'action',
    keywords: ['cards', 'answer cards', 'print', 'pdf', 'qr', 'class set'],
  },
  {
    id: 'install',
    label: 'tool.install',
    icon: 'install',
    group: 'settings',
    kind: 'action',
    keywords: ['install', 'app', 'offline', 'home screen', 'desktop', 'shortcut'],
  },
  {
    id: 'ink-latency',
    label: 'tool.inkLatency',
    icon: 'stopwatch',
    group: 'settings',
    kind: 'panel',
    keywords: ['latency', 'speed', 'lag', 'delay', 'pen', 'test', 'performance'],
  },
  {
    id: 'mode',
    label: 'tool.mode',
    icon: 'mode',
    group: 'settings',
    kind: 'action',
    keywords: ['school', 'college', 'coaching', 'business', 'office', 'toolbar', 'settings'],
  },
  {
    id: 'language',
    label: 'tool.language',
    icon: 'language',
    group: 'settings',
    kind: 'action',
    keywords: ['hindi', 'marathi', 'tamil', 'bengali', 'english', 'translate', 'bhasha', 'भाषा'],
  },
  {
    id: 'voice',
    label: 'tool.voice',
    icon: 'mic',
    group: 'present',
    kind: 'action',
    keywords: [
      'voice',
      'speech',
      'speak',
      'commands',
      'hands free',
      'microphone',
      'hindi',
      'awaaz',
    ],
  },
  {
    id: 'read-aloud',
    label: 'tool.readAloud',
    icon: 'speaker',
    group: 'present',
    kind: 'action',
    keywords: ['speak', 'speech', 'voice', 'tts', 'listen', 'read', 'accessibility'],
  },
  {
    id: 'accessibility',
    label: 'tool.accessibility',
    icon: 'accessibility',
    group: 'settings',
    kind: 'action',
    keywords: ['contrast', 'large', 'big', 'zoom', 'keyboard', 'vision', 'theme', 'a11y'],
  },
  {
    id: 'board-color',
    label: 'tool.boardColor',
    icon: 'palette',
    group: 'settings',
    kind: 'action',
    keywords: [
      'background',
      'board colour',
      'board color',
      'colour',
      'color',
      'chalkboard',
      'blackboard',
      'green board',
      'dark',
      'theme',
      'बोर्ड का रंग',
      'पृष्ठभूमि',
    ],
  },
  {
    id: 'follow-hand',
    label: 'tool.followHand',
    icon: 'follow',
    group: 'edit',
    kind: 'action',
    keywords: ['toolbar', 'reach', 'move toolbar'],
  },
];
builtIn.forEach(registerTool);

export const SHAPE_TOOLS: ToolId[] = ['rectangle', 'ellipse', 'diamond', 'arrow', 'line'];

/** Search tools by translated label, id and keywords. */
export function searchTools(query: string, translate: (k: MessageKey) => string): ToolDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...tools];
  return tools.filter((t) =>
    [translate(t.label), t.id, ...(t.keywords ?? [])].some((s) => s.toLowerCase().includes(q)),
  );
}
