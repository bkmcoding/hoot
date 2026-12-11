/**
 * Seeds a fresh household for the PostgreSQL demo.
 *
 * It reads demo/seed-state.json, writes it through the live API on :5002 with
 * a new household ID, and saves demo/db-demo.json for the recorder. The
 * existing households are not changed.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DEMO = path.join(ROOT, "demo");
const SEED = path.join(DEMO, "seed-state.json");
const RECORD = path.join(DEMO, "db-demo.json");
const API_BASE = process.env.DEMO_API_BASE ?? "http://127.0.0.1:5002";

const seed = JSON.parse(fs.readFileSync(SEED, "utf8"));
const householdId = crypto.randomUUID();
const payload = {
  version: seed.version ?? 1,
  lastUpdated: new Date().toISOString(),
  household: {
    ...seed.household,
    name: "Hoot database demo",
  },
  items: seed.items ?? [],
  tripBatches: seed.tripBatches ?? [],
};

const response = await fetch(`${API_BASE}/api/state`, {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    "X-Household-Id": householdId,
  },
  body: JSON.stringify(payload),
});

if (!response.ok) {
  throw new Error(
    `Seed failed: ${response.status} ${(await response.text()).slice(0, 400)}`
  );
}

const state = await response.json();
const items = Array.isArray(state.items) ? state.items.length : 0;
const purchases = (state.items ?? []).reduce(
  (total, item) => total + (item.purchases?.length ?? 0),
  0
);
if (items !== 18 || purchases !== 52) {
  throw new Error(`Unexpected seed counts: ${items} items, ${purchases} purchases`);
}

const record = {
  householdId,
  apiBase: API_BASE,
  database: process.env.HOOT_DB ?? "hoot",
  container: process.env.HOOT_DB_CONTAINER ?? "hoot-postgres",
  seededAt: new Date().toISOString(),
  start: { items, purchases },
};
fs.writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);

console.log(`Household: ${householdId}`);
console.log(`API: ${API_BASE}`);
console.log(`Start: ${items} items, ${purchases} purchases`);
console.log(`Wrote ${RECORD}`);
