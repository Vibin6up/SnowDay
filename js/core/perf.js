/* Snow Day: speed numbers on the screen (?perf=1) and the speed lap (?perf=lap). Package F-09.
   Not in index.html: util.js fetches this file only for those addresses, or from the buttons behind the teacher PIN.
     ?perf=1     a panel with frames per second, script time, drawing counts, memory, quality level. The game plays as always.
     ?perf=lap   one button, then about 7 minutes with no hands: title, town, a walk, every game, lodge, closet, town again,
                 two minutes standing still, four short tests; then one screen of numbers to photograph, copy or save.
   The lap plays with a made-up player. From before save.js runs, everything the page stores goes to memory, and no call goes
   to our server, so the saved players are never read, shown or changed. The report holds no names, accounts or answers.
   For tools/perf_lap.py, after ?perf=lap: &quick=1 (short), &level=low|high (graphics setting), &hold=1 (no automatic
   change of the graphics level, so that the counts can be compared from run to run), &yard=full (a house with every place decorated). */
(function (SD) {
  "use strict";
  if (SD.Perf) return;
  const ask = (k) => { const m = new RegExp("[?&]" + k + "=([^&]*)").exec(location.search); return m ? m[1] : ""; };
  const LAP = ask("perf") === "lap" && !SD.save, QUICK = LAP && !!ask("quick"), LEVEL = ask("level"), HOLD = !!ask("hold");
  /* The colours on the last screen. The same numbers stand in tests/perf/budgets.json ("marks"); a test compares them.
     fps and worst: the pass mark of the three-Chromebook script (MP-M7). freeze: the goal of F-11 between two scenes. */
  const MARKS = { fps: [30, 20], worst: [100, 250], freeze: [500, 1500] };
  const $ = (id) => document.getElementById(id), now = () => performance.now();
  const Perf = { MARKS, slots: { classmates: null, relay: null, houses: null }, report: null, state: LAP ? "ready" : "off" };
  SD.Perf = Perf;
  const make = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const mid = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  const top = (a) => a.reduce((m, x) => Math.max(m, x), 0), r1 = (x) => Math.round(x * 10) / 10;

  /* ---------- Measuring: every frame goes through here ---------- */
  const raf = window.requestAnimationFrame.bind(window);
  let stamp = 0, script = 0, drawn = -1, calls = 0, tris = 0, lock = 0, lastRun = 0, rec = null, titleAt = 0, lost = 0;
  const ring = [];   // the last 10 seconds: [when, frame ms, script ms]
  function measured(fn) {
    return (t) => {
      if (lock && t !== lastRun && t - lastRun < lock - 4) { raf(measured(fn)); return; }   // the 30 a second test: wait for a later picture
      lastRun = t;
      if (t !== stamp) {   // a new picture: the one before is complete
        if (stamp) endFrame(t, t - stamp, script);
        stamp = t; script = 0;
      }
      const a = now(); fn(t); script += now() - a;
      const i = SD.E && SD.E.renderer && SD.E.renderer.info.render;
      if (i && i.frame !== drawn) { drawn = i.frame; calls = i.calls; tris = i.triangles; }
    };
  }
  window.requestAnimationFrame = (fn) => raf(measured(fn));
  function endFrame(t, dt, js) {
    if (!titleAt && drawn > 0 && SD.App && SD.App.mode === "title" && !$("title").hidden) titleAt = t;
    if (rec) { rec.dt.push(dt); rec.js.push(js); rec.calls.push(calls); rec.tris.push(tris); }
    if (Perf.state !== "on") return;
    ring.push([t, dt, js]); while (ring.length && ring[0][0] < t - 1e4) ring.shift();
    if (t - shownAt > 500) { shownAt = t; show(); }
  }

  /* ---------- What the page says about itself ---------- */
  const E = () => SD.E;
  const memory = () => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
  /** Every program ever built gets the next number, so the highest number counts the ones thrown away as well. */
  const built = () => E().renderer.info.programs.reduce((m, p) => Math.max(m, p.id + 1), 0);
  function level() {
    const e = E(), set = HOLD ? "auto" : (SD.save && SD.save.settings.quality) || e.quality;
    return { auto: "Automatic", low: "Fastest", high: "Sharpest", ultra: "Ultra" }[set] + (e.ultra ? ", ultra look" : e.fx ? ", soft look" : ", plain look") + (e.shadows ? ", shadows" : "");
  }
  let chipName = null;
  function chip() {
    if (chipName == null) try {
      const gl = E().renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
      chipName = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch (err) { chipName = "not given"; }
    return chipName;
  }
  const build = () => { const m = document.querySelector('meta[name="snowday-build"]'); return m ? m.content : "source files"; };
  const screenSize = () => `${innerWidth} x ${innerHeight}, ${r1(window.devicePixelRatio || 1)} dots a point`;
  const sum = (dt) => dt.reduce((a, b) => a + b, 0);
  const fpsOf = (dt) => (dt.length ? r1(1000 * dt.length / sum(dt)) : 0);
  window.addEventListener("webglcontextlost", () => { lost++; }, true);

  /* ---------- The panel (?perf=1) ---------- */
  let panel = null, shownAt = 0;
  function show() {
    const i = E().renderer.info, dt = ring.map((f) => f[1]), n = (v) => (v == null ? "–" : v), s = Perf.slots;
    const mates = s.classmates != null ? s.classmates : SD.Town && SD.Town.stats && SD.App.mode === "hub" ? SD.Town.stats().remotes : null;
    panel.firstChild.textContent = `${Math.round(fpsOf(dt))} fps`;
    panel.lastChild.textContent = [
      `worst picture ${Math.round(top(dt))} ms (last 10 s)`,
      `picture ${r1(mid(dt))} ms, script ${r1(mid(ring.map((f) => f[2])))} ms`,
      `draw calls ${calls}, triangles ${Math.round(tris / 1000)}k`,
      `programs ${i.programs.length}, textures ${i.memory.textures}, shapes ${i.memory.geometries}`,
      `level: ${level()}`, `picture scale ${E().renderer.getPixelRatio()}`,
      `memory ${memory() == null ? "not given here" : memory() + " MB"}`,
      `classmates ${n(mates)}, relay ${n(s.relay)}, houses ${n(s.houses)}`,
      `screen ${screenSize()}`, `chip ${chip()}`, `build ${build()}`].join("\n");
  }
  function toggle() {
    if (LAP) return;
    if (panel) { panel.remove(); panel = null; Perf.state = "off"; ring.length = 0; return; }
    // no blur and no see-through parts: the panel must not slow down what it measures. Taps go through it to the game
    panel = make("div", "position:fixed;left:8px;top:96px;z-index:90;max-width:330px;padding:8px 12px;border-radius:10px;background:#10192f;color:#fff;font:600 15px/1.35 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:none");
    panel.setAttribute("aria-hidden", "true"); panel.id = "perfPanel";
    panel.append(make("div", "font-size:34px;line-height:1.1;font-weight:800;color:#ffd859"), make("div"));
    document.body.appendChild(panel); Perf.state = "on";
  }
  Perf.toggle = toggle;

  /* ---------- The lap: nothing it does is kept ---------- */
  const NOTE = "snowDay.speedLap";   // in this tab only: the numbers so far, for when the browser gives up and reloads the page
  let real = null, before = "";
  const saved = () => {   // everything really stored for this site, as one text
    try {
      const L = window.localStorage, out = [], n = real.size.get.call(L);
      for (let i = 0; i < n; i++) { const k = real.key.call(L, i); out.push([k, real.getItem.call(L, k)]); }
      return JSON.stringify(out.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    } catch (err) { return "closed"; }
  };
  const note = (v) => { try { const s = window.sessionStorage; if (v) real.setItem.call(s, NOTE, JSON.stringify(v)); else if (v === null) real.removeItem.call(s, NOTE); return JSON.parse(real.getItem.call(s, NOTE)); } catch (err) { return null; } };
  function intoMemory() {
    const P = window.Storage.prototype, stores = new WeakMap(), of = (s) => { if (!stores.has(s)) stores.set(s, new Map()); return stores.get(s); };
    real = { size: Object.getOwnPropertyDescriptor(P, "length") };
    ["getItem", "setItem", "removeItem", "clear", "key"].forEach((k) => { real[k] = P[k]; });
    P.getItem = function (k) { const v = of(this).get(String(k)); return v === undefined ? null : v; };
    P.setItem = function (k, v) { of(this).set(String(k), String(v)); };
    P.removeItem = function (k) { of(this).delete(String(k)); };
    P.clear = function () { of(this).clear(); };
    P.key = function (i) { const k = [...of(this).keys()][i]; return k === undefined ? null : k; };
    Object.defineProperty(P, "length", { configurable: true, enumerable: true, get() { return of(this).size; } });
    before = saved();
    const get = window.fetch;
    window.fetch = function (u) { return /\/api\//.test(String((u && u.url) || u)) ? Promise.reject(new TypeError("no server during the speed lap")) : get.apply(window, arguments); };
    try {
      const look = { type: "girl", skin: 3, hair: 1, hairStyle: "buns", jacket: 5, pants: 0, boots: 2 };
      const porch = ask("yard") === "full" ? { door: "candy", wreath: "lights", lights: "rainbow", icicles: "rainbow", lantern: "berry", mat: "star", mailbox: "rocket",
        spots: { porchLeft: "gift_stack", porchRight: "gold_snowglobe", lawnLeft: "inf_cat", lawnCenter: "inf_snowman", lawnRight: "inf_bear" } } : undefined;
      localStorage.setItem("snowDay.v1", JSON.stringify({ players: [{ id: "speed-lap", name: "Speed lap", grade: 3, subject: "both", coins: 40, look, porch }],
        settings: { v: 3, roamLimit: 0, unlockAllGames: true, quality: /^(low|high|ultra)$/.test(LEVEL) ? LEVEL : "auto" } }));
      localStorage.setItem("snowDay.account.v1", JSON.stringify({ none: Date.now() }));   // account.js: do not ask the server
    } catch (err) { /* a browser that stores nothing: the lap makes its player below */ }
    window.SD_TOWN_TEST = { noIntro: true };
  }

  const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
  async function until(f, what, secs) {
    const t = now();
    while (!f()) { if (now() - t > (secs || 120) * 1000) throw new Error(what + " did not come"); await sleep(0.03); }
  }
  const clear = () => !$("fade").classList.contains("on"), inTown = () => SD.App.mode === "hub" && !$("dock").hidden && clear();
  const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? raf(f) : r()); f(); });
  /** The same luck in every lap, so that two laps see the same snow, games and children. */
  const luck = (seed) => { let a = seed >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const record = () => (rec = { dt: [], js: [], calls: [], tris: [] });

  /* The hands in the games: the test hooks the games offer do most of it (the same ones tools/playbot.py uses). */
  const HOOKS = { sled: "SD_SLED_TEST", delivery: "SD_DELIVERY_TEST", skating: "SD_SKATE_TEST", snowball: "SD_SNOW_TEST", cocoa: "SD_COCOA_TEST", bakery: "SD_BAKERY_TEST", studio: "SD_STUDIO_TEST", fishing: "SD_FISH_TEST", snowman: "SD_SNOWMAN_TEST" };
  let question = null;
  function hands(g) {
    const seen = (b) => !b.disabled && b.offsetParent !== null, h = window[HOOKS[g]] || {};
    if (SD.Whiteboard.isOpen && SD.Whiteboard.isOpen()) { SD.Whiteboard.close(); return; }
    if ($("qCard").classList.contains("open")) {
      if (seen($("qNext"))) { $("qNext").click(); return; }
      const a = question && question.answers && question.answers.find((x) => x.correct), b = a && a.el && seen(a.el) ? a.el : [...document.querySelectorAll("#qAnswers .ans")].find(seen);
      if (b && !document.querySelector("#qAnswers .right")) b.click();
      return;
    }
    const tap = (w) => w && SD.E.pointerHandler && SD.E.pointerHandler({ type: "down", x: w.x, y: w.y, ground: () => null, hit: () => null });
    if (g === "fishing" && h.state) {
      if (h.state.phase === "bite") tap({ x: 0, y: 0 });
      else if (h.state.phase === "choose" || h.state.phase === "gold") tap(h.where && h.where(h.state.phase === "gold" ? "gold" : true));
    } else if (g === "snowman" && h.phase === "roll" && h.grow) {
      h.grow([0.95, 0.8, 0.65][h.info().balls.length] || 0.6);
      const b = [...document.querySelectorAll("#actions button")], go = b.find((x) => /ready to decorate/i.test(x.textContent)) || b.find((x) => /stack it/i.test(x.textContent));
      if (go) go.click();
    } else if (g === "snowman" && h.phase === "decorate") {
      const row = [...document.querySelectorAll(".sm-row")].find((r) => !r.querySelector(".sm-opt.on")), b = row && row.querySelector(".sm-opt");
      if (b) b.click();
    }
  }

  /** The hands must know the question on the board to tap its right answer. */
  let watched = false;
  function watch() { if (watched) return; watched = true; const w = SD.Whiteboard.setQuestion; SD.Whiteboard.setQuestion = function (q) { question = q; return w.apply(this, arguments); }; }
  /* For tools/perf_games.py (G-56): the lap's own measuring and its hands, one game at a time, with no lap around them.
     stop() gives what was recorded since record(): { dt, js, calls, tris }, one entry for each picture. */
  Perf.tool = { HOOKS, hands, luck, watch, record, stop() { const r = rec; rec = null; return r; } };

  const rows = [], tests = {};
  let stopped = false, overlay = null, strip = null, endAt = 0;
  /**
   * One place: go there (first picture, freeze on the way), let it settle, then measure for secs.
   * o = {name, go(), there(), secs, during(), tick()}. A place that fails keeps its row and says why.
   */
  async function place(id, name, secs, o) {
    if (stopped) return null;
    luck(rows.length + 1);
    const row = { id, name }; rows.push(row); note({ at: name, rows, tests, going: true });
    try {
      const b0 = id === "title" ? 0 : built(), t0 = now(), way = record();
      if (o.go) { await o.go(); await until(o.there, name); await frames(2); row.first = Math.round(now() - t0); row.freeze = Math.round(top(way.dt)); }
      if (SD.E.worldClock) SD.E.worldClock.flurries = 1e3;   // no snow flurry comes by: it would come in one lap and not in the next
      await sleep(0.7);
      const m = record(), tick = o.tick ? setInterval(() => { try { o.tick(); } catch (err) { row.error = String(err.message || err); } }, 250) : 0;
      try { await Promise.all([sleep(secs), o.during ? o.during(secs) : null]); } finally { clearInterval(tick); rec = null; }
      const i = SD.E.renderer.info;
      Object.assign(row, { fps: fpsOf(m.dt), frame: r1(mid(m.dt)), worst: Math.round(top(m.dt)), script: r1(mid(m.js)), calls: mid(m.calls), callsMax: top(m.calls), triangles: mid(m.tris),
        trianglesMax: top(m.tris), textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs.length, built: built() - b0, memory: memory(), scale: SD.E.renderer.getPixelRatio(), level: level() });
      row.dt = m.dt;   // for the heat test only; taken out before the report
      return row;
    } catch (err) { rec = null; row.error = String(err.message || err); return row; }
    finally { note({ at: name, rows: rows.map(bare), tests, going: true }); }
  }
  const bare = (r) => { const o = Object.assign({}, r); delete o.dt; return o; };

  async function townAgain() {   // back to the town from wherever a place left us
    if (inTown()) return;
    if (SD.Games.running()) SD.Games.quit(); else if (!$("results").hidden) $("resGo").click(); else if (SD.App.mode === "lodge") $("homeBtn").click();
    if (SD.save.player) SD.save.player.pendingRemediation = null;
    await until(inTown, "the town");
  }
  /** The fixed walk: six stretches between the same places, each for the same time, so a slow computer sees the same views. */
  async function walk(secs) {
    const T = SD.Town.test, P = SD.Town.PLACES, legs = [["home", "cocoa"], ["cocoa", "bakery"], ["delivery", "sled"], ["fishing", "skating"], ["snowball", "snowman"], ["studio", "rideshop"]];
    for (const [a, b] of legs) { T.teleport(a); T.walkTo(P[b].ent); await sleep(secs / legs.length); }
  }
  const text = (e) => (e && e.message) || String(e);
  async function shortTests(k) {
    const run = async (secs) => { const m = record(); await sleep(secs); rec = null; return { fps: fpsOf(m.dt), frame: r1(mid(m.dt)), worst: Math.round(top(m.dt)), dt: m.dt }; };
    const tidy = (x) => { delete x.dt; return x; };
    try {   // blur behind the round signs, and the soft dark edge of the picture (PERF-15)
      const on = tidy(await run(5 * k)), css = make("style", "", "*{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}");
      document.head.appendChild(css); await sleep(0.5);
      tests.blur = { on, off: tidy(await run(5 * k)) }; css.remove();
    } catch (err) { tests.blur = { error: text(err) }; }
    try {   // holding every picture for 1/30 s
      lock = 1000 / 30; await sleep(0.5); const x = await run(8 * k), good = x.dt.filter((d) => d > 25 && d < 42).length;
      tests.lock30 = { steady: Math.round(100 * good / Math.max(1, x.dt.length)), ...tidy(x) };
    } catch (err) { tests.lock30 = { error: text(err) }; } finally { lock = 0; rec = null; }
    try {   // reading a small picture back from the graphics chip, as the closet does (PERF-07)
      luck(99); const ms = []; for (let i = 0; i < 9; i++) { const a = now(); SD.Kid.snapNow(SD.Kid.randomLook(1 + i % 5), "bust", 96); ms.push(now() - a); await frames(2); }
      tests.readBack = { each: r1(mid(ms.slice(1))), worst: r1(top(ms)) };
    } catch (err) { tests.readBack = { error: text(err) }; }
    note({ at: "edge smoothing test", rows: rows.map(bare), tests, going: true });
    try {   // edge smoothing can only be chosen when a picture is made, so the town is drawn by two spare ones (PERF-14). Last: it needs the most memory
      const main = SD.E.renderer, out = {};
      for (const smooth of [true, false]) {
        const r = new THREE.WebGLRenderer({ antialias: smooth, powerPreference: "high-performance" });
        try {
          r.outputEncoding = main.outputEncoding; r.toneMapping = main.toneMapping; r.setPixelRatio(main.getPixelRatio()); r.setSize(innerWidth, innerHeight, false);
          const gl = r.getContext(), px = new Uint8Array(4), ms = [];
          for (let i = 0; i < 25; i++) { const a = now(); r.render(SD.E.scene, SD.E.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(now() - a); if (i % 5 === 4) await frames(1); }   // reading a dot waits until the picture is done
          out[smooth ? "on" : "off"] = r1(mid(ms.slice(5)));
        } finally { r.dispose(); r.forceContextLoss(); }
      }
      tests.smoothing = out;
    } catch (err) { tests.smoothing = { error: text(err) }; }
  }

  /** Runs the lap and shows the last screen. Resolves with the report. */
  async function start() {
    if (Perf.state !== "ready") return Perf.report;
    Perf.state = "running"; note(null); SD.A.unlock();
    const k = QUICK ? 0.2 : 1, games = SD.Games.list(), G = 20 * k;
    endAt = now() + ((5 + 10 + 30 + 12 + 14 + 10 + 120 + 30) * k + games.length * (G + 4) + 15) * 1000;
    let awake = null; try { awake = await navigator.wakeLock.request("screen"); } catch (err) { /* older browsers: the screen may go dim */ }
    let hidden = document.hidden; document.addEventListener("visibilitychange", () => { hidden = hidden || document.hidden; });
    if (HOLD) SD.E.quality = "hold";   // the engine changes the level only while this says "auto"; every other name draws like "auto"
    overlay.remove(); running();
    watch();

    const t = await place("title", "Title", 5 * k, {}); if (t) t.first = Math.round(titleAt);
    await place("town", "Town, first visit", 10 * k, { go() { const S = SD.save; if (!S.players.length) S.players.push(S.normPlayer({ name: "Speed lap", grade: 3, subject: "both" })); SD.App.enterHub(S.players[0]); }, there: inTown });
    try {
      await until(inTown, "the town");
      await place("walk", "Walk through town", 30 * k, { during: walk });
      for (const g of games) {
        if (stopped) break;
        await townAgain(); SD.save.player.pendingRemediation = null;
        window[HOOKS[g.id]] = { auto: true, time: 1, tier: "bunny", steer: "right" };
        const r = await place(g.id, g.name, G, { go: () => SD.App.startGame(g.id), there: () => SD.Games.current() === g.id && clear(), tick: () => hands(g.id) });
        // a game may reach its own end within the time (its card then stands in the same scene); a game that broke says "another game"
        if (r && !r.error && SD.App.mode !== "game") r.error = "left by itself";
        if (r && !$("results").hidden && /another game/i.test($("resHead").textContent)) r.error = "stopped with an error";
        window[HOOKS[g.id]] = undefined; await townAgain();
      }
      await place("lodge", "Lodge", 12 * k, { go: () => SD.App.enterLodge(), there: () => SD.App.mode === "lodge" && clear() });
      await townAgain();
      const tabs = () => [...document.querySelectorAll("#ctabs .tab")];
      await place("closet", "Closet, every page", 14 * k, {
        go: () => $("closetBtn").click(), there: () => SD.App.mode === "closet" && !$("create").hidden && clear(),
        during: async (secs) => { const list = tabs().map((b) => b.dataset.tab); for (const id of list) { const b = tabs().find((x) => x.dataset.tab === id); if (b) b.click(); await sleep(secs / list.length); } }
      });
      if (!stopped) await place("again", "Town again", 10 * k, { go: () => $("createBack").click(), there: inTown });
      else if (SD.App.mode === "closet") $("createBack").click();
      SD.Town.test.teleport("home");
      const s = await place("still", "Standing still", 120 * k, {});
      if (s && s.dt && s.dt.length) {   // does it get slower as it gets warm? The first quarter against the last
        const part = (d) => { const all = sum(d); let t0 = 0; const a = [], b = []; d.forEach((x) => { t0 += x; if (t0 < all / 4) a.push(x); else if (t0 > all * 3 / 4) b.push(x); }); return [fpsOf(a), fpsOf(b)]; };
        tests.heat = part(s.dt);
      }
      if (!stopped) await shortTests(k);
    } catch (err) { rows.push({ id: "lap", name: "The lap stopped", error: text(err) }); }
    if (awake) awake.release().catch(() => {});
    const same = saved() === before;
    Perf.report = {
      what: "Snow Day speed lap", v: 1, date: new Date().toISOString().slice(0, 16), build: build(), quick: QUICK || undefined, hold: HOLD || undefined, stopped: stopped || undefined, chip: chip(), browser: navigator.userAgent, screen: screenSize(),
      cores: navigator.hardwareConcurrency || null, deviceMemoryGB: navigator.deviceMemory || null, level: level(), scale: SD.E.renderer.getPixelRatio(), webgl2: SD.E.renderer.capabilities.isWebGL2, pictureLost: lost,
      screenWasHidden: hidden, savedPlayersUntouched: same, rows: rows.map(bare), tests
    };
    note({ report: Perf.report }); Perf.state = "done"; SD.E.paused = true; if (SD.A.hush) SD.A.hush();
    if (strip) strip.remove(); results(Perf.report);
    return Perf.report;
  }
  Perf.start = start;

  /* ---------- The lap's own screens ---------- */
  const SHEET = "position:fixed;inset:0;z-index:95;overflow:auto;background:#fff;color:#16213e;font:600 16px/1.3 system-ui,sans-serif;padding:10px 16px";
  const button = (label, fn, main) => { const b = make("button", `font:700 18px system-ui,sans-serif;padding:10px 18px;margin:0 8px 0 0;border-radius:10px;border:2px solid #16213e;cursor:pointer;background:${main ? "#16213e" : "#fff"};color:${main ? "#fff" : "#16213e"}`, label); b.type = "button"; b.onclick = () => fn(b); return b; };
  const leave = () => { note(null); location.replace(location.pathname); };
  function welcome() {
    overlay = make("div", SHEET + ";display:grid;place-content:center;gap:14px;text-align:center"); overlay.id = "perfStart";
    const go = button("Start the speed lap", (b) => { b.disabled = true; start(); }, true), row = make("div");
    go.id = "perfGo"; go.style.fontSize = "26px"; row.append(go, button("Back to the game", leave));
    overlay.append(make("div", "font-size:30px;font-weight:800", "Snow Day speed lap"),
      make("div", "max-width:640px", "The game plays by itself for about 7 minutes. Plug the computer in, close other tabs, and do not touch it. The last screen shows the numbers. Players saved on this computer are not used and not changed."), row);
    document.body.appendChild(overlay);
  }
  function running() {
    // covers the game, so that a touch cannot change the lap; see-through without any blur
    strip = make("div", "position:fixed;inset:0;z-index:95"); const bar = make("div", "position:absolute;left:0;bottom:0;padding:6px 12px;background:#10192f;color:#fff;font:600 16px system-ui,sans-serif;border-radius:0 10px 0 0;display:flex;gap:12px;align-items:center"), msg = make("span");
    const b = make("button", "font:inherit;padding:2px 10px;background:#fff;color:#16213e;border:0;border-radius:6px", "Stop"); b.type = "button"; b.onclick = () => { stopped = true; msg.textContent = "Stopping after this place"; };
    bar.append(msg, b); bar.id = "perfBar"; strip.append(bar); document.body.appendChild(strip);
    const tick = () => {
      if (Perf.state !== "running") return;
      if (!stopped) { const s = Math.max(0, Math.round((endAt - now()) / 1000)), r = rows[rows.length - 1]; msg.textContent = `Speed lap: ${r ? r.name : ""}. ${s > 9 ? `About ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left.` : "Nearly done."} Please do not touch.`; }
      setTimeout(tick, 1000);
    };
    tick();
  }
  const COLOR = [["#0a6b2d", ""], ["#8a5200", " !"], ["#b00020", " !!"]];   // a mark as well as a colour: not everybody sees both
  const grade = (v, [good, bad], more) => (more ? (v >= good ? 0 : v >= bad ? 1 : 2) : v <= good ? 0 : v <= bad ? 1 : 2);
  /** The last screen: everything on one page at 1366 x 600. */
  function results(R) {
    const page = make("div", SHEET + ";font-size:15px"); page.id = "perfEnd";
    const line = (t, css) => page.appendChild(make("div", css, t));
    const scales = [...new Set(R.rows.map((r) => r.scale).filter((v) => v != null))];   // automatic quality draws fewer dots when the game runs slowly
    line("Snow Day speed lap" + (R.stopped ? " (stopped early)" : R.quick ? " (short)" : ""), "font-size:21px;font-weight:800");
    line(`${String(R.date).replace("T", " ")} UTC. Build ${R.build}. ${R.chip}. Screen ${R.screen}. ${R.level}, picture scale ${R.scale}.` + (scales.length > 1 ? ` The scale went from ${scales[0]} to ${Math.min(...scales)} on the way.` : "") + (R.pictureLost ? ` The picture was lost ${R.pictureLost} time(s).` : ""), "font-size:13px;overflow-wrap:anywhere");
    const same = R.savedPlayersUntouched;   // null: the page was reloaded on the way, so there is no "before" to compare with
    line(same ? "Saved players on this computer: compared before and after, not touched." : same === null ? "Saved players on this computer: not compared, because the lap was cut off." : "Saved players on this computer CHANGED during the lap. Was Snow Day open in another tab?", same === false ? "color:#b00020" : "font-size:13px");
    if (R.screenWasHidden) line("The page was out of sight for a while, so some numbers are too low. Run the lap again.", "color:#b00020");
    const t = make("table", "border-collapse:collapse;width:100%;margin:4px 0;font-variant-numeric:tabular-nums"), tr = (cells, tag) => { const r = t.insertRow(); cells.forEach((c, i) => { const [v, g] = Array.isArray(c) ? c : [c]; const d = make(tag || "td", `padding:1px 8px;border-bottom:1px solid #cdd5e6;text-align:${i ? "right" : "left"}${g != null ? `;font-weight:800;color:${COLOR[g][0]}` : ""}`, v + (g != null ? COLOR[g][1] : "")); r.appendChild(d); }); };
    tr(["Place", "fps", "worst ms", "script ms", "first picture s", "freeze ms", "draw calls", "triangles", "textures", "shapes", "programs", "MB"], "th");
    const n = (v) => (v == null ? "–" : v);
    R.rows.forEach((r) => {
      if (r.fps == null) { tr([r.name, r.error || "–"]); return; }
      tr([r.name + (r.error ? ` (${r.error})` : ""), [r.fps, grade(r.fps, MARKS.fps, true)], [r.worst, grade(r.worst, MARKS.worst)], r.script, r.first == null ? "–" : (r.first / 1000).toFixed(1), r.freeze == null ? "–" : [r.freeze, grade(r.freeze, MARKS.freeze)],
        r.calls, Math.round(r.triangles / 1000) + "k", r.textures, r.geometries, r.programs, n(r.memory)]);
    });
    page.appendChild(t);
    const T = R.tests || {}, say = (x, f) => (!x ? "not run" : x.error ? "failed" : f(x));
    line([`Warm-up: ${say(T.heat, (x) => `${x[0]} fps at first, ${x[1]} at the end`)}`, `Edge smoothing: ${say(T.smoothing, (x) => `${x.on} ms with, ${x.off} ms without`)}`, `Blur: ${say(T.blur, (x) => `${x.on.fps} fps with, ${x.off.fps} without`)}`,
      `Small picture: ${say(T.readBack, (x) => `${x.each} ms each`)}`, `Held at 30: ${say(T.lock30, (x) => `${x.steady}% steady`)}`].join(".  ") + ".", "font-size:13px");
    line(`! = under ${MARKS.fps[0]} fps, a picture over ${MARKS.worst[0]} ms or a freeze over ${MARKS.freeze[0]} ms.  !! = under ${MARKS.fps[1]}, over ${MARKS.worst[1]} or over ${MARKS.freeze[1]}.`, "font-size:13px;margin-bottom:6px");
    const json = JSON.stringify(R, null, 1);
    const copy = async (b) => {
      try { await navigator.clipboard.writeText(json); b.textContent = "Copied"; } catch (err) {   // no clipboard on this device: the old way
        const a = make("textarea", "position:fixed;top:0;left:0;opacity:0"); a.value = json; page.appendChild(a); a.select(); b.textContent = document.execCommand("copy") ? "Copied" : "Copying is blocked: take a photo"; a.remove();
      }
    };
    const save = () => { const a = make("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = `snowday-lap-${String(R.date).replace(/[:T]/g, "-")}.json`; page.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); };
    const b = make("div"); b.append(button("Copy report", copy, true), button("Save file", save, true), button("Run it again", () => { note(null); location.reload(); }), button("Back to the game", leave)); page.appendChild(b);
    document.body.appendChild(page);
  }

  if (LAP) {
    intoMemory();
    const old = note();
    const ready = () => {
      if (!(SD.App && SD.App.mode === "title" && titleAt)) { raf(ready); return; }   // SD.App stays away when the 3D picture cannot start: then the game's own message shows
      if (!old) { welcome(); return; }
      Perf.state = "done"; SD.E.paused = true;
      Perf.report = old.report || { what: "Snow Day speed lap", v: 1, date: new Date().toISOString().slice(0, 16), build: build(), stopped: true, chip: chip(), browser: navigator.userAgent, screen: screenSize(), level: level(), scale: SD.E.renderer.getPixelRatio(),
        savedPlayersUntouched: null, rows: (old.rows || []).concat({ id: "lap", name: "The page was closed or reloaded here", error: old.at }), tests: old.tests || {} };
      results(Perf.report);
    };
    raf(ready);
  } else if (window.SD_PERF_QUIET) {
    /* a tool measures through Perf.tool: no panel, it would be part of what is measured */
  } else if (ask("perf") || SD.App) {
    const ready = () => { if (SD.App) toggle(); else if (document.readyState !== "complete") raf(ready); };
    raf(ready);
  }
})(window.SD);
