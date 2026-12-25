/* Integrity checks for the lazy-loaded Kokoro question & lesson audio pack (assets/audio/q/)
 * and SD.TTS lazy lookup (js/core/tts.js). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Q_DIR = path.join(ROOT, "assets", "audio", "q");
const INDEX_PATH = path.join(Q_DIR, "index.json");
const VOICES_MANIFEST = path.join(ROOT, "assets", "audio", "voices", "manifest.json");
const MAX_PACK_BYTES = 10 * 1024 * 1024; // 10 MB strict ceiling

test("assets/audio/q/index.json is valid, exact-case, >500 B per clip, zero orphans, and <10 MB total", () => {
  assert.ok(existsSync(INDEX_PATH), "assets/audio/q/index.json must exist");
  const idx = JSON.parse(readFileSync(INDEX_PATH, "utf8"));
  assert.equal(idx.voice, "af_heart");
  assert.equal(idx.speed, 0.95);
  assert.equal(idx.bitrate, "32k");
  assert.ok(idx.phrases && typeof idx.phrases === "object" && !Array.isArray(idx.phrases));

  const entries = Object.entries(idx.phrases);
  assert.ok(entries.length >= 100, `expected >= 100 pre-rendered clips, got ${entries.length}`);

  const diskFiles = new Set(readdirSync(Q_DIR).filter((f) => f.endsWith(".mp3")));
  const referenced = new Set();
  let totalBytes = statSync(INDEX_PATH).size;

  for (const [phrase, file] of entries) {
    assert.ok(phrase.length >= 4 && phrase === phrase.toLowerCase().trim(), `bad phrase key: ${JSON.stringify(phrase)}`);
    assert.match(file, /^q\d{4}\.mp3$/, `bad filename format: ${file}`);
    assert.ok(diskFiles.has(file), `missing or case-mismatched MP3: ${file}`);
    const sz = statSync(path.join(Q_DIR, file)).size;
    assert.ok(sz > 500, `clip too small (${sz} B): ${file}`);
    if (!referenced.has(file)) {
      totalBytes += sz;
      referenced.add(file);
    }
  }

  for (const f of diskFiles) {
    assert.ok(referenced.has(f), `orphan MP3 not referenced in index.json: ${f}`);
  }

  assert.ok(totalBytes < MAX_PACK_BYTES, `pack exceeds 10 MB ceiling: ${(totalBytes / 1048576).toFixed(2)} MB`);

  if (existsSync(VOICES_MANIFEST)) {
    const voicePhrases = Object.keys(JSON.parse(readFileSync(VOICES_MANIFEST, "utf8")).phrases || {});
    const vSet = new Set(voicePhrases);
    for (const phrase of Object.keys(idx.phrases)) {
      assert.ok(!vSet.has(phrase), `duplicate phrase already in voices/manifest.json: ${phrase}`);
    }
  }
});

test("SD.TTS lazily loads assets/audio/q/index.json and resolves phrases via findPhrase()", async () => {
  const idx = JSON.parse(readFileSync(INDEX_PATH, "utf8"));
  const [samplePhrase, sampleFile] = Object.entries(idx.phrases)[0];
  const fetched = [];
  const win = { SD: {} };
  win.window = win;
  const ctx = vm.createContext({
    window: win,
    SD: win.SD,
    console,
    setTimeout,
    clearTimeout,
    Promise,
    fetch: async (url) => {
      fetched.push(url);
      if (url === "assets/audio/voices/manifest.json") {
        return { ok: true, json: async () => ({ clips: {}, phrases: {} }) };
      }
      if (url === "assets/audio/q/index.json") {
        return { ok: true, json: async () => idx };
      }
      return { ok: false };
    }
  });
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "tts.js"), "utf8"), ctx, { filename: "js/core/tts.js" });

  // Before loadQIndex(), q/index.json has NOT been fetched (stays lazy on title boot).
  assert.ok(!fetched.includes("assets/audio/q/index.json"), "q/index.json must not load eagerly at boot");
  assert.equal(win.SD.TTS.findPhrase(samplePhrase), null);

  await win.SD.TTS.loadQIndex();
  const hit = win.SD.TTS.findPhrase(samplePhrase + "!");
  assert.ok(hit, `expected findPhrase to match "${samplePhrase}"`);
  assert.equal(hit.path, `assets/audio/q/${sampleFile}`);
  assert.equal(hit.key, `q:${sampleFile}`);
});
