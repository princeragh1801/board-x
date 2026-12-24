import {
  DEFAULT_STYLE,
  fieldsFor,
  mergeProps,
  propsForTool,
  propsForType,
  readStyle,
} from '../canvas/style';
import type {
  ItemStyle,
  StyleTarget,
  BoardScene,
  CanvasEngine,
  ExportPngOptions,
  ImageInsert,
  InkStroke,
  InkStyle,
  Rect,
  SceneChangeInfo,
  SceneElement,
  SceneItem,
  TextInsert,
  ToolId,
} from '../canvas/types';

let n = 0;

/** In-memory CanvasEngine for unit tests of app logic. */
export class FakeCanvasEngine implements CanvasEngine {
  readonly kind = 'fake';
  tool: ToolId = 'pen';
  ink: InkStyle = { color: '#1e1e1e', width: 2 };
  scene: BoardScene = { elements: [], files: {} };
  selectedText = '';
  loadCount = 0;
  private sceneListeners = new Set<(s: BoardScene, info: SceneChangeInfo) => void>();
  private toolListeners = new Set<(t: ToolId) => void>();
  inputElement: HTMLElement | null = null;

  setTool(tool: ToolId, _opts?: { immediate?: boolean }) {
    this.tool = tool;
    this.toolListeners.forEach((l) => l(tool));
    this.styleListeners?.forEach((l) => l());
  }
  getTool() {
    return this.tool;
  }
  setInkStyle(style: Partial<InkStyle>) {
    this.ink = { ...this.ink, ...style };
  }
  getInkStyle() {
    return this.ink;
  }
  getScene() {
    return this.scene;
  }
  loadScene(scene: BoardScene) {
    this.loadCount += 1;
    this.scene = { elements: [...scene.elements], files: { ...scene.files } };
  }
  onSceneChange(cb: (s: BoardScene, info: SceneChangeInfo) => void) {
    this.sceneListeners.add(cb);
    return () => this.sceneListeners.delete(cb);
  }
  onToolChange(cb: (t: ToolId) => void) {
    this.toolListeners.add(cb);
    return () => this.toolListeners.delete(cb);
  }
  async addImage(image: ImageInsert) {
    const id = `img${++n}`;
    this.userEdit({
      elements: [
        ...this.scene.elements,
        { id: `el${id}`, version: 1, type: 'image', fileId: id, ...image.rect },
      ],
      files: { ...this.scene.files, [id]: { id, dataURL: image.dataUrl } },
    });
  }
  createImageScene(images: readonly (ImageInsert & { rect: Rect })[]): BoardScene {
    const files: Record<string, unknown> = {};
    const elements = images.map((img, i) => {
      const id = `img${++n}`;
      files[id] = { id, dataURL: img.dataUrl, mimeType: img.mimeType };
      return {
        id: `el${id}`,
        version: 1,
        index: `a${i}`,
        type: 'image',
        fileId: id,
        ...img.rect,
        locked: img.locked,
      };
    });
    return { elements, files };
  }
  createScene(items: readonly SceneItem[]): BoardScene {
    const files: Record<string, unknown> = {};
    const elements = items.map((item, i) => {
      const base = {
        id: `c${++n}`,
        version: 1,
        index: `a${String(i).padStart(4, '0')}`,
        ...(item.group ? { groupIds: [item.group] } : {}),
      };
      if (item.kind === 'image') {
        const id = `img${n}`;
        files[id] = { id, dataURL: item.dataUrl };
        return { ...base, type: 'image', fileId: id, ...item.rect, locked: item.locked };
      }
      if (item.kind === 'ellipse')
        return {
          ...base,
          type: 'ellipse',
          ...item.rect,
          backgroundColor: item.outline ? 'transparent' : item.color,
          customData: item.role ? { role: item.role } : undefined,
        };
      if (item.kind === 'ink')
        return {
          ...base,
          type: 'freedraw',
          points: item.points,
          strokeColor: item.color,
          strokeWidth: item.width,
        };
      if (item.kind === 'line')
        return {
          ...base,
          type: item.arrow ? 'arrow' : 'line',
          points: item.points,
          closed: !!item.closed,
          strokeColor: item.color,
        };
      if (item.kind === 'rect')
        return {
          ...base,
          type: 'rectangle',
          ...item.rect,
          locked: item.locked,
          label: item.label,
          customData: item.role ? { role: item.role } : undefined,
        };
      return {
        ...base,
        type: 'text',
        text: item.text,
        x: item.x,
        y: item.y,
        fontSize: item.fontSize,
      };
    });
    return { elements, files };
  }
  async loadFonts() {}
  addItems(items: readonly SceneItem[]): string[] {
    const created = this.createScene(items);
    this.userEdit({
      elements: [...this.scene.elements, ...created.elements],
      files: { ...this.scene.files, ...created.files },
    });
    return created.elements.map((e) => e.id);
  }
  selectionBounds: Rect | null = null;
  getSelectionBounds() {
    return this.selectionBounds;
  }
  select(ids: readonly string[]) {
    this.selectedIds = [...ids];
    this.tool = 'select';
    this.styleListeners.forEach((l) => l());
  }
  item: ItemStyle = { ...DEFAULT_STYLE };
  styleListeners = new Set<() => void>();
  private toolStyle(): ItemStyle {
    return { ...this.item, strokeColor: this.ink.color, strokeWidth: this.ink.width };
  }
  getStyleTarget(): StyleTarget | null {
    const selected = this.scene.elements.filter((e) => this.selectedIds.includes(e.id));
    if (selected.length) {
      return {
        source: 'selection',
        props: mergeProps(selected.map((e) => propsForType(String(e.type)))),
        style: readStyle(selected[0] as Record<string, unknown>, this.toolStyle()),
        count: selected.length,
      };
    }
    const props = propsForTool(this.tool);
    return props.length ? { source: 'tool', props, style: this.toolStyle(), count: 0 } : null;
  }
  setStyle(patch: Partial<ItemStyle>) {
    const { strokeColor, strokeWidth, ...rest } = patch;
    this.item = { ...this.item, ...rest };
    if (strokeColor !== undefined) this.ink = { ...this.ink, color: strokeColor };
    if (strokeWidth !== undefined) this.ink = { ...this.ink, width: strokeWidth };
    this.scene = {
      ...this.scene,
      elements: this.scene.elements.map((e) => {
        if (!this.selectedIds.includes(e.id)) return e;
        const fields = fieldsFor(String(e.type), patch);
        if (fields?.customData) {
          fields.customData = { ...(e.customData as object), ...(fields.customData as object) };
        }
        return fields ? { ...e, ...fields, version: (e.version ?? 0) + 1 } : e;
      }),
    };
    this.styleListeners.forEach((l) => l());
  }
  onStyleTargetChange(cb: () => void) {
    this.styleListeners.add(cb);
    return () => this.styleListeners.delete(cb);
  }
  arranged: string[] = [];
  duplicateSelection() {
    this.arranged.push('duplicate');
  }
  arrangeSelection(where: 'front' | 'back') {
    this.arranged.push(where);
  }
  getRenderSurface() {
    return null;
  }
  sceneToClient(x: number, y: number) {
    return { x, y };
  }
  itemsWithRole(role: string) {
    return this.scene.elements
      .filter((e) => (e.customData as { role?: string } | undefined)?.role === role && !e.isDeleted)
      .map((e) => ({
        id: e.id,
        rect: {
          x: Number(e.x ?? 0),
          y: Number(e.y ?? 0),
          width: Number(e.width ?? 0),
          height: Number(e.height ?? 0),
        },
        text: String(e.label ?? ''),
      }));
  }
  background = '#ffffff';
  setBackground(color: string) {
    this.background = color;
  }
  getBackground() {
    return this.background;
  }
  graphPaper = false;
  setGraphPaper(on: boolean) {
    this.graphPaper = on;
  }
  isGraphPaper() {
    return this.graphPaper;
  }
  scrollCount = 0;
  scrollToContent() {
    this.scrollCount += 1;
  }
  clientToScene(x: number, y: number) {
    return { x, y };
  }
  addText(t: TextInsert) {
    this.userEdit({
      elements: [...this.scene.elements, { id: `t${++n}`, version: 1, type: 'text', ...t }],
      files: this.scene.files,
    });
  }
  getSelectedText() {
    return this.selectedText;
  }
  selectedIds: string[] = [];
  batch = 0;
  erased: { x: number; y: number; r: number }[] = [];
  getSelectedIds() {
    return this.selectedIds;
  }
  elementIds() {
    return this.scene.elements.map((e) => e.id);
  }
  replaceElements(ids: readonly string[], items: readonly SceneItem[]): string[] {
    const created = this.createScene(items);
    const gone = new Set(ids);
    this.userEdit({
      elements: [...this.scene.elements.filter((e) => !gone.has(e.id)), ...created.elements],
      files: { ...this.scene.files, ...created.files },
    });
    return created.elements.map((e) => e.id);
  }
  inkStrokes(ids?: readonly string[]): InkStroke[] {
    const only = ids ? new Set(ids) : null;
    return this.scene.elements
      .filter((e) => e.type === 'freedraw' && (!only || only.has(e.id)))
      .map((e) => ({
        id: e.id,
        points: e.points as InkStroke['points'],
        color: String(e.strokeColor ?? '#000'),
        width: Number(e.strokeWidth ?? 2),
      }));
  }
  deleteElements(ids: readonly string[]) {
    const set = new Set(ids);
    if (!this.scene.elements.some((e) => set.has(e.id))) return;
    this.userEdit({
      elements: this.scene.elements.filter((e) => !set.has(e.id)),
      files: this.scene.files,
    });
  }
  eraseAt(x: number, y: number, r: number) {
    this.erased.push({ x, y, r });
    return 0;
  }
  beginBatch() {
    this.batch += 1;
  }
  endBatch() {
    this.batch -= 1;
  }
  getViewportRect(): Rect {
    return { x: 0, y: 0, width: 1000, height: 800 };
  }
  async exportPng(_scene?: BoardScene, _opts?: ExportPngOptions) {
    return new Blob(['png'], { type: 'image/png' });
  }
  async exportSvg() {
    return document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  }
  getInputElement() {
    return this.inputElement;
  }

  /** Simulate the user changing the page (settled = the stroke/drag is finished) */
  userEdit(scene: BoardScene, settled = true) {
    this.scene = scene;
    this.sceneListeners.forEach((l) => l(scene, { settled }));
  }

  /** Simulate drawing one stroke */
  userDraws(extra: Partial<SceneElement> = {}) {
    const el: SceneElement = {
      id: `s${++n}`,
      version: 1,
      type: 'freedraw',
      index: `a${String(n).padStart(4, '0')}`,
      ...extra,
    };
    this.userEdit({ elements: [...this.scene.elements, el], files: this.scene.files });
    return el;
  }
}
