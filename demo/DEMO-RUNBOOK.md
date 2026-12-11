# Hoot demo runbook

The tour runs about 2:10. The exact length is in `demo/evidence/video.json`. The video is one pass through the app, recorded against PostgreSQL 16. The React app calls the .NET API at `http://127.0.0.1:5002` by default. The API writes to the `hoot` database in the `hoot-postgres` container. The closing card shows the same two rows before and after the delete.

The demo uses its own household. The seed writes the current ID to `demo/db-demo.json`. The other households stay untouched.

The video, captions, handout, QA stills, and `db-demo.json` are local outputs. Git ignores them.

## Open it normally

```bash
npm run dev
```

The command starts the .NET API on `http://127.0.0.1:5002`, waits for it to answer, then starts Vite. Open the Vite URL, usually `http://localhost:5173`. The Settings panel shows `http://127.0.0.1:5002` and `Synced`. If the API is down, it shows `Offline (local)` and keeps working from `localStorage`.

For the built files, run `npm run build` and `npm run preview` with the API already running.

## Before you present

- Play `demo/hoot-data-demo.mp4`. It has a soft music bed and no voiceover. `demo/hoot-data-demo.srt` has the captions.
- The video ends on a before/after card. It shows the item and purchase rows with `IsDeleted = f`, then `t`, and the active counts.
- Keep `demo/evidence/db-proof.json` open if someone asks for proof. It has the SQL and the row values.
- For a live query, keep a terminal open:

```bash
podman exec -it hoot-postgres psql -U postgres -d hoot
```

- The API and database must be running for a live query. The recorded video does not need them.

## The tour

| Scene | What to say |
| :--- | :--- |
| Opener | The quill lands in a large center lockup, then moves to the top-left. No voiceover. |
| ERD | Seven tables hold the household. |
| Today | Today shows what is due. |
| Shop | Shop sorts the plan by aisle. |
| Planning | Planning shows the next two weeks. |
| Catalog | The catalog lists every item. |
| New item | Add an item from a barcode. |
| Confirm | Check the details and save. |
| New record | The item is in PostgreSQL. |
| First purchase | Log the first purchase. |
| Correction | Fix the purchase. The same row changes. |
| Forecast | The forecast follows the data. |
| Inline edit | Edit the price in the catalog. |
| Reload | The refresh card appears; the $5.49 row is still there. |
| Cleanup | Delete the test item. The purchase goes with it. |
| Reload again | The refresh card appears; 18 items, 52 purchases. |
| Before / after | The same two rows: `IsDeleted = f` with 19/53 active, then `t` with 18/52. |

The exact scene times are in `demo/evidence/timeline.json` and on the handout.

## The proof

- Start: **18 active items / 52 active purchases**.
- Peak after the new item and first purchase: **19 / 53**.
- End after the delete: **18 / 52**.
- Physical rows after the run: **19 items / 53 purchases**. The item and its purchase stay with `IsDeleted = true`.
- Before the delete: the item and purchase are active (`IsDeleted = f`), with 19/53 active. After: `IsDeleted = t`, 18/52. The card shows both.
- Item: Cinnamon Oat Cereal, `lastPrice` 5.49, deleted. The ID is in `db-proof.json`.
- Purchase: the corrected date, quantity 2, price 9.98, deleted. The ID is in `db-proof.json`.
- Two reloads: 19/53 stayed 19/53; 18/52 stayed 18/52.
- The API state before and after has `differences: []`, once the demo row is treated as removed.
- The full SQL, rows, field changes, and reload checks are in `demo/evidence/db-proof.json`.

## The before / after card

The video ends on a before/after card. It reads the same household's two rows with `psql` before the delete and after the delete:

- Before: `IsDeleted = f`, 19 active items and 53 active purchases.
- After: `IsDeleted = t`, 18 active items and 52 active purchases.
- The rows stay in the table.

`demo/evidence/db-proof.json` records both reads in `rowsBefore`, `rows`, and `countsBefore`. The card is part of the recorded app, so there is no separate terminal clip and no compose step.

## Check it yourself

```bash
podman exec hoot-postgres psql -U postgres -d hoot
```

Then run the two row queries and the counts. The household and row IDs change with each run; copy them from `demo/evidence/db-proof.json`:

```sql
SELECT "Id", "Name", "LastPrice", "IsDeleted" FROM "Items"
WHERE "HouseholdId" = '<from db-proof.json>'
  AND "Id" = '<from db-proof.json>';

SELECT "Id", "Date", "Quantity", "Price", "IsDeleted" FROM "Purchases"
WHERE "HouseholdId" = '<from db-proof.json>'
  AND "Id" = '<from db-proof.json>';

SELECT count(*) FROM "Items"
WHERE "HouseholdId" = '<from db-proof.json>'
  AND NOT "IsDeleted";
```

The active counts are 18 and 52. The two rows return `t` for `IsDeleted`. Before the delete, the same rows return `f`, and the active counts are 19 and 53.

## Questions to expect

**Why not local storage?**

The app uses the API by default. `localStorage` is only the offline copy. The app's Settings panel shows the API URL and a Synced status. The recorded reloads read the API. The SQL above reads the same rows from PostgreSQL.

**What writes the rows?**

The app sends its state to `PUT /api/state` with the household ID. `StateController.PutState` upserts the household, members, items, purchases, and plans in one transaction. Rows missing from the incoming state get `IsDeleted = true`. `GET /api/state` reads the active rows.

**Why do the active counts return to 18 and 52?**

The last step deletes the new item. Its purchase goes with it. The rows stay in the table for the audit trail, so the physical count is 19 and 53.

**What did the correction change?**

The purchase ID stayed the same. The date moved back 16 days, the quantity changed from 1 to 2, and the price from $4.99 to $9.98. The inline edit then set the item's `lastPrice` from $4.99 to $5.49. The exact date is in `db-proof.json`.

**Is the demo row still there?**

Yes, in the database. `Items` has the item with `IsDeleted = true`, and `Purchases` has its purchase with `IsDeleted = true`. The app hides both.

**Why a separate household?**

The older households have years of physical rows from earlier runs. The seed creates a clean 18/52 household for the video, so the counts are easy to follow. The existing households stay as they were.

**What are the other tables?**

`Households`, `HouseholdMembers`, `Items`, `Purchases`, `Plans`, `Preferences`, and `Products` are the seven household tables in the video ERD. Only two links are database foreign keys: `HouseholdMembers` → `Households` and `Purchases` → `Items`. The other links are checked by the API. `__EFMigrationsHistory` is EF's migration log.

## Re-record

The API must run on `:5002` with the `hoot` database. That is the app's default URL, so the recorder sets no API URL. It only selects the demo household. The seed creates a fresh 18/52 household and writes `demo/db-demo.json`; the recorder reads that file.

```bash
node tools/seed-db-demo.mjs
npm run build
DEMO_PORT=4199 node tools/record-data-demo.mjs
node tools/encode-demo-video.mjs
node tools/build-demo-video.mjs
node tools/build-demo-handout.mjs
```

The recorder writes the raw WebM, QA stills, `db-proof.json`, and `timeline.json`. It reads the two rows with `psql` before and after the delete and writes them to `db-proof.json` (`rowsBefore`, `rows`, `countsBefore`).

The encoder trims the blank lead-in before the opener and shifts the timeline. The video step synthesizes the music, writes the final MP4, and builds the SRT from `captions.json`. The handout reads the final duration, the scene times, and the before/after rows.

The tour needs the API on `:5002`, Podman, `frontend/dist`, and ffmpeg. The recorder stops if the before rows are inactive, the after rows are not soft-deleted, or the counts do not match.

## Files

| File | Purpose |
| :--- | :--- |
| `hoot-data-demo.mp4` | Soft music, no voiceover, 1440 × 900. |
| `hoot-data-demo-silent.mp4` | Silent tour with the before/after card. |
| `hoot-data-demo.srt` | Short captions for the full tour. |
| `hoot-data-demo.webm` | Raw recording. |
| `captions.json` | Short caption text, keyed to scene titles. |
| `evidence/db-proof.json` | SQL, counts, before/after rows, field changes, reload checks. |
| `evidence/timeline.json` | Scene times after the trim. |
| `evidence/video.json` | Final video length. |
| `db-demo.json` | Current demo household ID and starting counts. Local output. |
| `seed-state.json` | The 18/52 seed payload. |
| `hoot-demo-handout.pdf` | One-page handout. Local output. |
| `qa/` | Stills for a quick visual check. |
