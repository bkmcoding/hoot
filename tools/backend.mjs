/**
 * Starts, stops, and inspects the Hoot backend for local demos.
 *
 * Usage:
 *   node tools/backend.mjs start
 *   node tools/backend.mjs stop [--keep-db]
 *   node tools/backend.mjs restart
 *   node tools/backend.mjs status
 *   node tools/backend.mjs logs
 *
 * The API runs on http://127.0.0.1:5002. PostgreSQL runs in the
 * `hoot-postgres` Docker container from docker-compose.yml, or in a local
 * PostgreSQL that already listens on port 5432. The tool leaves an external
 * PostgreSQL alone.
 *
 * The tool only stops an API process that it started. The PID and log live
 * under .quality/, which is ignored by git.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

const ROOT = process.cwd();
const API_URL = (process.env.HOOT_API_URL ?? "http://127.0.0.1:5002").replace(
  /\/+$/,
  ""
);
const HEALTH_URL = `${API_URL}/api/health`;
const CONTAINER = process.env.HOOT_DB_CONTAINER ?? "hoot-postgres";
const DB_PORT = Number(process.env.HOOT_DB_PORT ?? 5432);
const API_PROJECT = process.env.HOOT_API_PROJECT ?? "backend";
const STATE_DIR = path.join(ROOT, ".quality");
const STATE_FILE = path.join(STATE_DIR, "backend.json");
const LOG_FILE = path.join(STATE_DIR, "backend.log");
const isWindows = process.platform === "win32";
const command = process.argv[2] ?? "status";
const keepDb = process.argv.slice(3).includes("--keep-db");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message) => console.log(`[backend] ${message}`);

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return null;
  }
}

function writeState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}

function clearState() {
  try {
    fs.rmSync(STATE_FILE, { force: true });
  } catch {
    // ignore
  }
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

async function apiHealthy() {
  try {
    const response = await fetch(HEALTH_URL, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function dockerReady() {
  const result = spawnSync("docker", ["compose", "version"], {
    cwd: ROOT,
    stdio: "ignore",
  });
  return result.status === 0;
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port, timeout: 800 });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function runDocker(args) {
  return spawnSync("docker", ["compose", ...args], {
    cwd: ROOT,
    stdio: "inherit",
    encoding: "utf8",
  });
}

/**
 * Returns "healthy", "starting", "unhealthy", "stopped", or "missing".
 * Docker keeps the last health value on a stopped container, so check
 * State.Running as well.
 */
function dbHealth() {
  const result = spawnSync(
    "docker",
    [
      "inspect",
      "--format",
      "{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}",
      CONTAINER,
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) return "missing";

  const [running, health] = (result.stdout ?? "").trim().split("|");
  if (running !== "true") return "stopped";
  if (health === "none") {
    const ready = spawnSync(
      "docker",
      ["exec", CONTAINER, "pg_isready", "-U", "postgres", "-d", "hoot"],
      { stdio: "ignore" }
    );
    return ready.status === 0 ? "healthy" : "starting";
  }
  return health || "unknown";
}

function fail(message, code = 1) {
  console.error(`[backend] ${message}`);
  process.exit(code);
}

function printLogTail(lines = 40) {
  try {
    const content = fs.readFileSync(LOG_FILE, "utf8").trimEnd().split(/\r?\n/);
    console.error(content.slice(-lines).join("\n"));
  } catch {
    // no log yet
  }
}

async function waitForDatabase() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const health = dbHealth();
    if (health === "healthy") {
      log("PostgreSQL is ready.");
      return;
    }
    if (health === "unhealthy") {
      fail("PostgreSQL reports unhealthy. Run `docker compose logs db` for details.");
    }
    await sleep(1000);
  }

  fail("PostgreSQL did not become healthy within 60 seconds.");
}

async function ensureDatabase() {
  const health = dbHealth();

  if (health === "healthy") {
    log(`PostgreSQL is ready (${CONTAINER}).`);
    return;
  }

  if (health === "unhealthy") {
    fail("PostgreSQL reports unhealthy. Run `docker compose logs db` for details.");
  }

  if (health === "starting" || health === "unknown") {
    log("Waiting for PostgreSQL...");
    await waitForDatabase();
    return;
  }

  if (await portOpen(DB_PORT)) {
    log(
      `PostgreSQL is already listening on 127.0.0.1:${DB_PORT}; using it and leaving it alone.`
    );
    return;
  }

  if (!dockerReady()) {
    fail(
      "PostgreSQL is not running and Docker is not available. Start PostgreSQL or Docker Desktop, then try again."
    );
  }

  log(`Starting PostgreSQL (${CONTAINER})...`);
  const started = runDocker(["up", "-d", "db"]);
  if (started.status !== 0) {
    fail("Could not start PostgreSQL. Check that Docker Desktop is running.");
  }

  await waitForDatabase();
}

async function stopApi(pid) {
  if (!processAlive(pid)) return false;

  if (isWindows) {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // already gone
      }
    }
  }

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (!processAlive(pid)) return true;
    await sleep(200);
  }

  if (!isWindows) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // already gone
      }
    }
  }

  return !processAlive(pid);
}

async function startApi() {
  const existing = readState();
  if (existing?.pid && !processAlive(existing.pid)) {
    clearState();
  }

  if (await apiHealthy()) {
    const state = readState();
    if (state?.pid && processAlive(state.pid)) {
      log(`The API is already running at ${API_URL} (PID ${state.pid}).`);
    } else {
      log(
        `The API is already running at ${API_URL}. It was not started by this tool.`
      );
    }
    return;
  }

  if (existing?.pid && processAlive(existing.pid)) {
    log(`Stopping the stale API process (PID ${existing.pid})...`);
    await stopApi(existing.pid);
    clearState();
  }

  const dotnet = spawnSync("dotnet", ["--version"], { stdio: "ignore" });
  if (dotnet.status !== 0) {
    fail("The .NET SDK is not available. Install it, then try again.");
  }

  fs.mkdirSync(STATE_DIR, { recursive: true });
  const out = fs.openSync(LOG_FILE, "a");
  fs.writeSync(out, `\n--- ${new Date().toISOString()} ---\n`);
  log(`Starting the API at ${API_URL}...`);

  const child = spawn(
    "dotnet",
    ["run", "--project", API_PROJECT, "--urls", API_URL],
    {
      cwd: ROOT,
      detached: true,
      stdio: ["ignore", out, out],
      env: {
        ...process.env,
        ASPNETCORE_ENVIRONMENT:
          process.env.ASPNETCORE_ENVIRONMENT ?? "Development",
        ASPNETCORE_URLS: API_URL,
      },
    }
  );
  child.unref();
  fs.closeSync(out);

  if (!child.pid) {
    fail("Could not start the API process.");
  }

  writeState({
    pid: child.pid,
    apiUrl: API_URL,
    startedAt: new Date().toISOString(),
    logFile: LOG_FILE,
  });

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (await apiHealthy()) {
      log("The API is ready.");
      return;
    }
    if (!processAlive(child.pid)) {
      printLogTail();
      clearState();
      fail("The API stopped before it became ready. See the log above.");
    }
    await sleep(500);
  }

  await stopApi(child.pid);
  clearState();
  printLogTail();
  fail("The API did not answer within 90 seconds.");
}

async function stopDatabase() {
  const health = dbHealth();

  if (
    health === "healthy" ||
    health === "unhealthy" ||
    health === "starting" ||
    health === "unknown"
  ) {
    if (!dockerReady()) {
      log("Docker is not available; PostgreSQL was not changed.");
      return;
    }

    log(`Stopping PostgreSQL (${CONTAINER})...`);
    const result = runDocker(["stop", "db"]);
    if (result.status !== 0) {
      fail("Could not stop PostgreSQL.");
    }
    log("PostgreSQL stopped.");
    return;
  }

  if (await portOpen(DB_PORT)) {
    log(
      `PostgreSQL is listening on 127.0.0.1:${DB_PORT} outside this tool; leaving it running.`
    );
    return;
  }

  log("PostgreSQL is not running.");
}

async function status() {
  const state = readState();
  const api = await apiHealthy();
  const health = dbHealth();
  const managed = Boolean(state?.pid && processAlive(state.pid));
  const external =
    health !== "healthy" &&
    health !== "unhealthy" &&
    health !== "starting" &&
    health !== "unknown"
      ? await portOpen(DB_PORT)
      : false;
  const dbLabel =
    health === "healthy"
      ? "healthy"
      : health === "unhealthy"
        ? "unhealthy"
        : health === "starting"
          ? "starting"
          : external
            ? `listening on ${DB_PORT}`
            : "not running";
  const dbDetail =
    health === "healthy" ||
    health === "unhealthy" ||
    health === "starting" ||
    health === "unknown"
      ? CONTAINER
      : external
        ? "external"
        : CONTAINER;

  console.log("");
  console.log(
    `API    ${api ? "healthy" : "not running"}  ${API_URL}${
      managed ? `  PID ${state.pid} (managed)` : ""
    }`
  );
  console.log(`DB     ${dbLabel}  ${dbDetail}`);
  console.log(`Log    ${path.relative(ROOT, LOG_FILE)}`);
  console.log("");
}

function logs() {
  try {
    const content = fs.readFileSync(LOG_FILE, "utf8").trim();
    if (!content) {
      log("The API log is empty.");
      return;
    }
    console.log(content.split(/\r?\n/).slice(-80).join("\n"));
  } catch {
    log("No API log yet. Start the backend with `npm run backend:start`.");
  }
}

async function start() {
  await ensureDatabase();
  await startApi();
  await status();
}

async function stop() {
  const state = readState();
  const api = await apiHealthy();

  if (api) {
    if (state?.pid && processAlive(state.pid)) {
      log(`Stopping the API (PID ${state.pid})...`);
      await stopApi(state.pid);
      if (await apiHealthy()) {
        fail("The API is still answering. Stop it manually.");
      }
      clearState();
      log("The API stopped.");
    } else {
      fail(
        "The API is running but was not started by this tool. Stop it in its terminal first."
      );
    }
  } else if (state?.pid && processAlive(state.pid)) {
    log(`Stopping the API process (PID ${state.pid})...`);
    await stopApi(state.pid);
    clearState();
    log("The API stopped.");
  } else {
    log("The API is not running.");
    clearState();
  }

  if (keepDb) {
    log("Leaving PostgreSQL running (--keep-db).");
    return;
  }

  await stopDatabase();
}

async function restart() {
  const state = readState();
  const api = await apiHealthy();

  if (api) {
    if (!state?.pid || !processAlive(state.pid)) {
      fail(
        "The API is running but was not started by this tool. Stop it in its terminal first."
      );
    }
    log(`Restarting the API (PID ${state.pid})...`);
    await stopApi(state.pid);
    clearState();
    if (await apiHealthy()) {
      fail("The API is still answering. Stop it manually.");
    }
  } else if (state?.pid && processAlive(state.pid)) {
    log(`Stopping the API process (PID ${state.pid})...`);
    await stopApi(state.pid);
    clearState();
  } else {
    clearState();
  }

  await ensureDatabase();
  await startApi();
  await status();
}

if (command === "start") {
  await start();
} else if (command === "stop") {
  await stop();
} else if (command === "restart") {
  await restart();
} else if (command === "status") {
  await status();
} else if (command === "logs") {
  logs();
} else {
  console.log(
    "Usage: node tools/backend.mjs <start|stop|restart|status|logs> [--keep-db]"
  );
  process.exit(command === "help" || command === "--help" ? 0 : 1);
}
