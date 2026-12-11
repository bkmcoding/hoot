# hoot
## Hoot

Hoot is a predictive household inventory tracker with a local demo mode. It learns each item’s restock rhythm from purchase history and surfaces the next likely restock date.

### Run the demo

```bash
npm install
npm run demo
```

The demo command starts the .NET API on `http://127.0.0.1:5002` and Vite. It uses PostgreSQL in Docker, or a local PostgreSQL already listening on port 5432. Press Ctrl+C to stop Vite and the backend this command started, plus any PostgreSQL container it started. An API or local PostgreSQL that was already running is left alone. Docker Desktop must be running if you need the container. Open the Vite URL, usually `http://localhost:5173`.

For separate control:

```bash
npm run backend:start   # PostgreSQL and the API
npm run dev             # Vite; reuses the managed API
npm run backend:status
npm run backend:logs
npm run backend:stop    # stops the API and PostgreSQL
```

`npm run backend:stop -- --keep-db` stops only the API. `npm run backend:restart` restarts only the API. The backend tool only stops an API that it started, and it leaves a local PostgreSQL alone.

### Current demo

- Ranked dashboard with a focused Restock Horizon Lane, queue search, and switchable **Spacious / Dense** density
- Dense view compacts the queue into one ledger and folds Steady rows behind an explicit count-and-show band, so a 38-staple household stays scannable
- Seven-day restock calendar with a two-column phone layout and an optional fourteen-day view
- Add item and log purchase flows
- Item detail page with a next-restock answer and likely window, a buying-rhythm ledger, confidence and spending detail, and inline purchase editing
- One-time checklist for irregular purchases
- Immersive Shopping run with aisle grouping, one-tap logging, compact trip detail, and a finish receipt
- Optional post-trip **Was Hoot right?** check, plus **Still have some** on an overdue Next up, both correcting an estimate without a purchase; item detail keeps an active correction for review and undo, with earlier checks kept for reference
- Two switchable local samples with reset: a six-staple starter household and a 44-item busy household

### Demo samples

The footer **Sample** select switches between two date-relative samples:

- **Starter household** — 6 tracked staples and 2 one-time needs. This is the default first-run sample.
- **Busy household** — 38 tracked staples and 6 one-time needs, with long purchase histories spread across every urgency zone. Use this one to judge density, scanning, and scrolling at household scale.

Switching replaces local data and clears the shopping-run session, so it asks for confirmation. **Reset demo** restores whichever sample is active. The active sample is mirrored on `document.body.dataset.sample` for tests and review tooling.

The dashboard density control is independent of the sample. **Spacious** is the default; **Dense** keeps every row’s name, status, date, and actions but folds Steady items behind a labelled band that always states their count and that they are still tracked. The choice persists locally and is mirrored on `document.body.dataset.density`.

### Live use

The samples and **Reset demo data** are for local review only. A live build starts with an empty household. It must not create sample members or items, push a local sample to the API, or insert the bundled product catalog. All household data comes from PostgreSQL through the API. `localStorage` is only an offline cache, and barcode lookups use Open Food Facts.

The current build is still the demo path.

### Quality and tooling

```bash
npm install
npm test                 # design tokens, sample invariants, prediction harness, and browser checks
npm run test:api         # sync test against a live API (set HOOT_API_TEST_URL)
npm run audit:lighthouse  # generate a local Lighthouse report in .quality/
```

The same gate runs in GitHub Actions on `main` and pull requests.

See `docs/tooling-roadmap.md` for the prioritized tooling and product direction notes. For the authoritative project-context map, start with `AGENTS.md`.

### Future features

- Barcode scanning and product lookup
- Prediction drift reporting across the full history
- Household sharing
- Price trends
- Smart reminders

See `PRODUCT.md` and `DESIGN.md` for the product and design context.
