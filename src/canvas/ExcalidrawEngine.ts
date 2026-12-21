import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
  getSceneVersion,
  restoreElements,
} from '@excalidraw/excalidraw';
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
  SceneChangeInfo,
  TextInsert,
  ToolId,
} from './types';

type Listener<T> = (value: T) => void;

let idCounter = 0;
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

export class ExcalidrawEngine implements CanvasEngine {
  readonly kind = 'excalidraw';
  private tool: ToolId = 'pen';
  private ink: InkStyle = { color: '#1e1e1e', width: 2 };
  private lastVersion = -1;
  private wasSettled = true;
  private applying = false;
  private sceneListeners = new Set<(scene: BoardScene, info: SceneChangeInfo) => void>();
  private toolListeners = new Set<Listener<ToolId>>();
  private unsubscribe: () => void;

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
      const settled = isSettled(appState);
      // Report real edits, plus the moment an in-progress edit finishes (it may not bump the version).
      if (version !== this.lastVersion || (settled && !this.wasSettled)) {
        this.lastVersion = version;
        this.wasSettled = settled;
        const scene = this.getScene();
        this.sceneListeners.forEach((l) => l(scene, { settled }));
      }
    });
    this.applyTool();
  }

  dispose(): void {
    this.unsubscribe();
    this.sceneListeners.clear();
    this.toolListeners.clear();
  }

  setTool(tool: ToolId): void {
    const changed = tool !== this.tool;
    this.tool = tool;
    this.applyTool();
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
    const elements = restoreElements(scene.elements as ExcalidrawElement[], null);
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
      appState: { exportBackground: true, viewBackgroundColor: opts.background ?? '#ffffff' },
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
      appState: { exportBackground: true, viewBackgroundColor: '#ffffff' },
      exportPadding: 16,
    });
  }

  getInputElement(): HTMLElement | null {
    return this.container;
  }
}
