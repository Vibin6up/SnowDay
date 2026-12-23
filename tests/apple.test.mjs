/* iPads and iPhones (Safari). Nobody can run Safari here: these tests prove that OUR code does the right thing when a
   stand-in follows Safari's published rules. They do not prove what Safari itself does. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { ROOT, loadGame } from "./lib/game.mjs";

/* ---------- nothing newer than the oldest iOS we promise ---------- */
/* js/ must run on iOS 15.4 (iPad Air 2, iPad mini 4 and iPhone 7 end at 15.8), teach/ on 16.0.
   A lookbehind also hides in a string that is built into a RegExp later, so the text of the whole file is searched. */
const TOO_NEW = [   // [what, pattern, first iOS that has it]
  ["regex lookbehind", /\(\?<[=!]/, 16.4],
  ["regex v flag", /[=(,:]\s*\/(?![/*])(?:\\.|[^/\\\n])+\/[a-u]*v[a-z]*\s*[;,.)]/, 17],
  ["regex part flags (?i:", /\(\?[ims]+(?:-[ims]+)?:/, 26],
  ["class static block", /\bstatic\s*\{/, 16.4],
  ["AbortSignal.timeout", /\bAbortSignal\.timeout\b/, 16],
  ["AbortSignal.any", /\bAbortSignal\.any\b/, 17.4],
  ["array copy methods", /\.(?:toSorted|toReversed|toSpliced)\s*\(/, 16],
  ["Object.groupBy / Map.groupBy", /\b(?:Object|Map)\.groupBy\b/, 17.4],
  ["Promise.withResolvers", /\bPromise\.withResolvers\b/, 17.4],
  ["Promise.try", /\bPromise\.try\b/, 18.2],
  ["Array.fromAsync", /\bArray\.fromAsync\b/, 16.4],
  ["isWellFormed / toWellFormed", /\.(?:is|to)WellFormed\s*\(/, 16.4],
  ["OffscreenCanvas", /\bnew\s+OffscreenCanvas\b/, 16.4],
  ["CompressionStream", /\bnew\s+(?:Dec|C)ompressionStream\b/, 16.4],
  ["import with { type }", /\bimport\b[^;\n]*\bwith\s*\{\s*type\b/, 17.2],
  ["requestIdleCallback without a check", /(?<!window\.)\brequestIdleCallback\s*\(/, 99]
];
const KNOWN = { "teach/js/backends/http.js": ["AbortSignal.timeout"] };   // allowed there: teach/ promises 16.0
const PROMISE = { js: 15.4, teach: 16 };
const tooNew = (text, promised) => TOO_NEW.filter(([, re, since]) => since > promised && re.test(text)).map(([what]) => what);

test("shipped scripts use nothing newer than the oldest iOS we promise", () => {
  const bad = [];
  for (const [dir, promised] of Object.entries(PROMISE)) {
    const list = fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => /\.(m?js|html)$/.test(f)).map((f) => `${dir}/${f}`);
    assert.ok(list.length > 5, `${dir}/ has scripts`);
    if (dir === "js") list.push("index.html");
    for (const f of list) for (const what of tooNew(fs.readFileSync(path.join(ROOT, f), "utf8"), promised)) if (!(KNOWN[f] || []).includes(what)) bad.push(`${f}: ${what}`);
  }
  assert.deepEqual(bad, []);
});
test("the search above really finds them", () => {
  for (const s of ['const A = "(?<=\\\\d)-";', "x.replace(/(?<!a)b/g, c)", "class A { static { go(); } }", "list.toSorted()", "s.match(/[a--b]/v)"]) assert.equal(tooNew(s, 15.4).length, 1, s);
  for (const s of ["/(?<year>\\d+)/.exec(t)", "a / b / v;", "{ static: 1 }", "window.requestIdleCallback(fn)"]) assert.deepEqual(tooNew(s, 15.4), [], s);
});

test("the whiteboard finds the same set-ups without a lookbehind", () => {
  const { SD } = loadGame();
  const see = (title, answer) => SD.Whiteboard.parseVerticalMath({ title, body: "", answers: [{ text: String(answer), correct: true }, { text: "1" }] });
  for (const [title, answer, text] of [["12 - 5 = ?", 7, "12 − 5"], ["12-5", 7, "12 − 5"], ["3 x 4", 12, "3 × 4"], ["3 X 4", 12, "3 × 4"], ["12 divided by 4", 3, "12 ÷ 4"],
    ["1/4 + 2/4", "3/4", "1/4 + 2/4"], ["$3.50 plus $1.25", "$4.75", "$3.50 + $1.25"], ["1,240 − 40", "1,200", "1,240 − 40"]]) assert.equal(see(title, answer).text, text, title);
  for (const [title, answer] of [["3x4", 12], ["A well-known 12 and 5", 7], ["5 - 2 - 1", 2], ["box x 4 and 3", 12], ["x - 4 = 3", 7], ["12/4", 3], ["12 / 4", 3]]) assert.equal(see(title, answer).kind, "prompt", title);
});

/* ---------- sound and speech, with stand-ins ---------- */
const flush = async () => { for (let i = 0; i < 8; i++) await null; };
/** audio.js and tts.js on a clock we turn by hand. The voice drops every line without a word until speak() is called inside a tap. */
function page() {
  let now = 1000, ids = 0, timers = [], inTap = false;
  const on = {}, heard = [], calls = { resume: 0, cancel: 0 };
  const listen = (n, fn) => { (on[n] = on[n] || []).push(fn); };
  const node = () => new Proxy(function () {}, { get: (t, k) => (k in t && k !== "length" && k !== "name" ? t[k] : k === Symbol.toPrimitive ? () => 0 : (t[k] = k === "getChannelData" ? () => new Float32Array(8) : node())), set: (t, k, v) => { t[k] = v; return true; }, apply: () => node() });
  let ctx = null;
  class AudioContext {
    constructor() {
      ctx = this; this.state = "suspended"; this.sampleRate = 8000; this.held = false;
      return new Proxy(this, { get: (t, k) => (k === "currentTime" ? now / 1000 : k in t ? t[k] : node()), set: (t, k, v) => { t[k] = v; return true; } });
    }
    resume() { calls.resume++; if (this.held && !inTap) return Promise.reject(new Error("only in a tap")); this.state = "running"; return Promise.resolve(); }
    suspend() { this.state = "suspended"; return Promise.resolve(); }
  }
  const syn = {
    speaking: false, pending: false, paused: false, open: false, list: [], u: null,
    getVoices() { return this.list; }, addEventListener() {}, resume() { this.paused = false; },
    cancel() { calls.cancel++; const u = this.u; this.u = null; this.speaking = false; if (u && u.onerror) u.onerror({ error: "canceled" }); },
    speak(u) { if (inTap) this.open = true; if (!this.open) return; heard.push(u.text); this.u = u; this.speaking = true; set(() => { if (this.u !== u) return; if (u.onstart) u.onstart({}); set(() => { if (this.u !== u) return; this.u = null; this.speaking = false; if (u.onend) u.onend({}); }, 300); }, 20); }
  };
  const set = (fn, ms, every) => { timers.push({ id: ++ids, at: now + (ms || 0), fn, every }); return ids; };
  const document = { hidden: false, addEventListener: listen };
  class Clip { constructor() { page.clip = this; this.paused = true; this.currentTime = 0; } play() { this.plays = (this.plays || 0) + 1; this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } }
  const win = { console, document, performance: { now: () => now }, AudioContext, speechSynthesis: syn, SpeechSynthesisUtterance: function (t) { this.text = t; }, Audio: Clip, addEventListener: listen, fetch: () => Promise.reject(new Error("offline")),
    setTimeout: (f, ms) => set(f, ms), setInterval: (f, ms) => set(f, ms, ms), clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); }, clearInterval() {}, SD: { save: { settings: {} } } };
  win.window = win;
  const c = vm.createContext(win);
  win.__now = () => now; vm.runInContext("Date.now = __now", c);
  for (const f of ["js/core/tts.js", "js/core/audio.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), c, { filename: f });
  const fire = (n) => (on[n] || []).forEach((fn) => fn({ type: n }));
  return {
    A: win.SD.A, TTS: win.SD.TTS, syn, calls, fire, document, get ctx() { return ctx; }, get clip() { return page.clip; },
    lines: () => heard.filter((t) => t.trim()), heard,
    tap(fn) { inTap = true; fire("touchend"); fire("click"); if (fn) fn(); inTap = false; },
    async run(ms) { const end = now + ms; await flush(); for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; now = Math.max(now, t.at); if (t.every) t.at += t.every; else timers.shift(); t.fn(); await flush(); } now = end; }
  };
}

for (const state of ["interrupted", "suspended"]) {
  for (const back of ["visibilitychange", "pageshow", "focus"]) test(`our code resumes ${state} sound on ${back} (stand-in, not Safari)`, async () => {
    const p = page(); p.tap(() => p.A.unlock()); await p.run(200); assert.equal(p.ctx.state, "running");
    p.ctx.state = state; p.fire(back); await p.run(200);
    assert.equal(p.ctx.state, "running");
  });
  test(`our code resumes ${state} sound at the next tap when coming back was not enough (stand-in, not Safari)`, async () => {
    const p = page(); p.tap(() => p.A.unlock()); await p.run(200);
    p.ctx.state = state; p.ctx.held = true; p.fire("visibilitychange"); p.fire("pageshow"); await p.run(500);
    assert.equal(p.ctx.state, state); p.tap(); await p.run(50);
    assert.equal(p.ctx.state, "running");
  });
}
test("our code leaves sound off while the page is hidden, and never wakes a closed one", async () => {
  const p = page(); p.tap(() => p.A.unlock()); await p.run(200);
  p.document.hidden = true; p.fire("visibilitychange"); await p.run(1000); assert.equal(p.ctx.state, "suspended");
  const n = p.calls.resume; p.fire("focus"); p.tap(); assert.equal(p.calls.resume, n);
  p.document.hidden = false; p.ctx.state = "closed"; p.fire("visibilitychange"); assert.equal(p.calls.resume, n);
});
test("music is planned again after an interruption (stand-in, not Safari)", async () => {
  const p = page(); p.tap(() => p.A.unlock()); p.A.music("cozy"); await p.run(3000);
  p.ctx.state = "interrupted"; await p.run(500); const quiet = p.A.musicStats().notes; await p.run(5000);
  assert.equal(p.A.musicStats().notes, quiet, "nothing is planned while it is off");
  p.fire("visibilitychange"); await p.run(8000);
  assert.ok(p.A.musicStats().notes > quiet);
});
test("a recorded clip that the system paused plays on, and a paused voice too (stand-in, not Safari)", async () => {
  const p = page(); p.TTS.playClip("emote:hello", "girl"); await p.run(10);
  const el = p.clip; el.currentTime = 0.4; el.paused = true; p.syn.paused = true;
  p.fire("visibilitychange"); assert.equal(el.paused, false); assert.equal(el.plays, 2); assert.equal(p.syn.paused, false);
});
test("the first tap opens speech for lines that come later from a timer (stand-in, not Safari)", async () => {
  const p = page(); p.tap(); await p.run(1000);
  p.A.say("Welcome to town!"); await p.run(2000);
  p.TTS.speak("Which one is a circle?"); await p.run(2000);
  assert.deepEqual(p.lines(), ["Welcome to town!", "Which one is a circle?"]);
  for (let i = 0; i < 5; i++) { p.tap(); await p.run(500); }
  assert.equal(p.heard.filter((t) => !t.trim()).length, 1, "one empty line is enough");
});
test("a line dropped before the first tap frees the music, and is spoken if the tap comes at once (stand-in, not Safari)", async () => {
  const p = page(); let done = 0;
  p.A.say("Nobody hears this", { onDone: () => done++ }); await p.run(1000); assert.equal(p.A.isSpeaking(), true);
  await p.run(800); assert.equal(done, 1); assert.equal(p.A.isSpeaking(), false);
  p.A.say("Hello!", { onDone: () => done++ }); await p.run(100); p.tap(); await p.run(3000);
  assert.deepEqual(p.lines(), ["Hello!"]); assert.equal(done, 2); assert.equal(p.A.isSpeaking(), false);
});
test("a new line cancels the one before it, and only the new one goes on", async () => {
  const p = page(); p.tap(); await p.run(500); const n = p.calls.cancel; let first = 0;
  p.A.say(["One", "Two"], { onDone: () => first++ }); await p.run(100); p.A.say("Three"); await p.run(3000);
  assert.ok(p.calls.cancel >= n + 2); assert.deepEqual(p.lines(), ["One", "Three"]); assert.equal(first, 0);
});
test("voices that arrive late without an event are found", () => {
  const p = page(); assert.equal(p.A.voice(), null);
  p.syn.list = [{ name: "Samantha", lang: "en-US" }]; assert.equal(p.A.voice().name, "Samantha");
});
