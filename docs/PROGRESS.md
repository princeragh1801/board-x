# BoardX build progress

Log for the autonomous build loop in `docs/SPEC.md`. Each task has a plan, what was built, manual
test steps and follow-ups.

## Environment notes

- The project root is this folder (the spec's setup step calls it `boardx`). The original spec file
  `Smart board software product spec.md` is kept at the root; `docs/SPEC.md` is the working copy
  whose checkboxes track progress.
- Toolchain at start: Node 26, npm 11, Vite 8, React 19, TypeScript 6.0 (TS 7 is not yet supported
  by typescript-eslint), Vitest 5, Playwright 1.66 (Chromium).

## T01 Project scaffold and CLAUDE.md

**Plan.** Hand-written Vite + React + TS config (no generator), `vite-plugin-pwa` with a manifest,
ESLint flat config (typescript-eslint + react-hooks), Prettier, Vitest (jsdom, globals) with
Testing Library, Playwright with a smoke test. Create the folder layout and `CLAUDE.md`.

**Built.** `package.json` scripts (`dev`, `build`, `test`, `test:e2e`, `lint`, `typecheck`,
`format`), `vite.config.ts` (React + PWA + Vitest), `eslint.config.js`, `.prettierrc.json`,
`playwright.config.ts`, `index.html`, `src/main.tsx`, `src/ui/App.tsx`, folders `src/canvas`,
`src/storage`, `src/tools`, `src/ui`, `src/i18n`, `server/`, and `CLAUDE.md`.

**Manual test.** `npm install`, then `npm run dev` and open the URL: a blank page loads.
`npm test`, `npm run lint`, `npm run typecheck` and `npm run test:e2e` all pass.

**Follow-ups.** `npm audit` reports 4 moderate advisories in dev dependencies (build tooling only).

## T02 Canvas engine

**Plan.** Define an engine-neutral `CanvasEngine` interface in `src/canvas/types.ts` (tools, ink
style, scene get/load, change events, image/text insert, selection text, viewport, PNG/SVG export,
input element). Implement `ExcalidrawEngine` (wraps Excalidraw's imperative API) and a
`BoardCanvas` React component; the app only sees `CanvasEngine`. Enforce the boundary with an
ESLint `no-restricted-imports` rule and a unit test. Tests: tool mapping, engine against a fake
Excalidraw API, Playwright "draw on open".

**Built.**
- `src/canvas/types.ts` — `CanvasEngine`, `ToolId`, `BoardScene` (opaque JSON elements + files).
- `src/canvas/toolMapping.ts` — our tools ↔ Excalidraw tools; highlighter = translucent wide freedraw.
- `src/canvas/ExcalidrawEngine.ts` — adapter; scene change detection by element version so
  `loadScene` doesn't count as a user edit.
- `src/canvas/ExcalidrawBoard.tsx` — full-screen `BoardCanvas`, pen active on open, no login.
- `scripts/copy-excalidraw-assets.mjs` — copies Excalidraw fonts into `public/excalidraw/` (run on
  postinstall/predev/prebuild) and sets `EXCALIDRAW_ASSET_PATH` so fonts load offline, not from a
  CDN. The 12 MB CJK font is skipped.
- Dev-only `window.__boardx.engine` hook for e2e tests.
- Separate `tsconfig.test.json` so tests get Node/Vitest types without leaking them into app code.

**Manual test.** `npm run dev`, open the page, draw with mouse/finger/pen straight away — no click
needed first. Excalidraw's own toolbar is still visible until T05 replaces it.

**Follow-ups.** Excalidraw can't load in jsdom (no canvas), so engine unit tests stub its helpers;
real behaviour is covered by Playwright. Excalidraw's built-in UI is hidden in T05.

## T03 Local-first storage

**Plan.** `BoardStore` wraps a Y.Doc (`pages` array of page maps, each with `elements` and `files`
Y.Maps keyed by id, plus `meta`). `persistToIndexedDb` attaches y-indexeddb. `BoardSession` connects
a `CanvasEngine` to the store: loads the page, debounced auto-save (300 ms), flush on
`pagehide`/hidden, reloads the engine on remote changes. Tests with fake-indexeddb, a
`FakeCanvasEngine`, and Playwright reload/offline tests.

**Built.**
- `src/storage/BoardStore.ts` — diff-based writes (only changed elements, by `version`), z-order by
  fractional `index`, `observePage` that ignores local-origin transactions.
- `src/storage/persistence.ts` — IndexedDB persistence; every Yjs update is saved automatically.
- `src/board/BoardSession.ts`, `src/board/useBoardSession.ts` — engine ↔ store glue.
- `SceneElement` type added to the canvas contract (`id`, `version`, `index`).
- `src/test/FakeCanvasEngine.ts` for app-logic tests.

**Manual test.** `npm run dev`, draw a few strokes, reload — they are still there. In DevTools →
Network choose "Offline", draw more, wait a second, go back online and reload — the new strokes are
kept. (Opening the app while offline needs the service worker from T16.)

**Follow-ups.** Large images are stored inline as data URLs in the Y.Doc; move to a blob store if
boards get heavy (T08/T15).
