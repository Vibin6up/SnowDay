/* Loads the real game scripts into Node, so tests can call them without a browser.
   The script list and its order come from index.html, so a new file joins by itself. The page is a stand-in that
   accepts anything and draws nothing: test rules, saves, prices and questions here; test what a player sees in
   tools/smoke.py.
     const { SD, storage } = loadGame({ saved: '{"players":[]}' }); */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SAVE_KEY = "snowDay.v1";
/** Files the page fetches later, when a child is about to need them (SD.Q.WORD_FILES). A test has them from the start. */
export const WORD_FILES = ["word_kit", "word_one", "word_two", "word_three", "word_four", "word_five"].map((f) => `js/skills/gen/${f}.js`);
const compiled = new Map();   // file -> vm.Script, so a second loadGame() only runs the code

/** The game's own scripts in page order, as paths from the project root. */
export function pageScripts() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1].split("?")[0]).filter((s) => !/^(https?:)?\/\//.test(s));
}

/** Same numbers every run (mulberry32), so a failure can be repeated. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** An object that takes any read, write or call. Reads as 0 in sums and as an empty list in loops. */
function blank() {
  const kept = new Map();
  const p = new Proxy(function () {}, {
    get(_, k) {
      if (kept.has(k)) return kept.get(k);
      if (k === Symbol.toPrimitive) return (hint) => (hint === "string" ? "" : 0);
      if (k === Symbol.iterator) return () => [][Symbol.iterator]();
      if (k === "then" || typeof k === "symbol") return undefined;   // not a promise
      if (k === "length") return 0;
      const v = blank(); kept.set(k, v); return v;
    },
    set(_, k, v) { kept.set(k, v); return true; },
    has: () => true,
    apply: () => blank(),
    construct: () => blank()
  });
  return p;
}

/**
 * o.saved    text already in the browser's storage under the save key
 * o.storage  your own localStorage stand-in (for example one that is full)
 * o.files    load only these scripts instead of the page's list and WORD_FILES
 * o.seed     start of the random numbers (default 1)
 */
export function loadGame(o = {}) {
  const kept = new Map(o.saved == null ? [] : [[SAVE_KEY, o.saved]]);
  const storage = o.storage || {
    getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); },
    removeItem: (k) => { kept.delete(k); }, clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; }
  };
  const element = () => {   // text that goes in through innerHTML comes out of textContent (SD.Q reads titles that way)
    const e = blank(); let html = "";
    e.hidden = true; e.classList = { add() {}, remove() {}, toggle: () => false, contains: () => false };   // nothing is open
    return new Proxy(e, {
      get: (t, k) => (k === "innerHTML" ? html : k === "textContent" ? html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : t[k]),
      set: (t, k, v) => { if (k === "innerHTML") html = String(v); else if (k === "textContent") html = String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); else t[k] = v; return true; }
    });
  };
  const document = blank();
  document.createElement = element; document.createElementNS = element;
  document.querySelectorAll = () => []; document.getElementsByTagName = () => [];
  document.querySelector = () => null;
  const byId = new Map();
  document.getElementById = (id) => { if (!byId.has(id)) byId.set(id, element()); return byId.get(id); };
  document.fonts = { ready: new Promise(() => {}), load: () => new Promise(() => {}) };
  document.addEventListener = document.removeEventListener = () => {};
  document.hidden = false; document.readyState = "complete";
  // Timers never fire: nothing the game schedules can run after a test has ended.
  let timer = 0;
  const win = {
    console, performance, document, localStorage: storage, sessionStorage: storage, navigator: { userAgent: "node", language: "en-US", onLine: true, maxTouchPoints: 0 },
    location: { href: "http://localhost/", origin: "http://localhost", hostname: "localhost", protocol: "http:", search: "", hash: "", pathname: "/" },
    innerWidth: 1366, innerHeight: 600, devicePixelRatio: 1,
    setTimeout: () => ++timer, setInterval: () => ++timer, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => ++timer, cancelAnimationFrame() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), getComputedStyle: () => blank(),
    fetch: () => new Promise(() => {}), URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone, Image: function () { return blank(); }
  };
  win.window = win.self = win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext("Math", ctx).random = seededRandom(o.seed ?? 1);
  const run = (f) => {
    if (!compiled.has(f)) compiled.set(f, new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));
    compiled.get(f).runInContext(ctx);
  };
  const isThree = (f) => /\/three(\.min)?\.js$/.test(f);
  const files = (o.files || pageScripts().concat(WORD_FILES)).filter((f) => f !== "js/main.js" && !isThree(f));   // main.js starts the game itself
  run(pageScripts().find(isThree) || "lib/three.min.js");
  ctx.THREE.WebGLRenderer = function () { return blank(); };
  for (const f of files) {
    try { run(f); } catch (e) { throw new Error(`${f} fails while loading: ${e.stack || e}`); }
  }
  return { SD: ctx.SD, window: ctx, storage };
}
