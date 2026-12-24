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

## T04 Pages

**Plan.** Restructure the Y.Doc into `pageOrder` (array of ids) + `pageData` (id → page map) so
reorder only moves an id and deleted pages keep their content (useful for T07). Add page
operations to `BoardStore` and navigation to `BoardSession` (with a subscribe/getState snapshot for
React). Page bar (previous / counter / next / add / show pages) and a thumbnail strip with a
per-page menu (duplicate, move earlier/later, delete). Thumbnails rendered lazily, one at a time,
cached by page version. Start a minimal i18n module (`t()`, `useT()`) so new UI text is
translatable from the start; T13 adds the languages.

**Built.**
- `BoardStore`: `addPage`, `duplicatePage`, `deletePage` (content kept with `deletedAt`),
  `restorePage`, `deletedPageIds`, `movePage`, `pageVersion`, `observePageOrder`,
  `observeAllPages`. Deleting the only page leaves a fresh blank page.
- `BoardSession`: `goToPage/goToIndex/nextPage/previousPage/addPage/duplicatePage/deletePage/
  movePage`; flushes before switching; follows the neighbour when the current page is deleted.
- `src/board/ThumbnailCache.ts`; `CanvasEngine.exportPng` gained `maxSize`.
- `src/ui/PageStrip.tsx`, `src/ui/icons.tsx`, design tokens and 48 px buttons in `global.css`.
- `src/i18n/index.ts` + `src/i18n/locales/en.ts`.

**Measured.** 50 pages × 30 elements: page switch median 16.6 ms, p95 17.6 ms (Chromium, one
frame), from `e2e/pages.spec.ts`.

**Manual test.** Draw, tap **+** (bottom right) — a blank page 2 opens. Use ‹ › to go back and
forth. Tap the grid icon to open the page strip; tap a thumbnail to open it; tap ⋮ on a thumbnail
for Duplicate / Move earlier / Move later / Delete. Reload — pages and order are kept.

**Follow-ups.** Drag-to-reorder in the strip (currently via menu). Recovering deleted pages gets
its UI in T07.

## T05 Floating toolbar

**Plan.** A tool registry (`src/tools/registry.ts`) as the single list of reachable tools; a
floating vertical toolbar with pen, highlighter, eraser, shapes (popover), text, select, undo,
redo and More (searchable grid of every registered tool). Toolbar follows the hand: after a pause
it moves to the screen edge nearest the last pointer-up, at that height; dragging its grip pins
it. Hide Excalidraw's built-in UI. Undo/redo implemented at app level (board-wide `History` in
`BoardSession`), with Ctrl/Cmd+Z routed to it.

**Built.**
- `src/tools/registry.ts` — `ToolDef` (canvas / action / panel kinds), `registerTool`,
  `searchTools` (translated label, id and keywords).
- `src/ui/Toolbar.tsx` — toolbar, shapes and pen colour/size popovers (tap the active pen),
  More panel with search, viewport-aware popovers, `onOpenPanel` hook for widget tools.
- `src/ui/followPosition.ts` — pure placement maths; `src/ui/useUndoShortcuts.ts`.
- `src/board/History.ts` + `BoardSession.undo/redo` — undo works across pages (opens the page
  where the change was made); limit 100.
- `CanvasEngine.onSceneChange` now reports `settled` (no stroke/drag/text edit in progress); each
  settled change is saved at once and is one undo step. (Found by the e2e test: two quick strokes
  were being merged into one undo step by the save debounce.)
- Page bar moved to bottom centre so it never collides with the toolbar on either edge.

**Check.** 6 default tools (≤ 8). Unit test asserts every registered tool is on the toolbar
(1 tap) or in More (2 taps). All buttons are ≥ 48 px.

**Manual test.** Open the app: toolbar on the left with the pen active. Draw on the right half
and wait a moment — the toolbar slides to the right edge at your hand's height. Tap the pen again
for colours/sizes. Tap Shapes → Circle and drag. Tap the grid (More), type "rubber" → Eraser.
Undo/redo with the buttons or Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z. Drag the dotted grip to pin the
toolbar; More → "Toolbar follows my hand" turns following back on.

**Follow-ups.** No UI yet to restyle an existing selected shape (Excalidraw's properties panel is
hidden). Adaptive toolbar (USP 5) is a later feature.

## T06 Gestures

**Plan.** A pure `GestureRecognizer` (no DOM) that turns pointer samples into gesture actions
and decides which events the canvas engine must not see; a DOM binding (`attachGestures`) on the
board's input element in the capture phase. Rely on Excalidraw for two-finger pan/zoom. New
engine primitives: immediate tool switch, `eraseAt`, `deleteElements`, batches, ids/selection.

**Built** (one row per gesture in the spec table):
| Gesture | How | Test |
| --- | --- | --- |
| Pen → write | Pen events pass through; first pen marks "pen seen" | unit + e2e (CDP pen) |
| One finger → select or move | Fingers draw until a pen has been seen (boards without pens still work); after that a finger switches to Select synchronously and the next pen-down restores the drawing tool | unit + e2e |
| Two fingers → pan or zoom | Native Excalidraw pinch | e2e (CDP multi-touch) |
| Palm or fist → erase | Touch contact ≥ 40 px: events kept from the canvas, our hit-tested eraser (`src/canvas/hitTest.ts`, skips locked elements) in one undo batch, dashed circle feedback | unit + e2e |
| Long press → context menu | 600 ms still (touch or pen), plus `contextmenu` (right-click, OS press-and-hold); the dot drawn under the press is removed without an undo step | unit + e2e |
| Three-finger swipe → next/previous page | Third finger is ours; horizontal centroid move ≥ 100 px | unit + e2e |
| Pen double-tap → pen/highlighter | Two pen taps ≤ 350 ms, ≤ 30 px apart; tap dots removed; "Highlighter" toast | unit + e2e |

Also: `ContextMenu` (Undo, Redo, Select, Add page, Delete selected), gesture toast, reduced-motion
support, and `History.push(…, { collapse })` + `BoardSession.discardElements` so gesture clean-up
leaves no undo step (opt-in, so "draw then erase" stays two steps).

**Bugs found and fixed while testing.** Strokes drawn before IndexedDB finished loading were wiped
when the session opened — now adopted into the page. A right-click in the app's first second was
ignored (de-duplication timer started at 0).

**Manual test** (touch panel with pen): write with the pen; drag a stroke with one finger; pinch
to zoom; rub with a flat palm to erase (dashed circle), then Undo restores it; hold a finger still
for ~½ s for the menu; swipe three fingers left/right to change page; double-tap the pen to switch
to the highlighter and back. On a laptop: right-click for the menu.

**Follow-ups.** Palm detection needs hardware that reports contact size (`PointerEvent.width`);
panels that don't report it fall back to the eraser tool. Consider a "fingers draw" setting for
schools whose panels have pens but whose teachers prefer fingers.

## T07 Undo and recovery

**Plan.** Make page-list operations undoable in the same board-wide history as drawing (T05
already undoes drawing across pages). Remember where a deleted page was; add "Recently deleted"
to the page strip; purge deleted pages after 30 days. Verify 100 undo steps.

**Built.**
- `BoardSession.addPage / duplicatePage / deletePage / movePage / restorePage` each push a
  `pageOp` history entry (undo/redo callbacks that also say which page to show).
- Undoing the delete of the only page removes the blank page that replaced it.
- `BoardStore`: `deletedIndex` (restore goes back to the same place), `purgePage`,
  `purgeDeletedBefore`, `deletedPageIds({ includeEmpty })` (blank pages aren't offered).
- Page strip: "Recently deleted (n)" tile → panel with thumbnails and Restore buttons.
- Deleted pages are purged after 30 days (`DELETED_PAGE_RETENTION_MS`) when a board opens.
- **Bug fixed:** the page-actions menu was clipped by the strip's scroll container and invisible in
  a real browser (jsdom tests couldn't see it). It now renders in a portal above the thumbnail.

**Check.** Unit test: 105 strokes across two pages, 100 undos leave 5, 100 redos restore 105.
E2E: the same with 105 separate inserts in the real canvas via Ctrl/Cmd+Z; delete page 1 from the
strip, restore it from "Recently deleted", then undo/redo the restore and the delete.

**Manual test.** Draw on page 1, add page 2 and draw. Open the strip, ⋮ on page 1 → Delete. Tap
"Recently deleted (1)" → Restore: page 1 is back in its place. Press Undo repeatedly: the restore,
the delete, the second drawing, the new page and the first drawing are undone in order.

**Follow-ups.** History is in memory: it doesn't survive a reload (deleted pages do, via
"Recently deleted").

## T08 Import PDF and images

**Plan.** pdf.js (Apache-2.0, bundled and lazy-loaded, worker served from our origin so it works
offline) renders each PDF page to a JPEG; each becomes a new board page holding one locked image
the teacher writes over. Pictures go on the current page. Files arrive by drag-and-drop anywhere on
the board or through More → "Open PDF or picture". The whole import is one undo step.

**Built.**
- `src/tools/import/pdf.ts` (render, 1800 px longest side, JPEG 0.85), `images.ts` (large photos
  scaled to 2400 px), `importFiles.ts` (orchestration, fitting into the visible area, progress,
  failed/unsupported reporting).
- `CanvasEngine.createImageScene` (build a page scene without touching the current page),
  `BoardStore.insertPages`, `BoardSession.insertPages` (undo removes all imported pages).
- `src/ui/useFileImport.ts` (hidden file input + window-level drag-and-drop that takes precedence
  over Excalidraw's own drop), `src/ui/ImportStatus.tsx` (drop hint, progress bar, result).
- Toolbar `onOpenPanel` generalised to `onCommand`; new "Insert" tool group.
- `tp()` plural-aware translations (`Intl.PluralRules`).

**Measured.** Generated 30-page A4 text PDF: imported in 0.8 s in Chromium (target < 10 s).

**Manual test.** Drag a PDF from the desktop onto the board: a dashed drop zone appears; after a
progress bar, page 2 shows PDF page 1, and the counter shows all pages. Write on it — the PDF
image doesn't move (locked). Undo removes the whole import. More → "Open PDF or picture" → pick
a photo: it appears in the middle of the current page.

**Follow-ups.** PDF text is rasterised (not searchable/editable); text extraction could feed
searchable lessons (T35). Images are stored inline in the board document (see T03 follow-up).

## T09 Import PowerPoint

**Plan.** Read `.pptx` directly (fflate unzip + DOMParser) rather than rasterising: slide size,
text boxes with size/weight/colour/alignment/bullets, pictures and solid backgrounds; placeholders
without a position inherit it from their layout or master. Each slide becomes a page with a locked
slide outline, editable text elements (wrapped to their box, anchored top/middle/bottom) and
pictures, scaled to fit the visible board. Test deck generated with pptxgenjs.

**Built.**
- `src/tools/import/pptx.ts` (parser), `src/tools/import/slideToScene.ts` (layout + word wrap).
- `CanvasEngine.createScene(items)` — engine-neutral text/image/rect items → page scene (now also
  used by `createImageScene`); `CanvasEngine.loadFonts()`.
- `loadScene` re-measures text (`refreshDimensions`), so text saved before a font loaded heals.
- Import accepts `.pptx` (file picker, drag-and-drop); one undo step per deck.
- **Bugs fixed:** generated z-order keys weren't valid fractional indices (broke drawing on
  imported pages) — now generated with `fractional-indexing`; slide text was clipped because it was
  measured before the Nunito font loaded.

**Check.** Sample 4-slide deck imports as 4 pages; title "Photosynthesis" at ~29 px on a 1280 px
screen, bullets, red title on slide 3, picture, yellow background on slide 4. Text elements are
unlocked (editable). See `e2e/import.spec.ts`.

**Manual test.** Drag a `.pptx` onto the board (or More → "Open PDF, slides or picture"). Each
slide becomes a page inside a grey outline. Double-tap a text with Select to edit it. Write over
the slide with the pen.

**Follow-ups.** Not imported: charts, tables, SmartArt, gradients/picture backgrounds, theme
colours (`schemeClr`), group transforms, layout/master decorative shapes. Legacy `.ppt` and Google
Slides need conversion (Google Slides can be exported as .pptx). Word (.docx) and SMART/IWB files
from the spec's lesson-building row aren't covered by this task.

## T10 Annotation tools

**Plan.** Four presenter tools in the "present" group of More: screen shade and spotlight as
full-screen overlays above the canvas (never touching the board content), a magnifier lens that
copies from Excalidraw's render surface, and a reveal card as a real board object (a locked-free
labelled rectangle) that you drag away to uncover what's under it. Overlays are draggable with
Pointer Events (touch, pen, mouse) and closed with a 48 px button.

**Built.**
- `src/tools/annotation/ScreenShade.tsx` — dark shade from the top with a drag handle; drag down
  to cover, up to reveal.
- `src/tools/annotation/Spotlight.tsx` — darkened screen with a movable, resizable round hole; the
  hole passes pointer events through so you can write inside it.
- `src/tools/annotation/Magnifier.tsx` — draggable 2× lens, redrawn each animation frame from
  `CanvasEngine.getRenderSurface()`.
- `src/tools/annotation/revealCard.ts` — inserts a labelled card over the middle of the view via
  the new `CanvasEngine.addItems()`, selects it so it can be dragged straight away; one undo step.
- `src/ui/useDrag.ts` (pointer-capture drag), icons, i18n keys (`annotate.*`), CSS.
- Engine: `addItems`, `select`, `getRenderSurface`, `sceneToClient`.

**Check.** `e2e/annotate.spec.ts`: each tool is exercised over an imported PDF page — shade handle
drag changes the covered height; a stroke drawn inside the spotlight lands on the board; the
magnifier lens shows the PDF text (> 100 dark pixels); the reveal card is inserted and dragged
> 200 px. Unit tests in `annotation.test.tsx`. Lint, typecheck, 137 unit and 29 e2e tests pass.

**Manual test.** Import a PDF. More → Screen shade: drag the bar down over the page, then up line
by line. More → Spotlight: drag the circle, drag its edge to resize, write inside it. More →
Magnifier: drag the lens over small text. More → Reveal card: drag the card away to uncover the
answer underneath; Undo removes it. Close each overlay with its × button.

**Follow-ups.** Magnifier zoom is fixed at 2× (could add pinch-to-zoom on the lens). A grey image
placeholder can appear for one frame right after inserting a card while images re-render; it
clears itself.

## T11 Classroom tools

**Plan.** Six "classroom" panel tools in More (searchable: "timer", "wheel", "teams"…), each a
floating, draggable widget above the board, so it never changes page content. All randomness and
timekeeping are pure functions with an injectable RNG and clock. Class lists live in their own Yjs
document in IndexedDB (`boardx-class-lists`), separate from any board, so a teacher's classes show
up on every board, work offline, and can sync later (T19). The name picker, group maker and
spinner share the lists.

**Built.** (`src/tools/classroom/`)
- `random.ts`: shuffle, dice, balanced groups (by count or size), name picking with no repeats
  within a round, and spinner stop angle (`spinRotation` / `sliceAt`).
- `clock.ts`: a pausable clock and duration formatting. `useNow.ts`: ticking hook and an end chime
  (WebAudio, optional).
- `ClassListStore.ts`: save, edit and delete lists; `parseNames` takes pasted names, one per line
  or comma-separated; `sharedClassLists()` is persisted to IndexedDB.
- `Widget.tsx`: draggable shell (title-bar drag, × button, tapping one brings it to the front) plus
  a `Stepper`.
- The widgets:
  - `Timer`: presets of 1/2/3/5/10 min, ±10 s and ±1 min, big digits, flash, chime, and "Time's up!".
  - `Stopwatch`: with laps.
  - `Dice`: 1–3 dice with a total.
  - `Spinner`: numbers 1–N or class names.
  - `NamePicker`: each name once per round.
  - `GroupMaker`.
- `ClassListPicker.tsx`: choose, add and edit lists; remembers the last class used.
- `widgets.tsx`: registry of the widgets. Wired into `App.tsx`; tools added to the registry; icons
  and i18n keys added (`classroom.*`, `tool.*`, `widget.*`, plurals for name counts).

**Check.**
- Unit tests: `logic.test.ts` (13) and `widgets.test.tsx` (11), covering the timer with fake
  timers, the end state, laps, dice totals, saving, editing and deleting lists, a round of picks,
  groups, the spinner result matching the wheel, and a Yjs round trip of class lists.
- `e2e/classroom.spec.ts`:
  - The timer is found by typing "timer" in More and counts down.
  - All buttons are at least 48 px.
  - Dragging a widget leaves no stroke on the board.
  - A class list is stored in IndexedDB and is still there after a reload.
  - The group maker uses the same list.
  - The spinner, dice and stopwatch work.
- Lint, typecheck, 161 unit and 32 e2e tests pass.

**Manual test.**
1. More → type "timer" → Timer → 1 min → Start. Pause and Resume work, and at 0 the digits flash
   red with a chime.
2. More → Name picker: enter "Class 5B" and paste names → Save. Tap "Pick a name" until everyone
   has had a turn ("0 of N still to pick").
3. Reload the page and open the Name picker again: the class is still there.
4. Group maker → choose 3 groups → Make groups.
5. Spinner → Class list → Spin.
6. Dice → 3 → Roll.
7. Drag any widget by its title bar, and close it with ×.

**Follow-ups.**
- Widgets aren't saved with the board and close on reload.
- They could become board objects or activities (spec principle 7).
- Noise meter and rewards (spec row "Classroom engagement") aren't in this task.
- Opening the app itself offline is covered by T16.

## T12 Modes and onboarding

**Plan.**
- Modes are data: each mode is a list of at most 8 toolbar tools. Undo, redo and More are always
  shown.
- A per-device settings store (mode, language, onboarded) in localStorage: small, read
  synchronously at startup, works offline.
- First launch shows a guide floating at the top that never blocks the board, so "pick up and
  write" still holds and the pen works from the first second. Steps: mode → language → three real
  gestures, each detected from board events (a finished stroke, something erased, a new or changed
  page) → done.
- Skip is always one tap away, and each gesture step has "Skip this step" for people without a pen
  or touch screen.

**Built.**
- `src/storage/settings.ts`: `getSettings` / `updateSettings` / `useSettings`; validates stored
  values.
- `src/tools/modes.ts`: the defaults for each mode.
  - School: pen, highlighter, eraser, shapes, text, timer, spinner, name picker.
  - College: pen, highlighter, eraser, shapes, text, select, PDF/slides, laser.
  - Business: pen, highlighter, eraser, shapes, text, select, PDF/slides, timer.
- `src/ui/ModePicker.tsx`: mode cards as a radio group with arrow keys, plus `ModeDialog`. A new
  "Change mode" tool sits in More under the new "Settings" group.
- `src/ui/Onboarding.tsx`: the flow, plus `watchGesture()` to detect each gesture.
- `src/i18n/languages.ts`: the five planned languages with native names. Only languages with a
  registered dictionary are offered (English until T13).
- `main.tsx` applies the saved language at startup. `App.tsx` passes the mode's tools to the
  toolbar.
- e2e `openBoard()` marks the device as onboarded unless `{ firstLaunch: true }` is passed.

**Check.** "Switching modes changes the default tools":
- `modes.test.ts`: each mode has 6–8 registered tools, and the modes differ.
- `e2e/onboarding.spec.ts`: School → College via More → Change mode changes the toolbar; a timer
  on the toolbar opens its widget.
- The full first launch also runs end to end: draw before choosing, Business, English, write,
  erase with the eraser, add a page, Start. Business tools stay after a reload and the guide
  doesn't return.
- Unit tests: `Onboarding.test.tsx` (the whole flow with real BoardSession events; a stroke still
  being drawn doesn't count; skipping), `settings.test.ts`.

Lint, typecheck, 173 unit and 35 e2e tests pass.

**Manual test.**
1. Clear site data and open the app: the guide shows "Welcome to BoardX".
2. Tap Business, then English.
3. Write something, and a green "Great!" appears.
4. Wipe it with your palm or the eraser.
5. Tap + to add a page.
6. Tap "Start using the board". The toolbar shows the PDF/slides and timer tools.
7. More → type "mode" → Change mode → School: the timer, spinner and name picker appear on the
   toolbar.

**Follow-ups.**
- Only English is offered until T13.
- The toolbar with 8 tools plus undo, redo and More is about 600 px tall. On short phone screens in
  landscape it could need a two-column or scrolling layout (check in T14/T18).
- Modes will gain their own tools in T24–T26 (stickers, LaTeX/graphing, sticky notes/voting).

## T13 Languages (first 5)

**Plan.**
- Keep the existing `t()` / `tp()` system and add complete dictionaries for Hindi, Marathi, Tamil
  and Bengali. Each is typed as the full `Messages` record, so a missing key fails typecheck.
- Bundle the Noto Sans Devanagari, Tamil and Bengali fonts (OFL) so Indic text renders the same on
  every panel and works offline.
- Add a "Language" tool in More (Settings group) next to "Change mode". The first-launch guide's
  language step now offers all five.
- Prove "no hard-coded UI strings" with a test that parses every component.

**Built.**
- `src/i18n/locales/{hi,mr,ta,bn}.ts`: 171 keys each, plural forms included. All five are bundled
  (about 15 KB each), so switching needs no network.
- `src/i18n/languages.ts`: native names (हिन्दी, मराठी, தமிழ், বাংলা) and `hasDictionary`.
- `src/ui/LanguagePicker.tsx` (picker and dialog) and `src/ui/Dialog.tsx` (shared modal shell, now
  used by the mode dialog too). Registry gets a `language` tool with keywords that include "भाषा".
- Fonts: `@fontsource/noto-sans-{devanagari,tamil,bengali}` at 400 and 700, imported in `main.tsx`
  and added to the font stack. `unicode-range` means only the scripts in use are downloaded.
- `src/i18n/noHardcodedStrings.test.ts` parses every non-test `.tsx` with the TypeScript compiler.
  It fails on JSX text or on `aria-label` / `title` / `placeholder` / `alt` / `label` string
  literals that contain letters, and has a self-test.
- More-panel tiles get padding so long translated labels wrap inside them.

**Check.** "No hard-coded UI strings remain":
- The scanner test passes over all components.
- `locales.test.tsx`: each dictionary has exactly the English keys, keeps the same `{placeholders}`,
  and every value is in its own script.
- Switching language re-renders the UI, sets `<html lang>` and picks the right plurals.
- `e2e/languages.spec.ts`:
  - Switch to Hindi from More.
  - The toolbar and page bar are in Hindi.
  - The choice survives a reload.
  - Searching "टाइमर" finds the timer.
  - The Devanagari font loads.
  - The first-launch guide can pick Marathi, Tamil or Bengali.
- Lint, typecheck, 189 unit and 39 e2e tests pass.

**Manual test.** More → type "language" (or "भाषा") → Language → हिन्दी. The toolbar tooltips, page
bar and More panel are now in Hindi. Reload: still Hindi. Repeat with தமிழ் and বাংলা. On first
launch the guide offers all five.

**Follow-ups.**
- **Translations are machine-drafted.** They need review by native-speaking teachers before pilots,
  especially the classroom vocabulary.
- Text typed onto the board uses Excalidraw's fonts. Indic characters fall back to system fonts on
  the canvas; T38 (remaining languages and transliteration) should check this.
- Numbers stay in Western digits.

## T14 Accessibility

**Plan.**
- Two display settings (high contrast, large UI) stored with the other settings and reflected as
  `data-theme` / `data-size` on `<html>`. CSS variables do the rest.
- Read aloud uses the device's own speech engine (`speechSynthesis`, offline where the OS has
  voices) in the UI language.
- Keyboard: single-letter tool keys, Page Up / Page Down, "/" for tool search, arrow keys within the
  toolbar, Escape closes popovers.
- Verify with axe (`@axe-core/playwright`, WCAG 2.1 A/AA plus best practices) on the main screen
  and its common states.

**Built.**
- Settings gain `highContrast` (follows the system's `prefers-contrast: more` until chosen) and
  `largeUi`, plus `applyDisplaySettings()`.
- `src/ui/AccessibilityDialog.tsx`: switches (`role="switch"`) and a keyboard cheat sheet. "Change
  mode", "Language" and "Accessibility" sit together in More → Settings.
- `src/tools/accessibility/speech.ts`: `speak()` and `pickVoice()` (en-IN, hi-IN, mr-IN, ta-IN,
  bn-IN). "Read aloud" is in More and in the long-press menu when the selection has text; without a
  selection it shows a "Select some text first" notice.
- `src/ui/useToolShortcuts.ts`: P / H / E / T / V / R / O / D / A / L / K pick tools, Page Up /
  Page Down change page. Runs in the capture phase so the canvas's own single-key shortcuts don't
  disagree. Ignored while typing or with Ctrl/⌘/Alt.
- Toolbar:
  - Tooltips show shortcuts ("Pen (P)") and `aria-keyshortcuts` is set.
  - Arrow keys, Home and End move between buttons.
  - "/" opens More with the cursor in search. Opening More by tap does not focus search, so no
    on-screen keyboard pops up.
  - Escape closes popovers.
- CSS: high-contrast theme (black panels, white text, yellow accent, blue focus ring); large UI
  (64 px targets, 32 px icons, about 1.25× text). Hard-coded colours replaced with variables
  (`--bx-on-accent`, `--bx-success`).
- Fixes found on the way:
  - The viewport meta no longer disables zoom (axe `meta-viewport`).
  - The timer's ±time buttons keep their visible text in the accessible name (axe
    `label-content-name-mismatch`; matters for voice control).
  - The toolbar is now a grid that flows into a second column when the screen is too short. In
    large UI on a 720 px screen it was 781 px tall and More was off screen.
  - The toolbar grip is now a full 48 px target.
  - The toolbar sits above widgets so More is never hidden behind one.

**Check.** "axe checks pass on the main screen": `e2e/accessibility.spec.ts` runs axe with no
violations on:
- the main screen;
- the More panel;
- the page strip;
- the timer and name-picker widgets;
- the accessibility dialog;
- high contrast with large UI (every toolbar button on screen, 64 px buttons, remembered after a
  reload);
- the first-launch guide.

The same spec also covers a keyboard-only flow (tool keys, Page Up/Down, "/" search → Tab → Enter
opens the timer, arrows and Enter on the toolbar) and read aloud (a stubbed `speechSynthesis`
receives the selected text with `en-IN`).

Unit tests: speech, shortcuts, toolbar keyboard and tooltips, the dialog, and display settings.

Lint, typecheck, 205 unit and 44 e2e tests pass.

**Manual test.**
1. More → type "access" → Accessibility → turn on High contrast: panels turn black with yellow
   highlights.
2. Turn on Large buttons and text: everything grows. On a laptop the toolbar becomes two columns.
3. Type text on the board, select it, long-press → Read aloud (or More → Read aloud): the device
   speaks it. Switch the language to Hindi and it uses a Hindi voice if one is installed.
4. With a keyboard: press E (eraser), P (pen), Page Down (next page), "/" (search tools). Tab to
   the toolbar and use the arrow keys.

**Follow-ups.**
- Screen-reader access to board content (describing strokes and shapes) isn't covered. Text
  elements could get an accessible list later.
- An "immersive reader" (spec row) beyond read aloud is still open.
- Voices for Marathi, Tamil and Bengali depend on the device.

## T15 Export

**Plan.**
- `.boardx` = a zip (fflate) with a versioned `board.json` holding every page's elements and files
  (pictures as data URLs), in order.
- Opening one replaces the board in one undoable step. The old pages go to "Recently deleted"
  (principle 4), so opening a lesson never loses work.
- PDF: every page rendered with the engine's PNG export and placed on an A4 landscape page with
  pdf-lib (lazy-loaded). Blank pages stay blank, so page numbers match.
- PNG: the current page.
- All files go to the device's downloads; no network is needed.

**Built.**
- `src/storage/boardFile.ts`: `encodeBoardFile` / `decodeBoardFile` (format and version checks,
  `BoardFileError` reasons `not-a-board` / `newer-version` / `empty`), `isBoardFile`.
- `BoardSession.allPageScenes()` and `BoardSession.replaceAllPages(scenes)` (undo restores the old
  board, redo re-opens the file).
- `.boardx` joins the import pipeline: the file picker (now accepts `.boardx`) and drag-and-drop
  open it. The result panel shows "Opened <name>".
- `src/tools/export/`: `exportPdf.ts` (`placeOnPage`, `exportPdf`), `exportBoard.ts`
  (`saveBoardFile`, `exportPagePng`, `exportBoardPdf`), `download.ts` (`downloadBlob`,
  `exportBaseName` → "BoardX 2026-12-22").
- More → new "Save and share" group: Save board file, Open board file, Save as PDF (with a page
  progress bar), Save page as picture ("This page is empty" on a blank page). i18n keys added in
  all five languages.
- `pdf-lib` moved from devDependencies to dependencies.

**Check.** "An exported file reopens identically":
- `e2e/export.spec.ts` builds a board: strokes; an imported PDF page with writing; Hindi and
  English text; a blank page.
- It saves it through More and opens the download in a fresh browser profile that already had a
  stroke on its board.
- All four pages' scenes are deep-equal, and the SHA-256 of each page's rendered PNG matches.
- Undo brings back the other board.
- A second test covers PDF export (3 board pages → 3 PDF pages) and PNG export (a valid PNG named
  "… - 2.png"; a blank page shows a notice).
- Unit tests: format round trip (Unicode included), rejecting bad, empty and newer files,
  replace / undo / redo, opening through `importFiles` (a damaged file is reported and leaves the
  board alone), PDF page count and fit, file names.

Lint, typecheck, 214 unit and 46 e2e tests pass.

**Manual test.**
1. Draw on two pages, then More → type "save" → Save board file. A `BoardX <date>.boardx` file
   downloads.
2. Draw something new, then drag the `.boardx` file onto the board: "Opened …" appears and the
   saved pages are back. Undo returns to what was there.
3. More → Save as PDF: a progress bar, then a PDF with one A4 page per board page.
4. More → Save page as picture: a PNG of the current page.

**Follow-ups.**
- PDF pages are pictures (2× resolution), not vector, so text in the PDF isn't selectable. Vector
  export via `exportSvg` and svg-to-pdf could come later.
- On Android/Windows packages (T18), saving should use the native share/save dialogs.
- `.boardx` keeps pictures as base64; a later version could store them as separate zip entries to
  save about 25 %.

## T16 Installable offline app

**Plan.**
- `vite-plugin-pwa` was already in place but its service worker was never registered. Register it
  in production builds.
- Make the manifest pass Chrome's installability checks: PNG 192/512 icons and a maskable icon.
- Precache everything the app needs offline.
- Updates wait for the user ("Update now"), so the board never reloads in the middle of a lesson.
- Test against the real production build.

**Built.**
- `src/pwa/registerServiceWorker.ts`: `registerSW` with `registerType: 'prompt'`. Production only.
- `src/pwa/pwaState.ts`: offline-ready, update-waiting and install state. Captures the browser's
  `beforeinstallprompt`, so More → "Install app" shows the real prompt. Otherwise it explains the
  browser menu option, or says the app is already installed.
- `src/ui/AppStatus.tsx`: a short "Ready to work offline" notice and an "A new version of BoardX is
  ready — Update now / Later" banner.
- Manifest:
  - `id`, `start_url`, `scope`, categories.
  - `display: fullscreen` with a standalone fallback.
  - Icons rendered to PNG by `scripts/make-icons.mjs` (Playwright): `public/icons/icon-192.png`,
    `icon-512.png`, `icon-maskable-512.png` (full-bleed, safe zone) and `apple-touch-icon.png`.
- `index.html`: description, icon and apple-touch-icon links.
- Workbox:
  - Precaches JS, CSS, fonts (Excalidraw and Noto Indic), the pdf.js worker and icons.
  - Leaves out parts of the canvas library BoardX never loads (Mermaid diagrams, its 51 UI
    locales). The precache drops from 11.0 MB to 7.9 MB.
  - A `CacheFirst` runtime cache keeps any other `/assets/` file once used.
  - `navigateFallback` serves the app shell offline.
- Playwright starts a second server (`npm run build && vite preview` on port 5200) for these tests.
- Build chunk warning limit raised for the canvas-library chunk.

**Check.** "The app installs and opens with no network": `e2e/offline.spec.ts`, against the
production build:
- Chrome's `Page.getInstallabilityErrors` returns none.
- The manifest has 192/512 and maskable icons.
- After the first visit the browser goes offline and the page reloads. The app opens, a stroke can
  be drawn (Undo becomes enabled), a PDF imports (pdf.js and its worker come from the cache), the
  timer opens, the Bengali UI font loads from the cache, and after another offline reload the board
  still has both pages.

Unit tests (`pwaState.test.tsx`): the install prompt flow, an update applied only on "Update now",
"Later", and the offline-ready notice.

Lint, typecheck, 217 unit and 48 e2e tests pass.

**Manual test.**
1. `npm run build && npx vite preview`, then open it in Chrome or Edge.
2. The install icon appears in the address bar, or use More → "Install app". Install: the app opens
   full screen with the BoardX icon.
3. In DevTools → Network choose "Offline" (or unplug the network) and reload: the board opens and
   works.
4. Deploy a new build: a banner offers "Update now".

**Follow-ups.**
- The first visit downloads about 7.9 MB (about 3 MB gzipped on the wire). On very slow school
  connections T18's native packages avoid this entirely.
- iOS Safari supports "Add to Home Screen" but ignores `beforeinstallprompt`. The hint text covers
  it.

## T17 Ink latency

**Plan.** Build a measurement first (usable on real panels and in CI), measure, optimise the ink
path, then measure again. "Pen-down to pixel":
- Start: the pointer event's time stamp (when the input arrived).
- End: the first time ink is present at that spot in any board canvas, checked right after each
  frame is painted.
- The display's own refresh and panel delay (about one frame) come on top and can't be seen from
  software.

**Built.**
- `src/tools/latency/inkLatency.ts`: `InkLatencyProbe`.
  - Listens in the window's capture phase, so it looks before any drawing code runs.
  - Skips spots that already have ink.
  - Polls canvas pixels after each paint (a `MessageChannel` message posted from the frame
    callback) and reports median, p95 and max for pen-down and pen-moving.
- `src/tools/latency/InkLatencyPanel.tsx`: More → "Ink latency test". Write with a real pen to see
  live results; "Copy results" gives JSON for Gate 1 reports from real hardware.
- **Optimisation 1: wet ink** (`src/board/wetInk.ts`, `src/ui/WetInkLayer.tsx`).
  - A pointer-events-free overlay canvas (`desynchronized: true`) draws the newest part of a pen
    stroke inside the pointer event itself, using coalesced events. It keeps only the last 80 ms
    of points.
  - The engine's real stroke (one to two frames later) covers it. The overlay is thinner than the
    real stroke (`strokeWidth × 4.25 × 0.4`, the thinnest the engine draws), so no second line
    shows.
  - Pen tool only, not the translucent highlighter.
  - Touch waits for the first move so finger-select and palms never show ink. A second finger
    cancels it.
- **Optimisation 2:** the engine no longer copies the whole scene for listeners on every pointer
  move. In-progress changes are reported at most every 250 ms (first one at once, one trailing
  report); finished changes are reported at once. This removes work that grew with page size from
  the pen's critical path.

**Results** (production build, headless Chromium with software rendering, 4 strokes × 40 moves at
about 8 ms intervals, `e2e/latency.spec.ts`, written to `test-results/ink-latency.json`):

| Page | Before: pen down | Before: pen moving median / p95 | After: pen down | After: pen moving median / p95 |
| --- | --- | --- | --- | --- |
| Empty | 17.6 ms | 37.7 / 54.9 ms | 17–18 ms | **4.3 / 17–19 ms** |
| Typical (300 strokes) | — | — | **22–28 ms** | **4.3–5.2 / 17–20 ms** |
| Stress (2000 strokes, all in view) | — | 37.3 ms | 69–80 ms | **4.6–5.7 / 7–19 ms** |

Before the changes, in the dev build, the stress page was 215 ms for pen down.

**Gate 1 (< 30 ms): met** for pen moving on every page and for pen down on empty and typical
pages. Four repeated runs were stable. Pen down on the 2000-stroke stress page is still about
80 ms.

**Check.**
- `e2e/latency.spec.ts` logs all three scenarios and asserts pen moving < 30 ms everywhere and
  pen down < 30 ms on the empty and typical pages.
- Unit tests:
  - `wetInk.test.ts`: draws at once, trims to the 80 ms tip, colour and width, nothing for other
    tools, palms or a finger turned into select, a pinch cancels.
  - `ExcalidrawEngine.test.ts`: in-progress reports are coalesced; the finished stroke is reported
    at once. The batch test's expectation changed from `[false, false, true]` to `[false, true]`
    because in-progress reports are now coalesced. All its guarantees are still asserted.
- Gestures, undo, storage and draw e2e specs passed 3× repeated.
- Lint, typecheck, 223 unit and 49 e2e tests pass.

**Manual test.** On the panel, More → type "latency" → Ink latency test. Write several lines with
the pen: the table fills in and shows "Within the 30 ms target". Tap "Copy results" and paste them
into the Gate 1 report. Then draw quickly: the ink keeps up with the pen tip with no double line.

**Follow-ups.**
- Pen down on very busy pages: the canvas library redraws every visible element when a stroke
  starts (about 70 ms for 2000 in-view strokes with software rendering). Options: patch the
  library to skip that redraw for freehand, or cache the static layer as a bitmap. Measure on real
  panel GPUs first, since headless software rendering exaggerates this.
- Headless numbers aren't hardware numbers. Gate 1 sign-off should use the in-app test on the
  target Android panel and Windows PC (T18).
- `getPredictedEvents` (pointer prediction) could shave a few more ms off the wet-ink tip.

## T18 Android and Windows packages

**Plan.**
- Android: Capacitor 9 (`capacitor.config.ts`, `android/` project). It runs the production build
  from local files, so it works offline from the first launch. Build a debug APK with the Gradle
  wrapper and run it on the Android emulator (`Medium_Phone_API_37.0`). Start full-screen, in
  landscape or portrait, with the screen kept on.
- Windows: Tauri 2 (`src-tauri/`) wraps the same build in a native window (WebView2). Building it
  needs the Rust toolchain. Running a Windows test build needs a Windows machine or CI runner
  (`windows-latest`). Add a GitHub Actions workflow that builds the `.msi`/`.exe` there.
- Web code: `src/platform/native.ts` detects the native shells. Inside them, skip the service worker
  (the files are already inside the package) and treat the app as installed, so "Install app"
  says it is already installed.
- Scripts: `npm run android:build`, `npm run android:run`, `npm run windows:build`.

**Status: `[!]`.** Android is done and tested. The Windows app is set up but has not been built
or run: that needs a Windows machine, or a GitHub remote so the CI workflow can run.

**Built.**
- `src/platform/native.ts`: `nativeShell()` detects the Capacitor Android app or the Tauri
  Windows app. Inside them the service worker is skipped (`registerServiceWorker.ts`) and the
  board counts as installed (`isRunningInstalled`), so "Install app" says it's already installed.
- Android (Capacitor 9.2): `capacitor.config.ts` (id `app.boardx.board`, `webDir: dist`,
  hardware-keyboard input captured, DevTools inspection only in non-production builds). The
  `android/` Gradle project has BoardX launcher icons (legacy and adaptive, from
  `public/icons`).
- Windows (Tauri 2.13): `src-tauri/` with product BoardX, the same id, a maximised 1280×800
  window (min 360×480), and native drag-drop off so files dropped on the board still go to
  Import. NSIS and MSI installers; WebView2 is fetched by the installer if missing. Icons were
  made with `tauri icon`.
- Phone layout fix found while testing on Android: on phones the canvas library switches to its
  mobile layout, which showed its own top toolbar and hint text. Those containers are now hidden
  too (`excalidraw-overrides.css`).
- Scripts: `npm run android:build` (debug APK), `npm run android:run`, `npm run windows:build`,
  `npm run windows:dev`.
- `.github/workflows/native.yml` (manual or on `v*` tags):
  - The Android job builds and uploads the APK.
  - The Windows job (`windows-latest`) builds the installers, starts `boardx.exe`, checks it is
    still running after 20 s, and uploads the `.msi`/`.exe`.

**Check.**
- Android:
  - The debug APK built with the Gradle wrapper (BUILD SUCCESSFUL, about 10 MB).
  - It ran on the `Medium_Phone_API_37.0` emulator (Android 17). It opened to onboarding. Then,
    in airplane mode: Skip, drew two strokes, force-stopped and relaunched, and the strokes were
    still there.
  - After the phone-layout fix, the APK was rebuilt but couldn't be re-run because the emulator
    refused to start for low disk space. The fix itself is covered by the new phone e2e test.
- Windows: Rust was installed temporarily to compile `src-tauri` as a macOS debug build, as a
  config check. The compile failed when the disk filled ("No space left on device", only 118 MB
  free). `src-tauri/target` and the Rust toolchain were removed again to give the space back.
- Unit tests:
  - `native.test.ts`: browser, Capacitor native and web fallback, Tauri.
  - `packaging.test.ts`: both packages wrap `dist` under the same name, id and version; the
    Windows window is maximised with native drop off; the Gradle app id matches.
  - `pwaState.test.tsx`: the board counts as installed inside a native shell.
- e2e: `phone.spec.ts` (412×915 touch): the library's toolbar, menus and hints are hidden, the
  BoardX toolbar shows, and drawing works. The test fails without the CSS fix.
- Lint, typecheck and Prettier are clean; 230 unit tests and 50 e2e tests pass.

**Manual test.**
- Android: `npm run android:run` with a panel or phone connected over USB (or install
  `android/app/build/outputs/apk/debug/app-debug.apk`). Turn on airplane mode, open BoardX, write,
  close the app from recents, reopen: the ink is still there. Then run More → "Ink latency test"
  for the Gate 1 hardware numbers.
- Windows: on a Windows 10/11 PC with Node 22 and Rust, run `npm ci && npm run windows:build`, then
  install `src-tauri/target/release/bundle/msi/BoardX_0.1.0_x64_en-US.msi`. Or run the "Native
  packages" workflow on GitHub and download the `boardx-windows` artifact. Open BoardX from the
  Start menu with the network off, write with pen and touch, close and reopen.

**Question for the product owner (blocks ticking T18).** The Windows test build needs one of:
(a) a Windows 10/11 machine where someone runs the Windows manual test above, or (b) a GitHub
remote for this repo so `.github/workflows/native.yml` can run on `windows-latest`. Which one?
Also, release builds need signing: an Android keystore, and a Windows code-signing certificate
(paid) so SmartScreen doesn't warn.

**Notes for the build machine.**
- Gradle's Java downloader got "Connection refused" over IPv6 here. Use
  `JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true"` if that happens.
- This Mac is nearly out of disk (about 1.3 GB free). The Android emulator and a Rust/Tauri build
  each need several GB.

**Follow-ups.**
- Keep the screen awake during lessons (Capacitor keep-awake plugin; Tauri needs nothing).
- Native save and share dialogs for exports on Android, and a native file dialog on Windows.
- Immersive full-screen on Android panels (hide the status and navigation bars).
- Make offline WebView2 install (`offlineInstaller`) an option for schools without internet.

## T19 Realtime sync and QR join

**Plan.**
- Server (`server/`): a small y-websocket-compatible Node server, one Yjs document per room. It
  relays updates and presence ("awareness"), keeps empty rooms for 10 minutes, has a health check,
  and limits room size and message size. Written on `y-protocols` + `ws` because
  `@y/websocket-server` needs the Yjs 14 pre-release, while the app uses Yjs 13.
- Client (`src/sync/`):
  - Join codes: 6 characters without look-alikes.
  - Join links (`?join=CODE`) and the QR code.
  - `SyncConnection` (y-websocket provider) with status `connecting` / `live` / `offline` and a
    count of other devices.
  - `useLiveRoom` for share, join and leave, remembered across reloads.
- Board: a host shares their own board. A guest gets a separate copy stored on the device
  (`boardx-room-CODE`). The guest waits for the room's board before showing it, so it never adds
  a stray blank page to everyone's board.
- Co-editing fix in `BoardSession`: save and undo now write only this user's changes, so ink
  from others is never lost.
- UI: "Share board live" and "Join a board" in More; a share dialog with QR, big code, status and
  stop; a join dialog; a corner badge while live; a guest dialog with Leave.

**Built.**
- `server/syncServer.ts`:
  - `createSyncServer({port, emptyRoomTtl, maxClientsPerRoom, maxRooms, maxPayload, pingInterval})`.
  - Room = path (`/K7P4QX` or `/sync/K7P4QX`, capitalised). Anything else gets 404; a full room
    gets 503.
  - Ping/pong closes dead connections. A malformed message closes only that connection.
  - `GET /health`.
  - `server/index.ts` starts it with `npm run server` (Node runs the TypeScript directly;
    `PORT`/`HOST` env).
- `src/storage/BoardStore.ts` `applySceneChanges(page, from, to)` writes only the difference
  between two versions of a page. A file is deleted only if no remaining element uses it.
- `src/board/BoardSession.ts`:
  - Keeps a `base` (the page as last in step with the store).
  - `flush` writes `base → pending`. Undo and redo apply only that step's own changes.
  - Changes from other devices that arrive during an edit are merged into the store at once.
    They show on the canvas when the stroke ends, so they never disturb a line being drawn.
- `src/board/useBoardSession.ts`:
  - `useBoardSession(engine, live)` returns `{session, sync, joining}`.
  - The canvas is cleared when a session closes, so a new board doesn't adopt the old board's
    ink as "drawn before loading".
- `src/sync/room.ts`:
  - Codes: `generateCode`, `normalizeCode`, `formatCode`.
  - `defaultSyncServer()`: `VITE_SYNC_URL`, else `ws(s)://<same host>:1234`.
  - `joinLink` / `parseJoinLink`: only `ws:`/`wss:` server overrides are accepted.
  - `loadLiveRoom` / `saveLiveRoom` (localStorage `boardx.live`), `roomBoardId`.
- `src/sync/SyncConnection.ts`:
  - Disconnects at once on the browser's `offline` event and reconnects on `online`. Otherwise
    a dead socket looks open for up to 30 s.
  - Back-off is capped at 4 s.
- `src/sync/useLiveRoom.ts`: a join link wins and is then removed from the address bar.
- `src/ui/LiveBoard.tsx`: `QrCode` (SVG from `qrcode-generator`, with a quiet zone),
  `ShareDialog`, `GuestDialog`, `JoinDialog`, `LiveBadge`.
- New strings in all 5 languages.
- Guests skip the first-launch guide.
- Playwright starts the sync server on :1234 for the e2e tests.

**Check.** Done when "two browsers edit the same board live and reconnect after going offline":
met.
- `e2e/live.spec.ts`:
  1. The teacher shares. The student types the code in lower case and joins: the existing
     stroke arrives, and the teacher sees "1 other device".
  2. Strokes go both ways live.
  3. The student goes offline (badge "Reconnecting…"); both draw; after reconnecting, both have
     all 5 strokes.
  4. Leave returns the student to their own empty board.
  5. A join link joins straight away, adds no stray page, is removed from the URL, and the guide
     is skipped.
- `server/sync.test.ts` (Node, real WebSockets):
  - The join handshake, live edits and the others count.
  - Offline edits merge on reconnect.
  - Both devices recover by themselves after a server restart.
  - Rooms are separate; empty rooms are cleared; health check; room paths.
- `src/board/coEditing.test.ts` (two linked documents):
  - Strokes show on both.
  - A stroke arriving mid-stroke is kept and shown at pen-up.
  - Undo takes back only your own change.
  - Erasing removes just that stroke.
  - Pages sync.
  - Two of these tests fail on the old `BoardSession`.
- `BoardStore.test.ts`: `applySceneChanges` keeps others' elements and shared files.
- `room.test.ts`, `LiveBoard.test.tsx` (code display, QR, status text, stop, join validation,
  badge states).
- Axe: share dialog, badge and join dialog with its error have no violations.
- Live, undo, storage, gestures and pages specs passed 3× repeated.
- Lint, typecheck and Prettier are clean; 252 unit tests and 53 e2e tests pass.

**Manual test.**
1. On the panel's network, run `npm run server` and `npm run dev -- --host`.
2. Open the board on the panel using its LAN address (not localhost, which phones can't reach).
   More → "Share board live".
3. Scan the QR with a phone: the board opens with a "Live" badge.
4. Write on the phone: the ink shows on the panel, and the other way round.
5. Turn the phone's Wi-Fi off: the badge says "Reconnecting…". Draw on both. Turn Wi-Fi on:
   both boards get everything.
6. On a laptop, More → "Join a board" → type the code.
7. Phone: badge → "Leave board" goes back to the phone's own board.

**Follow-ups.**
- Hosting: run the sync server behind TLS (`wss://`) at a stable address and build the app with
  `VITE_SYNC_URL`. In-memory rooms are fine for v1; add LevelDB/Redis persistence if the server
  should keep boards after everyone leaves.
- Teacher controls: view-only students, "follow my page" (send the teacher's page through
  awareness), remove a device, lock the board. T20 (phone remote) and T21 (quizzes) build on
  this connection.
- Codes give about 887 million combinations and rooms close when empty. For public hosting add
  rate limiting on joins and an optional host token for host-only actions.
- Two people changing the same shape at the same moment: the last change wins for that shape.
- A guest's copy of a room board stays on their device after leaving (it opens offline if they
  re-join). Add a "Remove saved copy" option.

## T20 Phone remote

**Plan.**
- The remote must not go through the students' live room: notes are private, and students must
  not be able to control the board. So the remote uses its own small Yjs document and a secret
  room (`R-<12-character key>`), shared only by the board and the teacher's phone. Students' room
  codes are 6 characters, so the two can't collide.
- The board publishes the page list, the page on screen and small previews. The phone asks for a
  page, writes notes per page, and drops photos into an inbox. The board places each photo on the
  page on screen and empties the inbox.
- Pairing: More → "Phone remote" shows a QR code with the secret link. The pairing is remembered
  on the board. "New code" disconnects old phones; "Turn off" ends it.
- The phone gets a separate, light screen (`?remote=KEY` renders `RemoteApp`, with no canvas).

**Built.**
- `src/remote/RemoteChannel.ts`: the private document.
  - `board` (pages, current), `thumbs` (page → {version, png bytes}), `notes` (page → text),
    `control.request` ({page, at}), `inbox` (photos as bytes).
  - A page request is read once, and ignored if older than 30 s (for example sent while the board
    was off).
  - Previews of deleted pages are dropped.
- `src/remote/RemoteHost.ts` (board side):
  - Publishes on every session change and follows page requests.
  - Places photos through the normal import path (`useFileImport().importFiles`), so they show
    "Added 1 picture". Photos sent while the board was off are placed when it connects.
  - Previews are 360 px PNGs, made only while a phone is connected, 800 ms after the last
    change, the page on screen first, and only for pages whose version changed. Blank pages get
    no render.
- `src/remote/useRemoteHost.ts`:
  - Pairing state (localStorage `boardx.remote`).
  - The private document is stored on the board in IndexedDB `boardx-private`, so notes survive
    re-pairing.
  - Its `SyncConnection` and the `RemoteHost` follow the current session.
- `src/remote/pairing.ts`: keys, `remoteRoom`, `remoteLink`/`parseRemoteLink` (`ws:`/`wss:` only),
  `loadPairing`/`savePairing`.
- `src/remote/photo.ts`: shrinks photos to at most 1600 px JPEG before sending (phone photos are
  4–12 MB). It falls back to the original file if the image can't be decoded.
- `src/remote/RemoteApp.tsx` (phone):
  - Shows whether the board is connected and "Page n of N" with a preview.
  - Big Previous/Next buttons (72 px) and page chips with previews.
  - A private notes box for the page on screen, saved after a 300 ms pause and kept on the phone
    too (IndexedDB), so it works with no signal.
  - "Send a photo to the board" opens the camera or gallery. Status: sending / sent / will
    appear when the board connects.
- `src/ui/RemoteDialog.tsx`: QR, phone-connected status, a "keep this code private" warning,
  New code, Turn off. Registry tool `remote` (icon `phone`).
- `main.tsx` renders `RemoteApp` for `?remote=` links.
- New strings in all 5 languages.

**Check.** Done when "works on a phone browser": met.
- `e2e/remote.spec.ts`: the board in desktop Chrome, the phone as a Pixel 7 (touch, mobile
  viewport).
  1. Pairing via the link; both sides show connected.
  2. The phone shows "Page 3 of 3". Previous and the page-1 chip change the board's page, and
     the page-1 preview image shows.
  3. Next page on the board moves the phone along.
  4. A note survives a phone reload, and the next page has an empty note.
  5. A photo sent from the phone becomes an image on the page shown on the board.
- `src/remote/remote.test.ts`:
  - Pairing keys and links round-trip.
  - The page request is read once; stale requests are ignored.
  - Notes are per page.
  - The photo inbox empties once taken.
  - Previews of deleted pages are dropped.
  - The host follows the phone and the phone follows the board.
  - Photos sent before the board connected are placed.
  - Previews are made only while the phone is connected and only for changed pages.
- Axe: the pairing dialog and the phone screen have no violations.
- Remote and live specs passed 3× repeated.
- Lint, typecheck and Prettier are clean; 262 unit tests and 55 e2e tests pass.

**Manual test.**
1. Run `npm run server` and `npm run dev -- --host`, and open the board via its LAN address.
2. More → "Phone remote" → scan the QR with the teacher's phone. The phone shows "Board
   connected" and the current page.
3. Tap Next and Previous: the panel turns pages.
4. Type a note, then lock and unlock the phone: the note is still there. It doesn't appear on
   the panel or on students' devices.
5. Tap "Send a photo to the board", take a photo of a textbook page: it appears on the panel's
   current page within a few seconds.
6. On the panel tap "New code": the phone loses control.

**Follow-ups.**
- Load the board app lazily so the phone downloads only the remote screen. It currently loads
  the whole bundle once, then works from cache.
- Show the private notes on the panel too, in presenter-only view, behind a toggle.
- More remote actions: laser pointer from the phone, start the timer, pick a name, black-out the
  screen.
- Anyone who gets the remote link controls the board until "New code". Consider a confirm-on-board
  step the first time a new phone connects.

## T21 Quizzes and polls

**Plan.**
- Activities run in a class room that goes with the live board (`<code>-C`): a separate small Yjs
  document, so quiz traffic never touches the board's pages or undo.
  - `current.activity` is the running question (written by the teacher).
  - `answers[activityId][studentId]` holds the answers. Each student writes only their own
    entry, so 40 students answering at once never conflict.
- The answer key stays on the teacher's device (`QuizHistory`, IndexedDB `boardx-quiz`, never
  synced) until "Show the answer". Finished questions are saved there for reports.
- Kinds: multiple choice (2–6 options), true/false, fill in the blank (accepted answers; case and
  spacing ignored), poll (no right answer), exit ticket (1–5 rating plus "one thing I learned").
- Teacher: More → "Quiz and poll" opens a composer that lists what's missing. Start → a card on
  the board (readable from the back) with answered/joined counts and controls: Show results,
  Show the answer, Stop answers, Done. If the board isn't live yet, Start shares it first and
  shows the join code.
- Student: an answer sheet at the bottom of their screen. They enter their name once, then get
  big answer buttons. They can change the answer until it closes, then see right/wrong and the
  results. The sheet can be minimised.
- Reports: past questions, each student's answer and right/wrong, % correct, CSV download.

**Built.**
- `src/tools/quiz/model.ts`: types and `draftProblems`, `normalizeText`/`parseAccepted`,
  `isCorrect`, `validAnswer` (a device could send anything), `tally` (per option / grouped
  fill-ins / rating distribution and average), `reportCsv` (quoted cells).
- `src/tools/quiz/ClassChannel.ts`: start (the old question's answers are dropped from the shared
  document; the teacher keeps them in reports), show results, reveal, close, clear. `submit`
  works only while open and with a valid answer.
- `src/tools/quiz/QuizHistory.ts`: answer keys and saved records (saving again replaces).
- `src/tools/quiz/hooks.ts`:
  - `useChanges`, `useClassroom(live)`, `useQuizHistory`.
  - `useQuizHost`: if the board isn't live, the question is queued while sharing starts. It
    also handles close-and-save and finish.
  - Student id and name in localStorage.
- UI: `QuizComposer`, `ActivityCard` (in the draggable widget shell), `StudentActivity`,
  `ActivityResults`/`ResultBars`, and `Reports` (CSV with a BOM so Excel reads Indian scripts).
  `ClassActivity` picks the teacher card or the student sheet.
- Registry tools `quiz` and `quiz-reports` (Classroom group, in More).
- Strings in all 5 languages. Number-only labels such as "11 (28%)" are built in code, not
  translated.
- Global fix: a selected button no longer loses its background on hover (white text on a pale
  background failed contrast).

**Check.** Done when "40 simulated students can answer at once": met.
- `server/quiz.test.ts` (Node, real WebSockets): 40 students answer in the same tick and the
  teacher counts 40 with exact per-option counts. The key isn't sent before reveal; a changed
  answer is updated; answers after closing are refused; reveal reaches all 40. Runs in about
  0.4 s.
- `e2e/quiz.spec.ts`:
  1. The teacher composes in the UI; Start shares the board.
  2. A real phone-sized student joins via the link, enters a name and answers.
  3. 39 simulated students answer at once. The card shows "40 answered · 40 joined".
  4. Results bars show Mercury 11. Stop answers, then Show the answer: the student sees
     "Correct, well done!".
  5. Done clears both screens. The report shows "40 answers · 28% correct", and the CSV
     downloads.
  6. A second test: fill-in answers are grouped ("Photosynthesis" = "photosynthesis "), with
     the right one marked.
- Unit tests: `model.test.ts` (problems, matching, validation, tallies, CSV quoting, the channel
  and the key), `QuizUI.test.tsx` (composer validation, exit-ticket default, student name →
  answer → teacher count → reveal, reports and CSV and two-tap delete).
- Axe: composer with errors, card with results, student name step and sheet, reports have no
  violations.
- Quiz and live specs passed 3× repeated.
- Lint, typecheck and Prettier are clean; 273 unit tests and 58 e2e tests pass.

**Manual test.**
1. With the sync server running, on the panel: More → "Quiz and poll" → write a multiple-choice
   question, tick the right answer → Start.
2. Students scan the QR. Each enters their name once and taps an answer. The card counts up.
3. Show results → bars. Stop answers → Show the answer. Students see right/wrong.
4. Done. More → "Quiz reports" → open the question → Download spreadsheet → open the CSV in
   Excel or Sheets: names and Hindi text display correctly.
5. Try an exit ticket at the end of class: average understanding and the "learned" notes.

**Follow-ups.**
- Answers travel in the shared class document, so a determined student with developer tools
  could read classmates' answers. For tests that matter, route answers to the teacher only (a
  server-side "teacher-only" map).
- Question bank and reuse; timed questions (countdown); images in questions; several questions
  as one quiz.
- Reports per student across lessons (T27 class progress builds on this). Export to Google
  Classroom (T28).
- Identity is a name typed on the device. Class lists (T11) could give a pick-your-name list
  instead.

## T22 QR answer cards

**Plan.** Printable cards that need no phones: each student holds up a numbered square marker,
turned so their answer letter (A–D) is at the top. The board's (or a laptop's) camera reads the
whole class at once and counts every card as an answer to the running question. All of it runs
on the device, with no network and no paid service.
- Marker: a 7×7 grid with a black border and a 5×5 code. The codes come from a codebook searched
  so any two codes, in any rotation, differ in at least 8 cells. 64 cards per class; up to 2
  misread cells are corrected and 3 are refused.
- Detector written from scratch (no OpenCV): adaptive threshold → connected components → four
  corners → homography → sample cells → decode. The answer is the card edge that points up in
  the image.
- Quizzes must work without a live board (cards are for classes without phones), so the teacher
  always has a class channel, synced only while sharing.

**Built.**
- `scripts/gen-card-codes.mjs` → `src/tools/cards/codes.ts` (64 codes, minimum distance 8;
  distance 9 gives only 34).
- `src/tools/cards/marker.ts` (cells, rotation, decode with error correction),
  `homography.ts`, `detect.ts` (threshold, components, corners, reading, answer from
  orientation).
- `src/tools/cards/printCards.ts`: A4 PDF (pdf-lib), one card per page, a 15 cm marker, letters
  A–D printed upright by each edge, a small corner label "Card n · name". Names are drawn on a
  canvas so every script prints. The printed roster is remembered so scans show names.
- `scan.worker.ts` + `frameScanner.ts`: camera frames are decoded in a worker (main-thread
  fallback).
- `CardScanner.tsx`: camera view with green boxes and numbers on each card read, a checklist of
  card numbers that turn green, "n of N cards read", a warning when a card shows a letter that
  isn't a choice, and "Scan a photo" when there is no camera.
- `CardScanSession.tsx`: connects the scanner to the running question. Card answers are stored
  as `card-<n>`; scanning a card again changes its answer, never double-counts.
- `PrintCardsDialog.tsx`: choose a class list (names) or "Numbers only" plus a count.
- Tools `scan-cards` and `print-cards` (Classroom group, in More; the default toolbars are
  unchanged). The question card offers "Scan answer cards" (questions with ≤ 4 choices) and
  "Let phones answer" (when not live).
- Change to T21: Start no longer shares the board by itself. The question opens on the board at
  once, offline; "Let phones answer" shares it. `useQuizHost` lost its queue.
- Test helpers: `src/test/answerCardPhoto.ts` draws a synthetic classroom photo (people,
  uneven light, perspective, tilt up to 30°, thumbs over the margins, blur, noise);
  `src/test/png.ts` encodes it as PNG.
- Strings in all 5 languages; camera icon; scanner CSS.

**Check.** Done when "a test photo of 30 cards scans correctly": met.
- Unit (`cards.test.ts`): a 1080p photo of 30 cards → all 30 ids and answers exact. A harder one
  with 40 cards at 40–60 px, ±30° tilt and noise → all 40 exact (about 50 ms). An empty photo →
  nothing found. Codebook distance, decoding in all rotations with 2 errors (3 refused),
  homography round trip.
- Unit (`cardsUi.test.tsx`): PDF page count and A4 size, count limits, roster saved, card ids
  read from answer keys, re-scan replaces, letters outside the choices and closed questions are
  refused, and the scanner checklist updates live with the camera fallback message.
- e2e (`e2e/cards.spec.ts`):
  1. Print 30 cards → "BoardX answer cards.pdf" downloads.
  2. Start a 4-choice MCQ offline → Scan answer cards → upload the 30-card photo → "30 of 30
     cards read", 30 green chips, the card shows "30 answered", and the result bars match the
     photo's answers exactly.
  3. Chrome's fake camera plays the photo: the live camera path (worker) reads all 30.
- Quiz e2e and axe updated for "Let phones answer". Axe also covers the scanner and the print
  dialog.
- Lint, typecheck and Prettier are clean; 285 unit tests and 60 e2e tests pass.

**Manual test.**
1. More → "Print answer cards" → pick the class list (or "Numbers only", 30) → Download. Print
   on A4; give each student their card.
2. More → "Quiz and poll" → a multiple-choice question with up to 4 choices → Start.
3. On the card, tap "Scan answer cards". Allow the camera. Students hold up their cards with
   their answer at the top; sweep the camera slowly across the room. Each card gets a green box
   and its number turns green in the checklist.
4. Close the scanner → Show results.
5. No camera? Take a photo of the class on any phone, send it to the board, and use "Scan a
   photo".

**Follow-ups.**
- Real-camera trials in a classroom: distance limits, glare on laminated cards, low light.
  Cards are 15 cm; smaller cards (two per page) could be an option once tested.
- More than 64 cards needs a bigger grid.
- Undo a wrongly scanned card from the checklist (tap a chip to clear it).
- Phone-as-camera: scan with the paired phone remote (T20) and send the reads to the board.

## T23 Multi-player zones

**Plan.** A "Team zones" screen over the board: 2, 3 or 4 team areas, each with its own pens,
eraser, undo, clear and score, so teams can race on the same question at one panel. Excalidraw
handles one pointer at a time, so zones draw on their own canvases. Each touch, pen or mouse
pointer is routed to the zone where it went down, so several people write at once. "Finish" puts
every team's ink on the board page as normal pen strokes, in one undo step.

**Built.**
- `src/tools/zones/model.ts`: zone layout (side by side on landscape, stacked on portrait,
  2 × 2 for four), strokes, an eraser that removes touched strokes (one sweep = one undo step),
  clear, and per-zone undo that restores erased strokes in their original order. `minZoneCount`
  stops the team count from hiding a zone that has ink. Points are stored in zone units
  (1000 = the zone's shorter side), so ink scales with its zone when the team count or window
  changes.
- `src/tools/zones/ZoneBoard.tsx`: the zones screen.
  - Team count picker and "Finish: put on the board".
  - Per zone: team name and colour, a score with − / +, a canvas, and a toolbar at the bottom
    of the zone (team colour pen, black pen, eraser, undo, clear).
  - Pointer capture keeps a finger in its own zone even when it slides over the next one.
    Coalesced events keep fast strokes smooth.
- Canvas engine: new `ink` scene item (Excalidraw freedraw element) and `clientToScene`.
- Tool `zones` ("Team zones", Classroom group, in More; the default toolbars are unchanged),
  zones icon, strings in all 5 languages, CSS.

**Check.** Done when "two people can write in different zones at the same time": met.
- e2e (`e2e/zones.spec.ts`):
  1. Two touch points go down together (CDP multi-touch), one per zone, and move together. Each
     zone gets one stroke.
  2. A finger that slides past the zone edge stays in its own zone.
  3. Switching to 4 teams: earlier ink stays visible (pixel check), and scores work.
  4. Finish adds all 3 strokes to the board; one Ctrl+Z removes them all.
  5. A second test covers mouse drawing, the eraser and undo.
- Unit tests: `model.test.ts` (layout, the count lock, undo of erase and clear, sweep grouping,
  hit testing, simplify, units) and `ZoneBoard.test.tsx` (interleaved touch and pen in two
  zones, per-zone undo/clear/score, eraser, the count lock, finish as one change with team
  colours).
- Axe: the 4-team screen has no violations.
- Lint, typecheck and Prettier are clean; 299 unit tests and 63 e2e tests pass.

**Manual test.**
1. On a multi-touch panel: More → "Team zones" → 2 teams.
2. Two students write at the same time, one in each zone. Strokes don't jump between zones.
3. Each team tries its eraser, undo and clear; the other team's work is untouched.
4. Switch to 4 teams. Give points with +.
5. Finish → the writing appears on the board page. Undo removes it in one step.

**Follow-ups.**
- Show the question (from the board) at the top of every zone, plus a shared countdown that
  starts the race.
- Zone ink is lost if the app is reloaded before Finish: persist it in the board document.
- Palm rejection inside zones (the board's own gestures don't run there).
- Per-zone text and shapes; winner animation when the race ends.

## T24 Lesson replay

**Plan.** "Record lesson" saves the board stroke by stroke with the teacher's voice. The lesson
plays back on the board at any speed and from any point, and can be shared by link, QR code or
WhatsApp. A recording is a timeline of board changes, not a video, so it stays small, sharp at
any screen size, and searchable later (T35). Recording and playback work offline. Only
sharing needs the network (the sync server).

**Built.**
- `src/replay/timeline.ts`:
  - `TimelineRecorder` stores each page switch with that page's elements, then only the
    elements added, changed or removed.
  - Copies of a stroke saved while it was being drawn become references to the finished
    stroke (its first n points), so a 10-minute lesson is well under 2 MB.
  - `TimelinePlayer` rebuilds the board at any time: forward is incremental, backward replays
    from the start (fast).
- `src/replay/LessonRecorder.ts`:
  - Captures finished strokes at once, and strokes being drawn every 100 ms.
  - Page switches are captured through the session; changes that don't come from this canvas
    (another device, page loads) through a 1 s check.
  - The voice is recorded with MediaRecorder. Board times are measured from the moment the
    audio starts.
- `src/replay/lesson.ts`: one `.boardx-lesson` file (a zip of `lesson.json` and the audio,
  stored uncompressed).
- `src/replay/LessonStore.ts`: lessons on the device (IndexedDB).
- `server/lessonShare.ts`: the sync server stores uploaded lessons under random 12-character
  ids. It also has CORS, a size limit and a zip check. Lessons are never listed.
  `src/replay/share.ts`: upload, download, and `?lesson=` links.
- UI:
  - `RecordingBadge`: red dot, time, Stop. It says when there is no microphone.
  - `LessonsDialog`: start recording, open a lesson file, and per lesson play, share, download
    or delete (two taps).
  - `ShareLessonDialog`: QR code, link, copy, WhatsApp. When offline it offers to download the
    file instead.
  - `ReplayPlayer`:
    - Play/pause, ±10 s, a seek bar, 1× / 1.5× / 2× speed, page number, share and close;
      the Space and Escape keys work.
    - With audio, the audio element is the clock, so ink matches the voice after seeking,
      speed changes or a stall.
    - Each page's ink is fitted to the viewer's screen.
- While replaying, the board can't be edited: a shield over the board, the toolbar and page bar
  are hidden, and undo and tool keys are off. Closing reloads the real page.
- Opening a `?lesson=` link fetches the lesson and plays it.
- Engine: `scrollToContent`. Session: `reload()`.
- Tools `record` and `lessons` (Present group, in More). Strings in all 5 languages.

**Check.** Done when "a 10-minute lesson replays in sync": met.
- Unit (`timeline.test.ts`): a simulated 10-minute lesson (strokes drawn point by point,
  erasing, new pages, going back to earlier pages) replays exactly at every captured moment.
  300 random seeks also match. The file stays small.
- e2e (`e2e/replay.spec.ts`):
  1. A 10-minute lesson with 10 minutes of real audio is opened from a file. At 1:35, 4:59,
     5:01 and 9:35 it plays for 1.5 s. The audio clock and the board agree (the right number
     of strokes and the right page).
  2. The board can't be edited during the replay, and closing gives it back unchanged.
  3. A real recording with Chrome's fake microphone: 3 strokes, a new page, 1 stroke → saved
     with voice. Playback shows 1, then 3 strokes, then page 2.
  4. Share → link → a phone-sized second browser opens the link and sees the same lesson.
- Server (`server/lessons.test.ts`): upload and download round-trip with audio; files that
  aren't lessons, unknown ids, path tricks and oversize uploads are refused.
- Unit (`replayUi.test.tsx`): recorder timing (settled, drawing bursts, page switch, changes
  from elsewhere, nothing after stop), lesson file round-trip, player seek/play/speed/Escape,
  lessons list order, two-tap delete, and a bad file.
- Axe: recording badge, lessons list, player and share dialog have no violations.
- Bug found and fixed: in development React mounts components twice (StrictMode), and the audio
  URL was revoked after the first mount. It is now made and revoked in one effect.
- Lint, typecheck and Prettier are clean; 315 unit tests and 66 e2e tests pass.

**Manual test.**
1. More → "Record lesson" → allow the microphone. Teach for a few minutes: write, add pages,
   erase, talk.
2. Stop → "Lesson saved". More → "Lesson recordings" → play: ink appears stroke by stroke in
   time with your voice. Try seeking, 2× speed and ±10 s.
3. Share → scan the QR code with a phone (same network as the sync server) → the lesson plays
   on the phone.
4. Offline: Share says so and offers "Download the lesson file". Open that file on another
   device from "Lesson recordings" → "Open a lesson file".

**Follow-ups.**
- The spec says every session saves automatically. Recording is a button for now, because
  always-on recording (especially the microphone) is a privacy and storage decision for the
  product owner.
- Pause and resume a recording; trim the start and end; rename lessons.
- Record the teacher's zoom and pan, so the replay follows their view instead of fitting each
  page.
- Shared lessons never expire on the server: add expiry, quotas and accounts (T39).
- Transcripts for search (T35).

## T25 STEM tools

**Plan.** Ruler, protractor, compass, graph paper, function grapher and LaTeX equations, all
offline. Whatever they draw becomes normal board content (ink, text, images): it can be moved,
erased, undone, saved, exported and replayed.

**Built.**
- `src/tools/stem/Instruments.tsx` + `geometry.ts`: on-screen instruments that are
  see-through, can be dragged and turned, and have big handles. The rotate knob snaps to 15°
  when dragged near a step, and turns 15° when tapped or pressed with the keyboard.
  - **Ruler** (20 cm, mm/cm scale): a pen drawn along its top edge becomes a straight line,
    clamped to the ruler and showing its length in cm while drawing.
  - **Protractor** (0–180°, outer and inner scales): drag the red arm, or use the arrow keys
    (it is a slider). "Draw 45°" puts both rays and the angle mark on the board.
  - **Compass**: drag the point to move it and the square to set the radius (shown in cm).
    Swing the pencil to draw an arc (up to a full turn), or tap "Draw circle".
- **Graph paper**: an engine `setGraphPaper` toggle (Excalidraw grid; shapes snap to it). It
  is remembered on the device and passed to the canvas's initial state. (Applying it after load
  failed: Excalidraw's initial data reset it, and a test caught this.)
- **Function grapher** (`expression.ts`, `graph.ts`, `GrapherDialog.tsx`):
  - A safe parser (no eval) that reads expressions as teachers write them: `y =`, 2x, 3(x+1),
    x², ×/÷/−, π, e, sin x, sin 2x, sin(x)², x sin x, sqrt, abs, ln, log, exp…
  - Up to 3 functions with a live preview and an editable x/y range.
  - Curves break at gaps and asymptotes, and are clipped exactly where they leave the range.
  - "Put on the board" adds grid, axes, numbers, curves and labels as ink and text in one
    group, so the graph moves as one object.
- **Equations** (`latex.ts`, `EquationDialog.tsx`): MathJax 3 (Apache-2.0), loaded on first
  use. It renders LaTeX to SVG paths (no fonts needed) in the current pen colour.
  - Symbol buttons insert at the cursor; there is a live preview.
  - Mistakes are reported, never drawn: the `noerrors`/`noundefined` packages are off.
  - The equation goes on the board as a sharp SVG image, sized to be readable from the back.
- Engine: an `ink` item already existed (T23); new: `group` on scene items, `setGraphPaper`
  and `isGraphPaper`.
- Tools in the "Maths and science" group, with icons. **College mode's toolbar now has
  Equation in place of the laser pointer**, which is in More. This is a product choice for
  coaching faculty who write equations all day. The onboarding e2e expectation was updated to
  match, and the new STEM e2e checks that the laser is still in More.
- Strings in all 5 languages; CSS.

**Check.** Done when "each tool is in College/Coaching mode's defaults or More": met.
- e2e (`e2e/stem.spec.ts`):
  1. In College mode, Equation is on the toolbar. Ruler, Protractor, Compass, Graph paper,
     Graph a function, Equation and Laser pointer are all found in More.
  2. Equation: wrong LaTeX shows an error and disables "Put on the board"; a symbol button
     inserts; the equation goes on the board as an image.
  3. Grapher: a wrong function disables placing; two curves preview; the graph goes on the
     board as one group with its label.
  4. Ruler: a wobbly drag along the edge gives one straight horizontal line; tapping the knob
     turns it 15°.
  5. Protractor: set 45° with the keyboard and draw it (rays plus mark).
  6. Compass: a half-circle swing gives one arc; "Draw circle" gives one more; the radius
     reads 4 cm.
  7. Graph paper survives a reload.
- Offline e2e: the equation tool renders with the network off (production build, service
  worker).
- Unit (`stem.test.ts`): order of operations, how teachers write expressions, refusing
  non-maths, curve breaks and clipping, tick steps, graph items in one group, and LaTeX to a
  standalone path SVG in the chosen colour, with mistakes rejected.
- Axe: equation dialog, grapher, and all three instruments open at once have no violations.
  This caught the symbol buttons' accessible names not matching their visible symbols.
- Lint, typecheck and Prettier are clean; 324 unit tests and 72 e2e tests pass.

**Manual test.**
1. Switch to College mode. Tap Equation, type `\int_0^1 x^2\,dx = \frac{1}{3}`, then
   "Put on the board". Resize it: it stays sharp.
2. More → "Graph a function": `x^2 - 2x - 3` and `2x + 1` → Put on the board. Drag the graph:
   it moves as one. Write on it with the pen.
3. More → Ruler: turn it to 30° with the knob and draw along the edge with the pen.
4. More → Protractor: drag the arm to 120° → Draw. More → Compass: set 5 cm and swing the
   pencil for an arc.
5. More → Graph paper. Reload: still on.

**Follow-ups.**
- Re-edit a placed equation or graph (keep the source on the element and reopen the dialog).
- Instrument sizes follow the screen (CSS cm), not the board zoom. True-to-scale cm on a panel
  needs a per-device calibration setting.
- More graph features: points, tables of values, parametric/polar, zoom and pan in the preview.
- Chemistry (structures) and physics (vectors, circuits) stencils.

## T26 Business mode tools

**Plan.** Sticky notes, three meeting templates (SWOT, Kanban, customer journey map) and dot
voting, all as normal board content. A blank board in Business mode offers the templates
straight away (the "start screen"), so a facilitator can pick a framework without looking for it.

**Built.**
- **Start screen**: a small card above the page bar, "Start from a template": Blank board, SWOT
  analysis, Kanban board, Customer journey map. It shows only in Business mode on a blank,
  single-page board (`useBlankBoard`), and goes away when you pick, draw, or start a replay.
- `src/tools/business/templates.ts`: templates drawn at 1600×900 and scaled to fit
  the free part of the screen. Frames and headings are locked, so notes can be dragged over
  them without moving them, and the text follows the UI language. The Templates tool (on the
  toolbar) puts the template on the current page when it is empty, otherwise on a new page:
  one undo either way. Fonts are loaded before the headings are measured. (Screenshots showed
  "Kanban boarc" when measured in the fallback font.)
- `src/ui/freeArea.ts`: the part of the visible board that the floating toolbar and the page bar
  don't cover. Each control cuts away the side that loses the least room, so it still works when
  the toolbar is moved to the right. Templates fit into it, and notes fall back to it.
- **Sticky notes** (`sticky.ts`, `StickyComposer`): type an idea, press Enter, type the next.
  There are five pastel colours (a radio group). Text is large and gets smaller for long ideas.
  New notes fill the template's zones in reading order (the "To do" column first, below its
  banner), skipping zones too small for a readable note and spots where a note already is.
  Then they go across the free area. Notes are Excalidraw rectangles with a bound label and
  `customData.role = 'sticky'`, so they move, edit, export and replay like anything else.
- **Dot voting** (`DotVoting`): each person gets 3 dots. They tap notes, pass to the next
  person, can undo a dot, then see the results. The board is shaded and only taps on notes
  count. Dots are real board items (`role: 'vote'`), so a dot stays with its note when the note
  is dragged. "Results" ranks the notes by the dots on them (ties keep board order); "Clear the
  dots" removes them.
- Engine: an `ellipse` scene item, `labelSize` on rectangles, and `itemsWithRole(role)` (the
  rect and label text of items with that role).
- **Business defaults are now**: Pen, Eraser, Sticky note, Text, Select, Templates, Dot voting,
  Import (8). Shapes, Highlighter, Laser and the rest are in More.
- i18n: all new text in en/hi/mr/ta/bn. "1 vote", "1 note added" and "1 dot left" use plural
  forms (screenshots showed "1 votes").

**Check.** Done when "templates load from the Business mode start screen": met.
- e2e (`e2e/business.spec.ts`):
  1. Business mode on a blank board shows the start card. Kanban → the frames and headings
     appear and the card goes away.
  2. Three notes typed with Enter land in the "To do" column, then "Doing", never over the
     toolbar or a banner.
  3. Dot voting with two people: the results rank "Fix the bugs" (3) above "Ship the app" (1).
  4. Drawing hides the start card, and it stays hidden after a reload. On a page with content,
     Templates → SWOT goes on page 2, and one undo removes that page.
- Unit: `business.test.tsx` covers each template in the UI language, note slots (zones in
  reading order, shrinking to fit, skipping tiny zones, a freed spot reused, the free area when
  full), font sizes, vote counting and ties, and the composer and voting UI.
  `freeArea.test.ts` covers the toolbar on the left or right plus the page bar.
- Screenshots checked: start card, Kanban with notes, voting results, SWOT on a new page.
- Axe: start card, templates dialog, sticky composer, voting bar and results have no
  violations. This caught `aria-pressed` on the colour radios.
- Lint, typecheck and Prettier are clean (an e2e line left from T25 was also reformatted);
  337 unit tests and 75 e2e tests pass.

**Manual test.**
1. Settings → mode Business. On a new board, the "Start from a template" card shows. Tap SWOT
   analysis.
2. Tap Sticky note, type three ideas, pressing Enter after each. They land in "Strengths",
   readable from across the room. Drag one to "Threats".
3. Tap Dot voting. Person 1 taps three notes → Next person → two more taps → Results. Check the
   ranking, then "Clear the dots".
4. Draw something, then Templates → Kanban: it opens on a new page. Undo removes it.

**Follow-ups.**
- Choose the zone for new notes in the composer (for example "add to Weaknesses").
- More templates (retro, lean canvas, 2×2 matrix, timeline), and saving your own board as a
  template.
- Anonymous voting from phones (reuse the T19 live-board link), a timer for voting rounds, and
  turning the top notes into action items (T36).

## T27 Class progress

**Plan.** House points, student points, streaks and a leaderboard that carry across lessons,
stored on the teacher's device next to the class lists (not inside a board), so every board and
every lesson sees the same points. Right quiz answers (T21/T22) can give points on their own.

**Built.**
- `src/tools/progress/model.ts`: progress is a log of point events. Totals, the leaderboard and
  streaks are worked out from it, so the last point can always be undone and moving a student
  to another house doesn't rewrite history (each point counts for the house the student was in
  then).
  - **Streaks** count *lesson days* in a row: any day the class got points is a lesson day, so
    weekends and holidays don't break a streak. Today doesn't count against a student who
    hasn't earned a point yet today. Taking a point away isn't "earning".
  - Four default houses (Red, Blue, Green, Yellow, names translated), which can be renamed.
    "Sort into houses" deals students out at random into houses of equal size (±1).
  - `quizWinners`: students on the class list who answered a graded question right. Names typed
    on phones are matched loosely; polls and exit tickets give nothing.
- `ProgressStore.ts`: its own Yjs document in IndexedDB (`boardx-progress`), like class lists.
  `award`, `awardAll`, `undoLast`, `renameHouse`, `setMember(s)` and `setQuizPoints`. Each
  quiz gives a student its point once, and quizzes from before progress started don't count.
  The widget waits for the saved data to load before changing anything.
- `quizPoints.ts` (`useQuizPoints`, in App): when the teacher closes a question, students who
  got it right get 1 point in the class chosen in the classroom tools. A checkbox turns this off.
- **Class points widget** (`ClassProgress.tsx`, in More, keywords include "house points",
  "streak" and "leaderboard"). It uses the same class list picker as the name picker.
  - Houses: big totals with "+" and "−".
  - Students: tap "+" to give a point (it also counts for their house). Each row shows the
    house colour and a flame with the streak. "Edit houses" renames houses and moves students.
  - Leaderboard: house bars and the top 5 students.
  - A status line shows what was recognised ("+1 for Asha") and "Undo last point" takes it
    back.
- Widget fix (all widgets): a widget is never taller than the space below its top edge; the
  body scrolls instead of running off the bottom of the screen.

**Check.** Done when "points persist across sessions": met.
- e2e (`e2e/progress.spec.ts`): create a class, give Blue 2 points, give Green 1 and undo it,
  sort into houses, give Asha 2 points. After a reload, Asha still has 2, leads the leaderboard,
  and the house total is 4. A second tab (another board/lesson) shows the same points.
- Unit (`progress.test.tsx`):
  - house totals; streaks over weekends, a missed lesson, today not yet earned and points taken
    away; student rows and leaders; even house sorting; quiz winners; local day keys.
  - store: award, undo, quiz points once, older quizzes ignored, the switch off.
  - persistence across two store instances on IndexedDB.
  - the widget end to end (houses, students, editing, leaderboard, undo).
  - `useQuizPoints` with the real shared stores.
- Screenshots checked: houses, students, leaderboard. They caught a CSS class clash
  (`.bx-student` is also used on the quiz student screen) that drew the rows outside the widget.
- Axe: houses, students, editing houses and leaderboard have no violations. This caught low
  contrast on green and yellow house names; names now use the text colour, with the house
  colour on the band.
- Lint, typecheck and Prettier are clean; 347 unit tests and 77 e2e tests pass.

**Manual test.**
1. More → type "points" → Class points. Add a class list (or pick one).
2. Tap "+" on two houses, then "Undo last point": the status line shows what was undone.
3. Students → "Sort into houses" → "+" on a student: their house's total goes up too.
4. Close the app and open it again tomorrow: points are still there. Give the same student a
   point, and the flame shows a 2-lesson streak.
5. Start a quiz (T21), let phones or answer cards answer, then close it: the students who got it
   right each get 1 point.

**Follow-ups.**
- Start a new term (archive and reset), and export points to CSV.
- Show house points on the board as a large live scoreboard (presenter view).
- Sync progress between a teacher's devices (it is a Yjs doc, so it could use the T19 server).
- Points from games and zones (T23 winners) as well as quizzes.

## T28 Cloud integrations

**Status: `[!]`: needs API keys and accounts.** Not built.

**What it needs.** All three services need an app registered by the product owner. The keys are
tied to the company's own accounts and domain, and the consent screen shows the company's name.
- **Google Drive and Google Classroom**:
  - A Google Cloud project with the Drive API, Picker API and Classroom API enabled.
  - An OAuth 2.0 *web* client ID with the app's origins (production domain and
    `http://localhost:5173` for development), and a browser API key for the Picker.
  - The OAuth consent screen: app name, logo, privacy policy URL, and the scopes `drive.file`
    (files the app opens or creates) and `classroom.coursework.me` / `classroom.courses.readonly`.
    Classroom scopes need Google's verification before public launch.
- **OneDrive**: a Microsoft Entra (Azure AD) app registration (SPA platform, redirect URIs for
  the same origins), with the `Files.ReadWrite` delegated permission and personal plus work and
  school accounts allowed.

**Questions for the product owner.**
1. Will you create the Google Cloud project and the Entra app, and give us the client IDs and the
   Picker API key (as `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY` and
   `VITE_MS_CLIENT_ID`)?
2. Which production domain(s) will the app run on (needed for OAuth origins and redirects)?
3. Is a privacy policy page available for the consent screens?

**Plan once keys exist** (no server needed: browser OAuth plus the services' REST APIs):
- An `Integrations` folder with one module per service, behind a shared interface
  (`pickFile()`, `saveFile(name, blob)`) so Import (T07) and Export (T15) can offer "From Google
  Drive / OneDrive" and "Save to …" next to the local options. Only online, and hidden when the
  keys are not configured.
- Google: Google Identity Services token client plus the Picker; upload with the Drive v3
  multipart API. Classroom: post the exported PDF as course material.
- OneDrive: MSAL.js (popup) plus the OneDrive file picker v8; upload with Microsoft Graph.
- Done when a `.boardx` file saved to Drive opens again from Drive with the same pages (e2e
  against a test account, run only when the secrets are set).

## T29 AI service design

**Status: `[!]`: written, waiting for product owner approval** (as the task says).

**Built.** `docs/AI.md`, covering:
- Scope (which feature runs on the device and which in the cloud).
- An AI gateway in `server/` (keys, quotas, cache, schema checks), its endpoints and the lesson
  JSON schema.
- Provider choice: Claude in an India region, small and large tiers, and the alternatives.
- Speech: on-device voice commands; cloud transcripts, with the vendor still to choose.
- Prompt templates for T30, T31, T33, T36 and T37.
- Cost limits per plan, with a worked cost model.
- Privacy under the DPDP Act, quality evals per "Done when", and the in-app experience.

**Main finding for the decision.** At assumed list prices, generating a 30-minute lesson costs
about ₹12, against a Pro budget of about ₹2.50 (20% of ₹249 spread over 100 actions, and a lesson
counts as 5). So sharing topic-based lessons between teachers (the lesson cache, decision D5) is
required for the Pro price to work.

**Questions for the product owner** (section 12 of `docs/AI.md`):
1. Approve or change decisions D1–D7: device vs cloud, provider, speech, plan limits, lesson
   cache, privacy defaults, and which syllabi come first.
2. Who signs the provider contract, and in which region (confirm the model is offered there)?
3. Which speech-to-text vendor (run a 20-clip accuracy test first)?
4. Is the Free plan's 10-action AI trial monthly, or once only?
5. Syllabus data: build it from public NCERT and state-board documents, or license a dataset?
6. Content retention for abuse checks: 30 days, or none at all?

**Blocks:** T30, T31, T33, T36 and T37 (they depend on T29).

## T32 On-device handwriting and shapes

**Plan.** Two features that run on the device and need no network.
- **Smart shapes**: rough pen shapes become clean shapes.
- **Handwriting to text**: selected handwriting, or all of it on the page, becomes typed text in
  English or Hindi.
Both show what was recognised and can be undone in one step.

**Built.**
- `src/tools/recognize/shapes.ts`: pure geometry, no model. Open strokes become a line (snapped
  level or upright within 6°) or a one-stroke arrow. For closed strokes, it compares how well an
  ellipse fits with how well a 3- or 4-corner polygon fits. So a rough circle becomes a circle,
  never a square, and a rough box becomes a rectangle. The shapes are: circle, ellipse,
  triangle, rectangle (upright, or keeps its slant) and diamond. Small marks, letters,
  scribbles, S-curves and stars stay as ink.
- **Smart shapes** tool (More, "draw" group, remembered on the device). While it is on, each new
  pen stroke that is a shape is replaced in one undo step. A notice says
  "Recognised: circle", with a "Keep my drawing" button that undoes it.
  - Only a single new stroke drawn with the pen is checked: not inserts, other tools, strokes
    brought back by undo, or other people's strokes.
- `handwriting.ts`: strokes are drawn black on white, scaled so each line of writing is about
  64 px, at the pen's real thickness. They are read by **Tesseract** (Apache-2.0, a WASM SIMD
  LSTM build) in a Web Worker, with the official `tessdata` English and Hindi data
  (`4.0.0_best_int`).
  - Every file is served from the app (`public/ocr`, copied from npm by
    `scripts/copy-ocr-assets.mjs`) and precached by the service worker: about 8 MB more for the
    offline install. No CDN.
  - The worker is started only when first needed, and kept for the language last used.
- **Handwriting to text** dialog: reads the selected strokes, or all the handwriting on the page.
  It shows the image it read, an English / Hindi choice (Hindi is the default when the UI is in
  Hindi or Marathi), the text to check and correct, and a warning when the reader is unsure
  (confidence under 60). "Put text on the board" replaces the ink with text of a similar size
  and colour, in one undo step.
- Engine: `inkStrokes(ids?)`, `replaceElements(ids, items)` (one undo step), a `line` scene item
  (line, arrow, closed polygon), outline ellipses, and the rectangle `strokeWidth`.
- Bug found by e2e and fixed: line counting treated each level stroke ("=", shading) as a line
  of its own, which stretched the image so nothing could be read. Strokes now count with the
  pen's thickness.

**Check.** Done when "works with the network off, in English and Hindi": met.
- Offline e2e (production build, service worker, network off): "HELLO" and "भारत" written with
  the mouse are read correctly and put on the board.
- e2e (`recognize.spec.ts`):
  - A rough circle and box drawn with the mouse become an ellipse and a rectangle. "Keep my
    drawing" brings the ink back; a zigzag stays ink; when off, nothing changes.
  - Handwriting to text reads "HELLO" (English) and "भारत" (Hindi); placing it replaces the ink;
    one undo brings the ink back.
- Unit:
  - `shapes.test.ts`: every shape, 20 different wobble seeds per shape all recognised, and
    letters, scribbles and stars left alone.
  - `recognizeUi.test.tsx`: line counting (dots and matras stay with their line, level
    strokes), layout scale, text placement, the dialog with the reader mocked (correcting,
    switching language, the selection or the whole page), and the shape hook (on, off, other
    tool, pre-existing ink).
- Screenshots checked: clean shapes with the notice, and the reading dialog. They caught the
  notice overlapping the "Smart shapes on" message.
- Axe: the shape notice and the handwriting dialog have no violations.
- Lint, typecheck and Prettier are clean; 360 unit tests and 81 e2e tests pass.

**Different from the spec.** The spec suggests ONNX Runtime or TFLite. The first reader is
Tesseract compiled to WebAssembly, which is also on-device and offline. It sits behind
`readHandwriting(image, lang)`, so it can be swapped.

**Limits (honest).**
- Tesseract is built for printed text. The tests use print-style ink made from fonts. Accuracy
  on real, joined-up classroom handwriting has **not been measured** and will be lower; the
  dialog always lets the teacher check and correct before placing.
- Marathi, Tamil and Bengali writing are not read yet (only English and Hindi data are bundled).

**Manual test.**
1. More → Smart shapes. Draw a rough circle, box, triangle, line and arrow: each snaps clean.
   Tap "Keep my drawing" once. Write a word: it stays as ink.
2. More → Smart shapes again to turn it off.
3. Write "Photosynthesis" in neat print. Select it, then More → "Handwriting to text". Check
   the text, correct it if needed, then "Put text on the board". Undo brings the ink back.
4. Switch the UI to Hindi, write "पानी", and read it. Turn on aeroplane mode and repeat step 3.

**Follow-ups.**
- Collect 200 real handwriting samples (English and Hindi, from teachers on panels) and measure
  accuracy. If it's too low, choose a stroke-based handwriting model (ONNX) with a licence that
  allows commercial use. That choice needs the product owner: model, licence, and app size.
- Marathi, Tamil and Bengali data (`mar`, `tam`, `ben`: about 1–2 MB each), downloaded on first
  use.
- Hold-to-snap (pause at the end of a stroke) as a way to get one clean shape without turning
  the mode on.
- Maths handwriting (needs T33) and search over handwriting (T35 builds on `readHandwriting`).

## T34 Voice control

**Plan.** Hands-free commands while writing, in English and Hindi. The parts are kept apart:
- turning what was said into a command: pure text matching, fully tested;
- listening: the browser's speech recognition, on the device whenever possible;
- the visible listening bar, with feedback.

**Built.**
- `src/tools/voice/commands.ts`: 16 commands.
  - The commands: next, previous and new page; timer (with a spoken time: "5 minute timer",
    "30 second timer", "पांच मिनट का टाइमर", "टाइमर १० मिनट"); stopwatch; undo; redo; pen;
    highlighter; eraser; pick a name; spinner; dice; spotlight; graph paper; stop listening.
  - Hindi phrases, and English words written in Devanagari by a Hindi recogniser ("नेक्स्ट
    पेज", "इरेज़र"). Text is normalised first (nukta, chandrabindu, Devanagari digits,
    punctuation), and number words are understood in both languages.
  - Ordinary speech is ignored.
- `recognizer.ts`: the Web Speech API, listening continuously and restarting after silence.
  - **On-device recognition first**: `SpeechRecognition.available({ processLocally: true })`.
    If the browser can download it, that happens once.
  - **The online speech service only with the teacher's consent**: the bar explains that what
    is said is sent to the browser's speech service while the microphone is on. The answer is
    remembered on the device.
  - Clear messages when the microphone is blocked, there is no internet for online speech, or
    the browser can't listen.
- `VoiceControl.tsx`: the listening bar above the page bar. A pulsing microphone shows
  "Listening · on this device" (or "online speech") with example phrases. It shows what was heard,
  green when it was a command ("Heard “next page”") and plain when it wasn't. A close button stops
  it. Of several alternatives heard, the first one that is a command wins.
- "Voice commands" tool in More ("present" group). It recognises Hindi when the UI is in Hindi
  or Marathi, and Indian English otherwise.
- Timer: a voice command sets the time and starts the countdown at once (`timerRequests.ts`).
  The request is used once, so reopening the timer later doesn't restart it.

**Check.** Done when "10 commands work": met. 14 commands drive the real app end to end, and all
16 are understood in unit tests.
- e2e (`voice.spec.ts`, with the browser's recogniser replaced by a fake that "hears" phrases):
  - English: new page, previous page, next page, a 2-minute timer (counting), stopwatch, pick
    a name, dice, spinner, eraser, pen, undo, redo, spotlight, stop listening. Ordinary speech
    does nothing and the bar says it wasn't a command.
  - Hindi (UI in Hindi, recogniser `hi-IN`): नया पेज, पिछला पेज, नेक्स्ट पेज, तीन मिनट का
    टाइमर, नाम चुनो, सुनना बंद करो.
- Unit (`voice.test.tsx`): 35 phrases (English, Hindi, Devanagari English) and spoken
  durations; ordinary speech ignored; on-device listening settings; the best alternative wins;
  consent before online speech (and remembered); the blocked-microphone message; the timer
  starting from a request.
- Screenshot checked (listening bar). Axe: the consent and listening states have no violations.
- Lint, typecheck and Prettier are clean; 400 unit tests and 84 e2e tests pass.

**Limits (honest).**
- Automated tests fake the recogniser. Real recognition quality depends on the browser and was
  checked by hand only as far as this machine allows.
- On-device recognition exists only in recent desktop Chrome. On most Android panels today,
  voice needs the online service (with consent) until an on-device model ships with the app.
- "Show the map of India" (the spec's example) isn't built: BoardX has no map content yet.

**Question for the product owner** (with `docs/AI.md` D3): is opt-in online speech acceptable
for classrooms? Or should voice stay off on devices without on-device recognition until we ship
our own on-device model (for example Vosk, about 40–50 MB per language)?

**Manual test.**
1. On desktop Chrome, More → Voice commands. Allow the microphone. The bar says "Listening".
2. Say "new page", "previous page", "start a 2 minute timer", "pick a name", "undo".
3. Switch the language to Hindi, turn voice on again, and say "अगला पेज" and "पांच मिनट का
   टाइमर".
4. Say "stop listening": the bar closes. Block the microphone in site settings and turn voice
   on: the bar says the microphone is blocked.

**Follow-ups.**
- A push-to-talk button on the floating toolbar for noisy classrooms (no always-on
  microphone).
- More commands: "show the answer", "next question", "clear the page" (with confirmation),
  "zoom in". Maps once there is map content.
- An on-device model for panels (see the question above).

## T35 Searchable lessons

**Plan.** One search box for "where did I say or write that?". It searches the board's pages and
every recorded lesson. Everything stays on the device and works offline:
- **written**: typed text as it is, and handwriting read with the on-device reader from T32
  (Tesseract);
- **spoken**: while a lesson is recorded, what the teacher says is turned into text with the
  browser's on-device speech recognition (from T34). Online speech is used only where the
  teacher already agreed to it for voice commands. There is no cloud speech-to-text (that
  waits for `docs/AI.md` D3).

A result opens the board page, or plays the lesson from that moment.

**Built.**
- `src/canvas/sceneContent.ts`: the pen strokes and typed text of a saved page, read without a
  canvas. It covers other pages and lessons, not just the one on screen. Deleted elements are
  left out.
- `src/tools/search/match.ts`: phrase search over normalised words (lower case, NFC, Indian
  vowel signs kept, punctuation dropped).
  - The last word may be half-typed.
  - Recognition mistakes are forgiven: a word of 4–7 letters may be 1 letter off, 8 or more
    letters may be 2 off ("photosynthesls" finds "photosynthesis"). Exact matches rank first.
  - Results show a snippet with the match highlighted.
- `indexer.ts`:
  - `lessonPages` rebuilds each lesson page as it was at the end, with the moment it was
    finished.
  - `readLessonWriting` and `indexLesson` read a lesson's writing once and keep it with the
    lesson (`Lesson.written`). This runs in the background right after a recording is saved,
    and when the search opens for older lessons. A lesson deleted while being read is not
    brought back.
  - `readBoardPages` reads the board's pages and keeps the text on the device, keyed by each
    page's version, so only changed pages are read again.
  - `deviceInkReader` reads English, and Hindi as well when the UI is in Hindi or Marathi.
- `transcriber.ts`: `LessonTranscriber` records phrases with their times (`Lesson.transcript`).
  - Each phrase is timed about 3 s before it was reported, so the replay starts near the
    beginning of the phrase.
  - Recognition language follows the UI: en-IN, hi-IN, mr-IN, ta-IN or bn-IN.
  - Browsers allow one recogniser at a time. When voice commands are on, they pass everything
    they hear on to the transcript (`voice/speechTap.ts`), and the transcriber steps aside;
    it takes over again when they stop.
  - If listening fails, the recording carries on without a transcript.
- The lesson file (`.boardx-lesson`) now carries the transcript and the writing.
- `SearchDialog.tsx`: the "Search lessons" tool in More (also a button in Lesson recordings).
  - One input, and a status line: "Reading the writing on 2 pages…", then "Everything is ready
    to search". Results show up while reading continues.
  - Each result says where it is: "This board · page 1", "Said at 0:04 · <lesson>" or
    "Written on page 1 · <lesson>". Tapping it goes to the page, or opens the replay at that
    moment (`ReplayPlayer` takes a new `startAt`).
  - Results are 48 px or taller. All text is in the five languages.

**Check.** Done when "search finds a phrase spoken or written in a past lesson": met.
- e2e `search.spec.ts`, with speech faked and handwriting read by the real Tesseract:
  - Record a lesson, say "Today we learn how plants use photosynthesis…" and hand-write HELLO.
  - "photosynthesis" finds the spoken line, and so does the misspelt "photosynthesys". Opening
    it starts the replay part-way in.
  - "hello" finds the writing both on the board and in the lesson; opening the lesson result
    shows the ink.
  - "volcano" finds nothing.
- Axe: the search dialog, empty and with results, has no violations.
- Unit `search.test.tsx` (18 tests): matching (exact, prefix, near misses, Devanagari, short
  words exact only), snippets, page content, rebuilding lesson pages (refs, deletions, revisits),
  reading lessons once, deletion during reading, the board cache, the lesson file round trip,
  result ranking, the transcriber (timing, sharing with voice commands, online only with
  consent, failure) and the dialog.
- Two older recording tests (`replay.spec`, the lesson axe test) now fake speech too.
  Playwright's headless Chromium shell crashes the page on `SpeechRecognition.available()` and
  on `processLocally`. Checked: headed Chromium and real Chrome (headless too) answer normally
  ("downloadable"). The tests check as much as before.
- Lint, typecheck and Prettier are clean. 418 unit tests and 86 e2e tests pass, and the build
  succeeds.

**Limits (honest).**
- Handwriting search is only as good as Tesseract on handwriting. It was tested on traced
  letters, not real classroom writing (see T32). The fuzzy match helps with small mistakes
  only.
- Spoken search needs on-device speech (recent desktop Chrome) or the teacher's earlier consent
  to online speech. Elsewhere a lesson is searchable by its writing only. The search doesn't
  say so yet.
- Transcripts cover what is said while recording, not the audio of older lessons. Turning
  saved audio into text needs a speech-to-text model or service (`docs/AI.md` D3).
- The search covers this device: the open board (a guest sees the room's board) and the lessons
  saved here.

**Manual test.**
1. In desktop Chrome, Record lesson and allow the microphone. Say a sentence ("today we learn
   about fractions"), write a word by hand, add a page and write another, then stop.
2. More → Search lessons: the status line reads the pages, then says it is ready.
3. Type a word you said: the result "Said at m:ss · Lesson …" opens the replay just before you
   said it.
4. Type a word you wrote: results for this board's page and for the lesson's page. Each one
   opens the page or the replay.
5. Turn on Voice commands, record again, and speak: the spoken words can still be found
   afterwards.
6. Turn off Wi-Fi and search again: everything still works.

**Follow-ups.**
- Say in the recording badge whether speech is being turned into text.
- Transcribe saved audio after the lesson, once there is an on-device model or approved cloud
  speech-to-text (AI.md D3). That also covers lessons recorded without a transcript.
- Search the boards of other rooms and the lessons kept on the sync server (needs accounts,
  T39).

## T38 All 22 Indian languages

**Plan.** The UI in English plus all 22 languages of the Eighth Schedule, each with a
complete string file. Two classroom extras from the spec:
- **phonetic typing**: type Latin letters on any keyboard and get the language's script;
- **a bilingual mode**: a second language shown beside the first.

Everything works offline.

**Built.**
- **18 new string files** (`src/i18n/locales/<code>.ts`, 586 keys each): as, brx, doi, gu, kn,
  ks, kok, mai, ml, mni, ne, or, pa, sa, sat, sd, te, ur. They were drafted by six parallel
  translation passes, each checked by `scripts/check-locale.mjs` (every key, same
  placeholders, written in the language's own script). Each file's header says it is
  machine-drafted and needs native review.
- **Scripts.** Santali uses Ol Chiki, Manipuri uses Meetei Mayek, and Kashmiri and Sindhi use
  Perso-Arabic: the scripts their states use in schools. Assamese uses Bengali script with
  ৰ and ৱ. The other Devanagari languages are their own languages, not Hindi.
- **Loading** (`src/i18n/index.ts`):
  - The first five languages are still bundled. The other 18 load when chosen
    (`import.meta.glob`, about 40 KB each) and are precached by the service worker, so
    switching works offline; the e2e test switches to Telugu with no network.
  - The UI stays in the old language until the new one has loaded, so English never flashes.
  - When choices overlap, the last language chosen wins.
  - `setLanguage` is unchanged for callers; `languageReady()` resolves when the switch is done.
- **Right to left.** Urdu, Kashmiri and Sindhi set `dir="rtl"` on the page. Back and forward
  arrows (page arrows, undo and redo) are mirrored. The floating toolbar and page bar stay on
  screen.
- **Fonts.** Noto Sans for Gujarati, Gurmukhi, Odia, Kannada, Telugu, Malayalam, Ol Chiki and
  Meetei Mayek, and Noto Naskh Arabic, all bundled (about 1.3 MB of woff2 in total, cached
  offline). Naskh was chosen over Nastaliq for Urdu because it is easier to read on screen.
- **Phonetic typing** (`src/i18n/transliterate.ts`, the "Type in your language" tool in More):
  - One rule-based scheme for every language: vowels a aa i ee u oo e ai o au; consonants as
    they sound; capitals for hard sounds (T D N Sh L R); x = क्ष, gy = ज्ञ; M H ~ for the
    nasal and breath marks.
  - Devanagari is the model. The other Brahmic scripts are derived from it through their
    Unicode blocks, using the nearest letter where a script lacks a sound. Tamil writes each
    group of stops with one letter, and uses ந at the start of a word and ன inside it.
  - Words end with or without a virama, depending on the language.
  - Meetei Mayek uses its closing (lonsum) letters, Ol Chiki is written letter by letter, and
    Urdu, Sindhi and Kashmiri write vowels by their position in the word.
  - The panel shows the result in the right direction and font as you type, gives a worked
    example in the chosen language ("namaste" → નમસ્તે), and puts the text on the board.
    Autocapitalise is off, because a capital N means ण.
- **Bilingual mode.** Language → "Second language":
  - Each tool in More shows its name in both languages, and toolbar tooltips read
    "Pen · पेन".
  - Tool search finds a tool by its name in the first language, the second, or English, so
    "timer" works in every UI language.
  - `t2()` returns the second-language text, or nothing when there is none.
- The language picker lists all 23 languages, each in its own script, with the English name as
  a tooltip.

**Check.** Done when "every language has a complete string file": met.
- `locales.test` runs on all 22 files: every English key and no others, the same
  placeholders, every string in its own script, and every language named in its own script.
- Unit tests (8, in `transliterate.test`) cover every script, every language producing its own
  script, and the typing panel (including RTL output).
- Unit tests also cover loading on demand, RTL, plurals in a loaded language, the last choice
  winning, and the second language.
- e2e (`languages.spec`):
  - choosing Gujarati loads it, with its font, and it stays after a reload;
  - Urdu turns the page right to left, the mirrored arrow is checked, and pages still work;
  - the second language shows in More and tooltips and finds tools;
  - typing "vaNakkam" gives வணக்கம், and the panel puts it on the board.
- e2e (`offline.spec`): Telugu loads with no network.
- Axe: the language dialog with both pickers, and the typing panel.
- Screenshots checked: the 23-language picker, the bilingual More panel, and the Urdu RTL
  board. The RTL check found arrows that weren't mirrored; now fixed.
- Older locators that became ambiguous were made exact: "Language" now also matches "Type in
  your language", and each language name appears in both pickers. The tests check the same
  things.
- Lint, typecheck and Prettier are clean. 483 unit and 91 e2e tests pass, and the build
  succeeds (precache 19.8 MB, most of it the T32 handwriting reader).

**Limits (honest).**
- **The translations are machine drafts.** The translation passes listed what they were least
  sure of:
  - Kashmiri, Bodo, Dogri, Santali and Manipuri are the weakest (spelling, verb forms, and
    words coined for tools such as "sticky note" and "dot voting");
  - in several languages, "diamond" was translated as the jewel and not the shape.
  - The usual hard words are school terms ("function" in the grapher, "house" for class
    houses, "exit ticket") and long Undo labels.
  - A few strings in kn, te and ml still say "More →" in English.
- Phonetic typing spells what is typed, by rule. It has no dictionary, so it doesn't guess
  words or apply Hindi's dropped final vowel ("raam" gives राम; "ram" gives रम). There is no
  on-screen keyboard: on panels, the OS keyboard or this panel is used.
- Bilingual mode covers tool names and tooltips, not dialogs or board content. Translating
  board text needs the AI service (T29).
- Handwriting reading (T32) and voice commands (T34) are still English and Hindi only.

**Question for the product owner.** Native-speaker review of the 18 new files (and the four
from T13) is a paid service. Who reviews, and which languages go first? Suggested order by
number of school pupils: te, gu, kn, ml, or, pa, as, ur first; then the smaller languages with
help from the state SCERTs. Are the script choices (Ol Chiki, Meetei Mayek, Perso-Arabic for
Kashmiri and Sindhi) right for our first customers?

**Manual test.**
1. More → Language: 23 languages, each in its own script. Pick ગુજરાતી: the UI is in Gujarati.
   Reload: still Gujarati.
2. Pick اردو: the page turns right to left, the page arrows point the other way, and drawing
   and adding pages still work.
3. Back to English. Under "Second language", pick हिन्दी: More shows each tool in both
   languages. Search "टाइमर": the timer is found.
4. More → "Type in your language", Tamil: type "vaNakkam" → வணக்கம். Put it on the board.
5. Turn off Wi-Fi and switch to తెలుగు: it loads.

**Follow-ups.**
- Native review of every file (see the question above), then a style guide per language.
- An on-screen keyboard for each script on touch panels without an Indic keyboard.
- Bilingual dialogs and notices, and side-by-side board text, once AI translation exists.
- More languages for handwriting reading and voice commands.

## T39 Admin console

**Plan.** A console where the BoardX owner (or a reseller) adds schools and gives them licences,
and a school admin assigns the seats to teachers and panels, enrols panels and sees how much
BoardX is used. It runs on the existing sync server. No new service is needed.

**Built.**
- `server/admin.ts`, mounted on the sync server under `/admin/*` and `/panels/*`:
  - **Data:** schools (school, college/coaching or business), licences, people, panels, and
    usage counts by day. They are kept in one JSON file (`ADMIN_DIR`), written atomically, with
    one change at a time.
  - **Licences:** a plan (school, pro, business), seats for panels or for teachers, and an
    end date (a licence counts until the end of that day). Assigning a seat checks the kind,
    the end date and the number of free seats. A newly enrolled panel takes a free panel seat
    by itself.
  - **Sign-in:** email and password, hashed with scrypt; sessions last 12 hours.
    - The first owner account needs a one-time setup code printed on the server console
      (`ADMIN_SETUP_CODE` fixes it, for tests and scripted installs).
    - Five wrong passwords in a minute slow down further tries.
    - No password, hash or panel token is ever sent back.
  - **Roles:** an owner sees every school and adds schools and licences. A school admin, added
    as a person with the "School admin" role, sees only their own school: they manage its
    people, seats and panels, and cannot add licences.
  - **Panels:** a 6-letter enrolment code, valid for 24 hours, from the console. The panel
    gets its own secret token, stored on the server only as a hash. It reports usage counts
    only (minutes in use, lessons recorded, boards opened, each capped per report) and its app
    version.
  - **Usage:** the last 30 days per school: panels used this week, hours, lessons recorded and
    boards opened.
- **Console** (`src/admin/AdminApp.tsx`, open the app with `?admin`):
  - setup or sign-in;
  - the list of schools, and "Add school";
  - a page for each school: usage tiles; licences, with "Add licence" for owners; teachers and
    staff, each with a seat picker; panels, with seat pickers and "New panel code".
  - Error messages are clear ("All seats of this licence are taken…").
  - All text is in the 23 languages: 92 new strings, drafted like T38.
- **The board as a panel** (More → "Connect to school", `SchoolConnectDialog`, `panelLink.ts`):
  - type the code and a room name; the dialog then shows the school, whether this panel has a
    seat, and the last report;
  - it says exactly what is shared, and "Disconnect from school" ends the link.
  - Use is counted only while connected (minutes on screen, lessons saved, boards opened).
  - Counts are reported at start, every 15 minutes and when back online. They stay on the
    device until the server has them, so offline days are reported later. A panel removed in
    the console forgets its school.
- `__APP_VERSION__` (from package.json) is set at build time for the panel reports.

**Check.** Done when "an admin can add a school and assign licences": met.
- e2e (`admin.spec.ts`), against the real server:
  - The owner signs in, making the account with the setup code on a fresh server.
  - They add "Sunrise Public School", Pune, and a 1-seat teacher licence.
  - Asha gets the seat ("1 of 1 seats used"). Ravi is refused ("All seats of this licence are
    taken") and stays without a seat.
  - The owner adds a 5-seat panel licence and makes a panel code.
  - On a board, More → Connect to school, with the code and "Room 7A", connects it as
    licensed and reports at once.
  - The console then shows the panel, "1 of 5 seats used" and "1 / 1" panels used. Sign-out
    works.
  - A wrong password is refused.
- Server tests (7): setup code once and only with the right code; no access without a
  session; seat limits, re-assigning, wrong seat kind, start dates in the past; school admin
  limits; panel enrolment, automatic seats, usage counts (capped, with junk ignored), and
  tokens never shown; the data surviving a restart with no plain passwords; login slow-down;
  bad input.
- Client tests (4): API errors and offline; enrolment, counting only while connected, and
  reporting once; counts kept while offline and a removed panel forgetting its school; the
  dialog.
- Axe: console sign-in and "Connect to school".
- The server runs with Node's type stripping, so constructor parameter properties were
  rewritten as plain fields (the e2e server failed to start before this).
- Lint, typecheck and Prettier are clean. 494 unit tests and 94 e2e tests pass, and the build
  succeeds.

**Not built.**
- **SSO** (Google Workspace and Microsoft Entra sign-in): needs OAuth client IDs, like T28. The
  sign-in page says it is coming. **Question:** which identity providers first, and which
  BoardX account owns the client IDs?
- **Licences don't switch features on or off yet.** Which features are for paid seats only
  (pricing table: Pro, School, Business) is a product decision. **Question:** what does a panel
  or teacher without a seat lose, if anything? The free plan must stay fully usable.
- No billing or payments. Licences are entered by the owner after a sale.

**Limits (honest).**
- One JSON file is fine for hundreds of schools. Beyond that, move to Postgres, which the
  `AdminStore` interface allows.
- The console needs the server to be online; it isn't an offline feature (allowed by
  CLAUDE.md for online features).
- No email: school admins get their password from whoever adds them. Password reset is by the
  owner (remove the person and add them again).
- Data residency, required for India, depends on where the server is hosted (see AI.md D6).

**Manual test.**
1. `npm run server`, and note the setup code it prints. `npm run dev`, then open
   `http://localhost:5173/?admin`.
2. Create the owner account with the code. Add a school, then a 2-seat teacher licence and a
   1-seat panel licence.
3. Add two teachers and give both a seat; add a third and try: "All seats … taken".
4. "New panel code". In another tab, open the board → More → Connect to school, type the code
   and "Room 7A": it shows Connected and licensed.
5. Back in the console, reopen the school: the panel is listed and uses the seat. Add a person
   with the School admin role and a password, sign out, then sign in as them: only that school
   is shown, with no "Add licence".

**Follow-ups.**
- SSO once there are client IDs; then teachers sign in on panels with their school account.
- Seat-based features (after the product decision), and a "licence expires soon" notice.
- Postgres storage, an audit log of admin actions, and CSV import of teachers.
- Panel fleet extras: send a message to all panels, and remote app updates.

## T40 LMS integration

**Status: `[!]`: built and tested against a simulated platform; needs a test Moodle course.**
"Done when" asks for a launch from a real test Moodle course. There is none here, and running
Moodle in Docker means downloading and running third-party software on this machine, so that was
not done without asking.

**Plan.** LTI 1.3 (Moodle 3.10+ and Canvas both speak it, and 1.1 is deprecated). BoardX is the
*tool*: a teacher adds BoardX as an external tool and makes an activity with the custom parameter
`lesson=<share id>`. A student clicks it in the course and BoardX opens that lesson (the T24
replay link), with no BoardX login. Only the sync server is involved: it is already the online
part, and the app stays offline-first.

**Built.**
- `server/lti.ts`, `createLtiTool`, mounted on the sync server only when `LTI_CONFIG` names a
  setup file (`loadLtiConfig`):
  - `/lti/login` (GET or POST): the OIDC third-party login. It checks that the issuer and client
    ID are registered and that there's a login hint, stores a one-time state and nonce for 10
    minutes, and sends the browser back to the platform with `response_mode=form_post`.
  - `/lti/launch` (POST): checks the `id_token`:
    - an RS256 signature against the platform's JWKS (cached 1 h, fetched again for an unknown
      key ID, so key rotation works);
    - the issuer, the audience (and `azp` when there are several), and `exp`/`iat` with 60 s
      clock skew;
    - a nonce that is used only once, the deployment ID (if listed), LTI version 1.3.0 and a
      resource link launch.
    It then answers 303 to `appUrl?lesson=<id>&server=<syncUrl>`. The lesson comes from the custom
    parameter `lesson`, or from `?lesson=` on the target link.
  - `/lti/jwks`: the tool's own RSA public key, made once and kept in `ADMIN_DIR/lti-key.json`
    (for platforms that ask for a key set URL).
  - Errors are short plain-text pages saying what went wrong (for example "this activity has no
    lesson (custom parameter lesson=…)").
- Setup file (`LTI_CONFIG=/path/lti.json`):
  ```json
  {
    "appUrl": "https://board.school.in/",
    "toolUrl": "https://board.school.in/sync",
    "syncUrl": "wss://board.school.in/sync",
    "platforms": [
      {
        "name": "School Moodle",
        "issuer": "https://moodle.school.in",
        "clientId": "<client ID Moodle shows>",
        "deploymentIds": ["1"],
        "authLoginUrl": "https://moodle.school.in/mod/lti/auth.php",
        "jwksUrl": "https://moodle.school.in/mod/lti/certs.php"
      }
    ]
  }
  ```
  Canvas: issuer `https://canvas.instructure.com`, auth
  `https://sso.canvaslms.com/api/lti/authorize_redirect`, keys
  `https://sso.canvaslms.com/api/lti/security/jwks`, and the developer key ID as client ID.

**Check.**
- `server/lti.test.ts` (11 tests): a simulated LTI 1.3 platform with its own RSA keys and a JWKS
  server signs launches the way Moodle does, through the real sync server:
  - the login redirect and all its parameters (POST and GET), and refusing an unknown LMS;
  - a signed launch redirecting to the lesson, also with the lesson only in the target link;
  - a replayed launch, a forged signature, and the wrong audience, issuer, nonce, deployment,
    version or message type; expired or future tokens; no lesson; several audiences without
    `azp`; no login, a broken token, and an LMS error;
  - a rotated platform key; a stable tool key with no private part; no routes without a setup.
- Lint, typecheck and Prettier are clean. 505 unit tests, 28 server tests and 94 e2e tests pass.
  The server starts with an `LTI_CONFIG` file and answers `/lti/jwks` and `/lti/login`.

**Question for the product owner.** May we get a test Moodle course (a Moodle site where we
can add an external tool), or run Moodle locally in Docker for the check? Also: should LMS
launches later sign in teachers and send grades back (LTI Advantage: names and roles,
assignment and grade services)? That needs a product decision on accounts.

**Manual test (with a Moodle site).**
1. Moodle → Site administration → Plugins → External tool → Manage tools → Configure a tool
   manually: LTI 1.3; tool URL `<toolUrl>/lti/launch`; initiate login URL `<toolUrl>/lti/login`;
   redirection URI `<toolUrl>/lti/launch`; public key type "Keyset URL" = `<toolUrl>/lti/jwks`.
2. Copy the platform ID (issuer), client ID, deployment ID, auth URL and key set URL into
   `lti.json`, then `LTI_CONFIG=lti.json npm run server`.
3. On the board, record a lesson and share it (Lessons → Share); note the 12-letter ID in the link.
4. In a course: Add an activity → External tool → BoardX, with custom parameters `lesson=<id>`.
5. As a student, open the activity: BoardX opens and plays the lesson.

**Follow-ups.**
- Deep linking, so teachers pick a lesson from inside Moodle instead of typing its ID.
- LTI Advantage (roles, grades) after the decision above.
- Keep logins and used nonces in a shared store if the server runs on more than one machine.

## T41 OEM white-label

**Plan.** A brand is a folder `brands/<id>/` holding `brand.json` (name, short name,
description, app ID, five colours) and its icons (`icon.svg` as the logo, plus the manifest
PNGs). `BRAND=<id>` at build time picks one; the default is `boardx`. A Vite plugin puts the
brand into the page, the manifest, the code (`__BRAND__`) and the output files, so the same code
builds every brand. No runtime switch: an OEM ships its own build, and it works offline like any
other.

**Built.**
- `scripts/brand.ts`:
  - `loadBrand` reads and checks a brand and stops the build listing every problem: missing
    fields, an app ID that isn't reverse-domain, colours not in `#rrggbb`, missing icons, and
    colours that are hard to read. Accent text needs 4.5:1 against white and against its
    on-accent colour (principle 8, readable from the back of the room).
  - Helpers: `brandHtml` (title, description, theme colour, and a `<style>` with the colours),
    `brandManifest` and `brandPlugin`. The plugin's dev server serves the brand's icons, and the
    build emits them, where the service worker caches them for offline use.
  - The colours are written as `html:root{…}`, which beats the defaults but loses to high contrast
    (`:root[data-theme='contrast']`), so the accessibility theme still works for every brand.
- The current icons moved from `public/` to `brands/boardx/`. Added the example brand
  `brands/demo/` ("Demo Board", green), with its own logo. `scripts/make-icons.mjs [brand]` renders
  a brand's PNGs.
- In the app:
  - `src/brand.ts` provides `brand` and `brandLogo`.
  - `t()` fills `{app}` with the brand name. Every "BoardX" in the 23 locale files became `{app}`
    (8 strings each, plus `app.name`), so the name is right in every language.
  - The logo shows on the welcome screen and in the admin console header. PDFs exported from the
    board record the brand as their creator.
- Packages: `capacitor.config.ts` takes the Android app ID and name from the brand.
  `npm run windows:build` first writes `src-tauri/tauri.brand.json` (`scripts/brand-tauri.ts`)
  and passes it to `tauri build --config`. That file keeps every window setting, because a merge
  replaces arrays whole.
- `npm run build:brands [ids…]` builds each brand into `dist-brands/<id>`. It checks each build's
  title, theme colour, colours, manifest name and colour, icons (byte for byte against the brand
  folder), the logo in the offline cache, and the name in the code. It also checks that no build
  is still named after another brand.

**Check (Done when).** `npm run build:brands` produced `boardx` and `demo` from the same code,
and both passed every check. In a browser, the Demo Board build shows "Demo Board" in the title
and on the welcome screen, with its green logo and accent, and turning on high contrast still
gives the high-contrast colours. `BRAND=demo npm run dev` also serves the brand.
- Tests:
  - `scripts/brand.test.ts` (10): contrast maths, the brand checks, both shipped brands, and the
    page, CSS and manifest.
  - `{app}` in every language (i18n test), and the welcome screen's name and logo.
  - The offline e2e test fetches the logo with no network.
- The PWA install check (`offline.spec`) passes with the icons now coming from the brand folder.
- Lint, typecheck and Prettier are clean. 517 unit and server tests and 94 e2e tests pass, and the
  build succeeds (precache about 19.96 MB, unchanged).

**Manual test.**
1. `npm run build:brands`; it ends with "2 brand builds from the same code: boardx, demo".
2. `npx vite preview --outDir dist-brands/demo`, then open it in a new browser profile. The tab
   says Demo Board, the welcome card shows the green logo and "Welcome to Demo Board", and the pen
   button is green.
3. More → Accessibility → High contrast: the yellow-on-black theme, not green.
4. New brand: copy `brands/demo` to `brands/acme`, edit `brand.json` and `icon.svg`, run
   `node scripts/make-icons.mjs acme`, then `BRAND=acme npm run build`. Try a pale accent such as
   `#ffd43b`: the build stops and says why.

**Follow-ups.**
- Android launcher and Windows installer icons are still BoardX's. They are made by
  `cap`/`tauri icon` from a PNG; add them to the brand folder when the first OEM signs.
- The sync server's own text (the admin setup message, LTI error pages) still says BoardX; read
  a `BRAND` there too if OEMs host their own server.
- Per-brand defaults (starting mode, which tools are shown, sync server URL) could live in
  `brand.json` once OEM pilots ask for them.

## Build loop summary (2026-12-22)

The loop stopped because no task can be picked: every task left is `[!]` or depends on one.

**Done (`[x]`): 32 of 41 tasks.** T01–T17, T19–T27, T32, T34, T35, T38, T39 and T41. That covers
the offline board, pages, undo, export, all three modes and their tools, 23 languages, sync and
classroom tools, replay and search, handwriting, voice, the admin console and white-label
builds. At the end: lint, typecheck and Prettier are clean; 517 unit and server tests and 94 e2e
tests pass; the build succeeds.

**Blocked (`[!]`): 4 tasks, each with its questions in its own section above.**

| Task | Why | Decision needed |
| --- | --- | --- |
| T18 Android and Windows packages | Android is done. The Windows build has not been built or run here. | A Windows 10/11 machine, or a GitHub remote so CI builds it. Signing: an Android keystore and a paid Windows code-signing certificate. |
| T28 Cloud integrations | Needs OAuth apps owned by the company | Google Cloud project and Microsoft Entra app, with their client IDs and API key; the production domain; a privacy policy page. |
| T29 AI service design | Written (`docs/AI.md`); waiting for approval | Approve decisions D1–D7, the provider contract and region, the speech vendor, the free trial rule, the syllabus data, and content retention. |
| T40 LMS integration | Built and tested against a simulated LTI 1.3 platform; no real Moodle course here | A test Moodle site, or permission to run Moodle in Docker. Whether LMS launches should sign teachers in and send grades back (LTI Advantage). |

**Waiting on T29 (`[ ]`): 5 tasks.** T30 AI lesson builder, T31 live understanding check, T33 ink
intelligence, T36 meeting to action items, and T37 doubt solver. All need the approved AI design
and a provider key. Approving T29 unblocks all five.

**Other product decisions raised along the way.**
- SSO in the admin console (T39): which identity providers come first, and who owns the client
  IDs.
- Licences (T39): what a teacher or panel without a paid seat loses, if anything. The free plan
  stays fully usable.
- Translations (T38): the 18 newer languages are model drafts. Native speakers should review
  them, starting with ks, brx, doi, sat and mni.
- White-label (T41): the Android and Windows icons per brand, once the first OEM signs.

**Fastest unblock order.** Approve T29, which unblocks five tasks. Then provide a Windows machine
or CI (T18), the OAuth apps (T28, and SSO), and a test Moodle site (T40).

## Lesson from textbook photo (offline version)

Requested directly (not a backlog task): the offline first step towards T30 (AI lesson builder),
which stays blocked on T29. It works with no network and no AI.

**Built.** More → "Lesson from textbook photo" (`src/tools/lessonPhoto/`):
1. **Photos.** The teacher takes or picks up to 6 photos of textbook pages and chooses English or
   Hindi.
2. **Reading.** The bundled reader (Tesseract, as in T32) reads them in page-layout mode
   (`readPrintedPage`):
   - unsure words are dropped, not whole lines, because the Hindi model misreads digits;
   - line size is the typical word height, so a slightly tilted photo still works.
3. **Outline** (`outline.ts`, pure). Headings are found by size, numbering ("6.1 …"), capitals,
   heading words (Chapter, Activity, अध्याय…), or a short line that doesn't end like a sentence at
   the start of a paragraph (bold headings). Headings before any text make the title. Paragraphs
   are joined, mended at hyphens and split into sentences, with "e.g." kept whole and the danda
   handled. Text without headings is cut into parts of four points.
4. **Quick-check questions** (`clozeFrom`). Fill-in-the-blank questions are made from definition
   sentences: "X is called Y", "X is the …", "… को X कहते हैं" and "… X कहलाता है". At most 5,
   each with a different answer.
5. **Review.** The teacher edits the title, unticks sections, and chooses whether to add the quick
   check and the photos.
6. **Pages** (`layout.ts`). One undo step, inserted after the current page:
   - a title page with the section list;
   - for each section, the heading and up to 5 key points in the left 62% of the page (room to
     explain on the right), with "(continued)" pages for longer sections;
   - the quick check page;
   - the photos, locked.

   Text is at least 36 px on a 1080p panel.
7. **Quiz.** The questions are saved and offered in Quiz and poll → "Questions from your photo
   lesson", which fills in a fill-in-the-blank question with its answer.
- 26 new keys in all 23 languages. The intro uses `{app}`, so white-label builds work.

**Check.**
- Unit tests (30): outline, headings, sentences, questions in English and Hindi, pages, the
  dialog flow with a fake reader, the quiz suggestions, and `pageLine`.
- e2e (`lessonPhoto.spec.ts`): a rendered textbook page goes through the real reader.
  - English: title, 3 sections and 3 correct questions, 7 pages, one undo, and the quiz offers
    the questions.
  - Hindi, with no network: a tilted, blurred, shadowed photo with bold headings gives the title
    and both sections.
- Axe test for the start and review screens and the quiz suggestions.
- Reading a full page takes about 1 s on a laptop.

**Limits (honest).**
- It reorganises the book's own sentences; it doesn't explain, simplify or make diagrams (that's
  the AI version).
- Only English and Hindi books (the bundled reader data); other scripts need their data files
  (about 1–2 MB each).
- Two-column pages, tables, and text inside pictures are read poorly. Questions come only from
  definition-style sentences, and a Hindi answer can take one word too many (for example
  "वर्णक पर्णहरित"), so the teacher should check the quick check.

**Manual test.**
1. More → type "textbook" → Lesson from textbook photo → Take or choose photos. On a phone or
   panel, pick a photo of a science page.
2. Check the outline, untick a section, then Make lesson: the pages appear after the current one.
   Undo removes them all.
3. More → Quiz and poll → "Questions from your photo lesson" → tap a question → Start.

**Follow-ups.** Reader data for the other scripts; a camera view with page-edge detection and
deskew; MCQ distractors from other key terms; the AI version (T30) once T29 is approved.

## Attendance from the answer cards

**What.** More → Take attendance. The teacher points the camera (or takes one photo) at the
class holding up their answer cards. Every card the scanner reads marks that student present.
- A checklist shows who is absent; the teacher can tick anyone whose card was missed, or mark
  everyone present.
- Save keeps the day on this device (localStorage `boardx.attendance`, up to 400 days). Reopening
  the tool on the same day shows the saved list.
- "Download this month's register" gives a CSV (P/A per student per day plus totals) that opens
  in Excel or Sheets.
- No network, no accounts, no new hardware: it reuses the printed cards and the card scanner.

**Check.**
- Unit tests (7): saving and replacing a day, the CSV register, the dialog flow with a fake
  scanner (including several cards read in one frame).
- e2e (`attendance.spec.ts`): a rendered photo of 30 cards with 3 missing gives "27 present ·
  3 absent", ticking one fixes it, the saved register downloads, and reopening shows the saved day.
- Axe test for the camera and checklist screens.

**Manual test.**
1. More → Print answer cards → print a set, hand them out.
2. More → type "attendance" → Take attendance. Students hold up any side of their card.
3. Check the absent list, tick anyone missed, Save. Download the register at month end.

**Follow-ups.** Send the register to the admin console or the LMS; a monthly view in the app.

## Recap for parents (WhatsApp)

**What.** More → Recap for parents. One message for the class's parent group, ready in a few
seconds at the end of the lesson:
- Heading with the class name (remembered) and the date.
- "Today we learnt": the first line of text on each board page, editable.
- Homework, typed by the teacher.
- The lesson recording link, if a lesson was shared today (Lessons → Share; needs the sync
  server), or any pasted link.
- Today's attendance (from Take attendance) and the class quiz score (share of right answers on
  today's graded questions), each with a tick box to leave it out.

Sending: Share (phones and tablets with the system share sheet), Open in WhatsApp (a `wa.me` link
that opens the app or WhatsApp Web), Copy message, or "Send from my phone": a QR code of the
WhatsApp link, so a teacher on a panel scans it and sends from their own phone. Messages longer
than a QR can carry say so instead.

The message is written in the board's language. It has only class-level facts: no child's name or
marks. Sending each parent their own child's result needs parents' phone numbers and consent: a
product and privacy decision, not built.

**Check.**
- Unit tests (11): the message layout, the WhatsApp link, today's quiz score (polls, other days and
  unmarked questions ignored), topics from pages, the remembered recording link, and the dialog
  (copy, include/leave out, bad links, the QR code and its length limit).
- e2e (`recap.spec.ts`): topics from two pages, WhatsApp link equals the message, copy to the
  clipboard, QR, class name remembered. Axe test for the dialog.

**Manual test.**
1. Write a heading on two pages. More → type "parents" → Recap for parents.
2. Type the class and homework; tap Open in WhatsApp (laptop/phone) or Send from my phone (panel)
   and scan the QR with a phone: WhatsApp opens with the message; pick the parent group.

**Follow-ups.** Per-child messages (needs the decision above); a school-wide daily digest for the
principal.

## Delete all other pages

**What.** In the page strip, each page's menu (⋯) has "Delete all other pages". It keeps that
page, opens it, and deletes every other page. One Undo brings them all back in their places, and
pages with work on them also appear in "Recently deleted". The item is disabled when the board has
one page.

**Check.** Unit tests: `BoardSession.deleteOtherPages` (undo/redo, recovery, one-page no-op) and
the menu item in `PageStrip.test.tsx`. e2e in `undo.spec.ts`.

**Manual test.** Add three pages and draw on two. Pages → ⋯ on page 2 → Delete all other pages:
the counter shows 1 / 1. Press Undo: all three pages are back.

## Restore all deleted pages

**What.** "Recently deleted" has a "Restore all (n)" button when it holds more than one page. It
puts every listed page back where it was, keeps the current page open, and is one Undo step.
Pages come back newest deletion first, each to the place it had when deleted, which replays the
deletions backwards and rebuilds the old order (also when pages were deleted at different
times). To make that exact, the store never gives two deletions the same time.

**Check.** Unit tests: `BoardSession.restorePages` (mixed single and "delete others" deletions,
undo/redo) and the button in `PageStrip.test.tsx`. e2e in `undo.spec.ts`.

**Manual test.** Draw on three pages, ⋯ on page 2 → Delete all other pages, then Pages →
Recently deleted → Restore all: the counter shows 2 / 3 with the pages in their old order.

## Toolbar stays put, minimize, board colour

**Why.** Product decision (2026-12-24): the toolbar moving after every stroke ("dancing") looked
bad. It now stays where it is put. Principle 2 in CLAUDE.md and the spec were updated.

**What.**
- The toolbar no longer follows the hand by default. Drag it by its handle anywhere; the place
  is remembered after a reload. "Toolbar follows my hand" in More turns following on (and off
  again); only a following toolbar glides, a placed one moves exactly with the finger.
- A minimize button under the handle shrinks the toolbar to the handle plus a "Show toolbar"
  button; remembered after a reload. "/" still opens the tool search while minimized.
- More → Board colour: white, cream, light blue, light green, light grey, green chalkboard and
  blackboard. The colour is stored in the board document, so students following a live board
  see it too; page thumbnails and PNG/PDF exports use it. On a dark board the default black pen
  becomes white (and back on a light board); a colour the teacher picked is kept.

**Check.** Unit tests: toolbar placement (stays put, follow on/off, drag remembered), minimize and
expand (remembered), white ink on dark boards, board colour storage and sync, the colour dialog.
e2e (`toolbar.spec.ts`): toolbar stays put, follows only when asked, drag pinned after reload;
minimize/expand with drawing in between; green chalkboard shown on the canvas, white strokes, kept
after reload.

**Manual test.**
1. Write anywhere: the toolbar doesn't move. Drag it by the dotted handle; reload: it is still there.
2. Tap the minus under the handle: only two small buttons remain. Tap the expand button to get the
   tools back.
3. More → type "colour" → Board colour → Green chalkboard. The pen now writes white.

**Limits.** Strokes already drawn in black stay black on a dark board (hard to see); other pen
colours (blue, purple) have lower contrast on the dark boards.

**Offline fix found on the way.** The service worker left out the canvas library's UI
translations with globs like `[a-z][a-z][a-z]-[A-Z][A-Z]-*.js`. Globs ignore case on macOS, so a
new build hash (`svg-uG-YuXHZ.js`, MathJax's output) matched and was left out: equations,
handwriting and photo reading broke offline. They are now filtered with an exact, case-sensitive
pattern (`manifestTransforms` in `vite.config.ts`).

## Options bar (second bar for the tool or selection)

**What.** A second, compact bar with the options for what the teacher is working on, like a
contextual toolbar in drawing apps:
- One row; each setting shows its current value (colour dot, fill, thickness, line style, font
  sample, size sample, alignment) and a tap opens its choices.
- Text: colour, font (handwriting, normal, heading, code), size (20, 28, 36, 56 px: big enough
  for the back of the room) and alignment. Shapes: colour, fill (none or 5 light tints, drawn
  solid), thickness, solid/dashed/dotted. Arrows and lines: colour, thickness, line style.
- With a selection it floats just above it (below if there is no room) and never covers it; its
  choices open away from the selection; it steps aside while the selection is dragged. A
  selection also gets Duplicate, Bring to front, Send to back and Delete. A shape's label goes
  with its shape.
- For the pen, text, shape and line tools it sits beside the main toolbar (the pen: just colour
  and thickness; tapping the active pen still opens its colours too).
- Every change is one Undo step and is remembered for the next objects.
- New text font/size is measured again: a text box fits its words; a shape's label is wrapped
  again and the shape grows (a long word never breaks in two).

**Engine.** `CanvasEngine` gained `getStyleTarget`, `setStyle`, `onStyleTargetChange`,
`duplicateSelection` and `arrangeSelection`; which settings fit which objects is plain logic in
`src/canvas/style.ts`.

**Check.** Unit tests: style rules, the engine against the fake Excalidraw API (target, one-step
changes with labels, defaults for new objects, duplicate with labels and bindings, front/back),
the bar (chips, choices, Escape, selection actions), and its placement. e2e (`options.spec.ts`):
no bar for the pen; colour from the text tool; selected text gets a 56 px heading font and its box
grows; the bar sits above the selection; fill, duplicate and undo. Axe test for text and a
selection with the fill choices open.

**Manual test.** Text tool → the bar beside the toolbar → Font → Heading, Size → Extra large,
then type. Draw a box, select it: the bar appears above it → Fill → light yellow → Duplicate.

**Limits.** No bold/italic or underline (the canvas has no per-word styling).

## Options bar: opacity and arrowheads

**What.**
- Opacity (100, 75, 50, 25 %) for everything: pen strokes, text, shapes, lines, arrows and
  pictures (a picture has only this setting).
- Arrowheads for arrows: at the end (default), both ends, at the start, or none. A plain line
  doesn't get them.
- Like the other settings, a change is one Undo step and is used for the next objects. The
  highlighter keeps its own see-through look. Odd opacities from old boards show as the nearest
  choice.

**Check.** Unit tests: which objects get which settings, reading and writing both arrow ends,
nearest opacity, next-object defaults (and the highlighter), changing a selected arrow plus a
picture, the bar's arrowhead and opacity choices. e2e: draw an arrow with both heads at 50 %,
select it, remove its heads.

**Manual test.** Shapes → Arrow → Arrowheads → both ends, Opacity → 50 %, draw. Select it →
Arrowheads → none.

## Options bar: rounded or sharp corners

**What.** Rectangles and diamonds get a Corners setting: rounded (the default, as before) or
sharp. An ellipse has none. Lines and arrows are not affected: they keep their usual curve
(the canvas uses one rounding flag for both, so it is only set for the box tools). One Undo step;
used for the next boxes too.

**Check.** Unit tests: which objects get corners, reading and writing the rounding (rectangles
and diamonds round differently), the next-box default while lines keep theirs, the bar's corner
choices (none for an ellipse). e2e: a drawn box is made sharp, then duplicated and undone.

**Manual test.** Draw a box, select it → Corners → Sharp corners. Draw a line afterwards: it is
unchanged.

## Options bar: bold and italic text

**What.** Text (and a shape's label) gets Bold and Italic buttons in the options bar: one tap
switches each on or off (they show as pressed). They work on the selected text, or on the text tool
for the next text box (it picks them up as typing starts). The whole text box is bold or italic,
not single words. One Undo step; the box is measured again (bold is wider). Works for every
script (e.g. Devanagari); a font without a bold face is thickened by the browser.

**Canvas patch.** Excalidraw 0.18 has no font weight or style. `scripts/patch-excalidraw-text.mjs`
(run on `npm install`, safe to run again) teaches it to read `customData.bold` / `customData.italic`
on a text element, in both its dev and prod builds:
- the font string used to draw, measure, wrap and edit text;
- reading the size back from that font string;
- measuring a new text element;
- SVG export (`font-weight` / `font-style`).
The values sit next to any other custom data (e.g. a role). `src/canvas/textStylePatch.test.ts`
fails if an Excalidraw upgrade stops the patch from applying; then the snippets in the script
need updating. Other apps opening an exported `.excalidraw` file show the text regular.

**Check.** Unit tests: style rules (bold/italic only for text, kept with its other custom data),
the engine (merged custom data, measured again, a new empty text box gets the tool's setting,
text with words is left alone), the bar's toggles, and the patch being present in both builds.
e2e: selected text made bold gets wider and keeps its height, Undo; new italic text typed with
the text tool. Checked by eye: regular, bold, italic, bold italic and bold Devanagari.

**Manual test.** Text tool → tap I (italic) → click the board and type. Select a text → tap B.

## Options bar: underline and strikethrough

**What.** Text gets Underline and Strikethrough toggles next to Bold and Italic: on the selected
text, or on the text tool for the next text box. Every line of the text box gets the line (also
while typing, and in SVG export); the line follows the text's colour, alignment and size, and is
thicker for bold text. One Undo step.

**Canvas patch.** Added to `scripts/patch-excalidraw-text.mjs`: after Excalidraw draws each line
of text it draws the line under / through it (`customData.underline` / `.strike`); the text editor
and SVG export get `text-decoration`. The patches build on each other, so they run in order; an
older install gets the new ones on the next `npm install` (or `node scripts/patch-excalidraw-text.mjs`).
`textStylePatch.test.ts` checks all of them in both builds.

**Check.** Unit tests: style rules, the engine (a new text box gets all four), the bar's toggles,
the patch. e2e: selected text underlined and struck through. Checked by eye: underline,
strikethrough, both on bold two-line text, Devanagari, centred text; the editor while typing shows
the underline.

**Manual test.** Select a text → tap U, then S. Double-click it to edit: still underlined.

## Options bar: text highlight colour

**What.** Text gets a Highlight setting: a light marker colour (yellow, green, blue, red, purple)
behind the words, or none. It is drawn behind each line, as wide as that line (so it follows
centred and right-aligned text), and also shows in the text editor while typing and in SVG
export. On the selected text or on the text tool for the next text box. One Undo step.

**Canvas patch.** `scripts/patch-excalidraw-text.mjs` now keeps each Excalidraw file's original
next to it (`*.js.orig`) and patches that original afresh on every run, so new patches can build
on earlier ones and a re-run always gives the full set. An install patched by the older script
(no backups) is refused with a hint: `rm -rf node_modules/@excalidraw/excalidraw && npm install`.

**Check.** Unit tests: style rules (none is stored as nothing), the engine (a new text box gets it),
the bar's choices, the patch (canvas, SVG, editor). e2e: a selected text gets a light green
highlight. Checked by eye: single and two-line text, Devanagari with underline, centred text; the
SVG export has the highlight rect.

**Limits.** On a dark board the light highlight with white ink is hard to read; pick dark ink
for highlighted words there.

**Manual test.** Select a text → Highlight → Light yellow.

## Layout: one-row toolbar at the top, settings panel on the left

**What.** Laid out like a familiar whiteboard app (product decision, 2026-12-24: "Labelled panel"
and "Horizontal, top centre"). The toolbar is now one row that starts at the top centre; it wraps
to two rows on a phone. It can still be dragged anywhere, minimized, and follow the hand (for a
row it goes to the top or bottom edge nearest the hand). Popovers open below it (above it when it
sits in the lower half) and shift to stay on screen.

The options bar became a **settings panel** on the left: a title (the tool or selection) and
labelled sections (Colour, Fill, Thickness, Line style, Font, Size, Align, Text style, Highlight,
Corners, Arrowheads, Opacity, and Arrange for a selection). Opacity is now a slider (10–100 %,
one Undo step per drag). The panel can be folded to its title; that is remembered, and on a phone
it starts folded. It sits under widgets and instruments (z-index 29), and hides while drawing.

Notices that sat at the top centre (onboarding card, toasts, import, recording, smart-shape
toast) moved below the toolbar (`--bx-below-toolbar`).

**Saved places.** A place saved by the old column toolbar is not used (prefs now carry
`layout: 2`), so everyone starts at the top centre once. The toolbar's saved place is the aim; it
is only kept on screen when drawn, so a resize never loses it. Fixed: a drag that ended before
React re-rendered saved the old place; dragging now turns off follow-the-hand at once, so the place
saved is exactly where it was dropped.

**Check.** Unit tests: panel sections per tool and selection, slider single commit, fold
remembered and folded on a phone, panel placement, toolbar default place and old saves ignored,
row follow position. e2e: options.spec rewritten for the panel; tests that drew where the panel or
toolbar now sit were moved; full Playwright run 110 passed (admin test needs the sync server
started with `ADMIN_SETUP_CODE`, see earlier notes). New strings `options.textStyle`,
`options.collapse`, `options.expand` in all 23 locales (model drafts; need native review).

**Limits.** A ruler's left end can sit under the panel; fold the panel or move the ruler.

**Manual test.** Open the board: toolbar at the top centre, "Pen" panel on the left. Pick text:
font, size, align, text style. Draw a box and select it: fill, corners, Arrange. Drag opacity:
one Undo undoes it. Fold the panel, reload: still folded. Drag the toolbar to the bottom, reload:
same place, popovers open upward.

## Spotlight and screen shade: more ways to use them

**What.** Both tools (More → Present) get a settings bar on the right edge, under the toolbar
(big buttons, ending with Close):

- **Screen shade** can come from the top, bottom, left or right. Its handle sits on the inner
  edge and moves with the shade; arrow keys work too (the handle is a slider). The side is
  remembered.
- **Spotlight** is round, or a **strip** (a wide, low rectangle, sized for one line of text, to
  read a passage line by line). The strip resizes in width and height from its corner handle and
  never gets smaller than its handles. Three darkness steps: a little, more (the old default),
  almost black. Arrow keys move it (Shift for bigger steps) from the move handle and resize it
  from the resize handle. Shape and darkness are remembered.

The settings panel now sits under these overlays (z-index 14 instead of 29), so a shade covers
it like the rest of the board and a shade's handle is never hidden under the panel; the toolbar
still stays on top. 9 new strings in all 23 locales (model drafts; brx, doi, ks, mni, sat least
sure).

**Check.** Unit tests: shade from each side (size, drag direction, slider orientation, remembered),
strip spotlight move/resize/minimum, darkness steps remembered, keyboard move and resize.
e2e: shade from the right revealed by dragging; strip spotlight, write inside it, choices kept
after a reload. Checked by eye: shade from the right, almost-black strip with ink.

**Manual test.** More → Screen shade → the "from the right" button; drag the handle right. More →
Spotlight → strip button, darkest dot; aim it at a line of text and write inside it. Reload and
open both again: same choices.
