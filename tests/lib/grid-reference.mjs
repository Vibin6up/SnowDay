/* The walking grid as town.js built it before F-10: every cell against every obstacle. Slow on purpose and never
   shipped. It is the answer the fast code must give, cell for cell. Keep it in step only when the rule itself
   changes (what counts as inside an obstacle), not to make a failing test pass.
   It uses nothing from outside its own body, so a browser timing run can use its source text too. */
export function referenceGrid(parts) {
  const { CELL, GX0, GZ0, NX, NZ, PAD, obstacles, creekObs, inBounds, start } = parts;
  const grid = new Uint8Array(NX * NZ), airGrid = new Uint8Array(NX * NZ);
  const ci = (x) => Math.floor((x - GX0) / CELL), cj = (z) => Math.floor((z - GZ0) / CELL), cx = (i) => GX0 + (i + 0.5) * CELL, cz = (j) => GZ0 + (j + 0.5) * CELL;
  function floodGrid(buf) {
    const seen = new Uint8Array(NX * NZ), q = [cj(start[1]) * NX + ci(start[0])];
    seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop(), i = c % NX, j = (c - i) / NX;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => {
        const u = i + a, v = j + b, n = v * NX + u;
        if (u >= 0 && v >= 0 && u < NX && v < NZ && !buf[n] && !seen[n]) { seen[n] = 1; q.push(n); }
      });
    }
    for (let n = 0; n < buf.length; n++) if (!seen[n]) buf[n] = 1;
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = cx(i), z = cz(j); let b = !inBounds(x, z);
    for (let k = 0; !b && k < obstacles.length; k++) {
      const o = obstacles[k], p = o.raw ? 0 : PAD;
      b = o.r != null ? Math.hypot(x - o.x, z - o.z) < o.r + p : Math.abs(x - o.x) < o.hw + p && Math.abs(z - o.z) < o.hd + p;
    }
    airGrid[j * NX + i] = b ? 1 : 0;
    if (!b) {
      for (let k = 0; k < creekObs.length; k++) {
        const c = creekObs[k];
        if (Math.hypot(x - c.x, z - c.z) < c.r + PAD) { b = true; break; }
      }
    }
    grid[j * NX + i] = b ? 1 : 0;
  }
  floodGrid(airGrid);
  floodGrid(grid);
  return { grid, airGrid };
}
