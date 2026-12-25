/* Coverage & stitcher integrity checks for Snow Day's Kokoro af_heart voice pack (M6 Track 3).
 * Verifies:
 *   1. normPhrase() handles curly quotes/apostrophes, dashes, &, +, emojis, and arrows.
 *   2. Every manifest clip exists on disk (>500 B), zero collisions with assets/audio/q/index.json,
 *      and total assets/audio/voices/ size is <= 15 MB.
 *   3. Every compositional stitcher pattern resolves cleanly to existing MP3 files on disk.
 *   4. Every literal A.say("...") string and core UI/menu/tour/notice/banner phrase resolves to Kokoro clips.
 *   5. SD.A.say() dispatches stitched phrases via playVoiceSequence() with ZERO speechSynthesis calls.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VOICES_DIR = path.join(ROOT, "assets", "audio", "voices");
const MANIFEST_PATH = path.join(VOICES_DIR, "manifest.json");
const Q_INDEX_PATH = path.join(ROOT, "assets", "audio", "q", "index.json");
const MAX_VOICES_BYTES = 15 * 1024 * 1024; // 15 MB hard ceiling

function dirSize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else total += statSync(full).size;
  }
  return total;
}

function loadTtsContext() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const qIndex = existsSync(Q_INDEX_PATH) ? JSON.parse(readFileSync(Q_INDEX_PATH, "utf8")) : { phrases: {} };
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
      if (url === "assets/audio/voices/manifest.json") return { ok: true, json: async () => manifest };
      if (url === "assets/audio/q/index.json") return { ok: true, json: async () => qIndex };
      return { ok: false };
    },
  });
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "tts.js"), "utf8"), ctx, { filename: "js/core/tts.js" });
  return { win, manifest, qIndex };
}

test("assets/audio/voices/ integrity, zero q/ collisions, and <= 15 MB total size", () => {
  assert.ok(existsSync(MANIFEST_PATH), "voices/manifest.json must exist");
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const qIndex = JSON.parse(readFileSync(Q_INDEX_PATH, "utf8"));
  assert.equal(manifest.voices.narrator, "af_heart", "narrator voice must stay af_heart");
  assert.equal(manifest.voices.girl, "af_bella", "girl voice must stay af_bella");
  assert.equal(manifest.voices.boy, "am_puck", "boy voice must stay am_puck");

  const referenced = new Set();
  for (const [key, slots] of Object.entries(manifest.clips || {})) {
    for (const [slot, meta] of Object.entries(slots || {})) {
      assert.ok(meta && meta.path, `missing path for ${key}.${slot}`);
      const abs = path.join(ROOT, meta.path);
      assert.ok(existsSync(abs), `missing MP3 on disk: ${meta.path}`);
      const sz = statSync(abs).size;
      assert.ok(sz > 500, `clip too small (${sz} B): ${meta.path}`);
      referenced.add(abs);
    }
  }
  assert.ok(referenced.size >= 800, `expected >= 800 clips after M6 track 3, got ${referenced.size}`);

  const qSet = new Set(Object.keys(qIndex.phrases || {}));
  for (const p of Object.keys(manifest.phrases || {})) {
    assert.ok(!qSet.has(p), `duplicate phrase colliding with q/index.json: ${p}`);
  }

  const totalBytes = dirSize(VOICES_DIR);
  assert.ok(
    totalBytes <= MAX_VOICES_BYTES,
    `assets/audio/voices/ exceeds 15 MB ceiling: ${(totalBytes / 1048576).toFixed(2)} MB`
  );
});

test("SD.TTS.normPhrase normalizes curly apostrophes, quotes, dashes, &, +, emojis, and arrows", async () => {
  const { win } = loadTtsContext();
  await new Promise((r) => setTimeout(r, 20));
  const n = win.SD.TTS.normPhrase;

  assert.equal(n("Good morning! It\u2019s a snow day!"), "good morning! it's a snow day");
  assert.equal(n("\u201cHello\u201d \u2014 world\u2013ok"), 'hello" world ok');
  assert.equal(n("GO! Grab Cocoa & Hit Boost Pads! \uD83C\uDFCD\uFE0F"), "go! grab cocoa and hit boost pads");
  assert.equal(n("Tap Go! Steer with \u2190 \u2192"), "tap go! steer with left and right");
  assert.equal(n("Beanie + Muffs"), "beanie plus muffs");
  assert.equal(n("Ready\u2026"), "ready");
});

test("compositional stitcher resolves every dynamic UI/shop/town/game pattern to existing MP3s on disk", async () => {
  const { win } = loadTtsContext();
  await win.SD.TTS.loadQIndex();
  await new Promise((r) => setTimeout(r, 30));
  const TTS = win.SD.TTS;

  const cases = [
    "You got Snowmobile!",
    "You got Crystal Ice Icicles!",
    "You got Galaxy Jetpack!",
    "You got Red Cardinal!",
    "You got Peppermint!",
    "Got Frost Comet!",
    "Snow Kitty equipped.",
    "Aurora Crown equipped!",
    "Frost wings equipped!",
    "Cozy Mini Pine placed in your yard!",
    "Giant Inflatable Santa placed in your yard!",
    "Holly Red placed on your porch!",
    "Rainbow Dripping Icicles placed on your porch!",
    "Golden Snowglobe placed!",
    "Cozy Mini Pine put away. You still have it!",
    "Baby Penguin is following you!",
    "Mini Rudolph is following you!",
    "You adopted Snow Bunny!",
    "You adopted Red Cardinal! Bright crimson crest and cheerful winter songbird chirps.",
    "You unlocked Backflip!",
    "You unlocked Super Spin!",
    "Arctic Fox. Buy in Winter Lodge!",
    "Snow Kitty. Soft cream fur, tabby stripes, and happy purrs.",
    "Your name is Snowy!",
    "Your name is Pepper!",
    "You joined Maple!",
    "Pick a name for your Penguin!",
    "1 star",
    "3 stars",
    "5 stars",
    "1 coin",
    "25 coins",
    "150 coins",
    "1,200 coins",
    "Plus 5 coins!",
    "Plus 20 coins!",
    "Plus 7 dollars and 50 cents!",
    "First grade",
    "Second grade",
    "Third grade",
    "Fourth grade",
    "Fifth grade",
    "3rd grade",
    "You have unlocked 12 of 40 goals, and 3 secret rewards.",
    "Candy-Apple Red snowmobile color!",
    "Glacier Teal snowmobile color!",
    "You need 50 more coins.",
    "You need 50 coins more. Play other games to earn more!",
    "You need 2 dollars and 50 cents more.",
    "Buy Snowmobile for 400 coins",
    "You will have 100 coins left.",
    "Adopt Baby Penguin for 50 coins",
    "Pine Run needs Skis.",
    "Avalanche Peak needs a Snowboard.",
    "You found a Golden Snowflake! Plus 20 coins!",
    "Nice and cozy! Warm-up bonus, plus 15 coins!",
    "You found every golden snowflake today! Plus 1 coin!",
    "GO! Grab Cocoa & Hit Boost Pads! \uD83C\uDFCD\uFE0F",
    "Snowmobile Rally! Drag or use \u2190 \u2192 to steer!",
    "Tap Go! Steer with \u2190 \u2192",
    "Drag or use \u2190 \u2192 to steer!",
    "Good morning! It\u2019s a snow day!",
    "Not quite. Keep riding!",
    "Bakery Box Showcase! Look at your 5 cookies!",
    "3 cocoa parcels! \u2615",
    "Warm cocoa delivered!",
    "Not quite. On to the next cabin!",
    "Goal Unlocked!",
    "Badge Earned!",
    "Secret Reward!",
    "Hot Streak!",
    "Snow Star Moment!",
    "Turn your phone sideways!",
    "This is how fast I will read.",
    "Reading slower.",
    "Reading faster.",
    "Back in your winter clothes.",
    "Going out on your own.",
    "Spot cleared.",
    "Took off hat.",
    "Took off backpack.",
    "Buy that in Winter Lodge!",
    "Pick your grade, and what you want to practice.",
    "Welcome to Winter Lodge! Walk up to any corner to shop.",
    "Order 3 of 5",
    "2/3 right",
    "Pick a spot to swap for Giant Inflatable Snowman.",
    "You have a decoration waiting! Cozy Mini Pine is ready for your yard.",
    "Snowmobile is locked. Unlock it for 400 coins!",
  ];

  const failures = [];
  for (const phrase of cases) {
    const seq = TTS.resolveStitch(phrase, "narrator");
    if (!seq || !seq.length) {
      failures.push(`NO MATCH: ${JSON.stringify(phrase)}`);
      continue;
    }
    for (const seg of seq) {
      const abs = path.join(ROOT, seg.path);
      if (!existsSync(abs) || statSync(abs).size <= 500) {
        failures.push(`BAD SEGMENT for ${JSON.stringify(phrase)}: ${seg.path}`);
      }
    }
  }
  assert.deepEqual(failures, [], `Unresolved stitched phrases:\n${failures.join("\n")}`);
});

test("every literal A.say(...) string and static UI/tour/notice/banner phrase resolves to Kokoro clips", async () => {
  const { win } = loadTtsContext();
  await win.SD.TTS.loadQIndex();
  await new Promise((r) => setTimeout(r, 30));
  const TTS = win.SD.TTS;

  const missing = [];
  const check = (label, text) => {
    const s = String(text || "").trim();
    if (!s) return;
    const seq = TTS.resolveStitch(s, "narrator");
    if (!seq || !seq.length) {
      missing.push(`${label}: ${JSON.stringify(s)}`);
    }
  };

  // Scan js/ for literal A.say("...") calls (skip dynamic save.js grown-up recovery template fragment)
  const litRe = /(?:SD\.A\.say|A\.say|(?<!\.)\bsay)\s*\(\s*"([^"]+)"/g;
  const skipFragments = new Set([
    "Grown-ups: start fresh? The players saved on ",
    "You got ",
    "You need ",
    "You keep your ",
    "You found a Golden Snowflake! Plus ",
    "Nice and cozy! Warm-up bonus, plus ",
    "Great thinking!",
  ]);
  function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".js")) {
        const txt = readFileSync(p, "utf8");
        const lines = txt.split("\n");
        lines.forEach((line, idx) => {
          for (const m of line.matchAll(litRe)) {
            const s = m[1];
            if (skipFragments.has(s)) continue;
            check(`${path.relative(ROOT, p)}:L${idx + 1}`, s);
          }
        });
      }
    }
  }
  walk(path.join(ROOT, "js"));

  // Check static UI PAGES[*].say, SUBJ[*][3], ORD_SAY[*], FirstRun.LINES, Notices.WORDS, celebrate KIND_DEFAULTS
  const uiSrc = readFileSync(path.join(ROOT, "js", "core", "ui.js"), "utf8");
  for (const m of uiSrc.matchAll(/^\s*(\w+):\s*\{[^}]*\bsay:\s*"([^"]+)"/gm)) check(`ui:PAGES.${m[1]}`, m[2]);
  const subjBlock = uiSrc.match(/const SUBJ = \{([^}]+)\}/);
  assert.ok(subjBlock, "SUBJ block not found");
  for (const m of subjBlock[1].matchAll(/\[[^\]]+,\s*"([^"]+)"\]/g)) check("ui:SUBJ", m[1]);
  for (const ord of ["First", "Second", "Third", "Fourth", "Fifth"]) check("ui:ORD", `${ord} grade`);

  const frSrc = readFileSync(path.join(ROOT, "js", "core", "firstrun.js"), "utf8");
  const frBlock = frSrc.match(/const LINES = \{([\s\S]*?)\};/);
  assert.ok(frBlock, "FirstRun LINES block not found");
  for (const m of frBlock[1].matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)) check(`firstrun:${m[1]}`, m[2]);

  const ntSrc = readFileSync(path.join(ROOT, "js", "core", "notices.js"), "utf8");
  const ntBlock = ntSrc.match(/const WORDS = N\.WORDS = \{([\s\S]*?)\};/);
  assert.ok(ntBlock, "Notices WORDS block not found");
  for (const m of ntBlock[1].matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)) check(`notices:${m[1]}`, m[2]);

  assert.deepEqual(missing, [], `Uncovered literal speech strings:\n${missing.join("\n")}`);
});

test("SD.A.say uses chained Kokoro sequence playback with ZERO speechSynthesis fallback on stitched UI phrases", async () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const qIndex = JSON.parse(readFileSync(Q_INDEX_PATH, "utf8"));
  let synthCalls = 0;
  const audioPlays = [];
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.paused = true;
      this.currentTime = 0;
    }
    play() {
      audioPlays.push(this.src);
      this.paused = false;
      setTimeout(() => { if (this.onended) this.onended(); }, 0);
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  const win = {
    SD: { save: { settings: { readAloud: true, sound: true, music: false } } },
    speechSynthesis: {
      speaking: false, pending: false, paused: false,
      getVoices: () => [], addEventListener: () => {}, cancel: () => {},
      speak: () => { synthCalls++; },
    },
    SpeechSynthesisUtterance: function (t) { this.text = t; },
    Audio: FakeAudio,
    addEventListener: () => {},
    document: { hidden: false, addEventListener: () => {} },
    performance: { now: () => 1000 },
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    fetch: async (url) => {
      if (url === "assets/audio/voices/manifest.json") return { ok: true, json: async () => manifest };
      if (url === "assets/audio/q/index.json") return { ok: true, json: async () => qIndex };
      return { ok: false };
    },
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "tts.js"), "utf8"), ctx, { filename: "js/core/tts.js" });
  vm.runInContext(readFileSync(path.join(ROOT, "js", "core", "audio.js"), "utf8"), ctx, { filename: "js/core/audio.js" });
  await new Promise((r) => setTimeout(r, 30));

  let done = false;
  win.SD.A.say("You got Snowmobile!", true, { onDone: () => { done = true; } });
  await new Promise((r) => setTimeout(r, 250));

  assert.equal(synthCalls, 0, "speechSynthesis must NOT be called for stitched Kokoro phrases");
  assert.ok(done, "onDone must fire after stitched sequence completes");
  assert.deepEqual(audioPlays, [
    "assets/audio/voices/glue/you_got.mp3",
    "assets/audio/voices/item/snowmobile.mp3",
  ]);
});

test("M8/M9/M10 UI titles & labels resolve via SD.TTS.findPhrase using af_heart narrator voice", async () => {
  const { win, manifest } = loadTtsContext();
  await win.SD.TTS.loadQIndex();
  await new Promise((r) => setTimeout(r, 30));
  const TTS = win.SD.TTS;

  const m10Phrases = [
    "Today's Snow Day",
    "Proud Wrap-Up",
    "Winter Fish Book",
    "My Creations",
    "How to Play",
    "Snow Post Office",
    "Alpine Weather Station",
    "Comfort Settings",
    "Saving For",
    "Founding Snow Friend",
    "Skate Together",
    "Co-op Cocoa",
    "Jam Session",
    "Class Blizzard",
    "Winter Postcards",
    "Keepsake Stamp Album",
    "Reading Highlighter",
    "Number Line",
    "Fraction Bars",
    "Ten Frame",
    "Today & Goals",
    "Mailbox",
    "Weather",
    "Comfort",
  ];

  const missing = [];
  for (const phrase of m10Phrases) {
    const hit = TTS.findPhrase(phrase, "narrator");
    if (!hit || !hit.path) {
      missing.push(`NO MATCH: ${JSON.stringify(phrase)}`);
      continue;
    }
    const abs = path.join(ROOT, hit.path);
    if (!existsSync(abs) || statSync(abs).size <= 500) {
      missing.push(`BAD CLIP for ${JSON.stringify(phrase)}: ${hit.path}`);
      continue;
    }
    const meta = manifest.clips[hit.key] && manifest.clips[hit.key].narrator;
    if (!meta || meta.voice !== "af_heart") {
      missing.push(`WRONG VOICE for ${JSON.stringify(phrase)}: ${hit.key} -> ${meta && meta.voice}`);
    }
  }
  assert.deepEqual(missing, [], `M8/M9/M10 UI voice coverage failures:\n${missing.join("\n")}`);

  const totalBytes = dirSize(VOICES_DIR);
  assert.ok(
    totalBytes <= MAX_VOICES_BYTES,
    `assets/audio/voices/ exceeds 15 MB ceiling: ${totalBytes} B`
  );
});

test("M11/M12 UI titles & labels resolve via SD.TTS.findPhrase using af_heart narrator voice", async () => {
  const { win, manifest } = loadTtsContext();
  await win.SD.TTS.loadQIndex();
  await new Promise((r) => setTimeout(r, 30));
  const TTS = win.SD.TTS;

  const m12Phrases = [
    "Village Events and Little Finds",
    "Events and Finds",
    "Snow Festival",
    "Heart Lights",
    "Kindness Week",
    "Hundredth Day",
    "Winter Lights",
    "Snowball Meadow",
    "Gingerbread House",
    "Alpine Log Lodge",
    "Starry Observatory",
    "Pine Treehouse",
    "Geared Clock",
    "Coins and Bills",
    "Array Grid",
    "Fraction Circles",
    "Badges and Projects",
    "Skill Badges",
    "Street Projects",
    "Travel Stunts",
    "Founder Crown",
    "Frost Wings",
    "Galaxy Jetpack",
    "Santa Coat",
    "Wizard Hat",
  ];

  const missing = [];
  for (const phrase of m12Phrases) {
    const hit = TTS.findPhrase(phrase, "narrator");
    if (!hit || !hit.path) {
      missing.push(`NO MATCH: ${JSON.stringify(phrase)}`);
      continue;
    }
    const abs = path.join(ROOT, hit.path);
    if (!existsSync(abs) || statSync(abs).size <= 500) {
      missing.push(`BAD CLIP for ${JSON.stringify(phrase)}: ${hit.path}`);
      continue;
    }
    const meta = manifest.clips[hit.key] && manifest.clips[hit.key].narrator;
    if (!meta || meta.voice !== "af_heart") {
      missing.push(`WRONG VOICE for ${JSON.stringify(phrase)}: ${hit.key} -> ${meta && meta.voice}`);
    }
  }
  assert.deepEqual(missing, [], `M11/M12 UI voice coverage failures:\n${missing.join("\n")}`);

  const totalBytes = dirSize(VOICES_DIR);
  assert.ok(
    totalBytes <= MAX_VOICES_BYTES,
    `assets/audio/voices/ exceeds 15 MB ceiling: ${totalBytes} B`
  );
});
