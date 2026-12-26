/* Tests for natural Kokoro-82M af_heart voices (zero robotic speechSynthesis):
 *  (a) all A-Z / 0-9 class-code letters resolve to crisp phonetic Kokoro clips; typing never double-speaks
 *  (b) cache-busting: manifest.json and q/index.json fetched with { cache: "no-cache" }
 *  (c) "Hi, Frost!" / "Hi, I'm Frost!" / "Family Snow Street" / title account screen never hits speechSynthesis
 *  (d) ALL static + dynamic spoken lines in js/games/snowman.js (themes, decorations, names, roll/stack/photo) = 100%
 *  (e) ALL static spoken lines across the other 8 mini-games (bakery, cocoa, delivery, fishing, skating, sled, snowball, studio)
 *  (f) 300+ sampled K-5 Math, ELA, and Word Problem questions resolve to Kokoro clips or stitches
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const MANIFEST_PATH = path.join(ROOT, "assets/audio/voices/manifest.json");
const Q_INDEX_PATH = path.join(ROOT, "assets/audio/q/index.json");

function loadManifests() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const qIndex = JSON.parse(fs.readFileSync(Q_INDEX_PATH, "utf8"));
  return { manifest, qIndex };
}

function makeTtsHarness({ manifest, qIndex }) {
  const synCalls = [];
  const fetchCalls = [];
  const fetchJson = (url, opts) => {
    fetchCalls.push({ url: String(url), opts: opts || null });
    if (String(url).includes("manifest.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) });
    if (String(url).includes("q/index.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(qIndex) });
    return Promise.resolve({ ok: false, status: 404 });
  };
  const syn = {
    speaking: false, pending: false, paused: false,
    getVoices() { return []; }, addEventListener() {}, resume() {}, cancel() {},
    speak(u) { synCalls.push(u.text); if (u.onstart) u.onstart({}); if (u.onend) u.onend({}); }
  };
  const doc = { hidden: false, addEventListener() {}, createElement() { return { setAttribute() {}, appendChild() {}, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, children: [], querySelector() { return null; }, querySelectorAll() { return []; } }; } };
  const win = {
    console, document: doc, performance: { now: () => 1000 },
    speechSynthesis: syn, SpeechSynthesisUtterance: function (t) { this.text = t; },
    fetch: fetchJson, addEventListener() {},
    setTimeout: (f) => { f(); return 1; }, setInterval: () => 1, clearTimeout() {}, clearInterval() {},
    SD: { save: { settings: { readAloud: true, sound: true } } }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/tts.js"), "utf8"), ctx, { filename: "js/core/tts.js" });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/audio.js"), "utf8"), ctx, { filename: "js/core/audio.js" });
  return { SD: win.SD, synCalls, fetchCalls, win };
}

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function extractStaticSpoken(src) {
  const results = new Set();
  const lines = src.split(/\r?\n/);
  for (const line of lines) {
    const callRe = /(?:ctx\.banner|A\.say|SD\.A\.say|\bsay|\bnote)\s*\(([^;]*)\)/g;
    let m;
    while ((m = callRe.exec(line)) !== null) {
      const args = m[1];
      const strRe = /(["'])((?:\\.|(?!\1).)*?)\1/g;
      let sm;
      while ((sm = strRe.exec(args)) !== null) {
        const s = sm[2].replace(/\\'/g, "'").replace(/\\"/g, '"').trim();
        if (s.length < 2 || !/[a-zA-Z]/.test(s)) continue;
        // Skip JS argument fragments and single ternary tokens
        if (/^[a-z0-9_:-]+$/.test(s) || /^,|\s*\+\s*|\bMath\.|\ba11yT\b/.test(s) || /^You$/.test(s)) continue;
        if (/^\s*:\s*["']/.test(s) || /^,\s*\d+\s*\*/.test(s) || /\*\s*a11yT/.test(s)) continue;
        results.add(s);
      }
      const tplRe = /`([^`${}]*)`/g;
      let tm;
      while ((tm = tplRe.exec(args)) !== null) {
        const s = tm[1].trim();
        if (s.length >= 2 && /[a-zA-Z]/.test(s) && !/^,/.test(s) && !/\ba11yT\b|\bMath\./.test(s)) results.add(s);
      }
    }
  }
  return [...results];
}

test("voice manifests use cache: 'no-cache' and versioned cache-busting (voices + q)", async () => {
  const { manifest, qIndex } = loadManifests();
  assert.ok(Number(manifest.version) >= 4, `expected manifest.version >= 4, got ${manifest.version}`);
  assert.ok(Number(qIndex.version) >= 4, `expected q/index.json version >= 4, got ${qIndex.version}`);
  const { SD, fetchCalls } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();
  const mCall = fetchCalls.find((c) => c.url.includes("manifest.json"));
  const qCall = fetchCalls.find((c) => c.url.includes("q/index.json"));
  assert.ok(mCall && mCall.opts && mCall.opts.cache === "no-cache", "manifest.json must fetch with cache: 'no-cache'");
  assert.ok(qCall && qCall.opts && qCall.opts.cache === "no-cache", "q/index.json must fetch with cache: 'no-cache'");

  // ALL 461/461 keys in assets/audio/q/index.json must normalize & resolve via findPhrase
  const qKeys = Object.keys(qIndex.phrases || {});
  assert.equal(qKeys.length, 461, `expected 461 q/index.json phrases, got ${qKeys.length}`);
  const qMisses = qKeys.filter((k) => !SD.TTS.findPhrase(k, "narrator"));
  assert.deepEqual(qMisses, [], `unreachable q/index.json phrases: ${qMisses.slice(0, 5).join(" | ")}`);

  // delivery.js must poll A.isSpeaking() instead of raw speechSynthesis.speaking
  const delivSrc = fs.readFileSync(path.join(ROOT, "js/games/delivery.js"), "utf8");
  assert.ok(!/speechSynthesis\.speaking/.test(delivSrc), "delivery.js must use A.isSpeaking() instead of speechSynthesis.speaking");

  // Stray temp wav must be absent
  assert.ok(!fs.existsSync(path.join(ROOT, "assets/audio/voices/vocab/aria.mp3.51.wav")), "stray aria.mp3.51.wav must be deleted");
});

test("multi-part array A.say([...], { noFallback: true }) plays Kokoro clips and defaults to zero robotic speechSynthesis", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD, synCalls } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  const playedClips = [];
  const playedSeqs = [];
  SD.TTS.playClip = (k, g, fb, o) => { playedClips.push({ k, g, noFallback: !!(o && o.noFallback) }); return Promise.resolve(true); };
  SD.TTS.playSequence = (seq) => { playedSeqs.push(Array.from(seq, (s) => s.key)); return Promise.resolve(true); };

  // 1. Multi-part array (like "Hi, Frost!" + "Family Snow Street") MUST play BOTH clips!
  SD.A.say(["Hi, Frost!", "Family Snow Street"], { noFallback: true });
  await flush();
  assert.equal(synCalls.length, 0);
  assert.ok(playedClips.some((c) => c.k === "ui:acct_hi_frost"), `expected ui:acct_hi_frost to play, got ${JSON.stringify(playedClips)}`);
  assert.ok(playedClips.some((c) => c.k === "ui:acct_family_snow_street"), `expected ui:acct_family_snow_street to play, got ${JSON.stringify(playedClips)}`);

  // 2. Unrecorded line with manifest loaded NEVER calls speechSynthesis unless allowSynth: true
  playedClips.length = 0;
  SD.A.say("Zorgblax quantum xylophone unrecorded line");
  await flush();
  assert.equal(synCalls.length, 0, "no-robot-by-default must suppress speechSynthesis when Kokoro manifest is loaded");

  // 3. Explicit allowSynth: true still allows browser fallback when requested
  SD.A.say("Zorgblax quantum xylophone unrecorded line", { allowSynth: true });
  await flush();
  assert.equal(synCalls.length, 1, "explicit allowSynth: true should invoke speechSynthesis");
});

test("all A-Z and 0-9 code clips exist with phonetic prompts and resolve via findPhrase", async () => {
  const { manifest, qIndex } = loadManifests();
  const EXPECTED_TTS = {
    A: "ay", B: "bee", C: "see", D: "dee", E: "ee", F: "eff", G: "gee", H: "aych",
    I: "eye", J: "jay", K: "kay", L: "ell", M: "em", N: "en", O: "oh", P: "pee",
    Q: "cue", R: "are", S: "ess", T: "tee", U: "you", V: "vee", W: "double you",
    X: "ex", Y: "why", Z: "zee"
  };

  for (const [ch, prompt] of Object.entries(EXPECTED_TTS)) {
    const key = "ui:code_" + ch;
    const entry = manifest.clips[key] && manifest.clips[key].narrator;
    assert.ok(entry, `missing manifest entry ${key}`);
    assert.equal(entry.voice, "af_heart", `${key} should use af_heart`);
    assert.equal(entry.tts, prompt, `${key} should use phonetic prompt "${prompt}"`);
    const abs = path.join(ROOT, entry.path);
    assert.ok(fs.existsSync(abs), `missing file ${entry.path}`);
    assert.ok(fs.statSync(abs).size > 500, `clip too small: ${entry.path}`);
  }
  for (const d of "0123456789") {
    const key = "ui:code_" + d;
    const entry = manifest.clips[key] && manifest.clips[key].narrator;
    assert.ok(entry, `missing manifest entry ${key}`);
    const abs = path.join(ROOT, entry.path);
    assert.ok(fs.existsSync(abs) && fs.statSync(abs).size > 500, `bad file ${entry.path}`);
  }

  const { SD } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
    const hit = SD.TTS.findPhrase(ch, "narrator");
    assert.ok(hit && hit.key === "ui:code_" + ch, `findPhrase(${ch}) -> ${hit && hit.key}`);
    const hitDot = SD.TTS.findPhrase(ch + ".", "narrator");
    assert.ok(hitDot && hitDot.key === "ui:code_" + ch, `findPhrase(${ch}.) -> ${hitDot && hitDot.key}`);
  }
});

test("typing class code characters speaks each letter once, ignores repeat, and never hits speechSynthesis", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD, synCalls } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  const singleClips = [];
  const seqPlays = [];
  SD.A.playVoiceClip = (k, g, fb, o) => { singleClips.push({ k, g, fb, noFallback: !!(o && o.noFallback) }); return Promise.resolve(true); };
  SD.A.playVoiceSequence = (seq, g, o) => { seqPlays.push({ seq, g, noFallback: !!(o && o.noFallback) }); return Promise.resolve(true); };

  function mkEl(tag) {
    const listeners = {};
    const node = {
      tagName: String(tag || "DIV").toUpperCase(), nodeType: 1,
      id: "", className: "", hidden: false, disabled: false, textContent: "", _innerHTML: "",
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) { this._innerHTML = String(v || ""); if (v === "") this.children = []; },
      dataset: {}, style: { setProperty() {} }, attrs: {}, children: [], parentNode: null,
      classList: {
        _set: new Set(),
        add(...cs) { cs.forEach((c) => c && this._set.add(c)); },
        remove(...cs) { cs.forEach((c) => this._set.delete(c)); },
        toggle(c, f) { const on = f === undefined ? !this._set.has(c) : !!f; if (on) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] || null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(ch) { ch.parentNode = node; node.children.push(ch); if (ch.id) byId[ch.id] = ch; return ch; },
      insertBefore(ch, ref) { ch.parentNode = node; if (ch.id) byId[ch.id] = ch; const idx = node.children.indexOf(ref); if (idx >= 0) node.children.splice(idx, 0, ch); else node.children.push(ch); return ch; },
      prepend(ch) { ch.parentNode = node; if (ch.id) byId[ch.id] = ch; node.children.unshift(ch); },
      after() {},
      contains(other) { return other === node || node.children.some((c) => c.contains && c.contains(other)); },
      focus() {}, blur() {}, click() { if (this.onclick) this.onclick(); },
      getClientRects() { return [{}]; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 40, height: 40 }; },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const match = (n) => sel.startsWith(".") ? n.classList && n.classList.contains(sel.slice(1)) : n.tagName && n.tagName.toLowerCase() === sel.toLowerCase();
        const walk = (n) => { for (const c of n.children || []) { if (match(c)) out.push(c); walk(c); } };
        walk(node);
        return out;
      },
      get firstChild() { return node.children[0] || null; },
      get isConnected() { return true; }
    };
    return node;
  }

  const byId = {};
  const register = (id) => { const n = mkEl("div"); n.id = id; byId[id] = n; return n; };
  const body = mkEl("body");
  const titleEl = register("title");
  const playerGrid = register("playerGrid");
  titleEl.appendChild(playerGrid);
  body.appendChild(titleEl);
  body.appendChild(register("audioMixer"));
  body.appendChild(register("dock"));
  body.appendChild(register("qCard"));

  const keyListeners = [];
  const doc = { body, hidden: false, activeElement: body, createElement: (t) => mkEl(t), createTextNode: (t) => ({ nodeType: 3, textContent: t }), getElementById: (id) => byId[id] || null, addEventListener() {} };
  const win = {
    console, document: doc, location: { hostname: "localhost" }, performance: { now: () => 1000 },
    getComputedStyle: () => ({ visibility: "visible" }),
    addEventListener(ev, fn) { if (ev === "keydown") keyListeners.push(fn); },
    setTimeout: () => 1, setInterval: () => 1, clearTimeout() {}, clearInterval() {},
    SD: Object.assign(SD, {
      U: { $: (id) => byId[id] || null, esc: (s) => String(s || "") },
      UI: { toast() {}, renderTitle() {} }, E: { paused: false },
      App: { mode: "title", enterHub() {}, kid: { setLook() {} } },
      Kid: { portrait: () => "data:image/svg+xml,<svg/>", randomLook: () => ({}) },
      Account: {
        state: "in", connected: true, expired: false, waiting: false, wasEnded: false, closed: false,
        boot: { picture_login: true, guest_play: true },
        user: { id: "u1", name: "Frost", needsCode: false, approval: "ok" },
        klass: { name: "Family Snow Street" }, joinCode: "",
        firstName: () => "Frost", isAdult: () => false, player: () => null,
        hasGrade: () => true, fresh: () => true, retry() {}, unfinished: () => 0, onChange() {},
        rosterNames: () => Promise.resolve({ names: [] })
      }
    })
  };
  win.SD.save.players = [];
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/account_ui.js"), "utf8"), ctx, { filename: "js/core/account_ui.js" });

  win.SD.AccountUI.title();
  await flush();
  assert.equal(synCalls.length, 0, "title/mine for Frost + Family Snow Street must never hit speechSynthesis");
  assert.ok(win.SD.TTS.findPhrase("Hi, Frost!", "narrator"), "Hi, Frost! in manifest");
  assert.ok(win.SD.TTS.findPhrase("Hi, I'm Frost!", "narrator"), "Hi, I'm Frost! in manifest");
  assert.ok(win.SD.TTS.findPhrase("Family Snow Street", "narrator"), "Family Snow Street in manifest");
  assert.ok(win.SD.TTS.resolveStitch("Class codes never have a G. Look again.", "narrator"), "invalid key message stitches cleanly");

  win.SD.Account.user = { id: "u2", name: "Zorgblax", needsCode: false, approval: "ok" };
  win.SD.Account.firstName = () => "Zorgblax";
  win.SD.Account.klass = { name: "Room 999 Mystery" };
  win.SD.AccountUI.title();
  await flush();
  assert.equal(synCalls.length, 0, "unknown custom name/class must never hit speechSynthesis");

  win.SD.Account.joinCode = "";
  win.SD.Account.klass = null;
  win.SD.Account.user = { id: "u3", name: "Frost", needsCode: true, approval: "ok" };
  win.SD.AccountUI.title();
  const yesBtn = byId.acctBox.querySelectorAll("button").find((b) => /Yes, I/i.test(b.innerHTML));
  if (yesBtn) yesBtn.click();
  await flush();
  const typeBtn = byId.acctBox.querySelectorAll("button").find((b) => /Type my class code/i.test(b.innerHTML));
  assert.ok(typeBtn, "Type my class code button should exist");
  singleClips.length = 0;
  seqPlays.length = 0;
  typeBtn.click();
  await flush();
  singleClips.length = 0;
  seqPlays.length = 0;

  const dispatchKey = (key, repeat = false) => {
    const ev = { key, repeat, preventDefault() {}, stopPropagation() {}, target: body };
    for (const fn of keyListeners) fn(ev);
  };
  dispatchKey("t"); dispatchKey("t", true);
  dispatchKey("c"); dispatchKey("d"); dispatchKey("f"); dispatchKey("h");
  assert.equal(singleClips.length, 5);
  assert.deepEqual(singleClips.map((x) => x.k), ["ui:code_T", "ui:code_C", "ui:code_D", "ui:code_F", "ui:code_H"]);
  assert.ok(singleClips.every((x) => x.noFallback));
  assert.equal(seqPlays.length, 0);

  dispatchKey("j");
  assert.equal(singleClips.length, 5);
  assert.equal(seqPlays.length, 1);
  assert.equal(seqPlays[0].noFallback, true);
  assert.deepEqual(
    Array.from(seqPlays[0].seq, (s) => s.key),
    ["ui:code_T", "ui:code_C", "ui:code_D", "ui:code_F", "ui:code_H", "ui:code_J", "ui:acct_tap_go"]
  );
  assert.equal(synCalls.length, 0);
});

test("Snowman Workshop: 100% of static lines, themes, decorations, names, and dynamic sentences use Kokoro", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD, synCalls } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  const smSrc = fs.readFileSync(path.join(ROOT, "js/games/snowman.js"), "utf8");
  assert.ok(/noFallback:\s*true/.test(smSrc), "snowman.js say() must pass noFallback: true");

  const lines = extractStaticSpoken(smSrc);
  const misses = [];
  for (const t of lines) {
    const seq = SD.TTS.resolveStitch(t, "narrator");
    if (!seq || !seq.length) misses.push(t);
  }
  assert.deepEqual(misses, [], `Snowman static spoken misses: ${misses.join(" | ")}`);

  // Themes, decorations, and snowman names
  const extras = [
    "Royal Frosty", "Cozy Snowman", "Classic Frosty", "Silly Buddy", "Starry Frosty",
    "Crown", "Beanie + Scarf", "Top Hat + Carrot", "Rainbow Buttons + Earmuffs", "Star Buttons + Scarf",
    "Coal eyes", "Carrot nose", "Coal smile", "Coal buttons", "Rainbow buttons", "Gold star buttons",
    "Stick arms", "Top hat", "Beanie", "Red scarf", "Blue scarf", "Green scarf", "Earmuffs",
    "King Frosty", "Queen Flurry", "Princess Sparkle", "Prince Snowflake",
    "Mr. Frosty", "Sir Snowball", "Professor Chill", "Lord Flurry",
    "Frosty Jr.", "Captain Chill", "Snowy McFlake", "Little Flurry",
    "Snowy", "Chilly Willy", "Flurry the Snowman",
    "All picks used! Take a photo when you're ready.",
    "3 snowballs! Keep going, or decorate.",
    "4 snowballs! Keep going, or decorate.",
    "Cozy Snowman! You matched the request!",
    "You got 3 right, so you get 5 decoration picks. Optional goal: Cozy Snowman, Beanie + Scarf!",
    "You get 2 decoration picks. Optional goal: Royal Frosty, Crown!",
    "3 right! 5 picks!",
    "2 picks. Let's decorate!",
    "Meet King Frosty! You matched the workshop request!",
    "Meet Mr. Frosty!",
    // Snowman results lines (snowman.js:1407)
    "King Frosty is ready!",
    "Mr. Frosty is ready!",
    "You built a snowman with 3 snowballs.",
    "1 decoration",
    "4 decorations",
    "3 of 4 answers right",
    "Royal Frosty: you matched the request!",
    "Cozy Snowman: you matched the request!",
    "More right answers = more stars!"
  ];
  for (const t of extras) {
    const seq = SD.TTS.resolveStitch(t, "narrator");
    assert.ok(seq && seq.length > 0, `Snowman dynamic/item line missed Kokoro: "${t}"`);
  }

  // Runtime check: calling A.say with snowman's noFallback: true produces 0 speechSynthesis calls
  SD.A.playVoiceSequence = () => Promise.resolve(true);
  SD.A.playVoiceClip = () => Promise.resolve(true);
  SD.A.say("Meet King Frosty! You matched the workshop request!", { force: true, noFallback: true });
  SD.A.say("Something completely unknown xyzzy", { force: true, noFallback: true });
  await flush();
  assert.equal(synCalls.length, 0, "Snowman noFallback must never call speechSynthesis");
});

test("all other 8 mini-games static spoken lines + key dynamic sentences resolve to Kokoro", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  const gameFiles = ["bakery.js", "cocoa.js", "delivery.js", "fishing.js", "skating.js", "sled.js", "snowball.js", "snowball_view.js", "studio.js"];
  let total = 0, hit = 0;
  const misses = [];
  for (const gf of gameFiles) {
    const src = fs.readFileSync(path.join(ROOT, "js/games", gf), "utf8");
    const lines = extractStaticSpoken(src);
    for (const t of lines) {
      total++;
      const seq = SD.TTS.resolveStitch(t, "narrator");
      if (seq && seq.length) hit++;
      else misses.push(`${gf}: ${t}`);
    }
  }
  const pct = total ? (hit / total) * 100 : 100;
  console.log(`Other 8 games static coverage: ${hit}/${total} (${pct.toFixed(1)}%)`);
  assert.deepEqual(misses, [], `Mini-game static misses: ${misses.join(" | ")}`);

  // Dynamic game templates & core keepsake cues
  const dynamic = [
    "Order 1 of 5: Snowflake Crunch! Solve to bake!",
    "3x Streak! Boxed!",
    "The tray is full! 12 is the most.",
    "3 right! 35 bonus seconds!",
    "3 right! Bonus round: 35 seconds!",
    "2/3 right! New voices unlocked!",
    "Not quite. The answer is 42.",
    "Pinecrest Cabin", "Maple Hollow", "Cocoa Ridge", "Starlight Chalet", "Summit Lodge",
    "Tap to toss snowballs, slide side to side, and hold to duck behind your fort!",
    "Drag to roll snowballs big, stack smaller ones on top, then tap to dress your snowman!",
    "Steer left or right on the hill, pick the right answer gate and press Go, and scoop snowflakes!",
    "Say yes, or no thanks.",
    // Round 2 critic live dynamic misses
    "Tap to throw! Hold Duck to hide and make snowballs. Block 5 snowballs for a Mega Snowball!",
    "Hmm, I ordered 1 marshmallow.",
    "Hmm, I ordered 5 marshmallows.",
    "You joined Family Snow Street!",
    "Not quite. Look at your card and try again. 2 tries left.",
    "Not quite. Look at your card and try again. 1 try left.",
    "Class codes never have an F. Look again."
  ];
  for (const t of dynamic) {
    const seq = SD.TTS.resolveStitch(t, "narrator");
    assert.ok(seq && seq.length > 0, `Dynamic/UI phrase missed Kokoro: "${t}"`);
  }
});

test("300+ sampled K-5 Math, ELA, and Word Problem questions resolve to Kokoro clips or stitches", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.waitReady(1000);
  await flush();

  const ctx = vm.createContext({
    console, Math, Date, Number, String, Array, Object, RegExp, JSON,
    performance: { now: () => 1000 }, addEventListener() {}, window: null,
    document: {
      hidden: false, addEventListener() {},
      getElementById() { return { innerHTML: "", textContent: "", onclick: null, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, prepend() {} }; },
      createElement() { return { innerHTML: "", textContent: "", querySelectorAll() { return []; }, cloneNode() { return { textContent: "", querySelectorAll() { return []; } }; } }; }
    },
    SD: { save: { settings: {}, players: [] }, Standards: { code: () => "", fields: () => ({}) } }
  });
  ctx.window = ctx;
  for (const f of [
    "js/core/util.js", "js/core/visuals.js", "js/skills/model.js", "js/core/questions.js",
    "js/skills/math.js", "js/skills/ela.js",
    "js/skills/gen/word_kit.js", "js/skills/gen/word_one.js", "js/skills/gen/word_two.js",
    "js/skills/gen/word_three.js", "js/skills/gen/word_four.js", "js/skills/gen/word_five.js"
  ]) {
    const abs = path.join(ROOT, f);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, "utf8"), ctx, { filename: f });
  }

  // Choice lists & previously missing math stems
  for (const phrase of [
    "Is it 12, 14, or 16?",
    "Is it 3 fourths, 1 half, or 2 thirds?",
    "Is it less than, equal to, or greater than?",
    "Is it acute, right, or obtuse?",
    "Is it a circle or a square?",
    "Count by 100s. 100, 200, 300. What comes next?",
    "5 groups of 4. How many in all?",
    "48 cookies are shared equally by 6 kids. How many does each kid get?",
    "63 mittens are shared equally by 9 kids. How many does each kid get?",
    "How many days are in 3 weeks?",
    "How many hours are in 2 days?",
    "How many quarts are in 3 gallons?",
    "octagon"
  ]) {
    const seq = SD.TTS.resolveStitch(phrase, "narrator");
    assert.ok(seq && seq.length > 0, `Math/choice phrase failed to stitch: "${phrase}"`);
  }

  const skills = ctx.SD.Q.realSkills();
  const buckets = { math: [0, 0, []], word: [0, 0, []], ela: [0, 0, []] };
  for (const s of skills) {
    const b = /_words$/.test(s.id) ? "word" : s.subject === "math" ? "math" : "ela";
    for (const g of s.grades) {
      for (let k = 0; k < 3; k++) {
        let q; try { q = s.make(g); } catch (e) { continue; }
        if (!q) continue;
        const text = q.speak || q.title || "";
        if (!text) continue;
        buckets[b][1]++;
        const seq = SD.TTS.resolveStitch(text, "narrator");
        if (seq && seq.length) buckets[b][0]++;
        else buckets[b][2].push(`[${s.id} G${g}] ${text}`);
      }
    }
  }
  const totalQ = buckets.math[1] + buckets.word[1] + buckets.ela[1];
  const hitQ = buckets.math[0] + buckets.word[0] + buckets.ela[0];
  console.log(`K-5 total: ${hitQ}/${totalQ} (${((hitQ / totalQ) * 100).toFixed(1)}%)`);
  for (const k of ["math", "word", "ela"]) {
    const [ok, tot, miss] = buckets[k];
    console.log(`  ${k}: ${ok}/${tot} (${((ok / tot) * 100).toFixed(1)}%)`);
    if (miss.length) console.log(`  sample ${k} misses:`, miss.slice(0, 5));
  }
  assert.ok(totalQ >= 300, `expected >= 300 sampled questions, got ${totalQ}`);
  assert.equal(buckets.math[0], buckets.math[1], `expected 100% Math coverage, got ${buckets.math[0]}/${buckets.math[1]}`);
  assert.ok(buckets.word[0] / buckets.word[1] >= 0.99, `expected >=99% Word Problem coverage, got ${buckets.word[0]}/${buckets.word[1]}`);
  assert.ok(buckets.ela[0] / buckets.ela[1] >= 0.96, `expected >=96% ELA coverage, got ${buckets.ela[0]}/${buckets.ela[1]}`);
});
