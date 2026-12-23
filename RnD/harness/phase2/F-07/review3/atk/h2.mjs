// Extended copy of tests/lib/tabs.mjs: frozen tabs, forced tab id, selectable root.
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
export const SAVE_KEY = "snowDay.v1";
export function seededRandom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cache = new Map();
const scriptsOf = (root) => { if (!cache.has(root)) cache.set(root, ["js/core/util.js", "js/core/save.js"].map((f) => new vm.Script(fs.readFileSync(path.join(root, f), "utf8"), { filename: f }))); return cache.get(root); };
export const player = (i, coins = 0, more = {}) => ({ id: "p" + i, name: "Kid" + i, grade: 3, coins, created: 1, ...more });
export function world({ root, save, extra = {}, lag = 0, locks = false, seed = 1 } = {}) {
  const store = new Map(Object.entries(extra)), tabs = [], rnd = seededRandom(seed);
  if (save !== undefined) store.set(SAVE_KEY, typeof save === "string" ? save : JSON.stringify(save));
  let now = Date.UTC(2027, 0, 11, 16), mono = 0, lockChain = Promise.resolve();
  const W = { store, tabs, notices: [], get now() { return now; }, set now(t) { now = t; } };
  W.tab = ({ load = true, uid = null, ui = true, root: troot = root } = {}) => {
    const T = { timers: [], queue: [], view: new Map(store), hidden: false, closed: false, frozen: false, on: {}, writes: 0, uiCoins: [] }; let ids = 0;
    const seen = () => (lag ? T.view : store);
    const tell = (key, newValue) => tabs.forEach((o) => { if (o !== T && !o.closed) o.queue.push({ key, newValue }); });
    const localStorage = {
      getItem: (k) => seen().get(k) ?? null, key: (i) => [...seen().keys()][i] ?? null, get length() { return seen().size; },
      setItem: (k, v) => { if (W.full && k.startsWith(SAVE_KEY)) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } if (k === SAVE_KEY) { T.writes++; if (W.trace) { let d = {}; try { d = JSON.parse(v); } catch (e) {} W.trace.push({ tab: tabs.indexOf(T), at: now, coins: d.players && d.players[0] && d.players[0].coins, w: d.w }); } } store.set(k, String(v)); T.view.set(k, String(v)); tell(k, String(v)); },
      removeItem: (k) => { store.delete(k); T.view.delete(k); tell(k, null); }
    };
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
    const listen = (n, f) => (T.on[n] = T.on[n] || []).push(f);
    const ctx = {
      console, localStorage, Date: Clock, addEventListener: listen, document: { get hidden() { return T.hidden; }, body: null, addEventListener: listen },
      setTimeout: (f, ms) => { T.timers.push({ id: ++ids, at: mono + Math.max(0, ms || 0), f }); return ids; },
      clearTimeout: (id) => { T.timers = T.timers.filter((t) => t.id !== id); },
      navigator: locks ? { locks: { request: (_, f) => { const p = lockChain.then(f); lockChain = p.catch(() => {}); return p; } } } : {}
    };
    ctx.window = ctx; ctx.SD = { Kid: { normLook: (l) => ({ skin: 1, ...l }) } };
    if (ui) ctx.SD.UI = { setCoins: (c) => T.uiCoins.push(c), onPlayersChanged() {} };
    vm.createContext(ctx); vm.runInContext("Math", ctx).random = rnd;
    const sc = scriptsOf(troot); sc[0].runInContext(ctx);
    if (uid) { const real = ctx.SD.U.uid; let first = true; ctx.SD.U.uid = () => { if (first) { first = false; return uid; } return real(); }; }
    sc[1].runInContext(ctx);
    T.ctx = ctx; T.S = ctx.SD.save; T.S.onNotice = (kind, text, info) => { W.notices.push({ tab: tabs.indexOf(T), kind, text, info, at: now }); return true; };
    if (load) { T.S.load(); T.S.player = T.S.players[0] || null; }
    T.fire = (n, e = {}) => (T.on[n] || []).forEach((f) => f(e));
    T.events = () => { const q = T.queue; T.queue = []; if (q.length) T.view = new Map(store); q.forEach((e) => T.fire("storage", e)); };
    T.close = () => { T.fire("pagehide"); T.closed = true; };
    T.kill = () => { T.closed = true; };
    T.hide = (h) => { T.hidden = h; T.fire("visibilitychange"); };
    tabs.push(T); return T;
  };
  W.run = (ms, step = 20) => {
    for (let t = 0; t < ms; t += step) {
      now += step; mono += step;
      tabs.forEach((T) => {
        if (T.closed || T.frozen) return;
        if (!lag || rnd() < lag) T.events();
        const due = T.timers.filter((x) => x.at <= mono); T.timers = T.timers.filter((x) => x.at > mono); due.forEach((x) => x.f());
      });
    }
  };
  W.disk = () => JSON.parse(store.get(SAVE_KEY));
  W.rnd = rnd;
  return W;
}
