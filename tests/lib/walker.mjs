/* A child following a tapped path, without a browser: the movement in kid.js (straight at the next point) and the
   rules in town.js's frame loop (take the next point; a child found in a closed cell is put on the nearest open one).
   api is SD.Town.test: findPath, blocked, nearestFree. */
export function walk(api, from, to, speed = 5, dt = 1 / 60) {
  const p = { x: from[0], z: from[1] };
  const path = Array.from(api.findPath(p.x, p.z, to[0], to[1]), (n) => ({ x: n.x, z: n.z }));
  const end = path[path.length - 1];
  let length = 0, at = p;
  for (const n of path) { length += Math.hypot(n.x - at.x, n.z - at.z); at = n; }
  let goal = null, pushed = 0;
  for (let t = 0; t < length / speed + 3; t += dt) {
    if (goal) {
      const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.03) { p.x = goal.x; p.z = goal.z; goal = null; } else { const step = Math.min(d, speed * dt); p.x += dx / d * step; p.z += dz / d * step; }
    }
    if (!goal) {
      const n = path.shift();
      if (n && Math.hypot(n.x - p.x, n.z - p.z) > 0.04) goal = n;
      if (!goal && !path.length) return { arrived: Math.hypot(end.x - p.x, end.z - p.z) < 0.1, pushed, end, x: p.x, z: p.z };
    }
    if (api.blocked(p.x, p.z)) { const f = api.nearestFree(p.x, p.z); p.x = f[0]; p.z = f[1]; pushed++; }
  }
  return { arrived: false, pushed, end, x: p.x, z: p.z };
}

/** Where a child can be sent from: every place in the game, plus the tree, the pond and the four corners. */
export function destinations(Town) {
  const list = Object.entries(Town.PLACES).filter(([id]) => id !== "lodge").map(([id, pl]) => [id, pl.ent[0], pl.ent[1]]);   // lodge and rideshop are one door
  return list.concat([["tree", 4, 4], ["pond", 56, 48], ["north-west", -112, -78], ["north-east", 112, -78], ["south-west", -112, 78], ["south-east", 112, 78]]);
}
