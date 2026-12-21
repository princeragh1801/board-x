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
