# BoardX — guide for Claude Code

BoardX is a smart board app (working name) that runs on any panel, PC or browser. A first-time
teacher or presenter must be able to write, erase, add a page and run a timer within 5 minutes,
without training. Full product spec: `docs/SPEC.md`. Build log and decisions: `docs/PROGRESS.md`.

## Modes

One app, three modes. Each mode shows at most 8 default tools; everything else is behind "More".

- **School (K-12)** — pens, shapes, stickers, timer, spinner, name picker, games, regional-language tools.
- **College / coaching** — LaTeX/equations, graphing, geometry, PDF annotation, recording, MCQ practice.
- **Business** — sticky notes, templates, voting, meeting tools, summaries, action items.

## Ease-of-use principles (apply to every UI change)

1. Pick up and write: opens to a blank board with the pen ready. No login, no file dialog.
2. Tools come to you: small floating toolbar (one row, starts at the top centre) that stays where the user puts it (drag, minimize; following the hand is opt-in); nothing only at the top of the panel.
3. Show less by default: 6–8 tools per mode, rest behind one "More" button with search.
4. Every action can be undone, across pages; deleted pages are recoverable.
5. Big targets (≥ 48 px) and clear feedback (show what was recognised).
6. Same layout on panel, laptop and phone.
7. Any object can become an activity.
8. Built for the room: high contrast, readable from the back, keyboard + mouse + touch + pen.

## Stack

- React 19 + TypeScript + Vite 8, PWA via `vite-plugin-pwa`.
- Canvas: Excalidraw (MIT) behind the `CanvasEngine` interface. **Only `src/canvas/` may import
  `@excalidraw/*`** — everything else talks to the interface.
- Storage: Yjs document persisted to IndexedDB (`src/storage/`). Offline-first: no feature may need
  the network to work, except explicitly online features (sync, cloud AI, integrations).
- Tests: Vitest + Testing Library (`*.test.ts(x)` next to the code), Playwright e2e in `e2e/`.
- Folders: `src/canvas`, `src/storage`, `src/tools`, `src/ui`, `src/i18n`, `server/` (Node sync server).

## Commands

- `npm run dev` — dev server · `npm run build` — production build
- `npm test` — unit tests · `npm run test:e2e` — Playwright · `npm run lint` · `npm run typecheck`
- `npm run format` — Prettier · `npm run server` — realtime sync server (ws://localhost:1234)
- `npm run android:build` — debug APK (Capacitor) · `npm run windows:build` — Windows installers (Tauri, on Windows)

## Rules

- UI text only through the i18n system (`t('key')`), never hard-coded strings in components.
- Touch targets ≥ 48 px. Support touch, pen and mouse (use Pointer Events, check `pointerType`).
- New logic gets tests. Never delete or weaken a test to make it pass.
- Build loop (from `docs/SPEC.md` › "Autonomous build plan"): pick the first `[ ]` task whose
  dependencies are `[x]`; plan in `docs/PROGRESS.md`; build only that task; lint + typecheck + test;
  check "Done when"; tick it in `docs/SPEC.md`; record in `docs/PROGRESS.md`; commit as
  `T<ID>: <task title>`. Tasks needing paid services, API keys, licences or product decisions are
  marked `[!]` with the question in `docs/PROGRESS.md` — never stop to ask mid-loop.
