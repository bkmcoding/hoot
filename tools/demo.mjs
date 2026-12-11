/**
 * Starts the full Hoot demo: PostgreSQL, the API, and Vite.
 *
 * Usage:
 *   npm run demo [-- --keep-backend]
 *
 * Ctrl+C stops Vite and the backend that this command started. An API that
 * was already running is left alone. Use --keep-backend to leave the backend
 * running after Vite exits.
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const isWindows = process.platform === "win32";

const ROOT = process.cwd();
const backend = path.join(ROOT, "tools", "backend.mjs");
const dev = path.join(ROOT, "tools", "dev.mjs");
const keepBackend = process.argv.includes("--keep-backend");
let child = null;
let stopping = false;

const started = spawnSync(process.execPath, [backend, "start"], {
  cwd: ROOT,
  stdio: "inherit",
});
if (started.status !== 0) {
  process.exit(started.status ?? 1);
}

function stopDev() {
  if (!child || child.exitCode !== null) return;

  if (isWindows) {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    try {
      child.kill("SIGTERM");
    } catch {
      // already gone
    }
  }
}

function finish(code = 0) {
  if (stopping) return;
  stopping = true;

  stopDev();

  if (!keepBackend) {
    console.log("[demo] Stopping the backend...");
    spawnSync(process.execPath, [backend, "stop"], {
      cwd: ROOT,
      stdio: "inherit",
    });
  } else {
    console.log("[demo] Leaving the backend running (--keep-backend).");
  }

  process.exit(code);
}

child = spawn(process.execPath, [dev], {
  cwd: ROOT,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal === "SIGINT" || signal === "SIGTERM") {
    finish(0);
    return;
  }
  finish(code ?? 0);
});

child.on("error", (error) => {
  console.error(`[demo] Could not start the dev server: ${error.message}`);
  finish(1);
});

process.on("SIGINT", () => finish(0));

process.on("SIGTERM", () => finish(0));
