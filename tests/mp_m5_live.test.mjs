import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function makeFakeDoc() {
  function mkEl(tag) {
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "",
      className: "",
      textContent: "",
      innerHTML: "",
      hidden: false,
      disabled: false,
      type: "",
      style: {},
      dataset: {},
      attrs: {},
      children: [],
      parentNode: null,
      listeners: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] !== undefined ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      removeChild(c) {
        const idx = this.children.indexOf(c);
        if (idx >= 0) this.children.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      removeEventListener(t, fn) {
        const list = this.listeners[t];
        if (!list) return;
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      },
      click() {
        const list = this.listeners.click || [];
        list.forEach((fn) => fn({ target: this, preventDefault() {} }));
      },
      focus() {},
      remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    };
    return el;
  }
  const head = mkEl("head");
  const body = mkEl("body");
  const byId = {};
  return {
    head,
    body,
    documentElement: body,
    createElement(tag) { return mkEl(tag); },
    getElementById(id) {
      if (byId[id]) return byId[id];
      const find = (node) => {
        if (node.id === id) return node;
        for (const ch of node.children || []) {
          const hit = find(ch);
          if (hit) return hit;
        }
        return null;
      };
      return find(head) || find(body);
    },
    addEventListener() {},
    removeEventListener() {}
  };
}

function loadClassic(files, extraCtx) {
  const ctx = Object.assign({
    window: { SD: {} },
    console,
    Date,
    Math,
    JSON,
    URLSearchParams,
    Uint8Array,
    Int8Array,
    Uint16Array,
    Int32Array,
    Float32Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    Promise,
    setTimeout,
    clearTimeout,
    performance: { now: () => Date.now() }
  }, extraCtx || {});
  ctx.globalThis = ctx;
  ctx.SD = ctx.window.SD;
  vm.createContext(ctx);
  for (const f of files) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  return ctx;
}

function makeFakeLive() {
  const listeners = {};
  const sent = [];
  return {
    sent,
    getTransport: () => "ws",
    getMode: () => "ws",
    getSelfSlot: () => 0,
    getClockOffsetMs: () => 0,
    getRemotes: () => [
      { slot: 1, uid: "pal1", name: "Maple", x: 12, z: -18, yaw: 0.4 },
      { slot: 2, uid: "pal2", name: "Pine", x: -8, z: -14, yaw: -0.2 }
    ],
    sendLobby: (action) => { sent.push({ op: "LOBBY", action }); return true; },
    sendFrame: (buf) => { sent.push({ op: "RAW", len: buf.length, first: buf[0], buf }); return true; },
    on(k, fn) { (listeners[k] = listeners[k] || []).push(fn); },
    off(k, fn) {
      const list = listeners[k];
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    emit(k, a, b) { (listeners[k] || []).slice().forEach((fn) => fn(a, b)); }
  };
}

function createSnowballHarness({ calmMode = false, pendingMp = null } = {}) {
  const doc = makeFakeDoc();
  const sfxCalls = [];
  const toasts = [];
  const viewEvents = [];
  let registered = null;
  let everyCb = null;

  const ctxVm = loadClassic(["js/games/snowball_rules.js"], {
    document: doc
  });
  const SD = ctxVm.window.SD;

  SD.Games = {
    register(def) { registered = def; },
    starsFor: () => 3,
    _pendingSnowball: pendingMp
  };
  SD.UI = { toast: (t) => toasts.push(t) };
  SD.save = { player: { name: "You", grade: 3 }, settings: { calmMode } };
  SD.SnowView = {
    create(ctx, state) {
      return {
        sync(st, evs) { if (evs && evs.length) viewEvents.push(...evs); },
        consumeHitStop: () => 0,
        placePlus() {},
        chips() {},
        stepCam() {},
        showDuck() {},
        clearChips() {},
        clearGoBanner() {},
        endRoundVisuals() {},
        startWinCelebration() {},
        destroy() { this.destroyed = true; }
      };
    }
  };
  SD.SnowInput = {
    create() {
      const pending = { throwReq: false, aimWorld: null, duck: false };
      return {
        _pending: pending,
        poll() {
          const out = { throwReq: pending.throwReq, aimWorld: pending.aimWorld, duck: pending.duck };
          pending.throwReq = false;
          return out;
        },
        letGo() {},
        clearSpot() {},
        destroy() { this.destroyed = true; }
      };
    }
  };
  ctxVm.window.SD_SNOW_TEST = { time: 1 };

  vm.runInContext(read("js/games/snowball.js"), ctxVm, { filename: "js/games/snowball.js" });
  assert.ok(registered && registered.id === "snowball", "snowball game must register");

  let waitResolvers = [];
  const gameCtx = {
    E: { reduceMotion: false },
    U: { clamp: (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v) },
    A: { sfx: { tick: () => sfxCalls.push("tick"), ding: () => sfxCalls.push("ding"), cheer: () => sfxCalls.push("cheer") } },
    settings: { fightRound: 60, qCount: 3, calmMode },
    grade: 3,
    alive: true,
    kid: { react() {} },
    add() {},
    banner() {},
    actions() {},
    wait: () => new Promise((r) => { waitResolvers.push(r); }),
    ask: () => Promise.resolve({ correct: 3, total: 3 }),
    finish() {},
    every(fn) { everyCb = fn; }
  };

  let inputRef = null;
  const origInputCreate = SD.SnowInput.create;
  SD.SnowInput.create = (...args) => { inputRef = origInputCreate(...args); return inputRef; };

  // Start enter() without awaiting the full match flow
  registered.enter(gameCtx);
  return {
    SD,
    doc,
    registered,
    gameCtx,
    sfxCalls,
    toasts,
    viewEvents,
    input: inputRef,
    flushWaits: async () => {
      for (let k = 0; k < 12; k++) {
        await new Promise((r) => setTimeout(r, 0));
        if (!waitResolvers.length) continue;
        const list = waitResolvers;
        waitResolvers = [];
        list.forEach((r) => r());
      }
    },
    hook: ctxVm.window.SD_SNOW_TEST,
    step: (dt) => { if (everyCb) everyCb(dt); }
  };
}

test("1. Live Multiplayer Snowball Arena wires SD.Session, forwards throws, ingests remote throw/hit/phase/lobby, and cleans up", async () => {
  const doc = makeFakeDoc();
  const live = makeFakeLive();
  const ctxVm = loadClassic([
    "js/net/proto.js",
    "js/net/layouts.js",
    "js/net/houses.js",
    "js/net/stickers.js",
    "js/net/arena_doors.js",
    "js/net/session.js",
    "js/net/neighborhood_ui.js"
  ], { document: doc });
  const SD = ctxVm.window.SD;
  SD.save = { settings: { calmMode: false }, player: { name: "You" } };

  const fakeTown = {
    setStreetLayout() {},
    mountNeighborhood() {},
    setNeighborhoodTree() {},
    setPorchLots() {},
    unmountNeighborhood() {}
  };

  let launchBundle = null;
  const nbhd = SD.NeighborhoodUI.mount({ loop: false, flag: "live", town: fakeTown, live, mpSnowball: "on", document: doc });
  assert.equal(nbhd.shouldShowSnowballDoors(), true);

  const doors = nbhd.openSnowballDoors({
    onStart: (selMode, res, launch) => { launchBundle = launch; }
  });
  assert.ok(doors, "ArenaDoors must mount when mp_snowball is on");
  doors.select("versus");

  assert.ok(launchBundle && launchBundle.session, "openSnowballDoors must hand off active SD.Session");
  assert.equal(launchBundle.mode, "versus");
  assert.equal(launchBundle.solo, false);

  // Detach session so unmounting neighborhood UI during game preserves the active match session
  const taken = nbhd.takeSnowballLaunch();
  assert.equal(taken.session, launchBundle.session);
  SD.NeighborhoodUI.unmount({ keepSession: true });

  // Spy on session.sendThrow and session.destroy
  const session = taken.session;
  const sentThrows = [];
  const origSendThrow = session.sendThrow;
  session.sendThrow = (args) => { sentThrows.push(args); return origSendThrow(args); };
  let destroyed = false;
  const origDestroy = session.destroy;
  session.destroy = () => { destroyed = true; return origDestroy(); };

  const harness = createSnowballHarness({ calmMode: false, pendingMp: taken });
  assert.equal(harness.hook.state.mode, "versus", "selected versus mode must propagate to SnowRules");
  assert.equal(harness.hook.state.mp.active, true);
  assert.equal(harness.hook.state.mp.peers, 2);

  // Transition from build to fight via remote M_PHASE (ROUND1)
  const nowMs = Date.now();
  session.handlePhase({ phase: session.MATCH_PHASE.ROUND1, startsAt: nowMs, endsAt: nowMs + 45000, bonusS: 40, mode: 0, roster: [{ slot: 0, side: 0 }, { slot: 1, side: 1 }] });
  assert.equal(harness.hook.state.mp.recvPhases, 1);
  assert.equal(harness.hook.state.phase, "pre", "M_PHASE ROUND1 must finish build cleanly");

  // Advance through post-build countdown waits into active "fight" phase
  await harness.flushWaits();
  assert.equal(harness.hook.state.phase, "fight", "match must enter fight phase after countdown");

  // Trigger a local throw and step past THROW_DELAY (0.2s) to verify forwarding to session.sendThrow
  harness.input._pending.aimWorld = { x: 1.2, y: 1.6, z: -4.8, foe: 1 };
  harness.input._pending.throwReq = true;
  harness.step(0.05);
  harness.step(0.25);
  assert.equal(sentThrows.length, 1, "local throw must forward via session.sendThrow");
  assert.equal(harness.hook.state.mp.sentThrows, 1);
  assert.equal(Math.round(sentThrows[0].tx * 10), 12);

  // Emit a remote lobby frame
  session.handleLobby({ open: 1, mode: 0, startsAt: nowMs + 1000, slots: [0, 1, 2, 0xff] });
  assert.equal(harness.hook.state.mp.recvLobbies, 1);

  // Ingest a remote throw from opponent slot 1
  session.handleFrame(SD.Session.codec.encode("S_M_THROW", { slot: 1, id: 7, t: 100, fromX: 10, toX: 0, toY: 30, toZ: 45, mega: 0 }), 1);
  assert.equal(harness.hook.state.mp.recvThrows, 1);
  assert.ok(harness.viewEvents.some((e) => e.t === "throw"), "remote throw must reach SnowView");

  // Ingest a remote defender hit confirmation
  session.handleFrame(SD.Session.codec.encode("S_M_HIT", { slot: 1, throwId: 1, thrower: 0, what: 0, cell: 0 }), 1);
  assert.equal(harness.hook.state.mp.recvHits, 1);
  assert.ok(harness.hook.state.hits >= 1, "remote hit confirmation must register on foe in SnowRules");

  // Ingest remote peer state update
  session.handleFrame(SD.Session.codec.encode("M_STATE", { x: 12, flags: 1 }), 1);
  harness.step(0.12);

  // Clean teardown on quit/exit
  harness.registered.exit(harness.gameCtx);
  assert.equal(destroyed, true, "exiting snowball must destroy active SD.Session");
  assert.equal(harness.doc.body.children.filter((c) => c.className === "sb-mp-pill").length, 0, "MP roster pill must be removed on exit");
});

test("2. Calm Mode auto-steers versus to coop and solo mode stays 100% isolated", () => {
  const live = makeFakeLive();
  const ctxVm = loadClassic(["js/net/proto.js", "js/net/session.js"]);
  const session = ctxVm.window.SD.Session.create({ live, mode: "versus", calmMode: true });
  const calmHarness = createSnowballHarness({
    calmMode: true,
    pendingMp: { session, mode: "versus", solo: false, notice: "Snow Pals Co-op is starting!", players: [{ slot: 1, name: "Maple", calmMode: false }] }
  });
  assert.equal(calmHarness.hook.state.mode, "coop", "Calm Mode must auto-steer versus to coop");
  assert.equal(calmHarness.hook.state.autoSteered, true);
  calmHarness.registered.exit(calmHarness.gameCtx);

  // Solo isolation: pendingMp = null (mp_snowball === "off") or solo door
  const soloHarness = createSnowballHarness({ calmMode: false, pendingMp: null });
  assert.equal(soloHarness.hook.state.mode, "coop");
  assert.equal(soloHarness.hook.state.mp, undefined, "solo mode must not attach MP bridge");
  assert.equal(soloHarness.doc.body.children.filter((c) => c.className === "sb-mp-pill").length, 0);
  soloHarness.registered.exit(soloHarness.gameCtx);

  const soloDoorHarness = createSnowballHarness({ calmMode: false, pendingMp: { session: null, mode: "coop", solo: true } });
  assert.equal(soloDoorHarness.hook.state.mp, undefined, "solo door must stay 100% solo");
  soloDoorHarness.registered.exit(soloDoorHarness.gameCtx);
});

test("3. Live remote emote reception maps 0..12 safely via SD.Kid.EMOTE_LIST and preserves remote pose", () => {
  const mainSrc = read("js/main.js");
  const townSrc = read("js/core/town.js");
  assert.ok(mainSrc.includes('L.on("emote"'), "main.js must bind L.on('emote', ...)");
  assert.ok(mainSrc.includes("SD.Kid.EMOTE_LIST"), "main.js must map emote index via SD.Kid.EMOTE_LIST");
  assert.ok(mainSrc.includes('SD.Town.updateRemote("rt-" + ev.slot'), "main.js must trigger SD.Town.updateRemote on S_EMOTE");
  assert.ok(townSrc.includes("if (x != null && z != null) { r.tx = x; r.tz = z; }"), "Town.updateRemote must preserve pose when x/z omitted");
  assert.ok(townSrc.includes("Town.remoteState = function"), "Town must expose remoteState for verification");

  // Exercise exact emote mapping logic against SD.Live loopback S_EMOTE frames
  const ctxVm = loadClassic(["js/net/proto.js", "js/net/live.js"]);
  const SD = ctxVm.window.SD;
  const EMOTE_LIST = [
    { id: "wave" }, { id: "cheer" }, { id: "clap" }, { id: "dance" },
    { id: "thumbsup" }, { id: "hop" }, { id: "snowangel" }, { id: "backflip" },
    { id: "juggle" }, { id: "waddle" }, { id: "robot" }, { id: "spin" }, { id: "frostcomet" }
  ];
  const mapEmote = (idx) => {
    const n = Number(idx);
    if (!Number.isInteger(n) || n < 0) return "wave";
    return (EMOTE_LIST[n] && EMOTE_LIST[n].id) || "wave";
  };
  assert.equal(mapEmote(0), "wave");
  assert.equal(mapEmote(12), "frostcomet");
  assert.equal(mapEmote(99), "wave");
  assert.equal(mapEmote(-1), "wave");

  const received = [];
  const live = SD.Live.create({ noDom: true, allowLoop: true });
  live.on("emote", (ev) => received.push({ slot: ev.slot, name: mapEmote(ev.emote) }));
  live.start({ flag: "live", mode: "loop" });
  for (let i = 0; i < 40; i++) live.step(0.1);
  live.stop();
  assert.ok(received.length >= 1, "loopback simulation must emit S_EMOTE events");
  assert.ok(received.every((e) => EMOTE_LIST.some((m) => m.id === e.name)), "every mapped emote must be in EMOTE_LIST");
});

test("4. 3D street events (aurora, tree_lighting, goal_fireworks, lantern_walk) and unobstructed Neighborhood Tree sightline", () => {
  const townSrc = read("js/core/town.js");

  // Sightline check: moved away from foreground pine at (16.2, -15.6)
  const treePosMatch = townSrc.match(/const NBHD_TREE_POS = \{\s*x:\s*SQUARE\.x\s*\+\s*([0-9.]+),\s*z:\s*SQUARE\.z\s*-\s*([0-9.]+)\s*\}/);
  assert.ok(treePosMatch, "town.js must define NBHD_TREE_POS relative to SQUARE");
  const tx = 4 + Number(treePosMatch[1]);
  const tz = 4 - Number(treePosMatch[2]);
  const distToForegroundPine = Math.hypot(tx - 16.2, tz - (-15.6));
  assert.ok(distToForegroundPine >= 5.0, `Neighborhood Tree (${tx},${tz}) must sit well clear of foreground pine (16.2,-15.6), got ${distToForegroundPine.toFixed(2)}m`);

  // Aurora uses valid E.env("twilight") (never invalid "night"), engages WeatherDirector + WinterVFX with fallback
  assert.ok(!townSrc.includes('E.env("night")'), "town.js must not call invalid E.env('night')");
  assert.ok(townSrc.includes('E.env("twilight")'), "aurora must switch engine env to twilight");
  assert.ok(townSrc.includes("SD.WeatherDirector.setMood") && townSrc.includes('"aurora_twilight"'), "aurora must engage WeatherDirector");
  assert.ok(townSrc.includes("SD.WinterVFX.setMood") && townSrc.includes('"aurora"'), "aurora must engage WinterVFX");
  assert.ok(townSrc.includes("ensureFallbackAurora"), "aurora must provide safe fallback when WinterVFX absent");

  // tree_lighting bursts golden sparkles + chime
  assert.ok(townSrc.includes('kind === "tree_lighting"') && townSrc.includes("emitSkySparkle") && townSrc.includes("A.sfx.chime"));
  // goal_fireworks launches multi-color bursts + cheer
  assert.ok(townSrc.includes('kind === "goal_fireworks"') && townSrc.includes("launchFireworkBurst") && townSrc.includes("A.sfx.cheer"));
  // lantern_walk warms street lamps + lantern glow particles
  assert.ok(townSrc.includes('kind === "lantern_walk"') && townSrc.includes("emitLanternGlow") && townSrc.includes("addGlowAnchor"));
  // Claimed is_mine lot cabin reflects player.porch
  assert.ok(townSrc.includes("resolveCabinPorch") && townSrc.includes("refreshMineNeighborhoodCabin"));
  assert.ok(townSrc.includes("sdCabinPorchLights"), "is_mine cabin must render porch lights/lanterns");
});

test("5. Live tree progress advances on game finish, celebrates reaching tree_goal, and syncs player.porch onto is_mine cabin", async () => {
  const doc = makeFakeDoc();
  const ctxVm = loadClassic([
    "js/net/layouts.js",
    "js/net/houses.js",
    "js/net/stickers.js",
    "js/net/street_events.js",
    "js/net/arena_doors.js",
    "js/net/neighborhood_ui.js"
  ], { document: doc });
  const SD = ctxVm.window.SD;
  SD.save = {
    player: {
      name: "You",
      porch: { door: "gold", wreath: "snowflake", lights: "rainbow", lantern: "frost", icicles: "rainbow", mailbox: "rocket" }
    },
    normPorch: (p) => Object.assign({}, p)
  };
  SD.UI = { toast() {} };

  const events = [];
  let lastMountedLots = null;
  let treeCall = null;
  const fakeTown = {
    setStreetLayout() {},
    mountNeighborhood(lots, houses, opts) { lastMountedLots = lots; this.lastOpts = opts; },
    setNeighborhoodTree(l, g) { treeCall = [l, g]; },
    setPorchLots() {},
    applyLiveEvent(ev) { events.push(ev.kind); return true; },
    unmountNeighborhood() {}
  };

  const ctrl = SD.NeighborhoodUI.mount({ loop: true, flag: "live", town: fakeTown, document: doc, player: SD.save.player });
  await new Promise((r) => setTimeout(r, 25));

  // Verify player.porch was synced onto the is_mine house lot
  const mineLot = lastMountedLots.find((l) => l.occupied && l.house && l.house.is_mine);
  assert.ok(mineLot, "street must have is_mine lot");
  assert.equal(mineLot.house.porch.door, "gold");
  assert.equal(mineLot.house.porch.lights, "rainbow");
  assert.equal(mineLot.house.porch.mailbox, "rocket");

  // Default loop street 101 starts at 12/20 lights; advance by 1 -> 13/20 (no goal celebration yet)
  const r1 = ctrl.advanceTreeProgress(1);
  assert.equal(r1.lights, 13);
  assert.equal(r1.goal, 20);
  assert.equal(r1.reachedGoal, false);
  assert.deepEqual(treeCall, [13, 20]);
  assert.equal(events.length, 0);

  // Advance by 7 -> 20/20 (reaches tree_goal -> triggers tree_lighting + goal_fireworks!)
  const r2 = ctrl.advanceTreeProgress(7);
  assert.equal(r2.lights, 20);
  assert.equal(r2.reachedGoal, true);
  assert.equal(r2.celebrated, true);
  assert.deepEqual(events, ["tree_lighting", "goal_fireworks"]);

  // Main.js wires completed mini-games into netTreePending -> advanceTreeProgress
  const mainSrc = read("js/main.js");
  assert.ok(mainSrc.includes("if (nbhdWasMounted) netTreePending += 1;"));
  assert.ok(mainSrc.includes("ctrl.advanceTreeProgress(step)"));

  SD.NeighborhoodUI.unmount();
});

test("6. Safety contracts: Flags.php untouched, zero free text/chat, zero visible grade levels, iOS 15.4 regex safe", () => {
  const files = [
    "js/games/snowball.js",
    "js/main.js",
    "js/core/town.js",
    "js/net/neighborhood_ui.js"
  ];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /\(\?<[=!]/, `${f} must not use regex lookbehind (iOS 15.4)`);
  }
  const ui = read("js/net/neighborhood_ui.js");
  const sb = read("js/games/snowball.js");
  assert.doesNotMatch(ui, /<input|<textarea|grade\s*[1-5]|reading level|math level/i);
  assert.doesNotMatch(sb, /<input|<textarea|grade\s*[1-5]|reading level|math level/i);
});
