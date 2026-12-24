/* Accounts without a browser or a server: tabs that run the real util.js, save.js, net.js and sync.js, on one or more
   devices (each with its own storage and IndexedDB), against a small stand-in for the server that keeps the rules of
   server/INTERFACE.md "Sync" (shadow mode). Everything runs on a clock the test moves, and a tab can be killed between any
   two things it does. The real server is used by tools/test_sync.py. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { ROOT, seededRandom } from "./game.mjs";

const script = (f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
const base = ["js/core/util.js", "js/core/save.js", "js/core/remediation.js"].map(script), later = { "js/core/net.js": script("js/core/net.js"), "js/core/sync.js": script("js/core/sync.js") };
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
/** The key the server gives an account at each sign-in. */
export const sealKey = (id) => crypto.createHash("sha256").update("server secret|" + id).digest("hex");
export const DAY = 864e5, GROUPS = [{ id: "starter", reward: { key: "hat:aurora_crown" } }];

/** The server's side: accounts, the ledger, sections. */
export class Server {
  constructor(clock) { this.clock = clock; this.acc = {}; this.requests = []; this.fault = null; this.session = "kid1"; this.csrf = "proof1"; this.reports = []; this.price = { "ride:skates": 30, "pet:fox": 75, "hat:bear": 20 }; this.answersOff = false; }
  of(id) { return this.acc[id] || (this.acc[id] = { balance: 0, rev: 0, seen: new Map(), ledger: [], items: new Set(), once: {}, ever: new Set(), sections: {}, answers: 0, plays: 0, seenAnswers: [] }); }
  /** The school day (server/src/Core/SchoolDay.php): this.zone = hours the site is ahead of UTC. */
  dayAt(ms) { return new Date(ms + (this.zone || 0) * 36e5).toISOString().slice(0, 10); }
  told() { const at = this.clock() + (this.zone || 0) * 36e5; return { id: this.dayAt(this.clock()), left_s: Math.ceil((864e5 - at % 864e5) / 1000) }; }
  state(a) { const day = this.dayAt(this.clock()); return { day: this.told(), wallet: { balance: a.balance, rev: a.rev }, inventory: [...a.items].sort(), once: { day, today: a.once[day] || [], ever: [...a.ever] }, gifts: [] }; }
  handle(method, url, headers, text) {
    const bad = (status, code, more = {}) => ({ status, body: { error: { code, message: "x", ...more } } });
    if (url === "/client-errors") { this.reports.push(JSON.parse(text).message); return { status: 204 }; }
    if (!this.session) return bad(401, "not_signed_in");
    if (url === "/me") return { status: 200, body: { user: { id: this.session }, csrf: this.csrf } };
    if (url === "/me/save") { const a = this.of(this.session); return { status: 200, body: { server_time: this.clock(), account: this.session, ...this.state(a), sections: Object.fromEntries(["look", "equip", "porch", "prefs", "progress"].map((n) => [n, a.sections[n] || { rev: 0, value: {} }])), games: a.plays ? { sled: { plays: a.plays, best: 5 } } : {} } }; }
    if (headers["X-SD-CSRF"] !== this.csrf) return bad(403, "forbidden");
    const b = JSON.parse(text); this.requests.push(b);
    if (b.account !== this.session) return bad(409, "wrong_account");
    if (b.events.length > 200) return bad(413, "too_many_events", { fields: { max_events: "200" } });
    const f = this.fault && this.fault(b); if (f) return f;
    const a = this.of(b.account), results = [], off = this.clock() - b.client_time;
    const list = b.events.map((e, i) => ({ e, i })).sort((x, y) => x.e.t - y.e.t || x.e.seq - y.e.seq || x.i - y.i); let moved = false;
    for (const { e, i } of list) {
      const say = (r) => { results[i] = { id: e.id, ...r }; };
      if (a.seen.has(e.id)) { say({ r: "dup", was: a.seen.get(e.id) }); continue; }
      const f1 = this.verdict && this.verdict(e); if (f1) { if (f1.r === "refused") a.seen.set(e.id, "refused"); say(f1); continue; }
      const day = e.d.day || this.dayAt(e.t + off), pay = (n, why) => { if (n) { a.balance += n; moved = true; a.ledger.push({ id: e.id, n, why }); } };
      let r = "ok";
      if (e.type === "coins") pay(e.d.amount, e.d.reason);
      else if (e.type === "purchase") { if (a.items.has(e.d.item)) r = "refused"; else { a.items.add(e.d.item); pay(-Math.min(e.d.price, a.balance), "shop"); } }
      else if (e.type === "collect") { if (/^(ach|reward):/.test(e.d.key)) { a.ever.add("collect:" + e.d.key); const g = GROUPS.find((x) => "reward:" + x.id === e.d.key); if (g) a.items.add(g.reward.key); } else (a.once[day] = a.once[day] || []).push("collect:" + e.d.key); pay(e.d.coins || 0, e.d.key); }
      else if (e.type === "santa") { (a.once[day] = a.once[day] || []).push("santa:" + e.d.flyby + (e.d.part === "bonus" ? ":q" : "")); pay(e.d.coins, "santa"); }
      else if (e.type === "answer") { a.answers++; a.seenAnswers.push(e.d); } else if (e.type === "game_end") a.plays++;
      a.seen.set(e.id, r); say(r === "ok" ? { r } : { r, code: "already_owned" });
    }
    if (moved) a.rev++;
    const secs = {};
    for (const [n, s] of Object.entries(b.sections || {})) {
      const have = a.sections[n] || { rev: 0, value: {} };
      if (/"(q_?|question_?)?grade/i.test(JSON.stringify(s.value || {}))) secs[n] = { r: "refused", code: "bad_section" };
      else if (!("value" in s)) { if (s.rev !== have.rev) secs[n] = { r: "take", ...copy(have) }; }
      else if (canon(s.value) === canon(have.value)) secs[n] = { r: "ok", rev: have.rev };
      else if (s.rev === have.rev) { a.sections[n] = { rev: have.rev + 1, value: copy(s.value) }; secs[n] = { r: "ok", rev: have.rev + 1 }; }
      else secs[n] = { r: "conflict", ...copy(have) };
    }
    return { status: 200, body: { server_time: this.clock(), next_sync_s: 30, account: b.account, results, ...this.state(a), sections: secs, config: b.config_version === (this.config || { version: "v1" }).version ? { version: b.config_version } : this.config || { version: "v1" } } };
  }
}

export function cloudWorld({ seed = 1 } = {}) {
  const rnd = seededRandom(seed); let real = Date.UTC(2027, 0, 11, 16);       // the true time: the server's
  const W = { tabs: [], get real() { return real; }, set real(t) { real = t; } }; W.server = new Server(() => real);
  /** A computer: its own storage, database and clock (skew ms beside the true time). */
  W.device = ({ idb = true, locks = true, files = {} } = {}) => {
    const D = { store: new Map(Object.entries(files)), q: new Map(), s: new Map(), skew: 0, online: true, idb, full: false, busy: null, steps: 0 };
    const waiters = [];
    D.locks = locks ? { request(_, o, fn) {
      if (!fn) { fn = o; o = {}; }
      return new Promise((ok, no) => {
        const go = () => { D.busy = fn; Promise.resolve().then(() => fn({})).then(ok, no).finally(() => { if (D.busy === fn) D.busy = null; const n = waiters.shift(); if (n) n(); }); };
        if (!D.busy) go(); else if (o.ifAvailable) Promise.resolve(fn(null)).then(ok, no); else waiters.push(go);
      });
    } } : undefined;
    D.free = () => { D.busy = null; const n = waiters.shift(); if (n) n(); };   // the browser gives a dead tab's lock away
    D.tab = async ({ app = "hub" } = {}) => {
      const T = { D, dead: false, hidden: false, timers: [], on: {}, queue: [], killAt: Infinity }; let ids = 0;
      /** Everything that lasts goes through here, so a test can kill the tab before any one of them. */
      const step = () => { if (T.dead) return false; if (++D.steps >= T.killAt) { T.kill(); return false; } return true; };
      const others = () => W.tabs.filter((o) => o.D === D && o !== T && !o.dead);
      const localStorage = {
        getItem: (k) => D.store.get(k) ?? null, key: (i) => [...D.store.keys()][i] ?? null, get length() { return D.store.size; },
        setItem: (k, v) => { if (!step()) return; if (D.full) throw new Error("QuotaExceededError"); D.store.set(k, String(v)); others().forEach((o) => o.queue.push({ key: k, newValue: String(v) })); },
        removeItem: (k) => { if (!step()) return; D.store.delete(k); others().forEach((o) => o.queue.push({ key: k, newValue: null })); }
      };
      class Clock extends Date { constructor(...a) { super(...(a.length ? a : [real + D.skew])); } static now() { return real + D.skew; }
        /* D.tz: hours the device's own zone is ahead of UTC (not set: this computer's) */
        shown() { return new Date(this.getTime() + D.tz * 36e5); }
        getFullYear() { return D.tz == null ? super.getFullYear() : this.shown().getUTCFullYear(); } getMonth() { return D.tz == null ? super.getMonth() : this.shown().getUTCMonth(); } getDate() { return D.tz == null ? super.getDate() : this.shown().getUTCDate(); } }
      const listen = (n, f) => (T.on[n] = T.on[n] || []).push(f);
      const ctx = {
        console, localStorage, Date: Clock, TextEncoder, URL, AbortController, crypto: { randomUUID: () => { const h = Array.from({ length: 32 }, () => Math.floor(rnd() * 16).toString(16)).join(""); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; } },
        performance: { now: () => T.awake }, addEventListener: listen,
        document: { get hidden() { return T.hidden; }, body: null, addEventListener: listen, querySelector: () => null, createElement: () => ({ remove() {} }), head: { appendChild(el) { later[el.src].runInContext(ctx); Promise.resolve().then(el.onload); } } },
        setTimeout: (f, ms) => { T.timers.push({ id: ++ids, at: T.awake + Math.max(0, ms || 0), f }); return ids; }, clearTimeout: (id) => { T.timers = T.timers.filter((t) => t.id !== id); },
        setInterval: (f, ms) => { const again = () => { f(); T.timers.push({ id: ++ids, at: T.awake + ms, f: again }); }; T.timers.push({ id: ++ids, at: T.awake + ms, f: again }); return 0; },
        navigator: { locks: D.locks, userAgent: "node" },
        fetch: (url, o) => new Promise((ok, no) => {
          if (!step() || !D.online) { if (!T.dead) no(new Error("offline")); return; }
          const r = W.server.handle(o.method, url.replace("/api/v1", ""), o.headers, o.body);
          if (!step()) return;                                     // sent, but the tab is gone before the answer
          if (r === "lost" || r.lost) { no(new Error("the answer was lost")); return; }
          ok({ ok: r.status < 300, status: r.status, headers: { get: () => null }, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) });
        })
      };
      if (D.idb) { ctx.IDBKeyRange = { bound: (a) => a[0] }; ctx.indexedDB = { open() { const rq = {}; Promise.resolve().then(() => { rq.result = fakeDb(D, step, () => T.dead); if (!T.dead) rq.onsuccess(); }); return rq; } }; }
      T.awake = 0; ctx.window = ctx;
      ctx.SD = { Kid: { normLook: (l) => ({ skin: 1, grade: 3, ...l }) }, App: { mode: app, enterHub() {} }, Games: { cur: null, current: () => ctx.SD.Games.cur, start(id) { ctx.SD.Games.cur = id; ctx.SD.App.mode = "game"; } }, Ach: { GROUPS }, Q: fakeQ(ctx) };
      vm.createContext(ctx); vm.runInContext("Math", ctx).random = rnd;
      base.forEach((s) => s.runInContext(ctx)); T.ctx = ctx; T.SD = ctx.SD; T.S = ctx.SD.save; T.S.onNotice = () => true; T.S.load();
      T.fire = (n, e = {}) => (T.on[n] || []).forEach((f) => f(e));
      T.kill = () => { T.dead = true; if (D.busy) D.free(); };
      T.close = () => { T.fire("pagehide"); T.kill(); };
      T.me = () => T.S.players.find((p) => p.id === "acct-" + T.S.account);
      /** What account.js does: sign in, make the player if there is none, and play. */
      T.signIn = async (id = "kid1", o = {}) => {
        let done = false; const wait = T.S.signIn({ user: { id, display_name: "Fern" }, csrf: W.server.csrf, seal: sealKey(id), here: o.here !== false }).then(() => { done = true; });
        while (!done && !T.dead) await W.run(200, 100);
        if (T.dead) return null; await wait;
        if (!T.me() && T.S.account) { T.S.players.push(T.S.normPlayer({ id: "acct-" + id, name: "Fern", look: o.look, grade: 3 })); T.S.persist(true); }
        if (T.me() && !o.title) T.S.player = T.me(); return T.me();
      };
      T.signOut = async (o) => { let done = false; T.S.signOut(o).then(() => { done = true; }); for (let i = 0; i < 400 && !done && !T.dead; i++) await W.run(100, 50); return done; };
      W.tabs.push(T); return T;
    };
    return D;
  };
  /** Let ms pass on every device. */
  W.run = async (ms, step = 250) => {
    for (let t = 0; t < ms; t += step) {
      real += step;
      for (const T of W.tabs) {
        if (T.dead) continue; T.awake += step;
        const q = T.queue; T.queue = []; q.forEach((e) => T.fire("storage", e));
        const due = T.timers.filter((x) => x.at <= T.awake); T.timers = T.timers.filter((x) => x.at > T.awake); for (const x of due) if (!T.dead) x.f();
      }
      await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
    }
  };
  return W;
}
const LIST = [["m3_mult", "math", [3]], ["m3_area", "math", [3]], ["m4_mult", "math", [4]], ["e3_vocab", "ela", [3, 4]]].map(([id, subject, grades]) => ({ id, subject, grades }));
export const code = (id, l) => { let h = 0x811c9dc5; for (const c of id + ":" + l) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0"); };
/** What sync.js needs of questions.js. */
const fakeQ = (ctx) => ({ code, realSkills: () => LIST, byId: Object.fromEntries(LIST.map((s) => [s.id, s])), level: () => 3, PIC_SKILLS: ["m0_count", "e0_first"], record() {}, setLevels(o) { const p = ctx.SD.save.player; p.qs = Object.fromEntries(Object.entries(o).map(([s, l]) => [s, code(s, l)])); ctx.SD.save.persist(); } });
/** As much of IndexedDB as sync.js uses. All of a transaction is kept, or nothing of it. */
function fakeDb(D, step, dead) {
  return {
    transaction() {
      const work = [], t = { objectStore(name) {
        const m = D[name], key = (x) => (name === "q" ? x.a + "|" + x.id : x.a);
        return {
          put: (x) => { x = copy(x); work.push(() => m.set(key(x), x)); return {}; }, delete: (k) => { work.push(() => m.delete(Array.isArray(k) ? k.join("|") : k)); return {}; },
          get: (k) => ({ result: copy(m.get(k)) }), getAll: (a) => ({ result: copy([...m.values()].filter((x) => a === undefined || x.a === a)) })
        };
      } };
      Promise.resolve().then(() => { if (work.length ? !step() : dead()) return; work.forEach((f) => f()); t.oncomplete(); });
      return t;
    }, close() {}
  };
}
