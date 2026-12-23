# BoardX

A smart board app for classrooms, coaching and meetings. It runs in any browser, on interactive
panels, and as an Android or Windows app. It is offline-first: the board works with no network,
and only sync, sharing and integrations need a server.

- Product spec: [docs/SPEC.md](docs/SPEC.md)
- Build log and decisions: [docs/PROGRESS.md](docs/PROGRESS.md)
- Rules for contributors (and Claude Code): [CLAUDE.md](CLAUDE.md)

## Requirements

- **Node.js 22.18 or newer** (developed on Node 26). The server and the build scripts run
  TypeScript directly with Node's built-in type stripping, so older versions won't work.
- npm (comes with Node).
- For end-to-end tests: Playwright's Chromium (installed in step 2 below).
- Optional, only for the native apps:
  - Android: JDK 21 and the Android SDK (Android Studio is the easiest way to get both).
  - Windows: a Windows 10/11 machine with Rust and the
    [Tauri prerequisites](https://tauri.app/start/prerequisites/).

## Get started

```sh
# 1. Install dependencies (also copies the canvas fonts and handwriting data into public/)
npm install

# 2. Install the browser for end-to-end tests (once per machine)
npx playwright install chromium

# 3. Start the app
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). The board opens blank with the pen
ready: no login.

For live classroom features (joining by QR code, phone remote, quizzes, shared lessons, admin
console), also start the sync server in a second terminal:

```sh
npm run server        # ws://localhost:1234
```

The app finds the server on port 1234 of the host it was opened from, so phones on the same
network can join. To try that, run `npm run dev -- --host` and open the app by your computer's
network address.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck and production build into `dist/` (installable, works offline) |
| `npm run preview` | Serve the production build |
| `npm run server` | Realtime sync server (rooms, lessons, admin API, LMS launches) |
| `npm test` | Unit and server tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright; starts its own servers) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc -b`; use this, not `tsc --noEmit`) |
| `npm run format` | Prettier |
| `npm run build:brands` | Build every brand in `brands/` and check each build |
| `npm run android:build` | Debug APK (Capacitor) |
| `npm run android:run` | Build and run on a connected device or emulator |
| `npm run windows:build` | Windows installers, `.msi` and `.exe` (Tauri; run on Windows) |

Before committing, run `npm run lint && npm run typecheck && npm test && npm run test:e2e`.

### End-to-end tests

`npm run test:e2e` starts three servers itself: the sync server (port 1234), the dev server (5199)
and a production build with preview (5200). Existing servers on those ports are reused, so stop a
stale preview first if a test sees old code:

```sh
pkill -f "vite preview --port 5200"
```

## Configuration

Everything works with no configuration. These environment variables change the defaults.

**Build time (the app)**

| Variable | Default | Use |
| --- | --- | --- |
| `VITE_SYNC_URL` | `ws://<app host>:1234` | Sync server address, e.g. `wss://board.example.com/sync` |
| `BRAND` | `boardx` | Which folder in `brands/` to build (see White-label builds) |

**Sync server**

| Variable | Default | Use |
| --- | --- | --- |
| `PORT` / `HOST` | `1234` / all interfaces | Where the server listens |
| `LESSON_DIR` | system temp folder | Where shared lessons are stored |
| `ADMIN_DIR` | system temp folder | Admin console data (schools, licences, panels) |
| `ADMIN_SETUP_CODE` | random, printed at start | Code for creating the first admin account |
| `LTI_CONFIG` | off | JSON file that turns on Moodle and Canvas launches |

The defaults keep data in the temp folder, which the OS may clear. On a real server, set
`LESSON_DIR` and `ADMIN_DIR` to lasting folders.

### Admin console

Start the server and note the setup code it prints. Then open the app with `?admin`
(http://localhost:5173/?admin) and create the owner account with that code. From there you can add
schools, licences, teachers and panels.

### Moodle and Canvas (LTI 1.3)

Set `LTI_CONFIG` to a JSON file that lists the registered platforms. The format, and the steps for
registering BoardX as an external tool in Moodle and Canvas, are in
[docs/PROGRESS.md › T40](docs/PROGRESS.md#t40-lms-integration).

## White-label builds

Each brand is a folder in `brands/` with `brand.json` (name, colours, app ID) and its icons.
`brands/boardx` is the default, and `brands/demo` is an example of a partner brand.

```sh
BRAND=demo npm run dev            # try a brand
BRAND=demo npm run build          # build it
npm run build:brands              # build and check all brands into dist-brands/
```

To add a brand:

1. Copy `brands/demo` to `brands/<name>`.
2. Edit `brand.json` and `icon.svg`.
3. Make the PNG icons with `node scripts/make-icons.mjs <name>`.

The build stops with a clear message if a field is missing or a colour is too hard to read.

## Native apps

- **Android:** `npm run android:build` writes the APK to
  `android/app/build/outputs/apk/debug/app-debug.apk`.
  - If Gradle can't download Java over IPv6, set
    `JAVA_TOOL_OPTIONS="-Djava.net.preferIPv4Stack=true"`.
- **Windows:** on Windows, run `npm ci && npm run windows:build`.
  - `.github/workflows/native.yml` builds both apps in CI, when run manually or on `v*` tags.
  - Release builds need signing: an Android keystore, and a Windows code-signing certificate.

## Project layout

```
src/
  canvas/     Drawing engine (Excalidraw behind the CanvasEngine interface; the only place
              that may import @excalidraw/*)
  storage/    Board data (Yjs, saved in IndexedDB) and settings
  tools/      Classroom, STEM and business tools, export, search, voice
  ui/         App shell, floating toolbar, dialogs
  i18n/       Translations: English and 22 Indian languages, transliteration
  board/      Pages and the board session (undo across pages)
  sync/ remote/ replay/ admin/   Live rooms, phone remote, lesson replay, admin console
  platform/ pwa/   Native app detection, install and offline updates
server/       Node sync server (WebSocket rooms, lessons, admin API, LTI)
e2e/          Playwright tests
brands/       White-label brands (name, colours, icons)
scripts/      Build helpers (asset copying, icons, brands, locale checks)
android/      Capacitor Android project
src-tauri/    Tauri Windows project
docs/         Spec, build log, AI design
```

## Contributing

- UI text goes through i18n only: add the key to `src/i18n/locales/en.ts` and every other locale
  file. Check a language with `node scripts/check-locale.mjs <code>`.
- Touch targets are at least 48 px. Handle touch, pen and mouse with Pointer Events.
- No feature may need the network, except features that are online by nature (sync, cloud AI,
  integrations).
- New logic gets tests next to the code (`*.test.ts(x)`). Never weaken a test to make it pass.

See [CLAUDE.md](CLAUDE.md) for the full rules.
