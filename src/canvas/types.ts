/**
 * Engine-neutral canvas contract. App code talks only to `CanvasEngine`; the Excalidraw adapter in
 * this folder is the only code that knows about Excalidraw, so the engine can be swapped later
 * (e.g. for a native Android ink layer or tldraw).
 */

export type ToolId =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'select'
  | 'hand'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'arrow'
  | 'line'
  | 'text'
  | 'laser';

export const ALL_TOOLS: readonly ToolId[] = [
  'pen',
  'highlighter',
  'eraser',
  'select',
  'hand',
  'rectangle',
  'ellipse',
  'diamond',
  'arrow',
  'line',
  'text',
  'laser',
];

/**
 * One drawn object. Apart from `id`, `version` and `index`, its shape belongs to the engine; callers
 * must treat it as opaque and only store, copy or hand it back.
 */
export interface SceneElement {
  readonly id: string;
  /** Increases on every edit; used to detect changes */
  readonly version?: number;
  /** Sortable z-order key (fractional index) */
  readonly index?: string | null;
  readonly [key: string]: unknown;
}

/** A JSON-serialisable snapshot of one board page. */
export interface BoardScene {
  elements: readonly SceneElement[];
  files: Readonly<Record<string, unknown>>;
}

export const EMPTY_SCENE: BoardScene = { elements: [], files: {} };

export interface InkStyle {
  color: string;
  /** 1 = thin, 2 = medium, 4 = bold */
  width: 1 | 2 | 4;
}

export type FontId = 'hand' | 'normal' | 'heading' | 'code';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type TextAlign = 'left' | 'center' | 'right';
/** Which ends of an arrow have a head */
export type ArrowEnds = 'none' | 'start' | 'end' | 'both';
export type Corners = 'round' | 'sharp';

/** How an object looks: what the options bar shows and changes. */
export interface ItemStyle {
  strokeColor: string;
  /** 'transparent' = no fill */
  backgroundColor: string;
  /** 1 = thin, 2 = medium, 4 = bold */
  strokeWidth: 1 | 2 | 4;
  strokeStyle: StrokeStyle;
  fontFamily: FontId;
  /** Pixels at 100% zoom */
  fontSize: number;
  textAlign: TextAlign;
  /** Text only: the whole text box is bold, italic, underlined and/or struck through */
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Text only: a marker colour behind the words ('transparent' = none) */
  highlight: string;
  /** Rectangles and diamonds only */
  corners: Corners;
  /** Arrows only */
  arrowheads: ArrowEnds;
  /** 0–100 */
  opacity: number;
}
export type StyleProp = keyof ItemStyle;

/** What the options bar is about right now. */
export interface StyleTarget {
  /** Something is selected (or being typed), or the options are for the next object of a tool */
  source: 'selection' | 'tool';
  /** The settings that apply, in display order (e.g. text has a font, shapes have a fill) */
  props: StyleProp[];
  /** Current values: the first selected object's, or the tool's */
  style: ItemStyle;
  /** Selected objects (0 for a tool) */
  count: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageInsert {
  /** data: URL of a PNG, JPEG, SVG or WebP image */
  dataUrl: string;
  mimeType: string;
  /** Scene-space rectangle; defaults to fit the current viewport */
  rect?: Rect;
  /** Lock the image so ink can be drawn over it without moving it (imported pages) */
  locked?: boolean;
}

export interface TextInsert {
  text: string;
  x: number;
  y: number;
  fontSize?: number;
  color?: string;
}

/** An object found on the page by its role (e.g. a sticky note), as plain data. */
export interface RoleItem {
  id: string;
  rect: Rect;
  /** Text inside it (a sticky note's words), or '' */
  text: string;
}

/** Engine-neutral description of an object to put on a page. */
export type SceneItem = SceneItemShape & {
  /** Items with the same group move and select together (e.g. a graph) */
  group?: string;
};

type SceneItemShape =
  | ({ kind: 'image'; rect: Rect } & ImageInsert)
  | {
      kind: 'text';
      text: string;
      x: number;
      y: number;
      fontSize: number;
      color?: string;
      align?: 'left' | 'center' | 'right';
      /** Width of the box the text is aligned within (for centre/right alignment) */
      boxWidth?: number;
      font?: 'hand' | 'sans';
      locked?: boolean;
    }
  | {
      kind: 'ellipse';
      rect: Rect;
      color: string;
      role?: string;
      /** Draw only the outline, this thick (default: a filled dot) */
      outline?: number;
    }
  | {
      /** Straight segments through `points` (scene coordinates): a line, arrow or polygon */
      kind: 'line';
      points: readonly { x: number; y: number }[];
      color: string;
      width: number;
      arrow?: boolean;
      /** Join the last point back to the first */
      closed?: boolean;
    }
  | {
      /** A freehand pen stroke; points in scene coordinates */
      kind: 'ink';
      points: readonly { x: number; y: number }[];
      color: string;
      width: InkStyle['width'];
    }
  | {
      kind: 'rect';
      rect: Rect;
      strokeColor?: string;
      backgroundColor?: string;
      locked?: boolean;
      /** Text shown centred inside the rectangle */
      label?: string;
      labelColor?: string;
      /** Font size of the label (default: from the rectangle's height) */
      labelSize?: number;
      /** Marks special objects (e.g. 'reveal-card') */
      role?: string;
      /** Outline thickness (default 1, or 2 with a label) */
      strokeWidth?: number;
    };

/** A freehand pen stroke on the page, in scene coordinates. */
export interface InkStroke {
  id: string;
  points: readonly { x: number; y: number }[];
  color: string;
  width: number;
}

export interface ExportPngOptions {
  /** Pixel ratio (default 2) */
  scale?: number;
  /** Fit the image inside this many pixels (for thumbnails); overrides `scale` */
  maxSize?: number;
  background?: string;
}

export interface SceneChangeInfo {
  settled: boolean;
}

export interface CanvasEngine {
  readonly kind: string;
  /**
   * Switch tool. `immediate` applies it synchronously, so a pointer event that is being dispatched
   * right now already uses the new tool (used by gestures).
   */
  setTool(tool: ToolId, opts?: { immediate?: boolean }): void;
  getTool(): ToolId;
  setInkStyle(style: Partial<InkStyle>): void;
  getInkStyle(): InkStyle;
  /** Current page content */
  getScene(): BoardScene;
  /** Replace the page content (e.g. page switch or reload). Does not fire `onSceneChange`. */
  loadScene(scene: BoardScene): void;
  /**
   * Fires after the user (or an insert call) changed the elements of the current page. `settled` is
   * false while a stroke, drag, resize or text edit is still in progress; a settled change is one
   * undo step.
   */
  onSceneChange(cb: (scene: BoardScene, info: SceneChangeInfo) => void): () => void;
  onToolChange(cb: (tool: ToolId) => void): () => void;
  addImage(image: ImageInsert): Promise<void>;
  /**
   * Build a page scene holding these images, without touching the current page (used to import
   * PDF pages as new board pages). Each image needs a `rect`.
   */
  createImageScene(images: readonly (ImageInsert & { rect: Rect })[]): BoardScene;
  /** Build a page scene from simple items (imported slides, templates…). */
  createScene(items: readonly SceneItem[]): BoardScene;
  /** Add items to the current page as one undoable change; returns the new element ids. */
  addItems(items: readonly SceneItem[]): string[];
  /** Scene-space bounds of the selection, or null if nothing is selected */
  getSelectionBounds(): Rect | null;
  /** Select these elements (and switch to the select tool) */
  select(ids: readonly string[]): void;
  /** The element that shows the rendered board (for the magnifier), or null */
  getRenderSurface(): HTMLCanvasElement | null;
  /** Convert a scene point to client (screen) coordinates */
  sceneToClient(x: number, y: number): { x: number; y: number };
  /** Convert a client (screen) point to scene coordinates */
  clientToScene(x: number, y: number): { x: number; y: number };
  /** Make sure the fonts used for text are loaded, so text is measured correctly. */
  loadFonts(): Promise<void>;
  addText(text: TextInsert): void;
  /** Text of the selected text elements, joined by newlines (for text-to-speech) */
  getSelectedText(): string;
  /** Ids of selected elements */
  getSelectedIds(): string[];
  /** Ids of all (non-deleted) elements on the page, in z-order */
  elementIds(): string[];
  /** Delete elements (one undoable change) */
  deleteElements(ids: readonly string[]): void;
  /** Replace elements with new items in one undoable change; returns the new ids */
  replaceElements(ids: readonly string[], items: readonly SceneItem[]): string[];
  /** Pen strokes on the page (all, or only these ids) */
  inkStrokes(ids?: readonly string[]): InkStroke[];
  /**
   * Erase unlocked elements touched by a circle at a screen point (client px, radius in px).
   * Returns how many were erased.
   */
  eraseAt(clientX: number, clientY: number, radius: number): number;
  /**
   * Group several changes (e.g. a palm-erase sweep) into one undo step: changes inside a batch are
   * reported as not settled, and `endBatch` reports the settled result.
   */
  beginBatch(): void;
  endBatch(): void;
  /** Objects on the current page made with this `role` (see SceneItem), in z-order */
  itemsWithRole(role: string): RoleItem[];
  /** The options for the selection, or for the current tool; null when there are none */
  getStyleTarget(): StyleTarget | null;
  /**
   * Change how the selection looks (one undoable change), and remember it for the next objects of
   * those kinds. With nothing selected it only sets the current tool's style.
   */
  setStyle(patch: Partial<ItemStyle>): void;
  /** Fires when the selection, the tool or a style changes */
  onStyleTargetChange(cb: () => void): () => void;
  /** Copy the selection a little down and right, and select the copy (one undoable change) */
  duplicateSelection(): void;
  /** Move the selection above (front) or below (back) everything else */
  arrangeSelection(where: 'front' | 'back'): void;
  /** The board's colour behind everything (default white); exports and thumbnails use it */
  setBackground(color: string): void;
  getBackground(): string;
  /** Show squared graph paper behind the page (shapes snap to it) */
  setGraphPaper(on: boolean): void;
  isGraphPaper(): boolean;
  /** Pan and zoom so everything on the page is in view (used when replaying a lesson) */
  scrollToContent(): void;
  /** The visible area in scene coordinates */
  getViewportRect(): Rect;
  /** Render a scene to PNG (defaults to the current page) */
  exportPng(scene?: BoardScene, opts?: ExportPngOptions): Promise<Blob>;
  /** Render a scene to an SVG element (defaults to the current page) */
  exportSvg(scene?: BoardScene): Promise<SVGSVGElement>;
  /** The element that receives pointer input, for gesture handling */
  getInputElement(): HTMLElement | null;
}
