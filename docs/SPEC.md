# Smart board software product spec

Dec 20, 2026 · @Prince Raghuwanshi

## Vision and positioning

Build one smart board app that combines what SMART, Promethean, BenQ, ViewSonic and Microsoft each do well. It should run on any panel, PC or browser, and a first-time teacher or presenter should be able to use it in under five minutes. Working name: **BoardX**.

**One-line pitch:** the smart board app that works on every screen, speaks every student’s language, and turns any lesson or meeting into something people take part in.

**Problems with the market today**

- **Locked to hardware.** SMART Notebook, Promethean, EZWrite and myViewBoard each work best on their own brand’s panels. Schools with mixed panels end up using several apps.
- **Too many tools.** Lesson building, assessment, screen casting and remote collaboration are split across separate products or paid tiers, such as Notebook vs Notebook Plus vs Lumio.
- **Hard to learn.** Toolbars are crowded, and teachers fall back to using the board as a projector.
- **Built for Western classrooms.** Support for Indian languages, offline use, low bandwidth and big classes (40–60 students, few devices) is weak.
- **AI is shallow.** It’s mostly summarising sticky notes. Nothing yet builds a lesson, checks understanding and adapts in real time.

**Why now:** panels with Android 13–15 and Google EDLA certification are becoming standard. Browser canvas engines like tldraw and Excalidraw are mature. AI models can now read handwriting and diagrams. A software-first challenger can sit on top of any hardware.

## Target users and modes

One app with three modes. Each mode shows only the tools its users need, so the interface stays simple.

| Mode | Users | Main jobs | Tools shown by default |
| --- | --- | --- | --- |
| School (K-12) | Teachers, students aged 5–17 | Teach a lesson, run quick quizzes and games, manage the class | Pens, shapes, stickers, timer, spinner, name picker, games, regional-language tools |
| College / coaching | Lecturers, coaching-institute faculty, test-prep students | Solve problems step by step, teach maths and science, record lectures | LaTeX and equation tools, graphing, geometry, PDF annotation, lecture recording, MCQ practice |
| Business | Teams, trainers, sales | Brainstorm, run hybrid meetings, present, capture decisions | Sticky notes, templates, voting, Zoom/Teams/Meet, AI meeting summary, action items |

**Personas**

- **Priya, Class 6 teacher (government school, Pune):** uses the panel mostly as a projector. She needs Marathi/English tools, ready-made lessons, and nothing that requires student devices.
- **Rahul, JEE physics faculty (coaching institute):** writes long derivations. He needs fast ink, equations, a big canvas and recordings that students can rewatch.
- **Anita, product manager (IT company):** runs hybrid workshops. She needs remote people to draw on the same board and leave with a summary.

## Market landscape

Every major tool is strong in one area, and none covers education and business across all hardware.

| Tool | Type | Best at | Gap BoardX can fill |
| --- | --- | --- | --- |
| [SMART Notebook / Lumio](https://www.smarttech.com/education/products/notebook) | Commercial, free basic + subscription | Lesson library, game activities, formative assessment | Best on SMART Boards; key features behind a subscription |
| [Promethean Explain Everything / ActivInspire](https://www.prometheanworld.com/en/products/explain-everything/) | Commercial | Spinner, timer, polling, recorded lessons, maths tools | Two overlapping apps; tied to ActivPanel |
| [BenQ EZWrite 6](https://www.benq.com/en-us/business/ifp/ezwrite-60/education.html) | Free on BenQ boards | Annotating over any input, handwriting-to-text, text-to-speech, Google Classroom | Few engagement and assessment features |
| [ViewSonic myViewBoard](https://www.viewsonic.com/solution/kb/en_US/mvb30-overview/_mvb30-myviewboard) | Freemium | Editable PPT/Slides import, cross-platform, Immersive Reader | AI pen and advanced tools need a paid tier |
| [Microsoft Whiteboard](https://support.microsoft.com/en-US/whiteboard/welcome-to-copilot-in-whiteboard) | Free + Copilot licence | Teams integration, AI suggest/categorise/summarise | Business-only; AI needs a Microsoft 365 Copilot licence |
| [OpenBoard](https://openboard.ch/en) | Open source (GPL-3.0) | Free classroom board, web widgets, dual screen | Dated UI, no live collaboration or AI |
| [Xournal++](https://github.com/xournalpp/xournalpp) | Open source | Pressure-sensitive ink, PDF annotation, LaTeX | Desktop note-taking, not a classroom tool |
| [Excalidraw](https://github.com/excalidraw/excalidraw) / [WBO](https://github.com/lovasoa/whitebophir) | Open source | Live collaboration in the browser, self-hosting | No teaching tools, assessment or panel optimisation |

Sources: vendor pages linked above, researched 20 Dec 2026.

## Core features (market parity)

These are the features buyers expect from any smart board app. BoardX needs all of them to be shortlisted, but they won’t win the sale on their own.

| Category | Features | Phase |
| --- | --- | --- |
| Ink and canvas | Infinite canvas with pages, pens, highlighter, shapes, text, tables; palm and gesture erase; pen vs finger auto-detect; pressure ink; undo/redo; shape and handwriting recognition | MVP |
| Lesson building | Import PPT, PDF, Google Slides, Word and images as editable objects; open SMART .notebook, .iwb and ActivInspire flipcharts; templates; resource library; image/video/YouTube search | MVP |
| Annotation overlay | Draw over any app, video, browser or HDMI input; capture to board; screen shade, spotlight, magnifier, reveal | MVP |
| Classroom engagement | Timer, stopwatch, spinner, dice, random name picker, group maker, noise meter, rewards | MVP |
| Accessibility | Text-to-speech, immersive reader, high contrast, large-UI mode, screen-reader support | MVP |
| Assessment | Quizzes (MCQ, true/false, fill-in), polls, exit tickets, live results, reports | v1 |
| Collaboration and casting | Students join by QR or code; live co-editing; group workspaces; wireless casting from phones and laptops; split screen | v1 |
| Recording and sharing | Record lesson with audio, export PDF/image/video, share link, cloud save | v1 |
| STEM tools | Ruler, protractor, compass, graph paper, function grapher, LaTeX equations, periodic table, unit converter | v1 |
| Business tools | Sticky notes, frameworks (SWOT, kanban, journey map), voting, Zoom/Teams/Meet, meeting notes export | v1 |
| Integrations | Google Classroom, Drive, OneDrive, Dropbox, Microsoft Teams; Google/Microsoft/Apple sign-in; LMS (Moodle, Canvas) | v1 |
| Admin | Panel fleet management, user licences, usage analytics, data-residency options, SSO | v2 |

## USP features (what competitors don’t offer)

BoardX’s edge comes from three headline USPs: **an AI co-teacher that works on ink**, **engagement without student devices**, and **one app on every screen, in Indian languages**. The other features below support these three.

### 1. AI co-teacher

| Feature | What it does | Why it’s different |
| --- | --- | --- |
| Lesson from anything | Type a topic, or snap a photo of a textbook page or upload a PDF. BoardX builds a 20–40 minute interactive lesson (pages, activities, quiz) mapped to the CBSE, ICSE or state-board syllabus | Competitors import files but don’t build the lesson; none map to Indian syllabi |
| Ink intelligence | Recognises handwritten maths and checks each step; turns a rough sketch into a clean diagram; turns handwritten numbers into a graph; reads handwriting in English and Indian languages | Current AI (e.g. Copilot in Whiteboard) works only on typed sticky notes |
| Live understanding check | One tap creates 3–5 questions from what’s on the board right now, then shows the class’s results | Quizzes elsewhere must be prepared ahead of time |
| Voice control | “Next page”, “start a 5-minute timer”, “show the map of India” — in English and Hindi, hands-free while writing | Not offered by any major tool |
| Doubt solver | Students scan a QR code and ask doubts from their phones; AI groups similar doubts so the teacher answers once | Polls exist, but doubt grouping doesn’t |

### 2. Engagement without student devices

| Feature | What it does | Why it’s different |
| --- | --- | --- |
| Answer cards | Each student holds a printed QR card; rotating it picks A/B/C/D. The panel or the teacher’s phone camera scans the whole class in seconds | Built for 40–60-student classes with no tablets; competitors assume 1:1 devices |
| Multi-player board zones | Splits the board into 2–4 zones, each with its own tools, so teams race on the same question | Split screen exists, but not as a competitive game mode |
| Class progress | House points, streaks and a class leaderboard that carry across lessons | Rewards elsewhere reset each lesson |

### 3. One app everywhere, India-first

| Feature | What it does | Why it’s different |
| --- | --- | --- |
| Hardware-agnostic | One licence runs on any brand’s panel (Android/EDLA), Windows OPS, Mac, ChromeOS and web; opens SMART, Promethean, IWB and PPT files | Vendors optimise for their own panels |
| 22 Indian languages | UI, handwriting recognition, transliteration keyboards and a side-by-side bilingual mode (English + regional) | Big global suites support few Indian languages |
| Offline-first | Full app works without internet; syncs when back online; low-bandwidth mode for remote joiners | Cloud-first tools degrade badly on weak connections |

### 4. Lessons that last beyond class

| Feature | What it does | Why it’s different |
| --- | --- | --- |
| Lesson replay | Every session saves automatically as stroke-by-stroke playback with audio. At the end of class a QR code or WhatsApp link shares it with students and parents | Recording elsewhere is manual and exports flat video |
| Searchable lessons | Search across all past boards and recordings (“where did I explain Newton’s second law?”) using handwriting OCR and speech transcripts | Not offered |
| Meeting to action items | In business mode, AI captures decisions and owners and sends them to email, Slack, Teams or Jira | Copilot summarises notes but doesn’t assign or send tasks |

### 5. Ease of use as a feature

| Feature | What it does | Why it’s different |
| --- | --- | --- |
| Phone as remote | The teacher’s phone changes pages, shows private notes and answers, and pushes photos to the board | Presenter views are desktop-only or missing |
| Adaptive toolbar | The toolbar learns your favourite tools and shows tools that fit the current context (e.g. graph tools when you draw axes) | Toolbars elsewhere are fixed and crowded |
| 60-second onboarding | First launch: pick a mode, pick a language, try three guided gestures. Done | Competitors rely on long training courses |

## Ease-of-use principles

The test: a teacher who has never seen BoardX writes, erases, adds a page and runs a timer within 5 minutes, without training.

1. **Pick up and write.** Opening the app shows a blank board with the pen ready. No login, no file dialog. The pen writes, a finger moves things, a palm erases, and there are no modes to switch.
2. **Tools come to you.** A small floating toolbar can be dragged anywhere and minimized, so short teachers and young students can reach everything; it starts as one row at the top centre with the settings panel on the left (product decision, 2026-12-24) and stays where it is put (following the hand is an option in More, off by default — product decision, 2026-12-24). Nothing sits only at the top of a 75" or 86" panel.
3. **Show less by default.** Each mode shows 6–8 tools. Everything else sits behind one “More” button and a search box (“type ‘timer’”).
4. **Every action can be undone.** Undo works across pages, and deleted pages can be recovered. Teachers stop being afraid of breaking things.
5. **Big targets, clear feedback.** Buttons are at least 48 px, gestures have animations, and the board shows what it recognised (e.g. “Shape: triangle”).
6. **Same everywhere.** The same layout works on the panel, the laptop and the phone. A lesson made at home opens on the board exactly as it was built.
7. **Interactive by default.** Any object can become an activity: tap a picture and choose “make it a drag-and-drop” or “hide behind a reveal card”. No separate activity builder to learn.
8. **Built for the room.** High-contrast themes for sunny classrooms, readable from the back bench, and works with a USB keyboard and mouse as well as touch.

**Gestures**

| Gesture | Action |
| --- | --- |
| Pen | Write |
| One finger | Select or move |
| Two fingers | Pan or zoom |
| Palm or fist | Erase |
| Long press | Context menu |
| Three-finger swipe | Next or previous page |
| Double-tap with pen | Toggle pen and highlighter |

## Roadmap

Release a usable, fast board first so it can win OEM and school pilots. Add engagement and AI only after the basics are proven in real classrooms.

*Diagram: Ship a usable board in 6 months, then add engagement, AI and scale (roadmap · 3 phases, 2 gates)*

MVP · Months 0–6 · core board · Ink and infinite canvas · PPT and PDF import · Annotation overlay · Timer, spinner, picker · 5 Indian languages · Offline-first · Android panel + Windows\
v1 · Months 6–12 · engagement · AI lesson builder · Quizzes + answer cards · Students join by QR · Lesson replay + share · STEM and LaTeX tools · Business mode · Web and iPad apps\
v2 · Months 12–18 · AI and scale · Ink intelligence AI · Voice control · Searchable lessons · Meeting to action items · All 22 languages · Admin console + LMS · OEM white-label\
Gate 1 · 50 pilot classrooms, · ink latency under 30 ms\
Gate 2 · 500 paying teachers, · 1 OEM partner signed

The team moves to the next phase only when a gate is passed. Gate 1 proves the board is fast and simple enough for daily teaching. Gate 2 proves people will pay for it.

## Architecture and tech stack

Build one shared core in TypeScript and reuse it in every client. That’s what makes “same everywhere” and “works offline” possible.

*Diagram: Every client shares one offline-first core that syncs to the cloud (architecture · 4 layers)*

Clients · Android panel · native ink layer · Windows / Mac · Tauri desktop app · Web (PWA) · React + canvas · Student phone · joins by QR · Phone remote · controls board\
syncs when online\
Shared core (inside every client, works offline) · Canvas engine · tldraw or Excalidraw base, · low-latency ink layer · Local-first store · Yjs CRDT document, · merges edits without conflict · On-device AI · handwriting OCR, shapes, · ONNX / TFLite models\
Cloud services (hosted in India) · Realtime sync · WebSocket + Yjs · rooms, QR join · Content service · PPT, PDF, notebook · import, templates · AI service · LLM lessons, quizzes, · meeting summaries · Media + replay · recordings, transcripts, · lesson search · Accounts, SSO, licences, admin console, usage analytics\
Integrations · Google Classroom · Google Drive · Microsoft 365 · Teams · Zoom · Moodle · WhatsApp share

The core (highlighted) runs on the device, so writing and recognition don’t need the internet. The cloud only handles sync, heavy AI and storage.

| Layer | Suggested stack |
| --- | --- |
| Canvas | tldraw SDK (needs a commercial licence) or Excalidraw/Quickdraw (MIT), plus a native Android ink layer for low latency |
| Clients | React + TypeScript web app; Tauri for Windows/Mac; Android wrapper (Kotlin + WebView) with native ink |
| Sync | Yjs CRDT with y-websocket or Hocuspocus; IndexedDB/SQLite for offline storage |
| On-device AI | ONNX Runtime or TensorFlow Lite for handwriting and shape recognition |
| Cloud AI | Hosted LLM API with prompt caching; speech-to-text for transcripts and voice commands |
| Backend | Node.js or Go services, PostgreSQL, object storage, hosted in India |

## Business model and pricing

Use a freemium model so teachers adopt it first, sell to schools and companies, and add OEM deals with panel makers. All prices below are first guesses to test with customers.

| Plan | Who | Includes | Indicative price |
| --- | --- | --- | --- |
| Free | Individual teachers, students | Full ink and canvas, engagement tools, 3 cloud boards, basic import | ₹0 |
| Pro | Teachers, coaching faculty, freelancers | Unlimited boards, lesson replay, STEM tools, 100 AI actions/month | ₹199–299 per month |
| School / Institute | Schools, coaching chains | All Pro features for every teacher, answer cards, assessment reports, admin console, LMS | ₹300–600 per panel per year |
| Business | Companies | Meeting tools, SSO, Teams/Zoom, AI meeting capture, data controls | ₹400–800 per user per month |
| OEM licence | Panel makers (Indian IFP brands without strong software) | White-labelled BoardX preinstalled | Per-unit royalty |

**Go-to-market:** start with OEM deals with Indian panel brands, since they need software that matches SMART and Promethean. At the same time, give teachers the free app through YouTube and WhatsApp teacher communities. Use school pilots to prove learning results before district-level deals.

## Risks and next steps

**Risks**

| Risk | Mitigation |
| --- | --- |
| Ink lag on low-cost Android panels | Native rendering on Android; set a performance target of under 30 ms ink latency on a ₹60k panel and test it before launch |
| AI costs eat into margins | Run handwriting OCR and simple recognition on the device; cache lesson generation; cap AI use per plan |
| Competitor file formats are hard to import | Start with PPT, PDF and IWB; reverse-engineer .notebook and flipcharts later |
| Student data privacy (DPDP Act 2023) | Host data in India, get parental consent, collect as little data as possible, no ads |
| tldraw licence cost | Budget for a commercial tldraw licence, or build on MIT-licensed Excalidraw or Quickdraw |
| Feature bloat hurts ease of use | Each mode shows at most 8 default tools; run a usability test with 10 teachers every release |

**Next steps**

- [ ] Interview 15 teachers, 5 coaching faculty and 5 business users to validate the three headline USPs
- [ ] Choose a canvas engine (tldraw vs Excalidraw vs custom) by building a 2-week ink-latency prototype on a real Android panel
- [ ] Design clickable mockups of the board screen and floating toolbar
- [ ] Contact 2–3 Indian panel makers about an OEM pilot
- [ ] Write the MVP feature spec and estimate the team (about 6–8 engineers for MVP)

## Autonomous build plan for Claude Code

Claude Code builds BoardX by working through the task backlog below on its own. It picks the next open task, builds and tests it, ticks it off in this file, commits, and moves to the next, until every task is done. Progress lives in the checkboxes, so if a session stops, the same start prompt picks up where it left off.

### Setup (once)

1. Install Node.js 20+, Git and Claude Code. Android Studio is needed from task T18.
2. Create a folder `boardx`, run `git init`, and save this doc’s Markdown export as `docs/SPEC.md`.
3. Run `claude` in the folder and paste the start prompt. To resume later, paste it again.

### Start prompt

```
Read docs/SPEC.md completely. Then follow the "Agent loop" in the section
"Autonomous build plan for Claude Code" exactly. Start now and keep working
through the task backlog until every task is [x] or [!], or a stop rule applies.
```

### Agent loop

Repeat these steps:

1. **Pick.** In the task backlog, find the first task marked `[ ]` whose dependencies are all `[x]`. If none is left, go to step 8.
2. **Plan.** Re-read the spec sections the task names. Write a short plan (files, approach, tests) into `docs/PROGRESS.md` under the task ID.
3. **Build.** Implement only that task. Follow `CLAUDE.md` and the “Ease-of-use principles”.
4. **Test.** Add or update automated tests. Run lint, typecheck and all tests. Fix until they pass.
5. **Check.** Confirm every “Done when” point of the task and the definition of done below. If something fails, go back to step 3.
6. **Record.** Change the task’s `[ ]` to `[x]` in `docs/SPEC.md`. In `docs/PROGRESS.md`, add what was built, how to test it by hand, and any follow-ups.
7. **Commit.** Commit with the message `T<ID>: <task title>`, then return to step 1.
8. **Finish.** When no task can be picked, write a summary in `docs/PROGRESS.md`: what’s done, which tasks are `[!]` and why, and the decisions needed from the product owner.

**Stop rules.** Never stop to ask questions mid-loop. Instead:

- If a task needs a paid service, an API key, a licence or a product decision, mark it `[!]`. Write the question in `docs/PROGRESS.md` and move on to the next task that can be picked.
- If a task still fails after 3 serious attempts, mark it `[!]` with the error and what was tried, then move on.
- Never delete or weaken a test to make it pass. Never mark a task `[x]` that doesn’t meet its “Done when”.
- If the context window runs low, finish the current step, commit, record the state in `docs/PROGRESS.md`, and end. The start prompt resumes from the checkboxes.

**Definition of done (every task)**

- Lint, typecheck and all tests pass; new logic has tests
- Works offline and with touch, pen and mouse
- Touch targets at least 48 px; each mode shows at most 8 default tools
- Text appears in the UI only through the i18n system (from T13 on)
- Manual test steps written in `docs/PROGRESS.md`

**Status key:** `[ ]` to do · `[x]` done · `[!]` blocked (reason in `docs/PROGRESS.md`)

### Task backlog: MVP

- [x] **T01 Project scaffold and CLAUDE.md.** Depends on: none
  - Build: React + TypeScript + Vite PWA, ESLint, Prettier, Vitest, Playwright. `CLAUDE.md` summarising the product, the modes, the ease-of-use principles, the stack and the loop rules. Folders: `src/canvas`, `src/storage`, `src/tools`, `src/ui`, `src/i18n`, `server/`.
  - Done when: `npm run dev`, `npm test` and `npm run lint` all work; `CLAUDE.md` exists.
- [x] **T02 Canvas engine.** Depends on: T01
  - Build: a `CanvasEngine` interface and an Excalidraw (MIT) adapter behind it, so the engine can be swapped. Full-screen board, pen ready on open, no login.
  - Done when: you can draw on open; no app code outside `src/canvas` imports Excalidraw.
- [x] **T03 Local-first storage.** Depends on: T02
  - Build: Yjs document with IndexedDB persistence and auto-save.
  - Done when: drawings survive a reload and work with the network off.
- [x] **T04 Pages.** Depends on: T03
  - Build: add, delete, duplicate and reorder pages; page strip with thumbnails.
  - Done when: 50 pages stay smooth to switch between.
- [x] **T05 Floating toolbar.** Depends on: T02
  - Build: toolbar that follows the hand, with pen, highlighter, eraser, shapes, text, select, undo/redo and More (with tool search). Spec: “Ease-of-use principles” 2–3.
  - Done when: every tool is reachable within 1 tap of the toolbar or 2 taps via More.
- [x] **T06 Gestures.** Depends on: T05
  - Build: everything in the gestures table (pen, finger, two fingers, palm, long press, three-finger swipe, pen double-tap).
  - Done when: each gesture has an automated or manual test.
- [x] **T07 Undo and recovery.** Depends on: T04
  - Build: undo/redo across pages; recover deleted pages.
  - Done when: 100 undo steps work and a deleted page can be restored.
- [x] **T08 Import PDF and images.** Depends on: T04
  - Build: drag-drop or pick files; each PDF page becomes a board page.
  - Done when: a 30-page PDF imports in under 10 seconds.
- [x] **T09 Import PowerPoint.** Depends on: T08
  - Build: .pptx slides become board pages, with text kept editable where possible.
  - Done when: a sample deck imports with readable text.
- [x] **T10 Annotation tools.** Depends on: T05
  - Build: screen shade, spotlight, magnifier, reveal card. Spec: “Core features” annotation row.
  - Done when: each tool works over imported content.
- [x] **T11 Classroom tools.** Depends on: T05
  - Build: timer, stopwatch, spinner, dice, random name picker, group maker.
  - Done when: class lists for the name picker are saved offline.
- [x] **T12 Modes and onboarding.** Depends on: T05
  - Build: School, College/Coaching and Business modes with different default toolbars. 60-second first-launch flow (pick mode, pick language, three guided gestures). Spec: “Target users and modes”.
  - Done when: switching modes changes the default tools.
- [x] **T13 Languages (first 5).** Depends on: T12
  - Build: i18n system with English, Hindi, Marathi, Tamil and Bengali; Indic fonts.
  - Done when: no hard-coded UI strings remain.
- [x] **T14 Accessibility.** Depends on: T12
  - Build: text-to-speech for selected text, high-contrast theme, large-UI mode, keyboard navigation.
  - Done when: axe checks pass on the main screen.
- [x] **T15 Export.** Depends on: T04
  - Build: export the board to PDF and PNG; save and open a `.boardx` file.
  - Done when: an exported file reopens identically.
- [x] **T16 Installable offline app.** Depends on: T03
  - Build: service worker and installable PWA.
  - Done when: the app installs and opens with no network.
- [x] **T17 Ink latency.** Depends on: T06
  - Build: test page that measures pen-down to pixel time; optimise the ink path.
  - Done when: results are logged; target under 30 ms (Gate 1).
- [!] **T18 Android and Windows packages.** Depends on: T16, T17
  - Build: Android app with Capacitor, Windows app with Tauri.
  - Done when: both build, and a test build runs on each.

### Task backlog: v1

- [x] **T19 Realtime sync and QR join.** Depends on: T03
  - Build: Node server with y-websocket; rooms; students join by QR code or short code.
  - Done when: two browsers edit the same board live and reconnect after going offline.
- [x] **T20 Phone remote.** Depends on: T19
  - Build: teacher’s phone changes pages, shows private notes and pushes photos to the board.
  - Done when: works on a phone browser.
- [x] **T21 Quizzes and polls.** Depends on: T19
  - Build: MCQ, true/false and fill-in questions; polls; live results; exit tickets; reports.
  - Done when: 40 simulated students can answer at once.
- [x] **T22 QR answer cards.** Depends on: T21
  - Build: printable cards; camera scan that reads A/B/C/D for the whole class. Spec: “USP features” section 2.
  - Done when: a test photo of 30 cards scans correctly.
- [x] **T23 Multi-player zones.** Depends on: T06
  - Build: split the board into 2–4 team zones, each with its own tools.
  - Done when: two people can write in different zones at the same time.
- [x] **T24 Lesson replay.** Depends on: T19
  - Build: record strokes and audio; stroke-by-stroke playback; share by link and QR.
  - Done when: a 10-minute lesson replays in sync.
- [x] **T25 STEM tools.** Depends on: T05
  - Build: ruler, protractor, compass, graph paper, function grapher, LaTeX equations.
  - Done when: each tool is in College/Coaching mode’s defaults or More.
- [x] **T26 Business mode tools.** Depends on: T12
  - Build: sticky notes, templates (SWOT, kanban, journey map), dot voting.
  - Done when: templates load from the Business mode start screen.
- [x] **T27 Class progress.** Depends on: T21
  - Build: house points, streaks and a leaderboard that carry across lessons.
  - Done when: points persist across sessions.
- [!] **T28 Cloud integrations.** Depends on: T15
  - Build: Google Drive, Google Classroom and OneDrive import/export.
  - Done when: a file round-trips to Drive. Needs API keys, so mark `[!]` if they’re missing.

### Task backlog: v2

- [!] **T29 AI service design.** Depends on: T19
  - Build: design doc in `docs/AI.md` covering APIs, prompts, provider choice, cost limits per plan (“Business model and pricing”) and privacy. Mark `[!]` for product owner approval once written.
  - Done when: the product owner approves it.
- [ ] **T30 AI lesson builder.** Depends on: T29
  - Build: topic, photo or PDF to an interactive lesson mapped to the syllabus. Spec: “USP features” section 1.
  - Done when: generates a 20-minute lesson in under 60 seconds.
- [ ] **T31 Live understanding check.** Depends on: T29, T21
  - Build: one tap turns the current board into 3–5 quiz questions.
  - Done when: the questions are relevant on 5 sample boards.
- [x] **T32 On-device handwriting and shapes.** Depends on: T06
  - Build: handwriting OCR and shape recognition with ONNX/TFLite, running offline.
  - Done when: works with the network off, in English and Hindi.
- [ ] **T33 Ink intelligence.** Depends on: T32, T29
  - Build: step-by-step checking of handwritten maths; rough sketch to clean diagram; handwritten numbers to graph.
  - Done when: 10 sample problems are checked correctly.
- [x] **T34 Voice control.** Depends on: T12
  - Build: English and Hindi voice commands (next page, timer, show map, etc.).
  - Done when: 10 commands work.
- [x] **T35 Searchable lessons.** Depends on: T24, T32
  - Build: search across boards and recordings using handwriting OCR and transcripts.
  - Done when: search finds a phrase spoken or written in a past lesson.
- [ ] **T36 Meeting to action items.** Depends on: T26, T29
  - Build: AI picks out decisions and owners and sends them to email or Slack.
  - Done when: a sample meeting produces correct action items.
- [ ] **T37 Doubt solver.** Depends on: T19, T29
  - Build: students send doubts by QR; AI groups similar ones for the teacher.
  - Done when: 30 sample doubts group sensibly.
- [x] **T38 All 22 Indian languages.** Depends on: T13
  - Build: remaining languages, transliteration keyboards, bilingual side-by-side mode.
  - Done when: every language has a complete string file.
- [x] **T39 Admin console.** Depends on: T19
  - Build: users, licences, SSO, panel fleet, usage analytics.
  - Done when: an admin can add a school and assign licences.
- [!] **T40 LMS integration.** Depends on: T39
  - Build: Moodle and Canvas (LTI) integration.
  - Done when: a lesson launches from a test Moodle course.
- [x] **T41 OEM white-label.** Depends on: T12
  - Build: brand theme (logo, colours, name) loaded from config.
  - Done when: two different brand builds produce from the same code.
