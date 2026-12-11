/**
 * Records a polished product walkthrough of Hoot.
 *
 * The video opens with the mark, then the seven-table card, then one
 * continuous tour, not a slide deck. It moves through Today, Shop, Planning
 * and Catalog, then handles a single record end to end: added from a barcode
 * lookup, given a purchase, corrected, edited inline, and removed. Insert,
 * update and delete happen in context, so the video needs no chapter cards
 * to explain them.
 *
 * Usage:
 *   npm run build
 *   node tools/record-data-demo.mjs
 *
 * Output: demo/hoot-data-demo.webm (Playwright's native recording format).
 * Alongside it, demo/evidence/db-proof.json receives the PostgreSQL reads
 * from the start, the peak, and the end of the run, plus the changed row
 * fields, the reload checks, and the two rows before and after the delete.
 * The closing card shows those rows side by side.
 *
 * Convert it for sharing or submission with:
 *   ffmpeg -i demo/hoot-data-demo.webm -c:v libx264 -preset slow -crf 20 \
 *     -pix_fmt yuv420p -movflags +faststart -an demo/hoot-data-demo.mp4
 * Set DEMO_PORT to reuse a different server port, or DEMO_SHOTS=0 to skip stills.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import {
  DB_INFO,
  itemSql,
  purchaseSql,
  readCounts,
  readItem,
  readPurchase,
} from "./db-client.mjs";
import { demoCss, overlayMarkup } from "./demo-overlay.mjs";

const PORT = Number(process.env.DEMO_PORT ?? 4199);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve("demo");
const RAW_DIR = path.join(OUT_DIR, "raw");
const QA_DIR = path.join(OUT_DIR, "qa");
const EVIDENCE_DIR = path.join(OUT_DIR, "evidence");
const DB_DEMO = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "db-demo.json"), "utf8"));
const API_BASE = DB_DEMO.apiBase;
const HOUSEHOLD_ID = DB_DEMO.householdId;
const timeline = [];
let recordStartedAt = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(RAW_DIR, { recursive: true, force: true });
fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(QA_DIR, { recursive: true });
fs.rmSync(EVIDENCE_DIR, { recursive: true, force: true });
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

async function ensureServer() {
  try {
    const res = await fetch(BASE, { signal: AbortSignal.timeout(1200) });
    if (res.ok) return null;
  } catch {
    // start one below
  }
  if (!fs.existsSync(path.join("frontend", "dist", "index.html"))) {
    throw new Error("Missing frontend/dist. Run `npm run build` first.");
  }
  const child = spawn(process.execPath, ["tools/serve-frontend.mjs"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(250);
    try {
      const res = await fetch(BASE, { signal: AbortSignal.timeout(800) });
      if (res.ok) return child;
    } catch {
      // keep waiting
    }
  }
  child.kill();
  throw new Error(`Server did not answer on ${BASE}`);
}

const legacyDemoCss = `
  html { background: #f5efe3; }
  body {
    background: #f5efe3 !important;
  }
  body.demo-intro-active #root { visibility: hidden; }
  .hoot-shell {
    min-height: 0 !important;
    height: 100dvh !important;
  }
  .hoot-rail { height: 100% !important; }
  .hoot-paper-surface { min-height: 0 !important; }
  .hoot-toast-region { bottom: 16px !important; }
  .hoot-dialog-backdrop,
  .hoot-drawer-backdrop { bottom: 0 !important; }
  .hoot-dialog { max-height: calc(100dvh - 20px) !important; }
  .hoot-catalog-drawer { height: 100% !important; }

  #demo-root { pointer-events: none; }
  #demo-root * { box-sizing: border-box; }

  #demo-progress {
    position: absolute;
    inset: 0 0 auto 0;
    height: 3px;
    background: #e4d9c6;
  }
  #demo-progress-fill {
    width: 0;
    height: 100%;
    background: #4e6247;
    transition: width 700ms cubic-bezier(.3,.7,.3,1);
  }
  #demo-band {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    height: var(--demo-band-h);
    z-index: 200;
    background: #f5efe3;
    border-top: 1px solid #ded2be;
    padding: 0 40px;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    color: #232019;
  }
  .demo-band-inner {
    height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 48px;
    padding-top: 8px;
  }
  .demo-tagline { display: flex; align-items: center; gap: 12px; }
  .demo-tag {
    display: inline-flex;
    align-items: center;
    padding: 3px 8px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .13em;
    text-transform: uppercase;
    line-height: 1.4;
  }
  .demo-tag.is-read { background: #f9f5ea; color: #5f5749; border: 1px solid #e2d8c6; }
  .demo-tag.is-write { background: #e7eedd; color: #374731; }
  .demo-tag.is-edit { background: #f8ead0; color: #8a5208; }
  .demo-tag.is-remove { background: #f8e6de; color: #9a3420; }
  .demo-step {
    font-size: 10px;
    letter-spacing: .1em;
    color: #6a6152;
    font-variant-numeric: tabular-nums;
  }
  .demo-copy.is-tick { animation: demoCopyIn 420ms cubic-bezier(.2,.7,.2,1) both; }
  @keyframes demoCopyIn {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .demo-title {
    margin-top: 6px;
    font-size: 19px;
    line-height: 1.25;
    font-weight: 600;
    letter-spacing: -0.012em;
    color: #232019;
  }
  .demo-sub {
    margin-top: 2px;
    font-size: 12.5px;
    line-height: 1.4;
    color: #5f5749;
  }
  .demo-sql {
    margin-top: 3px;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 10.5px;
    line-height: 1.4;
    color: #6a6152;
    letter-spacing: .005em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .demo-state { text-align: right; min-width: 206px; }
  .demo-state-label {
    font-size: 9.5px;
    letter-spacing: .16em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-state-values {
    margin-top: 4px;
    font-size: 13px;
    color: #232019;
    font-variant-numeric: tabular-nums;
  }
  .demo-state-values strong { font-weight: 600; }
  .demo-state-values .demo-sep { color: #cbbda5; margin: 0 4px; }
  .demo-state-note {
    margin-top: 3px;
    font-size: 10px;
    color: #6a6152;
  }
  .demo-state-values.is-changed { animation: demoCount 700ms ease; }
  @keyframes demoCount {
    0% { color: #4e6247; }
    100% { color: #232019; }
  }

  #demo-cursor {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 400;
    width: 24px;
    height: 27px;
    margin: -2px 0 0 -2px;
    opacity: 0;
    transition: opacity 300ms ease;
    will-change: transform;
    filter: drop-shadow(0 1px 2px rgba(35,32,25,.22));
  }
  #demo-cursor svg {
    display: block;
    width: 100%;
    height: 100%;
    transform-origin: 7px 5px;
    transition: transform 110ms ease;
  }
  #demo-cursor.is-down svg { transform: scale(.9); }

  #demo-ring {
    position: fixed;
    z-index: 380;
    border: 2px solid #4e6247;
    border-radius: 8px;
    box-shadow: 0 0 0 4px rgba(78,98,71,.10);
    opacity: 0;
    transition: opacity 220ms ease;
  }
  .demo-ripple {
    position: fixed;
    z-index: 390;
    width: 26px;
    height: 26px;
    border: 1px solid rgba(78,98,71,.6);
    border-radius: 50%;
    transform: translate(-50%, -50%) scale(.4);
    animation: demoRipple 680ms cubic-bezier(.2,.6,.2,1) forwards;
  }
  @keyframes demoRipple {
    0% { opacity: .9; transform: translate(-50%, -50%) scale(.35); }
    100% { opacity: 0; transform: translate(-50%, -50%) scale(2.6); }
  }

  #demo-intro,
  #demo-erd,
  #demo-phone,
  #demo-outro {
    position: fixed;
    inset: 0;
    z-index: 500;
    background: #f5efe3;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    color: #232019;
    opacity: 0;
    visibility: hidden;
    transition: opacity 520ms ease, visibility 0s linear 520ms;
  }
  #demo-intro.is-on,
  #demo-erd.is-on,
  #demo-phone.is-on,
  #demo-outro.is-on {
    opacity: 1;
    visibility: visible;
    transition: opacity 520ms ease, visibility 0s;
  }
  #demo-intro .demo-intro-grid,
  #demo-erd .demo-erd-grid,
  #demo-phone .demo-phone-grid,
  #demo-outro .demo-outro-grid {
    transition: opacity 280ms ease;
  }
  #demo-intro.is-leaving .demo-intro-grid,
  #demo-erd.is-leaving .demo-erd-grid,
  #demo-phone.is-leaving .demo-phone-grid,
  #demo-outro.is-leaving .demo-outro-grid {
    opacity: 0;
  }

  .demo-brand {
    font-size: 34px;
    font-weight: 700;
    letter-spacing: -0.035em;
    line-height: 1;
  }
  .demo-dot { color: #d49b4c; }

  #demo-intro { padding: 64px 96px 52px; }
  .demo-intro-grid {
    height: 100%;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 28px;
  }
  .demo-intro-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 330px;
    align-items: end;
    gap: 80px;
    padding-bottom: 32px;
  }
  .demo-intro h1 {
    margin: 0;
    font-size: 76px;
    line-height: 1.02;
    font-weight: 600;
    letter-spacing: -0.042em;
  }
  .demo-intro-lede {
    margin: 22px 0 0;
    max-width: 560px;
    font-size: 17px;
    line-height: 1.55;
    color: #5f5749;
  }
  .demo-index { border-top: 1px solid #cbbda5; padding-top: 4px; }
  .demo-index-row {
    display: grid;
    grid-template-columns: 40px 1fr;
    align-items: baseline;
    gap: 12px;
    padding: 14px 0;
    border-bottom: 1px solid #e2d8c6;
  }
  .demo-index-row span {
    font-size: 10.5px;
    color: #6a6152;
    letter-spacing: .12em;
    font-variant-numeric: tabular-nums;
  }
  .demo-index-row em {
    font-style: normal;
    font-size: 19px;
    font-weight: 500;
    letter-spacing: -0.012em;
  }
  .demo-index-note {
    margin: 18px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: #6a6152;
  }
  .demo-intro-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid #e2d8c6;
    padding-top: 18px;
    font-size: 11.5px;
    letter-spacing: .04em;
    color: #6a6152;
  }

  #demo-erd { padding: 56px 96px 44px; }
  .demo-erd-grid {
    height: 100%;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 24px;
  }
  .demo-erd-body {
    display: grid;
    align-content: center;
    gap: 22px;
    min-height: 0;
  }
  .demo-eyebrow {
    font-size: 10px;
    letter-spacing: .16em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-erd-head h2 {
    margin: 10px 0 0;
    font-size: 42px;
    line-height: 1.08;
    font-weight: 600;
    letter-spacing: -0.035em;
  }
  .demo-erd-head p {
    margin: 12px 0 0;
    max-width: 760px;
    font-size: 15px;
    line-height: 1.55;
    color: #5f5749;
  }
  .demo-erd-head p em {
    font-style: normal;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 13px;
    color: #232019;
  }
  .demo-erd-canvas {
    position: relative;
    width: 1040px;
    height: 320px;
    max-width: 100%;
  }
  .demo-erd-links {
    position: absolute;
    left: 0;
    top: 0;
    width: 1040px;
    height: 320px;
    overflow: visible;
    opacity: 0;
  }
  .demo-erd-links path {
    fill: none;
    stroke: #c3b49a;
    stroke-width: 1.5;
  }
  .demo-erd-links path.is-dashed { stroke-dasharray: 4 5; }
  .demo-erd-link-label {
    position: absolute;
    padding: 1px 4px;
    background: #f5efe3;
    font-size: 9px;
    letter-spacing: .05em;
    color: #7d7261;
    white-space: nowrap;
    opacity: 0;
  }
  .demo-erd-box {
    position: absolute;
    display: flex;
    flex-direction: column;
    padding: 12px 14px;
    border: 1px solid #ded2be;
    border-radius: 6px;
    background: #fffaf1;
    opacity: 0;
    transform: translateY(6px);
  }
  .demo-erd-box-name {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #232019;
  }
  .demo-erd-box-fields {
    margin-top: 6px;
    display: grid;
    gap: 1px;
    font-size: 10.5px;
    line-height: 1.5;
    color: #5f5749;
  }
  .demo-erd-row {
    display: flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
  }
  .demo-erd-row em { font-style: normal; color: #8a7f6d; }
  .demo-erd-key {
    flex: 0 0 auto;
    padding: 1px 3px;
    border: 1px solid #cdbfa7;
    border-radius: 3px;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 8px;
    line-height: 1.2;
    letter-spacing: .04em;
    color: #6a6152;
  }
  .demo-erd-key.is-pk { background: #2f3a2b; border-color: #2f3a2b; color: #f5efe3; }
  .demo-erd-key.is-fk { background: #f0e3cc; border-color: #d8c4a2; color: #7a4c08; }
  .demo-erd-key.is-ref { background: #f9f5ea; border-color: #cdbfa7; color: #6a6152; }
  .demo-erd-key.is-emb { border-style: dashed; }
  .demo-erd-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    margin-top: 12px;
    font-size: 11px;
    color: #6a6152;
  }
  .demo-erd-legend > span { display: inline-flex; align-items: center; gap: 5px; }
  .demo-erd-legend .demo-erd-legend-note { margin-left: 4px; color: #8a7f6d; }
  .demo-erd-notes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 40px;
    border-top: 1px solid #e2d8c6;
    padding-top: 14px;
    font-size: 12px;
    line-height: 1.5;
    color: #6a6152;
  }
  .demo-erd-notes strong { color: #232019; font-weight: 600; }

  #demo-erd.is-on .demo-erd-links { animation: demoErdFade 500ms ease 200ms both; }
  #demo-erd.is-on .demo-erd-box { animation: demoProofIn 420ms cubic-bezier(.2,.7,.2,1) both; }
  #demo-erd.is-on .demo-erd-box[data-box="household"] { animation-delay: 450ms; }
  #demo-erd.is-on .demo-erd-box[data-box="member"] { animation-delay: 720ms; }
  #demo-erd.is-on .demo-erd-box[data-box="item"] { animation-delay: 980ms; }
  #demo-erd.is-on .demo-erd-box[data-box="purchase"] { animation-delay: 1260ms; }
  #demo-erd.is-on .demo-erd-box[data-box="trip"] { animation-delay: 1520ms; }
  #demo-erd.is-on .demo-erd-box[data-box="profile"] { animation-delay: 1120ms; }
  #demo-erd.is-on .demo-erd-link-label { animation: demoProofIn 380ms ease both; }
  #demo-erd.is-on .demo-erd-link-label[data-label="1"] { animation-delay: 820ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="2"] { animation-delay: 1080ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="3"] { animation-delay: 1220ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="4"] { animation-delay: 1520ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="5"] { animation-delay: 1700ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="6"] { animation-delay: 1380ms; }
  @keyframes demoErdFade {
    to { opacity: 1; }
  }

  #demo-outro { padding: 64px 96px 52px; }
  .demo-outro-grid {
    height: 100%;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 28px;
  }
  .demo-outro-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 520px;
    align-items: center;
    gap: 80px;
  }
  #demo-outro h1 {
    margin: 0;
    font-size: 54px;
    line-height: 1.05;
    font-weight: 600;
    letter-spacing: -0.04em;
  }
  .demo-outro-lede {
    margin: 20px 0 0;
    max-width: 520px;
    font-size: 16px;
    line-height: 1.55;
    color: #5f5749;
  }
  .demo-proof {
    border-top: 1px solid #cbbda5;
    font-variant-numeric: tabular-nums;
  }
  .demo-proof-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 24px;
    padding: 11px 0 9px;
    font-size: 9.5px;
    letter-spacing: .15em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-proof-key {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 11.5px;
    letter-spacing: 0;
    text-transform: none;
    color: #232019;
  }
  .demo-proof-row {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 18px;
    padding: 10px 0;
    border-top: 1px solid #e2d8c6;
  }
  #demo-outro .demo-proof-row,
  #demo-outro .demo-proof-foot {
    opacity: 0;
    transform: translateY(6px);
  }
  #demo-outro.is-on .demo-proof-row,
  #demo-outro.is-on .demo-proof-foot {
    animation: demoProofIn 460ms cubic-bezier(.2,.7,.2,1) both;
  }
  #demo-outro.is-on .demo-proof-row[data-proof="start"] { animation-delay: 620ms; }
  #demo-outro.is-on .demo-proof-row[data-proof="mid"] { animation-delay: 1040ms; }
  #demo-outro.is-on .demo-proof-row[data-proof="end"] { animation-delay: 1460ms; }
  #demo-outro.is-on .demo-proof-foot { animation-delay: 1980ms; }
  @keyframes demoProofIn {
    to { opacity: 1; transform: translateY(0); }
  }
  .demo-proof-label {
    font-size: 9.5px;
    letter-spacing: .15em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-proof-count { font-size: 14px; color: #232019; }
  .demo-proof-row[data-proof="mid"] .demo-proof-count { color: #8a5208; }
  .demo-proof-row[data-proof="end"] .demo-proof-count { color: #374731; }
  .demo-proof-hash {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 11.5px;
    letter-spacing: .02em;
    color: #5f5749;
  }
  .demo-proof-row[data-proof="end"] .demo-proof-hash {
    color: #374731;
    font-weight: 600;
  }
  .demo-proof-foot {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 20px;
    border-top: 1px solid #e2d8c6;
    padding-top: 13px;
    font-size: 11px;
    letter-spacing: .03em;
    color: #6a6152;
  }
  .demo-proof-foot strong {
    font-weight: 600;
    color: #374731;
    letter-spacing: 0;
  }

  .demo-changes {
    margin-top: 22px;
    border-top: 1px solid #cbbda5;
  }
  .demo-change {
    display: grid;
    grid-template-columns: 74px minmax(0, 1fr);
    align-items: baseline;
    gap: 14px;
    padding: 7px 0;
    border-bottom: 1px solid #e2d8c6;
    font-size: 11px;
    line-height: 1.45;
    color: #5f5749;
  }
  .demo-change-label {
    font-size: 9px;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-change-value { color: #232019; }
  .demo-change-value strong { font-weight: 600; }
  .demo-change-id {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 10px;
    letter-spacing: .01em;
    color: #6a6152;
  }
  .demo-change-foot {
    display: flex;
    justify-content: space-between;
    gap: 20px;
    padding-top: 8px;
    font-size: 10px;
    letter-spacing: .03em;
    color: #6a6152;
  }

  .demo-db-proof {
    border-top: 1px solid #cbbda5;
    padding-top: 10px;
    font-variant-numeric: tabular-nums;
  }
  .demo-db-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 20px;
    padding-bottom: 9px;
    font-size: 9.5px;
    letter-spacing: .15em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-db-head .demo-db-key {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 10.5px;
    letter-spacing: 0;
    text-transform: none;
    color: #232019;
  }
  .demo-db-counts {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    border-top: 1px solid #e2d8c6;
    border-bottom: 1px solid #e2d8c6;
  }
  .demo-db-count { padding: 9px 0 10px; }
  .demo-db-count + .demo-db-count { border-left: 1px solid #e2d8c6; padding-left: 14px; }
  .demo-db-count strong {
    display: block;
    font-size: 23px;
    line-height: 1.1;
    font-weight: 600;
    letter-spacing: -0.03em;
    color: #232019;
  }
  .demo-db-count span {
    display: block;
    margin-top: 3px;
    font-size: 9.5px;
    color: #6a6152;
  }
  .demo-db-sql {
    margin: 12px 0 0;
    padding: 10px 12px;
    border: 1px solid #ded2be;
    border-radius: 5px;
    background: #f9f5ea;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 9.4px;
    line-height: 1.55;
    color: #3d382f;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .demo-db-foot {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 18px;
    padding-top: 10px;
    font-size: 9.5px;
    color: #6a6152;
  }
  .demo-db-foot strong { color: #374731; font-weight: 600; }

  #demo-phone { padding: 52px 96px 40px; }
  .demo-phone-grid {
    height: 100%;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 18px;
  }
  .demo-phone-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    align-items: center;
    gap: 84px;
  }
  .demo-phone-copy h2 {
    margin: 12px 0 0;
    font-size: 48px;
    line-height: 1.06;
    font-weight: 600;
    letter-spacing: -0.038em;
  }
  .demo-phone-copy p {
    margin: 16px 0 0;
    max-width: 520px;
    font-size: 15px;
    line-height: 1.55;
    color: #5f5749;
  }
  .demo-phone-facts {
    display: flex;
    gap: 24px;
    margin-top: 24px;
    border-top: 1px solid #e2d8c6;
    padding-top: 14px;
    font-size: 11.5px;
    color: #6a6152;
  }
  .demo-phone-device {
    justify-self: center;
    width: 300px;
    height: 640px;
    padding: 9px;
    border-radius: 40px;
    background: #232019;
  }
  .demo-phone-screen {
    position: relative;
    width: 282px;
    height: 622px;
    border-radius: 32px;
    overflow: hidden;
    background: #f5efe3;
  }
  .demo-phone-screen img {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
    width: 282px;
    height: auto;
  }
  #demo-phone-img-b { opacity: 0; }
  #demo-phone.is-on #demo-phone-img-b {
    animation: demoPhoneCross 5200ms ease 2600ms both;
  }
  @keyframes demoPhoneCross {
    0%, 28% { opacity: 0; }
    55%, 100% { opacity: 1; }
  }

  #demo-record {
    position: fixed;
    right: 40px;
    bottom: 24px;
    z-index: 450;
    display: flex;
    align-items: baseline;
    gap: 9px;
    padding: 8px 12px;
    border: 1px solid #ded2be;
    border-radius: 6px;
    background: #fffaf1;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    opacity: 0;
    transform: translateY(6px);
    transition: opacity 240ms ease, transform 240ms ease;
  }
  #demo-record.is-on { opacity: 1; transform: translateY(0); }
  .demo-record-label {
    font-size: 9px;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-record-id {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 11px;
    color: #232019;
  }

  #demo-forecast {
    position: fixed;
    left: 40px;
    bottom: 24px;
    z-index: 450;
    width: 560px;
    padding: 15px 18px 12px;
    border: 1px solid #cbbda5;
    border-radius: 8px;
    background: #fffaf1;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    opacity: 0;
    transform: translateY(6px);
    transition: opacity 240ms ease, transform 240ms ease;
  }
  #demo-forecast.is-on { opacity: 1; transform: translateY(0); }
  #demo-forecast .demo-eyebrow { font-size: 9px; }
  .demo-forecast-title {
    margin-top: 6px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #232019;
  }
  .demo-forecast-row {
    display: grid;
    grid-template-columns: 54px minmax(0, 1fr);
    gap: 12px;
    padding: 7px 0;
    border-top: 1px solid #e2d8c6;
    font-size: 11px;
    line-height: 1.4;
  }
  .demo-forecast-row:first-of-type { margin-top: 10px; }
  .demo-forecast-label {
    font-size: 9px;
    letter-spacing: .13em;
    text-transform: uppercase;
    color: #6a6152;
    padding-top: 2px;
  }
  .demo-forecast-value { color: #232019; }
  .demo-forecast-row[data-forecast="after"] .demo-forecast-value { color: #8a5208; font-weight: 600; }
  .demo-forecast-foot {
    margin-top: 2px;
    font-size: 9.5px;
    color: #6a6152;
  }
`;

const legacyOverlayMarkup = `
  <div id="demo-intro" aria-hidden="true">
    <div class="demo-intro-grid">
      <div class="demo-brand">hoot<span class="demo-dot">.</span></div>
      <div class="demo-intro-main">
        <div>
          <h1>A household ledger,<br />saved in PostgreSQL.</h1>
          <p class="demo-intro-lede">Inventory, shopping, and purchase history. Every change is saved to a real database.</p>
        </div>
        <div class="demo-index">
          <div class="demo-index-row"><span>01</span><em>Today</em></div>
          <div class="demo-index-row"><span>02</span><em>Shop</em></div>
          <div class="demo-index-row"><span>03</span><em>Catalog</em></div>
          <p class="demo-index-note">A restock plan, an aisle-ordered shop, and a ledger you can edit.</p>
        </div>
      </div>
      <div class="demo-intro-foot">
        <span>React · TypeScript · .NET API</span>
        <span>PostgreSQL 16 · hoot</span>
      </div>
    </div>
  </div>

  <div id="demo-erd" aria-hidden="true">
    <div class="demo-erd-grid">
      <div class="demo-brand">hoot<span class="demo-dot">.</span></div>
      <div class="demo-erd-body">
        <div class="demo-erd-head">
          <div class="demo-eyebrow">PostgreSQL schema · ERD</div>
          <h2>Seven tables hold the household.</h2>
          <p>Each row is scoped by <em>HouseholdId</em>. Composite primary keys keep households separate. Purchases reference their item; member IDs are stored as reference columns.</p>
          <div class="demo-erd-legend">
            <span><span class="demo-erd-key is-pk">PK</span> primary key</span>
            <span><span class="demo-erd-key is-fk">FK</span> foreign key</span>
            <span><span class="demo-erd-key is-ref">REF</span> reference column</span>
            <span><span class="demo-erd-key is-emb">EMB</span> embedded JSON</span>
            <span class="demo-erd-legend-note">PostgreSQL 16 · EF Core</span>
          </div>
        </div>
        <div class="demo-erd-canvas">
          <svg class="demo-erd-links" viewBox="0 0 1040 320" aria-hidden="true">
            <path d="M124 112 L124 168" />
            <path d="M248 56 L326 56" />
            <path d="M248 224 L270 224 L270 150 L326 150" />
            <path d="M670 64 L748 64" />
            <path d="M670 156 L706 156 L706 248 L748 248" />
            <path d="M498 186 L498 210" />
          </svg>
          <div class="demo-erd-box" data-box="household" style="left:0;top:0;width:248px;height:112px">
            <div class="demo-erd-box-name">Household</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>Id</span></div>
              <div class="demo-erd-row"><span>name · activeMemberId</span></div>
              <div class="demo-erd-row"><span>updatedAt</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="member" style="left:0;top:168px;width:248px;height:112px">
            <div class="demo-erd-box-name">Member</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · role · allergens</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>HouseholdId &rarr; Households</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="item" style="left:326px;top:0;width:344px;height:186px">
            <div class="demo-erd-box-name">Item</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · category · aisle</span></div>
              <div class="demo-erd-row"><span>baselineDays · lastPrice</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>HouseholdId &rarr; Households</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-ref">REF</span><span>assignedToMemberId</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-emb">EMB</span><span>ProductProfileJson</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="profile" style="left:326px;top:210px;width:344px;height:100px">
            <div class="demo-erd-box-name">Product profile</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-emb">EMB</span><span>in Items</span></div>
              <div class="demo-erd-row"><span>barcode · brand · packSize</span></div>
              <div class="demo-erd-row"><span>nutrition · no table of its own</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="purchase" style="left:748px;top:0;width:292px;height:136px">
            <div class="demo-erd-box-name">Purchase</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>date · quantity · price</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>HouseholdId + ItemId &rarr; Items</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-ref">REF</span><span>loggedByMemberId</span></div>
              <div class="demo-erd-row"><span>IsDeleted · soft delete</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="trip" style="left:748px;top:190px;width:292px;height:120px">
            <div class="demo-erd-box-name">Trip plan</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · targetDate · store</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>HouseholdId &rarr; Households</span></div>
              <div class="demo-erd-row"><span>itemIds[] array · IsDeleted</span></div>
            </div>
          </div>
          <span class="demo-erd-link-label" data-label="1" style="left:134px;top:128px">1 : many</span>
          <span class="demo-erd-link-label" data-label="2" style="left:250px;top:36px">1 : many</span>
          <span class="demo-erd-link-label" data-label="3" style="left:274px;top:130px">REF</span>
          <span class="demo-erd-link-label" data-label="4" style="left:676px;top:44px">1 : many</span>
          <span class="demo-erd-link-label" data-label="5" style="left:672px;top:200px">itemIds[]</span>
          <span class="demo-erd-link-label" data-label="6" style="left:508px;top:192px">1 : 1</span>
        </div>
        <div class="demo-erd-notes">
          <span><strong>Prediction</strong> runs in the app. It is not a table.</span>
          <span><strong>Deletes</strong> set IsDeleted = true. Reads hide the deleted rows.</span>
        </div>
      </div>
      <div class="demo-intro-foot">
        <span>PostgreSQL 16 · .NET API</span>
        <span>EF Core schema</span>
      </div>
    </div>
  </div>

  <div id="demo-outro" aria-hidden="true">
    <div class="demo-outro-grid">
      <div class="demo-brand">hoot<span class="demo-dot">.</span></div>
      <div class="demo-outro-main">
        <div>
          <h1>PostgreSQL kept<br />the changes.</h1>
          <p class="demo-outro-lede">The API wrote each step to the database. Active counts are back to 18 items and 52 purchases. The deleted row stays in the table with IsDeleted = true.</p>
          <div class="demo-changes">
            <div class="demo-change"><span class="demo-change-label">Added</span><div class="demo-change-value" id="demo-change-added">—</div></div>
            <div class="demo-change"><span class="demo-change-label">Corrected</span><div class="demo-change-value" id="demo-change-corrected">—</div></div>
            <div class="demo-change"><span class="demo-change-label">Edited</span><div class="demo-change-value" id="demo-change-edited">—</div></div>
            <div class="demo-change"><span class="demo-change-label">Removed</span><div class="demo-change-value" id="demo-change-removed">—</div></div>
            <div class="demo-change-foot"><span id="demo-change-ids">—</span><span>Active counts match start</span></div>
          </div>
        </div>
        <div class="demo-db-proof">
          <div class="demo-db-head">
            <span>PostgreSQL 16</span>
            <span class="demo-db-key">hoot · hoot-postgres</span>
          </div>
          <div class="demo-db-counts">
            <div class="demo-db-count"><strong id="demo-db-active-items">—</strong><span>active items</span></div>
            <div class="demo-db-count"><strong id="demo-db-active-purchases">—</strong><span>active purchases</span></div>
            <div class="demo-db-count"><strong id="demo-db-row-items">—</strong><span>item rows</span></div>
            <div class="demo-db-count"><strong id="demo-db-row-purchases">—</strong><span>purchase rows</span></div>
          </div>
          <pre class="demo-db-sql" id="demo-db-sql">—</pre>
          <div class="demo-db-foot">
            <span id="demo-db-household">—</span>
            <strong id="demo-db-verdict">—</strong>
          </div>
        </div>
      </div>
      <div class="demo-intro-foot">
        <span>PostgreSQL 16 · .NET API</span>
        <span>SQL and rows in db-proof.json</span>
      </div>
    </div>
  </div>

  <div id="demo-phone" aria-hidden="true">
    <div class="demo-phone-grid">
      <div class="demo-brand">hoot<span class="demo-dot">.</span></div>
      <div class="demo-phone-main">
        <div class="demo-phone-copy">
          <div class="demo-eyebrow">Phone · 390 px viewport</div>
          <h2>The same data<br />on a phone.</h2>
          <p>The phone layout reads the same PostgreSQL rows. The new item, its corrected purchase, and the 5.49 price are here.</p>
          <div class="demo-phone-facts">
            <span>Same PostgreSQL household</span>
            <span>Purchases from the database</span>
          </div>
        </div>
        <div class="demo-phone-device">
          <div class="demo-phone-screen">
            <img id="demo-phone-img-a" alt="" />
            <img id="demo-phone-img-b" alt="" />
          </div>
        </div>
      </div>
      <div class="demo-intro-foot">
        <span>React · TypeScript · responsive layout</span>
        <span>Recorded at 390 × 844</span>
      </div>
    </div>
  </div>

  <div id="demo-ring"></div>
  <div id="demo-record" aria-hidden="true">
    <span class="demo-record-label">Saved to PostgreSQL</span>
    <span class="demo-record-id" id="demo-record-id">—</span>
  </div>
  <div id="demo-forecast" aria-hidden="true">
    <div class="demo-eyebrow">Prediction · same provider</div>
    <div class="demo-forecast-title">The restock date moves after the correction.</div>
    <div class="demo-forecast-row" data-forecast="before">
      <span class="demo-forecast-label">Before</span>
      <span class="demo-forecast-value" id="demo-forecast-before">—</span>
    </div>
    <div class="demo-forecast-row" data-forecast="after">
      <span class="demo-forecast-label">After</span>
      <span class="demo-forecast-value" id="demo-forecast-after">—</span>
    </div>
    <div class="demo-forecast-foot">Recomputed from the corrected purchase row.</div>
  </div>
  <div id="demo-cursor">
    <svg viewBox="0 0 24 27" fill="none" aria-hidden="true">
      <path d="M3 2.2V21.3L8.15 16.55L11.35 24.6L15.1 22.95L11.9 15.05L19.35 15.05L3 2.2Z" fill="#232019" stroke="#fffaf1" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
  </div>

`;

const serverChild = await ensureServer();

const browser = await chromium.launch({
  args: [
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "--font-render-hinting=none",
  ],
});

recordStartedAt = Date.now();

const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  recordVideo: {
    dir: RAW_DIR,
    size: { width: 1440, height: 900 },
  },
});

const page = await context.newPage();
const consoleErrors = [];
page.on("pageerror", (error) => consoleErrors.push(String(error)));
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});

await page.addInitScript(
  ({ css, markup }) => {
    const install = () => {
      const style = document.createElement("style");
      style.id = "demo-style";
      style.textContent = css;
      document.head.appendChild(style);

      const holder = document.createElement("div");
      holder.id = "demo-root";
      holder.innerHTML = markup;
      document.body.appendChild(holder);
      // Keep the app covered until the intro or a reload helper releases it.
      // The intro is shown explicitly from the walkthrough.
      document.body.classList.add("demo-intro-active");
      // A reload is a real page load. Put the refresh card back immediately,
      // before the app paints, so the load never reads as a blank screen.
      let reloading = false;
      try {
        reloading = sessionStorage.getItem("hoot.demo.reload") === "1";
        if (reloading) sessionStorage.removeItem("hoot.demo.reload");
      } catch {
        // ignore storage errors in the demo context
      }
      if (reloading) {
        document.getElementById("demo-reload")?.classList.add("is-on");
      }
      // The refresh card uses the app's quill, not the app-icon tile. The rail
      // renders after the app mounts, so fill the slot as soon as it exists.
      const fillReloadMark = () => {
        const mark = document.querySelector(
          ".hoot-rail .hoot-brand .hoot-brand-mark"
        );
        const slot = document.getElementById("demo-reload-mark");
        if (!mark || !slot) {
          window.setTimeout(fillReloadMark, 60);
          return;
        }
        slot.innerHTML = mark.outerHTML;
      };
      fillReloadMark();
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", install, { once: true });
    } else {
      install();
    }
  },
  { css: demoCss, markup: overlayMarkup }
);

// The app uses its default API URL. The demo only selects its own household.
await page.addInitScript((householdId) => {
  try {
    window.localStorage.setItem("hoot.householdId.v1", householdId);
  } catch {
    // ignore storage errors in the demo context
  }
}, HOUSEHOLD_ID);

await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForSelector(".hoot-shell", { state: "attached" });
await page.evaluate(() => document.fonts.ready);

// Warm load. The app reads the demo household from the API on mount. Reload
// once while the app is covered so the first paint is the same as later ones.
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector(".hoot-shell", { state: "attached" });
await page.evaluate(() => document.fonts.ready);
await sleep(1200);

/* ------------------------------------------------------------------ */
/* overlay helpers                                                     */
/* ------------------------------------------------------------------ */

const shot = async (name) => {
  if (process.env.DEMO_SHOTS === "0") return;
  await page.screenshot({ path: path.join(QA_DIR, `${name}.png`) });
};

const mark = (tag, title, sub = "") => {
  timeline.push({
    t: Number(((Date.now() - recordStartedAt) / 1000).toFixed(2)),
    tag,
    title,
    sub,
  });
};

const setCaption = async ({ tag, title }) => {
  mark(tag, title);
};

// Read the same state the app reads. The API reads PostgreSQL; the app's
// localStorage copy is only a cache and is not used as proof.
const snapshot = async () => {
  const response = await fetch(`${API_BASE}/api/state`, {
    headers: { "X-Household-Id": HOUSEHOLD_ID },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`API state failed: ${response.status}`);
  }
  const state = await response.json();
  const items = Array.isArray(state.items) ? state.items : [];
  return {
    state,
    items: items.length,
    purchases: items.reduce(
      (total, item) => total + (Array.isArray(item.purchases) ? item.purchases.length : 0),
      0
    ),
  };
};

const waitForApi = async (predicate, label, timeout = 8000) => {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeout) {
    last = await snapshot();
    if (predicate(last)) return last;
    await sleep(200);
  }
  throw new Error(
    `Timed out waiting for ${label} (last ${last?.items ?? "?"} items, ${last?.purchases ?? "?"} purchases)`
  );
};

const setCounts = async () => snapshot();

const collectDiff = (a, b, at, out, limit = 40) => {
  if (out.length >= limit) return;
  if (a === b) return;
  const aObj = a !== null && typeof a === "object";
  const bObj = b !== null && typeof b === "object";
  if (!aObj || !bObj || Array.isArray(a) !== Array.isArray(b)) {
    out.push(at);
    return;
  }
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(`${at}.length`);
    const shared = Math.min(a.length, b.length);
    for (let index = 0; index < shared; index += 1) {
      collectDiff(a[index], b[index], `${at}[${index}]`, out, limit);
    }
    return;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (!(key in a) || !(key in b)) {
      out.push(`${at}.${key}`);
      continue;
    }
    collectDiff(a[key], b[key], `${at}.${key}`, out, limit);
  }
};

const itemIdsOf = (state) =>
  Array.isArray(state.items) ? state.items.map((item) => item.id) : [];

const findItem = (snap, id) =>
  (snap?.state?.items ?? []).find((item) => item.id === id) ?? null;
const findPurchase = (item, id) =>
  (item?.purchases ?? []).find((purchase) => purchase.id === id) ?? null;
const allPurchaseIds = (state) =>
  (state?.items ?? []).flatMap((item) =>
    (item.purchases ?? []).map((purchase) => purchase.id)
  );
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]
  );
const money = (value) =>
  typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(2)}` : "—";
const idTag = (id) => `<span class="demo-change-id">${escapeHtml(id)}</span>`;

// Writes the three raw snapshots and a proof file next to the video. The
// hashes are computed here, outside the page, from the bytes the browser
// handed over, so the outro and the files cannot drift apart.
const writeEvidence = ({ start, item, purchase, beforeEdit, mid, end, reloads = [] }) => {
  const startIds = itemIdsOf(start.state);
  const midIds = itemIdsOf(mid.state);
  const endIds = itemIdsOf(end.state);
  const createdIds = midIds.filter((id) => !startIds.includes(id));
  const removedIds = startIds.filter((id) => !endIds.includes(id));
  const demoId = createdIds[0] ?? null;
  const startPurchaseIds = allPurchaseIds(start.state);

  const created = findItem(purchase, demoId) ?? findItem(mid, demoId);
  const createdPurchase =
    (created?.purchases ?? []).find((entry) => !startPurchaseIds.includes(entry.id)) ?? null;
  const correctedFrom = createdPurchase;
  const correctedTo = createdPurchase
    ? findPurchase(findItem(mid, demoId), createdPurchase.id)
    : null;
  const corrected = [];
  for (const field of ["date", "quantity", "price"]) {
    if (correctedFrom && correctedTo && correctedFrom[field] !== correctedTo[field]) {
      corrected.push({ field, from: correctedFrom[field] ?? null, to: correctedTo[field] ?? null });
    }
  }

  const beforeEditItem = findItem(beforeEdit, demoId);
  const midItem = findItem(mid, demoId);
  const edited = [];
  if (
    beforeEditItem &&
    midItem &&
    beforeEditItem.lastPrice !== midItem.lastPrice
  ) {
    edited.push({
      field: "lastPrice",
      from: beforeEditItem.lastPrice ?? null,
      to: midItem.lastPrice ?? null,
    });
  }

  const startWithoutDemo = {
    ...start.state,
    items: (start.state.items ?? []).filter((entry) => !createdIds.includes(entry.id)),
  };
  const differences = [];
  collectDiff(startWithoutDemo, end.state, "$", differences);

  const files = { start: "state-start.json", mid: "state-mid.json", end: "state-end.json" };
  for (const [key, name] of Object.entries(files)) {
    fs.writeFileSync(path.join(EVIDENCE_DIR, name), { start, mid, end }[key].raw);
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    storageKey: STORAGE_KEY,
    note: "Each state-*.json is the exact raw string of localStorage['hoot.state.v1'] at that moment. Each sha256 is the SHA-256 of that file, byte for byte.",
    snapshots: {
      start: { file: files.start, sha256: start.sha256, items: start.items, purchases: start.purchases },
      mid: { file: files.mid, sha256: mid.sha256, items: mid.items, purchases: mid.purchases },
      end: { file: files.end, sha256: end.sha256, items: end.items, purchases: end.purchases },
    },
    demoRecord: midItem
      ? {
          id: midItem.id,
          name: midItem.name,
          lastPrice: midItem.lastPrice ?? null,
          purchases: (midItem.purchases ?? []).map((entry) => ({
            id: entry.id,
            date: entry.date,
            quantity: entry.quantity,
            price: entry.price ?? null,
          })),
        }
      : null,
    fieldChanges: {
      added: created && createdPurchase
        ? {
            itemId: created.id,
            name: created.name,
            purchaseId: createdPurchase.id,
            date: createdPurchase.date ?? null,
            quantity: createdPurchase.quantity ?? null,
            price: createdPurchase.price ?? null,
          }
        : null,
      corrected,
      edited,
      removed: demoId
        ? { itemId: demoId, name: midItem?.name ?? created?.name ?? null, purchaseId: correctedTo?.id ?? null }
        : null,
    },
    reloadChecks: reloads.map((entry) => ({
      before: entry.before,
      after: entry.after,
      sameBytes: entry.same,
    })),
    createdItemIds: createdIds,
    removedItemIds: removedIds,
    endMatchesStartAfterDemoRowRemoved: differences.length === 0,
    differences,
  };
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, "proof.json"),
    `${JSON.stringify(payload, null, 2)}\n`
  );

  const verdict =
    end.sha256 === start.sha256
      ? "Identical to start"
      : differences.length === 0
        ? "Matches start"
        : `${differences.length} differences`;

  return {
    start: { items: start.items, purchases: start.purchases, short: start.short },
    mid: { items: mid.items, purchases: mid.purchases, short: mid.short },
    end: { items: end.items, purchases: end.purchases, short: end.short },
    verdict,
    reloads,
    changes: payload.fieldChanges,
  };
};

const normalizeForDiff = (state) => {
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.lastUpdated;
  // The revision is a concurrency counter, not content. Writes change it,
  // so it would mask a clean start-to-end comparison.
  delete copy.revision;
  if (Array.isArray(copy.items)) {
    copy.items = copy.items
      .map((item) => {
        const next = { ...item };
        delete next.updatedAt;
        next.purchases = [...(next.purchases ?? [])].sort((a, b) =>
          String(a.id).localeCompare(String(b.id))
        );
        return next;
      })
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }
  if (Array.isArray(copy.tripBatches)) {
    copy.tripBatches = [...copy.tripBatches].sort((a, b) =>
      String(a.id).localeCompare(String(b.id))
    );
  }
  if (Array.isArray(copy.household?.members)) {
    copy.household.members = [...copy.household.members].sort((a, b) =>
      String(a.id).localeCompare(String(b.id))
    );
  }
  return copy;
};

const writeDatabaseEvidence = async ({
  start,
  item,
  purchase,
  beforeEdit,
  mid,
  end,
  reloads = [],
  before = null,
}) => {
  const startIds = itemIdsOf(start.state);
  const midIds = itemIdsOf(mid.state);
  const endIds = itemIdsOf(end.state);
  const createdIds = midIds.filter((id) => !startIds.includes(id));
  const removedIds = startIds.filter((id) => !endIds.includes(id));
  const demoId = createdIds[0] ?? null;
  const startPurchaseIds = allPurchaseIds(start.state);

  const created = findItem(purchase, demoId) ?? findItem(mid, demoId);
  const createdPurchase =
    (created?.purchases ?? []).find(
      (entry) => !startPurchaseIds.includes(entry.id)
    ) ?? null;
  const correctedFrom = createdPurchase;
  const correctedTo = createdPurchase
    ? findPurchase(findItem(mid, demoId), createdPurchase.id)
    : null;
  const corrected = [];
  for (const field of ["date", "quantity", "price"]) {
    if (
      correctedFrom &&
      correctedTo &&
      correctedFrom[field] !== correctedTo[field]
    ) {
      corrected.push({
        field,
        from: correctedFrom[field] ?? null,
        to: correctedTo[field] ?? null,
      });
    }
  }

  const beforeEditItem = findItem(beforeEdit, demoId);
  const midItem = findItem(mid, demoId);
  const edited = [];
  if (
    beforeEditItem &&
    midItem &&
    beforeEditItem.lastPrice !== midItem.lastPrice
  ) {
    edited.push({
      field: "lastPrice",
      from: beforeEditItem.lastPrice ?? null,
      to: midItem.lastPrice ?? null,
    });
  }

  const startWithoutDemo = normalizeForDiff({
    ...start.state,
    items: (start.state.items ?? []).filter(
      (entry) => !createdIds.includes(entry.id)
    ),
  });
  const endComparable = normalizeForDiff(end.state);
  const differences = [];
  collectDiff(startWithoutDemo, endComparable, "$", differences);

  const dbCounts = readCounts(HOUSEHOLD_ID);
  const dbItem = demoId ? readItem(HOUSEHOLD_ID, demoId) : null;
  const dbPurchase = correctedTo
    ? readPurchase(HOUSEHOLD_ID, correctedTo.id)
    : null;

  if (
    dbCounts.activeItems !== end.items ||
    dbCounts.activePurchases !== end.purchases
  ) {
    throw new Error(
      `DB active counts ${dbCounts.activeItems}/${dbCounts.activePurchases} do not match API ${end.items}/${end.purchases}`
    );
  }
  if (!dbItem || !dbItem.isDeleted) {
    throw new Error("The demo item is not soft-deleted in PostgreSQL");
  }
  if (!dbPurchase || !dbPurchase.isDeleted) {
    throw new Error("The demo purchase is not soft-deleted in PostgreSQL");
  }
  if (!before?.item || before.item.isDeleted) {
    throw new Error("The before item read is not active in PostgreSQL");
  }
  if (!before?.purchase || before.purchase.isDeleted) {
    throw new Error("The before purchase read is not active in PostgreSQL");
  }
  if (
    before.counts.activeItems !== mid.items ||
    before.counts.activePurchases !== mid.purchases
  ) {
    throw new Error(
      `Before counts ${before.counts.activeItems}/${before.counts.activePurchases} do not match API ${mid.items}/${mid.purchases}`
    );
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    apiBase: API_BASE,
    database: DB_INFO.database,
    container: DB_INFO.container,
    householdId: HOUSEHOLD_ID,
    note: "Counts and rows are read from PostgreSQL with psql. Active rows exclude IsDeleted. The API state is the app's read model.",
    snapshots: {
      start: { items: start.items, purchases: start.purchases },
      mid: { items: mid.items, purchases: mid.purchases },
      end: { items: end.items, purchases: end.purchases },
    },
    physical: {
      items: dbCounts.rowsItems,
      purchases: dbCounts.rowsPurchases,
    },
    active: {
      items: dbCounts.activeItems,
      purchases: dbCounts.activePurchases,
    },
    demoRecord: midItem
      ? {
          id: midItem.id,
          name: midItem.name,
          lastPrice: midItem.lastPrice ?? null,
          purchases: (midItem.purchases ?? []).map((entry) => ({
            id: entry.id,
            date: entry.date,
            quantity: entry.quantity,
            price: entry.price ?? null,
          })),
        }
      : null,
    fieldChanges: {
      added:
        created && createdPurchase
          ? {
              itemId: created.id,
              name: created.name,
              purchaseId: createdPurchase.id,
              date: createdPurchase.date ?? null,
              quantity: createdPurchase.quantity ?? null,
              price: createdPurchase.price ?? null,
            }
          : null,
      corrected,
      edited,
      removed: demoId
        ? {
            itemId: demoId,
            name: midItem?.name ?? created?.name ?? null,
            purchaseId: correctedTo?.id ?? null,
          }
        : null,
    },
    reloadChecks: reloads.map((entry) => ({
      before: `${entry.before.items}/${entry.before.purchases}`,
      after: `${entry.after.items}/${entry.after.purchases}`,
      sameCounts: entry.same,
    })),
    createdItemIds: createdIds,
    removedItemIds: removedIds,
    endMatchesStartAfterDemoRowRemoved: differences.length === 0,
    differences,
    rows: { item: dbItem, purchase: dbPurchase },
    rowsBefore: {
      item: before?.item ?? null,
      purchase: before?.purchase ?? null,
    },
    countsBefore: before?.counts ?? null,
    sql: {
      counts: `SELECT count(*) FROM "Items" WHERE "HouseholdId" = '${HOUSEHOLD_ID}' AND NOT "IsDeleted";\nSELECT count(*) FROM "Purchases" WHERE "HouseholdId" = '${HOUSEHOLD_ID}' AND NOT "IsDeleted";`,
      item: demoId ? itemSql(HOUSEHOLD_ID, demoId) : null,
      purchase: correctedTo
        ? purchaseSql(HOUSEHOLD_ID, correctedTo.id)
        : null,
    },
  };
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, "db-proof.json"),
    `${JSON.stringify(payload, null, 2)}\n`
  );

  const verdict =
    differences.length === 0
      ? "Active counts match start"
      : `${differences.length} data differences`;

  return {
    start: { items: start.items, purchases: start.purchases },
    mid: { items: mid.items, purchases: mid.purchases },
    end: { items: end.items, purchases: end.purchases },
    physical: payload.physical,
    active: payload.active,
    verdict,
    reloads,
    changes: payload.fieldChanges,
    db: { rows: payload.rows, counts: dbCounts },
    sql: payload.sql,
    householdId: HOUSEHOLD_ID,
  };
};

const fillDatabaseCard = async ({ before, proof }) => {
  await page.evaluate(
    ({ before, after }) => {
      const set = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value == null ? "—" : String(value);
      };
      const money = (value) =>
        typeof value === "number" ? `$${value.toFixed(2)}` : "—";
      const purchaseLine = (row) =>
        row
          ? `${row.date} · qty ${row.quantity} · ${money(row.price)}`
          : "—";
      set("demo-db-item-id", before.item?.id);
      set("demo-db-purchase-id", before.purchase?.id);
      set("demo-db-item-price-before", money(before.item?.lastPrice));
      set("demo-db-item-price-after", money(after.rows.item?.lastPrice));
      set("demo-db-purchase-before", purchaseLine(before.purchase));
      set("demo-db-purchase-after", purchaseLine(after.rows.purchase));
      set("demo-db-items-before", before.counts.activeItems);
      set("demo-db-items-after", after.counts.activeItems);
      set("demo-db-purchases-before", before.counts.activePurchases);
      set("demo-db-purchases-after", after.counts.activePurchases);
    },
    { before, after: { rows: proof.db.rows, counts: proof.db.counts } }
  );
};

const showDatabaseCard = async ({ before, proof }) => {
  mark("Database", "Before and after.");
  await fillDatabaseCard({ before, proof });
  await showCard("demo-db");
  await sleep(2400);
  await shot("13-database");
  await sleep(4100);
};

const syncBrand = async () => {
  const brand = await page.evaluate(() => {
    const el = document.querySelector(".hoot-rail .hoot-brand");
    if (!el) return null;
    return { html: el.innerHTML };
  });
  if (!brand) return;
  await page.evaluate((brand) => {
    document.querySelectorAll(".demo-lockup").forEach((el) => {
      el.innerHTML = brand.html;
    });
    const open = document.getElementById("demo-open-lockup");
    const target = document.querySelector("#demo-erd .demo-lockup");
    if (!open || !target) return;
    open.innerHTML = brand.html;
    // The opener starts large and centered. Measure the seven-table card's
    // lockup and store the exact move, so the handoff is a fade, not a jump.
    const from = open.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    open.style.setProperty("--shift-x", `${to.x - from.x}px`);
    open.style.setProperty("--shift-y", `${to.y - from.y}px`);
    open.style.setProperty("--shift-scale", String(to.width / from.width));
  }, brand);
};

const showCard = async (id) => {
  await page.evaluate((id) => {
    document.getElementById(id)?.classList.add("is-on");
  }, id);
};

const hideCard = async (id) => {
  await page.evaluate((id) => {
    document.getElementById(id)?.classList.add("is-leaving");
  }, id);
  await sleep(500);
  await page.evaluate((id) => {
    const el = document.getElementById(id);
    el?.classList.remove("is-on", "is-leaving");
  }, id);
};

const showOpener = async ({ shotName = null } = {}) => {
  mark("Intro", "Opener");
  await showCard("demo-open");
  await sleep(900);
  await shot("01a-opener-fall");
  // Hold the finished lockup in the center before the move. It takes the
  // leaf about 2.7s to land and the wordmark to finish, so this is the full
  // logo, not the entrance.
  await sleep(shotName ? 4000 : 4300);
  if (shotName) await shot(shotName);
  // Move the large centered lockup onto the seven-table card's lockup. The app
  // stays hidden, so nothing flashes between the logo and the card.
  await page.evaluate(() =>
    document.getElementById("demo-open")?.classList.add("is-placing")
  );
  await sleep(1050);
  await shot("01c-opener-placed");
  await showCard("demo-erd");
  await sleep(250);
  await hideCard("demo-open");
};

const showErd = async ({ hold = 5600, shotName = null } = {}) => {
  mark("ERD", "Seven tables.");
  await showCard("demo-erd");
  await sleep(shotName ? 2400 : hold);
  if (shotName) {
    await shot(shotName);
    await sleep(Math.max(0, hold - 2400));
  }
  // The card is the only thing on screen until it is done. Then the app fades
  // in under it, so the first app frame is Today, not a flash before the ERD.
  await page.evaluate(() => document.body.classList.remove("demo-intro-active"));
  await hideCard("demo-erd");
};

const restoreChrome = async () => {
  await page.evaluate(() => {
    document.body.classList.remove("demo-intro-active");
    for (const id of ["demo-open", "demo-erd", "demo-reload"]) {
      document.getElementById(id)?.classList.remove("is-on", "is-leaving");
    }
  });
  await syncBrand();
  await setCounts({ pulse: false });
  await showCursor();
};

const reloadApp = async ({ shotName = null, caption = null } = {}) => {
  const before = await snapshot();
  // Mark the reload when the card appears, not after the page is back. The
  // caption then runs with the visual indicator instead of after it.
  if (caption) {
    mark(
      caption.tag,
      typeof caption.title === "function" ? caption.title(before) : caption.title
    );
  }
  await page.evaluate(() => {
    try {
      sessionStorage.setItem("hoot.demo.reload", "1");
    } catch {
      // ignore storage errors in the demo context
    }
  });
  // Paint the card on the old page before the navigation. Without this the
  // browser shows a cream frame between the app and the new document.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const el = document.getElementById("demo-reload");
        if (!el) return resolve();
        el.classList.add("is-on");
        el.style.transition = "none";
        el.style.opacity = "1";
        el.style.visibility = "visible";
        const bar = el.querySelector(".demo-reload-track span");
        if (bar) {
          bar.style.animation = "none";
          bar.style.transform = "scaleX(0)";
        }
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })
  );
  // Let the card show before the document goes away. The navigation itself
  // still paints one frame; this makes the card, not a blank, the last image.
  await sleep(180);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".hoot-shell", { state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  await sleep(shotName ? 500 : 1500);
  if (shotName) {
    await shot(shotName);
    await sleep(1000);
  }
  await restoreChrome();
  const after = await snapshot();
  return {
    before: { items: before.items, purchases: before.purchases },
    after: { items: after.items, purchases: after.purchases },
    same:
      before.items === after.items && before.purchases === after.purchases,
    beforeSnap: before,
    afterSnap: after,
  };
};

/* ------------------------------------------------------------------ */
/* human-ish cursor                                                    */
/* ------------------------------------------------------------------ */

// Fixed seed keeps the path shape close between runs, while the movement
// still varies its bow, duration and overshoot enough to read as human.
let seed = 20261208;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const cursorAt = { x: 780, y: 520 };

const buildPath = (from, to, { duration = 0, bow = null } = {}) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { points: [{ x: to.x, y: to.y }], duration: 40 };

  const sign = rand() < 0.5 ? -1 : 1;
  const curve =
    bow ?? sign * Math.min(56, Math.max(6, dist * 0.1)) * (0.5 + rand());
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = (from.x + to.x) / 2 + nx * curve;
  const cy = (from.y + to.y) / 2 + ny * curve;

  const time =
    duration || Math.min(900, Math.max(250, 210 + dist * 0.6)) * (0.86 + rand() * 0.28);
  const samples = Math.max(16, Math.round(time / 16));
  const points = [];

  for (let i = 0; i <= samples; i += 1) {
    const raw = i / samples;
    const eased = raw < 0.5 ? 4 * raw ** 3 : 1 - (-2 * raw + 2) ** 3 / 2;
    const inv = 1 - eased;
    // A light tremor in the middle of the move, damped at both ends.
    const tremor = Math.sin(eased * Math.PI) * 1.1;
    points.push({
      x:
        inv * inv * from.x +
        2 * inv * eased * cx +
        eased * eased * to.x +
        (rand() - 0.5) * tremor,
      y:
        inv * inv * from.y +
        2 * inv * eased * cy +
        eased * eased * to.y +
        (rand() - 0.5) * tremor,
    });
  }

  return { points, duration: time };
};

const animatePath = async (points, duration) => {
  await page.evaluate(
    ({ points, duration }) =>
      new Promise((resolve) => {
        const cursor = document.getElementById("demo-cursor");
        if (!cursor) return resolve();
        const started = performance.now();
        const step = () => {
          const progress = Math.min(1, (performance.now() - started) / duration);
          const index = Math.min(
            points.length - 1,
            Math.round(progress * (points.length - 1))
          );
          const point = points[index];
          cursor.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
          if (progress < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
    { points, duration }
  );
};

const glide = async (x, y) => {
  const from = { ...cursorAt };
  const dx = x - from.x;
  const dy = y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;

  const ux = dx / dist;
  const uy = dy / dist;
  // Longer moves stop just past the target, then settle back onto it.
  const overshoot = dist > 160 ? 2 + rand() * 5 : 0;
  const aim = { x: x + ux * overshoot, y: y + uy * overshoot };

  const main = buildPath(from, aim);
  await animatePath(main.points, main.duration);
  cursorAt.x = aim.x;
  cursorAt.y = aim.y;

  if (overshoot > 0) {
    const settle = buildPath(cursorAt, { x, y }, {
      duration: 110 + rand() * 70,
      bow: (rand() - 0.5) * 8,
    });
    await animatePath(settle.points, settle.duration);
    cursorAt.x = x;
    cursorAt.y = y;
  }

  await page.mouse.move(x, y);
};

// A slow 2–4 px wander while the page is being read. It keeps the pointer
// alive without making it busy, and it never crosses the content.
const drift = async (duration = 800) => {
  const from = { ...cursorAt };
  const to = {
    x: from.x + (rand() - 0.5) * 4,
    y: from.y + (rand() - 0.5) * 4,
  };
  const path = buildPath(from, to, {
    duration,
    bow: (rand() - 0.5) * 2,
  });
  await animatePath(path.points, path.duration);
  cursorAt.x = to.x;
  cursorAt.y = to.y;
  await page.mouse.move(to.x, to.y);
};

const showCursor = async () => {
  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById("demo-cursor");
    if (!cursor) return;
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    cursor.style.opacity = "1";
  }, cursorAt);
};

const cursorTo = async (locator, { fx = 0.5, fy = 0.5 } = {}) => {
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await sleep(150);
  const box = await locator.boundingBox();
  if (!box) throw new Error("Cannot point: element has no box");
  const x = box.x + box.width * fx;
  const y = box.y + box.height * fy;
  await glide(x, y);
  await sleep(90 + rand() * 110);
  return { x, y, box };
};

const ring = async (box, color = "#4e6247") => {
  if (!box) return;
  await page.evaluate(
    ({ box, color }) => {
      const el = document.getElementById("demo-ring");
      if (!el) return;
      el.style.left = `${box.x - 5}px`;
      el.style.top = `${box.y - 5}px`;
      el.style.width = `${box.width + 10}px`;
      el.style.height = `${box.height + 10}px`;
      el.style.borderColor = color;
      el.style.opacity = "1";
    },
    { box, color }
  );
  await sleep(240);
};

const hideRing = () =>
  page.evaluate(() => {
    const el = document.getElementById("demo-ring");
    if (el) el.style.opacity = "0";
  });

const ripple = async (x, y) => {
  await page.evaluate(
    ({ x, y }) => {
      const el = document.createElement("div");
      el.className = "demo-ripple";
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      document.getElementById("demo-root")?.appendChild(el);
      window.setTimeout(() => el.remove(), 760);
    },
    { x, y }
  );
};

const press = async (x, y) => {
  await page.evaluate(() => {
    document.getElementById("demo-cursor")?.classList.add("is-down");
  });
  await page.mouse.down();
  await sleep(55 + rand() * 55);
  await page.mouse.up();
  await page.evaluate(() => {
    document.getElementById("demo-cursor")?.classList.remove("is-down");
  });
  await ripple(x, y);
};

const click = async (locator, { after = 300, ringColor, fx, fy } = {}) => {
  const { x, y, box } = await cursorTo(locator, { fx, fy });
  await ring(box, ringColor);
  await sleep(90 + rand() * 120);
  await press(x, y);
  await sleep(after);
  await hideRing();
};

const humanType = async (text) => {
  for (const char of text) {
    await page.keyboard.type(char);
    let delay = 48 + rand() * 68;
    if (char === " " || char === "-" || char === ".") delay += 55;
    await sleep(delay);
  }
};

const typeInto = async (locator, text, { after = 320 } = {}) => {
  const { x, y, box } = await cursorTo(locator, { fx: 0.35 });
  await ring(box);
  await sleep(80 + rand() * 90);
  await page.mouse.click(x, y);
  await sleep(140 + rand() * 100);
  await page.keyboard.press("Control+A");
  await sleep(60);
  await page.keyboard.press("Backspace");
  await sleep(80);
  await humanType(text);
  await sleep(after);
  await hideRing();
};

const smoothScrollTo = async (selector, top) => {
  await page.evaluate(
    ({ selector, top }) => {
      const el = document.querySelector(selector);
      if (el) el.scrollTo({ top, behavior: "smooth" });
    },
    { selector, top }
  );
  await sleep(850);
};

const smoothReveal = async (selector, block = "center") => {
  await page.evaluate(
    ({ selector, block }) => {
      const el = document.querySelector(selector);
      if (el) el.scrollIntoView({ behavior: "smooth", block });
    },
    { selector, block }
  );
  await sleep(850);
};

/* ------------------------------------------------------------------ */
/* the walkthrough                                                     */
/* ------------------------------------------------------------------ */

const startSnap = await snapshot();
await syncBrand();
await showOpener({ shotName: "01-intro" });
await showErd({ shotName: "01b-erd" });
await showCursor();

// Today
await setCaption({
  tag: "Today",
  tone: "read",
  step: 1,
  title: "Today shows what is due.",
  sub: "Every row is one household item. Urgency is computed from that item's own purchase intervals.",
  sql: "18 items · 52 purchases in the local ledger",
});
await cursorTo(page.locator(".hoot-stream-row").first());
await sleep(500);
await cursorTo(page.locator(".hoot-stream-row").nth(4));
await drift(900);
await sleep(2100);
await shot("02-today");

// Shop
await click(page.locator(".hoot-rail-link", { hasText: "Shop" }), { after: 80 });
await setCaption({
  tag: "Shop",
  tone: "read",
  step: 2,
  title: "Shop sorts the plan by aisle.",
  sub: "Each check stages an item in the cart; finishing the trip commits the purchases as one batch.",
  sql: "planned items grouped by aisle · cart state kept separately",
});
await cursorTo(page.locator(".hoot-shop-row").first());
await drift(800);
await sleep(3100);

// Planning
await click(page.locator(".hoot-rail-link", { hasText: "Planning" }), { after: 80 });
await setCaption({
  tag: "Planning",
  tone: "read",
  step: 3,
  title: "Planning shows the next two weeks.",
  sub: "Upcoming trips can be staged without writing a purchase before it happens.",
  sql: "forecast rows derived from the same prediction provider",
});
await cursorTo(page.locator("[data-testid='planning-summary-strip']"));
await drift(800);
await sleep(2700);

// Catalog
await click(page.locator(".hoot-rail-link", { hasText: "Catalog" }), { after: 80 });
await setCaption({
  tag: "Catalog",
  tone: "read",
  step: 4,
  title: "The catalog lists every item.",
  sub: "Search, filter, sort, or change a cell directly. The table and the stored record stay in sync.",
  sql: "18 household items · each with its own purchase history",
});
await cursorTo(page.getByLabel("Est. price for Extra Virgin Olive Oil"));
await sleep(800);
await cursorTo(page.getByLabel("Store for Honeycrisp Apples"));
await drift(800);
await sleep(2200);
await shot("03-catalog");

// New item — barcode intake
await setCaption({
  tag: "New item",
  tone: "write",
  step: 5,
  title: "Add an item from a barcode.",
  sub: "Product lookup fills brand, pack size, price, nutrition, and allergens before anything is saved.",
  sql: "items · new row supplied by a product lookup",
});
await click(page.locator(".hoot-rail-add"), { after: 800 });
await sleep(700);
await click(page.locator(".hoot-sample-chip", { hasText: "Cinnamon Oat Cereal" }), {
  after: 900,
});
await sleep(800);
await shot("04-insert-lookup");

await setCaption({
  tag: "New item",
  tone: "write",
  step: 5,
  title: "Check the details and save.",
  sub: "A 21-day cycle fits this household staple. The new row is written when the form is submitted.",
  sql: "INSERT INTO items (…) · baseline_days = 21",
});
await typeInto(page.locator("#hoot-item-baseline"), "21");
await page.evaluate(() => {
  const dialog = document.querySelector(".hoot-dialog");
  if (dialog) dialog.scrollTo({ top: dialog.scrollHeight, behavior: "smooth" });
});
await sleep(900);
await shot("05-insert-form");
await click(page.locator(".hoot-dialog-footer button[type='submit']"), { after: 950 });
const itemSnap = await waitForApi(
  (snap) =>
    itemIdsOf(snap.state).some((id) => !itemIdsOf(startSnap.state).includes(id)),
  "new item in PostgreSQL"
);
const createdId =
  itemIdsOf(itemSnap.state).find((id) => !itemIdsOf(startSnap.state).includes(id)) ?? "";
await sleep(1500);

// New item — in the ledger, first purchase
await setCaption({
  tag: "New item",
  tone: "write",
  step: 6,
  title: "The item is in PostgreSQL.",
  sub: "It gets its own cold-start prediction in the inspector, without a page reload.",
  sql: "SELECT * FROM items WHERE id = ?",
});
const itemTitle = await cursorTo(page.locator(".hoot-inspector-title"));
  await ring(itemTitle.box);
  await drift(600);
  await sleep(1400);
  await hideRing();
await shot("06-insert-item");

await setCaption({
  tag: "New item",
  tone: "write",
  step: 6,
  title: "Log the first purchase.",
  sub: "Logging a purchase appends a dated child row and recalibrates the interval.",
  sql: "INSERT INTO purchases (item_id, date, quantity, price)",
});
await click(
  page.locator(".hoot-catalog-drawer .hoot-inspector-actions button.hoot-btn-primary"),
  { after: 850 }
);
const purchaseSnap = await waitForApi(
  (snap) =>
    (findItem(snap, createdId)?.purchases ?? []).some(
      (entry) => !allPurchaseIds(startSnap.state).includes(entry.id)
    ),
  "first purchase in PostgreSQL"
);
const loggedPurchase = (findItem(purchaseSnap, createdId)?.purchases ?? []).find(
  (entry) => !allPurchaseIds(startSnap.state).includes(entry.id)
);
const firstPurchaseRow = await cursorTo(
  page.locator(".hoot-purchase-row").first()
);
await ring(firstPurchaseRow.box);
await drift(500);
await sleep(1000);
await hideRing();
await shot("07-insert-purchase");

// The toast sits behind the open drawer, so step out, dismiss it, and return.
await click(page.locator(".hoot-catalog-drawer .hoot-inspector-back"), { after: 650 });
await click(page.getByRole("button", { name: "Dismiss notification" }), { after: 480 });
await click(page.getByRole("button", { name: "Inspect Cinnamon Oat Cereal" }), {
  after: 850,
});

// Correction — a purchase, updated in place
await smoothReveal(".hoot-purchase-row");
await setCaption({
  tag: "Correction",
  tone: "edit",
  step: 7,
  title: "Fix the purchase.",
  sub: "Date, quantity, and price stay attached to the same purchase row — an update, not a delete-and-reinsert.",
  sql: "UPDATE purchases SET date = ?, quantity = 2, price = 9.98 WHERE id = ?",
});
await click(
  page
    .locator(".hoot-purchase-row")
    .first()
    .getByRole("button", { name: /^Edit purchase/ }),
  { after: 800 }
);
await smoothReveal(".hoot-purchase-editor", "center");
await sleep(400);

const purchaseDate = new Date();
purchaseDate.setDate(purchaseDate.getDate() - 16);
const purchaseDateIso = [
  purchaseDate.getFullYear(),
  String(purchaseDate.getMonth() + 1).padStart(2, "0"),
  String(purchaseDate.getDate()).padStart(2, "0"),
].join("-");

await typeInto(page.locator(".hoot-purchase-editor input[type='number']").first(), "2");
await typeInto(page.locator(".hoot-purchase-editor input[type='number']").nth(1), "9.98");
await cursorTo(page.locator(".hoot-purchase-editor input[type='date']"));
await page.locator(".hoot-purchase-editor input[type='date']").fill(purchaseDateIso);
await sleep(450);
await shot("08-update-purchase");

await click(page.locator(".hoot-purchase-editor button[type='submit']"), { after: 700 });
await waitForApi(
  (snap) => {
    const purchase = findPurchase(
      findItem(snap, createdId),
      loggedPurchase?.id ?? ""
    );
    return (
      purchase &&
      purchase.date === purchaseDateIso &&
      purchase.quantity === 2 &&
      purchase.price === 9.98
    );
  },
  "corrected purchase in PostgreSQL"
);
await smoothReveal(".hoot-purchase-row");
const editedPurchaseRow = await cursorTo(
  page.locator(".hoot-purchase-row").first()
);
await ring(editedPurchaseRow.box);
await drift(450);
await sleep(850);
await hideRing();
await smoothScrollTo(".hoot-catalog-drawer", 0);
await setCaption({
  tag: "Correction",
  tone: "edit",
  step: 7,
  title: "The forecast follows the data.",
  sub: "Correcting the date and quantity moves the item into Due Soon — no manual date edit.",
  sql: "recomputed from the updated purchase rows",
});
await cursorTo(page.locator("[data-testid='inspector-prediction-summary']"));
const summaryBox = await page
  .locator("[data-testid='inspector-prediction-summary']")
  .boundingBox();
await ring(summaryBox);
await drift(650);
await sleep(1650);
await shot("09-update-forecast");
await hideRing();

// Inline edit — a catalog cell
await click(page.locator(".hoot-catalog-drawer .hoot-inspector-back"), { after: 700 });
await setCaption({
  tag: "Inline edit",
  tone: "edit",
  step: 8,
  title: "Edit the price in the catalog.",
  sub: "A catalog cell saves on blur — the row updates, with no separate save screen or stale copy.",
  sql: "UPDATE items SET last_price = 5.49 WHERE id = ?",
});
const beforeEditSnap = await snapshot();
await typeInto(page.getByLabel("Est. price for Cinnamon Oat Cereal"), "5.49");
await page.keyboard.press("Enter");
await waitForApi(
  (snap) => findItem(snap, createdId)?.lastPrice === 5.49,
  "price edit in PostgreSQL"
);
await cursorTo(page.getByLabel("Est. price for Cinnamon Oat Cereal"));
await ring(await page.getByLabel("Est. price for Cinnamon Oat Cereal").boundingBox());
await drift(450);
await sleep(750);
await hideRing();
await shot("10-update-inline");

// Read the same two rows before the delete. These values fill the closing
// Before/After card and are written to db-proof.json.
const beforeDb = {
  item: readItem(HOUSEHOLD_ID, createdId),
  purchase: loggedPurchase?.id
    ? readPurchase(HOUSEHOLD_ID, loggedPurchase.id)
    : null,
  counts: readCounts(HOUSEHOLD_ID),
};
if (!beforeDb.item || beforeDb.item.isDeleted) {
  throw new Error("The item is not active before the delete");
}
if (!beforeDb.purchase || beforeDb.purchase.isDeleted) {
  throw new Error("The purchase is not active before the delete");
}

// Reload 1 — the inline edit survives a full page load. The mid snapshot is
// taken after this load, so the peak state is the canonical one.
const reload1 = await reloadApp({
  shotName: "11-reload",
  caption: { tag: "Refresh", title: "Reload. The row is still there." },
});
const midSnap = reload1.afterSnap;
await cursorTo(page.getByLabel("Est. price for Cinnamon Oat Cereal"));
await ring(await page.getByLabel("Est. price for Cinnamon Oat Cereal").boundingBox());
await drift(700);
await sleep(2000);
await hideRing();
await shot("11-reload-kept");

// Cleanup — removal with the exact row in view
await setCaption({
  tag: "Cleanup",
  tone: "remove",
  step: 9,
  title: "Delete the test item.",
  sub: "Search narrows the ledger from 19 items to the one row that will be removed.",
  sql: "SELECT * FROM items WHERE name LIKE 'Cinnamon%'",
});
await typeInto(page.locator("#catalog-search-input"), "cinnamon", { after: 650 });
await sleep(700);
await shot("11-delete-found");

await setCaption({
  tag: "Cleanup",
  tone: "remove",
  step: 9,
  title: "Removal takes the purchase with it.",
  sub: "One confirmation deletes the item; its purchase row cascades. Items return to 18, purchases to 52.",
  sql: "DELETE FROM items WHERE id = ? · purchases cascade",
});
await click(page.getByRole("button", { name: "Delete Cinnamon Oat Cereal" }), {
  after: 650,
});
await click(page.getByRole("button", { name: "Confirm delete Cinnamon Oat Cereal" }), {
  // The row collapses on confirm, so drop the ring with the press. A hold
  // leaves it floating over the empty table or the next button.
  after: 0,
  ringColor: "#9a3420",
});
await waitForApi(
  (snap) => !itemIdsOf(snap.state).includes(createdId),
  "delete in PostgreSQL"
);
await sleep(700);

// Reload 2 — the removal also survives a full page load
const reload2 = await reloadApp({
  shotName: "12-reload",
  caption: {
    tag: "Refresh",
    title: (before) =>
      `Reload. ${before.items} items, ${before.purchases} purchases.`,
  },
});
const endSnap = reload2.afterSnap;
await typeInto(page.locator("#catalog-search-input"), "cinnamon", { after: 600 });
await sleep(1000);
await shot("12-delete-refresh");
await page.locator("#catalog-search-input").fill("");
await sleep(1800);
await shot("12-delete-done");
const railCount = await cursorTo(page.locator(".hoot-rail-count"));
await ring(railCount.box);
await drift(400);
await sleep(750);
await hideRing();

// The closing card reads the same rows before and after the delete. It ends
// the video; there is no separate counts slide.
const proof = await writeDatabaseEvidence({
  start: startSnap,
  item: itemSnap,
  purchase: purchaseSnap,
  beforeEdit: beforeEditSnap,
  mid: midSnap,
  end: endSnap,
  reloads: [reload1, reload2],
  before: beforeDb,
});
await showDatabaseCard({ before: beforeDb, proof });

const video = page.video();
await context.close();
const webmPath = path.join(OUT_DIR, "hoot-data-demo.webm");
await video.saveAs(webmPath);
await browser.close();
if (serverChild) serverChild.kill();
fs.rmSync(RAW_DIR, { recursive: true, force: true });

fs.writeFileSync(
  path.join(EVIDENCE_DIR, "timeline.json"),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), captions: timeline }, null, 2)}\n`
);

console.log(`Recorded ${webmPath}`);
console.log(`Timeline marks: ${timeline.length}`);
console.log(
  `Reload counts: ${reload1.before.items}/${reload1.before.purchases} -> ${reload1.after.items}/${reload1.after.purchases} (${reload1.same ? "same" : "changed"}); ${reload2.before.items}/${reload2.before.purchases} -> ${reload2.after.items}/${reload2.after.purchases} (${reload2.same ? "same" : "changed"})`
);
console.log(`Page errors: ${consoleErrors.length}`);
for (const message of consoleErrors.slice(0, 5)) console.log(`  ${message}`);
