/* Tests for js/core/closet_stage.js (SD.ClosetStage turntable controller). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const file = new URL("../js/core/closet_stage.js", import.meta.url);
const source = fs.readFileSync(file, "utf8");

function loadClosetStage(sdExtras = {}) {
  const window = { SD: { ...sdExtras } };
  vm.runInNewContext(source, { window, Math, Number, Object, Array, parseInt });
  return { SD: window.SD, CS: window.SD.ClosetStage };
}

function makeMockObject3D(y = 0) {
  return {
    position: { x: 0, y, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: {
      x: 1, y: 1, z: 1,
      set(sx, sy, sz) { this.x = sx; this.y = sy; this.z = sz; }
    }
  };
}

function makeMockThree() {
  const created = { geometries: [], materials: [], lights: [], nodes: [] };
  class Group {
    constructor() { this.children = []; this.name = ""; }
    add(c) { this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); }
  }
  class DirectionalLight {
    constructor(hex, intensity) {
      this.hex = hex; this.intensity = intensity; this.castShadow = false; this.disposed = false;
      this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.target = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
      this.shadow = {
        mapSize: { set(w, h) { this.w = w; this.h = h; } },
        map: { disposed: false, dispose() { this.disposed = true; } }
      };
      created.lights.push(this);
    }
    dispose() { this.disposed = true; }
  }
  class HemisphereLight {
    constructor(sky, ground, intensity) {
      this.sky = sky; this.ground = ground; this.intensity = intensity; this.disposed = false;
      created.lights.push(this);
    }
    dispose() { this.disposed = true; }
  }
  class CylinderGeometry {
    constructor() { this.disposed = false; created.geometries.push(this); }
    dispose() { this.disposed = true; }
  }
  class RingGeometry {
    constructor() { this.disposed = false; created.geometries.push(this); }
    dispose() { this.disposed = true; }
  }
  class MeshLambertMaterial {
    constructor(opts) { this.color = opts.color; this.disposed = false; created.materials.push(this); }
    dispose() { this.disposed = true; }
  }
  class Mesh {
    constructor(geo, mat) {
      this.geo = geo; this.mat = mat;
      this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      created.nodes.push(this);
    }
  }
  const scene = new Group();
  return {
    scene,
    created,
    THREE: { Group, DirectionalLight, HemisphereLight, CylinderGeometry, RingGeometry, MeshLambertMaterial, Mesh }
  };
}

test("drag-to-spin applies inertia decay, clamps extreme jumps/velocity, and avoids jump on drag start", () => {
  const { CS } = loadClosetStage();
  const obj = makeMockObject3D(0.5);
  const stage = CS.create({ target: { group: obj }, idleSwayEnabled: true });

  // Advance past idleDelay so idle sway is visibly non-zero.
  for (let i = 0; i < 180; i++) stage.update(1 / 60);
  const yawBeforeDrag = stage.getState().yaw;
  assert.ok(Math.abs(stage.getState().swayOffset) > 0.005, "expected active idle sway");

  // Starting a drag mid-sway folds swayOffset cleanly into baseYaw with zero discontinuity.
  stage.beginDrag(100);
  assert.equal(stage.getState().swayOffset, 0);
  assert.ok(Math.abs(stage.getState().yaw - yawBeforeDrag) < 1e-12, "drag start must not jump yaw");

  // Huge pointer delta is clamped to maxDragStep and velocity is clamped to maxAngularVelocity.
  stage.moveDrag(100000, 1 / 60);
  assert.ok(Math.abs(stage.getState().angularVelocity) <= CS.DEFAULTS.maxAngularVelocity + 1e-9);
  stage.endDrag();

  const v0 = Math.abs(stage.getState().angularVelocity);
  assert.ok(v0 > 0);
  stage.update(0.1);
  const v1 = Math.abs(stage.getState().angularVelocity);
  assert.ok(v1 < v0 && v1 > 0, "inertia should decay smoothly");

  // Run long enough for inertia to settle cleanly to exact zero.
  for (let i = 0; i < 300; i++) stage.update(1 / 30);
  assert.equal(stage.getState().angularVelocity, 0);
});

test("arrow-key rotation steps cleanly and works with both SD.Kid and SD.Kit shapes", () => {
  const { CS } = loadClosetStage();
  const kidObj = makeMockObject3D();
  const kitObj = makeMockObject3D();
  const stage = CS.create({ target: { root: kidObj } });

  let prevented = false;
  const handledRight = stage.handleKeyDown({ key: "ArrowRight", preventDefault() { prevented = true; } });
  assert.equal(handledRight, true);
  assert.equal(prevented, true);
  assert.ok(Math.abs(kidObj.rotation.y - CS.DEFAULTS.keyStep) < 1e-9);

  stage.setTarget({ rig: kitObj });
  stage.handleKeyDown({ key: "ArrowLeft", shiftKey: true });
  assert.ok(Math.abs(kitObj.rotation.y - (CS.DEFAULTS.keyStep - CS.DEFAULTS.keyShiftStep)) < 1e-9);

  assert.equal(stage.handleKeyDown({ key: "Space" }), false);
});

test("snap-to-front takes shortest arc and converges cleanly without overshoot", () => {
  const { CS } = loadClosetStage();
  const stage = CS.create({ frontYaw: 0 });
  stage.rotateStep(1, Math.PI * 1.85); // wrapped to -0.15 * PI
  const startYaw = stage.getState().yaw;
  assert.ok(startYaw < 0, "expected wrapped negative angle near front");

  stage.snapToFront();
  assert.equal(stage.getState().snapping, true);

  let prevAbs = Math.abs(stage.getState().yaw);
  for (let i = 0; i < 120; i++) {
    const st = stage.update(1 / 60);
    assert.ok(Math.abs(st.yaw) <= prevAbs + 1e-9, "must converge monotonically without overshoot");
    prevAbs = Math.abs(st.yaw);
  }
  assert.equal(stage.getState().snapping, false);
  assert.equal(stage.getState().yaw, 0);

  stage.rotateStep(1, 1.2);
  stage.snapToFront({ instant: true });
  assert.equal(stage.getState().yaw, 0);
});

test("try-on reaction pulse produces volume-preserving squash-stretch bounce and converges", () => {
  const { CS } = loadClosetStage();
  const reacts = [];
  const obj = makeMockObject3D(1.0);
  const kid = { group: obj, react(type) { reacts.push(type); } };
  const stage = CS.create({ target: kid });

  stage.triggerTryOn("pet");
  assert.deepEqual(reacts, ["cheer"]);

  let sawBounce = false;
  let sawStretch = false;
  for (let i = 0; i < 30; i++) {
    const st = stage.update(1 / 60);
    if (st.bounceY > 0.02) sawBounce = true;
    if (Math.abs(st.scaleY - 1) > 0.02) sawStretch = true;
    const vol = st.scaleX * st.scaleY * st.scaleZ;
    assert.ok(Math.abs(vol - 1) < 1e-6, "squash-stretch must preserve volume");
    assert.ok(obj.position.y >= 1.0 - 1e-9, "bounce offsets from target baseY");
  }
  assert.ok(sawBounce && sawStretch, "expected playful bounce and squash-stretch");

  for (let i = 0; i < 240; i++) stage.update(1 / 60);
  const rest = stage.getState();
  assert.equal(rest.bounceY, 0);
  assert.equal(rest.scaleX, 1);
  assert.equal(rest.scaleY, 1);
  assert.equal(rest.scaleZ, 1);
  assert.equal(rest.tiltZ, 0);
  assert.equal(rest.pulseEnergy, 0);
});

test("update(dt) allocates zero state objects across sustained frames", () => {
  const { CS } = loadClosetStage();
  const obj = makeMockObject3D();
  const stage = CS.create({ target: obj });
  stage.triggerTryOn("ride");

  const ref = stage.update(1 / 60);
  for (let i = 0; i < 10000; i++) {
    const cur = stage.update(1 / 60);
    assert.strictEqual(cur, ref);
  }
  // Ensure even after a giant dt spike, state stays finite and clamped.
  stage.triggerTryOn("coat");
  const spiked = stage.update(999);
  assert.strictEqual(spiked, ref);
  assert.ok(Number.isFinite(spiked.yaw) && Number.isFinite(spiked.bounceY) && Number.isFinite(spiked.scaleY));
});

test("warm 3-point lighting rig keeps snow white below blowout and clamps overrides", () => {
  const { CS } = loadClosetStage();
  const rig = CS.LIGHT_RIG;
  assert.ok(rig.key && rig.fill && rig.rim && rig.groundBounce);
  assert.equal(rig.exposure.webgl1Safe, true);

  const wb = CS.computeWhiteBalance(rig);
  assert.equal(wb.blowoutRisk, false);
  assert.ok(wb.frontWhite < 0.98 && wb.topWhite < 1.0);
  assert.ok(wb.rimBack > 0.25, "expected distinct warm rim silhouette separation");

  const extreme = CS.createLightRig({
    key: { intensity: 99, castShadow: true },
    fill: { intensity: 99, castShadow: true },
    rim: { intensity: 99 },
    groundBounce: { intensity: 99 }
  });
  assert.equal(extreme.key.intensity, rig.key.maxIntensity);
  assert.equal(extreme.fill.intensity, rig.fill.maxIntensity);
  assert.equal(extreme.fill.castShadow, false);
  assert.equal(extreme.rim.intensity, rig.rim.maxIntensity);
  assert.equal(extreme.groundBounce.intensity, rig.groundBounce.maxIntensity);
});

test("sparkle hook delegates to WinterVFX/Juice when present and no-ops cleanly otherwise", () => {
  const noVfx = loadClosetStage();
  const s0 = noVfx.CS.create();
  const r0 = s0.triggerSparkle("purchase");
  assert.equal(r0.fired, false);
  assert.equal(r0.via, null);

  const calls = [];
  const withVfx = loadClosetStage({
    WinterVFX: { burst(payload) { calls.push({ from: "WinterVFX", count: payload.count, kind: payload.kind }); } }
  });
  const s1 = withVfx.CS.create();
  assert.equal(s1.triggerSparkle("purchase").via, "WinterVFX");
  assert.equal(calls[0].count, 26);

  const withJuice = loadClosetStage({
    Juice: { sparkle(payload) { calls.push({ from: "Juice", count: payload.count, kind: payload.kind }); } }
  });
  const s2 = withJuice.CS.create();
  assert.equal(s2.triggerSparkle("equip").via, "Juice");
  assert.equal(calls[1].count, 14);
});

test("setReduceMotion and setCalm disable sway, bounces, and sparkles while keeping drag/arrow crisp", () => {
  const calls = [];
  const { CS } = loadClosetStage({ WinterVFX: { burst(p) { calls.push(p); } } });
  const stage = CS.create({ target: makeMockObject3D() });

  stage.setReduceMotion(true);
  stage.triggerTryOn("ride", { sparkle: "purchase" });
  for (let i = 0; i < 180; i++) stage.update(1 / 60);
  assert.equal(stage.getState().swayOffset, 0);
  assert.equal(stage.getState().bounceY, 0);
  assert.equal(stage.getState().scaleY, 1);
  assert.equal(calls.length, 0);

  // Drag and arrow rotation still work crisply.
  stage.handleKeyDown({ key: "ArrowRight" });
  assert.ok(Math.abs(stage.getState().yaw - CS.DEFAULTS.keyStep) < 1e-9);
  stage.beginDrag(10);
  stage.moveDrag(50, 1 / 60);
  stage.endDrag();
  assert.ok(stage.getState().yaw > CS.DEFAULTS.keyStep);

  // Confirm calm mode behaves identically.
  stage.setReduceMotion(false);
  stage.setCalm(true);
  stage.triggerTryOn("pet", { sparkle: "equip" });
  assert.equal(stage.getState().bounceY, 0);
  assert.equal(stage.getState().scaleY, 1);
  assert.equal(calls.length, 0);
  assert.equal(stage.triggerSparkle("equip").reason, "reduced");
});

test("dispose detaches listeners, removes scene objects, disposes resources, and is idempotent", () => {
  const { CS } = loadClosetStage();
  const { scene, THREE, created } = makeMockThree();
  const listeners = new Map();
  const el = {
    addEventListener(k, fn) { listeners.set(k, fn); },
    removeEventListener(k, fn) { if (listeners.get(k) === fn) listeners.delete(k); }
  };
  const btnListeners = new Map();
  const btn = {
    addEventListener(k, fn) { btnListeners.set(k, fn); },
    removeEventListener(k, fn) { if (btnListeners.get(k) === fn) btnListeners.delete(k); }
  };

  const stage = CS.create({ target: makeMockObject3D() });
  stage.attachScene(scene, THREE, { plinth: true, shadows: true });
  stage.bindElement(el);
  stage.bindSnapButton(btn);
  assert.equal(scene.children.length, 1);
  assert.ok(listeners.size >= 4);
  assert.equal(btnListeners.size, 1);

  stage.dispose();
  stage.dispose(); // idempotent

  assert.equal(stage.isDisposed(), true);
  assert.equal(scene.children.length, 0);
  assert.equal(listeners.size, 0);
  assert.equal(btnListeners.size, 0);
  assert.ok(created.lights.length === 4 && created.lights.every((l) => l.disposed));
  assert.ok(created.geometries.length === 2 && created.geometries.every((g) => g.disposed));
  assert.ok(created.materials.length === 2 && created.materials.every((m) => m.disposed));
  assert.equal(created.lights[0].shadow.map.disposed, true);

  // Operations after dispose are safe no-ops.
  stage.update(1 / 60);
  stage.triggerTryOn("pet");
  stage.snapToFront();
  assert.equal(stage.handleKeyDown("ArrowRight"), false);
  assert.equal(stage.triggerSparkle("purchase").reason, "disposed");
});
