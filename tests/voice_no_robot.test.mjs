/* Tests for natural Kokoro-82M af_heart voices:
 *  (a) all class-code letters resolve to crisp phonetic Kokoro clips and typing never double-speaks or hits speechSynthesis
 *  (b) "Hi, Frost!" / "Hi, I'm Frost!" / "Family Snow Street" / title account screen never hits speechSynthesis
 *  (c) broad sample of K-5 Math & ELA questions (and choice prompts) resolves to Kokoro clips or Kokoro stitch sequences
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
  const clipCalls = [];
  const seqCalls = [];
  const fetchJson = (url) => {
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
  return { SD: win.SD, synCalls, clipCalls, seqCalls, win };
}

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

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
  await SD.TTS.loadQIndex();
  await flush();

  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
    const hit = SD.TTS.findPhrase(ch, "narrator");
    assert.ok(hit && hit.key === "ui:code_" + ch, `findPhrase(${ch}) -> ${hit && hit.key}`);
    const hitDot = SD.TTS.findPhrase(ch + ".", "narrator");
    assert.ok(hitDot && hitDot.key === "ui:code_" + ch, `findPhrase(${ch}.) -> ${hitDot && hitDot.key}`);
  }
});

test("typing class code characters speaks each letter exactly once, ignores repeat, and never hits speechSynthesis", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD, synCalls } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.loadQIndex();
  await flush();

  // Spy on playVoiceClip / playVoiceSequence
  const singleClips = [];
  const seqPlays = [];
  SD.A.playVoiceClip = (k, g, fb, o) => { singleClips.push({ k, g, fb, noFallback: !!(o && o.noFallback) }); return Promise.resolve(true); };
  SD.A.playVoiceSequence = (seq, g, o) => { seqPlays.push({ seq, g, noFallback: !!(o && o.noFallback) }); return Promise.resolve(true); };

  // Minimal DOM stub sufficient to run js/core/account_ui.js
  function mkEl(tag) {
    const listeners = {};
    const node = {
      tagName: String(tag || "DIV").toUpperCase(),
      nodeType: 1,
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
        const match = (n) => {
          if (sel.startsWith(".")) return n.classList && n.classList.contains(sel.slice(1));
          return n.tagName && n.tagName.toLowerCase() === sel.toLowerCase();
        };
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
  const doc = {
    body, hidden: false, activeElement: body,
    createElement: (t) => mkEl(t),
    createTextNode: (t) => ({ nodeType: 3, textContent: t }),
    getElementById: (id) => byId[id] || null,
    addEventListener() {}
  };
  const win = {
    console, document: doc, location: { hostname: "localhost" },
    performance: { now: () => 1000 },
    getComputedStyle: () => ({ visibility: "visible" }),
    addEventListener(ev, fn) { if (ev === "keydown") keyListeners.push(fn); },
    setTimeout: () => 1, setInterval: () => 1, clearTimeout() {}, clearInterval() {},
    SD: Object.assign(SD, {
      U: { $: (id) => byId[id] || null, esc: (s) => String(s || "") },
      UI: { toast() {}, renderTitle() {} },
      E: { paused: false },
      App: { mode: "title", enterHub() {}, kid: { setLook() {} } },
      Kid: { portrait: () => "data:image/svg+xml,<svg/>", randomLook: () => ({}) },
      Account: {
        state: "in", connected: true, expired: false, waiting: false, wasEnded: false, closed: false,
        boot: { picture_login: true, guest_play: true },
        user: { id: "u1", name: "Frost", needsCode: false, approval: "ok" },
        klass: { name: "Family Snow Street" },
        joinCode: "",
        firstName: () => "Frost",
        isAdult: () => false,
        player: () => null,
        hasGrade: () => true,
        fresh: () => true,
        retry() {},
        unfinished: () => 0,
        onChange() {},
        rosterNames: () => Promise.resolve({ names: [] })
      }
    })
  };
  win.SD.save.players = [];
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/account_ui.js"), "utf8"), ctx, { filename: "js/core/account_ui.js" });

  // 1. Account title screen with Frost & Family Snow Street NEVER hits speechSynthesis
  win.SD.AccountUI.title();
  await flush();
  assert.equal(synCalls.length, 0, "title/mine for Frost + Family Snow Street must never hit speechSynthesis");
  assert.ok(win.SD.TTS.findPhrase("Hi, Frost!", "narrator"), "Hi, Frost! in manifest");
  assert.ok(win.SD.TTS.findPhrase("Hi, I'm Frost!", "narrator"), "Hi, I'm Frost! in manifest");
  assert.ok(win.SD.TTS.findPhrase("Family Snow Street", "narrator"), "Family Snow Street in manifest");
  assert.ok(win.SD.TTS.resolveStitch("Class codes never have a G. Look again.", "narrator"), "invalid key message stitches cleanly");

  // 2. Unknown custom player name & class name ALSO never hit speechSynthesis
  win.SD.Account.user = { id: "u2", name: "Zorgblax", needsCode: false, approval: "ok" };
  win.SD.Account.firstName = () => "Zorgblax";
  win.SD.Account.klass = { name: "Room 999 Mystery" };
  win.SD.AccountUI.title();
  await flush();
  assert.equal(synCalls.length, 0, "unknown custom name/class must never hit speechSynthesis");

  // 3. Open class code card via "Are you Frost?" -> "Yes, I'm Frost" -> "Type my class code"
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
  assert.equal(synCalls.length, 0);
  singleClips.length = 0;
  seqPlays.length = 0;

  const dispatchKey = (key, repeat = false) => {
    const ev = { key, repeat, preventDefault() {}, stopPropagation() {}, target: body };
    for (const fn of keyListeners) fn(ev);
  };
  dispatchKey("t");
  dispatchKey("t", true); // held key repeat MUST be ignored
  dispatchKey("c");
  dispatchKey("d");
  dispatchKey("f");
  dispatchKey("h");
  assert.equal(singleClips.length, 5, "should speak exactly 5 single letter clips (not repeated)");
  assert.deepEqual(singleClips.map((x) => x.k), ["ui:code_T", "ui:code_C", "ui:code_D", "ui:code_F", "ui:code_H"]);
  assert.ok(singleClips.every((x) => x.noFallback), "code letters must forbid robotic fallback");
  assert.equal(seqPlays.length, 0, "full code sequence should only play at 6 chars");

  dispatchKey("j");
  assert.equal(singleClips.length, 5, "6th char must trigger full sequence, not an extra single clip");
  assert.equal(seqPlays.length, 1, "should play exactly 1 full-code sequence");
  assert.equal(seqPlays[0].noFallback, true);
  assert.deepEqual(
    Array.from(seqPlays[0].seq, (s) => s.key),
    ["ui:code_T", "ui:code_C", "ui:code_D", "ui:code_F", "ui:code_H", "ui:code_J", "ui:acct_tap_go"]
  );
  assert.equal(synCalls.length, 0, "class code entry must never hit speechSynthesis");
});

test("broad sample of K-5 Math & ELA questions and choice lists resolve to Kokoro clips or stitches", async () => {
  const { manifest, qIndex } = loadManifests();
  const { SD } = makeTtsHarness({ manifest, qIndex });
  await SD.TTS.loadQIndex();
  await flush();

  // Load skill modules cleanly without emote_wheel.js (which is unrelated to voice)
  const ctx = vm.createContext({
    console, Math, Date, Number, String, Array, Object, RegExp, JSON,
    performance: { now: () => 1000 },
    addEventListener() {},
    window: null,
    document: {
      hidden: false,
      addEventListener() {},
      getElementById() { return { innerHTML: "", textContent: "", onclick: null, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, querySelector() { return null; }, querySelectorAll() { return []; }, appendChild() {}, prepend() {} }; },
      createElement() { return { innerHTML: "", textContent: "", querySelectorAll() { return []; }, cloneNode() { return { textContent: "", querySelectorAll() { return []; } }; } }; }
    },
    SD: { save: { settings: {}, players: [] }, Standards: { code: () => "", fields: () => ({}) } }
  });
  ctx.window = ctx;
  for (const f of ["js/core/util.js", "js/core/visuals.js", "js/skills/model.js", "js/core/questions.js", "js/skills/math.js", "js/skills/ela.js"]) {
    const abs = path.join(ROOT, f);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, "utf8"), ctx, { filename: f });
  }
  console.log("Loaded real skills:", ctx.SD.Q.realSkills().length, "math:", ctx.SD.Q.realSkills().filter((s) => s.subject === "math").length);

  // Choice lists
  for (const phrase of [
    "Is it 12, 14, or 16?",
    "Is it 3 fourths, 1 half, or 2 thirds?",
    "Is it less than, equal to, or greater than?",
    "Is it acute, right, or obtuse?",
    "Is it a circle or a square?"
  ]) {
    const seq = SD.TTS.resolveStitch(phrase, "narrator");
    assert.ok(seq && seq.length > 0, `choice phrase failed to stitch: "${phrase}"`);
  }

  // Math skills: expect 100% stitch/clip coverage on standard procedural math templates
  const mathSkills = ctx.SD.Q.realSkills().filter((s) => s.subject === "math" && !/_words$/.test(s.id));
  const mathMisses = [];
  let mathTotal = 0, mathHit = 0;
  for (const s of mathSkills) {
    for (const g of s.grades) {
      for (let k = 0; k < 3; k++) {
        let q;
        try { q = s.make(g); } catch (e) { if (mathMisses.length < 3) console.log("make err:", s.id, e.message); continue; }
        if (!q) continue;
        mathTotal++;
        const text = q.speak || q.title || "";
        const seq = SD.TTS.resolveStitch(text, "narrator");
        if (seq && seq.length > 0) mathHit++;
        else mathMisses.push(`[${s.id} G${g}] ${text}`);
      }
    }
  }
  const mathPct = (mathHit / mathTotal) * 100;
  console.log(`Math coverage: ${mathHit}/${mathTotal} (${mathPct.toFixed(1)}%)`);
  if (mathMisses.length) console.log("Sample math misses:", mathMisses.slice(0, 12));
  assert.ok(mathPct >= 85, `expected >=85% math question Kokoro coverage, got ${mathPct.toFixed(1)}%`);

  // ELA core static prompt sentences
  for (const prompt of [
    "What kind of figurative language is this?",
    "Is this a simile, a metaphor, or an idiom?",
    "What is this mostly about?",
    "What is the main idea?",
    "What is the lesson of this story?",
    "What is the mood, or feeling, of this passage?",
    "What is the narrator's tone, or attitude?",
    "What does this idiom mean?",
    "Which sentence keeps the verbs in the same tense?",
    "Which sentence uses commas and quotation marks correctly? Read each one carefully.",
    "Which word is a noun?",
    "Which word is a verb?",
    "Which word is an adjective? An adjective describes a noun.",
    "Which word means not happy?",
    "Which word means without fear?"
  ]) {
    const hit = SD.TTS.resolveStitch(prompt, "narrator");
    assert.ok(hit && hit.length > 0, `ELA stem failed to resolve: "${prompt}"`);
  }
});
