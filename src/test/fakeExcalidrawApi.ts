/* A minimal stand-in for ExcalidrawImperativeAPI, enough for engine unit tests. */
type El = { id: string; type: string; version: number; isDeleted?: boolean; [k: string]: unknown };
type ChangeCb = (els: El[], appState: AppState, files: Record<string, unknown>) => void;
interface AppState {
  activeTool: { type: string };
  selectedElementIds: Record<string, boolean>;
  scrollX: number;
  scrollY: number;
  zoom: { value: number };
  width: number;
  height: number;
  [k: string]: unknown;
}

export function createFakeApi() {
  let elements: El[] = [];
  let files: Record<string, unknown> = {};
  const listeners = new Set<ChangeCb>();
  const appState: AppState = {
    activeTool: { type: 'selection' },
    selectedElementIds: {},
    scrollX: 0,
    scrollY: 0,
    zoom: { value: 1 },
    width: 1000,
    height: 800,
  };
  const emit = () => listeners.forEach((l) => l(elements, appState, files));
  const api = {
    historyCleared: 0,
    getSceneElementsIncludingDeleted: () => elements,
    getSceneElements: () => elements.filter((e) => !e.isDeleted),
    getFiles: () => files,
    getAppState: () => appState,
    updateScene: (s: { elements?: El[]; appState?: Partial<AppState> }) => {
      if (s.elements) elements = s.elements;
      if (s.appState) Object.assign(appState, s.appState);
      emit();
    },
    setActiveTool: (t: { type: string }) => {
      appState.activeTool = { type: t.type };
      emit();
    },
    onChange: (cb: ChangeCb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    addFiles: (data: { id: string }[]) => {
      files = { ...files };
      for (const f of data) files[f.id] = f;
    },
    history: {
      clear: () => {
        api.historyCleared += 1;
      },
    },
    /** Simulate the user drawing a stroke */
    userDraws: (el: Partial<El> = {}) => {
      elements = [
        ...elements,
        { id: `e${elements.length + 1}`, type: 'freedraw', version: 1, ...el } as El,
      ];
      emit();
    },
    userPicksTool: (type: string) => {
      appState.activeTool = { type };
      emit();
    },
    appState,
  };
  return api;
}
