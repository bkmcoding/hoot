/**
 * Builds the one-page A4 handout from the recorded PostgreSQL evidence.
 *
 * Usage:
 *   node tools/build-demo-handout.mjs
 *
 * Reads demo/evidence/db-proof.json. Writes the HTML and PDF, plus a full-page
 * PNG preview in the temp folder.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const DEMO = path.join(ROOT, "demo");
const EVIDENCE = path.join(DEMO, "evidence");
const HTML_PATH = path.join(DEMO, "hoot-demo-handout.html");
const PDF_PATH = path.join(DEMO, "hoot-demo-handout.pdf");
const PREVIEW_PATH = path.join(os.tmpdir(), "hoot-handout.png");

const proof = JSON.parse(fs.readFileSync(path.join(EVIDENCE, "db-proof.json"), "utf8"));
const timeline = JSON.parse(
  fs.readFileSync(path.join(EVIDENCE, "timeline.json"), "utf8")
).captions;
const captions = JSON.parse(fs.readFileSync(path.join(DEMO, "captions.json"), "utf8"));
const video = JSON.parse(fs.readFileSync(path.join(EVIDENCE, "video.json"), "utf8"));
const totalSeconds = Math.round(video.duration);
const videoLength = `${Math.floor(totalSeconds / 60)}:${String(
  totalSeconds % 60
).padStart(2, "0")}`;

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
  );
const money = (value) =>
  typeof value === "number" ? `$${value.toFixed(2)}` : "—";
const short = (value) => `${String(value).slice(0, 12)}…`;
const time = (seconds) => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const changes = proof.fieldChanges ?? {};
const added = changes.added;
const corrected = changes.corrected ?? [];
const edited = changes.edited ?? [];
const removed = changes.removed;
const verdict =
  proof.differences?.length === 0
    ? "The active counts return to the start."
    : `${proof.differences?.length ?? "?"} differences remain.`;

const changeRows = [
  added
    ? `<tr><td class="lbl">Added</td><td><strong>${escapeHtml(added.name)}</strong> <span class="mono">${escapeHtml(added.itemId)}</span><br>${escapeHtml(added.date)} · ${escapeHtml(added.quantity)} × ${money(added.price)} · purchase <span class="mono">${escapeHtml(added.purchaseId)}</span></td></tr>`
    : "",
  corrected.length
    ? `<tr><td class="lbl">Corrected</td><td>${corrected
        .map(
          (change) =>
            `${escapeHtml(change.field)} ${change.field === "price" ? money(change.from) : escapeHtml(change.from)} → ${change.field === "price" ? money(change.to) : escapeHtml(change.to)}`
        )
        .join(" · ")}</td></tr>`
    : "",
  edited.length
    ? `<tr><td class="lbl">Edited</td><td>${edited
        .map((change) => `${escapeHtml(change.field)} ${money(change.from)} → ${money(change.to)}`)
        .join(" · ")}</td></tr>`
    : "",
  removed
    ? `<tr><td class="lbl">Removed</td><td><strong>${escapeHtml(removed.name)}</strong> <span class="mono">${escapeHtml(removed.itemId)}</span><br>Deleted from the app. The row stays with IsDeleted = true.</td></tr>`
    : "",
]
  .filter(Boolean)
  .join("");

const schemaRows = [
  ["Households", "Id", "Root row for each household."],
  ["HouseholdMembers", "HouseholdId + Id", "HouseholdId → Households (FK)."],
  ["Items", "HouseholdId + Id", "No database FK; ProductProfileJson; IsDeleted soft delete."],
  ["Purchases", "HouseholdId + Id", "(HouseholdId, ItemId) → Items (FK), cascade. IsDeleted."],
  ["Plans", "HouseholdId + Id", "Trip plans; SelectedItemIds array. No database FK."],
  ["Preferences", "HouseholdId", "Aisle order and stock options. API link to Households."],
  ["Products", "HouseholdId + Barcode", "Barcode catalog; shared or private. No database FK."],
]
  .map(
    ([table, key, notes]) =>
      `<tr><td class="mono">${escapeHtml(table)}</td><td>${escapeHtml(key)}</td><td>${escapeHtml(notes)}</td></tr>`
  )
  .join("");

const sceneTitles = [
  "Seven tables.",
  "Today shows what is due.",
  "Shop sorts the plan by aisle.",
  "Add an item from a barcode.",
  "The item is in PostgreSQL.",
  "Fix the purchase.",
  "Edit the price in the catalog.",
  "Reload. The row is still there.",
  "Delete the test item.",
  "Reload. 18 items, 52 purchases.",
  "Before and after.",
];

const sceneRows = sceneTitles
  .map((title) => {
    const line = captions.lines.find((item) => item.match === title);
    const entry = timeline.find((item) => item.title === title);
    if (!line || !entry) return "";
    return `<tr><td class="num">${time(entry.t)}</td><td class="lbl">${escapeHtml(entry.tag)}</td><td>${escapeHtml(line.text)}</td></tr>`;
  })
  .filter(Boolean)
  .join("");

const itemRow = proof.rows.item;
const purchaseRow = proof.rows.purchase;
const itemBefore = proof.rowsBefore?.item ?? itemRow;
const purchaseBefore = proof.rowsBefore?.purchase ?? purchaseRow;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Hoot — PostgreSQL demo handout</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #f5efe3; }
  body {
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    color: #232019;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page { width: 210mm; min-height: 297mm; padding: 11mm 13mm 8mm; display: flex; flex-direction: column; gap: 4.5mm; }
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 9mm; }
  .brand { font-size: 20px; font-weight: 700; letter-spacing: -0.035em; }
  .brand span { color: #d49b4c; }
  .kicker { margin-top: 3.2mm; font-size: 7.2px; letter-spacing: .16em; text-transform: uppercase; color: #6a6152; }
  h1 { margin: 2mm 0 0; font-size: 26px; line-height: 1.05; font-weight: 600; letter-spacing: -0.04em; }
  .lede { margin: 2.6mm 0 0; max-width: 120mm; font-size: 9.3px; line-height: 1.46; color: #5f5749; }
  .top-note { width: 47mm; border-top: 1px solid #cbbda5; padding-top: 1.8mm; font-size: 7.1px; line-height: 1.5; color: #6a6152; }
  .top-note strong { display: block; font-size: 8.6px; color: #232019; }
  .grid { display: grid; grid-template-columns: 1.02fr .98fr; gap: 7mm; }
  .two-even { display: grid; grid-template-columns: 1.1fr .9fr; gap: 7mm; }
  h2 { margin: 0 0 1.4mm; font-size: 8px; letter-spacing: .14em; text-transform: uppercase; color: #6a6152; font-weight: 600; }
  .space { margin-top: 2.8mm; }
  p { margin: 0; font-size: 8px; line-height: 1.42; color: #5f5749; }
  table { width: 100%; border-collapse: collapse; font-size: 7.6px; line-height: 1.32; }
  th { text-align: left; padding: 1mm 0; border-bottom: 1px solid #cbbda5; font-size: 6.6px; letter-spacing: .1em; text-transform: uppercase; color: #6a6152; font-weight: 600; }
  td { padding: 0.9mm 0; border-bottom: 1px solid #e2d8c6; vertical-align: top; color: #232019; }
  td.lbl { width: 20mm; color: #6a6152; }
  .mono { font-family: "IBM Plex Mono", ui-monospace, Consolas, monospace; font-size: 6.7px; color: #6a6152; }
  .proof-table td { font-variant-numeric: tabular-nums; }
  .proof-table tr:last-child td { color: #374731; font-weight: 600; }
  .verdict { margin-top: 1.5mm; padding-top: 1.4mm; border-top: 1px solid #e2d8c6; font-size: 7.8px; line-height: 1.4; color: #374731; }
  .verdict strong { display: block; font-size: 8.8px; }
  pre { margin: 0; padding: 1.8mm; background: #fbf7ef; border: 1px solid #e2d8c6; font-family: "IBM Plex Mono", ui-monospace, Consolas, monospace; font-size: 5.7px; line-height: 1.38; color: #3f3a31; white-space: pre-wrap; overflow-wrap: anywhere; }
  .run pre { font-size: 5.9px; }
  .files { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8mm 5mm; font-size: 6.8px; line-height: 1.38; color: #5f5749; }
  .files .mono { font-size: 6.4px; color: #232019; }
  .scenes { margin-top: 2mm; font-size: 6.9px; line-height: 1.45; color: #6a6152; }
  .scenes strong { color: #232019; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; gap: 6mm; border-top: 1px solid #cbbda5; padding-top: 1.8mm; font-size: 6.7px; color: #6a6152; }
  .foot span:last-child { text-align: right; }
  .schema td:first-child { width: 24mm; }
  .schema td:nth-child(2) { width: 25mm; }
  .tour th { padding-top: 1.2mm; }
  .tour td.num { width: 10mm; font-variant-numeric: tabular-nums; color: #6a6152; }
  .tour td.lbl { width: 22mm; color: #6a6152; }
</style>
</head>
<body>
<div class="page">
  <div class="top">
    <div>
      <div class="brand">hoot<span>.</span></div>
      <div class="kicker">Household inventory · PostgreSQL walkthrough</div>
      <h1>The household ledger,<br />saved in PostgreSQL.</h1>
      <p class="lede">Hoot is a household inventory app. This tour adds one item, logs a purchase, corrects it, edits a price, and deletes the item. The .NET API writes each step to PostgreSQL 16. The queries and rows below come from PostgreSQL.</p>
    </div>
    <div class="top-note">
      <strong>Video ${videoLength}</strong>
      PostgreSQL 16 · hoot<br>
      Container hoot-postgres<br>
      API http://127.0.0.1:5002<br>
      Household ${escapeHtml(short(proof.householdId))}
    </div>
  </div>

  <div class="grid">
    <div>
      <h2>Counts from PostgreSQL</h2>
      <table class="proof-table">
        <thead><tr><th>Snapshot</th><th>Items</th><th>Purchases</th></tr></thead>
        <tbody>
          <tr><td>Start, active</td><td>${proof.snapshots.start.items}</td><td>${proof.snapshots.start.purchases}</td></tr>
          <tr><td>Peak, active</td><td>${proof.snapshots.mid.items}</td><td>${proof.snapshots.mid.purchases}</td></tr>
          <tr><td>End, active</td><td>${proof.snapshots.end.items}</td><td>${proof.snapshots.end.purchases}</td></tr>
          <tr><td>Rows in the tables</td><td>${proof.physical.items}</td><td>${proof.physical.purchases}</td></tr>
        </tbody>
      </table>
      <div class="verdict"><strong>${escapeHtml(verdict)}</strong>Both page reloads read the same counts. The deleted item and purchase stay in the tables with IsDeleted = true.</div>

      <h2 class="space">SQL from the run</h2>
      <pre>${escapeHtml(proof.sql.item)}

-- ${escapeHtml(itemRow.id)} | ${escapeHtml(itemRow.name)} | ${itemRow.lastPrice} | ${itemRow.isDeleted}

${escapeHtml(proof.sql.purchase)}

-- ${escapeHtml(purchaseRow.id)} | ${escapeHtml(purchaseRow.date)} | ${purchaseRow.quantity} | ${purchaseRow.price} | ${purchaseRow.isDeleted}</pre>
    </div>
    <div>
      <h2>Rows before / after</h2>
      <table class="before-after">
        <thead><tr><th>Row</th><th>Before</th><th>After</th></tr></thead>
        <tbody>
          <tr>
            <td class="lbl">Items</td>
            <td><span class="mono">${escapeHtml(short(itemBefore.id))}</span><br>IsDeleted f · lastPrice ${money(itemBefore.lastPrice)}</td>
            <td><span class="mono">${escapeHtml(short(itemRow.id))}</span><br>IsDeleted t · lastPrice ${money(itemRow.lastPrice)}</td>
          </tr>
          <tr>
            <td class="lbl">Purchases</td>
            <td><span class="mono">${escapeHtml(short(purchaseBefore.id))}</span><br>IsDeleted f · ${escapeHtml(purchaseBefore.date)} · qty ${purchaseBefore.quantity} · ${money(purchaseBefore.price)}</td>
            <td><span class="mono">${escapeHtml(short(purchaseRow.id))}</span><br>IsDeleted t · ${escapeHtml(purchaseRow.date)} · qty ${purchaseRow.quantity} · ${money(purchaseRow.price)}</td>
          </tr>
        </tbody>
      </table>

      <h2 class="space">The record changes</h2>
      <table><tbody>${changeRows}</tbody></table>

      <h2 class="space">Tables</h2>
      <table class="schema">
        <tbody>${schemaRows}</tbody>
      </table>
      <p style="margin-top:1.5mm">Every row is scoped by HouseholdId. Purchases cascade when an item is deleted. Reads hide rows with IsDeleted = true. The seven household tables are in the video ERD. __EFMigrationsHistory is EF's migration log.</p>
    </div>
  </div>

  <div class="two-even">
    <div>
      <h2>Run it again</h2>
      <div class="run">
        <pre>node tools/seed-db-demo.mjs
npm run build
DEMO_PORT=4199 node tools/record-data-demo.mjs
node tools/encode-demo-video.mjs
node tools/build-demo-video.mjs
node tools/build-demo-handout.mjs</pre>
      </div>
    </div>
    <div>
      <h2>Files</h2>
      <div class="files">
        <span><span class="mono">hoot-data-demo.mp4</span><br>soft music, no voiceover</span>
        <span><span class="mono">hoot-data-demo.srt</span><br>captions</span>
        <span><span class="mono">evidence/db-proof.json</span><br>SQL and rows</span>
        <span><span class="mono">evidence/timeline.json</span><br>scene times</span>
        <span><span class="mono">qa/13-database.png</span><br>before / after still</span>
        <span><span class="mono">BACKEND-APPENDIX.md</span><br>schema and API</span>
      </div>
    </div>
  </div>

  <h2 class="space" style="margin-top:0.5mm">The tour</h2>
  <table class="tour">
    <thead><tr><th>Time</th><th>Scene</th><th>Caption</th></tr></thead>
    <tbody>${sceneRows}</tbody>
  </table>

  <div class="foot">
    <span>PostgreSQL 16 · ASP.NET Core · React</span>
    <span>Evidence generated ${escapeHtml(proof.generatedAt.slice(0, 10))} · SQL and rows in <span class="mono">evidence/db-proof.json</span></span>
  </div>
</div>
</body>
</html>`;

fs.writeFileSync(HTML_PATH, html);

const browser = await chromium.launch({ args: ["--hide-scrollbars"] });
const page = await browser.newPage({
  viewport: { width: 794, height: 1123 },
  deviceScaleFactor: 2,
});
await page.goto(`file://${HTML_PATH.replace(/\\/g, "/")}`, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.emulateMedia({ media: "print" });
await page.pdf({
  path: PDF_PATH,
  format: "A4",
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: "0", right: "0", bottom: "0", left: "0" },
});
await page.screenshot({ path: PREVIEW_PATH, fullPage: true });
await browser.close();

const pdf = fs.readFileSync(PDF_PATH);
const pageCount = (pdf.toString("latin1").match(/\/Type\s*\/Page(?![s])/g) || []).length;
const bytes = fs.statSync(PDF_PATH).size;
console.log(`Wrote ${HTML_PATH}`);
console.log(`Wrote ${PDF_PATH} (${(bytes / 1024).toFixed(0)} KB, ${pageCount} page${pageCount === 1 ? "" : "s"})`);
console.log(`Preview: ${PREVIEW_PATH}`);
if (pageCount !== 1) {
  console.error("Expected a one-page PDF");
  process.exitCode = 1;
}
