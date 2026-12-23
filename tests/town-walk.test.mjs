/* Tapped walks in the real town: from every destination to every other the child gets there, and is never pushed back
   out of a closed cell on the way (which is what a path that clips a corner does). */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame, seededRandom } from "./lib/game.mjs";
import { walk, destinations } from "./lib/walker.mjs";

const { SD } = loadGame();
const Town = SD.Town, T = Town.gridParts, api = Town.test;
T.buildTown();
const places = destinations(Town).map(([name, x, z]) => [name, ...api.nearestFree(x, z)]);

// walking pace, a slow Chromebook's long frames, and the fastest mount
for (const [speed, dt] of [[5, 1 / 60], [5, 0.1], [21.5, 1 / 30]]) {
  test(`every pair of destinations at speed ${speed}, ${Math.round(dt * 1000)} ms a frame`, () => {
    const bad = [];
    for (const a of places) for (const b of places) {
      if (a === b) continue;
      const r = walk(api, [a[1], a[2]], [b[1], b[2]], speed, dt);
      if (!r.arrived || r.pushed) bad.push(`${a[0]} to ${b[0]}: ${r.arrived ? "pushed back" : "stuck"} at ${r.x.toFixed(1)}, ${r.z.toFixed(1)}`);
    }
    assert.ok(places.length >= 17);
    assert.equal(bad.length, 0, `${bad.length} walks, first ${bad.slice(0, 5).join("; ")}`);
  });
}

test("a straight line is clear only when every cell it crosses is open", () => {
  const r = seededRandom(3030);
  const shut = (x, z) => api.blocked(x, z);
  let clear = 0;
  for (let n = 0; n < 4000; n++) {
    const x = -100 + r() * 200, z = -70 + r() * 140, u = x - 12 + r() * 24, v = z - 12 + r() * 24;
    if (!T.los(x, z, u, v)) continue;
    clear++;
    for (let k = 0; k <= 2000; k++) assert.ok(!shut(x + (u - x) * k / 2000, z + (v - z) * k / 2000), `${x},${z} to ${u},${v}`);
  }
  assert.ok(clear > 500);
});

test("a walk that stops getting nearer is noticed after a second, a moving one is not", () => {
  const goal = { x: 10, z: 0 }, w = {};
  for (let x = 0; x < 8; x += 0.5) assert.equal(T.stalled(w, x, 0, goal, 0.1), false);
  let frames = 0;
  while (!T.stalled(w, 8 + (frames % 2) * 0.04, 0, goal, 0.1)) assert.ok(++frames < 20, "never noticed");   // jittering in place
  assert.ok(frames >= 9);
  assert.equal(T.stalled(w, 8, 0, { x: 10, z: 0 }, 0.1), false, "the next point starts afresh");
});
