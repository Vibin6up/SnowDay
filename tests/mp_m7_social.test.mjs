/* M7 Track 3 unit & integration tests: Social Multiplayer Neighborhood (M-18, M-19, M-22, M-39). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function makeMockThree() {
  const stats = { geosCreated: 0, geosDisposed: 0, matsCreated: 0, matsDisposed: 0 };
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Obj3D {
    constructor() {
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.parent = null;
      this.visible = true;
      this.userData = {};
    }
    add(c) { if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; }
  }
  class Group extends Obj3D {}
  class BaseGeo {
    constructor(kind, ...args) { this.kind = kind; this.args = args; this.disposed = false; stats.geosCreated++; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.geosDisposed++; } }
  }
  class BaseMat {
    constructor(opts) { this.opts = opts || {}; this.disposed = false; stats.matsCreated++; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.matsDisposed++; } }
  }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
  }
  return {
    stats,
    Group,
    Mesh,
    BoxGeometry: class extends BaseGeo { constructor(...a) { super("box", ...a); } },
    CylinderGeometry: class extends BaseGeo { constructor(...a) { super("cyl", ...a); } },
    SphereGeometry: class extends BaseGeo { constructor(...a) { super("sphere", ...a); } },
    OctahedronGeometry: class extends BaseGeo { constructor(...a) { super("octa", ...a); } },
    TorusGeometry: class extends BaseGeo { constructor(...a) { super("torus", ...a); } },
    CircleGeometry: class extends BaseGeo { constructor(...a) { super("circle", ...a); } },
    CapsuleGeometry: class extends BaseGeo { constructor(...a) { super("capsule", ...a); } },
    MeshLambertMaterial: class extends BaseMat {},
    MeshBasicMaterial: class extends BaseMat {}
  };
}

function makeFakeDoc() {
  const docListeners = {};
  function mkEl(tag) {
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "",
      className: "",
      textContent: "",
      _innerHTML: "",
      hidden: false,
      disabled: false,
      type: "",
      style: {},
      dataset: {},
      attrs: {},
      children: [],
      parentNode: null,
      listeners: {},
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = String(v);
        if (v === "") {
          for (const ch of this.children) ch.parentNode = null;
          this.children.length = 0;
        }
      },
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
      contains(target) {
        if (target === this) return true;
        for (const ch of this.children) {
          if (ch === target || (typeof ch.contains === "function" && ch.contains(target))) return true;
        }
        return false;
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
        list.forEach((fn) => fn({ target: this, preventDefault() {}, stopPropagation() {} }));
      },
      queryAll(pred, acc = []) {
        if (pred(this)) acc.push(this);
        for (const ch of this.children) ch.queryAll(pred, acc);
        return acc;
      }
    };
    return el;
  }
  const head = mkEl("head");
  const body = mkEl("body");
  return {
    head,
    body,
    documentElement: body,
    createElement: (tag) => mkEl(tag),
    getElementById(id) {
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
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      const list = docListeners[t];
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(t, ev) { (docListeners[t] || []).slice().forEach((fn) => fn(ev)); }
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
    Uint32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    Promise,
    RangeError,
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

function makeFakeLive(remotesRef) {
  const listeners = {};
  const acts = [];
  const emotes = [];
  return {
    acts,
    emotes,
    getRemotes: () => remotesRef.list,
    getTransport: () => "ws",
    sendAct: (action, target, arg) => { acts.push({ action, target, arg }); return true; },
    sendEmote: (emote) => { emotes.push(emote); return true; },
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

test("M-22: pooled classmates' rides & companion pets honor LOD budget, calm/reduceMotion, ghost exclusion, and clean dispose", () => {
  const T3 = makeMockThree();
  const doc = makeFakeDoc();
  const sceneRoot = new T3.Group();
  const ctx = loadClassic([
    "js/net/proto.js",
    "js/net/capsules.js",
    "js/net/social_town.js"
  ], { document: doc, THREE: T3 });
  const SD = ctx.window.SD;

  // Whitelist normalization
  assert.equal(SD.Capsules.normalizeRide("snowmobile"), "snowmobile");
  assert.equal(SD.Capsules.normalizeRide("rocket_hack"), "boots");
  assert.equal(SD.Capsules.normalizePet("fox"), "fox");
  assert.equal(SD.Capsules.normalizePet("dragon"), "none");

  // Budget respects tier & calm/reduceMotion
  const lowBudget = SD.Capsules.remoteSocialBudget("low", { calm: false });
  assert.equal(lowBudget.maxRides, 3);
  assert.equal(lowBudget.maxPets, 3);
  assert.equal(lowBudget.animate, true);
  const calmBudget = SD.Capsules.remoteSocialBudget("high", { reduceMotion: true });
  assert.equal(calmBudget.maxRides, 8);
  assert.equal(calmBudget.animate, false);

  // Build 6 classmates (including 1 invisible teacher vis=1 that must never render props)
  const remotesRef = {
    list: [
      { slot: 1, uid: "k1", name: "Maple", ride: "snowmobile", pet: "penguin", x: 2, z: 2, yaw: 0, speed: 6 },
      { slot: 2, uid: "k2", name: "Pine", ride: "skis", pet: "fox", x: 5, z: 2, yaw: 0.4, speed: 4 },
      { slot: 3, uid: "k3", name: "Birch", ride: "snowboard", pet: "owl", x: 8, z: 2, yaw: 0.8, speed: 5 },
      { slot: 4, uid: "k4", name: "Clover", ride: "reindeer", pet: "husky", x: 12, z: 2, yaw: 1.0, speed: 12 },
      { slot: 5, uid: "k5", name: "Sunny", ride: "skates", pet: "bunny", x: 18, z: 2, yaw: 0, speed: 3 },
      { slot: 6, uid: "t_ghost", name: "Ghost", ride: "snowmobile", pet: "bear", x: 1, z: 1, yaw: 0, vis: 1, invisible: true }
    ]
  };
  const live = makeFakeLive(remotesRef);

  // Low tier caps at 3 rides + 3 pets, closest classmates win, invisible teacher skipped
  const ctrl = SD.SocialTown.mount({
    document: doc,
    THREE: T3,
    sceneParent: sceneRoot,
    live,
    tier: "low",
    reduceMotion: true
  });
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  const st = ctrl.getState();
  assert.equal(st.activeRides, 3, "low tier must enforce maxRides=3");
  assert.equal(st.activePets, 3, "low tier must enforce maxPets=3");
  assert.equal(st.budget.animate, false, "reduceMotion must disable prop animation");
  assert.equal(st.nearestPeer.name, "Maple", "invisible teacher at (1,1) must be excluded from nearestPeer");

  // Full cleanup releases every pooled geometry & material with zero leaks
  ctrl.unmount();
  assert.equal(sceneRoot.children.length, 0, "worldGroup must detach on unmount");
  assert.equal(T3.stats.geosCreated, T3.stats.geosDisposed, "zero leaked geometries on unmount");
  assert.equal(T3.stats.matsCreated, T3.stats.matsDisposed, "zero leaked materials on unmount");
});

test("M-19: occupied neighbor porch shows >=44px Ring Doorbell / Leave Sticker bar, plays PorchAudio jingle, and sends closed 8-icon stickers", async () => {
  const doc = makeFakeDoc();
  const toasts = [];
  const jinglesPlayed = [];
  let tNow = 10000;
  const ctx = loadClassic([
    "js/net/proto.js",
    "js/net/layouts.js",
    "js/net/porch_audio.js",
    "js/net/stickers.js",
    "js/net/houses.js",
    "js/net/social_town.js",
    "js/net/neighborhood_ui.js"
  ], { document: doc });
  const SD = ctx.window.SD;
  const mockApi = SD.NeighborhoodUI.createLoopMock();
  SD.Stickers.configure({ api: mockApi, now: () => tNow });
  SD.UI = { toast: (m) => toasts.push(m) };

  const street = await mockApi.send("GET", "/neighborhoods/101/houses");
  const neighborLot = street.lots.find((l) => l.occupied && l.house && !l.house.is_mine);
  assert.ok(neighborLot, "loop street must have an occupied neighbor lot");
  const geom = SD.TownLayouts.getLot(street.layout_idx, neighborLot.lot);

  const live = makeFakeLive({ list: [] });
  const audio = {
    porchJingle: (pat, vol) => jinglesPlayed.push({ pat, vol }),
    sfx: { chime() {}, sparkle() {} }
  };

  const ctrl = SD.SocialTown.mount({
    document: doc,
    live,
    audio,
    ui: SD.UI,
    street,
    now: () => tNow
  });

  // Step onto the neighbor's porch door
  ctrl.update(0.05, { x: geom.door[0], z: geom.door[1], yaw: 0 });
  const st = ctrl.getState();
  assert.equal(st.onPorch.lot, neighborLot.lot);

  const porchBar = doc.body.queryAll((el) => el.className.includes("is-porch"))[0];
  assert.ok(porchBar && !porchBar.hidden, "porch bar must show on occupied neighbor porch");

  const buttons = porchBar.queryAll((el) => el.tagName === "BUTTON");
  assert.equal(buttons.length, 2, "porch bar must have Ring Doorbell and Leave Sticker buttons");
  for (const b of buttons) {
    assert.ok(parseInt(b.style.minHeight, 10) >= 44, "button height >= 44px");
    assert.ok(parseInt(b.style.minWidth, 10) >= 44, "button width >= 44px");
  }

  // Click Ring Doorbell -> plays PorchAudio-normalized jingle, sends binary ACT.RING_BELL (6), toasts, and rate-limits
  buttons[0].click();
  assert.equal(jinglesPlayed.length, 1);
  assert.ok(Array.isArray(jinglesPlayed[0].pat.steps) && jinglesPlayed[0].pat.steps.length > 0);
  assert.equal(live.acts[0].action, SD.SocialTown.ACT.RING_BELL);
  assert.equal(live.acts[0].target, neighborLot.lot);
  assert.ok(toasts.some((t) => t.includes("Ding-dong")));

  // Immediate second ring is rate-limited
  assert.equal(ctrl.ringDoorbell().reason, "cooldown");
  tNow += 4500;
  assert.equal(ctrl.ringDoorbell().ok, true);

  // Click Leave Sticker -> opens closed 8-icon positive preset tray (zero free text)
  buttons[1].click();
  assert.equal(ctrl.getState().stickerTrayOpen, true);
  const trayButtons = doc.body.queryAll((el) => el.className.includes("sd-sticker-tray-btn"));
  assert.equal(trayButtons.length, 8, "sticker tray must have strictly 8 positive icons");
  assert.deepEqual(
    trayButtons.map((b) => b.dataset.sticker),
    ["snowflake", "heart", "star", "cocoa", "snowman", "mitten", "bell", "sparkle"]
  );
  assert.equal(doc.body.queryAll((el) => el.tagName === "INPUT" || el.tagName === "TEXTAREA").length, 0);
  for (const sb of trayButtons) {
    assert.ok(parseInt(sb.style.minHeight, 10) >= 44);
    assert.ok(parseInt(sb.style.minWidth, 10) >= 44);
  }

  // Send a sticker and verify 1/day disable + ACT.STICKER
  trayButtons[2].click(); // star
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(SD.Stickers.hasSentToday(neighborLot.house.house_id), true);
  assert.ok(trayButtons.every((b) => b.disabled === true));
  assert.ok(live.acts.some((a) => a.action === SD.SocialTown.ACT.STICKER));

  // Remote neighbor rings our own porch doorbell -> gentle neighbor toast
  const myLot = street.lots.find((l) => l.occupied && l.house && l.house.is_mine);
  live.emit("act", { slot: 2, action: SD.SocialTown.ACT.RING_BELL, target: myLot.lot, arg: 0 });
  assert.ok(toasts.some((t) => t.includes("rang your doorbell")));

  ctrl.unmount();
});

test("M-18: nearby classmate (<4.5u) pill, rate-limited mutual High-Five/Wave sparkle burst, and Follow-a-Friend instant breakaway", () => {
  const T3 = makeMockThree();
  const doc = makeFakeDoc();
  const sceneRoot = new T3.Group();
  const toasts = [];
  const walks = [];
  const emotesPlayed = [];
  let tNow = 5000;

  const ctx = loadClassic([
    "js/net/proto.js",
    "js/net/capsules.js",
    "js/net/social_town.js"
  ], { document: doc, THREE: T3 });
  const SD = ctx.window.SD;

  const remotesRef = {
    list: [{ slot: 3, uid: "pal3", name: "Clover", ride: "skis", pet: "fox", x: 3.0, z: 0, yaw: 0, speed: 2 }]
  };
  const live = makeFakeLive(remotesRef);
  const town = {
    walkToPoint: (x, z) => walks.push([x, z]),
    emote: (e) => emotesPlayed.push(e)
  };

  const ctrl = SD.SocialTown.mount({
    document: doc,
    THREE: T3,
    sceneParent: sceneRoot,
    town,
    live,
    ui: { toast: (m) => toasts.push(m) },
    now: () => tNow,
    reduceMotion: false,
    calm: false
  });

  // Classmate at 3.0u (< 4.5u) shows Wave / High-Five / Follow pill
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  assert.equal(ctrl.getState().nearestPeer.name, "Clover");
  const peerBar = doc.body.queryAll((el) => el.className.includes("is-peer"))[0];
  assert.ok(peerBar && !peerBar.hidden);
  const peerBtns = peerBar.queryAll((el) => el.tagName === "BUTTON");
  assert.equal(peerBtns.length, 3);
  for (const b of peerBtns) {
    assert.ok(parseInt(b.style.minHeight, 10) >= 44);
    assert.ok(parseInt(b.style.minWidth, 10) >= 44);
  }

  // Send High-Five -> rate-limited on immediate repeat
  const hf = ctrl.highFivePeer();
  assert.equal(hf.ok, true);
  assert.equal(hf.action, "high_five");
  assert.equal(emotesPlayed[0], "cheer");
  assert.equal(ctrl.waveToPeer().reason, "cooldown");

  // Peer responds with HIGH_FIVE -> triggers mutual sparkle burst!
  tNow += 400;
  live.emit("act", { slot: 3, action: SD.SocialTown.ACT.HIGH_FIVE, target: 0, arg: 0 });
  assert.equal(ctrl.getState().burstCount, 1, "mutual High-Five must trigger sparkle burst");
  assert.ok(toasts.some((t) => t.includes("High-five with Clover")));

  // Follow-a-Friend steers to trailing point when peer moves > 2.35u away
  assert.equal(ctrl.followPeer(), true);
  assert.equal(ctrl.getState().followTarget.name, "Clover");
  remotesRef.list[0].x = 8.0;
  tNow += 300;
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  assert.equal(walks.length, 1, "follow must gently walk toward trailing offset behind peer");
  assert.ok(Math.abs(walks[0][0] - 6.0) < 0.05, "trailing offset must stay ~2.0u behind friend");

  // Instant manual breakaway on keyboard input
  doc.dispatch("keydown", { key: "ArrowUp", code: "ArrowUp" });
  assert.equal(ctrl.getState().followTarget, null, "manual keydown must instantly break away from follow");
  assert.ok(live.acts.some((a) => a.action === SD.SocialTown.ACT.STOP_FOLLOW));

  // Re-follow and verify instant breakaway on manual world pointerdown
  remotesRef.list[0].x = 3.0;
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  ctrl.followPeer();
  assert.ok(ctrl.getState().followTarget);
  doc.dispatch("pointerdown", { target: doc.body });
  assert.equal(ctrl.getState().followTarget, null, "manual pointerdown must instantly break away from follow");

  // Moving > 4.5u away hides peer pill
  remotesRef.list[0].x = 12.0;
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  assert.equal(ctrl.getState().nearestPeer, null);
  assert.equal(peerBar.hidden, true);

  ctrl.unmount();
});

test("M-39: Class Blizzard co-op street event syncs deterministically, fills shared meter, and celebrates at Neighborhood Tree", async () => {
  const T3 = makeMockThree();
  const doc = makeFakeDoc();
  const sceneRoot = new T3.Group();
  let tNow = 2000000;

  const ctx = loadClassic([
    "js/net/proto.js",
    "js/net/layouts.js",
    "js/net/capsules.js",
    "js/net/porch_audio.js",
    "js/net/stickers.js",
    "js/net/houses.js",
    "js/net/street_events.js",
    "js/net/social_town.js",
    "js/net/neighborhood_ui.js"
  ], { document: doc, THREE: T3 });
  const SD = ctx.window.SD;
  const SE = SD.StreetEvents;

  // StreetEvents deterministic evaluation + 0x8B encode/decode for class_blizzard (kind 16)
  assert.equal(SE.EVENT_KIND.CLASS_BLIZZARD, 16);
  assert.equal(SE.EVENT_KINDS.class_blizzard, 16);
  const rawEv = { k: "class_blizzard", id: 88, nid: 1, seed: 4242, t0: 2000, dur: 90, arg: 6 };
  const frame = SE.encodeEventFrame(rawEv);
  const dec = SE.decodeEventFrame(frame);
  assert.equal(dec.k, "class_blizzard");
  assert.equal(dec.arg, 6);

  const evalA = SE.evaluateEvent(rawEv, 2015, { layoutIdx: 0, residentCount: 4 });
  const evalB = SE.evaluateEvent(rawEv, 2015, { layoutIdx: 0, residentCount: 4 });
  assert.equal(evalA.kind, "class_blizzard");
  assert.equal(evalA.sharedOnly, true);
  assert.equal(evalA.goal, 6);
  assert.deepEqual(evalA.stars, evalB.stars, "two clients must agree deterministically on snow-star positions");

  // Pure shared meter prevents double-catch and never stores student IDs
  const bzSt = SE.createClassBlizzardState(rawEv, { residentCount: 4 });
  const c0 = SE.catchBlizzardStar(bzSt, 0, { studentId: "secret-id-ignored", serverNowS: 2015 });
  assert.equal(c0.ok, true);
  assert.equal(c0.caught, 1);
  assert.equal(SE.catchBlizzardStar(bzSt, 0, { serverNowS: 2015 }).ok, false, "duplicate catch rejected");
  assert.doesNotMatch(JSON.stringify(bzSt), /secret-id-ignored|rank|leaderboard/i);

  // Full integration through NeighborhoodUI + SocialTown -> catches stars -> celebrates at Neighborhood Tree!
  const townEvents = [];
  let treeLightsCall = null;
  const fakeTown = {
    setStreetLayout() {},
    mountNeighborhood() {},
    setNeighborhoodTree: (l, g) => { treeLightsCall = [l, g]; },
    setPorchLots() {},
    applyLiveEvent: (ev) => { townEvents.push(ev.kind); return true; },
    unmountNeighborhood() {}
  };
  SD.E = { world: sceneRoot, reduceMotion: false };
  const nbhd = SD.NeighborhoodUI.mount({ loop: true, flag: "live", town: fakeTown, document: doc });
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(nbhd.triggerStreetEvent({ kind: "class_blizzard", seed: 777, arg: 4, t0: tNow / 1000, serverNowS: tNow / 1000 }), true);
  const social = nbhd.getSocial();
  assert.equal(social.getState().blizzard.active, true);
  assert.equal(social.getState().blizzard.goal, 4);

  const hud = doc.body.queryAll((el) => el.className.includes("sd-blizzard-hud"))[0];
  assert.ok(hud && !hud.hidden, "Class Blizzard shared progress HUD must be visible");

  // Catch 4 snow-stars to reach shared goal -> Neighborhood Tree celebration!
  for (let i = 0; i < 4; i++) {
    social.catchBlizzardStar(i);
  }
  const finalSt = social.getState().blizzard;
  assert.equal(finalSt.caught, 4);
  assert.equal(finalSt.celebrated, true);
  assert.ok(townEvents.includes("tree_lighting"), "reaching blizzard goal must trigger tree_lighting celebration");
  assert.ok(townEvents.includes("goal_fireworks"), "reaching blizzard goal must trigger goal_fireworks celebration");
  assert.ok(treeLightsCall && treeLightsCall[0] >= 14, "blizzard celebration must advance Neighborhood Tree lights");

  SD.NeighborhoodUI.unmount();
});

test("Safety & lazy-load invariants: zero free text, zero grade leaks, lazy social_town.js, pilot untouched", () => {
  const html = read("index.html");
  const main = read("js/main.js");
  const socialSrc = read("js/net/social_town.js");
  const uiSrc = read("js/net/neighborhood_ui.js");
  const stickersSrc = read("js/net/stickers.js");

  assert.doesNotMatch(html, /src="js\/net\//, "index.html must never eagerly load js/net scripts");
  assert.ok(main.includes('"js/net/social_town.js"'), "main.js lazy NET_SCRIPTS must include social_town.js");
  assert.ok(main.indexOf('"js/net/social_town.js"') < main.indexOf('"js/net/neighborhood_ui.js"'), "social_town.js must load before neighborhood_ui.js");

  for (const [name, src] of [["social_town.js", socialSrc], ["neighborhood_ui.js", uiSrc], ["stickers.js", stickersSrc]]) {
    assert.doesNotMatch(src, /<input|<textarea/i, `${name} must contain zero free-text inputs`);
    assert.doesNotMatch(src, /grade\s*[1-5]|reading level|math level/i, `${name} must contain zero visible grade levels`);
    assert.doesNotMatch(src, /\(\?<[=!]/, `${name} must not use iOS 15.4-incompatible regex lookbehind`);
  }
});

test("Q-02: draw-call batcher merges neighborhood sub-meshes, instances tree bulbs/stars/shadows, collapses rides/pets/capsules, and restores cleanly on unmount", () => {
  const stats = { geosCreated: 0, geosDisposed: 0, matsCreated: 0, matsDisposed: 0 };
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Mat4 {
    constructor() { this.e = new Float32Array(16); this.e[0] = this.e[5] = this.e[10] = this.e[15] = 1; }
    copy(m) { this.e.set(m.e); return this; }
    invert() { return this; }
    multiplyMatrices() { return this; }
  }
  class Color {
    constructor(hex = 0xffffff) { this.hex = hex; this.r = 1; this.g = 1; this.b = 1; this.setHex(hex); }
    setHex(hex) { this.hex = hex & 0xffffff; this.r = ((hex >> 16) & 255) / 255; this.g = ((hex >> 8) & 255) / 255; this.b = (hex & 255) / 255; return this; }
    getHex() { return this.hex; }
    copy(c) { return this.setHex(c.hex !== undefined ? c.hex : 0xffffff); }
  }
  class Obj3D {
    constructor() {
      this.name = "";
      this.uuid = "u" + Math.random().toString(36).slice(2);
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.matrix = new Mat4();
      this.matrixWorld = new Mat4();
      this.children = [];
      this.parent = null;
      this.visible = true;
      this.userData = {};
    }
    add(c) { if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; }
    updateMatrix() {}
    updateMatrixWorld() {}
    getObjectByName(nm) {
      if (this.name === nm) return this;
      for (const ch of this.children) {
        const hit = ch.getObjectByName(nm);
        if (hit) return hit;
      }
      return null;
    }
    traverse(fn) {
      fn(this);
      for (const ch of this.children) ch.traverse(fn);
    }
  }
  class Group extends Obj3D {}
  class BufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false; }
  }
  class BufferGeometry {
    constructor(type = "BufferGeometry") {
      this.type = type;
      this.attributes = {
        position: new BufferAttribute(new Float32Array(9), 3),
        normal: new BufferAttribute(new Float32Array(9), 3)
      };
      this.index = null;
      this.disposed = false;
      stats.geosCreated++;
    }
    setAttribute(k, v) { this.attributes[k] = v; }
    clone() {
      const g = new BufferGeometry(this.type);
      g.attributes = {
        position: new BufferAttribute(this.attributes.position.array.slice(), 3),
        normal: this.attributes.normal ? new BufferAttribute(this.attributes.normal.array.slice(), 3) : undefined
      };
      return g;
    }
    applyMatrix4() {}
    computeVertexNormals() {}
    computeBoundingSphere() {}
    dispose() { if (!this.disposed) { this.disposed = true; stats.geosDisposed++; } }
  }
  class BaseMat {
    constructor(opts) {
      const o = opts || {};
      this.color = new Color(o.color !== undefined ? o.color : 0xffffff);
      this.vertexColors = !!o.vertexColors;
      this.disposed = false;
      stats.matsCreated++;
    }
    dispose() { if (!this.disposed) { this.disposed = true; stats.matsDisposed++; } }
  }
  class MeshBasicMaterial extends BaseMat { constructor(o) { super(o); this.isMeshBasicMaterial = true; } }
  class MeshLambertMaterial extends BaseMat { constructor(o) { super(o); this.isMeshLambertMaterial = true; } }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; }
  }
  class InstancedMesh extends Mesh {
    constructor(geo, mat, count) {
      super(geo, mat);
      this.isInstancedMesh = true;
      this.count = count;
      this.instanceMatrix = { count, needsUpdate: false };
      this.instanceColor = { needsUpdate: false };
      this.colors = [];
    }
    setMatrixAt() {}
    setColorAt(i, c) { this.colors[i] = c.getHex(); }
  }
  const T3 = {
    Group, Mesh, InstancedMesh, Object3D: Obj3D, BufferGeometry, BufferAttribute,
    Matrix4: Mat4, Color, MeshBasicMaterial, MeshLambertMaterial,
    BoxGeometry: class extends BufferGeometry { constructor() { super("BoxGeometry"); } },
    CylinderGeometry: class extends BufferGeometry { constructor() { super("CylinderGeometry"); } },
    SphereGeometry: class extends BufferGeometry { constructor() { super("SphereGeometry"); } },
    OctahedronGeometry: class extends BufferGeometry { constructor() { super("OctahedronGeometry"); } },
    TorusGeometry: class extends BufferGeometry { constructor() { super("TorusGeometry"); } },
    CircleGeometry: class extends BufferGeometry { constructor() { super("CircleGeometry"); } },
    CapsuleGeometry: class extends BufferGeometry { constructor() { super("CapsuleGeometry"); } }
  };

  const sceneParent = new Group();
  const nbhd = new Group();
  nbhd.name = "sdNeighborhood";
  const origTrack = [];

  // 2 occupied cabins with 6 window/mullion meshes + 1 porchLights each
  const sharedPorchMat = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  for (let c = 0; c < 2; c++) {
    const cg = new Group();
    const porch = new Mesh(new T3.BoxGeometry(), sharedPorchMat);
    porch.name = "sdCabinPorchLights";
    cg.add(porch);
    origTrack.push(porch);
    for (let w = 0; w < 6; w++) {
      const wm = new Mesh(new T3.BoxGeometry(), new MeshBasicMaterial({ color: w % 3 === 0 ? 0xffe494 : 0xf5efe2 }));
      cg.add(wm);
      origTrack.push(wm);
    }
    nbhd.add(cg);
  }
  // 2 free-plot fences
  const sharedFenceMat = new MeshLambertMaterial({ color: 0x8f623d });
  for (let f = 0; f < 2; f++) {
    const fg = new Group();
    const fm = new Mesh(new T3.BoxGeometry(), sharedFenceMat);
    fg.add(fm);
    origTrack.push(fm);
    nbhd.add(fg);
  }
  // Neighborhood Tree with 8 bulbs
  const treeGrp = new Group();
  const bulbs = [];
  for (let b = 0; b < 8; b++) {
    const bm = new Mesh(new T3.SphereGeometry(), new MeshBasicMaterial({ color: b < 3 ? 0xffd966 : 0x5c6d86 }));
    treeGrp.add(bm);
    bulbs.push(bm);
    origTrack.push(bm);
  }
  nbhd.add(treeGrp);
  sceneParent.add(nbhd);

  // 1 remote classmate capsule
  const capRoot = new Group();
  capRoot.userData.capsuleBand = "g23";
  const capBody = new Group();
  const capTorso = new Mesh(new T3.CapsuleGeometry(), new MeshLambertMaterial({ color: 0x5c8ad6 }));
  const capVisor = new Mesh(new T3.BoxGeometry(), new MeshLambertMaterial({ color: 0x1d2b4f }));
  capBody.add(capTorso);
  capBody.add(capVisor);
  const capShadow = new Mesh(new T3.CircleGeometry(), new MeshLambertMaterial({ color: 0x28344c }));
  capRoot.add(capBody);
  capRoot.add(capShadow);
  sceneParent.add(capRoot);
  origTrack.push(capTorso, capVisor, capShadow);

  const beforeGeos = stats.geosCreated;
  const beforeMats = stats.matsCreated;
  const beforeDisposedGeos = stats.geosDisposed;
  const beforeDisposedMats = stats.matsDisposed;

  const doc = makeFakeDoc();
  const ctx = loadClassic(["js/net/proto.js", "js/net/capsules.js", "js/net/street_events.js", "js/net/social_town.js"], { document: doc, THREE: T3 });
  const SD = ctx.window.SD;
  const live = makeFakeLive({ list: [{ slot: 1, uid: "k1", name: "Maple", ride: "snowmobile", pet: "fox", x: 3, z: 2, yaw: 0, speed: 4 }] });

  const ctrl = SD.SocialTown.mount({ document: doc, THREE: T3, sceneParent, live, tier: "high" });
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  const st = ctrl.getState();

  // 12 windows + 2 porchLights + 2 fences + 8 bulbs = 24 original draws -> 4 batched draws (20 saved)
  assert.ok(st.nbhdBatch, "sdNeighborhood batch stats present");
  assert.equal(st.nbhdBatch.origDraws, 24);
  assert.equal(st.nbhdBatch.batchedDraws, 4);
  assert.equal(st.nbhdBatch.savedDraws, 20);
  assert.equal(st.capsuleBatchedCount, 1, "remote classmate capsule batched");
  assert.ok(origTrack.every((m) => m.visible === false), "all replaced originals hidden");

  // Live Neighborhood Tree bulb sync reflects color changes without rebuilding batch
  const inst = sceneParent.getObjectByName("sdNbhdTreeBulbsInst");
  assert.ok(inst && inst.colors[5] === 0x5c6d86);
  bulbs[5].material.color.setHex(0xff5f6b);
  ctrl.update(0.05, { x: 0, z: 0, yaw: 0 });
  assert.equal(inst.colors[5], 0xff5f6b, "instanced bulb color synced live");

  // Unmount restores all original visibility and frees every geometry/material owned by SocialTown
  ctrl.unmount();
  assert.ok(origTrack.every((m) => m.visible === true), "all originals restored visible on unmount");
  assert.equal(stats.geosCreated - beforeGeos, stats.geosDisposed - beforeDisposedGeos, "zero leaked batch geometries");
  assert.equal(stats.matsCreated - beforeMats, stats.matsDisposed - beforeDisposedMats, "zero leaked batch materials");
});
