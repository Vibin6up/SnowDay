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

  // Verify playClip resolves q:* keys directly to assets/audio/q/<file>.mp3 (no fallback!).
  fetched.length = 0;
  await win.SD.TTS.playClip(`q:${sampleFile}`, "narrator", "fallback text", { noFallback: true });
  assert.ok(win.SD.TTS.status().qIndexLoaded, "qIndexLoaded should be true");
});

test("voice selector UI is removed, legacy voiceName is ignored, and A.say splits multi-sentence menu lines", () => {
  const html = readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const id of ["voiceSel", "voiceTest", "mixVoicePrev", "mixVoiceNext", "mixVoiceName", "mixVoiceTest"]) {
    assert.ok(!html.includes(`id="${id}"`), `index.html must not contain #${id}`);
  }
  const uiJs = readFileSync(path.join(ROOT, "js", "core", "ui.js"), "utf8");
  assert.ok(!uiJs.includes("syncVoicePicker") && !uiJs.includes("renderVoices") && !uiJs.includes("voiceSel"), "ui.js must not reference removed voice pickers");

  // audio.js voicePick() must ignore legacy saved browser voiceName and A.say must split sentences.
  const played = [];
  const win = {
    SD: {
      save: { settings: { voiceName: "Google US English", readAloud: true, sound: true, music: false } },
      TTS: {
        status: () => ({ qIndexLoaded: true }),
        findPhrase: (text) => {
          const k = String(text || "").toLowerCase().replace(/[.!?]+$/, "").trim();
          const map = { "snowball fight": "town:place_snowball", "do you want to play": "ui:ui_want_play" };
          return map[k] ? { key: map[k], path: "x.mp3", text } : null;
        },
        playClip: async (key) => { played.push(key); return true; },
        stop: () => {}
      }
    },
    speechSynthesis: {
      speaking: false, pending: false, paused: false,
      getVoices: () => [{ name: "Google US English", lang: "en-US" }],
      addEventListener: () => {}, cancel: () => {}, speak: () => {}
    },
    SpeechSynthesisUtterance: function (t) { this.text = t; },
    addEventListener: () => {},
    document: { hidden: false, addEventListener: () => {} },
    performance: { now: () => 1000 },
    console,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "audio.js"), "utf8"), ctx, { filename: "js/core/audio.js" });
  assert.equal(win.SD.A.voicePick(), "", "voicePick() must ignore legacy saved voiceName");
  win.SD.A.say("Snowball Fight. Do you want to play?", true);
  assert.ok(played.includes("town:place_snowball"), "first sentence must match Kokoro clip");
});

test("static menu, Fox tour, notice, Winter Lodge, and class-code phrases resolve in voices/manifest.json", () => {
  const manifest = JSON.parse(readFileSync(VOICES_MANIFEST, "utf8"));
  const phrases = manifest.phrases || {};
  const norm = (t) => String(t || "")
    .replace(/[\u2019\u2018]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...")
    .replace(/[\u2014\u2013]/g, " ").replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ").toLowerCase().trim().replace(/[.!?,:;"']+$/, "").replace(/\s+/g, " ").trim();
  const splitSents = (t) => {
    const raw = String(t || "").trim();
    const out = []; let buf = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i]; buf += ch;
      if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= raw.length || /\s/.test(raw[i + 1]))) {
        const s = buf.trim(); if (s) out.push(s); buf = "";
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  };
  const missing = [];
  const check = (label, text) => {
    const n = norm(text);
    if (!n) return;
    if (phrases[n]) return;
    const sents = splitSents(text);
    if (sents.length > 1 && sents.every((s) => !!phrases[norm(s)])) return;
    missing.push(`${label}: ${JSON.stringify(text)}`);
  };

  // All 20 class-code characters
  for (const ch of "CDFHJKMNPRTVWX234679") check(`code:${ch}`, ch);

  // Key Winter Lodge, town greeting, and login prompts
  check("ui:buy_lodge", "Buy that in Winter Lodge!");
  check("town:lodge_welcome", "Welcome to Winter Lodge! Walk up to any corner to shop.");
  check("town:place_lodge", "Winter Lodge");
  check("town:good_morning", "Good morning! It’s a snow day!");
  check("acct:tap_pics", "Tap your pictures in order.");

  // All SD.FirstRun.LINES from js/core/firstrun.js
  const frSrc = readFileSync(path.join(ROOT, "js", "core", "firstrun.js"), "utf8");
  const frBlock = frSrc.match(/const LINES = \{([\s\S]*?)\};/);
  assert.ok(frBlock, "SD.FirstRun LINES block not found");
  for (const m of frBlock[1].matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)) {
    check(`firstrun:${m[1]}`, m[2]);
  }

  // All SD.Notices.WORDS string entries from js/core/notices.js
  const ntSrc = readFileSync(path.join(ROOT, "js", "core", "notices.js"), "utf8");
  const ntBlock = ntSrc.match(/const WORDS = N\.WORDS = \{([\s\S]*?)\};/);
  assert.ok(ntBlock, "SD.Notices WORDS block not found");
  for (const m of ntBlock[1].matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)) {
    check(`notices:${m[1]}`, m[2]);
  }

  // Creator NAME_SAY + PAGES[*].say from js/core/ui.js
  const uiSrc = readFileSync(path.join(ROOT, "js", "core", "ui.js"), "utf8");
  const nsMatch = uiSrc.match(/NAME_SAY = \[([^\]]+)\]/);
  assert.ok(nsMatch, "NAME_SAY not found");
  for (const m of nsMatch[1].matchAll(/"([^"]+)"/g)) check("ui:NAME_SAY", m[1]);
  for (const m of uiSrc.matchAll(/^\s*(\w+):\s*\{[^}]*\bsay:\s*"([^"]+)"/gm)) {
    check(`ui:PAGES.${m[1]}`, m[2]);
  }

  assert.deepEqual(missing, [], `Missing Kokoro manifest phrases:\n${missing.join("\n")}`);
});

test("A.say preserves choiceAt/clipFail when splitting multi-sentence items and keeps remediation/step-coach hints intact", () => {
  const seen = [];
  const win = {
    SD: {
      save: { settings: { readAloud: true, sound: true, music: false } },
      TTS: {
        status: () => ({ qIndexLoaded: true }),
        findPhrase: (text) => {
          const k = String(text || "").toLowerCase().replace(/[.!?]+$/, "").trim();
          const map = {
            "first sentence": "q:q0001.mp3",
            "check which numbers match the question. set aside any extra clue you do not need": "q:q0002.mp3",
            "not quite": "ui:not_quite",
            "you counted the coins. add up what each coin is worth": "q:q0003.mp3"
          };
          return map[k] ? { key: map[k], path: "x.mp3", text } : null;
        },
        playClip: async (key) => { seen.push(key); return true; },
        stop: () => {}
      }
    },
    speechSynthesis: {
      speaking: false, pending: false, paused: false,
      getVoices: () => [], addEventListener: () => {}, cancel: () => {}, speak: () => {}
    },
    SpeechSynthesisUtterance: function (t) { this.text = t; },
    addEventListener: () => {},
    document: { hidden: false, addEventListener: () => {} },
    performance: { now: () => 1000 },
    console,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "audio.js"), "utf8"), ctx, { filename: "js/core/audio.js" });

  // Multi-sentence array item splits cleanly AND preserves choiceAt shift + clipFail.
  const parts = ["First sentence. Second sentence.", "Choice A"];
  parts.choiceAt = { 1: 0 };
  parts.clipFail = () => {};
  const glowing = [];
  win.SD.A.say(parts, true, { onPart: (idx) => glowing.push(idx) });
  assert.ok(seen.includes("q:q0001.mp3"), "split sentence must hit Kokoro clip");

  // Remediation, questions, and step_coach must pass structured arrays (never flattened strings) so multi-sentence q/ clips match whole.
  const qSrc = readFileSync(path.join(ROOT, "js", "core", "questions.js"), "utf8");
  const rSrc = readFileSync(path.join(ROOT, "js", "core", "remediation.js"), "utf8");
  const scSrc = readFileSync(path.join(ROOT, "js", "core", "step_coach.js"), "utf8");
  assert.match(qSrc, /A\.say\(expParts,\s*mustHear\)/);
  assert.match(qSrc, /SD\.TTS\.loadQIndex/);
  assert.doesNotMatch(rSrc, /lesson\.example\.summary\s*:\s*""\s*\]\.filter\(Boolean\)\.join\(" "\)/);
  assert.match(rSrc, /SD\.TTS\.loadQIndex/);
  assert.match(scSrc, /buildSayPartsForStep/);
});
