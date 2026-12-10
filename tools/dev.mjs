/**
 * Starts the Hoot development stack.
 *
 * 1. Reuse the .NET API on :5002, or start it and wait until it answers.
 * 2. Reuse a Vite server that is already running for this project, or start
 *    one.
 *
 * Usage:
 *   npm run dev
 *
 * Ctrl+C stops the processes that this script started. It leaves an API that
 * was already running alone.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const apiBase = "http://127.0.0.1:5002";
const apiHealth = `${apiBase}/api/households`;
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const frontendRoot = path.join(root, "frontend");
// Vite 8 writes one lock record per dev server, with its URLs and PID.
const viteLockDirs = [
  path.join(root, "node_modules", ".vite", "lock"),
  path.join(frontendRoot, "node_modules", ".vite", "lock"),
];
const isWindows = process.platform === "win32";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message) => console.log(`[dev] ${message}`);

let api = null;
let web = null;
let stopping = false;

function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (isWindows) {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    return;
  }
  try {
    child.kill("SIGTERM");
  } catch {
    // process already gone
  }
}

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  log("Stopping...");
  stop(web);
  stop(api);
  process.exit(code);
}

function fail(message) {
  console.error(`[dev] ${message}`);
  shutdown(1);
}

async function apiReady() {
  try {
    const response = await fetch(apiHealth, {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

function findRunningVite() {
  for (const lockDir of viteLockDirs) {
    let files = [];
    try {
      files = fs.readdirSync(lockDir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const record = JSON.parse(fs.readFileSync(path.join(lockDir, file), "utf8"));
        if (record?.command !== "dev") continue;
        if (!record.pid || !processAlive(record.pid)) continue;
        if (path.resolve(record.root) !== frontendRoot) continue;
        const url = record.urls?.local?.[0] ?? record.urls?.network?.[0];
        if (url) return { url, pid: record.pid };
      } catch {
        // ignore unreadable lock files
      }
    }
  }
  return null;
}

async function viteAnswers(url) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
      if (response.ok) {
        const body = await response.text();
        if (body.includes("@vite/client") || body.includes("/src/main.tsx")) {
          return true;
        }
      }
    } catch {
      // keep waiting for a server that is still starting
    }
    await sleep(400);
  }
  return false;
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

if (!fs.existsSync(viteBin)) {
  fail(`Missing ${viteBin}. Run npm install first.`);
}

if (await apiReady()) {
  log(`Using the API already running at ${apiBase}.`);
} else {
  log(`Starting the .NET API at ${apiBase}...`);
  api = spawn("dotnet", ["run", "--project", "backend", "--urls", apiBase], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: process.env.ASPNETCORE_ENVIRONMENT ?? "Development",
    },
  });
  api.on("error", (error) => {
    fail(`Could not start dotnet: ${error.message}`);
  });
  api.on("exit", (code) => {
    if (!stopping) {
      fail(`The API stopped${code === null ? "" : ` with code ${code}`}.`);
    }
  });

  const deadline = Date.now() + 90_000;
  while (!(await apiReady())) {
    if (api.exitCode !== null) {
      // The exit handler has already reported the failure.
      break;
    }
    if (Date.now() > deadline) {
      fail(`The API did not answer at ${apiBase} within 90 seconds. Check the API log above.`);
      break;
    }
    await sleep(500);
  }
  if (!stopping) log("The API is ready.");
}

if (!stopping) {
  let reusedVite = false;
  const running = findRunningVite();
  if (running && (await viteAnswers(running.url))) {
    log(`Vite is already running at ${running.url} (PID ${running.pid}). Reusing it.`);
    log("The development stack is ready. Press Ctrl+C to stop the processes this script started.");
    reusedVite = true;
    // Keep the API (and this script) up while the reused Vite server serves.
    setInterval(() => {}, 1 << 30);
  } else if (running) {
    log(`Vite has a lock for ${running.url}, but it does not answer. Starting Vite...`);
  } else {
    log("Starting Vite...");
  }

  if (!reusedVite) {
    web = spawn(
      process.execPath,
      [viteBin, "--config", "frontend/vite.config.ts"],
      {
        cwd: root,
        stdio: "inherit",
        env: process.env,
      }
    );
    web.on("error", (error) => {
      fail(`Could not start Vite: ${error.message}`);
    });
    web.on("exit", (code) => {
      if (!stopping) {
        if (code === 0) {
          shutdown(0);
        } else {
          fail(`Vite stopped with code ${code}.`);
        }
      }
    });
  }
}
