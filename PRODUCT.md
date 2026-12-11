# Hoot — Product Specification

Hoot tracks household items, predicts when you will need to buy them again, and clears them smoothly during a shopping run.

## Core Principles

- **One connected flow:** Everyday actions take one tap; deeper controls stay tucked away until needed.
- **Phone-first speed, desktop depth:** Phones prioritize checking what is due, quick logging, and effortless in-store runs. Desktop provides a seated workbench for multi-week planning, pattern tuning, and product/nutrition inspection.
- **Honest predictions, zero nag:** Estimates adapt from real purchase history and soft snooze/skip signals without interrupting checkout with questionnaires.
- **Nutrition as household fit, not calorie diaries:** Product profiles inform pack-size consumption math, ingredient quality, and allergen/dietary fit rather than daily meal logging.

## Cross-Device Information Architecture

### Phone (`< 768px` — Primary On-the-Go Experience)

Header displays the Hoot mark/wordmark and a fast primary trigger (`+ Add` / barcode quick-intake), paired with a 4-destination bottom tab bar:

1. **Today:** Urgency-ordered action stream (*Overdue*, *Due Soon*, plus a quiet collapsed/searchable *On Track* section). Supports 1-tap purchase logging and quick snooze/deferral with Undo. Selecting an item pushes a focused Mobile Item Detail view showing the rhythm summary, purchase history, prediction tuning (when Advanced Mode is enabled), and Product & Nutrition details.
2. **Shop:** Staged in-cart Shopping Run grouped by store aisle/category. Checking an item moves it into a reversible in-cart state (defaulting to standard pack quantity and last known price, editable inline without blocking modals) persisted across reloads in `localStorage`. Supports per-trip skip or pull-in. **Finish trip** commits all in-cart items as purchases together and shows a clean summary receipt; **Discard run** clears the session.
3. **Pantry:** Full household item catalog with instant search, category filter, one-off needs, and barcode/manual intake. When an entered or scanned barcode matches an existing Pantry item, the intake sheet prevents duplicates by offering **Quick-log purchase** or **Open item / Add to Shop**. Subtle conflict flags highlight household dietary or allergen mismatches.
4. **Settings:** Household Profile, Dietary & Allergen Flags, Prediction Defaults, Data/Demo Reset, and an **Advanced Mode** toggle.

### Desktop (`>= 768px` — Seated Workbench)

Left navigation rail (`Today`, `Shop`, `Pantry`, `Planning`, `Settings`) on the `#f5efe3` cream ground.

- **Persistent Split Inspector (`Today` & `Pantry`):** Selecting an item keeps the list anchored on the left and opens a right-hand inspector with two sub-tabs:
  - **Rhythm & Prediction:** Horizontal rhythm interval track, predicted restock window and confidence band, household-adjusted burn rate, explicit prediction correction, per-purchase outlier flags, per-item cadence overrides, and editable purchase history.
  - **Product & Nutrition:** UPC/barcode metadata, brand, pack size/servings (feeding consumption math), **Nutri-Score / NOVA** grade badges, key macros/ingredients summary, and automatic household allergen/dietary conflict flags.
- **Planning (Desktop-native):** Combines a read-only multi-week restock forecast (clustered by week/store cadence) with optional lightweight trip batching that stages named upcoming trips directly into `Shop`.
- **Settings:** Multi-section view with clean inline controls for Household Profile, Prediction & Pattern Controls, Dietary & Allergen Rules, Database & Sync, and Data Management.

## Progressive Disclosure: Simple vs. Advanced Mode

- **Simple (always visible):** Household size (adults, children), default shopping cadence / lead-time buffer (`0–4` days before predicted run-out), per-item pause/away mode, and household dietary/allergen flags.
- **Advanced Mode (explicit toggle in mobile Settings; dedicated section on desktop & item detail):**
  - Recency weighting (fast adaptation vs. long-term stability)
  - Seasonality sensitivity toggle
  - Confidence/buffer strictness
  - Per-item `scalesWithHousehold` toggle (shared staples scale; fixed items such as pet or personal supplies do not)
  - Per-item custom cycle lock and per-purchase `isOutlier` exclusion

## ML-Ready Prediction Boundary (`PredictionProvider`)

Prediction math lives behind a pure TypeScript `PredictionProvider` contract accepting `(item, purchaseHistory, householdConfig, referenceDate)` and returning `{ predictedDate, windowStart, windowEnd, daysRemaining, confidence, status, modelBasis, intervals }`:

- **Cold start (`< 3` purchases):** Uses the item baseline threshold scaled by household size (`adults + 0.5 * children`, guarded to `1` when total is `0`) when `scalesWithHousehold` is enabled, adjusted by pack quantity.
- **Learned history (`>= 3` purchases):** Computes time-decayed weighted inter-purchase intervals (configurable recency bias) normalized by `quantity / packSize` when units match, derives `windowStart`–`windowEnd` from interval spread, excludes `isOutlier` purchases, and supports seasonal weighting hooks.
- **Soft deferral signals:** Snoozing an item on `Today` or skipping an overdue item in `Shop` passes a `snoozedUntil` deferral signal with Undo without corrupting purchase history.
- **Swap-ready contract:** Designed so a future backend Survival Analysis (AFT) or LightGBM endpoint can fulfill the exact same interface without UI changes.

## Barcode & Nutrition Extension (`ProductLookupService`)

Items carry an optional `productProfile` (`barcode`, `brand`, `packSize`, and `nutrition` with `nutriScore`, `novaGroup`, `allergens`, `ingredientsSummary`, and per-serving nutritional fields). A typed `ProductLookupService` ships with realistic local Open Food Facts-shaped records for offline use and testing, ready to swap in live camera scanning and external API lookup without UI rewrites.

The lookup catalog is API-first. `GET /api/products/{barcode}` reads the `Products` table in PostgreSQL, and on a miss it queries Open Food Facts and saves the result there (`source` is `seed` for the bundled samples and `open-food-facts` for saved live lookups). Rows with `HouseholdId = Guid.Empty` form the shared catalog that every household reads; a row with a household id is private to that household. Lookups and lists show private rows first, then shared rows. An edit saves a private copy, so one household's fix never changes the shared catalog, and it refreshes the `productProfile` copy only on that household's items. The Product & Nutrition tab of the Item Inspector edits a stored row (name, brand, pack size, Nutri-Score, NOVA, per-serving figures, allergens, ingredients) through `PUT /api/products/{barcode}`; saving also refreshes the `productProfile` copy on every live item in that household that uses that barcode, so allergen and nutrition data does not go stale. Editing needs the API, because the bundled sample catalog is read-only. `GET /api/products` returns the stored summaries for the barcode quick-pick chips. The app starts by seeding the bundled sample catalog, inserting only barcodes that are not already stored. A typed or scanned barcode must pass the GS1 check digit before the API asks Open Food Facts, so a mistyped digit never creates a catalog row; a row already stored in `Products` is served as it is. Every bundled sample barcode passes that rule. The bundled TypeScript sample catalog (`SAMPLE_PRODUCT_CATALOG`) stays as the offline fallback when the API is unreachable or `window.HOOT_OFFLINE` is set.

## Persistence & Sync

- **API-first:** A normal open reads and writes the active household through the ASP.NET Core API at `http://127.0.0.1:5002` by default (`GET /api/state`, `PUT /api/state`). Every request carries `X-Household-Id`, and the API writes PostgreSQL in one transaction.
- **Offline fallback:** `localStorage` keeps a versioned copy of the state. If the API is down, the app opens from that copy and still accepts edits. When the API returns, the next change pushes the local state.
- **Visible status:** Settings shows the API URL, a Sync now button, and `Synced` / `Offline (local)`. The URL can be overridden with `window.HOOT_API_BASE` or in the Settings field.
- **Conflict guard:** Each household state carries a revision. A write names the revision it started from, so the API returns `409` with the current copy if a newer write landed first. The app merges changes to different items and settings. If both sides changed the same field, Settings shows **Use server copy** and **Keep this device**; the second replaces the server copy. When a conflict starts, a toast tells the user to open Settings and choose a copy to keep.

## Demo and Live Data

The sample households, the demo reset control, and the bundled product catalog are for local review only.

- **Demo:** the first open loads the starter sample when no local state exists, and Settings can reset it. The API seeds the bundled product catalog for offline barcode picks.
- **Live:** starts with an empty household. It must not create sample members or items, must not push a local sample to the API, and must not insert the bundled product catalog. All household data comes from PostgreSQL through the API.
- **Local copy:** `localStorage` is only an offline cache of real server data. It is never a source of demo data in live use.
- **Barcode lookup:** a live miss goes to Open Food Facts and is saved as a real product row.

The current build is a demo and still takes the sample path. A live build must disable these demo paths. That needs a live flag and an empty first-run state.

## Out of Scope for Current Phase

- Multi-user authentication and hosted deployment.
- Server-hosted ML training pipelines, live camera hardware barcode scanning, live external nutrition scraping, and daily calorie/meal-diary tracking.
