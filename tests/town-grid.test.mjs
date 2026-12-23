/* The fast walking grid (town.js) closes exactly the cells the old cell-by-cell code closed, for the real town and
   for random obstacle sets, and redoing one area gives the same grid as redoing the whole map. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame, seededRandom } from "./lib/game.mjs";
import { referenceGrid } from "./lib/grid-reference.mjs";

// The quick run tries a few sets; SD_FULL=1 tries them all (nightly, and whenever the grid code changes).
const FULL = !!process.env.SD_FULL, SETS = FULL ? 200 : 10, AREAS = FULL ? 60 : 9;

const { SD } = loadGame();
const Town = SD.Town, T = Town.gridParts;
T.buildTown();   // the real builder, run once: it fills the obstacle lists and builds the grid
const town = { obstacles: T.obstacles.slice(), creek: T.creekObs.slice() };

function load(obstacles, creek) {
  T.obstacles.length = 0; T.obstacles.push(...obstacles);
  T.creekObs.length = 0; T.creekObs.push(...creek);
}
function same(got, want, what) {
  const bad = [];
  for (let n = 0; n < want.length; n++) if (got[n] !== want[n]) bad.push(`(${n % T.NX},${Math.floor(n / T.NX)}) is ${got[n]} not ${want[n]}`);
  assert.equal(got.length, want.length);
  assert.equal(bad.length, 0, `${what}: ${bad.length} cells differ, first ${bad.slice(0, 5).join("; ")}`);
}
/* The map edge never changes, so it is asked for once per cell: calls into the loaded game are slow from here, and
   the old code makes a great many. Plain copies of the lists are quicker to read for the same reason. */
let edge = null;
function inBounds(x, z) {
  if (!edge) {
    edge = new Map();
    for (let j = 0; j < T.NZ; j++) for (let i = 0; i < T.NX; i++) { const u = T.GX0 + (i + 0.5) * T.CELL, v = T.GZ0 + (j + 0.5) * T.CELL; edge.set(u * 1000 + v, T.inBounds(u, v)); }
  }
  return edge.get(x * 1000 + z);
}
/** The game's grids, as they are now, against the old code over the same obstacle lists. */
function matchesOldCode(what) {
  const copy = (list) => Array.from(list, (o) => ({ ...o }));
  const want = referenceGrid({ ...T, start: [T.start[0], T.start[1]], obstacles: copy(T.obstacles), creekObs: copy(T.creekObs), inBounds });
  same(T.grid, want.grid, `${what}, ground`);
  same(T.airGrid, want.airGrid, `${what}, air`);
}
const closed = (g) => g.reduce((a, b) => a + b, 0);

/* Random sets: round and box obstacles, raw ones, creek circles; on and across the map edge, far outside it, on top
   of each other, of size zero, and with edges exactly on cell centres (where "<" against "<=" shows). */
function randomSet(r, most = 90) {
  const x1 = T.GX0 + T.NX * T.CELL, z1 = T.GZ0 + T.NZ * T.CELL;
  const between = (a, b) => a + r() * (b - a);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const place = () => {
    const k = r();
    if (k < 0.55) return [between(T.GX0, x1), between(T.GZ0, z1)];
    if (k < 0.7) return [pick([T.GX0, x1, -112, 112, between(T.GX0, x1)]), pick([T.GZ0, z1, -78, 78])];   // the borders
    if (k < 0.8) return [pick([-1, 1]) * between(115, 300), pick([-1, 1]) * between(80, 200)];            // outside
    if (k < 0.9) return [between(-6, 6), between(-40, -28)];                                              // around the flood's start
    return [Math.round(between(-110, 110)) + 0.5, Math.round(between(-76, 76)) + 0.5];                     // on cell centres
  };
  const size = () => pick([0, 0, 1, 2, between(0, 1), between(0.2, 4), between(3, 14), Math.round(between(1, 6)) - T.PAD]);
  const circle = () => { const [x, z] = place(); return { x, z, r: size(), h: 1 }; };
  const box = () => { const [x, z] = place(); return { x, z, hw: size(), hd: size(), h: 1, raw: r() < 0.3 }; };
  const obstacles = [], n = Math.floor(between(0, most));
  for (let i = 0; i < n; i++) obstacles.push(r() < 0.5 ? circle() : box());
  if (n > 2) obstacles.push({ ...obstacles[0] }, { ...obstacles[1], x: obstacles[1].x + 0.3 });
  // now and then a long wall, so the flood fill has places it cannot reach
  if (r() < 0.4) obstacles.push({ x: between(-60, 60), z: between(-20, 60), hw: between(20, 130), hd: between(0.1, 2), h: 1 });
  if (r() < 0.4) obstacles.push({ x: between(-90, 90), z: between(-60, 60), hw: between(0.1, 2), hd: between(20, 100), h: 1 });
  const creek = [];
  for (let i = Math.floor(between(0, 30)); i > 0; i--) { const c = circle(); creek.push({ x: c.x, z: c.z, r: c.r }); }
  return { obstacles, creek };
}

test("the real town: same blocked cells as the old code", () => {
  load(town.obstacles, town.creek);
  assert.ok(town.obstacles.length > 200 && town.creek.length > 10, "the town was not built");
  T.build();
  matchesOldCode("town");
  assert.ok(closed(T.grid) > closed(T.airGrid), "the creek should stop walkers and not jumpers");
  assert.ok(closed(T.grid) < T.grid.length, "somewhere must be open");
});

test(`${SETS} random obstacle sets: same blocked cells as the old code`, () => {
  const r = seededRandom(1010);
  for (let n = 0; n < SETS; n++) {
    const set = randomSet(r, n % 20 ? 90 : 400);   // mostly small: the old code is slow
    load(set.obstacles, set.creek);
    T.build();
    matchesOldCode(`set ${n}`);
  }
});

/** The grids as they are against a full rebuild of the same lists (which the tests above hold to the old code). */
function matchesFullRebuild(what) {
  const ground = T.grid.slice(), air = T.airGrid.slice();
  T.build();
  same(ground, T.grid, `${what}, ground`);
  same(air, T.airGrid, `${what}, air`);
}

test("redoing one area after adding or removing an obstacle equals a full rebuild", () => {
  const r = seededRandom(2020);
  const outline = (o) => { const ex = o.r ?? o.hw, ez = o.r ?? o.hd; return [o.x - ex, o.z - ez, o.x + ex, o.z + ez]; };
  let changed = 0;
  for (let n = 0; n < AREAS; n++) {
    const set = n % 3 ? randomSet(r) : town;
    const list = r() < 0.2 ? "creek" : "obstacles";
    const extra = randomSet(r);
    const o = list === "creek" ? { x: -20 + r() * 40, z: -30 + r() * 60, r: r() * 8 } : extra.obstacles[0] || { x: 0, z: 0, r: 3, h: 1 };
    const base = { obstacles: set.obstacles.slice(), creek: set.creek.slice() };
    load(base.obstacles, base.creek);
    T.build();
    const before = T.grid.slice();

    (list === "creek" ? T.creekObs : T.obstacles).push(o);
    Town.rebuildGridArea(...outline(o));
    matchesFullRebuild(`set ${n}, after adding`);
    if (T.grid.some((v, i) => v !== before[i])) changed++;

    (list === "creek" ? T.creekObs : T.obstacles).pop();
    const [x0, z0, x1, z1] = outline(o);
    Town.rebuildGridArea(x1, z1, x0, z0);   // corners either way round
    matchesFullRebuild(`set ${n}, after removing`);
    same(T.grid, before, `set ${n}, back where it started`);
  }
  assert.ok(changed > AREAS / 6, `only ${changed} additions changed anything`);
});

test("redoing an area also redoes the cells within the walking margin of it", () => {
  // Something is slipped into a cell just past each side of the rectangle: it shows only if that cell was redone.
  load([], []);
  T.build();
  const cell = (x, z) => Math.floor((z - T.GZ0) / T.CELL) * T.NX + Math.floor((x - T.GX0) / T.CELL);
  for (const [side, x, z, area] of [["west", 9.5, 0.5, [10.2, -2, 14, 2]], ["east", 14.5, 0.5, [10, -2, 13.8, 2]],
    ["north", 12.5, -2.5, [10, -1.8, 14, 2]], ["south", 12.5, 2.5, [10, -2, 14, 1.8]]]) {
    assert.equal(T.grid[cell(x, z)], 0, side);
    T.obstacles.push({ x, z, hw: 0.1, hd: 0.1, h: 1, raw: true });
    Town.rebuildGridArea(...area);
    assert.equal(T.grid[cell(x, z)], 1, `${side}: the margin was not redone`);
  }
  load(town.obstacles, town.creek);
});

test("the flood does not leak from the right edge of the map into the next row", () => {
  // A hand-made map with an open right column (the real map's edge is always closed) and a walled-in pocket at the
  // start of the next row, which only a wrap around the edge could reach.
  const at = (i, j) => j * T.NX + i;
  const start = at(Math.floor((T.start[0] - T.GX0) / T.CELL), Math.floor((T.start[1] - T.GZ0) / T.CELL));
  const map = new Uint8Array(T.NX * T.NZ), row = 5;
  for (const n of [at(1, row), at(0, row - 1), at(0, row + 1)]) map[n] = 1;
  map[at(T.NX - 1, T.NZ - 1)] = 1;   // or a wrapping flood would run off the end of the map and never stop
  assert.equal(map[start], 0);
  T.flood(map);
  assert.equal(map[at(T.NX - 1, row - 1)], 0, "the right column is reachable");
  assert.equal(map[at(0, row)], 1, "the pocket is not");
});

test("a gap closed and opened again reaches far from the rectangle", () => {
  // a wall across the whole map, with one hole: plugging the hole cuts off everything south of it
  const wall = [{ x: -70, z: 10, hw: 62, hd: 1, h: 1 }, { x: 70, z: 10, hw: 62, hd: 1, h: 1 }], plug = { x: 0, z: 10, hw: 8, hd: 1, h: 1 };
  load(wall, []);
  T.build();
  const open = closed(T.grid);
  T.obstacles.push(plug);
  Town.rebuildGridArea(-8, 9, 8, 11);
  matchesFullRebuild("plugged");
  assert.ok(closed(T.grid) > open + 5000);
  T.obstacles.pop();
  Town.rebuildGridArea(-8, 9, 8, 11);
  matchesFullRebuild("open again");
  assert.equal(closed(T.grid), open);
  Town.rebuildGridArea(500, 500, 600, 600);   // wholly off the map: nothing to do
  matchesFullRebuild("off the map");
  load(town.obstacles, town.creek);
});
