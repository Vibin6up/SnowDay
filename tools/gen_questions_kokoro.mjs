#!/usr/bin/env node
/**
 * Generate Snow Day's lazy-loaded Apache-2.0 Kokoro-82M question & lesson audio pack (assets/audio/q/).
 * Uses Kokoro af_heart (speed 0.95) CPU-only with 4 parallel workers, encoded to 32 kbps mono 24 kHz MP3
 * normalized to -16 LUFS, keyed by normPhrase(text) -> compact filename in assets/audio/q/index.json.
 *
 * Prioritizes:
 *   1. All 76 SD.Model.TAGS mistake feedback lines (+ SD.Model.PLAIN)
 *   2. Static SD.StepCoach hints & SD.Remediation fallback lines
 *   3. Static question stems from js/skills/ela.js & js/skills/math.js
 *   4. SD.Lessons.ALL whatItMeans + example.summary (all 85 lessons)
 *   5. SD.Lessons.ALL steps (up to the hard pack size budget, default 9.0 MB)
 *
 * Uses kokoro-js + ffmpeg-static installed outside the repo (default: ~/.cache/snowday-tools/kokoro-gen).
 * Always forces CUDA_VISIBLE_DEVICES="" and device: "cpu" so the GPU stays untouched.
 *
 * Usage:
 *   CUDA_VISIBLE_DEVICES="" node tools/gen_questions_kokoro.mjs [--workers 4] [--bitrate 32k] [--max-mb 9.0]
 */
import { fork } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const OUT_DIR = path.join(ROOT, "assets", "audio", "q");
const VOICES_MANIFEST = path.join(ROOT, "assets", "audio", "voices", "manifest.json");
const KOKORO_GEN_DIR = process.env.KOKORO_GEN_DIR || path.join(os.homedir(), ".cache", "snowday-tools", "kokoro-gen");

const VOICE = "af_heart";
const SPEED = 0.95;

export function normPhrase(text) {
  return String(text || "")
    .replace(/[\u2019\u2018]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u2014\u2013]/g, " ")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim()
    .replace(/[.!?,:;"']+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function loadExistingVoicePhrases() {
  const seen = new Set();
  if (!existsSync(VOICES_MANIFEST)) return seen;
  try {
    const data = JSON.parse(readFileSync(VOICES_MANIFEST, "utf8"));
    if (data && data.phrases) {
      for (const k of Object.keys(data.phrases)) seen.add(k);
    }
  } catch { /* ignore */ }
  return seen;
}

function extractStaticSkillStems(relPath) {
  const full = path.join(ROOT, relPath);
  if (!existsSync(full)) return [];
  const src = readFileSync(full, "utf8");
  const out = [];
  const re = /\b(?:title|speak):\s*"([^"$\\]{8,140})"/g;
  let m;
  while ((m = re.exec(src))) {
    const t = m[1].trim();
    if (!t || /\d/.test(t) || /[{}]/.test(t)) continue;
    out.push(t);
  }
  return out;
}

function extractStepCoachHints() {
  const full = path.join(ROOT, "js", "core", "step_coach.js");
  if (!existsSync(full)) return [];
  const src = readFileSync(full, "utf8");
  const out = [];
  const re = /\bhint:\s*"([^"$\\]{12,180})"/g;
  let m;
  while ((m = re.exec(src))) out.push(m[1].trim());
  return out;
}

async function buildPhraseList() {
  const { loadGame } = await import(pathToFileURL(path.join(ROOT, "tests", "lib", "game.mjs")).href);
  const { SD } = loadGame({
    files: [
      "js/core/util.js",
      "js/core/standards_lessons.js",
      "js/skills/model.js"
    ]
  });

  const existing = loadExistingVoicePhrases();
  const seen = new Set(existing);
  const items = []; // { priority, text, norm }

  const add = (priority, raw) => {
    const text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text || text.length < 4 || text.length > 220) return;
    const norm = normPhrase(text);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    items.push({ priority, text, norm });
  };

  // Priority 1: All 76 SD.Model.TAGS mistake feedback lines (+ PLAIN fallback)
  if (SD.Model && SD.Model.TAGS) {
    for (const line of Object.values(SD.Model.TAGS)) add(1, line);
  }
  if (SD.Model && SD.Model.PLAIN) add(1, SD.Model.PLAIN);

  // Priority 2: Calm StepCoach hints & Remediation static lines
  for (const hint of extractStepCoachHints()) add(2, hint);
  add(2, "Let\u2019s take a quick peek at this together!");
  add(2, "Let\u2019s walk through the steps calmly together.");
  add(2, "Read the problem slowly.");
  add(2, "Check what the question is asking.");
  add(2, "Use what you know to pick the best answer.");
  add(2, "Take your time on every step.");

  // Priority 3: Static ELA & math question stems
  for (const s of extractStaticSkillStems("js/skills/ela.js")) add(3, s);
  for (const s of extractStaticSkillStems("js/skills/math.js")) add(3, s);

  // Priority 4: Standards lessons whatItMeans + example.summary (85 lessons)
  const lessons = (SD.Lessons && SD.Lessons.ALL) || {};
  for (const lesson of Object.values(lessons)) {
    if (lesson && lesson.whatItMeans) add(4, lesson.whatItMeans);
  }
  for (const lesson of Object.values(lessons)) {
    if (lesson && lesson.example && lesson.example.summary) add(4, lesson.example.summary);
  }

  // Priority 5: Standards lessons step lines (included while under pack budget)
  for (const lesson of Object.values(lessons)) {
    if (lesson && Array.isArray(lesson.steps)) {
      for (const st of lesson.steps) add(5, st);
    }
  }

  return items;
}

function pruneOrphanMp3(validNames) {
  let removed = 0;
  if (!existsSync(OUT_DIR)) return 0;
  for (const name of readdirSync(OUT_DIR)) {
    if (name.endsWith(".mp3") && !validNames.has(name)) {
      unlinkSync(path.join(OUT_DIR, name));
      removed++;
    }
  }
  return removed;
}

/* ---------- Worker mode ---------- */
async function runWorker(bitrate) {
  const { spawnSync } = await import("node:child_process");
  const requireFromCache = createRequire(path.join(KOKORO_GEN_DIR, "package.json"));
  const kokoroPath = requireFromCache.resolve("kokoro-js");
  const ffmpegPath = requireFromCache("ffmpeg-static");
  const { KokoroTTS } = await import(pathToFileURL(kokoroPath).href);

  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "fp32",
    device: "cpu",
  });

  process.on("message", async (msg) => {
    if (!msg || !msg.job) return;
    const job = msg.job;
    const tmpWav = `${job.outPath}.${process.pid}.wav`;
    try {
      mkdirSync(path.dirname(job.outPath), { recursive: true });
      const audio = await tts.generate(job.text, { voice: VOICE, speed: SPEED });
      await audio.save(tmpWav);
      const ff = spawnSync(
        ffmpegPath,
        [
          "-y", "-hide_banner", "-loglevel", "error",
          "-i", tmpWav,
          "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.015",
          "-ar", "24000",
          "-ac", "1",
          "-codec:a", "libmp3lame",
          "-b:a", bitrate,
          job.outPath,
        ],
        { encoding: "utf8" }
      );
      try { unlinkSync(tmpWav); } catch {}
      if (ff.status !== 0) throw new Error(`ffmpeg failed: ${ff.stderr}`);
      const bytes = statSync(job.outPath).size;
      if (bytes <= 500) throw new Error(`clip too small (${bytes} B): ${job.outPath}`);
      process.send({ ok: true, id: msg.id, bytes, file: job.file, norm: job.norm, priority: job.priority });
    } catch (err) {
      try { rmSync(tmpWav, { force: true }); } catch {}
      process.send({ ok: false, id: msg.id, file: job.file, error: String(err && err.message || err) });
    }
  });
  process.send({ ready: true });
}

/* ---------- Coordinator mode ---------- */
async function main() {
  const args = process.argv.slice(2);
  let workersCount = 4;
  let bitrate = "32k";
  let maxMb = 9.0;
  let dryRun = false;
  let isWorker = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--worker") isWorker = true;
    else if (args[i] === "--dry-run") dryRun = true;
    else if (args[i] === "--workers" && args[i + 1]) workersCount = Math.max(1, Math.min(8, Number(args[++i]) || 4));
    else if (args[i] === "--bitrate" && args[i + 1]) bitrate = String(args[++i]);
    else if (args[i] === "--max-mb" && args[i + 1]) maxMb = Math.max(1, Math.min(9.9, Number(args[++i]) || 9.0));
  }
  if (isWorker) {
    await runWorker(bitrate);
    return;
  }

  const phrases = await buildPhraseList();
  // Estimate 32 kbps ≈ 4 KB/s ≈ 286 B/char at speed 0.95 (conservative estimate for dry-run).
  const maxBytes = Math.floor(maxMb * 1024 * 1024);
  const estBytesPerChar = 285;
  if (dryRun) {
    let acc = 0;
    const byPrio = {};
    for (const p of phrases) {
      const est = Math.max(3000, p.text.length * estBytesPerChar);
      if (acc + est > maxBytes) break;
      acc += est;
      byPrio[p.priority] = (byPrio[p.priority] || 0) + 1;
    }
    console.log(`DRY RUN: ${phrases.length} candidate phrases; est ${(acc / 1048576).toFixed(2)} MB within ${maxMb} MB cap:`, byPrio);
    return;
  }

  if (!existsSync(path.join(KOKORO_GEN_DIR, "node_modules", "kokoro-js"))) {
    console.error(`kokoro-js not found in ${KOKORO_GEN_DIR}. Set KOKORO_GEN_DIR or install kokoro-js + ffmpeg-static there.`);
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const jobs = phrases.map((item, idx) => {
    const file = `q${String(idx + 1).padStart(4, "0")}.mp3`;
    return {
      priority: item.priority,
      text: item.text,
      norm: item.norm,
      file,
      outPath: path.join(OUT_DIR, file),
    };
  });

  // Render sequentially by priority tier using 4 CPU workers, stopping cleanly once maxBytes would be exceeded.
  console.log(`Rendering up to ${jobs.length} question/lesson clips (voice=${VOICE}, speed=${SPEED}, workers=${workersCount}, bitrate=${bitrate}, cap=${maxMb} MB)...`);

  const t0 = Date.now();
  let nextIdx = 0;
  let totalBytes = 0;
  let stoppedForBudget = false;
  const completed = [];
  const errors = [];

  const workerEnv = Object.assign({}, process.env, {
    CUDA_VISIBLE_DEVICES: "",
    OMP_NUM_THREADS: "4",
    ORT_INTRA_OP_NUM_THREADS: "4",
    ORT_INTER_OP_NUM_THREADS: "1",
  });

  await new Promise((resolve) => {
    let alive = workersCount;
    for (let w = 0; w < workersCount; w++) {
      const child = fork(__filename, ["--worker", "--bitrate", bitrate], { env: workerEnv, stdio: ["inherit", "inherit", "inherit", "ipc"] });
      const dispatch = () => {
        if (stoppedForBudget || nextIdx >= jobs.length) {
          child.kill();
          return;
        }
        const idx = nextIdx++;
        child.send({ id: idx, job: jobs[idx] });
      };
      child.on("message", (msg) => {
        if (msg.ready) {
          dispatch();
          return;
        }
        if (msg.ok) {
          if (totalBytes + msg.bytes > maxBytes) {
            stoppedForBudget = true;
            try { unlinkSync(path.join(OUT_DIR, msg.file)); } catch {}
          } else {
            totalBytes += msg.bytes;
            completed.push(msg);
            if (completed.length % 25 === 0) {
              const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
              console.log(`  [${completed.length}] ${(totalBytes / 1048576).toFixed(2)} MB / ${maxMb} MB (${elapsed}s)`);
            }
          }
        } else {
          errors.push(msg);
          console.error(`  FAIL ${msg.file}: ${msg.error}`);
        }
        dispatch();
      });
      child.on("exit", () => {
        alive--;
        if (alive <= 0) resolve();
      });
    }
  });

  if (errors.length > 0) {
    console.error(`FAILED: ${errors.length} clip(s) errored.`);
    process.exit(1);
  }

  // Sort deterministically by filename and prune anything not kept (e.g., over-budget tail or old files).
  completed.sort((a, b) => a.file.localeCompare(b.file));
  const validFiles = new Set(completed.map((c) => c.file));
  const pruned = pruneOrphanMp3(validFiles);

  const phrasesMap = {};
  const byPrio = {};
  for (const c of completed) {
    phrasesMap[c.norm] = c.file;
    byPrio[c.priority] = (byPrio[c.priority] || 0) + 1;
  }

  const index = {
    voice: VOICE,
    speed: SPEED,
    bitrate,
    phrases: phrasesMap,
  };
  writeFileSync(path.join(OUT_DIR, "index.json"), JSON.stringify(index, null, 2) + "\n");

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`DONE: ${completed.length} clips (pruned ${pruned}), ${(totalBytes / 1048576).toFixed(2)} MB total in ${elapsed}s, by priority:`, byPrio);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
