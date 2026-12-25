/* Tests for js/net/layouts.js (SD.TownLayouts) and js/net/capsules.js (SD.Capsules).
   CPU/Node only — checks all 3 rotating 10-lot layouts, Santa clearings, empty plot descriptors,
   band-scaled greybox capsules strictly by appearanceGrade (never question grade), 30-tag M-06
   screen-space overlap solver & 1-draw-call atlas leak safety, door-clamped 0.9 u separation,
   and classic IIFE loading via node:vm. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const Layouts = require(path.join(ROOT, "js/net/layouts.js"));
const Capsules = require(path.join(ROOT, "js/net/capsules.js"));

/* Extract real PLACES coordinates from js/core/town.js to verify zero overlap against source truth. */
function readTownPlaces() {
  const src = read("js/core/town.js");
  const start = src.indexOf("const PLACES = {");
  assert.ok(start >= 0, "PLACES block found in js/core/town.js");
  const end = src.indexOf("};", start);
  const block = src.slice(start, end + 2);
  const out = {};
  const re = /^\s*(\w+):\s*\{[^}]*ent:\s*\[([^,\]]+),\s*([^\]]+)\]/gm;
  let m;
  while ((m = re.exec(block))) {
    const id = m[1];
    const x = Number(m[2].trim());
    const z = Number(m[3].trim());
    if (Number.isFinite(x) && Number.isFinite(z)) out[id] = [x, z];
  }
  assert.ok(Object.keys(out).length >= 11, "parsed all town PLACES");
  return out;
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function satAxes(poly) {
  const axes = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const len = Math.hypot(ex, ez) || 1;
    axes.push([-ez / len, ex / len]);
  }
  return axes;
}

function projectPoly(poly, ax, az) {
  let lo = Infinity, hi = -Infinity;
  for (const [x, z] of poly) {
    const v = x * ax + z * az;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

function polysOverlap(a, b) {
  for (const [ax, az] of satAxes(a).concat(satAxes(b))) {
    const [a0, a1] = projectPoly(a, ax, az);
    const [b0, b1] = projectPoly(b, ax, az);
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}

function makeMockThree() {
  const stats = {
    texturesCreated: 0, texturesDisposed: 0,
    geosCreated: 0, geosDisposed: 0,
    matsCreated: 0, matsDisposed: 0,
    meshesCreated: 0, meshesDisposed: 0
  };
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
      this.userData = {};
    }
    add(c) { c.parent = this; this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; }
  }
  class Group extends Obj3D {}
  class BaseGeo {
    constructor(kind, ...args) { this.kind = kind; this.args = args; this.attributes = {}; this.disposed = false; stats.geosCreated++; }
    setAttribute(name, attr) { this.attributes[name] = attr; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.geosDisposed++; } }
  }
  class BaseMat {
    constructor(opts) { this.opts = opts || {}; this.uniforms = this.opts.uniforms || null; this.disposed = false; stats.matsCreated++; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.matsDisposed++; } }
  }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.disposed = false; stats.meshesCreated++; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.meshesDisposed++; } }
  }
  class InstancedMesh extends Mesh {
    constructor(geo, mat, max) { super(geo, mat); this.isInstancedMesh = true; this.count = 0; this.max = max; }
  }
  class InstancedBufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
  }
  class CanvasTexture {
    constructor(canvas) { this.canvas = canvas; this.needsUpdate = false; this.disposed = false; stats.texturesCreated++; }
    dispose() { if (!this.disposed) { this.disposed = true; stats.texturesDisposed++; } }
  }
  return {
    stats,
    LinearFilter: 1,
    Group,
    Mesh,
    InstancedMesh,
    InstancedBufferAttribute,
    CanvasTexture,
    CapsuleGeometry: class extends BaseGeo { constructor(r, l) { super("capsule", r, l); } },
    CylinderGeometry: class extends BaseGeo { constructor(...a) { super("cyl", ...a); } },
    BoxGeometry: class extends BaseGeo { constructor(...a) { super("box", ...a); } },
    TorusGeometry: class extends BaseGeo { constructor(...a) { super("torus", ...a); } },
    CircleGeometry: class extends BaseGeo { constructor(...a) { super("circle", ...a); } },
    PlaneGeometry: class extends BaseGeo { constructor(...a) { super("plane", ...a); } },
    MeshLambertMaterial: class extends BaseMat {},
    ShaderMaterial: class extends BaseMat {}
  };
}

function makeMockCanvas(w, h) {
  const ops = [];
  const ctx = {
    clearRect: (...a) => ops.push(["clearRect", ...a]),
    beginPath: () => ops.push(["beginPath"]),
    moveTo: () => {},
    arcTo: () => {},
    rect: () => {},
    arc: () => {},
    closePath: () => {},
    fill: () => ops.push(["fill"]),
    stroke: () => ops.push(["stroke"]),
    fillRect: () => {},
    fillText: (text, ...rest) => ops.push(["fillText", text, ...rest]),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    textBaseline: ""
  };
  return { width: w, height: h, ops, getContext: () => ctx };
}

test("classic IIFE scripts parse and attach to window.SD in node:vm without ES modules", () => {
  for (const rel of ["js/net/layouts.js", "js/net/capsules.js"]) {
    const src = read(rel);
    assert.ok(!/^\s*(import|export)\s/m.test(src), `${rel} must not use ES module import/export`);
    const win = { SD: {} };
    win.window = win;
    vm.createContext(win);
    vm.runInContext(src, win, { filename: rel });
    if (rel.includes("layouts")) assert.equal(win.SD.TownLayouts.LAYOUTS.length, 3);
    if (rel.includes("capsules")) assert.equal(win.SD.Capsules.BANDS.g45.H, 2.073);
  }
});

test("all 3 layouts are distinct, rotate by seq % 3, and hold 10 uniform 10x5 lots", () => {
  const names = Layouts.LAYOUTS.map((l) => l.name);
  assert.deepEqual(names, ["Maple Crescent", "Pine Loop", "Aurora Lane"]);
  assert.equal(Layouts.getLayout(3).idx, 0);
  assert.equal(Layouts.getLayout(4).idx, 1);
  assert.equal(Layouts.getLayout(-1).idx, 2);

  /* Distinct geometric distributions across the 3 layouts */
  const sig = (l) => l.lots.map((p) => `${p.x},${p.z}`).join("|");
  assert.equal(new Set(Layouts.LAYOUTS.map(sig)).size, 3);

  /* Invalid lotNo rejected cleanly */
  assert.throws(() => Layouts.getLot(0, -1), RangeError);
  assert.throws(() => Layouts.getLot(0, 10), RangeError);
  assert.throws(() => Layouts.getLot(0, 1.5), RangeError);

  const townPlaces = readTownPlaces();

  for (let li = 0; li < 3; li++) {
    const layout = Layouts.getLayout(li);
    assert.equal(layout.lots.length, 10, `${layout.name} lot count`);

    for (let i = 0; i < 10; i++) {
      const lot = layout.lots[i];
      assert.equal(lot.lot_no, i);
      assert.equal(lot.w, 10);
      assert.equal(lot.d, 5);

      /* Footprint corners + front apron + door/ramp/mailbox/ent inside bounds */
      const apron = Layouts.lotApronCorners(li, i);
      const pts = [...Layouts.lotCorners(li, i), ...apron, lot.door, lot.ramp, lot.mailbox, lot.ent];
      for (const [px, pz] of pts) {
        assert.ok(px >= -112 && px <= 112 && pz >= -78 && pz <= 78, `${layout.name} lot ${i} inside rect`);
        assert.ok(Layouts.inBounds(px, pz), `${layout.name} lot ${i} inside rounded town bounds + hill clear (${px},${pz})`);
      }

      /* Front door, ramp, and mailbox unobstructed relative to each other */
      assert.ok(Math.hypot(lot.mailbox[0] - lot.door[0], lot.mailbox[1] - lot.door[1]) >= 2.0, "mailbox clear of door");
      assert.ok(Math.hypot(lot.mailbox[0] - lot.ramp[0], lot.mailbox[1] - lot.ramp[1]) >= 2.0, "mailbox clear of ramp");

      /* Zero overlap with real town.js PLACES */
      for (const [placeId, [ex, ez]] of Object.entries(townPlaces)) {
        for (const [px, pz] of pts) {
          assert.ok(
            Math.hypot(px - ex, pz - ez) >= 6.0,
            `${layout.name} lot ${i} clear of PLACES.${placeId}`
          );
        }
      }

      /* Zero overlap with village landmark keepout zones & creek */
      for (const excl of Layouts.EXCLUSIONS) {
        for (const [px, pz] of pts) {
          if (excl.kind === "circle") {
            assert.ok(Math.hypot(px - excl.x, pz - excl.z) >= excl.r, `${layout.name} lot ${i} clear of ${excl.name}`);
          } else {
            const inside = px >= excl.x0 && px <= excl.x1 && pz >= excl.z0 && pz <= excl.z1;
            assert.ok(!inside, `${layout.name} lot ${i} clear of ${excl.name}`);
          }
        }
      }
      for (let k = 0; k < Layouts.CREEK_PTS.length - 1; k++) {
        const a = Layouts.CREEK_PTS[k], b = Layouts.CREEK_PTS[k + 1];
        for (const [px, pz] of pts) {
          assert.ok(segDist(px, pz, a[0], a[1], b[0], b[1]) >= 4.0, `${layout.name} lot ${i} clear of creek`);
        }
      }

      /* Pitch >= 16.5 m and zero OBB overlap against every other lot */
      for (let j = i + 1; j < 10; j++) {
        const other = layout.lots[j];
        const pitch = Math.hypot(lot.x - other.x, lot.z - other.z);
        assert.ok(pitch >= 16.5, `${layout.name} pitch ${i}-${j} = ${pitch.toFixed(2)} >= 16.5`);
        assert.ok(!polysOverlap(apron, Layouts.lotApronCorners(li, j)), `${layout.name} lots ${i}&${j} aprons do not overlap`);
      }
    }
  }
});

test("lotWorld, santaClearings (3 per layout, D77), and emptyPlot descriptors", () => {
  const townPlaces = readTownPlaces();
  for (let li = 0; li < 3; li++) {
    const lot = Layouts.getLot(li, 0);
    const origin = Layouts.lotWorld(li, 0, 0, 0);
    assert.ok(Math.hypot(origin[0] - lot.x, origin[1] - lot.z) < 1e-6);
    const door = Layouts.lotWorld(li, 0, Layouts.LOCAL.door.lx, Layouts.LOCAL.door.lz);
    assert.ok(Math.hypot(door[0] - lot.door[0], door[1] - lot.door[1]) < 0.02);

    const clearings = Layouts.santaClearings(li);
    assert.equal(clearings.length, 3, `layout ${li} has 3 Santa clearings`);
    for (let i = 0; i < clearings.length; i++) {
      const c = clearings[i];
      for (let a = 0; a < 8; a++) {
        const px = c.x + Math.cos(a * Math.PI / 4) * c.r;
        const pz = c.z + Math.sin(a * Math.PI / 4) * c.r;
        assert.ok(Layouts.inBounds(px, pz), `clearing ${c.id} in bounds`);
      }
      for (const [placeId, [ex, ez]] of Object.entries(townPlaces)) {
        assert.ok(Math.hypot(c.x - ex, c.z - ez) >= c.r + 3, `clearing ${c.id} clear of ${placeId}`);
      }
      for (const l of Layouts.getLayout(li).lots) {
        assert.ok(Math.hypot(c.x - l.x, c.z - l.z) >= c.r + 7.5, `clearing ${c.id} clear of lot ${l.lot_no}`);
      }
      for (let j = i + 1; j < clearings.length; j++) {
        assert.ok(Math.hypot(c.x - clearings[j].x, c.z - clearings[j].z) >= c.r + clearings[j].r + 5);
      }
    }

    const plot = Layouts.emptyPlot(li, 4);
    assert.equal(plot.kind, "empty_fenced_plot");
    assert.equal(plot.instanced, true);
    assert.equal(plot.label, "This lot is free!");
    assert.equal(plot.segments.length, 5);
    assert.equal(plot.worldSegments.length, 5);
    assert.equal(plot.corners.length, 4);
    assert.ok(Layouts.allEntrances(li).length >= Object.keys(Layouts.PLACES).length + 20);
  }
});

test("capsules size strictly by appearanceGrade (never question grade), teacher scarf & seated variant", () => {
  const k1 = Capsules.capsuleSpec({ appearanceGrade: 1, questionGrade: 5, mathLevel: 5, grade: 5 });
  assert.equal(k1.band, "k1");
  assert.equal(k1.H, 1.55);
  assert.equal(k1.R, 0.30);
  assert.equal(k1.shaft, 0.95);
  assert.equal(k1.pivotY, 0);
  assert.equal(k1.facing, "+Z");
  assert.ok(k1.visor.z > 0);
  assert.equal(k1.scarf, false);

  const gK = Capsules.capsuleSpec({ appearance_grade: "K", question_grade: 4 });
  assert.equal(gK.band, "k1");

  const g23 = Capsules.capsuleSpec({ appearanceGrade: 3, questionGrade: 1, level: 5 });
  assert.equal(g23.band, "g23");
  assert.equal(g23.H, 1.80);
  assert.equal(g23.R, 0.34);
  assert.equal(g23.shaft, 1.12);

  /* Missing appearanceGrade must never read questionGrade or plain grade */
  const hidden = Capsules.capsuleSpec({ questionGrade: 5, question_grade: 5, grade: 5, level: 1 });
  assert.equal(hidden.band, "g23");

  const g45 = Capsules.capsuleSpec({ appearanceGrade: 5, questionGrade: 1 });
  assert.equal(g45.band, "g45");
  assert.equal(g45.H, 2.073);
  assert.equal(g45.R, 0.38);
  assert.equal(g45.shaft, 1.313);

  const teacher = Capsules.capsuleSpec({ role: "staff", vis: 0, appearanceGrade: 1 });
  assert.equal(teacher.visible, true);
  assert.equal(teacher.band, "teacher");
  assert.equal(teacher.H, 2.32);
  assert.equal(teacher.R, 0.40);
  assert.equal(teacher.shaft, 1.52);
  assert.equal(teacher.scarf, true);
  assert.equal(teacher.scarfColor, 0xffcf4a);
  assert.equal(teacher.appleTag, true);

  const ghost = Capsules.capsuleSpec({ role: "staff", vis: 1 });
  assert.equal(ghost.visible, false);

  const seated = Capsules.capsuleSpec({ appearanceGrade: 4, mobilityAid: true });
  assert.equal(seated.seated, true);
  assert.equal(seated.mobilityAid, true);
  assert.equal(seated.R, 0.38);
  assert.equal(seated.pivotY, 0);
  assert.ok(seated.renderH < seated.H);
  assert.ok(seated.wheelR > 0 && seated.wheelR <= seated.R);

  /* Mock THREE mesh build + transform + clean dispose */
  const T3 = makeMockThree();
  assert.equal(Capsules.createCapsuleMesh(T3, { role: "staff", vis: 1 }), null);
  const parent = new T3.Group();
  const h = Capsules.createCapsuleMesh(T3, { role: "staff", vis: 0, seated: true, mobilityAid: true }, { color: 0x336699 });
  parent.add(h.root);
  Capsules.updateCapsuleTransform(h, 12, 0.5, -34, 1.2, 5.0, 0.25, 2.0);
  assert.equal(h.root.position.x, 12);
  assert.equal(h.root.rotation.y, 1.2);
  h.dispose();
  assert.equal(parent.children.length, 0);
  assert.equal(T3.stats.geosDisposed, T3.stats.geosCreated);
  assert.equal(T3.stats.matsDisposed, T3.stats.matsCreated);
});

test("M-06 overlap solver with 30 tags respects tier caps, 25 m range, 1-2 row shift, dot fallback & 1.3x scale", () => {
  const tags30 = [];
  for (let i = 0; i < 30; i++) {
    tags30.push({
      id: `kid-${String(i).padStart(2, "0")}`,
      name: `Pal${i}`,
      sx: 640 + (i % 3) * 18,
      sy: 360,
      dist: 4 + i * 0.5,
      color: 0x3f8fe0,
      isTeacher: i === 29 /* farthest within 25 m; teacher must still get priority */
    });
  }

  for (const [tier, cap] of [["low", 6], ["mid", 8], ["high", 10]]) {
    const res = Capsules.solveTagLayout(tags30, { tier, viewportW: 1280, viewportH: 720 });
    assert.equal(res.count, 30);
    assert.ok(res.pillCount <= cap, `${tier}: pillCount ${res.pillCount} <= ${cap}`);
    assert.equal(res.pillCount + res.dotCount, 30);

    const pills = res.results.slice(0, res.count).filter((r) => r.mode === "pill");
    const dots = res.results.slice(0, res.count).filter((r) => r.mode === "dot");
    assert.ok(dots.length >= 30 - cap, `${tier}: overflow becomes colored dots`);

    /* Visible teacher tag prioritized first */
    assert.equal(res.results[0].isTeacher, true);

    /* Every placed pill sits in row 0, 1, or 2 and zero pills overlap each other */
    for (let i = 0; i < pills.length; i++) {
      const a = pills[i];
      assert.ok(a.row >= 0 && a.row <= 2);
      if (a.row > 0) assert.ok(a.y < a.sy, "moved up in screen space");
      for (let j = i + 1; j < pills.length; j++) {
        const b = pills[j];
        const hit =
          a.x - a.w * 0.5 < b.x + b.w * 0.5 &&
          a.x + a.w * 0.5 > b.x - b.w * 0.5 &&
          a.y - a.h * 0.5 < b.y + b.h * 0.5 &&
          a.y + a.h * 0.5 > b.y - b.h * 0.5;
        assert.ok(!hit, `${tier}: pills ${a.id} and ${b.id} must not overlap`);
      }
    }
  }

  /* 25 m range culling */
  const ranged = Capsules.solveTagLayout([
    { id: "in", name: "In", sx: 200, sy: 200, dist: 24.9 },
    { id: "edge", name: "Edge", sx: 400, sy: 200, dist: 25.0 },
    { id: "out", name: "Out", sx: 600, sy: 200, dist: 25.1 }
  ], { tier: "high" });
  assert.equal(ranged.count, 2);
  assert.equal(ranged.skippedCount, 1);

  /* 1.3x large-print and high-contrast scaling */
  const normal = Capsules.solveTagLayout([{ id: "a", name: "Mia", sx: 300, sy: 300, dist: 5 }], { tier: "mid" });
  const large = Capsules.solveTagLayout([{ id: "a", name: "Mia", sx: 300, sy: 300, dist: 5 }], { tier: "mid", largePrint: true });
  const hc = Capsules.solveTagLayout([{ id: "a", name: "Mia", sx: 300, sy: 300, dist: 5 }], { tier: "mid", highContrast: true });
  assert.ok(Math.abs(large.results[0].w / normal.results[0].w - 1.3) < 1e-6);
  assert.ok(Math.abs(hc.results[0].h / normal.results[0].h - 1.3) < 1e-6);

  /* 100 ms throttle */
  const solver = Capsules.createTagSolver({ tier: "mid" });
  assert.equal(solver.step(0.016, tags30).solved, true);
  assert.equal(solver.step(0.04, tags30).solved, false);
  assert.equal(solver.step(0.04, tags30).solved, false);
  assert.equal(solver.step(0.03, tags30).solved, true);
  assert.equal(solver.solveCount(), 2);
});

test("1-draw-call instanced name-tag atlas reuses slots and disposes with zero texture leaks", () => {
  const T3 = makeMockThree();
  const parent = new T3.Group();
  const canvases = [];
  const createCanvas = (w, h) => { const c = makeMockCanvas(w, h); canvases.push(c); return c; };

  for (let cycle = 0; cycle < 5; cycle++) {
    const atlas = Capsules.createNameTagAtlas(T3, { parent, tier: "high", createCanvas });
    for (let i = 0; i < 12; i++) {
      atlas.setTag(`p${i}`, `Kid${i}`, { isTeacher: i === 0, color: 0x3f8fe0 });
    }
    const items = [];
    for (let i = 0; i < 12; i++) {
      items.push({ id: `p${i}`, name: `Kid${i}`, x: i, y: 2, z: -5, sx: 640, sy: 360, dist: 5 + i * 0.4, isTeacher: i === 0 });
    }
    const active = atlas.update(0.1, items, null, 1280, 720);
    assert.equal(active, 12);
    assert.equal(atlas.stats().drawCalls, 1);
    assert.equal(atlas.mesh.isInstancedMesh, true);
    assert.equal(atlas.stats().texturesAllocated, 1);

    /* Remove & re-add reuses slots on the same single texture */
    atlas.removeTag("p5");
    atlas.setTag("p99", "NewPal", { color: 0xff8a3d });
    assert.equal(atlas.stats().usedSlots, 12);

    atlas.dispose();
    atlas.dispose(); /* idempotent */
    assert.equal(atlas.stats().texturesAllocated, 0);
    assert.equal(parent.children.length, 0);
  }

  assert.equal(T3.stats.texturesCreated, 5);
  assert.equal(T3.stats.texturesDisposed, 5);
  assert.equal(T3.stats.geosDisposed, T3.stats.geosCreated);
  assert.equal(T3.stats.matsDisposed, T3.stats.matsCreated);
  assert.equal(T3.stats.meshesDisposed, T3.stats.meshesCreated);
  for (const cv of canvases) {
    assert.equal(cv.width, 0);
    assert.equal(cv.height, 0);
  }
});

test("10 Hz 0.9 u visual separation solver clamps to exact 0 within 3.0 m of any door/entrance", () => {
  const doors = Layouts.allEntrances(0);
  const door0 = doors[0];

  assert.equal(Capsules.doorClampFactor(door0[0], door0[1], doors), 0);
  assert.equal(Capsules.doorClampFactor(door0[0] + 2.99, door0[1], doors), 0);
  assert.equal(Capsules.doorClampFactor(door0[0] + 3.0, door0[1], doors), 0);
  const mid = Capsules.doorClampFactor(door0[0] + 3.75, door0[1], doors);
  assert.ok(mid > 0 && mid < 1, `smooth ramp inside 3.0..4.5 m, got ${mid}`);
  assert.equal(Capsules.doorClampFactor(door0[0] + 4.5, door0[1], doors), 1);

  /* Entities overlapping right next to a doorway get exact 0 separation */
  const atDoor = [
    { id: "a", x: door0[0] + 0.2, z: door0[1], ox: 0.4, oz: -0.3 },
    { id: "b", x: door0[0] + 0.3, z: door0[1], ox: -0.4, oz: 0.3 }
  ];
  Capsules.solveSeparation(atDoor, doors, null);
  assert.equal(atDoor[0].ox, 0);
  assert.equal(atDoor[0].oz, 0);
  assert.equal(atDoor[1].ox, 0);
  assert.equal(atDoor[1].oz, 0);

  /* Open-area separation pushes apart within 0.9 u and leaves >= 0.9 u untouched */
  const open = [
    { id: "a", x: 10, z: -20, ox: 0, oz: 0 },
    { id: "b", x: 10.4, z: -20, ox: 0, oz: 0 },
    { id: "c", x: 15, z: -20, ox: 0, oz: 0 }
  ];
  const sep = Capsules.createSeparationSolver();
  assert.equal(sep.step(0.05, open, [[0, 0]], null), false);
  assert.equal(sep.step(0.05, open, [[0, 0]], null), true);
  assert.ok(open[0].ox < 0, "a nudged left");
  assert.ok(open[1].ox > 0, "b nudged right");
  assert.equal(open[2].ox, 0, "far entity untouched");
  assert.equal(open[2].oz, 0);

  /* Exact same position breaks symmetry without NaN */
  const stacked = [
    { id: "x", x: 20, z: -20, ox: 0, oz: 0 },
    { id: "y", x: 20, z: -20, ox: 0, oz: 0 }
  ];
  Capsules.solveSeparation(stacked, [[0, 0]], null);
  assert.ok(Number.isFinite(stacked[0].ox) && Number.isFinite(stacked[0].oz));
  assert.ok(Math.hypot(stacked[0].ox, stacked[0].oz) > 0);
});
