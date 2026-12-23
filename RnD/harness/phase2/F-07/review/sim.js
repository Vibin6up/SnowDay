// Node model of several tabs sharing one localStorage. Each tab is a vm context running the real util.js + save.js.
const vm = require("vm"), fs = require("fs");
function world(root) {
  const W = { now: 1_800_000_000_000, store: new Map(), tabs: [], quota: Infinity, notices: [] };
  const size = () => { let n = 0; W.store.forEach((v, k) => { n += k.length + v.length; }); return n; };
  W.tab = function (opts) {
    opts = opts || {};
    const T = { timers: [], tid: 0, hidden: false, L: { doc: {}, win: {} }, queue: [], view: new Map(W.store) };
    const ls = {
      getItem: (k) => { const m = W.lag ? T.view : W.store; return m.has(k) ? m.get(k) : null; },
      setItem: (k, v) => {
        v = String(v); const old = W.store.get(k);
        if (size() - (old ? k.length + old.length : 0) + k.length + v.length > W.quota) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; }
        W.store.set(k, v); T.view.set(k, v);
        W.tabs.forEach((o) => { if (o !== T && !o.closed) o.queue.push({ key: k, newValue: v, oldValue: old == null ? null : old }); });
      },
      removeItem: (k) => { const old = W.store.get(k); W.store.delete(k); T.view.delete(k); W.tabs.forEach((o) => { if (o !== T && !o.closed) o.queue.push({ key: k, newValue: null, oldValue: old }); }); },
      key: (i) => Array.from(W.store.keys())[i], get length() { return W.store.size; }
    };
    const D = function (...a) { return a.length ? new Date(...a) : new Date(W.now); }; D.now = () => W.now; D.prototype = Date.prototype;
    const ctx = {
      console, localStorage: ls, Date: D, JSON, Math, Object, Array, Map, Set, String, Number, Infinity, isFinite, Error,
      setTimeout: (f, ms) => { T.timers.push({ id: ++T.tid, at: W.now + Math.max(0, ms || 0), f }); return T.tid; },
      clearTimeout: (id) => { T.timers = T.timers.filter((t) => t.id !== id); },
      document: { get hidden() { return T.hidden; }, body: null, addEventListener: (n, f) => { (T.L.doc[n] = T.L.doc[n] || []).push(f); } },
    };
    ctx.window = ctx; ctx.addEventListener = (n, f) => { (T.L.win[n] = T.L.win[n] || []).push(f); };
    ctx.SD = { Kid: { normLook: (l) => Object.assign({}, l || { skin: 1 }) }, UI: { setCoins() {}, onPlayersChanged() {} } };
    vm.createContext(ctx);
    ["js/core/util.js", "js/core/save.js"].forEach((f) => vm.runInContext(fs.readFileSync(root + "/" + f, "utf8"), ctx, { filename: f }));
    T.ctx = ctx; T.S = ctx.SD.save; T.S.onNotice = (k, t, i) => { W.notices.push([W.tabs.indexOf(T), k, i]); return true; };
    T.S.load(); if (opts.pick != null) T.S.player = T.S.players[opts.pick];
    T.fire = (where, n, e) => (T.L[where][n] || []).forEach((f) => f(e || {}));
    T.events = () => { const q = T.queue; T.queue = []; if (q.length) T.view = new Map(W.store); q.forEach((e) => T.fire("win", "storage", e)); };   // deliver storage events
    T.hide = (h) => { T.hidden = h; T.fire("doc", "visibilitychange"); };
    T.close = () => { T.fire("win", "pagehide"); T.closed = true; };
    T.kill = () => { T.closed = true; };
    W.tabs.push(T); return T;
  };
  /** Let ms pass: storage events are delivered and due timers run, in 10 ms steps. */
  W.run = function (ms, step) {
    step = step || 10;
    for (let t = 0; t < ms; t += step) {
      W.now += step;
      W.tabs.forEach((T) => { if (T.closed) return; if (!W.lag || Math.random() < W.lag) T.events(); const due = T.timers.filter((x) => x.at <= W.now); T.timers = T.timers.filter((x) => x.at > W.now); due.forEach((x) => x.f()); });
    }
  };
  W.disk = () => JSON.parse(W.store.get("snowDay.v1"));
  W.seed = (o, extra) => { W.store.clear(); W.store.set("snowDay.v1", typeof o === "string" ? o : JSON.stringify(o)); Object.entries(extra || {}).forEach(([k, v]) => W.store.set(k, v)); };
  return W;
}
const pl = (i, c, more) => Object.assign({ id: "p" + i, name: "Kid" + i, grade: 3, coins: c == null ? 100 : c, created: 1 }, more || {});
module.exports = { world, pl };
