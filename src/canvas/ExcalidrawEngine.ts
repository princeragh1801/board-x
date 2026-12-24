import { flushSync } from 'react-dom';
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
  getSceneVersion,
  newElementWith,
  restoreElements,
  FONT_FAMILY,
  viewportCoordsToSceneCoords,
} from '@excalidraw/excalidraw';
import { generateNKeysBetween } from 'fractional-indexing';
import { hitsElement, type HitElement } from './hitTest';
import type { ExcalidrawImperativeAPI, BinaryFileData } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { fromExcalidrawTool, toExcalidrawTool } from './toolMapping';
import type {
  BoardScene,
  CanvasEngine,
  ExportPngOptions,
  ImageInsert,
  InkStyle,
  Rect,
  InkStroke,
  RoleItem,
  SceneChangeInfo,
  SceneItem,
  TextInsert,
  ToolId,
} from './types';

type Listener<T> = (value: T) => void;

let idCounter = 0;
/** A pen stroke as an Excalidraw freedraw element (points are stored relative to x, y). */
function lineElement(item: Extract<SceneItem, { kind: 'line' }>): ExcalidrawElement {
  const pts = item.closed ? [...item.points, item.points[0]] : [...item.points];
  const x = pts[0]?.x ?? 0;
  const y = pts[0]?.y ?? 0;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [el] = restoreElements(
    [
      {
        type: item.arrow ? 'arrow' : 'line',
        id: newFileId(),
        x,
        y,
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
        points: pts.map((p) => [p.x - x, p.y - y]),
        strokeColor: item.color,
        backgroundColor: 'transparent',
        strokeWidth: item.width,
        roughness: 0,
        opacity: 100,
        roundness: null,
        startArrowhead: null,
        endArrowhead: item.arrow ? 'arrow' : null,
      } as unknown as ExcalidrawElement,
    ],
    null,
  );
  return el;
}

function inkElement(item: Extract<SceneItem, { kind: 'ink' }>): ExcalidrawElement {
  const xs = item.points.map((p) => p.x);
  const ys = item.points.map((p) => p.y);
  const x = item.points[0]?.x ?? 0;
  const y = item.points[0]?.y ?? 0;
  const points = item.points.map((p) => [p.x - x, p.y - y]);
  const [el] = restoreElements(
    [
      {
        type: 'freedraw',
        id: newFileId(),
        x,
        y,
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
        points,
        pressures: [],
        simulatePressure: true,
        lastCommittedPoint: points[points.length - 1] ?? null,
        strokeColor: item.color,
        backgroundColor: 'transparent',
        strokeWidth: item.width,
        opacity: 100,
        roughness: 0,
      } as unknown as ExcalidrawElement,
    ],
    null,
  );
  return el;
}

export function newFileId(): string {
  idCounter += 1;
  return `f${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function loadImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') return resolve({ width: 800, height: 600 });
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    img.onerror = () => resolve({ width: 800, height: 600 });
    img.src = dataUrl;
  });
}

/** Fit `size` inside `box` (keeping aspect ratio) and centre it. */
export function fitRect(size: { width: number; height: number }, box: Rect, margin = 0.9): Rect {
  const scale = Math.min((box.width * margin) / size.width, (box.height * margin) / size.height, 1);
  const width = size.width * scale;
  const height = size.height * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** True when no stroke, drag, resize, rotation or text edit is in progress. */
export function isSettled(s: {
  newElement?: unknown;
  multiElement?: unknown;
  editingTextElement?: unknown;
  resizingElement?: unknown;
  selectedElementsAreBeingDragged?: boolean;
  isResizing?: boolean;
  isRotating?: boolean;
}): boolean {
  return !(
    s.newElement ||
    s.multiElement ||
    s.editingTextElement ||
    s.resizingElement ||
    s.selectedElementsAreBeingDragged ||
    s.isResizing ||
    s.isRotating
  );
}

/** How often an in-progress edit (stroke, drag, typing) is reported to listeners. */
export const IN_PROGRESS_INTERVAL = 250;

export class ExcalidrawEngine implements CanvasEngine {
  readonly kind = 'excalidraw';
  private tool: ToolId = 'pen';
  private ink: InkStyle = { color: '#1e1e1e', width: 2 };
  private lastVersion = -1;
  private wasSettled = true;
  private batchDepth = 0;
  private batchChanged = false;
  private applying = false;
  private sceneListeners = new Set<(scene: BoardScene, info: SceneChangeInfo) => void>();
  private toolListeners = new Set<Listener<ToolId>>();
  private unsubscribe: () => void;
  private inProgressTimer: ReturnType<typeof setTimeout> | null = null;
  private lastInProgressAt = -Infinity;

  constructor(
    private readonly api: ExcalidrawImperativeAPI,
    private readonly container: HTMLElement | null = null,
  ) {
    this.lastVersion = getSceneVersion(api.getSceneElementsIncludingDeleted());
    this.unsubscribe = api.onChange((elements, appState) => {
      const type = appState.activeTool.type;
      const expected = toExcalidrawTool(this.tool, this.ink).type;
      if (!this.applying && type !== expected) {
        this.tool = fromExcalidrawTool(type, this.tool);
        this.toolListeners.forEach((l) => l(this.tool));
      }
      const version = getSceneVersion(elements);
      const settled = isSettled(appState) && this.batchDepth === 0;
      // Report real edits, plus the moment an in-progress edit finishes (it may not bump the version).
      if (version !== this.lastVersion || (settled && !this.wasSettled)) {
        if (this.batchDepth > 0 && version !== this.lastVersion) this.batchChanged = true;
        this.lastVersion = version;
        this.wasSettled = settled;
        if (settled) {
          this.cancelInProgressReport();
          this.notify(true);
        } else {
          this.reportInProgress();
        }
      }
    });
    this.applyTool();
  }

  private notify(settled: boolean): void {
    const scene = this.getScene();
    this.sceneListeners.forEach((l) => l(scene, { settled }));
  }

  /**
   * While a stroke or drag is in progress the canvas changes on every pointer move. Copying the
   * whole scene for listeners each time would put work on the pen's critical path (and grows with
   * the page), so in-progress changes are reported at most every IN_PROGRESS_INTERVAL ms. The
   * finished change is always reported at once.
   */
  private reportInProgress(): void {
    if (this.inProgressTimer) return;
    const wait = this.lastInProgressAt + IN_PROGRESS_INTERVAL - performance.now();
    if (wait <= 0) {
      this.lastInProgressAt = performance.now();
      this.notify(false);
      return;
    }
    this.inProgressTimer = setTimeout(() => {
      this.inProgressTimer = null;
      if (this.wasSettled) return;
      this.lastInProgressAt = performance.now();
      this.notify(false);
    }, wait);
  }

  private cancelInProgressReport(): void {
    if (this.inProgressTimer) clearTimeout(this.inProgressTimer);
    this.inProgressTimer = null;
  }

  dispose(): void {
    this.cancelInProgressReport();
    this.unsubscribe();
    this.sceneListeners.clear();
    this.toolListeners.clear();
  }

  setTool(tool: ToolId, opts: { immediate?: boolean } = {}): void {
    const changed = tool !== this.tool;
    this.tool = tool;
    if (opts.immediate) flushSync(() => this.applyTool());
    else this.applyTool();
    if (changed) this.toolListeners.forEach((l) => l(tool));
  }

  getTool(): ToolId {
    return this.tool;
  }

  setInkStyle(style: Partial<InkStyle>): void {
    this.ink = { ...this.ink, ...style };
    this.applyTool();
  }

  getInkStyle(): InkStyle {
    return this.ink;
  }

  private applyTool(): void {
    const s = toExcalidrawTool(this.tool, this.ink);
    this.applying = true;
    try {
      this.api.updateScene({
        appState: {
          currentItemStrokeColor: s.strokeColor,
          currentItemStrokeWidth: s.strokeWidth,
          currentItemOpacity: s.opacity,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      this.api.setActiveTool({ type: s.type });
    } finally {
      this.applying = false;
    }
  }

  getScene(): BoardScene {
    const elements = this.api.getSceneElements();
    const allFiles = this.api.getFiles();
    const files: Record<string, unknown> = {};
    for (const el of elements) {
      if (el.type === 'image' && el.fileId && allFiles[el.fileId]) {
        files[el.fileId] = allFiles[el.fileId];
      }
    }
    return { elements: elements.map((e) => ({ ...e })), files };
  }

  loadScene(scene: BoardScene): void {
    // refreshDimensions re-measures text, fixing text saved with a font that wasn't loaded yet.
    const elements = restoreElements(scene.elements as ExcalidrawElement[], null, {
      refreshDimensions: true,
    });
    const files = Object.values(scene.files) as BinaryFileData[];
    if (files.length) this.api.addFiles(files);
    // Record the version first so the resulting onChange is not reported as a user edit.
    this.lastVersion = getSceneVersion(elements);
    this.api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
    this.api.history.clear();
  }

  onSceneChange(cb: (scene: BoardScene, info: SceneChangeInfo) => void): () => void {
    this.sceneListeners.add(cb);
    return () => this.sceneListeners.delete(cb);
  }

  onToolChange(cb: Listener<ToolId>): () => void {
    this.toolListeners.add(cb);
    return () => this.toolListeners.delete(cb);
  }

  private appendElements(newElements: readonly ExcalidrawElement[]): void {
    this.api.updateScene({
      elements: [...this.api.getSceneElementsIncludingDeleted(), ...newElements],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }

  async addImage(image: ImageInsert): Promise<void> {
    const fileId = newFileId();
    this.api.addFiles([
      {
        id: fileId as BinaryFileData['id'],
        dataURL: image.dataUrl as BinaryFileData['dataURL'],
        mimeType: image.mimeType as BinaryFileData['mimeType'],
        created: Date.now(),
      },
    ]);
    const rect = image.rect ?? fitRect(await loadImageSize(image.dataUrl), this.getViewportRect());
    const [el] = convertToExcalidrawElements([
      {
        type: 'image',
        fileId: fileId as BinaryFileData['id'],
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        locked: image.locked ?? false,
      },
    ]);
    this.appendElements([{ ...el, status: 'saved' } as ExcalidrawElement]);
  }

  /** Build elements for items, with z-order keys above everything already on the page. */
  private prepareItems(items: readonly SceneItem[]): ExcalidrawElement[] {
    const { elements, files } = this.createScene(items);
    const fileList = Object.values(files) as BinaryFileData[];
    if (fileList.length) this.api.addFiles(fileList);
    const existing = this.api.getSceneElementsIncludingDeleted();
    const top = existing.reduce<string | null>(
      (max, e) => (e.index && (!max || e.index > max) ? e.index : max),
      null,
    );
    const keys = generateNKeysBetween(top, null, elements.length);
    return (elements as unknown as ExcalidrawElement[]).map((e, i) => ({
      ...e,
      index: keys[i],
    })) as ExcalidrawElement[];
  }

  addItems(items: readonly SceneItem[]): string[] {
    const added = this.prepareItems(items);
    this.appendElements(added);
    return added.map((e) => e.id);
  }

  replaceElements(ids: readonly string[], items: readonly SceneItem[]): string[] {
    const set = new Set(ids);
    const added = this.prepareItems(items);
    const kept = this.api
      .getSceneElementsIncludingDeleted()
      .map((e) => (set.has(e.id) && !e.isDeleted ? newElementWith(e, { isDeleted: true }) : e));
    // One scene update: one undo step brings the original back
    this.api.updateScene({
      elements: [...kept, ...added],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return added.map((e) => e.id);
  }

  inkStrokes(ids?: readonly string[]): InkStroke[] {
    const only = ids ? new Set(ids) : null;
    return this.api
      .getSceneElements()
      .filter((e) => e.type === 'freedraw' && (!only || only.has(e.id)))
      .map((e) => {
        const f = e as unknown as {
          x: number;
          y: number;
          points: readonly (readonly [number, number])[];
          strokeColor: string;
          strokeWidth: number;
        };
        return {
          id: e.id,
          points: f.points.map(([px, py]) => ({ x: f.x + px, y: f.y + py })),
          color: f.strokeColor,
          width: f.strokeWidth,
        };
      });
  }

  getSelectionBounds(): Rect | null {
    const selected = new Set(this.getSelectedIds());
    const els = this.api.getSceneElements().filter((e) => selected.has(e.id));
    if (!els.length) return null;
    const x1 = Math.min(...els.map((e) => e.x));
    const y1 = Math.min(...els.map((e) => e.y));
    const x2 = Math.max(...els.map((e) => e.x + e.width));
    const y2 = Math.max(...els.map((e) => e.y + e.height));
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }

  select(ids: readonly string[]): void {
    this.setTool('select');
    this.api.updateScene({
      appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])) },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  getRenderSurface(): HTMLCanvasElement | null {
    return (
      this.container?.querySelector<HTMLCanvasElement>('canvas.excalidraw__canvas.static') ?? null
    );
  }

  sceneToClient(x: number, y: number): { x: number; y: number } {
    const s = this.api.getAppState();
    const zoom = s.zoom.value || 1;
    return { x: (x + s.scrollX) * zoom + s.offsetLeft, y: (y + s.scrollY) * zoom + s.offsetTop };
  }

  clientToScene(x: number, y: number): { x: number; y: number } {
    return viewportCoordsToSceneCoords({ clientX: x, clientY: y }, this.api.getAppState());
  }

  async loadFonts(): Promise<void> {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    try {
      await Promise.all([
        document.fonts.load('20px Nunito'),
        document.fonts.load('20px Excalifont'),
      ]);
    } catch {
      // Measuring with a fallback font is better than failing the import.
    }
  }

  createImageScene(images: readonly (ImageInsert & { rect: Rect })[]): BoardScene {
    return this.createScene(images.map((i) => ({ ...i, kind: 'image' as const })));
  }

  createScene(items: readonly SceneItem[]): BoardScene {
    const files: Record<string, BinaryFileData> = {};
    const out: ExcalidrawElement[] = [];
    // The group of each element in `out` (a labelled rectangle adds two elements)
    const groups: (string | undefined)[] = [];
    const pushItem = (item: SceneItem): void => {
      if (item.kind === 'image') {
        const id = newFileId() as BinaryFileData['id'];
        files[id] = {
          id,
          dataURL: item.dataUrl as BinaryFileData['dataURL'],
          mimeType: item.mimeType as BinaryFileData['mimeType'],
          created: Date.now(),
        };
        const [el] = convertToExcalidrawElements([
          { type: 'image', fileId: id, ...item.rect, locked: item.locked ?? false },
        ]);
        out.push({ ...el, status: 'saved' } as ExcalidrawElement);
      } else if (item.kind === 'ellipse') {
        out.push(
          ...convertToExcalidrawElements([
            {
              type: 'ellipse',
              ...item.rect,
              strokeColor: item.color,
              backgroundColor: item.outline ? 'transparent' : item.color,
              fillStyle: 'solid',
              roughness: 0,
              strokeWidth: item.outline ?? 1,
              customData: item.role ? { role: item.role } : undefined,
            },
          ]),
        );
      } else if (item.kind === 'line') {
        out.push(lineElement(item));
      } else if (item.kind === 'ink') {
        out.push(inkElement(item));
      } else if (item.kind === 'rect') {
        out.push(
          ...convertToExcalidrawElements([
            {
              type: 'rectangle',
              ...item.rect,
              strokeColor: item.strokeColor ?? '#ced4da',
              backgroundColor: item.backgroundColor ?? 'transparent',
              fillStyle: 'solid',
              roughness: 0,
              strokeWidth: item.strokeWidth ?? (item.label ? 2 : 1),
              roundness: item.label ? { type: 3 } : null,
              locked: item.locked ?? false,
              customData: item.role ? { role: item.role } : undefined,
              label: item.label
                ? {
                    text: item.label,
                    fontSize: item.labelSize ?? Math.max(16, Math.min(32, item.rect.height / 5)),
                    strokeColor: item.labelColor ?? '#ffffff',
                    fontFamily: FONT_FAMILY.Nunito,
                  }
                : undefined,
            },
          ]),
        );
      } else {
        const [el] = convertToExcalidrawElements([
          {
            type: 'text',
            x: item.x,
            y: item.y,
            text: item.text,
            fontSize: item.fontSize,
            strokeColor: item.color ?? this.ink.color,
            textAlign: item.align ?? 'left',
            fontFamily: item.font === 'hand' ? FONT_FAMILY.Excalifont : FONT_FAMILY.Nunito,
            locked: item.locked ?? false,
          },
        ]);
        // Align the measured text block inside its box.
        let x = item.x;
        if (item.boxWidth && item.align === 'center') x += (item.boxWidth - el.width) / 2;
        if (item.boxWidth && item.align === 'right') x += item.boxWidth - el.width;
        out.push({ ...el, x } as ExcalidrawElement);
      }
    };
    for (const item of items) {
      const before = out.length;
      pushItem(item);
      for (let i = before; i < out.length; i++) groups.push(item.group);
    }
    const keys = generateNKeysBetween(null, null, out.length);
    const elements = out.map((el, i) => {
      const group = groups[i];
      return { ...el, index: keys[i], ...(group ? { groupIds: [group] } : {}) };
    });
    return { elements: elements as unknown as BoardScene['elements'], files };
  }

  addText(text: TextInsert): void {
    const els = convertToExcalidrawElements([
      {
        type: 'text',
        x: text.x,
        y: text.y,
        text: text.text,
        fontSize: text.fontSize ?? 20,
        strokeColor: text.color ?? this.ink.color,
      },
    ]);
    this.appendElements(els);
  }

  getSelectedText(): string {
    const selected = this.api.getAppState().selectedElementIds;
    return this.api
      .getSceneElements()
      .filter((e) => selected[e.id] && e.type === 'text')
      .map((e) => (e as ExcalidrawElement & { text: string }).text)
      .join('\n');
  }

  getSelectedIds(): string[] {
    const selected = this.api.getAppState().selectedElementIds;
    return this.api
      .getSceneElements()
      .filter((e) => selected[e.id])
      .map((e) => e.id);
  }

  elementIds(): string[] {
    return this.api.getSceneElements().map((e) => e.id);
  }

  private markDeleted(shouldDelete: (e: ExcalidrawElement) => boolean): number {
    let count = 0;
    const elements = this.api.getSceneElementsIncludingDeleted().map((e) => {
      if (e.isDeleted || !shouldDelete(e)) return e;
      count += 1;
      return newElementWith(e, { isDeleted: true });
    });
    if (count) {
      this.api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    }
    return count;
  }

  deleteElements(ids: readonly string[]): void {
    if (!ids.length) return;
    const set = new Set(ids);
    this.markDeleted((e) => set.has(e.id));
  }

  eraseAt(clientX: number, clientY: number, radius: number): number {
    const state = this.api.getAppState();
    const { x, y } = viewportCoordsToSceneCoords({ clientX, clientY }, state);
    const r = radius / (state.zoom.value || 1);
    return this.markDeleted((e) => hitsElement(e as unknown as HitElement, x, y, r));
  }

  beginBatch(): void {
    if (this.batchDepth === 0) this.batchChanged = false;
    this.batchDepth += 1;
  }

  endBatch(): void {
    if (this.batchDepth === 0) return;
    this.batchDepth -= 1;
    if (this.batchDepth === 0 && this.batchChanged) {
      this.batchChanged = false;
      this.wasSettled = true;
      this.cancelInProgressReport();
      this.notify(true);
    }
  }

  itemsWithRole(role: string): RoleItem[] {
    const elements = this.api.getSceneElements();
    const byId = new Map(elements.map((e) => [e.id, e]));
    return elements
      .filter((e) => (e.customData as { role?: string } | undefined)?.role === role)
      .map((e) => {
        const textId = e.boundElements?.find((b) => b.type === 'text')?.id;
        const text = textId ? (byId.get(textId) as { text?: string } | undefined)?.text : undefined;
        return {
          id: e.id,
          rect: { x: e.x, y: e.y, width: e.width, height: e.height },
          text: text ?? '',
        };
      });
  }

  private background = '#ffffff';

  setBackground(color: string): void {
    this.background = color;
    this.api.updateScene({
      appState: { viewBackgroundColor: color },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  getBackground(): string {
    return this.background;
  }

  setGraphPaper(on: boolean): void {
    this.api.updateScene({
      appState: { gridModeEnabled: on, gridSize: 20, gridStep: 5 },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  isGraphPaper(): boolean {
    return !!this.api.getAppState().gridModeEnabled;
  }

  scrollToContent(): void {
    const elements = this.api.getSceneElements();
    if (!elements.length) return;
    this.api.scrollToContent(elements, {
      fitToViewport: true,
      viewportZoomFactor: 0.85,
      animate: false,
    });
  }

  getViewportRect(): Rect {
    const s = this.api.getAppState();
    const zoom = s.zoom.value || 1;
    return { x: -s.scrollX, y: -s.scrollY, width: s.width / zoom, height: s.height / zoom };
  }

  async exportPng(scene: BoardScene = this.getScene(), opts: ExportPngOptions = {}): Promise<Blob> {
    const pickScale = (w: number, h: number) =>
      opts.maxSize
        ? Math.min(opts.maxSize / Math.max(w, 1), opts.maxSize / Math.max(h, 1))
        : (opts.scale ?? 2);
    return exportToBlob({
      elements: restoreElements(scene.elements as ExcalidrawElement[], null),
      files: scene.files as Record<string, BinaryFileData>,
      appState: {
        exportBackground: true,
        viewBackgroundColor: opts.background ?? this.background,
      },
      mimeType: 'image/png',
      exportPadding: 16,
      getDimensions: (w: number, h: number) => {
        const scale = pickScale(w, h);
        return { width: w * scale, height: h * scale, scale };
      },
    });
  }

  async exportSvg(scene: BoardScene = this.getScene()): Promise<SVGSVGElement> {
    return exportToSvg({
      elements: restoreElements(scene.elements as ExcalidrawElement[], null),
      files: scene.files as Record<string, BinaryFileData>,
      appState: { exportBackground: true, viewBackgroundColor: this.background },
      exportPadding: 16,
    });
  }

  getInputElement(): HTMLElement | null {
    return this.container;
  }
}
