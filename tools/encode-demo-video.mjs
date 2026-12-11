/**
 * Encodes the recorded WebM and trims the blank lead-in.
 *
 * The recorder warms the stored state with one reload before the intro. That
 * reload costs about three seconds of cream at the start of the raw video.
 * This tool cuts that lead, encodes H.264, and shifts the scene timeline so
 * the SRT and handout describe the final video.
 *
 * Usage:
 *   node tools/encode-demo-video.mjs
 *
 * Set DEMO_TRIM to change the cut (seconds). The default is 3.05.
 * Set FFMPEG_DIR or FFMPEG if the ffmpeg binary is elsewhere.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DEMO = path.join(ROOT, "demo");
const WEBM = path.join(DEMO, "hoot-data-demo.webm");
const SILENT = path.join(DEMO, "hoot-data-demo-silent.mp4");
const TIMELINE = path.join(DEMO, "evidence", "timeline.json");

// The opener starts at the first mark. Cut just before it, so the leaf is
// never clipped. DEMO_TRIM still overrides the guess.
const timeline = JSON.parse(fs.readFileSync(TIMELINE, "utf8"));
const firstMark = Number(timeline.captions?.[0]?.t ?? 0);
const existingTrim = Number(timeline.trimStart ?? NaN);
const TRIM = Number(
  process.env.DEMO_TRIM ??
    (Number.isFinite(existingTrim)
      ? existingTrim
      : Math.max(0, firstMark - 0.15))
);

const ffmpegDir =
  process.env.FFMPEG_DIR ||
  path.join(
    process.env.LOCALAPPDATA ?? "",
    "Microsoft",
    "WinGet",
    "Packages",
    "Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe",
    "ffmpeg-8.0.1-full_build",
    "bin"
  );
const FFMPEG = process.env.FFMPEG ?? path.join(ffmpegDir, "ffmpeg.exe");
const FFPROBE = process.env.FFPROBE ?? path.join(ffmpegDir, "ffprobe.exe");

if (!fs.existsSync(WEBM)) {
  throw new Error(`Missing ${WEBM}. Record the video first.`);
}
if (!fs.existsSync(TIMELINE)) {
  throw new Error(`Missing ${TIMELINE}. Record the video first.`);
}

const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} failed\n${result.stderr ?? ""}`);
  }
  return result.stdout ?? "";
};

run(FFMPEG, [
  "-y",
  "-v",
  "error",
  "-ss",
  String(TRIM),
  "-i",
  WEBM,
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "20",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  "-an",
  SILENT,
]);

const duration = Number(
  run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    SILENT,
  ]).trim()
);

if (!timeline.trimStart) {
  timeline.captions = timeline.captions.map((entry) => ({
    ...entry,
    t: Math.max(0.05, Number((entry.t - TRIM).toFixed(2))),
  }));
  timeline.trimStart = TRIM;
  timeline.generatedAt = new Date().toISOString();
  fs.writeFileSync(TIMELINE, `${JSON.stringify(timeline, null, 2)}\n`);
  console.log(`Shifted timeline by -${TRIM}s`);
} else {
  console.log(`Timeline already shifted by ${timeline.trimStart}s; left unchanged`);
}

console.log(`Wrote ${SILENT} (${duration.toFixed(2)}s)`);
