/* Several tabs of the game sharing one browser storage, on a clock the test moves. Each tab runs the real util.js and
   save.js. With lag, a tab sees another tab's write only after a random delay, as separate browser processes do. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT, SAVE_KEY, seededRandom } from "./game.mjs";

const compile = (list) => list.map((f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));
const scripts = compile(["js/core/util.js", "js/core/save.js"]), oldScripts = compile(["js/core/util.js", "tests/fixtures/save-before-f07.js"]);
export const player = (i, coins = 0, more = {}) => ({ id: "p" + i, name: "Kid" + i, grade: 3, coins, created: 1, ...more });

export function world({ save, extra = {}, lag = 0, locks = false, seed = 1 } = {}) {
  const store = new Map(Object.entries(extra)), tabs = [], rnd = seededRandom(seed);
  if (save !== undefined) store.set(SAVE_KEY, typeof save === "string" ? save : JSON.stringify(save));
  let now = Date.UTC(2027, 0, 11, 16), lockChain = Promise.resolve(), awake = 0;   // awake: timers do not follow the clock when it is changed
  const W = { store, tabs, notices: [], get now() { return now; }, set now(t) { now = t; } };
  /** old: this tab runs the version from before the marks (tests/fixtures/save-before-f07.js), as a tab left open over an update does. */
  W.tab = ({ load = true, old = false } = {}) => {
    const T = { timers: [], queue: [], view: new Map(store), hidden: false, closed: false, on: {}, writes: 0 }; let ids = 0;
    const seen = () => (lag ? T.view : store);
    const tell = (key, newValue) => tabs.forEach((o) => { if (o !== T && !o.closed) o.queue.push({ key, newValue }); });
    const localStorage = {
      getItem: (k) => seen().get(k) ?? null, key: (i) => [...seen().keys()][i] ?? null, get length() { return seen().size; },
      setItem: (k, v) => { if (W.full) throw new Error("QuotaExceededError"); if (k === SAVE_KEY) T.writes++; store.set(k, String(v)); T.view.set(k, String(v)); tell(k, String(v)); },
      removeItem: (k) => { store.delete(k); T.view.delete(k); tell(k, null); }
    };
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
    const listen = (n, f) => (T.on[n] = T.on[n] || []).push(f);
    const ctx = {
      console, localStorage, Date: Clock, addEventListener: listen, document: { get hidden() { return T.hidden; }, body: null, addEventListener: listen },
      setTimeout: (f, ms) => { T.timers.push({ id: ++ids, at: awake + Math.max(0, ms || 0), f }); return ids; },
      clearTimeout: (id) => { T.timers = T.timers.filter((t) => t.id !== id); },
      navigator: locks ? { locks: { request: (_, f) => { const p = lockChain.then(f); lockChain = p.catch(() => {}); return p; } } } : {}
    };
    ctx.window = ctx; ctx.SD = { Kid: { normLook: (l) => ({ skin: 1, ...l }) } };
    vm.createContext(ctx); vm.runInContext("Math", ctx).random = rnd;
    (old ? oldScripts : scripts).forEach((s) => s.runInContext(ctx)); T.ctx = ctx;
    T.S = ctx.SD.save; T.S.onNotice = (kind, text, info) => { W.notices.push({ tab: tabs.indexOf(T), kind, info }); return true; };
    if (load) { T.S.load(); T.S.player = T.S.players[0] || null; }
    T.fire = (n, e = {}) => (T.on[n] || []).forEach((f) => f(e));
    T.events = () => { const q = T.queue; T.queue = []; if (q.length) T.view = new Map(store); q.forEach((e) => T.fire("storage", e)); };
    T.close = () => { T.fire("pagehide"); T.closed = true; };
    tabs.push(T); return T;
  };
  /** Let ms pass: storage events arrive and due timers run. */
  W.run = (ms, step = 20) => {
    for (let t = 0; t < ms; t += step) {
      now += step; awake += step;
      tabs.forEach((T) => {
        if (T.closed || T.frozen) return;
        if (!lag || rnd() < lag) T.events();
        const due = T.timers.filter((x) => x.at <= awake); T.timers = T.timers.filter((x) => x.at > awake); due.forEach((x) => x.f());
      });
    }
  };
  W.disk = () => JSON.parse(store.get(SAVE_KEY));
  W.rnd = rnd;
  return W;
}
