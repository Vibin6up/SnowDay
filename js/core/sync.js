/* Snow Day core: the save of a signed-in account (F-19). Fetched by SD.save.cloud() at the first sign-in, never by guests.

   WHERE THINGS ARE
     snowDay.acct.<id>     the open account's save: the format, the two-tab rules and the marks of save.js. One player, "acct-<id>".
                           Two parts of that player are this file's:
                             box    events that happened and are in no other place yet
                             cloud  what is known about the server's copy (see fresh())
     IndexedDB snowDay.sync
        q                  the queue: one row for each event, by [account, event id]. n: its place, hold: when it may go again, m: its seal
        s                  after a sign-out: choices that could not be sent (sections), and since when they wait
     snowDay.acct.<id>.key the key of the account's seals, from the server, as long as its save is open here
     snowDay.sealed.<id>   the same on its way to IndexedDB, or for good in a browser without one
     snowDay.sync.v1       when this browser last sent, for all tabs: no reload can make it send too often
   WHAT HAPPENS TO AN EVENT (a coin, a purchase, an answer ...)
     1. save.js calls note(): the event gets its id and goes into the box, in the same write as the coins it explains.
     2. A cycle moves the box to the queue, sends the oldest events, and takes out those the server has an answer for.
     It is in one place or in two, never in none, and its id never changes: the server counts an id once. So a tab may die
     anywhere in between. Only one tab runs a cycle at a time.
   SEALS. What waits here after a sign-out can be changed by the next child, with the browser's tools. So each event, and the
     choices, carry a keyed check (HMAC-SHA-256). The key is the server's, the same at each sign-in of this account and given to
     nobody else; it leaves this computer with the save. At the next sign-in whatever has no good seal is thrown away and never
     sent. The same goes for a whole save that somebody puts here for an account (open()). The seal guards what waits after a sign-out,
     nothing more: beside an open save lies its key. (Taking events away, or the site's whole data, nothing in a browser can prevent.)
   COINS are the server's balance plus every event it has not answered for. They are worked out new from those two after each
   reply and never added up from replies, so a reply that comes twice, late or never makes no coin and loses none.
   FOR OTHER FILES (in save.js, so they are there before this one is fetched)
     SD.save.signIn(me)    me = the reply of GET /me, or {user: {id}} when the server is away. Resolves when S.players has that
                           account's player and no other, or nobody if it has none yet. Again and again is fine.
     SD.save.signOut(o)    sends what is waiting (8 s at most; not at all with {send: false}), takes the account's save off this
                           computer and opens the guests' file. Then resolves.
     S.x                   what save.js calls: norm(player) reads this file's part of a player, before(player) runs in front of
                           each write, note(type, d) adds an event to the player, undo(event) takes it back.
     SD.Sync.on, .state, .giftSeen   for the screens, below.
   HOW save.js READS AND WRITES A SAVE (guests' and accounts' alike)
     The whole save is one string, and several tabs can have it open. Every write that changes something is numbered per
     tab (1, 2, 3 ...), and its change is kept as a small difference (`known`). A stored text says which changes it holds:
       w = {f: format, by, g, cut, seen: {tab: [number of its newest change in here, g of that change]}},  d = the newest changes
     A change is added to a text if, and only if, its number is higher than the one in `seen`. So none can be counted twice
     or lost, whatever order the texts arrive in. When two tabs write in the same instant one text is gone, but the storage
     event still brings its `d`, so every open tab can add the missing change again, even if the tab that made it is closed.
     g counts writes over all tabs (each write is one higher than any its tab has seen). It says which of two choices is
     newer and which tabs have been silent longest; only the newest MAX_SEEN tabs stay in `seen`, and `cut` is the highest g
     dropped that way: a change up to there, from a tab not in `seen`, counts as added. The clock decides nothing here:
     Chromebook clocks jump.
   The format of what is sent, and what to do with each code, is server/INTERFACE.md, "Sync". */
(function (SD) {
  "use strict";
  const S = SD.save, Net = SD.Net, P = S.parts;
  const TAG = "acct-", FILE = "snowDay.acct.", SEAL = "snowDay.sealed.", GAP = "snowDay.sync.v1", MARK = "snowDay.account.v1", MIRROR = "snowDay.town.v1";
  const MONEY = ["coins", "purchase", "collect", "santa"], DAY = 864e5;
  const MAX_EVENTS = 200, MAX_BYTES = 190000, LAST_BYTES = 58000;   // one batch; the one while the page closes
  const LEAST_GAP = 5, DRAIN_GAP = 6, POLL = 300, KEEP_DAYS = 60, SEALED_DAYS = 14;
  const C = {};
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {}), list = (l) => (Array.isArray(l) ? l : []);
  const copy = (o) => JSON.parse(JSON.stringify(o));
  /** The same text for the same content, whatever the order of its fields. */
  const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join() + "]" : v && typeof v === "object" ? "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join() + "}" : JSON.stringify(v));
  /** 128 bits of a text, as 32 hex digits (cyrb128). Not a secret: it only has to be the same in every tab. */
  function hash(text) {
    let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
    for (let i = 0; i < text.length; i++) {
      const k = text.charCodeAt(i);
      a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233); c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179);
    }
    a = Math.imul(c ^ (a >>> 18), 597399067); b = Math.imul(d ^ (b >>> 22), 2869860233); c = Math.imul(a ^ (c >>> 17), 951274213); d = Math.imul(b ^ (d >>> 19), 2716044179);
    return [a ^ b ^ c ^ d, b ^ a, c ^ a, d ^ a].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  const asId = (h, v) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${v}${h.slice(13, 16)}-${"89ab"[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  function newId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return asId([...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join(""), "4");
  }
  /** The id of something that can happen only once: the same in every tab, so the server counts it once even if two tabs tell it. */
  const onceId = (account, what) => asId(hash(account + "|" + what), "8");
  /** HMAC-SHA-256 as hex. In here because crypto.subtle only answers later, and a sign-out has to seal at once. key: hex. */
  const K = [], H0 = [];
  for (let n = 2; K.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (!prime) continue; const f = (x) => ((x - Math.floor(x)) * 4294967296) | 0; if (H0.length < 8) H0.push(f(Math.sqrt(n))); K.push(f(Math.cbrt(n))); }
  function sha(bytes) {
    const n = bytes.length, len = ((n + 72) >> 6) << 6, b = new Uint8Array(len), v = new DataView(b.buffer), w = new Int32Array(64); let h = H0;
    b.set(bytes); b[n] = 128; v.setUint32(len - 8, Math.floor(n / 536870912)); v.setUint32(len - 4, (n << 3) >>> 0);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < len; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + w[i - 7] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
      let [a, c, d, e, f, g, j, k] = h;
      for (let i = 0; i < 64; i++) {
        const t = (k + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & j)) + K[i] + w[i]) | 0, u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
        k = j; j = g; g = f; f = (e + t) | 0; e = d; d = c; c = a; a = (t + u) | 0;
      }
      h = [a, c, d, e, f, g, j, k].map((x, i) => (x + h[i]) | 0);
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer); h.forEach((x, i) => ov.setInt32(i * 4, x)); return out;
  }
  function hmac(key, text) {
    const k = new Uint8Array(64), enc = new TextEncoder().encode(text); (String(key).match(/../g) || []).slice(0, 64).forEach((x, i) => { k[i] = parseInt(x, 16); });
    const join = (pad, m) => { const o = new Uint8Array(64 + m.length); k.forEach((x, i) => { o[i] = x ^ pad; }); o.set(m, 64); return sha(o); };
    return [...join(0x5c, join(0x36, enc))].map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  C.hmac = hmac;
  let key = "";                             // of the open account
  const keyOf = (id) => (S.account === id && key) || localStorage.getItem(FILE + id + ".key") || "";
  const sealOf = (k, id, e) => hmac(k, canon([id, wire(e)])), sealOfChoices = (k, id, d) => hmac(k, canon([id, obj(d.sections), d.base || null, d.sent || null]));
  const size = (t) => new TextEncoder().encode(t).length;
  /** Whole characters only: half an emoji would be refused (bad_text). */
  const cut = (t, n) => Array.from(String(t)).slice(0, n).join("");
  const own = (id) => S.players.find((p) => p.id === TAG + id);
  const me = () => (S.account ? own(S.account) : undefined);

  /* ---------- An account's part of a player (save.js calls these) ---------- */
  /* at, rev: the server's clock and the wallet's number in the newest reply. sec: section -> {r: revision, h: what was the
     same on both sides, x: what the server refused}. ev: once-only things already told. fly: Santa's visits {d: day, s: {seed:
     number}, m: highest number known}. gap: days that have answers the server was never sent. n: the last event's seq. q: 1 while the queue in IndexedDB has
     events: should the browser not open it, the coins on the screen must not be worked out without them. hb: the counts of
     answers the server and this device agreed on last; hs: the history that was sent and has no answer yet (see SECTIONS.progress). */
  const fresh = (c) => { c = obj(c); const f = obj(c.fly); return { n: +c.n || 0, at: +c.at || 0, rev: +c.rev || 0, sec: obj(c.sec), ev: list(c.ev), fly: { d: String(f.d || ""), s: obj(f.s), m: +f.m || 0 }, gap: list(c.gap), day: obj(c.day).d ? c.day : null, cfg: String(c.cfg || ""), q: c.q ? 1 : 0, hb: c.hb || null, hs: c.hs || null }; };
  const wire = (e) => ({ id: e.id, seq: e.seq, t: e.t, type: e.type, d: e.d });
  const signed = (k, id, e) => (e.m || !k ? e : Object.assign(e, { m: sealOf(k, id, e) }));
  const isEvent = (e) => !!e && typeof e.id === "string" && typeof e.type === "string" && e.t > 0 && !!e.d && typeof e.d === "object";
  /** Skill ids as names of counts, and a readable refresher, of a save from before they were codes (D73). */
  function coded(p) {
    const ids = (o) => { Object.keys(obj(o)).forEach((k) => { if (!/^[a-z]+\d_/i.test(k)) return; const c = token(k, "*"), a = o[k], b = o[c]; o[c] = !b ? a : Array.isArray(a) ? a.map((x, i) => (+x || 0) + (+b[i] || 0)) : Math.max(a, b); delete o[k]; }); };
    const st = obj(p.stats), r = p.pendingRemediation; ids(st.skills); ids(p.skillStreaks); Object.values(obj(st.daily)).forEach((d) => ids(obj(d).skills));
    if (r && r.skillId) { const sk = SD.Q.byId[r.skillId], g = r.grade || p.grade || 3; p.pendingRemediation = sk ? { code: token(r.skillId, sk.grades.reduce((a, b) => (Math.abs(b - g) < Math.abs(a - g) ? b : a))) } : null; }
  }
  function norm(p) { if (String(p.id).startsWith(TAG)) coded(p); return String(p.id).startsWith(TAG) ? { box: list(p.box).filter(isEvent), cloud: fresh(p.cloud) } : null; }
  const both = (b, m, t) => list(t).filter((x) => list(m).includes(x) || !list(b).includes(x)).concat(list(m).filter((x) => !list(b).includes(x) && !list(t).includes(x)));
  P.lists.push("box");
  P.rules.box = function (b, m, t) {        // both tabs' new events, each id once; what one tab has moved to the queue is gone
    const ids = (l) => new Set(list(l).map((e) => e.id)), B = ids(b), M = ids(m), T = ids(t);
    return list(t).filter((e) => M.has(e.id) || !B.has(e.id)).concat(list(m).filter((e) => !B.has(e.id) && !T.has(e.id))).sort((x, y) => x.seq - y.seq);
  };
  P.rules.cloud = function (b, m, t) {
    b = fresh(b); m = fresh(m); t = fresh(t);
    const late = m.at > t.at || (m.at === t.at && canon([m.sec, m.hs]) !== canon([b.sec, b.hs])) ? m : t, f = m.fly.d > t.fly.d ? m.fly : t.fly;
    return { n: Math.max(m.n, t.n), at: late.at, rev: late.rev, sec: late.sec, day: late.day, cfg: late.cfg, hb: late.hb, hs: late.hs, q: m.q !== b.q ? m.q : t.q, ev: both(b.ev, m.ev, t.ev), gap: both(b.gap, m.gap, t.gap),
      fly: m.fly.d === t.fly.d ? { d: f.d, s: Object.assign({}, m.fly.s, t.fly.s), m: Math.max(m.fly.m, t.fly.m) } : f };
  };

  /* The most that waits on a device (INTERFACE.md, "Offline"). Beyond it heartbeats go and no more answers are taken; coins,
     purchases, finds and plays always are. FULL: the box, in a browser without IndexedDB: localStorage has room for no more. */
  const FULL = 2000, MAX_QUEUE = 6000; let queued = 0, topSeq = 0;
  function add(p, type, d, id) {
    p.cloud.n = Math.max(p.cloud.n, topSeq) + 1;
    const e = { id: id || newId(), seq: p.cloud.n, t: Math.max(1, Date.now()), type, d };
    if (queued + p.box.length >= MAX_QUEUE && (type === "answer" || type === "session")) { missed(p, e); return null; }
    if (p.box.length >= FULL) {
      const old = p.box.findIndex((x) => x.type === "session");
      if (old >= 0) p.box.splice(old, 1);
      else if (type === "answer" || type === "session") { missed(p, e); return null; }
    }
    if (!p.box.some((x) => x.id === e.id)) p.box.push(e);
    return e;
  }
  const missed = (p, e) => { const k = S.dayKey(e.t); if (!p.cloud.gap.includes(k)) p.cloud.gap.push(k); };

  /* Which game it is: SD.Games.current() is empty already when the end of a game is paid. */
  let game = "", sid = "", question = null;
  C.asked = (q, fn, extra) => { question = q && typeof q === "object" ? { q, rushed: !!(q.rushed || (extra && extra.rushed)) } : null; try { return fn(); } finally { question = null; } };
  const inGame = () => !!(SD.App && SD.App.mode === "game");
  if (SD.Games && SD.Games.start) { const go = SD.Games.start; SD.Games.start = function (id) { game = id; sid = newId(); return go.apply(this, arguments); }; }
  if (SD.Q && SD.Q.record) {                // save.js is told only the skill; the question itself is here
    const go = SD.Q.record;
    SD.Q.record = function (q, first, ms, extra) { return C.asked(q, () => go.apply(this, arguments), extra); };
  }
  const place = () => (inGame() ? "game" : { title: "menu", create: "menu", hub: "town", lodge: "lodge", closet: "shop" }[SD.App && SD.App.mode] || "town");
  /** The code of a skill at a question grade (server/INTERFACE.md, "Settings"). Only this leaves the browser, never the two (D73). */
  function token(id, grade) { let h = 0x811c9dc5; for (const c of id + ":" + grade) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0"); }
  C.token = token;

  /* What kind of mistake a wrong pick was ("err", the second pick "err2") and which step of a word problem went wrong ("step_miss", 0 is the
     first). A choice of the question bank names its mistake as answer.err or Branch 5's kebab-case answer.why (content/error_tags.json);
     a game whose pick is no choice puts it on the question (q.err, q.why, q.err2), and SD.StepCoach's step as q.stepMiss. Words of a closed
     list only, the same as server/src/Sync/Catalog.php MISTAKES and js/core/adaptive.js (tests/mistakes.test.mjs): anything else is "other".
     Never a level, a skill id or a standard (D60, D73). */
  const MISTAKES = ["near_fact", "no_regroup", "added_before_dividing", "off_by_one", "place_value", "reversed", "wrong_operation", "guess",
    "extra_number", "missed_step", "unit_mismatch", "remainder_drop", "remainder_ignore"];
  const MISTAKE_FROM_WHY = {
    flipped_digits: "no_regroup", swapped_digits: "reversed", added_digits: "place_value", wrong_place: "place_value",
    digit_not_value: "place_value", lost_zero: "place_value", extra_zero: "place_value", rounded_wrong_way: "place_value",
    rounded_wrong_place: "place_value", missed_place_shift: "place_value", longer_is_bigger: "place_value", dropped_point: "place_value",
    point_misplaced: "place_value", not_lined_up: "place_value", sign_flipped: "reversed", swapped_hands: "reversed",
    swapped_coins: "reversed", flipped_fraction: "reversed", converted_wrong_way: "reversed", wrong_order: "reversed",
    found_the_rest: "reversed", counted_unshaded: "reversed", compared_bottoms: "reversed", wide_or_narrow: "reversed",
    added: "wrong_operation", subtracted: "wrong_operation", added_factors: "wrong_operation", subtracted_not_divided: "wrong_operation",
    added_all: "wrong_operation", multiplied: "wrong_operation", divided: "wrong_operation", put_together: "wrong_operation",
    added_at_end: "wrong_operation", subtracted_at_end: "wrong_operation", wrong_first_step: "wrong_operation", perimeter_for_area: "wrong_operation",
    area_for_perimeter: "wrong_operation", added_sides: "wrong_operation", surface_for_volume: "wrong_operation", counted_coins: "wrong_operation",
    added_top_and_bottom: "wrong_operation", combined_bottoms: "wrong_operation", multiplied_bottom: "wrong_operation",
    stopped_early: "missed_step", skipped_first_step: "missed_step", missed_a_side: "missed_step", half_way_around: "missed_step",
    missed_cross_parts: "missed_step", one_unit_only: "missed_step", one_hour_only: "missed_step", skipped_divide: "missed_step",
    changed_only_top: "missed_step", changed_only_bottom: "missed_step", kept_old_tops: "missed_step",
    left_to_right: "added_before_dividing", ignored_parentheses: "added_before_dividing",
    one_group_off: "near_fact", one_layer_off: "near_fact", group_size_off: "near_fact", skipped_one: "near_fact",
    wrong_jump: "near_fact", called_it_prime: "near_fact",
    left_some_out: "remainder_drop", remainder_too_big: "remainder_drop",
    counted_part_group: "remainder_ignore", gave_the_remainder: "remainder_ignore", gave_the_groups: "remainder_ignore",
    wrong_unit_fact: "unit_mismatch", hour_hand: "unit_mismatch", minute_hand: "unit_mismatch", part_to_part: "unit_mismatch",
    compared_tops: "unit_mismatch", story_number: "extra_number"
  };
  C.MISTAKES = MISTAKES;
  C.MISTAKE_FROM_WHY = MISTAKE_FROM_WHY;
  const normMistake = (raw) => {
    const A = SD.Adaptive;
    if (A && typeof A.normErrTag === "function") return A.normErrTag(raw);
    const w = String(raw).trim().toLowerCase().replace(/-/g, "_");
    if (MISTAKES.includes(w)) return w;
    return Object.prototype.hasOwnProperty.call(MISTAKE_FROM_WHY, w) ? MISTAKE_FROM_WHY[w] : "other";
  };
  const mistake = (pick, own) => {
    if (pick && typeof pick === "object" && pick.correct) return "";
    const t = (pick && typeof pick === "object" && (pick.err || pick.why)) || own;
    if (t == null || t === "" || typeof t === "object") return "";
    return normMistake(t);
  };
  function mistakesOf(q, right) {
    const out = {}; if (!q || right) return out;
    const err = mistake(q.picked, q.err || q.why); if (err) out.err = err;
    const err2 = q.tries > 1 ? mistake(q.picked2, q.err2) : ""; if (err2) out.err2 = err2;
    const step = q.stepMiss; if (typeof step === "number" && Number.isInteger(step) && step >= 0 && step < 8) out.step_miss = step;
    return out;
  }
  C.mistakesOf = mistakesOf;

  function answerOf(p, a) {
    const q = question && question.q, d = { skill: token(a.skill, (q && q.grade) || p.grade), ok: a.right, game: inGame() ? game || "town" : place() === "lodge" ? "lodge" : "town", ctx: "card" };
    if (isFinite(+a.ms) && +a.ms > 0) d.ms = Math.min(600000, Math.round(+a.ms));
    if (inGame() && sid) d.sid = sid;
    if (!q) return d;
    d.ctx = q.place === "santa" ? "santa" : q.inWorld ? "inworld" : "card"; if (question.rushed) d.rushed = true;
    const say = (x) => cut(x.text != null && x.text !== "" ? x.text : x.say || "", 40), right = list(q.answers).find((x) => x && x.correct);
    d.q = cut(String(q.title || "").replace(/<[^>]*>/g, ""), 200);
    if (list(q.answers).length && q.answers.length <= 12) d.choices = q.answers.map(say);
    if (right) d.right = say(right);
    // The first and the second pick: an answer of the question, or the text of a gate. A tap the game could not see has none.
    const pickOf = (x) => { const t = x && typeof x === "object" ? say(x) : x == null ? "" : cut(x, 40); return t || undefined; };
    if (pickOf(q.picked)) d.picked = pickOf(q.picked);
    if (q.tries > 0) { d.tries = Math.min(50, q.tries); if (q.tries > 1 && pickOf(q.picked2)) d.picked2 = pickOf(q.picked2); if (q.last) d.final_ok = !!q.last.correct; }
    Object.assign(d, mistakesOf(q, a.right));
    if (size(JSON.stringify(d)) > 1900) delete d.choices;
    return d;
  }
  /** save.js: something happened to the open account's player. Returns the event, for undo(). */
  function note(type, d) {
    const p = S.player || me(), id = S.account; if (!p || p.id !== TAG + id) return null;
    let e = null; setTimeout(show, 0);
    if (type === "coins") {
      const playing = SD.Games && SD.Games.current && SD.Games.current();
      const why = inGame() ? { reason: playing ? "answer" : "finish", place: playing || game } : { reason: "found", place: "town" };
      for (let left = d.amount; left > 0; left -= 500) e = add(p, "coins", Object.assign({ amount: Math.min(500, left) }, why));
    } else if (type === "purchase") e = add(p, type, d);
    else if (type === "collect") {
      const santa = /^santa:([^:]*):(\d+)(:q)?$/.exec(d.id);
      if (/^flake[1-3]$/.test(d.id)) e = add(p, type, { key: d.id, coins: d.coins, day: S.dayKey() }, onceId(id, d.id + "|" + S.dayKey()));   // the daily finds of server/once.json
      else if (santa) e = add(p, "santa", { flyby: flyby(p, santa[1], santa[2]), part: santa[3] ? "bonus" : "catch", coins: d.coins }, onceId(id, d.id));
      else if (d.coins > 0) e = add(p, "coins", { amount: d.coins, reason: "found", place: "town" });
    } else if (type === "answer") e = add(p, type, answerOf(p, d));
    else if (type === "game_end") {
      const n = (x, max) => Math.max(0, Math.min(max, Math.round(+x || 0)));
      e = add(p, type, { sid: sid || newId(), game: d.game, secs: n(d.secs, 14400), right: n(d.right, 999), total: n(d.total, 999), coins: n(d.coins, 65535), quit: !!d.quit, ...(d.score != null && isFinite(+d.score) ? { score: Math.round(+d.score) } : {}) });
      sid = ""; if (!offline) dueAt = Math.min(dueAt, nowS() + 2);
    }
    return e;
  }
  /** The server's name of a Santa visit: day and number. The number of a visit is given at its first present, after the highest one known here. */
  function flyby(p, day, seed) {
    const f = p.cloud.fly.d === day ? p.cloud.fly : (p.cloud.fly = { d: day, s: {}, m: 0 });
    if (!f.s[seed]) f.s[seed] = f.m = f.m + 1;
    return "d" + day.replace(/\D/g, "") + "-" + f.s[seed];
  }
  /** save.js: it could not be stored, so it did not happen. */
  function undo(e) { const p = me(); if (p) p.box = p.box.filter((x) => x.id !== e.id); }

  /** save.js: in front of every write. */
  function before(p) {
    if (!p.box) return;
    if (p.look && p.look.grade != null) p.look.grade = p.grade;   // the character's size is the class's, also when the look came from the server without one
    const c = p.cloud, tell = (key) => { if (!c.ev.includes(key)) { c.ev.push(key); add(p, "collect", { key }); } };
    p.achievements.forEach((id) => tell("ach:" + id));
    list(SD.Ach && SD.Ach.GROUPS).forEach((g) => { if (g.reward && p.owned.includes(g.reward.key)) tell("reward:" + g.id); });
    if (p.box.some((e) => e.type === "purchase")) {   // two tabs bought at once and one purchase went back to the shop (save.js, mPlayer)
      const had = new Set(); p.box = p.box.filter((e) => e.type !== "purchase" || (p.owned.includes(e.d.item) && !had.has(e.d.item) && had.add(e.d.item)));
    }
    const today = S.dayKey();
    Object.keys(p.stats.daily).forEach((k) => { const d = p.stats.daily[k]; if (k !== today && !d.games && !d.coins && !Object.values(d.skills).some((a) => a[1])) delete p.stats.daily[k]; });   // trimmed in another tab
  }
  /* ---------- The school day ----------
     The server says which day it is and how many seconds are left of it, and this counts on from there with a clock nobody can set
     (nowS). d: the day, e: when it ends, a: when that was said (all by the server's clock), s: how far the server's clock is ahead of
     this device's: enough to go on after a reload without a network. In the open account's save, as cloud.day. */
  let school = null;
  function told(r) {
    const p = me(), d = r && r.day, at = +(r && r.server_time);
    if (d && /^\d{4}-\d\d-\d\d$/.test(d.id) && d.left_s > 0 && at > 0) school = { d: d.id, e: at + d.left_s * 1000, a: at, s: at - Date.now() };
    if (p && school) p.cloud.day = school;
  }
  const plusDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  /** The school day now, or at the moment t of this device's clock; "" while the server has not said one. */
  function day(t) {
    const h = school; if (!h) return "";
    // Without a network a lid that was closed for hours stopped the page's clock, not the device's. With one, the next answer tells.
    const own = Date.now() + h.s, heardNow = offline ? Math.max(serverNow(), own, h.a) : serverNow(), now = heardNow || Math.max(h.a, own), at = t ? t + (heardNow ? heardNow - Date.now() : h.s) : now;
    const n = at >= h.e ? 1 + Math.floor((at - h.e) / DAY) : at >= h.a ? 0 : Math.min(0, Math.floor((at - h.e) / DAY) + 1);
    return n ? plusDays(h.d, n) : h.d;
  }
  S.x = { norm, before, note, undo, day };

  /* ---------- What the teacher sets ----------
     The one table between the server's settings (server/config/settings.php) and the game: a teacher's setting -> [where the game
     keeps it, who reads it there]. "settings" is S.settings, "player" the child, "access" the child's supports, "qs" the codes of
     the levels. A setting that a teacher can press needs a line here, or "hidden" in settings.php: tests/teacher_settings.test.mjs
     and tools/test_settings_reach.py fail otherwise. The last lines are not settings of their own: they come out of the config's codes. */
  C.TABLE = {
    appearance_grade: ["player.grade", "kid.js, currency.js, games.js: size, coins, stars"],
    qCount: ["settings.qCount", "snowball.js, snowman.js, and the audio rounds of games.js"],
    secondTry: ["settings.secondTry", "Q.round in questions.js"],
    roamLimit: ["settings.roamLimit", "main.js: Brain Boost"],
    unlockAllGames: ["settings.unlockAllGames", "S.ownsGame in save.js, sled.js"],
    calmMode: ["settings.calmMode", "snowball.js, sled.js, delivery.js, town.js"],
    cocoaBuild: ["settings.cocoaBuild", "cocoa.js"],
    fightRound: ["settings.fightRound", "snowball.js"],
    currencyMode: ["settings.currencyMode", "currency.js"],
    timeOfDay: ["settings.timeOfDay", "main.js, town.js"],
    santa: ["settings.santaVisits", "town.js, achievements.js"],
    firstRunTutorial: ["settings.firstRunTutorial", "tourOn in town.js"],
    readAloud: ["settings.readAloud", "A.say in audio.js"],
    readChoices: ["settings.readChoices", "Q.speechParts in questions.js, cocoa.js, fishing.js, skating.js"],
    speechRate: ["settings.speechRate", "audio.js, tts.js"],
    quietStart: ["settings.quietStart", "below, and A.quiet in audio.js"],
    questionVoice: ["settings.questionVoice", "Q.round in questions.js"],
    voiceAnswers: ["settings.mic", "listenChoices in voice.js"],
    untimed: ["access.untimed", "access.js (timeScale), and every game's clock"],
    captions: ["access.captions", "access.js"], largePrint: ["access.largePrint", "access.js"], sensoryCalm: ["access.sensoryCalm", "access.js, audio.js"],
    blind: ["access.blind", "main.js, games.js, questions.js"], voice: ["access.voice", "questions.js, main.js"], dyslexia: ["access.dyslexia", "access.js, questions.js"],
    highContrast: ["access.highContrast", "access.js"], colorblind: ["access.colorblind", "access.js"], switchScan: ["access.switchScan", "access.js"],
    toolHundredsChart: ["settings.toolHundreds", "math_tools.js"], toolMultTable: ["settings.toolMult", "math_tools.js"],
    earnRate: ["settings.earnRate", "pay in games.js; the owner's, for the whole site"],
    q_grade_math: ["qs.math", "Q.level in questions.js"], q_grade_ela: ["qs.ela", "Q.level in questions.js"], subject_mode: ["player.subject", "Q.subject in questions.js"],
    "skill:off": ["settings.off", "Q.isOn in questions.js"], "skill:focus": ["settings.focus", "Q.next"], "skill:review": ["settings.review", "Q.next"], "skill:extra": ["settings.extra", "Q.pool, Q.next"]
  };
  /** What the config says in codes, under the names of the table. The levels and skills stay codes in the save (D73). */
  function fromCodes(c) {
    const Q = SD.Q, off = [], focus = [], review = [], extra = [], out = {}, any = obj(c.skills);
    if (!Q || !Q.code) return out;
    const m = !!any.math, e = !!any.ela; out.subject_mode = m === e ? "both" : m ? "math" : "ela";
    ["math", "ela"].forEach((s) => {
      const code = obj(c.qs)[s], l = ["K", 1, 2, 3, 4, 5].find((x) => Q.code(s, x) === code); if (!l) return; out["q_grade_" + s] = code;
      const asked = new Map(list(any[s]).map((x) => [x && x.t, x && x.r])), real = Q.realSkills().filter((x) => x.subject === s);
      const here = l === "K" ? Q.PIC_SKILLS.filter((id) => (id[0] === "m") === (s === "math")) : real.filter((x) => list(x.grades).includes(l)).map((x) => x.id);
      const note = (id, r) => { if (r === 1) focus.push(token(id, "*")); else if (r === 2) review.push(token(id, "*")); };
      const lost = here.filter((id) => !asked.has(token(id, l))); here.forEach((id) => note(id, asked.get(token(id, l))));
      let more = 0; real.forEach((x) => list(x.grades).forEach((g) => { const t = token(x.id, g); if (g !== l && asked.has(t)) { more++; extra.push(t); note(x.id, asked.get(t)); } }));
      if (more || lost.length < here.length) lost.forEach((id) => off.push(token(id, "*")));   // none left at all would mean: a list this game cannot read
    });
    [["off", off], ["focus", focus], ["review", review], ["extra", extra]].forEach(([k, l]) => { out["skill:" + k] = [...new Set(l)].sort(); });
    return out;
  }
  let rate = null;                          // the teacher's reading speed that is in use: the child may change it until the teacher does, or until the next sign-in
  /** Put everything the teacher has set into the game (account.js calls this with the config, never in the middle of a game or a question). True when something changed. */
  C.fit = function (p, c) {
    const st = S.settings, now = () => canon([p.grade, p.subject, p.access, p.qs, Object.values(C.TABLE).map(([w]) => (w.startsWith("settings.") ? st[w.slice(9)] : 0))]), was = now();
    const old = Object.assign({}, st), v = Object.assign({}, c.settings, fromCodes(c)), qs = {}, access = Object.assign({}, p.access), at = { player: p, settings: st, access, qs };
    if (v.speechRate != null) { if (v.speechRate === rate) delete v.speechRate; else rate = v.speechRate; }
    Object.keys(C.TABLE).forEach((k) => { if (v[k] == null) return; const [o, name] = C.TABLE[k][0].split("."); at[o][name] = v[k]; });
    p.access = S.normAccess(access); if (Object.keys(qs).length) p.qs = qs;
    if (SD.A && SD.A.quiet && !!st.quietStart !== quiet) { quiet = !!st.quietStart; SD.A.quiet(quiet); if (SD.UI && SD.UI.syncAudioMixer) SD.UI.syncAudioMixer(); }
    if (now() === was) return false;
    S.persist();
    if (p === S.player) {                   // the child is in the town: what is on the screen follows
      if (SD.Q.prepare) SD.Q.prepare();
      if (st.timeOfDay !== old.timeOfDay && SD.UI && SD.UI.applyTimeOfDay) SD.UI.applyTimeOfDay(st.timeOfDay);
      if (st.roamLimit !== old.roamLimit && SD.App && SD.App.resetRoam) SD.App.resetRoam();
      if (st.unlockAllGames !== old.unlockAllGames && SD.Town && SD.Town.refreshPortals) SD.Town.refreshPortals(p);
    }
    return true;
  };
  let quiet = false;

  /** The last four tries on a skill (a number of js/core/remediation.js) from two devices. mine: here, with own tries that the server
      has not; his: the server's; was: what both had last. Whoever alone changed it is right. Did both: his tries, then ours after them.
      A lesson in line goes by whoever changed that: done on one device, it is not shown again on the other. */
  function joined(mine, own, his, was) {
    if (his === was) return mine;
    if (mine === was && !own) return his;
    const { LAST, NEW, WAITS, history } = SD.Remediation, k = Math.min(LAST, own), a = history(mine), b = history(his);
    return NEW | ((b ^ history(was)) & WAITS ? b & WAITS : a & WAITS) | (((b << k) | (a & ((1 << k) - 1))) & (NEW - 1));
  }

  /* ---------- What the child chose: five small documents ---------- */
  const PREFS = ["sound", "music", "musicVolume", "sfxVolume", "speechRate"], OWN_ACCESS = ["largePrint", "highContrast", "captions"];   // D82, and INTERFACE "Settings"
  const pick = (o, keys) => { const r = {}; keys.forEach((k) => { if (obj(o)[k] !== undefined) r[k] = o[k]; }); return r; };
  const SECTIONS = {
    // The look has the grade of the character's size in it. It comes from the class, and no save may hold one (D60, D73).
    look: { get: (p) => { const l = Object.assign({}, p.look); delete l.grade; return l; }, set: (p, v) => { p.look = SD.Kid.normLook(Object.assign({}, v, { grade: p.grade })); } },
    equip: {
      get(p) {
        const e = copy(p.equip); Object.values(obj(e.petMeta)).forEach((x) => { if (!x.listed) delete x.name; delete x.listed; });   // a name typed before D104 stays here, one from the list goes along
        return e;
      },
      set(p, v) {
        // The server's name wins, for it holds only names of the list. None there, or one it did not know ("other"), never takes away ours.
        const ours = obj(p.equip.petMeta); v = copy(v); const pets = v.petMeta = obj(v.petMeta);
        Object.values(pets).forEach((x) => { if (x.name && x.name !== "other") x.listed = 1; else delete x.name; });
        Object.keys(ours).forEach((k) => { if (ours[k].name && !obj(pets[k]).name) pets[k] = Object.assign(obj(pets[k]), { name: ours[k].name, listed: ours[k].listed }); });
        p.equip = S.normPlayer({ equip: v }).equip;
      }
    },
    porch: { get: (p) => p.porch, set: (p, v) => { p.porch = S.normPorch(v); } },
    prefs: {
      get: (p) => Object.assign(pick(S.settings, PREFS), { access: pick(p.access, OWN_ACCESS) }),
      set(p, v) {
        const ruled = !!(SD.Account && SD.Account.config && SD.Account.config.settings), keys = PREFS.filter((k) => !ruled || k !== "speechRate");   // a copy of these two must not undo what the teacher set
        const s = S.normSettings(Object.assign({}, S.settings, pick(v, keys))), a = SD.A; keys.forEach((k) => { S.settings[k] = s[k]; });
        if (!ruled) p.access = S.normAccess(Object.assign({}, p.access, pick(v.access, OWN_ACCESS)));
        try { a.musicVolume(s.musicVolume); a.sfxVolume(s.sfxVolume); } catch (e) { /* no sound yet */ }
      }
    },
    /* Counted or collected on every device: put together, not replaced. How the child does in each skill travels as codes and
       counts only (D73): history.at {code of the skill: [right, answers, right and answers of the last two weeks, the last four tries]}. The last is a number of js/core/remediation.js. */
    progress: {
      get(p) {
        const at = {}, from = S.dayKey(Date.now() - 13 * DAY), pend = p.pendingRemediation, two = {};
        Object.keys(p.stats.daily).filter((k) => k >= from).forEach((k) => Object.entries(p.stats.daily[k].skills).forEach(([id, a]) => { const x = two[id] || (two[id] = [0, 0]); x[0] += a[0]; x[1] += a[1]; }));
        Object.entries(p.stats.skills).forEach(([id, a]) => { if (a[1] > 0) at[id] = [a[0], a[1]].concat(two[id] || [0, 0], obj(p.skillStreaks)[id] || 0).map((n) => Math.min(99999, n)); });
        return { townSeen: obj(p.townSeen), topStars: p.stats.topStars || 0, orn: +obj(obj(p.clock).santa).orn || 0, mathScaffold: p.mathScaffold, history: Object.assign({ at }, pend && pend.code ? { next: pend.code } : {}),
          ...(p.practice ? { practice: p.practice } : {}), ...(p.jingleDay ? { jingleDay: p.jingleDay } : {}) };
      },
      /** base: the counts this device had in common with the server before (counts()). What the server has above that comes from other devices. */
      set(p, v, base) {
        const seen = p.townSeen = obj(p.townSeen), his = obj(v.townSeen);
        Object.keys(his).forEach((k) => {
          if (his[k] === true) { if (!seen[k]) seen[k] = true; return; }
          const a = obj(seen[k]), b = his[k], rank = (t) => (+t.v || 0) * 1e6 + (t.done ? 1e5 : 0) + (+t.step || 0);   // the first-time tour: whoever is further
          if (b && typeof b === "object" && (!seen[k] || rank(b) > rank(a))) seen[k] = copy(b);
        });
        p.stats.topStars = Math.max(p.stats.topStars || 0, +v.topStars || 0);
        if (+v.orn > 0) { p.clock.santa = obj(p.clock.santa); p.clock.santa.orn = Math.max(+p.clock.santa.orn || 0, +v.orn); }
        if (typeof v.jingleDay === "string" && v.jingleDay > (p.jingleDay || "") && v.jingleDay <= S.dayKey()) p.jingleDay = v.jingleDay;
        if (v.mathScaffold) p.mathScaffold = S.normPlayer({ mathScaffold: v.mathScaffold }).mathScaffold;
        const pr = obj(v.practice), at = obj(pr.at);
        if (Object.keys(at).length) {                  // the letters and sounds: for each, whoever has practised it more
          const mine = p.practice || { n: 0, at: {} }, x = { n: Math.max(mine.n, +pr.n || 0), at: Object.assign({}, mine.at) };
          Object.keys(at).forEach((k) => { const a = x.at[k], b = at[k]; if (!a || b[0] + b[1] >= a[0] + a[1]) x.at[k] = b; });
          p.practice = S.normPlayer({ practice: x }).practice;
        }
        const h = obj(v.history); base = base || { at: {} };
        if (!v.history) return;
        Object.entries(obj(h.at)).forEach(([id, a]) => {      // id: the code of a skill, here and there
          if (!Array.isArray(a) || !(a[1] > 0)) return;
          const b = base.at[id], r = Math.max(0, a[0] - (b ? b[0] : 0)), n = Math.max(0, a[1] - (b ? b[1] : 0)), s = p.stats.skills[id] || (p.stats.skills[id] = [0, 0]), own = Math.max(0, s[1] - (b ? b[1] : 0));      // own: answers of this device the server has not
          s[0] += r; s[1] += n;
          const near = b ? [r, n] : [a[2], a[3]];       // a new device takes the last two weeks as if they were today
          if (near[1] > 0) { const k = S.dayKey(), d = p.stats.daily[k] || (p.stats.daily[k] = { skills: {}, games: 0, coins: 0 }), x = d.skills[id] || (d.skills[id] = [0, 0, 0]); x[0] += near[0]; x[1] += near[1]; }
          const mine = obj(p.skillStreaks)[id] || 0, tries = joined(mine, own, a[4] || 0, (b && b[2]) || 0); if (tries !== mine) { p.skillStreaks = obj(p.skillStreaks); p.skillStreaks[id] = tries; }
        });
        if ((h.next || "") !== (base.next || "")) {     // a refresher lesson that waits, or was done on another device
          const R = SD.Remediation, mine = p.pendingRemediation, ours = mine && mine.code !== base.next;      // ours: put here since, so it is not the one that was done
          if (h.next || !ours) p.pendingRemediation = h.next ? { code: h.next } : null;
          if (h.next && ours) R.queue(p, mine);      // each device had one: the other's first, then this one's
        }
      }
    }
  };
  /** Of the history, what two sides can agree on: no days in it, they pass by themselves. */
  const counts = (v) => { const h = obj(obj(v).history), at = {}; Object.entries(obj(h.at)).forEach(([k, a]) => { at[k] = [a[0], a[1], a[4]]; }); return Object.assign({ at }, h.next ? { next: h.next } : {}); };
  const same = (a, b) => canon(a) === canon(b);
  const mark = (name, v) => hash(canon(name === "progress" ? Object.assign({}, v, { history: counts(v) }) : v));
  const print = (name, p) => mark(name, SECTIONS[name].get(p));
  const secOf = (p, name) => p.cloud.sec[name] || (p.cloud.sec[name] = { r: 0, h: "" });
  const dirtySections = (p) => Object.keys(SECTIONS).filter((n) => { const c = secOf(p, n), h = print(n, p); return h !== c.h && h !== c.x; });
  /** The server's copy of a section comes in. */
  function takeSection(p, name, s) {
    if (!SECTIONS[name] || !isFinite(+s.rev)) return;
    const c = secOf(p, name), v = obj(s.value); c.r = +s.rev; delete c.x;
    if (!Object.keys(v).length) { c.h = ""; return; }        // nothing there yet: ours goes up
    if (name !== "progress") { SECTIONS[name].set(p, v); c.h = print(name, p); return; }
    // Was that our own save, whose answer was lost? Then its counts are in this device's already.
    const sent = p.cloud.hs && counts({ history: p.cloud.hs });
    SECTIONS.progress.set(p, v, sent && same(counts(v), sent) ? sent : p.cloud.hb);
    p.cloud.hb = counts(v); p.cloud.hs = null; c.h = print(name, p) === mark(name, v) ? mark(name, v) : "";   // "": this device knew more, so it goes up
  }

  /* ---------- What the server says comes into the save ---------- */
  const worth = (e) => (e.type === "coins" ? e.d.amount : e.type === "purchase" ? -e.d.price : e.type === "collect" || e.type === "santa" ? e.d.coins || 0 : 0);
  const sum = (events) => events.reduce((n, e) => n + worth(e), 0);
  const rewardOf = (key) => { const g = list(SD.Ach && SD.Ach.GROUPS).find((x) => "reward:" + x.id === key); return g && g.reward && g.reward.key; };
  /** waiting: every event of this account without an answer (null: they cannot all be read now, so the coins stay as they are). gone: refused events. */
  function apply(p, r, waiting, gone) {
    const c = p.cloud, w = r.wallet; if (!(r.server_time >= c.at)) return;       // an older reply than one that was here already
    const reset = w && w.rev < c.rev;                                        // the owner started this account afresh (D80)
    c.at = r.server_time;
    if (w && isFinite(w.balance) && waiting) { p.coins = Math.max(0, Math.floor(w.balance + sum(waiting))); c.rev = w.rev; }
    if (Array.isArray(r.inventory) && waiting) {
      const items = r.inventory.filter((x) => typeof x === "string"), due = waiting.map((e) => (e.type === "purchase" ? e.d.item : e.type === "collect" ? rewardOf(e.d.key) : null)).filter(Boolean);
      const lost = new Set(gone.filter((e) => e.type === "purchase").map((e) => e.d.item)), was = { owned: p.owned.slice() };
      // The server's list, what still waits, and the prizes of goals already told (the game's older name of one differs from the server's).
      const prizes = c.ev.map(rewardOf).filter((x) => x && !lost.has(x) && !reset), next = [...new Set(items.concat(due, prizes))];
      if (next.length !== p.owned.length || next.some((x) => !p.owned.includes(x))) { p.owned.splice(0, p.owned.length, ...next); P.onlyOwned(p, was, was, was); }
    }
    const o = obj(r.once), today = o.day === S.dayKey();
    if (o.day) {                                           // days that have not come yet: this device was ahead of the school before it was told
      if (p.jingleDay > o.day) p.jingleDay = o.day;
      const sn = p.clock.santa; if (sn && S.dayKey(Date.now() + 3e5) < sn.day) sn.day = o.day;
    }
    list(o.ever).forEach((k) => { k = String(k).slice(8); if (!c.ev.includes(k)) c.ev.push(k); if (k.startsWith("ach:") && !p.achievements.includes(k.slice(4))) p.achievements.push(k.slice(4)); });
    if (today) {
      let paid = 0; if (!p.townFound || p.townFound.day !== o.day) p.townFound = { day: o.day, ids: [], paid: {} };
      list(o.today).forEach((k) => {
        const v = /^santa:d\d{8}-(\d+)$/.exec(k);
        if (v) { paid++; if (c.fly.d !== o.day) c.fly = { d: o.day, s: {}, m: 0 }; c.fly.m = Math.max(c.fly.m, +v[1]); }
        else if (k.startsWith("collect:") && !p.townFound.ids.includes(k.slice(8))) p.townFound.ids.push(k.slice(8));
      });
      const x = p.clock.santa; if (x && x.day === o.day) x.n = Math.max(+x.n || 0, paid);   // presents of other devices count for the four a day
    }
    Object.entries(obj(r.games)).forEach(([g, v]) => { p.stats.plays[g] = Math.max(p.stats.plays[g] || 0, +v.plays || 0); p.stats.best[g] = Math.max(p.stats.best[g] || 0, +v.best || 0); });
  }
  /** History older than 60 days goes, but only days of which the server has everything. */
  function trim(p, waiting) {
    const last = S.dayKey(Date.now() - KEEP_DAYS * DAY), oldest = waiting.reduce((k, e) => { const d = S.dayKey(e.t); return d < k ? d : k; }, "9999");
    Object.keys(p.stats.daily).forEach((k) => { if (k < last && k < oldest && !p.cloud.gap.includes(k)) delete p.stats.daily[k]; });
  }

  /* ---------- The queue ---------- */
  /** IndexedDB, or null where there is none (then the box is the queue). Every write has reached the disk when it resolves. */
  C.openStore = function () {
    return new Promise((done) => {
      const none = setTimeout(() => done(null), 4000); let rq;
      try { rq = indexedDB.open("snowDay.sync", 1); } catch (e) { clearTimeout(none); done(null); return; }
      rq.onupgradeneeded = () => { rq.result.createObjectStore("q", { keyPath: ["a", "id"] }); rq.result.createObjectStore("s", { keyPath: "a" }); };
      rq.onerror = () => { clearTimeout(none); done(null); };
      rq.onsuccess = () => {
        clearTimeout(none);
        const db = rq.result, of = (a) => IDBKeyRange.bound([a], [a, []]);
        db.onversionchange = () => db.close();
        const run = (mode, fn) => new Promise((ok, no) => {
          const t = db.transaction(["q", "s"], mode, { durability: "strict" }); let out;
          t.oncomplete = () => ok(out && "result" in out ? out.result : undefined); t.onerror = t.onabort = () => no(t.error || new Error("store"));
          out = fn(t.objectStore("q"), t.objectStore("s"));
        });
        done({
          all: (a) => run("readonly", (q) => q.getAll(of(a))),
          put: (rows) => run("readwrite", (q) => { rows.forEach((r) => q.put(r)); }),
          del: (a, ids) => run("readwrite", (q) => { ids.forEach((id) => q.delete([a, id])); }),
          sealed: (a) => run("readonly", (q, s) => s.get(a)),
          seals: () => run("readonly", (q, s) => s.getAll()),
          seal: (rec) => run("readwrite", (q, s) => { s.put(rec); }),
          unseal: (a) => run("readwrite", (q, s) => { s.delete(a); })
        });
      };
    });
  };
  let store;                                // undefined: not opened yet
  const getStore = async () => (store !== undefined ? store : (store = await C.openStore()));
  const holds = new Map();                  // for events that are only in the box: id -> {at, w}
  const nowS = () => performance.now() / 1000;   // for waits in this page: no change of the clock moves it
  /** at + w seconds are over. A clock that was set back before `at` ends the wait: else it could last a year. */
  const over = (h) => !h || Date.now() < h.at || Date.now() >= h.at + h.w * 1000;

  /** The order they happened in. seq is under the seal, n is not. A new save counts on from the highest seq that waits (open()). */
  const inOrder = (x, y) => x.seq - y.seq || x.n - y.n;
  /** Every event of the account that has no answer yet, in the order they happened. null: the queue cannot be read now. */
  async function gather(id) {
    const q = await getStore(), p = own(id), box = p ? p.box.slice() : [];
    if (!q) { const some = !!(p && p.cloud.q); if (some) store = undefined; return { rows: box, readable: !some }; }   // try again next time
    let rows;
    try {
      rows = (await q.all(id)).sort(inOrder);
      const have = new Set(rows.map((r) => r.id)); let n = rows.reduce((x, r) => Math.max(x, r.n), 0);
      const more = box.filter((e) => !have.has(e.id)).map((e) => signed(keyOf(id), id, Object.assign({ a: id, n: ++n }, wire(e))));
      if (more.length) await q.put(more);
      rows = rows.concat(more);
      if (rows.length > MAX_QUEUE) {
        const old = rows.filter((r) => r.type === "session").slice(0, rows.length - MAX_QUEUE).map((r) => r.id), gone = new Set(old);
        if (old.length) { await q.del(id, old); rows = rows.filter((r) => !gone.has(r.id)); }
      }
      queued = rows.length;
    } catch (e) { store = undefined; return { rows: box, readable: false }; }
    const now = own(id), moved = new Set(box.map((e) => e.id));
    if (now && rows.length) now.cloud.q = 1;
    if (now && moved.size && S.account === id) { now.box = now.box.filter((e) => !moved.has(e.id)); S.flush(); }
    return { rows, readable: true };
  }
  /** Events of now (moved ones may still be in the box of another tab), without those in `without`. */
  function waitingNow(id, rows, without) {
    const p = own(id), have = new Set(without); return rows.concat(p ? p.box : []).filter((e) => !have.has(e.id) && have.add(e.id));
  }

  /* ---------- One tab at a time ---------- */
  /** Run fn while no other tab of this browser is in here. Not run (undefined) when another one is, unless wait ms are given. */
  async function alone(fn, wait) {
    const L = navigator.locks;
    if (L && L.request) {
      if (!wait) return L.request("snowDay.sync", { ifAvailable: true }, (l) => (l ? fn() : undefined));
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
      return L.request("snowDay.sync", { signal: stop.signal }, () => { clearTimeout(t); return fn(); }).catch((e) => { if (e && e.name === "AbortError") return undefined; throw e; });
    }
    /* An old browser: a note in the storage. Two tabs could still both think it is theirs; then both send the same ids, which counts once. */
    const KEY = GAP + ".tab", read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }, mine = newId(), end = nowS() + (wait || 0) / 1000;
    while (!over(read())) { if (nowS() >= end) return undefined; await SD.U.sleep(200); }
    try { localStorage.setItem(KEY, JSON.stringify({ by: mine, at: Date.now(), w: 40 })); } catch (e) { /* full: go on */ }
    try { return await fn(); } finally { const l = read(); if (l && l.by === mine) localStorage.removeItem(KEY); }
  }
  const readGap = () => { try { return JSON.parse(localStorage.getItem(GAP)); } catch (e) { return null; } };
  const setGap = (w) => { try { localStorage.setItem(GAP, JSON.stringify({ at: Date.now(), w })); } catch (e) { /* the page's own wait is left */ } };

  /* ---------- Sending ---------- */
  let limit = MAX_EVENTS, apart = false, names = 8, fails = 0, dueAt = 0, polled = -1e9, active = 0, blocked = "", sending = false, offline = false, waitingN = 0, sections = 0;
  /**
   * The next batch: coins and what they paid for first (in their order), then the rest. The server puts a batch in the order
   * of `t`; where the clock was set back a purchase would come before the coins that paid for it, so the batch ends there.
   */
  function nextBatch(rows, most, bytes) {
    const due = rows.filter((e) => over(e.hold || holds.get(e.id))), out = [], money = due.filter((e) => MONEY.includes(e.type)); let room = bytes, t = 0;
    for (const e of money.concat(due.filter((x) => !MONEY.includes(x.type)))) {
      const m = MONEY.includes(e.type), n = size(JSON.stringify(e.d)) + 140;
      if (out.length >= most || n > room) break;
      if (m && e.t < t) break;
      if (m) t = e.t;
      room -= n; out.push(e);
    }
    return out;
  }
  function body(id, events, secs) {
    const p = own(id), b = { account: id, client_time: Math.max(1, Date.now()), build: Net.build, events: events.map(wire) };
    if (p && p.cloud.cfg) b.config_version = p.cloud.cfg;
    if (secs && Object.keys(secs).length) b.sections = secs;
    return JSON.stringify(b);
  }
  function sectionsToSend(p, poll) {
    const out = {}; dirtySections(p).slice(0, names).forEach((n) => { out[n] = { rev: secOf(p, n).r, value: copy(SECTIONS[n].get(p)) }; });
    if (poll) Object.keys(SECTIONS).forEach((n) => { if (!out[n] && Object.keys(out).length < names) out[n] = { rev: secOf(p, n).r }; });
    return out;
  }
  function beat(p) {
    const playing = S.player === p && !document.hidden; if (!playing || (offline && active < 600)) return;
    add(p, "session", { kind: "beat", place: place(), secs: Math.min(600, Math.round(active)), ...(inGame() && game ? { game } : {}) }); active = 0;
  }

  /**
   * One sync: move the box, send one batch, take the answer in. Resolves to "sent", "more" (there is more to send now),
   * "idle" (nothing to do), "failed" or "gone" (the account is not open any more). Runs only inside alone().
   */
  async function cycle(o) {
    const id = S.account; let p = me(); if (!id || !p) return "gone";
    if (blocked || ended()) return "failed";
    if (!over(readGap())) return "failed";
    S.sync(); p = me(); if (!p) return "gone";
    if (!o.quiet) beat(p);
    const { rows, readable } = await gather(id);
    if (S.account !== id || !(p = me())) return "gone";
    const poll = o.poll || nowS() - polled > POLL, batch = nextBatch(readable ? rows : rows.filter((e) => e.type !== "purchase"), limit, MAX_BYTES), secs = apart && batch.length ? {} : sectionsToSend(p, poll);
    count(p, rows);
    if (!batch.length && !Object.keys(secs).length) return "idle";
    /* The counts of answers go out as they were until the server has said what it did with them: only so can its copy be told
       from another device's, and nothing is counted twice when an answer is lost. */
    const pro = secs.progress && secs.progress.value; if (pro) { if (p.cloud.hs) pro.history = copy(p.cloud.hs); else { p.cloud.hs = copy(pro.history); S.flush(); } }
    const marks = {}; Object.keys(secs).forEach((n) => { if (secs[n].value) marks[n] = mark(n, secs[n].value); });
    if (ended()) return "failed";                          // while this was got ready
    sending = true; show(); setGap(LEAST_GAP);
    let r;
    try {
      r = await Net.post("/sync", body(id, batch, secs));
      if (!r || r.account !== id || !Array.isArray(r.results)) throw { code: "server_error", status: 502, fields: {}, retry: 0 };
    } catch (e) { sending = false; if (e instanceof Error) { Net.report("fault " + e.name); e = { code: "server_error", status: 502, fields: {} }; } return failed(id, e, batch, secs, marks); }
    sending = false; offline = false; fails = 0; heard(r.server_time); told(r);
    if (limit < MAX_EVENTS) limit = Math.min(MAX_EVENTS, limit * 2); else apart = false;
    if (poll) polled = nowS();
    const done = [], refused = [], hold = [], byId = new Map(batch.map((e) => [e.id, e]));
    r.results.forEach((x, i) => {
      const e = (x && x.id && byId.get(String(x.id).toLowerCase())) || (x && x.id == null ? batch[i] : null); if (!e) return;
      if (x.r === "ok" || x.r === "dup") { done.push(e.id); if (x.was === "refused") refused.push(e); }
      else if (x.r === "refused") { done.push(e.id); refused.push(e); if (x.code !== "already_owned" && x.code !== "claim_limit") Net.report("refused " + e.type + " " + x.code); }
      else { hold.push([e, Math.max(30, +x.retry_after || 600)]); if (x.r !== "held") Net.report("unknown answer"); }
    });
    const left = waitingNow(id, rows, done);
    if (S.account === id && (p = me())) {
      const coins = p.coins, kid = canon([p.look, p.equip, p.owned]);
      apply(p, r, readable ? left : null, refused);
      answers(p, r, marks);
      const gone = new Set(done); p.box = p.box.filter((e) => !gone.has(e.id));
      refused.forEach((e) => { if (e.type === "answer") missed(p, e); });
      if (r.config && r.config.version && r.config.version !== p.cloud.cfg) { if (r.config.settings) { p.cloud.cfg = r.config.version; tell("config", r.config); } }
      if (readable) { trim(p, left); if (!left.length) p.cloud.q = 0; }
      S.flush();
      if (p === S.player) { if (p.coins !== coins) P.changed(coins); if (canon([p.look, p.equip, p.owned]) !== kid) P.showOwned(); }
      list(r.gifts).forEach((g) => { if (g && g.id && !left.some((e) => e.type === "gift_received" && e.d.gift === g.id)) tell("gift", g); });
    }
    // Last: were this lost, the same events would go again and be answered "dup".
    const q = await getStore(), at = Date.now();
    try {
      if (q && done.length) await q.del(id, done);
      if (q && hold.length) await q.put(hold.filter(([e]) => e.a).map(([e, w]) => Object.assign({}, e, { hold: { at, w } })));
    } catch (e) { store = undefined; }
    hold.forEach(([e, w]) => holds.set(e.id, { at, w })); done.forEach((x) => holds.delete(x));
    const had = new Set(done.concat(hold.map(([e]) => e.id))), more = batch.length > 0 && rows.some((e) => !had.has(e.id) && over(e.hold || holds.get(e.id)));
    if ((p = me()) && S.account === id) count(p, left); setGap(LEAST_GAP); dueAt = nowS() + (more ? DRAIN_GAP : Math.max(LEAST_GAP, +r.next_sync_s || 30)); show();
    return more ? "more" : "sent";
  }
  /** The answers for the sections. marks: what was sent, so a change made meanwhile goes up next time. */
  function answers(p, r, marks) {
    Object.entries(obj(r.sections)).forEach(([n, a]) => {
      if (!a) return;
      if (a.r === "conflict" || a.r === "take") { takeSection(p, n, a); return; }
      if (a.r === "ok" && marks[n]) { const c = secOf(p, n); c.r = +a.rev; c.h = marks[n]; delete c.x; if (n === "progress") { p.cloud.hb = counts({ history: p.cloud.hs }); p.cloud.hs = null; } }
      if (a.r === "refused") { Net.report("section " + n + " " + a.code); Object.keys(marks).filter((m) => m === n || (n === "other" && !obj(r.sections)[m])).forEach((m) => { secOf(p, m).x = marks[m]; if (m === "progress") p.cloud.hs = null; }); }
    });
  }
  /** The batch as a whole was not taken: INTERFACE.md, "Every code". Nothing leaves the queue here but one event that is alone to blame. */
  async function failed(id, e, batch, secs, marks) {
    if (S.account !== id) return "gone";                 // signed out meanwhile: what this answer says is not about the child who is here now
    const n = batch.length, some = Object.keys(secs).length > 0, half = Math.max(1, Math.ceil(n / 2)); let wait = 0;
    const p = me();
    offline = e.status === 0 || e.status >= 500;
    if (e.code === "wrong_account" || e.code === "not_signed_in" || e.code === "accounts_off" || e.code === "needs_class_code") { blocked = e.code; offline = e.code === "accounts_off"; }
    else if (e.code === "forbidden") blocked = e.code;
    else if (e.code === "slow_down" || e.code === "maintenance") wait = Math.max(30, e.retry || 0);
    else if (e.code === "too_many_events" && n > 1) { limit = Math.max(1, Math.min(+e.fields.max_events || half, n - 1)); wait = LEAST_GAP; }
    else if (e.code === "too_many_sections") { names = Math.max(1, Math.min(+e.fields.max_sections || 1, names - 1)); wait = LEAST_GAP; }
    else if (["too_large", "bad_request", "invalid", "too_many_events"].includes(e.code)) {
      wait = LEAST_GAP;
      if (n && some) apart = true;                       // the sections go by themselves
      else if (n > 1) limit = half;
      else if (n === 1) {
        // One event alone. Is it the event? A batch with nothing in it tells: if that is refused too, every event would be thrown away for a fault of the game.
        await SD.U.sleep(LEAST_GAP * 1000); let same = "";
        try { await Net.post("/sync", body(id, [], null)); } catch (x) { same = x.code; }
        if (!same) { await drop(id, batch[0]); Net.report("dropped " + batch[0].type + " " + e.code); } else if (same === e.code) { Net.report("every batch " + e.code); wait = 600; }
      } else if (some && p) { Object.keys(marks).forEach((k) => { secOf(p, k).x = marks[k]; }); S.flush(); Net.report("sections " + e.code); }
      else wait = 600;
    } else {
      fails++; wait = Math.min(600, 15 * Math.pow(2, Math.min(fails, 6)));   // no answer, or a fault of the server: 30 s, a minute, two ... ten
      if (e.status >= 500 && fails >= 3) {               // it may be one event: smaller and smaller, and one that is alone waits an hour
        if (n > 1) limit = half;
        else if (n === 1) { const h = { at: Date.now(), w: 3600 }, q = await getStore(); holds.set(batch[0].id, h); if (q && batch[0].a) await q.put([Object.assign({}, batch[0], { hold: h })]).catch(() => {}); limit = MAX_EVENTS; }
      }
      wait *= 0.75 + Math.random() * 0.5;                // a whole class must not come back in the same second
    }
    if (wait) setGap(Math.min(wait, offline && e.status === 0 ? LEAST_GAP : wait));   // without a network nobody was asked: a reload may try at once
    dueAt = nowS() + Math.max(LEAST_GAP, wait); show();
    return "failed";
  }
  async function drop(id, e) {
    const p = own(id), q = await getStore(); if (q) await q.del(id, [e.id]).catch(() => {});
    if (p) { p.box = p.box.filter((x) => x.id !== e.id); if (e.type === "answer") missed(p, e); S.flush(); }
  }
  /* The server's clock, for the 14 days: this computer's own may be a month off. 0: not heard in this page yet. */
  let clock = 0, clockAt = 0, tidied = false;
  function heard(t) { if (+t > 0) { clock = +t; clockAt = nowS(); if (!tidied) { tidied = true; tidy().catch(() => { store = undefined; }); } } }
  const serverNow = () => (clock ? clock + Math.round((nowS() - clockAt) * 1000) : 0);
  let running = null;
  /** Sync now if nobody else is at it. */
  function run(o, wait) {
    if (running) return running;
    return (running = alone(() => cycle(o || {}), wait).catch((e) => { sending = false; dueAt = nowS() + 60; Net.report("fault " + (e && e.name)); return "failed"; }).then((x) => { running = null; if (x === "idle") { dueAt = nowS() + 30; } else if (x === undefined) dueAt = nowS() + 10; show(); return x; }));
  }
  C.now = (o) => run(o);
  /** Something changed for the better (the network is back, the page is looked at): soon, but not all of a class at once. */
  function wake() { if (offline || blocked === "forbidden" || blocked === "needs_class_code") { dueAt = Math.min(dueAt, nowS() + 1 + Math.random() * 3); fails = Math.min(fails, 1); if (blocked) blocked = ""; } }
  let lastTick = nowS();
  function tick() {
    const t = nowS(), gone = Math.min(5, t - lastTick); lastTick = t;
    if (!S.account) { if (later) later(); return; }
    const p = me(); if (!p) return;
    if (S.player === p && !document.hidden && SD.App && SD.App.mode !== "title") active += gone;
    if (t < dueAt || running || blocked) return;
    if (document.hidden && !p.box.length && !waitingN) return;
    run({ quiet: S.player !== p });
  }
  /* The mark of account.js says who is signed in on this computer. Once it names nobody, or somebody else, the sign-in of this page is
     over, whichever tab ended it: nothing more goes out in its name. What waits stays, sealed, for the next one. last: our own last word. */
  let last = false;
  const ended = () => { const m = readJSON(MARK); return !last && !!m && m.on === 1 && m.id !== S.account; };
  function leaving() {                      // the page closes: what is still in the box goes along, unless a sync has just been
    const p = me(); if (!p || blocked || running || !p.box.length || ended() || !over(readGap())) return;
    // No purchase: its coins may still be in the queue, and the server would take only what is there.
    const batch = nextBatch(p.box.filter((e) => e.type !== "purchase"), MAX_EVENTS, LAST_BYTES);
    if (batch.length) { setGap(LEAST_GAP); Net.last("/sync", body(S.account, batch, null)); }
  }

  /* ---------- For the screens: one word, and how much is waiting ---------- */
  const ears = {};
  /** Events: "state" (see C.state), "config" ({version, settings, skills}: the teacher changed something), "gift" ({id, coins, reason}: show it, then C.giftSeen(id)). Returns a function that ends it. */
  C.on = (what, fn) => { (ears[what] = ears[what] || []).push(fn); return () => { ears[what] = ears[what].filter((f) => f !== fn); }; };
  const tell = (what, x) => list(ears[what]).forEach((fn) => { try { fn(x); } catch (e) { console.error(e); } });
  function count(p, rows) { waitingN = waitingNow(S.account, rows, []).filter((e) => e.type !== "session" && over(e.hold || holds.get(e.id))).length; sections = dirtySections(p).length; }
  /* word: "off" (no account is open) | "saved" (the server has everything) | "saving" (on its way) | "offline" (kept here, goes
     when the server can be reached) | "signin" (kept here, goes when this child signs in again) | "device" (kept here: a class
     code or a grown-up's approval is missing). waiting: events and choices the server does not have. What it asked to have later
     (its answer list is switched off, today's coins are full) is not in the number: nobody has to wait for that. */
  C.state = { word: "off", waiting: 0, code: "" };
  function show() {
    const p = me(), box = p ? p.box.filter((e) => e.type !== "session").length : 0, n = Math.max(waitingN, box) + sections;
    const word = !S.account ? "off" : blocked === "wrong_account" || blocked === "not_signed_in" ? "signin" : blocked === "needs_class_code" || blocked === "forbidden" ? "device" : offline || blocked ? "offline" : sending || n ? "saving" : "saved";
    if (word === C.state.word && n === C.state.waiting) return;
    C.state = { word, waiting: S.account ? n : 0, code: blocked }; tell("state", C.state);
  }
  C.giftSeen = (gift) => { const p = me(); if (p) { add(p, "gift_received", { gift }); S.persist(); } };

  /* ---------- Signing out, and what is left behind ---------- */
  const keysOf = (start) => { const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(start)) out.push(k); } return out; };
  const accountsHere = () => [...new Set(keysOf(FILE).map((k) => k.slice(FILE.length).split(".")[0]))];
  const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  /** The events in a text that cannot be read as a save any more: each is small and in one piece. */
  function salvage(text) {
    const out = new Map(), at = /\{"id":"[0-9a-f-]{36}","seq":/g; let m;
    while ((m = at.exec(text || ""))) {
      let deep = 0, quoted = false;
      for (let i = m.index; i < Math.min(text.length, m.index + 6000); i++) {
        const c = text[i];
        if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
        if (c === '"') quoted = true; else if (c === "{") deep++;
        else if (c === "}" && !--deep) { try { const e = JSON.parse(text.slice(m.index, i + 1)); if (isEvent(e)) out.set(e.id, e); } catch (x) { /* that one is lost */ } break; }
      }
    }
    return [...out.values()].sort((x, y) => x.seq - y.seq);
  }
  /** What the server does not have of this account, as one text without a name in it, in the storage before anything is taken away. p: its player, or null. */
  function seal(id, p, more) {
    const old = readJSON(SEAL + id), events = new Map(); const secs = Object.assign({}, old && old.sections);
    list(old && old.events).concat(p ? p.box : [], more || []).filter(isEvent).forEach((e) => { if (!events.has(e.id)) events.set(e.id, signed(keyOf(id), id, Object.assign(wire(e), e.m ? { m: e.m } : {}))); });
    if (p) dirtySections(p).forEach((n) => { secs[n] = { rev: secOf(p, n).r, value: SECTIONS[n].get(p) }; });
    if (store === null && !events.size && !Object.keys(secs).length) return true;   // else settle() looks what the queue still has, and starts its 14 days
    const rest = { sections: secs, base: p ? p.cloud.hb : old && old.base, sent: p ? p.cloud.hs : old && old.sent };
    rest.m = p ? sealOfChoices(keyOf(id), id, rest) : old && old.m;
    const text = JSON.stringify(Object.assign({ at: serverNow(), events: [...events.values()] }, rest));
    try { localStorage.setItem(SEAL + id, text); return localStorage.getItem(SEAL + id) === text; } catch (e) { /* no room next to the save itself */ }
    const file = localStorage.getItem(FILE + id);
    try { localStorage.removeItem(FILE + id); localStorage.setItem(SEAL + id, text); return true; }
    catch (e) { if (file != null) try { localStorage.setItem(FILE + id, file); } catch (x) { /* it was there a moment ago */ } return false; }
  }
  /** Everything of one account off this computer: its save, copies that could not be read, the town's note of it. */
  function wipe(id) {
    keysOf(FILE + id).filter((k) => k === FILE + id || k.startsWith(FILE + id + ".")).forEach((k) => localStorage.removeItem(k));
    const m = readJSON(MIRROR); if (m && m[TAG + id]) { delete m[TAG + id]; try { localStorage.setItem(MIRROR, JSON.stringify(m)); } catch (e) { localStorage.removeItem(MIRROR); } }
  }
  const unread = (id) => keysOf(FILE + id + ".corrupt.").flatMap((k) => salvage(localStorage.getItem(k)));
  /** Saves of accounts that are not signed in (a page that died while signing out, a sign-in that ran out): seal and wipe. */
  function sweep(keep) {
    accountsHere().filter((id) => id !== keep && id !== S.account).forEach((id) => {
      const raw = localStorage.getItem(FILE + id), d = readJSON(FILE + id); let p = null;
      try { p = S.normPlayer(d.players.find((x) => x.id === TAG + id)); if (p.id !== TAG + id) p = null; } catch (e) { p = null; }
      const live = copy(pick(S.settings, PREFS)); if (d) Object.assign(S.settings, pick(d.settings, PREFS));   // its own sound settings, not those of now
      const kept = seal(id, p, unread(id).concat(p ? [] : salvage(raw))); Object.assign(S.settings, live);
      if (kept) wipe(id);
    });
  }
  /** Sealed texts go into the queue's own store, under their account. at: the server's time of the sign-out, 0 = not known. */
  async function settle() {
    const q = await getStore(); if (!q) return;
    try {
      for (const k of keysOf(SEAL)) {
        const id = k.slice(SEAL.length), text = localStorage.getItem(k), d = readJSON(k); if (!d) { localStorage.removeItem(k); continue; }
        const rows = await q.all(id), have = new Set(rows.map((r) => r.id)); let n = rows.reduce((x, r) => Math.max(x, r.n), 0);
        await q.put(list(d.events).filter((e) => isEvent(e) && !have.has(e.id)).map((e) => Object.assign({ a: id, n: ++n }, wire(e), { m: e.m })));
        if (rows.length || list(d.events).length || Object.keys(obj(d.sections)).length) await q.seal({ a: id, at: d.at, sections: obj(d.sections), base: d.base, sent: d.sent, m: d.m });
        if (localStorage.getItem(k) === text) localStorage.removeItem(k);
      }
    } catch (e) { store = undefined; }     // they stay where they are
  }
  /**
   * 14 days after a sign-out (INTERFACE.md, "wrong_account") what says something about a child goes: answers, plays, choices. Coins,
   * purchases and finds are numbers under a random id; they stay, so that no holiday costs a child anything. By the server's
   * clock only, from the first time it is known, and never the account that is open: it is about to send them.
   */
  async function tidy() {
    const now = serverNow(), late = (at) => now - at > SEALED_DAYS * DAY, start = (at) => (at > 0 && at <= now ? at : now), q = await getStore();
    for (const k of keysOf(SEAL)) {                        // a browser without IndexedDB
      const d = readJSON(k); if (!d || k === SEAL + S.account) continue; const at = start(d.at);
      if (late(at)) Object.assign(d, { events: list(d.events).filter((e) => MONEY.includes(e.type)), sections: {}, base: null, sent: null, m: "" });
      try { localStorage.setItem(k, JSON.stringify(Object.assign(d, { at }))); } catch (e) { /* full: next time */ }
    }
    if (q) for (const s of await q.seals()) {
      if (s.a === S.account) continue; const at = start(s.at);
      if (!late(at)) { if (at !== s.at) await q.seal(Object.assign(s, { at })); continue; }
      await q.del(s.a, (await q.all(s.a)).filter((r) => !MONEY.includes(r.type)).map((r) => r.id)); await q.unseal(s.a);
    }
  }
  /** See SD.save.signOut. The part up to the guests' file runs at once when nothing is to be sent. */
  C.signOut = function (o) {
    const id = S.account; later = null;
    if (!id) { sweep(signedIn()); return settle(); }
    const bye = () => {
      if (S.account !== id) return; const p = me();
      S.flush(); const kept = seal(id, p, unread(id)); S.use(null, true);
      if (kept) wipe(id);                    // no room at all: its file stays, nobody else is shown it, and sweep() tries again
      blocked = ""; offline = false; fails = 0; waitingN = sections = active = queued = topSeq = 0; key = ""; limit = MAX_EVENTS; apart = false; Net.id = Net.csrf = ""; show();
    };
    if (o && o.send === false) { bye(); return settle(); }
    return (async () => {
      last = true; const end = nowS() + 8, p = me();
      if (p && !blocked) { add(p, "session", { kind: "end", secs: Math.min(600, Math.round(active)) }); active = 0; }
      while (S.account === id && !blocked && nowS() < end) {
        const g = readGap(); if (!over(g)) { if (g.w > 8) break; await SD.U.sleep(250); continue; }
        const x = await Promise.race([run({ quiet: true }, 3000), SD.U.sleep(Math.max(0, end - nowS()) * 1000)]);   // a server that hangs holds nobody up
        if (x === undefined || x === "failed" || x === "gone" || x === "idle") break;
        if (x === "sent" && me() && !me().box.length && !dirtySections(me()).length) break;
      }
    })().catch(() => {}).then(() => { last = false; bye(); }).then(settle);
  };
  const signedIn = () => { const m = obj(readJSON(MARK)); return m.id && !m.out ? m.id : ""; };

  /* ---------- Signing in ---------- */
  let later = null, signing = null;
  /** SD.save.signIn. Asked again for the open account (every few minutes) it only takes the new proof. */
  C.signIn = async function (who) {
    const id = who && who.user && who.user.id; if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || who.user.needs_code) return;
    while (signing) await signing.catch(() => {});
    if (who.csrf) Net.csrf = who.csrf;
    if (S.account === id && Net.id === id) { if (who.day) { heard(who.server_time); told(who); } if (blocked) { blocked = ""; dueAt = 0; } if (me()) return; }
    return (signing = open(id, who).finally(() => { signing = null; }));
  };
  async function open(id, who) {
    if (S.account && S.account !== id) await C.signOut({ send: false });
    // A guest who is in the middle of playing is not thrown out: the account opens when the title is there again.
    if (!S.account && S.player && SD.App && SD.App.mode !== "title") {
      later = () => { if (S.player) return; later = null; C.signIn(who).then(() => { try { SD.UI.renderTitle(SD.App.enterHub); if (SD.AccountUI) SD.AccountUI.title(); } catch (e) { /* no title */ } }, () => {}); };
      return;
    }
    later = null; Net.id = id; Net.csrf = who.csrf || "";
    const fresh = /^[0-9a-f]{64}$/.test(who.seal || "") ? who.seal : "";
    if (fresh) key = fresh;
    /* A save of this account that lies here is only believed when this page started with the account signed in, or has it open. At a
       sign-in on a card there is none by rights: the start of the page sealed and swept what was left (sweep()). So one that is there
       now was put there by somebody at this computer: it goes, with its unreadable copies, its key and the town's note, unread. */
    if (!who.here && S.account !== id) wipe(id);
    const store1 = () => { if (key) try { localStorage.setItem(FILE + id + ".key", key); } catch (e) { /* full: then it is known until the page goes */ } };
    store1();                                              // before anything of this account is sealed again
    sweep(id); await settle();
    if (S.account !== id && !S.use(id)) return;
    key = fresh || localStorage.getItem(FILE + id + ".key") || "";
    school = (me() && me().cloud.day) || null; if (who.day) { heard(who.server_time); told(who); }
    blocked = ""; offline = false; fails = 0; dueAt = 0; polled = -1e9; limit = MAX_EVENTS; apart = false;
    const q = await getStore(); let kept = null, rows = [];
    try { if (q) { kept = await q.sealed(id); rows = await q.all(id); } else { const d = readJSON(SEAL + id); if (d) { kept = d; rows = list(d.events).filter(isEvent); } } } catch (e) { store = undefined; }
    if (key) {
      const good = rows.filter((e) => isEvent(e) && e.m === sealOf(key, id, e)), had = new Set(good.map((e) => e.id)), wrong = rows.filter((e) => !had.has(e.id));
      if (wrong.length) { Net.report("no good seal " + wrong.length); if (q) await q.del(id, wrong.map((e) => e.id)).catch(() => {}); }
      if (q && good.some((e) => e.hold)) await q.put(good.map((e) => Object.assign(e, { hold: undefined }))).catch(() => {});   // a wait that somebody could have made endless
      if (kept && kept.m !== sealOfChoices(key, id, kept)) { if (Object.keys(obj(kept.sections)).length) Net.report("no good seal, choices"); kept = null; }
      rows = good;
    }
    rows.sort(inOrder);
    let p = me(), srvTime = 0; const made = !p;
    if (!p) {
      let srv = null; try { srv = await Net.send("GET", "/me/save", undefined, 8000); } catch (e) { /* then it is asked with the first sync */ }
      if (S.account !== id) return;
      srvTime = srv && srv.server_time;
      p = me();                              // another tab may have been first
      const look = srv && srv.account === id && obj(obj(srv.sections).look), left = obj(obj(kept && kept.sections).look).value;
      if (!p && (left || (look && look.rev > 0))) {
        p = S.normPlayer(Object.assign({}, left && { look: left }, { id: TAG + id, name: who.user.display_name || "Player", box: [], cloud: {} }));
        S.players.push(p);
      }
      if (srvTime) { heard(srvTime); told(srv); }
      if (p && look) { apply(p, srv, waitingNow(id, rows, []), []); Object.keys(SECTIONS).forEach((n) => { if (srv.sections[n]) takeSection(p, n, srv.sections[n]); }); }
      else if (p && rows.length) p.coins = Math.max(p.coins, sum(rows));
    }
    topSeq = rows.reduce((n, e) => Math.max(n, e.seq || 0), 0);   // new events come after those that wait
    if (p) {
      // Choices that could not be sent at the last sign-out: with the revision they were made on. If the server has moved on since, its copy wins.
      if (made) Object.entries(obj(kept && kept.sections)).forEach(([n, s]) => { if (!SECTIONS[n] || !s) return;
        if (n === "progress") { const sent = kept.sent && counts({ history: kept.sent }); SECTIONS.progress.set(p, s.value, sent && same(p.cloud.hb, sent) ? sent : kept.base); secOf(p, n).h = ""; return; }      // counts add up, whatever came in between
        if (secOf(p, n).r > 0 && secOf(p, n).r !== s.rev) return; try { SECTIONS[n].set(p, s.value); secOf(p, n).r = s.rev; secOf(p, n).h = ""; } catch (e) { /* the server's stays */ } });
      const lost = unread(id); if (lost.length) { const have = new Set(p.box.concat(rows).map((e) => e.id)); p.box = p.box.concat(lost.filter((e) => !have.has(e.id))); }
      if (!q) { const have = new Set(p.box.map((e) => e.id)); p.box = p.box.concat(rows.filter((e) => !have.has(e.id))); }
      if (S.flush()) { keysOf(FILE + id + ".corrupt.").forEach((k) => localStorage.removeItem(k)); if (q) await q.unseal(id).catch(() => {}); else localStorage.removeItem(SEAL + id); }
      count(p, rows);
    }
    try { SD.A.musicVolume(S.settings.musicVolume); SD.A.sfxVolume(S.settings.sfxVolume); } catch (e) { /* no sound yet */ }
    try { if (navigator.storage && navigator.storage.persist && !/firefox/i.test(navigator.userAgent)) navigator.storage.persist().catch(() => {}); } catch (e) { /* asks nobody; Firefox would ask the child */ }
    show();
  }

  setInterval(tick, 1000);
  window.addEventListener("online", wake);
  window.addEventListener("pagehide", () => { S.sync(); leaving(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); else if (S.account && !running) { const p = me(); if (p && p.box.length) dueAt = 0; } });
  Object.assign(C, { cycle, gather, sweep, settle, seal, salvage, tick, onceId, parts: { nextBatch, apply, fresh, SECTIONS, sum } });
  SD.Sync = C;
})(window.SD);
