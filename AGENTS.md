# Hoot — Agent Guide

Hoot is a predictive household inventory app built with a React + TypeScript + Vite frontend (`frontend/`) and an ASP.NET Core API (`backend/`) that stores state in PostgreSQL. The prediction and product lookup services stay pure; the API is the primary store and `localStorage` is the offline fallback.

## Authoritative Documentation

Read these three files before making changes:

1. `PRODUCT.md` — product scope, phone vs. desktop IA, Simple/Advanced disclosure, `PredictionProvider` & `ProductLookupService` contracts.
2. `DESIGN.md` — Warm Ledger + Sage Accent Ladder tokens, IBM Plex Sans typography, 3-step radii, anti-AI-UI bans, breakpoints, accessibility floor.
3. `AGENTS.md` — repository layout, commands, architecture boundaries, and change discipline.

> **STRICT RULE:** **NEVER read, search, cite, or reference anything inside `docs/archive/`.** That directory holds historical coursework artifacts unrelated to the current application.

## Repository Layout

- `frontend/` — React + TypeScript + Vite application (`src/domain/`, `src/state/`, `src/components/`, `src/views/`, `src/styles/`, `public/`).
- `tests/` — Vitest unit tests (`tests/unit/`) and Playwright + `@axe-core/playwright` browser quality tests (`tests/quality/`).
- `tools/` — Build/serving and verification utilities (`tools/design-token-lint.mjs`, `tools/serve-frontend.mjs`, `tools/backend.mjs`, `tools/demo.mjs`).
- `backend/`, `backend.tests/` — ASP.NET Core API and test projects. Leave untouched unless explicitly tasked with backend wiring.
- `docs/archive/` — Off-limits coursework archive. Do not read or reference.

## Commands

- `npm run dev` — start the .NET API on `http://127.0.0.1:5002`, wait for it, then start the Vite development server for `frontend/`. If Vite is already running for this project, it reuses that server and prints its URL. It reuses an API started by `npm run backend:start`.
- `npm run demo` — start PostgreSQL, the API, and Vite; stop what it started on exit.
- `npm run backend:start` / `backend:stop` / `backend:restart` / `backend:status` / `backend:logs` — manage PostgreSQL and the API for demos. `backend:stop -- --keep-db` leaves PostgreSQL running.
- `npm run build` — build production bundle into `frontend/dist/`.
- `npm run lint:design` — verify Warm Ledger token discipline and CSS rules.
- `npm test` — full verification gate (design token lint, unit tests, production build, and Playwright accessibility/overflow/flow suite).
- `npm run test:api` — client sync test against a live API. Set `HOOT_API_TEST_URL` and point the API at a test database.

## Architecture Boundaries

- **Prediction (`PredictionProvider`):** Pure TypeScript module (`frontend/src/domain/prediction.ts`) decoupled from UI and storage so a backend ML model can replace it without view changes.
- **Product & Nutrition (`ProductLookupService`):** Typed lookup service (`frontend/src/domain/productLookup.ts`) backed by local sample records, ready for live camera scanning and Open Food Facts API integration.
- **Persistence:** API-first sync (`frontend/src/state/syncClient.ts`) to `http://127.0.0.1:5002` by default, with a versioned `localStorage` adapter (`frontend/src/state/storage.ts`) as the offline fallback. A page can set `window.HOOT_OFFLINE = true` to stay local; browser tests use this.

## Change Control & Git Rules

1. Update `PRODUCT.md` or `DESIGN.md` first when introducing durable behavioral, token, or component rules.
2. Keep domain math and lookup services pure and unit-tested before wiring views.
3. Verify zero horizontal overflow, WCAG 2.1 AA contrast, and expected flows across `320px`, `390px`, `980px`, and `1440px`.
4. **Commit attribution:** Commits are authored by the repository owner only. Never add `Co-authored-by`, `Generated with`, or any AI/bot trailer or signature to commit messages.
