/**
 * Builds the final Hoot demo video and its SRT.
 *
 * The tour has no voiceover. This tool synthesizes a soft, sparse music bed
 * (warm pad, low bass, quiet bell notes), mixes it under the video at a low
 * level, and writes the captions from demo/captions.json.
 *
 * Usage:
 *   node tools/build-demo-video.mjs
 *
 * Set FFMPEG_DIR or FFMPEG if the ffmpeg binary is elsewhere.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const DEMO = path.join(ROOT, "demo");
const EVIDENCE = path.join(DEMO, "evidence");
const SILENT = path.join(DEMO, "hoot-data-demo-silent.mp4");
const OUTPUT = path.join(DEMO, "hoot-data-demo.mp4");
const SRT = path.join(DEMO, "hoot-data-demo.srt");
const MUSIC = path.join(os.tmpdir(), "hoot-demo-music.pcm");
const SAMPLE_RATE = 48_000;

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

const run = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} failed\n${result.stdout ?? ""}\n${result.stderr ?? ""}`
    );
  }
  return result.stdout ?? "";
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const normalize = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

const timeline = readJson(path.join(EVIDENCE, "timeline.json")).captions ?? [];
const captions = readJson(path.join(DEMO, "captions.json"));
if (!timeline.length) throw new Error("timeline.json has no captions");
if (!fs.existsSync(SILENT)) {
  throw new Error(`Missing ${SILENT}. Encode the WebM first.`);
}

const videoDuration = Number(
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
if (!Number.isFinite(videoDuration) || videoDuration <= 0) {
  throw new Error("Cannot read the silent video duration");
}

fs.writeFileSync(
  path.join(EVIDENCE, "video.json"),
  `${JSON.stringify(
    { duration: videoDuration, generatedAt: new Date().toISOString() },
    null,
    2
  )}\n`
);

/* ------------------------------------------------------------------ */
/* music                                                               */
/* ------------------------------------------------------------------ */

const midiToFreq = (note) => 440 * 2 ** ((note - 69) / 12);

const makeMusic = (duration) => {
  const total = Math.ceil(duration * SAMPLE_RATE);
  const left = new Float32Array(total);
  const right = new Float32Array(total);

  // Four slow chords in C. Each one holds for eight seconds.
  const chords = [
    { pad: [48, 55, 59, 64], bass: 36, arp: [72, 76, 79, 83] },
    { pad: [45, 52, 55, 60], bass: 33, arp: [69, 72, 76, 79] },
    { pad: [41, 48, 52, 57], bass: 29, arp: [65, 69, 72, 76] },
    { pad: [43, 50, 52, 59], bass: 31, arp: [67, 71, 74, 76] },
  ];
  const patterns = [
    [0, 1, 2, 3, 2],
    [0, 2, 1, 3, 1],
    [0, 1, 3, 2, 3],
    [0, 2, 3, 1, 2],
  ];
  const BAR = 8;
  const cycles = Math.ceil(duration / (BAR * chords.length));

  const addNote = ({ start, freq, dur, amp, pan, decay = false, drift = 0 }) => {
    const from = Math.max(0, Math.floor(start * SAMPLE_RATE));
    const to = Math.min(total, Math.floor((start + dur) * SAMPLE_RATE));
    if (to <= from) return;
    const attack = decay ? 0.012 : 2.1;
    const release = decay ? 0 : 2.7;
    const sustainEnd = Math.max(attack, dur - release);
    const gainL = Math.cos((pan * Math.PI) / 2);
    const gainR = Math.sin((pan * Math.PI) / 2);
    for (let i = from; i < to; i += 1) {
      const t = (i - from) / SAMPLE_RATE;
      let env;
      if (t < attack) {
        env = t / attack;
      } else if (t > sustainEnd) {
        env = Math.max(0, (dur - t) / release);
      } else {
        env = 1;
      }
      if (decay) env *= Math.exp((-3.2 * t) / dur);
      // A small, slow pitch drift keeps the pad from sounding like a test tone.
      const wobble = 1 + drift * Math.sin(2 * Math.PI * 0.11 * t + freq * 0.01);
      const phase = 2 * Math.PI * freq * wobble * t;
      const wave =
        Math.sin(phase) + 0.16 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase);
      const sample = wave * amp * env;
      left[i] += sample * gainL;
      right[i] += sample * gainR;
    }
  };

  for (let cycle = 0; cycle < cycles; cycle += 1) {
    chords.forEach((chord, chordIndex) => {
      const chordStart = cycle * chords.length * BAR + chordIndex * BAR;
      if (chordStart >= duration) return;

      chord.pad.forEach((note, voice) => {
        addNote({
          start: chordStart,
          freq: midiToFreq(note) * (1 + (voice - 1.5) * 0.0006),
          dur: BAR + 1.9,
          amp: 0.05,
          pan: 0.3 + voice * 0.13,
          drift: 0.0018,
        });
      });

      addNote({
        start: chordStart,
        freq: midiToFreq(chord.bass),
        dur: BAR - 0.3,
        amp: 0.038,
        pan: 0.5,
        drift: 0.0008,
      });

      const pattern = patterns[(cycle + chordIndex) % patterns.length];
      const offsets = [0.6, 2.2, 3.7, 5.1, 6.5];
      offsets.forEach((offset, step) => {
        addNote({
          start: chordStart + offset,
          freq: midiToFreq(chord.arp[pattern[step]]),
          dur: 3.4,
          amp: 0.065,
          pan: step % 2 === 0 ? 0.34 : 0.66,
          decay: true,
        });
      });
    });
  }

  // A gentle low-pass, then a short cross delay for space.
  const smooth = (channel) => {
    const alpha = 1 - Math.exp((-2 * Math.PI * 2400) / SAMPLE_RATE);
    let y = 0;
    for (let i = 0; i < channel.length; i += 1) {
      y += alpha * (channel[i] - y);
      channel[i] = y;
    }
  };
  smooth(left);
  smooth(right);

  const delayA = Math.round(0.33 * SAMPLE_RATE);
  const delayB = Math.round(0.52 * SAMPLE_RATE);
  for (let i = 0; i < total; i += 1) {
    let l = left[i];
    let r = right[i];
    if (i >= delayA) {
      l += right[i - delayA] * 0.16;
      r += left[i - delayA] * 0.16;
    }
    if (i >= delayB) {
      l += left[i - delayB] * 0.08;
      r += right[i - delayB] * 0.08;
    }
    left[i] = l;
    right[i] = r;
  }

  // Fade in and out, then set a soft peak level.
  const fadeIn = 2.4;
  const fadeOut = 6;
  for (let i = 0; i < total; i += 1) {
    const t = i / SAMPLE_RATE;
    let gain = 1;
    if (t < fadeIn) {
      const x = t / fadeIn;
      gain *= x * x * (3 - 2 * x);
    }
    const remaining = duration - t;
    if (remaining < fadeOut) {
      const x = Math.max(0, remaining / fadeOut);
      gain *= x * x * (3 - 2 * x);
    }
    left[i] *= gain;
    right[i] *= gain;
  }

  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const scale = peak > 0 ? 0.2 / peak : 0;
  for (let i = 0; i < total; i += 1) {
    left[i] *= scale;
    right[i] *= scale;
  }

  return { left, right, total };
};

// Write raw stereo samples for ffmpeg's s16le reader. This avoids a WAV header
// and a per-sample Buffer write.
const writePcm = (file, { left, right, total }) => {
  const pcm = new Int16Array(total * 2);
  for (let i = 0; i < total; i += 1) {
    pcm[i * 2] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
    pcm[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
  }
  fs.writeFileSync(file, Buffer.from(pcm.buffer));
};

const music = makeMusic(videoDuration);
writePcm(MUSIC, music);
console.log(`Music: soft pad in C, ${videoDuration.toFixed(1)}s`);

try {
  run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-i",
    SILENT,
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-i",
    MUSIC,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-t",
    String(videoDuration),
    "-movflags",
    "+faststart",
    OUTPUT,
  ]);
} finally {
  fs.rmSync(MUSIC, { force: true });
}
console.log(`Wrote ${OUTPUT}`);

/* ------------------------------------------------------------------ */
/* SRT                                                                 */
/* ------------------------------------------------------------------ */

const findEntry = (match) => {
  const wanted = normalize(match);
  const exact = timeline.findIndex((entry) => normalize(entry.title) === wanted);
  if (exact >= 0) return exact;
  const partial = timeline.findIndex((entry) =>
    normalize(entry.title).toLowerCase().startsWith(wanted.toLowerCase())
  );
  if (partial >= 0) return partial;
  throw new Error(`No timeline scene matches: ${match}`);
};

const words = (text) => normalize(text).split(" ").filter(Boolean).length;
const lines = [];
captions.lines.forEach((line) => {
  const sceneIndex = findEntry(line.match);
  const scene = timeline[sceneIndex];
  const next = timeline[sceneIndex + 1];
  const start = Math.max(0, scene.t + (line.lead ?? 0.55));
  const windowEnd = Math.min(videoDuration - 0.2, (next?.t ?? videoDuration) - 0.15);
  const readingTime = words(line.text) / 2.5 + 0.35;
  const end = Math.min(windowEnd, start + Math.max(1.8, readingTime));
  lines.push({ ...line, start, end });
});

const pad = (value, size = 2) => String(value).padStart(size, "0");
const stamp = (seconds) => {
  const total = Math.max(0, seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const ms = Math.round((total - Math.floor(total)) * 1000);
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)},${pad(ms, 3)}`;
};

const wrap = (text, width = 46, maxLines = 3) => {
  const parts = normalize(text).split(" ");
  const rows = [];
  let current = "";
  for (const word of parts) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= width) {
      current += ` ${word}`;
    } else {
      rows.push(current);
      current = word;
    }
  }
  if (current) rows.push(current);
  if (rows.length <= maxLines) return rows;
  const kept = rows.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[.,;:]$/, "")}…`;
  return kept;
};

const cues = [];
lines.forEach((line) => {
  const text = normalize(line.text);
  if (!text || line.end - line.start < 0.8) return;
  cues.push(
    `${cues.length + 1}\n${stamp(line.start + 0.1)} --> ${stamp(line.end)}\n${wrap(text).join("\n")}\n`
  );
});
fs.writeFileSync(SRT, `${cues.join("\n")}\n`);

console.log(`Wrote ${SRT} (${cues.length} cues)`);
