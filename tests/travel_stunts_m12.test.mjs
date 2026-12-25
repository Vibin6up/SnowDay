/* Unit tests for M12 Flying Reindeer Flight Physics, Pet Ride-Along & 12 Travel Stunt Goals
 * (W-39, W-40, D69, D71, D72, D77).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const LAYOUTS_SRC = fs.readFileSync(path.join(ROOT, "js/net/layouts.js"), "utf8");
const TRAVEL_STUNTS_SRC = fs.readFileSync(path.join(ROOT, "js/core/travel_stunts.js"), "utf8");
const PETS_SRC = fs.readFileSync(path.join(ROOT, "js/core/pets.js"), "utf8");

const ALL_12_SPECIES = [
  "penguin", "fox", "owl", "husky", "snowman", "cardinal",
  "yeti", "cat", "dog", "bunny", "bear", "reindeer"
];
const BIRD_SPECIES = new Set(["owl", "cardinal"]);

function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    _map: map
  };
}

function loadEnv({ storage = makeStorage(), withLayouts = true, withCaptions = false } = {}) {
  const captionsLog = [];
  const saveSnapshot = {
    version: 5,
    player: { id: "kid_1", name: "Snowy", coins: 42 },
    settings: { calmMode: false }
  };
  const win = {
    console,
    Date,
    Math,
    localStorage: storage,
    SD: {
      save: JSON.parse(JSON.stringify(saveSnapshot)),
      ...(withCaptions ? { Captions: { show(kind, text) { captionsLog.push({ kind, text }); } } } : {})
    }
  };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  if (withLayouts) {
    vm.runInContext(LAYOUTS_SRC, ctx, { filename: "js/net/layouts.js" });
  }
  vm.runInContext(TRAVEL_STUNTS_SRC, ctx, { filename: "js/core/travel_stunts.js" });
  return {
    win,
    SD: win.SD,
    FlightAssist: win.SD.FlightAssist,
    TravelStunts: win.SD.TravelStunts,
    TownLayouts: win.SD.TownLayouts,
    storage,
    captionsLog,
    saveSnapshot
  };
}

function loadPetsEnv({ withFlightAssist = true } = {}) {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Obj3D {
    constructor() {
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.visible = true;
      this.children = [];
      this.userData = {};
    }
    add(c) { this.children.push(c); return this; }
  }
  class Color {
    constructor(c) { this.c = c || 0; }
    set(c) { this.c = c; return this; }
    lerp() { return this; }
    copy() { return this; }
  }
  class DummyGeo { constructor() { this.userData = {}; } }
  class DummyMat { constructor() { this.userData = {}; } }
  class DummyMat4 {
    compose() { return this; }
    clone() { return new DummyMat4(); }
    multiply() { return this; }
    makeTranslation() { return this; }
    makeScale() { return this; }
  }
  const THREE = {
    Group: Obj3D,
    Mesh: class Mesh extends Obj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
    Sprite: class Sprite extends Obj3D { constructor(m) { super(); this.material = m; } },
    BufferGeometry: DummyGeo,
    SphereGeometry: DummyGeo,
    CylinderGeometry: DummyGeo,
    ConeGeometry: DummyGeo,
    TorusGeometry: DummyGeo,
    BoxGeometry: DummyGeo,
    SpriteMaterial: DummyMat,
    Vector3: Vec3,
    Quaternion: class { setFromEuler() { return this; } },
    Euler: class {},
    Matrix4: DummyMat4,
    Color,
    AdditiveBlending: 2
  };
  const win = {
    console,
    Date,
    Math,
    THREE,
    SD: {
      U: {
        clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
        rand(a, b) { return (a + b) * 0.5; }
      },
      E: {
        scene: new Obj3D(),
        reduceMotion: false,
        vmat() { return new DummyMat(); },
        mat() { return new DummyMat(); },
        geo(_k, fn) { return fn ? fn() : new DummyGeo(); },
        merge() { return new DummyGeo(); },
        blobShadow() { return new Obj3D(); },
        canvasTex() { return { userData: {} }; },
        dispose() {}
      },
      App: { mode: "hub", kid: { ride: null, airY: 0, _shY: 1.88 } }
    }
  };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  if (withFlightAssist) {
    vm.runInContext(TRAVEL_STUNTS_SRC, ctx, { filename: "js/core/travel_stunts.js" });
  }
  vm.runInContext(PETS_SRC, ctx, { filename: "js/core/pets.js" });
  return { win, SD: win.SD, Pets: win.SD.Pets };
}

test("index.html loads travel_stunts.js after winter_world_events.js (and before home_decorate.js) with zero pilot DOM side effects", () => {
  const evTag = '<script src="js/core/winter_world_events.js"></script>';
  const tsTag = '<script src="js/core/travel_stunts.js"></script>';
  const hdTag = '<script src="js/core/home_decorate.js"></script>';
  const idxEv = INDEX_HTML.indexOf(evTag);
  const idxTs = INDEX_HTML.indexOf(tsTag);
  const idxHd = INDEX_HTML.indexOf(hdTag);
  assert.ok(idxEv > 0, "winter_world_events.js script tag present");
  assert.ok(idxTs > idxEv, "travel_stunts.js loads after winter_world_events.js");
  assert.ok(idxHd > idxTs, "travel_stunts.js loads before home_decorate.js");
  const between = INDEX_HTML.slice(idxEv + evTag.length, idxTs).trim();
  assert.ok(between === "" || between === '<script src="js/core/skill_badges.js"></script>', "only skill_badges.js may sit between winter_world_events.js and travel_stunts.js");

  const { FlightAssist, TravelStunts } = loadEnv();
  assert.equal(typeof FlightAssist.stepFlight, "function");
  assert.equal(typeof FlightAssist.petRidePose, "function");
  assert.equal(typeof FlightAssist.resolveSafeLanding, "function");
  assert.equal(TravelStunts.TOTAL_GOALS, 12);
});

test("FlightAssist: smooth takeoff, cruise, glide, and safe land lifecycle", () => {
  const { FlightAssist } = loadEnv();
  const st = FlightAssist.createState({ x: 4, z: 4, y: 0, layoutIdx: 0 });
  assert.equal(st.phase, "grounded");
  assert.equal(st.isFlying, false);

  // Takeoff
  FlightAssist.stepFlight(st, { ascend: 1, forward: 0.4 }, 0.05, { layoutIdx: 0 });
  assert.equal(st.phase, "takeoff");
  assert.equal(st.isFlying, true);
  assert.ok(st.y > 0 && st.vy > 0);

  // Climb into cruise
  for (let i = 0; i < 20; i++) {
    FlightAssist.stepFlight(st, { ascend: 1, forward: 1 }, 0.05, { layoutIdx: 0 });
  }
  assert.equal(st.phase, "cruise");
  assert.ok(st.y > 4 && st.y <= 30.0);
  assert.ok(st.speed > 5);

  // Release controls -> smooth glide
  for (let i = 0; i < 6; i++) {
    FlightAssist.stepFlight(st, {}, 0.05, { layoutIdx: 0 });
  }
  assert.equal(st.phase, "glide");
  assert.ok(st.vy < 0 && st.vy >= -2.5);

  // Land smoothly back to grounded
  for (let i = 0; i < 160 && st.phase !== "grounded"; i++) {
    FlightAssist.stepFlight(st, { land: true }, 0.05, { layoutIdx: 0 });
  }
  assert.equal(st.phase, "grounded");
  assert.equal(st.isFlying, false);
  assert.equal(st.vy, 0);
  assert.ok(Number.isFinite(st.x) && Number.isFinite(st.y) && Number.isFinite(st.z));
});

test("FlightAssist: strict 30.0m altitude ceiling clamping across all 3 SD.TownLayouts layouts", () => {
  const { FlightAssist } = loadEnv();
  assert.equal(FlightAssist.MAX_ALTITUDE, 30.0);

  for (let layoutIdx = 0; layoutIdx < 3; layoutIdx++) {
    const st = FlightAssist.createState({ x: 0, z: 0, y: 0, layoutIdx });
    for (let i = 0; i < 260; i++) {
      FlightAssist.stepFlight(st, { ascend: 1, forward: 0.6, boost: true }, 0.05, { layoutIdx });
      assert.ok(st.y <= 30.0, `layout ${layoutIdx} frame ${i}: y=${st.y} exceeded 30.0m`);
      assert.ok(st.altitude <= 30.0, `layout ${layoutIdx} frame ${i}: altitude=${st.altitude} exceeded 30.0m`);
    }
    assert.ok(st.y >= 29.0 && st.y <= 30.0, `layout ${layoutIdx} should reach ceiling smoothly, got ${st.y}`);

    // Even if forced above ceiling externally, stepFlight hard-clamps to 30.0
    st.y = 45.0;
    st.vy = 20.0;
    FlightAssist.stepFlight(st, { ascend: 1 }, 0.05, { layoutIdx });
    assert.equal(st.y, 30.0);
    assert.equal(st.altitude, 30.0);
    assert.equal(st.vy, 0);
    assert.equal(st.atCeiling, true);
  }
});

test("FlightAssist: soft map-edge containment keeps rider strictly within [-110, 110] x [-76, 76]", () => {
  const { FlightAssist } = loadEnv();
  const dirs = [
    { name: "east", yaw: Math.PI / 2 },
    { name: "west", yaw: -Math.PI / 2 },
    { name: "south", yaw: 0 },
    { name: "north", yaw: Math.PI }
  ];

  for (const d of dirs) {
    const st = FlightAssist.createState({ x: 0, y: 12, z: 0, yaw: d.yaw, phase: "cruise", isFlying: true });
    let sawEdge = false;
    for (let i = 0; i < 300; i++) {
      FlightAssist.stepFlight(st, { forward: 1, boost: true }, 0.05, { layoutIdx: 1 });
      assert.ok(st.x >= -110 && st.x <= 110, `${d.name}: x=${st.x} out of bounds`);
      assert.ok(st.z >= -76 && st.z <= 76, `${d.name}: z=${st.z} out of bounds`);
      if (st.atEdge) sawEdge = true;
    }
    assert.equal(sawEdge, true, `${d.name}: should trigger soft edge containment`);
  }
});

test("FlightAssist: safe roof and lawn landing resolver never blocks doors or moves decorations across all 3 layouts", () => {
  const { FlightAssist, TownLayouts } = loadEnv();
  const decorations = [
    { id: "snowman_inflatable", x: 10, z: 10, r: 1.4 },
    { id: "candy_cane", x: -20, z: 15, r: 1.0 }
  ];
  const decorBefore = JSON.stringify(decorations);

  for (let layoutIdx = 0; layoutIdx < 3; layoutIdx++) {
    const entrances = TownLayouts.allEntrances(layoutIdx);
    const layout = TownLayouts.getLayout(layoutIdx);

    // 1) Attempting to land directly on EVERY door, ramp, or town entrance shifts safely clear
    for (let i = 0; i < entrances.length; i++) {
      const [ex, ez] = entrances[i];
      const spot = FlightAssist.resolveSafeLanding(ex, ez, {
        layoutIdx,
        decorations,
        preferLawn: true
      });
      assert.equal(spot.doorClear, true);
      assert.equal(spot.decorClear, true);
      assert.ok(spot.x >= -110 && spot.x <= 110 && spot.z >= -76 && spot.z <= 76);
      for (let j = 0; j < entrances.length; j++) {
        const dist = Math.hypot(spot.x - entrances[j][0], spot.z - entrances[j][1]);
        assert.ok(
          dist >= FlightAssist.DOOR_CLEAR_RADIUS - 1e-6,
          `layout ${layoutIdx} entrance ${i} landed too close (${dist.toFixed(2)}m) to entrance ${j}`
        );
      }
      for (const dec of decorations) {
        const dist = Math.hypot(spot.x - dec.x, spot.z - dec.z);
        assert.ok(dist >= FlightAssist.DECOR_CLEAR_RADIUS + dec.r - 1e-6);
      }
    }

    // 2) Landing centered over a lot house resolves cleanly to its roof
    const lot0 = layout.lots[0];
    const roofSpot = FlightAssist.resolveSafeLanding(lot0.x, lot0.z, { layoutIdx, decorations });
    assert.equal(roofSpot.surface, "roof");
    assert.equal(roofSpot.y, FlightAssist.ROOF_HEIGHT);
    assert.equal(roofSpot.doorClear, true);

    // 3) Landing directly on a decoration shifts clear without mutating decorations
    const decSpot = FlightAssist.resolveSafeLanding(10, 10, { layoutIdx, decorations, preferLawn: true });
    assert.equal(decSpot.shifted, true);
    assert.equal(decSpot.decorClear, true);
    assert.ok(Math.hypot(decSpot.x - 10, decSpot.z - 10) >= FlightAssist.DECOR_CLEAR_RADIUS + 1.4 - 1e-6);

    // 4) Full stepFlight touchdown over a lot door never touches down in the doorway
    const door = layout.lots[2].door;
    const st = FlightAssist.createState({ x: door[0], y: 6, z: door[1], phase: "cruise", isFlying: true, layoutIdx });
    for (let f = 0; f < 140 && st.phase !== "grounded"; f++) {
      FlightAssist.stepFlight(st, { land: true }, 0.05, { layoutIdx, decorations, preferLawn: true });
    }
    assert.equal(st.phase, "grounded");
    const doorDist = Math.hypot(st.x - door[0], st.z - door[1]);
    assert.ok(doorDist >= FlightAssist.DOOR_CLEAR_RADIUS - 1e-6, `touched down too close to door: ${doorDist}`);
  }

  // Decorations were NEVER mutated or moved
  assert.equal(JSON.stringify(decorations), decorBefore);
});

test("FlightAssist: exact wheelchair flight control parity (identical ascend, descend, steer, glide, land)", () => {
  const { FlightAssist } = loadEnv();
  const standard = FlightAssist.createState({ x: 4, y: 0, z: 4, yaw: 0.25, wheelchair: false, layoutIdx: 2 });
  const chair = FlightAssist.createState({ x: 4, y: 0, z: 4, yaw: 0.25, wheelchair: true, layoutIdx: 2 });

  const script = [
    ...Array.from({ length: 25 }, () => ({ ascend: 1, forward: 0.8, turn: 0.45 })),
    ...Array.from({ length: 30 }, () => ({ ascend: 0.6, forward: 1, boost: true, turn: -0.35, strafe: 0.25 })),
    ...Array.from({ length: 20 }, () => ({})),
    ...Array.from({ length: 15 }, () => ({ descend: 0.8, forward: 0.5, turn: 0.2 })),
    ...Array.from({ length: 120 }, () => ({ land: true }))
  ];

  for (let i = 0; i < script.length; i++) {
    const inp = script[i];
    FlightAssist.stepFlight(standard, inp, 0.05, { layoutIdx: 2, wheelchair: false });
    FlightAssist.stepFlight(chair, inp, 0.05, { layoutIdx: 2, wheelchair: true });

    assert.equal(chair.wheelchair, true);
    assert.equal(standard.wheelchair, false);
    assert.equal(chair.x, standard.x, `frame ${i}: x mismatch`);
    assert.equal(chair.y, standard.y, `frame ${i}: y mismatch`);
    assert.equal(chair.z, standard.z, `frame ${i}: z mismatch`);
    assert.equal(chair.vx, standard.vx, `frame ${i}: vx mismatch`);
    assert.equal(chair.vy, standard.vy, `frame ${i}: vy mismatch`);
    assert.equal(chair.vz, standard.vz, `frame ${i}: vz mismatch`);
    assert.equal(chair.yaw, standard.yaw, `frame ${i}: yaw mismatch`);
    assert.equal(chair.pitch, standard.pitch, `frame ${i}: pitch mismatch`);
    assert.equal(chair.roll, standard.roll, `frame ${i}: roll mismatch`);
    assert.equal(chair.altitude, standard.altitude, `frame ${i}: altitude mismatch`);
    assert.equal(chair.phase, standard.phase, `frame ${i}: phase mismatch`);
    assert.equal(chair.landedSurface, standard.landedSurface, `frame ${i}: surface mismatch`);
  }
  assert.equal(chair.phase, "grounded");
});

test("FlightAssist.petRidePose: covers all 12 species (ground ride_along, bird wingman, walking follow, zero-alloc out reuse)", () => {
  const { FlightAssist } = loadEnv();
  assert.deepEqual([...FlightAssist.ALL_PET_SPECIES], ALL_12_SPECIES);

  const reusable = {};
  for (const sp of ALL_12_SPECIES) {
    // 1) Fast rides: reindeer & snowmobile
    for (const ride of ["reindeer", "snowmobile"]) {
      const pGround = FlightAssist.petRidePose(ride, sp, false, 1.0, reusable);
      assert.strictEqual(pGround, reusable, "zero-alloc: must return exact out ref");
      const baseY = pGround.localY;
      const baseBeat = pGround.wingBeat;

      if (BIRD_SPECIES.has(sp)) {
        assert.equal(pGround.mode, "wingman", `${sp} on ${ride} must be wingman`);
        assert.equal(pGround.anchor, "wingman");
        assert.ok(Math.abs(pGround.localX) >= 0.65, `${sp} flies alongside`);
        assert.ok(baseY > 1.2);
        assert.ok(baseBeat > 0);

        const pAir = FlightAssist.petRidePose(ride, sp, true, 1.0, reusable);
        assert.strictEqual(pAir, reusable);
        assert.equal(pAir.mode, "wingman");
        assert.ok(pAir.localY > baseY, `${sp} climbs higher while flying`);
        assert.ok(pAir.wingBeat > baseBeat, `${sp} beats wings faster while flying`);
      } else {
        assert.equal(pGround.mode, "ride_along", `${sp} on ${ride} must be ride_along`);
        assert.ok(pGround.anchor === "saddle" || pGround.anchor === "shoulder");
        assert.ok(pGround.localY > 0.6 && pGround.localZ < 0, `${sp} perches snugly behind saddle/shoulder`);
        assert.equal(pGround.wingBeat, 0);
      }

      // kidScale scales local offsets proportionally
      const pSmall = FlightAssist.petRidePose(ride, sp, false, 0.8);
      const pTall = FlightAssist.petRidePose(ride, sp, false, 1.2);
      assert.ok(pTall.localY > pSmall.localY, `${sp} scales Y with kidScale`);
    }

    // 2) Walking & slow rides -> follow with zero offsets
    for (const slowRide of ["boots", "skates", "skis", "snowboard", null]) {
      const pWalk = FlightAssist.petRidePose(slowRide, sp, false, 1.0, reusable);
      assert.strictEqual(pWalk, reusable);
      assert.equal(pWalk.mode, "follow", `${sp} on ${slowRide} must remain default follow`);
      assert.equal(pWalk.localX, 0);
      assert.equal(pWalk.localY, 0);
      assert.equal(pWalk.localZ, 0);
      assert.equal(pWalk.scale, 1);
      assert.equal(pWalk.wingBeat, 0);
    }
  }

  // "none" species stays follow even on reindeer
  const pNone = FlightAssist.petRidePose("reindeer", "none", true, 1.0, reusable);
  assert.strictEqual(pNone, reusable);
  assert.equal(pNone.mode, "follow");

  // 1000-call zero-alloc reference invariance check
  for (let i = 0; i < 1000; i++) {
    const sp = ALL_12_SPECIES[i % ALL_12_SPECIES.length];
    const ride = i % 3 === 0 ? "reindeer" : i % 3 === 1 ? "snowmobile" : "boots";
    const res = FlightAssist.petRidePose(ride, sp, i % 2 === 0, 1.0, reusable);
    assert.strictEqual(res, reusable);
  }
});

test("pets.js guarded Pet Ride-Along hook: zero change when walking, smooth perch on reindeer, clean dismount", () => {
  // 1) Walking parity: identical position/transform with FlightAssist loaded vs absent
  const envWith = loadPetsEnv({ withFlightAssist: true });
  const envWithout = loadPetsEnv({ withFlightAssist: false });

  const petWith = new envWith.Pets.Pet("fox", { allowChirp: false, noKit: true });
  const petWithout = new envWithout.Pets.Pet("fox", { allowChirp: false, noKit: true });
  petWith.t = petWithout.t = 1.0;
  petWith.phase = petWithout.phase = 0.5;
  petWith.place(0, 0, 0);
  petWithout.place(0, 0, 0);

  for (let i = 0; i < 30; i++) {
    petWith.follow(i * 0.2, i * 0.25, 0.3, 0.04, true, 4.5);
    petWithout.follow(i * 0.2, i * 0.25, 0.3, 0.04, true, 4.5);
  }
  assert.equal(petWith.root.position.x, petWithout.root.position.x);
  assert.equal(petWith.root.position.z, petWithout.root.position.z);
  assert.equal(petWith.body.position.y, petWithout.body.position.y);
  assert.equal(petWith.shadow.visible, true);
  assert.equal(petWith._rideMix, 0);

  // 2) Mount flying reindeer -> ground pet rides along, shadow tucks, zero-alloc _ridePose ref preserved
  const poseRef = petWith._ridePose;
  envWith.SD.App.kid.ride = "reindeer";
  envWith.SD.App.kid.airY = 2.0;
  for (let i = 0; i < 40; i++) {
    petWith.follow(10 + i * 0.3, 5, 0, 0.04, true, 16);
    assert.strictEqual(petWith._ridePose, poseRef, "zero-alloc: _ridePose reference never replaced");
  }
  assert.ok(petWith._rideMix > 0.9, `expected rideMix near 1, got ${petWith._rideMix}`);
  assert.equal(petWith._ridePose.mode, "ride_along");
  assert.ok(petWith.body.position.y > 2.5, `perched pet should rise with saddle + airY, got ${petWith.body.position.y}`);
  assert.equal(petWith.shadow.visible, false);

  // 3) Bird pet (owl) enters wingman mode on reindeer
  const owl = new envWith.Pets.Pet("owl", { allowChirp: false, noKit: true });
  owl.place(10, 5, 0);
  for (let i = 0; i < 40; i++) {
    owl.follow(10 + i * 0.3, 5, 0, 0.04, true, 16);
  }
  assert.equal(owl._ridePose.mode, "wingman");
  assert.ok(owl.body.position.y > 3.0);
  assert.equal(owl.shadow.visible, true);

  // 4) Dismount back to boots -> smooth return to follow and shadow restored
  envWith.SD.App.kid.ride = null;
  envWith.SD.App.kid.airY = 0;
  for (let i = 0; i < 50; i++) {
    petWith.follow(22 + i * 0.1, 5, 0, 0.04, true, 4.5);
  }
  assert.equal(petWith._ridePose.mode, "follow");
  assert.equal(petWith._rideMix, 0);
  assert.equal(petWith.shadow.visible, true);
});

test("TravelStunts: 12 layout-invariant goals with identical IDs across all 3 layouts and zero grade labels (D60)", () => {
  const { TravelStunts, TownLayouts } = loadEnv();
  assert.equal(TravelStunts.TOTAL_GOALS, 12);
  assert.equal(TravelStunts.GOALS.length, 12);
  assert.equal(new Set(TravelStunts.GOAL_IDS).size, 12);

  const ids0 = TravelStunts.getGoals(0, "p1", "2026-12-25").map((g) => g.id);
  const ids1 = TravelStunts.getGoals(1, "p1", "2026-12-25").map((g) => g.id);
  const ids2 = TravelStunts.getGoals(2, "p1", "2026-12-25").map((g) => g.id);
  assert.deepEqual(ids0, ids1);
  assert.deepEqual(ids1, ids2);
  assert.equal(ids0.length, 12);

  // Check zero grade/level labels (D60) and wheelchair equivalence on every goal
  const gradeRe = /\b(grade\s*\d|k-\d|kindergarten|level\s*\d|first grade|second grade|third grade)\b/i;
  for (const g of TravelStunts.GOALS) {
    assert.equal(g.wheelchairEquivalent, true);
    assert.ok(!gradeRe.test(g.title), `D60 violation in title: ${g.title}`);
    assert.ok(!gradeRe.test(g.description), `D60 violation in description: ${g.description}`);
  }

  // Every corner target & golden snowflake across all 3 layouts is strictly inside bounds
  for (let li = 0; li < 3; li++) {
    const corners = TravelStunts.getCornerTargets(li);
    assert.equal(corners.length, 4);
    for (const c of corners) {
      assert.ok(c.x >= -110 && c.x <= 110 && c.z >= -76 && c.z <= 76);
      assert.equal(TownLayouts.inBounds(c.x, c.z), true, `layout ${li} corner ${c.id} inBounds`);
    }
    const flake = TravelStunts.getDailyGoldenSnowflake("2026-12-25", li);
    assert.equal(flake.wheelchairAccessible, true);
    assert.ok(flake.x >= -110 && flake.x <= 110 && flake.z >= -76 && flake.z <= 76);
    assert.equal(TownLayouts.inBounds(flake.x, flake.z), true, `layout ${li} golden snowflake inBounds`);
  }
});

test("TravelStunts: all 12 goals complete idempotently, persist per player in localStorage, and never mutate save.js", () => {
  const sharedStorage = makeStorage();
  const env = loadEnv({ storage: sharedStorage, withCaptions: true });
  const { TravelStunts, SD, saveSnapshot } = env;

  // 1) All 6 ramp jumps — mixing standard rides and wheelchair equivalents
  const rampTests = [
    ["wheelchair", { player: "alice", layoutIdx: 0, wheelchair: true }, "ramp_boots"],
    ["wheelchair_skates", { player: "alice", layoutIdx: 0, wheelchair: true }, "ramp_skates"],
    ["sit_ski", { player: "alice", layoutIdx: 1, wheelchair: true }, "ramp_skis"],
    ["snowboard", { player: "alice", layoutIdx: 1, wheelchair: false }, "ramp_snowboard"],
    ["snow_cruiser", { player: "alice", layoutIdx: 2, wheelchair: true }, "ramp_snowmobile"],
    ["reindeer", { player: "alice", layoutIdx: 2, wheelchair: true }, "ramp_reindeer"]
  ];
  for (const [rideId, opts, expectedId] of rampTests) {
    const first = TravelStunts.recordRampJump(rideId, opts);
    assert.equal(first.ok, true);
    assert.equal(first.id, expectedId);
    assert.equal(first.newlyCompleted, true);
    assert.equal(first.alreadyCompleted, false);

    // Idempotent second call
    const second = TravelStunts.recordRampJump(rideId, opts);
    assert.equal(second.ok, true);
    assert.equal(second.id, expectedId);
    assert.equal(second.newlyCompleted, false);
    assert.equal(second.alreadyCompleted, true);
    assert.equal(second.completedCount, first.completedCount);
  }

  // 2) All 4 valley corners via checkPosition (layout 1)
  for (const c of TravelStunts.getCornerTargets(1)) {
    const newly = TravelStunts.checkPosition(c.x, c.z, { player: "alice", layoutIdx: 1, dayKey: "2026-12-25" });
    assert.ok(newly.some((r) => r.id === c.id), `visiting ${c.id} completes it`);
    // Visiting again is idempotent
    const again = TravelStunts.checkPosition(c.x, c.z, { player: "alice", layoutIdx: 1, dayKey: "2026-12-25" });
    assert.equal(again.filter((r) => r.id === c.id).length, 0);
  }

  // 3) Follow animal tracks trail via checkPosition (layout 2)
  const tracks = TravelStunts.getAnimalTracks(2);
  let tracksCompleted = false;
  for (const wp of tracks.waypoints) {
    const res = TravelStunts.checkPosition(wp.x, wp.z, { player: "alice", layoutIdx: 2, dayKey: "2026-12-25" });
    if (res.some((r) => r.id === "animal_tracks")) tracksCompleted = true;
  }
  assert.equal(tracksCompleted, true, "following all animal track waypoints completes animal_tracks");

  // 4) Discover daily golden snowflake via checkPosition (layout 0)
  const flake = TravelStunts.getDailyGoldenSnowflake("2026-12-25", 0);
  const flakeRes = TravelStunts.checkPosition(flake.x, flake.z, { player: "alice", layoutIdx: 0, dayKey: "2026-12-25" });
  assert.ok(flakeRes.some((r) => r.id === "golden_snowflake"));

  // All 12 completed!
  const progAlice = TravelStunts.getProgress("alice", 0);
  assert.equal(progAlice.completedCount, 12);
  assert.equal(progAlice.total, 12);
  assert.equal(progAlice.allComplete, true);
  assert.equal(progAlice.percent, 100);
  assert.deepEqual({ ...progAlice.byCategory }, { ramp: 6, corner: 4, tracks: 1, snowflake: 1 });

  // Player isolation: "bob" starts fresh at 0/12
  const progBob = TravelStunts.getProgress("bob", 0);
  assert.equal(progBob.completedCount, 0);
  assert.equal(progBob.allComplete, false);

  // Persisted across reload in localStorage
  const reloaded = loadEnv({ storage: sharedStorage });
  const progReloaded = reloaded.TravelStunts.getProgress("alice", 2);
  assert.equal(progReloaded.completedCount, 12);
  assert.equal(progReloaded.allComplete, true);

  // Re-completing after reload stays idempotent
  const dup = reloaded.TravelStunts.complete("golden_snowflake", "alice");
  assert.equal(dup.alreadyCompleted, true);
  assert.equal(dup.newlyCompleted, false);
  assert.equal(dup.completedCount, 12);

  // SD.save was NEVER mutated
  assert.deepEqual(SD.save, saveSnapshot);
});
