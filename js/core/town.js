/* Snow Day core: the walkable neighborhood (SD.Town). The kid leaves the front door and walks through a small
   winter town to reach the five games. Static scenery is baked into a few merged meshes per map chunk
   (so far-away chunks are culled); everything that moves lives in a small "dyn" group rebuilt on each enter.

   API
     SD.Town.enter(kid, { player, at: placeId | null, intro: bool, onPlay(gameId), onCloset() })
     SD.Town.exit()
     SD.Town.goTo(placeId)            -> Promise<bool>   walk to "home" or a game id ("snowball", "sled", ...)
     SD.Town.PLACES                   { id: { id, name, icon, ent:[x,z], dir:[dx,dz] } }
     SD.Town.addSecret({ id, pos:[x,z], onFind(kid, secret), radius?, repeat?, make?() -> Object3D })
         once per day per player unless repeat:true. Default look: a golden snowflake.
     SD.Town.addInteractive({ id, pos:[x,y,z], stand:[x,z], onUse(kid), icon? })   tap it: the kid walks over, then onUse
     Multiplayer-ready (no networking here; a presence adapter just calls these):
     SD.Town.addRemote(id, look, name) / updateRemote(id, x, z, facing, emote?) / removeRemote(id)
         nearest FULL_MAX remotes are full SD.Kid figures, the rest one-draw-call figures; positions are smoothed.
     SD.Town.stats()                  -> { calls, triangles, remotes, full }
     SD.Town.test                     walkTo(name), teleport(name), fakeRemotes(n), skipIntro(), tap(x, z), state()
   Test switch: window.SD_TOWN_TEST = { noIntro: true } skips the front-door scene. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, A = SD.A, $ = U.$;
  if (!E.ok) return;
  const S = SD.Scenery, Town = {}, T3 = window.THREE;
  const box = (w, h, d) => new T3.BoxGeometry(w, h, d), ball = (r, a, b) => new T3.SphereGeometry(r, a || 8, b || 6),
    dome = (r, a, b) => new T3.SphereGeometry(r, a || 10, b || 5, 0, Math.PI * 2, 0, Math.PI / 2),
    cyl = (r1, r2, h, n) => new T3.CylinderGeometry(r1, r2, h, n || 8), cone = (r, h, n) => new T3.ConeGeometry(r, h, n || 8);
  const SNOW_LO = 0xcfe0f5, SNOW_HI = 0xeef4fc, WOOD = 0x9a6a3e, WOOD_D = 0x6e4627, TRIM = 0xf6f1e7, IRON = 0x34405c, GOLD = 0xffcf4a;
  const snowPart = (g, p, s, r) => ({ g, c: SNOW_LO, c2: SNOW_HI, p, s, r });
  const VM = () => E.vmat({ sparkle: true }), GLOW = () => E.basic(0xffffff, { vertexColors: true });
  let seed = 11; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; const t = seed / 2147483647; return a == null ? t : a + t * (b - a); };

  /* ---------------- Layout (x = east, z = south; the kid's house faces south onto the street) ---------------- */
  const HOME = { x: 0, z: -16 }, HILL = { x: 54, z: -10, R: 21, h: 12 }, POND = { x: 24, z: 24, r: 7 };
  const BOUND = { x0: -46, x1: 40, z0: -24, z1: 32, r: 9 };
  const ACCENT = { snowball: 0x3f8fe0, snowman: 0x8a5cf0, sled: 0xd93a48, fishing: 0x2f8a57, cocoa: 0xff8a3d };
  const n2 = (x, z) => { const d = Math.hypot(x, z) || 1; return [x / d, z / d]; };
  const PLACES = {
    home: { id: "home", name: "My house", icon: "🏠", ent: [0, -6.6], dir: [0, -1] },
    snowball: { id: "snowball", ent: [-14, 9.2], dir: [0, 1], arch: 2.6, sign: [-17.4, 10.6] },
    snowman: { id: "snowman", ent: [-33, -6.4], dir: [0, -1], arch: 2.4, sign: [-29.7, -7.4] },
    sled: { id: "sled", ent: [30.6, -8], dir: [1, 0], arch: 2.9, sign: [33.6, -5.3] },
    fishing: { id: "fishing", ent: [16.6, 16.4], dir: n2(1, 1), arch: 2.5, sign: [14.6, 19.6] },
    cocoa: { id: "cocoa", ent: [12, 6.3], dir: [0, 1], sign: [8.6, 7.6] }
  };
  Town.PLACES = PLACES;
  const GAME_IDS = ["snowball", "snowman", "sled", "fishing", "cocoa"];
  const HOUSES = [   // x, z, rotation, tint hue (null = the kid's own red house)
    [HOME.x, HOME.z, 0, null], [-20, -16, 0, 0.58], [20, -16, 0, 0.115], [33, 13.5, Math.PI, 0.44], [-38, 13.5, Math.PI, 0.76]];
  function hillY(x, z) { const t = 1 - Math.hypot(x - HILL.x, z - HILL.z) / HILL.R; if (t <= 0) return 0; const s = t * t * (3 - 2 * t); return HILL.h * Math.pow(s, 0.8); }
  function inBounds(x, z) {
    const b = BOUND, dx = Math.max(b.x0 + b.r - x, 0, x - (b.x1 - b.r)), dz = Math.max(b.z0 + b.r - z, 0, z - (b.z1 - b.r));
    return Math.hypot(dx, dz) <= b.r && Math.hypot(x - HILL.x, z - HILL.z) > HILL.R - 1.3;
  }

  /* ---------------- Walkable grid + A* ---------------- */
  const CELL = 0.75, GX0 = -50, GZ0 = -30, NX = 128, NZ = 90, PAD = 0.45;
  const grid = new Uint8Array(NX * NZ), obstacles = [], tall = [];
  const ci = (x) => Math.floor((x - GX0) / CELL), cj = (z) => Math.floor((z - GZ0) / CELL), cx = (i) => GX0 + (i + 0.5) * CELL, cz = (j) => GZ0 + (j + 0.5) * CELL;
  const blocked = (x, z) => { const i = ci(x), j = cj(z); return i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i] === 1; };
  /** Obstacles: h = height (for the camera; >= 2.5 hides the kid), raw = don't pad by the kid's width. */
  const ob = {
    box(x, z, hw, hd, h, raw) { const o = { x, z, hw, hd, h: h || 1, raw }; obstacles.push(o); if (o.h >= 2.5) tall.push(o); },
    circ(x, z, r, h) { const o = { x, z, r, h: h || 1 }; obstacles.push(o); if (o.h >= 2.5) tall.push(o); }
  };
  function buildGrid() {
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = cx(i), z = cz(j); let b = !inBounds(x, z);
      for (let k = 0; !b && k < obstacles.length; k++) {
        const o = obstacles[k], p = o.raw ? 0 : PAD;
        b = o.r != null ? Math.hypot(x - o.x, z - o.z) < o.r + p : Math.abs(x - o.x) < o.hw + p && Math.abs(z - o.z) < o.hd + p;
      }
      grid[j * NX + i] = b ? 1 : 0;
    }
    // anything the kid can't reach from the front gate counts as blocked: a path always exists between free cells
    const seen = new Uint8Array(NX * NZ), q = [cj(PLACES.home.ent[1]) * NX + ci(PLACES.home.ent[0])]; seen[q[0]] = 1;
    while (q.length) { const c = q.pop(), i = c % NX, j = (c - i) / NX; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const u = i + a, v = j + b, n = v * NX + u; if (u >= 0 && v >= 0 && u < NX && v < NZ && !grid[n] && !seen[n]) { seen[n] = 1; q.push(n); } }); }
    for (let n = 0; n < grid.length; n++) if (!seen[n]) grid[n] = 1;
  }
  /** Nearest free spot to (x, z): the point itself when free. Returns [x, z]. */
  function nearestFree(x, z) {
    if (!blocked(x, z)) return [x, z];
    const i0 = U.clamp(ci(x), 0, NX - 1), j0 = U.clamp(cj(z), 0, NZ - 1); let best = null, bd = 1e9;
    for (let r = 1; r < 60 && !best; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i]) continue;
      if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
      const d = Math.hypot(cx(i) - x, cz(j) - z); if (d < bd) { bd = d; best = [cx(i), cz(j)]; }
    }
    return best || [PLACES.home.ent[0], PLACES.home.ent[1]];
  }
  function los(ax, az, bx, bz) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25); for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (blocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false; } return true; }
  const gS = new Float32Array(NX * NZ), came = new Int32Array(NX * NZ), closed = new Uint8Array(NX * NZ);
  /** A* on the grid, then straightened by line of sight. Returns [{x, z}, ...] (never empty) from near (x0, z0) to near (x1, z1). */
  function findPath(x0, z0, x1, z1) {
    const a = nearestFree(x0, z0), b = nearestFree(x1, z1);
    if (los(a[0], a[1], b[0], b[1])) return [{ x: b[0], z: b[1] }];
    const s = cj(a[1]) * NX + ci(a[0]), t = cj(b[1]) * NX + ci(b[0]), ti = t % NX, tj = (t - ti) / NX;
    gS.fill(Infinity); closed.fill(0); gS[s] = 0; came[s] = -1;
    const heap = [[0, s]];
    const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; const x = heap[p]; heap[p] = heap[i]; heap[i] = x; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; const x = heap[m]; heap[m] = heap[i]; heap[i] = x; i = m; } } return top; };
    let found = false;
    while (heap.length) {
      const c = pop()[1]; if (closed[c]) continue; closed[c] = 1; if (c === t) { found = true; break; }
      const i = c % NX, j = (c - i) / NX;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue;
        const n = v * NX + u; if (grid[n] || closed[n]) continue;
        if (di && dj && (grid[j * NX + u] || grid[v * NX + i])) continue;   // no cutting corners
        const g = gS[c] + (di && dj ? 1.4142 : 1);
        if (g < gS[n]) { gS[n] = g; came[n] = c; const hx = Math.abs(u - ti), hz = Math.abs(v - tj); push(g + Math.max(hx, hz) + 0.4142 * Math.min(hx, hz), n); }
      }
    }
    if (!found) return [{ x: a[0], z: a[1] }];
    const pts = []; for (let c = t; c !== -1; c = came[c]) { const i = c % NX; pts.push({ x: cx(i), z: cz((c - i) / NX) }); }
    pts.reverse(); pts[0] = { x: a[0], z: a[1] }; pts[pts.length - 1] = { x: b[0], z: b[1] };
    const out = []; let i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !los(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--; out.push(pts[j]); i = j; }
    return out;
  }
  function pathLen(x, z, path) { let d = 0; path.forEach((p) => { d += Math.hypot(p.x - x, p.z - z); x = p.x; z = p.z; }); return d; }

  /* ---------------- Baker: static props -> a few merged meshes per map chunk ---------------- */
  const CHUNK = 30, M4 = new T3.Matrix4(), Mb = new T3.Matrix4(), V3 = new T3.Vector3(), Q4 = new T3.Quaternion(), EU = new T3.Euler(), SC = new T3.Vector3();
  function Baker(keep) {
    const bins = new Map();
    const bin = (mat, x, z, order) => { const k = mat.uuid + "|" + Math.floor(x / CHUNK) + "|" + Math.floor(z / CHUNK); let b = bins.get(k); if (!b) bins.set(k, b = { mat, parts: [], order: order || 0 }); return b.parts; };
    const B = {
      /** Parts (E.merge format, local coords) placed at x, z with rotation ry and scale s. */
      parts(mat, list, x, z, ry, s, y) {
        M4.compose(V3.set(x, y || 0, z), Q4.setFromEuler(EU.set(0, ry || 0, 0)), SC.setScalar(s || 1));
        const out = bin(mat, x, z);
        list.forEach((pt) => {
          const p = pt.p || [0, 0, 0], r = pt.r || [0, 0, 0], sc = pt.s == null ? 1 : pt.s;
          Mb.compose(V3.set(p[0], p[1], p[2]), Q4.setFromEuler(EU.set(r[0], r[1], r[2])), typeof sc === "number" ? SC.setScalar(sc) : SC.set(sc[0], sc[1], sc[2]));
          out.push({ g: pt.g, c: pt.c, c2: pt.c2, ao: pt.ao, f: pt.f, m: M4.clone().multiply(Mb) });
        });
      },
      /** A SD.Scenery object: its shared-material meshes are merged, the rest (signs, smoke, glow sprites) is kept as is. */
      obj(o, x, z, ry, s) {
        if (x != null) { o.position.x = x; o.position.z = z; } if (ry != null) o.rotation.y = ry; if (s) o.scale.multiplyScalar(s);
        o.updateMatrixWorld(true);
        const bx = x == null ? o.position.x : x, bz = z == null ? o.position.z : z, loose = [];
        o.traverse((c) => {
          if (c === o && !c.isMesh) return;
          if (c.isMesh && !c.isInstancedMesh && c.material && !Array.isArray(c.material) && c.material.userData.shared) bin(c.material, bx, bz, c.renderOrder).push({ g: c.geometry, m: c.matrixWorld.clone() });
          else if (c.isMesh || c.isPoints || c.isSprite) loose.push(c);
        });
        loose.forEach((c) => { c.matrixWorld.decompose(c.position, c.quaternion, c.scale); keep.add(c); });
        return o;
      },
      /** Like obj, for an object already in world coordinates: bin all of it at (bx, bz). */
      objAt(o, bx, bz) { o.updateMatrixWorld(true); o.traverse((c) => { if (c.isMesh && c.material.userData.shared) bin(c.material, bx, bz, c.renderOrder).push({ g: c.geometry, m: c.matrixWorld.clone() }); }); return o; },
      flush(into) {
        bins.forEach((b) => { const m = new T3.Mesh(E.merge(b.parts), b.mat); m.renderOrder = b.order; m.geometry.userData.shared = true; m.matrixAutoUpdate = false; into.add(m); });
        bins.clear();
      }
    };
    return B;
  }

  /* ---------------- Building blocks ---------------- */
  /** Small gabled cabin facing +z. o = { w, h, d, lo, hi, roof, door, rise } -> { P, L } part lists. */
  function cabin(o) {
    const W = o.w, H = o.h, D = o.d, F = D / 2, RH = o.rise || W * 0.32, P = [], L = [];
    P.push({ g: box(W, H, D), c: o.lo, c2: o.hi, p: [0, H / 2, 0] });
    const tri = new T3.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
    P.push({ g: new T3.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: o.hi, p: [0, H, -F] });
    const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 0.55;
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [s * (d * ca + n * sa), H + RH - d * sa + n * ca, z];
      P.push({ g: box(len, 0.16, D + 0.7), c: o.roof || 0x5b3a3a, p: at(len / 2 - 0.06, 0.08, 0), r: [0, 0, -s * ang] });
      P.push({ g: box(len + 0.06, 0.26, D + 0.86), c: SNOW_LO, c2: 0xffffff, p: at(len / 2 - 0.08, 0.29, 0), r: [0, 0, -s * ang] });
      for (let i = 0; i < 3; i++) P.push(snowPart(ball(0.4, 7, 5), at(0.5 + i * (len - 0.8) / 2, 0.3, F + 0.4), [1, 0.5, 0.45], [0, 0, -s * ang]));
      P.push(snowPart(dome(1, 9, 3), [s * (W / 2 + 0.2), 0, 0], [0.9, 0.5, D * 0.55]));
    });
    P.push(snowPart(cyl(0.27, 0.27, D + 0.86, 7), [0, H + RH + 0.3, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));
    if (o.door !== false) {
      const dx = o.doorX || 0;
      P.push({ g: box(1.3, 2.15, 0.1), c: TRIM, p: [dx, 1.08, F + 0.02] }, { g: box(1.02, 1.95, 0.14), c: o.door || 0x2a6b59, p: [dx, 1.0, F + 0.04] }, { g: ball(0.07, 6, 5), c: GOLD, p: [dx + 0.36, 1.0, F + 0.14] });
    }
    (o.wins || []).forEach(([x, y, w, h]) => {
      P.push({ g: box(w + 0.26, h + 0.26, 0.1), c: TRIM, p: [x, y, F + 0.02] }, { g: box(0.07, h, 0.18), c: TRIM, p: [x, y, F + 0.02] }, snowPart(ball(0.5, 8, 5), [x, y - h / 2 - 0.1, F + 0.14], [w + 0.4, 0.2, 0.36]));
      L.push({ g: box(w, h, 0.14), c: 0xffa94e, c2: 0xffefb0, p: [x, y, F + 0.02] });
    });
    return { P, L };
  }
  /** Cheap picket fence along x (same colors as S.fence, a third of the triangles). */
  function fenceParts(len) {
    const n = Math.max(2, Math.round(len / 1.3) + 1), P = [];
    for (let i = 0; i < n; i++) { const x = -len / 2 + i * len / (n - 1); P.push({ g: box(0.2, 1.25, 0.2), c: 0x5f3d24, c2: WOOD, p: [x, 0.62, 0] }, snowPart(cone(0.2, 0.2, 4), [x, 1.33, 0], [1, 1, 1], [0, Math.PI / 4, 0]), snowPart(cone(0.42, 0.16, 6), [x, 0.07, 0])); }
    [0.48, 0.95].forEach((y) => P.push({ g: box(len, 0.15, 0.09), c: 0x8d5c36, p: [0, y, 0.02] }, snowPart(box(len - 0.3, 0.07, 0.13), [0, y + 0.1, 0.02])));
    return P;
  }
  /** Background pine for the woods around town: about 100 triangles (S.tree is ~650). */
  function farTree() {
    const P = [{ g: cyl(0.2, 0.28, 1.0, 5), c: 0x5d3822, p: [0, 0.5, 0] }];
    [[1.55, 1.7, 1.35], [1.2, 1.45, 2.3], [0.85, 1.25, 3.15]].forEach(([r, h, y], i) => { P.push({ g: cone(r, h, 7), c: i % 2 ? 0x379068 : 0x3f9c70, c2: 0x1c5540, p: [0, y, 0], r: [0, i * 0.6, 0] }, { g: cone(r * 0.62, h * 0.5, 7), c: 0xd6e6f8, c2: 0xffffff, p: [0, y + h * 0.27, 0], r: [0, i * 0.6, 0] }); });
    return P;
  }
  /** Entrance arch spanning x (walk through along z), in the game's color. */
  function archParts(col) {
    const P = [], L = [], R = 1.9, lights = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff];
    [-1, 1].forEach((s) => P.push({ g: cyl(0.2, 0.25, 3.2, 8), c: WOOD_D, c2: WOOD, p: [s * R, 1.6, 0] }, snowPart(dome(0.5, 8, 3), [s * R, 0, 0], [1, 0.4, 1]), { g: box(0.52, 0.5, 0.52), c: col, p: [s * R, 3.05, 0] }));
    P.push({ g: new T3.TorusGeometry(R, 0.24, 6, 12, Math.PI), c: col, p: [0, 3.2, 0] });
    for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8, x = Math.cos(a) * R, y = 3.2 + Math.sin(a) * R; if (i > 0 && i < 8) P.push(snowPart(ball(0.34, 6, 4), [x * 1.04, y + 0.2 * Math.sin(a), 0], [1.25, 0.5, 0.95], [0, 0, a - Math.PI / 2])); L.push({ g: ball(0.11, 5, 3), c: lights[i % 4], p: [x * 0.87, 3.2 + Math.sin(a) * R * 0.87, 0.2] }); }
    return { P, L };
  }
  function pinTex(icon, col) {
    const t = E.canvasTex(160, 200, (g) => {
      g.fillStyle = "#1d2b4f"; g.beginPath(); g.moveTo(80, 196); g.lineTo(46, 130); g.lineTo(114, 130); g.closePath(); g.fill();
      g.beginPath(); g.arc(80, 80, 76, 0, 7); g.fill();
      const gr = g.createLinearGradient(0, 10, 0, 150); gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, U.hex(col)); g.fillStyle = gr; g.beginPath(); g.arc(80, 80, 66, 0, 7); g.fill();
      g.font = '84px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(icon, 80, 86);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; return t;
  }
  function tagTex(name) {
    const t = E.canvasTex(256, 64, (g) => {
      g.font = '800 34px Sniglet, "Trebuchet MS", sans-serif'; const w = Math.min(236, g.measureText(name).width + 40), x = 128 - w / 2;
      g.fillStyle = "rgba(29,43,79,.88)"; g.beginPath(); g.moveTo(x + 26, 6); g.arcTo(x + w, 6, x + w, 58, 26); g.arcTo(x + w, 58, x, 58, 26); g.arcTo(x, 58, x, 6, 26); g.arcTo(x, 6, x + w, 6, 26); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 128, 34, 216);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; return t;
  }
  /** Hue-shift the red walls of a S.house so every neighbor has its own color (the mesh stays one draw call). */
  function tintHouse(h, hue) {
    const m = h.children.find((c) => c.isMesh && c.geometry.attributes.color); if (!m) return;
    const col = m.geometry.attributes.color, c = new T3.Color(), hsl = {};
    for (let i = 0; i < col.count; i++) {
      c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHSL(hsl);
      if ((hsl.h < 0.024 || hsl.h > 0.985) && hsl.s > 0.36 && hsl.l > 0.3 && hsl.l < 0.62) { c.setHSL(hue, hsl.s * 0.82, hsl.l * 1.06); col.setXYZ(i, c.r, c.g, c.b); }
    }
  }

  /* ---------------- The static town (built once, kept between visits) ---------------- */
  let STATIC = null;
  function buildStatic() {
    seed = 11; obstacles.length = 0; tall.length = 0;
    interactives.forEach((it) => { if (it.block) ob.circ(it.block[0], it.block[1], it.block[2], it.block[3]); });
    const root = new T3.Group(), keep = new T3.Group(), B = Baker(keep), vm = VM(), glow = GLOW(), shadows = [], signs = [], lods = [];
    root.add(S.ground(95)); root.add(S.mountains());
    const put = (pl, x, z, ry, s) => { if (pl.P.length) B.parts(vm, pl.P, x, z, ry, s); if (pl.L && pl.L.length) B.parts(glow, pl.L, x, z, ry, s); };

    // --- streets and paths: one flat mesh
    const R = [], strip = (x0, x1, z0, z1, c, y) => R.push({ g: new T3.PlaneGeometry(x1 - x0, z1 - z0), c, p: [(x0 + x1) / 2, y || 0.02, (z0 + z1) / 2], r: [-Math.PI / 2, 0, 0] });
    strip(-48, 42, -4.7, 4.7, 0xe2eaf6, 0.016); strip(-48, 42, -3, 3, 0xbccbe0, 0.022);
    [-1.25, 1.25].forEach((z) => { strip(-48, 42, z - 0.34, z - 0.12, 0xa9bbd4, 0.028); strip(-48, 42, z + 0.12, z + 0.34, 0xa9bbd4, 0.028); });
    [-3.05, 3.05].forEach((z) => strip(-48, 42, z - 0.16, z + 0.16, 0xf4f8ff, 0.03));
    strip(-15.6, -12.4, 4.7, 11, 0xdbe5f3); strip(10.2, 13.8, 4.7, 8, 0xdbe5f3); strip(-34.6, -31.4, -8.4, -4.7, 0xdbe5f3); strip(27, 34.5, -9.6, -4.7, 0xdbe5f3);
    strip(-2.6, 0.6, 4.7, 13.6, 0xdbe5f3);
    const roads = new T3.Mesh(E.merge(R), E.vmat({ rim: 0 })); roads.geometry.userData.shared = true; root.add(roads);
    [[0, -8.4, 2.6, 6.4, 0], [15, 12.4, 2.4, 9.5, -0.42], [-33, -11.5, 2.4, 6, 0], [-14, 14, 2.6, 6, 0], [33, 7.3, 2.2, 3.4, 0], [-38, 7.3, 2.2, 3.4, 0], [-20, -8.3, 2.2, 6.6, 0], [20, -8.3, 2.2, 6.6, 0]]
      .forEach(([x, z, w, l, ry]) => { const p = S.path(w, l); p.position.set(x, 0.03, z); p.rotation.y = ry; keep.add(p); });

    // --- houses (the kid's own first), yards, mailboxes
    HOUSES.forEach(([x, z, ry, hue], i) => {
      // near: the full S.house; far (LOD_HOUSE units away): a simple cabin in the same colors, about 300 triangles
      const h = S.house(); if (hue != null) tintHouse(h, hue);
      const hi = new T3.Group(), lo = new T3.Group(), Bh = Baker(hi), Bl = Baker(lo); Bh.obj(h, x, z, ry); Bh.flush(hi);
      const wc = new T3.Color(), lc = hue == null ? [0x93352f, 0xc9554a] : [wc.setHSL(hue, 0.42, 0.4).getHex(), wc.setHSL(hue, 0.42, 0.56).getHex()];
      const far = cabin({ w: 10, h: 4.6, d: 5, lo: lc[0], hi: lc[1], roof: 0x5b3a3a, rise: 3.2, door: 0x2a6b59, wins: [[-3.25, 2.75, 1.7, 1.4], [3.25, 2.75, 1.7, 1.4]] });
      far.P.push({ g: box(0.95, 2.3, 0.95), c: 0x9a5546, p: [2.7, 7.1, -0.6] }, { g: box(3.9, 0.3, 2.2), c: SNOW_LO, c2: 0xffffff, p: [0, 3.84, 3.5], r: [0.2, 0, 0] }, { g: box(3.5, 0.3, 1.9), c: WOOD, p: [0, 0.15, 3.45] });
      [-1, 1].forEach((k) => far.P.push({ g: box(0.2, 3.2, 0.2), c: TRIM, p: [k * 1.6, 1.9, 4.22] }));
      Bl.parts(vm, far.P, x, z, ry); Bl.parts(glow, far.L, x, z, ry); Bl.flush(lo); lo.visible = false;
      root.add(hi); root.add(lo); lods.push({ x, z, hi, lo });
      const f = Math.cos(ry);   // +1 faces south, -1 faces north
      tall.push({ x, z: z + f * 0.6, hw: 6.4, hd: 3.9, h: 8.2 });
      if (i === 0) { ob.box(x, z, 5.3, 2.6, 2); ob.box(x - 3.4, z + 3.3, 2.5, 1.1, 3, true); ob.box(x + 3.4, z + 3.3, 2.5, 1.1, 3, true); }
      else ob.box(x, z + f * 1.0, 5.4, 3.7, 2);
      const fz = z + f * (f > 0 ? 10.4 : 7.9);   // the front fence line by the sidewalk
      [-1, 1].forEach((s) => { B.parts(vm, fenceParts(5.6), x + s * 4.6, fz, 0); ob.box(x + s * 4.6, fz, 2.9, 0.12, 1.2); if (i === 0) B.obj(S.bush(1), x + s * 3.5, z + f * 3.5, rnd(0, 6)); else B.parts(vm, [{ g: dome(0.8, 8, 3), c: 0x24644a, c2: 0x3f9c70, s: [1.1, 1, 1] }, snowPart(dome(0.62, 8, 2), [0, 0.42, 0], [1.1, 0.75, 1.1]), { g: dome(0.5, 7, 3), c: 0x24644a, c2: 0x3f9c70, p: [0.75, 0, 0.3] }, snowPart(dome(0.38, 7, 2), [0.75, 0.27, 0.3])], x + s * 3.5, z + f * 3.5, rnd(0, 6)); ob.circ(x + s * 3.5, z + f * 3.5, 0.7, 1); });
      const mb = [{ g: box(0.14, 1.2, 0.14), c: WOOD_D, c2: WOOD, p: [0, 0.6, 0] }, { g: box(0.36, 0.34, 0.62), c: [0xd93a48, 0x3f8fe0, 0xffcf4a, 0x2fb8a6, 0x9a6bff][i], p: [0, 1.3, 0] }, snowPart(ball(0.3, 7, 5), [0, 1.5, 0], [0.75, 0.4, 1.15]), { g: box(0.05, 0.3, 0.1), c: 0xd93a48, p: [0.21, 1.42, 0.12] }, snowPart(dome(0.3, 7, 3), [0, 0, 0], [1, 0.4, 1])];
      B.parts(vm, mb, x + 2.3, fz + f * 0.75, ry); ob.circ(x + 2.3, fz + f * 0.75, 0.25, 1.4); shadows.push([x + 2.3, fz + f * 0.75, 0.45]);
    });

    // --- lamps along the street
    [[-30, -5.3], [-10, -5.3], [10, -5.3], [26.6, -5.3], [-22, 5.3], [3.4, 5.3], [22, 5.3]].forEach(([x, z]) => { B.obj(S.lamp(), x, z); ob.circ(x, z, 0.25, 2); shadows.push([x, z, 0.55]); });

    // --- Hot Cocoa Stand on main street (faces north, toward the street)
    (function () {
      const P = [], L = [], x = PLACES.cocoa.ent[0], z = 10.2;
      P.push({ g: box(4.6, 1.15, 1.1), c: WOOD_D, c2: 0xb98350, p: [0, 0.58, 1.0] }, { g: box(4.9, 0.14, 1.4), c: 0xd9a066, p: [0, 1.2, 1.0] }, { g: box(4.6, 3.0, 0.2), c: 0x7d4a2c, c2: 0xa8703f, p: [0, 1.5, -1.0] }, { g: box(4.6, 0.3, 2.2), c: WOOD_D, p: [0, 0.15, 0] });
      [-1, 1].forEach((s) => { P.push({ g: box(0.2, 3.1, 0.2), c: TRIM, p: [s * 2.25, 1.55, 1.45] }, { g: box(0.2, 3.3, 0.2), c: TRIM, p: [s * 2.25, 1.65, -1.0] }, { g: box(0.16, 2.4, 2.3), c: 0x8d5c36, p: [s * 2.3, 1.2, 0.1] }, snowPart(dome(0.8, 8, 3), [s * 2.9, 0, 0.4], [1, 0.5, 1.6])); });
      for (let i = 0; i < 7; i++) { const sx = -2.4 + i * 0.8; P.push({ g: box(0.8, 0.12, 3.3), c: i % 2 ? 0xfff6ec : 0xd93a48, p: [sx, 3.42, 0.35], r: [0.2, 0, 0] }, { g: cyl(0.4, 0.4, 0.1, 10, 1), c: i % 2 ? 0xfff6ec : 0xd93a48, p: [sx, 2.98, 1.98], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.7] }); }
      P.push({ g: box(5.4, 0.22, 2.6), c: SNOW_LO, c2: 0xffffff, p: [0, 3.66, -0.1], r: [0.2, 0, 0] });
      [-1.9, -0.8, 0.4, 1.6].forEach((sx, i) => P.push(snowPart(ball(0.5, 8, 5), [sx, 3.72 + (i % 2) * 0.06, -0.2], [1.5, 0.5, 1.6])));
      // the giant mug on the roof: the landmark
      P.push({ g: cyl(0.95, 0.82, 1.5, 16), c: 0xfff6ec, c2: 0xffffff, p: [0, 4.9, -0.5] }, { g: cyl(0.97, 0.94, 0.36, 16), c: 0xd93a48, p: [0, 4.75, -0.5] }, { g: new T3.TorusGeometry(0.46, 0.14, 7, 12), c: 0xfff6ec, p: [1.05, 4.9, -0.5] }, { g: cyl(0.86, 0.86, 0.08, 16), c: 0x6b3d22, p: [0, 5.63, -0.5] });
      [[0, 0], [0.38, 0.1], [-0.36, 0.14], [0.05, -0.36], [-0.1, 0.4]].forEach(([a, b], i) => P.push({ g: ball(0.3, 8, 6), c: 0xf2e6d8, c2: 0xffffff, p: [a, 5.72 + (i ? 0 : 0.16), -0.5 + b], s: [1, 0.72, 1] }));
      [-1.5, -0.9, 1.0, 1.6].forEach((sx, i) => { P.push({ g: cyl(0.15, 0.12, 0.26, 10), c: [0xd93a48, 0x4aa3ff, 0xffcf4a, 0x2fb8a6][i], p: [sx, 1.4, 1.1] }, { g: ball(0.12, 7, 5), c: 0xffffff, p: [sx, 1.54, 1.1], s: [1, 0.6, 1] }); });
      P.push({ g: cyl(0.3, 0.3, 0.5, 12), c: 0x8f99ad, c2: 0xc9d3e4, p: [0, 1.52, 1.0] }, { g: box(1.5, 1.0, 0.08), c: 0x24304f, p: [0, 2.25, -0.86] }, { g: box(1.66, 1.16, 0.06), c: TRIM, p: [0, 2.25, -0.9] });
      [0.2, 0, -0.2].forEach((dy, i) => L.push({ g: box(0.9 - i * 0.2, 0.07, 0.1), c: 0xfff1c0, p: [0, 2.3 + dy, -0.8] }));
      for (let i = 0; i < 9; i++) L.push({ g: ball(0.09, 5, 3), c: [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff][i % 4], p: [-2.2 + i * 0.55, 2.78 - Math.sin(i / 8 * Math.PI) * 0.12, 2.0] });
      put({ P, L }, x, z, Math.PI); ob.box(x, z, 2.7, 1.9, 2); tall.push({ x, z: z - 0.3, hw: 3.3, hd: 2.6, h: 6.6 }); shadows.push([x, z, 3.6, 2.4]);
      const sm = S.smoke(0.9, 3.4); sm.position.set(x, 5.9, z + 0.5); keep.add(sm);
      [[-1, 0.9], [1, 0.9]].forEach(([s]) => { const P2 = [{ g: cyl(0.5, 0.56, 0.9, 10), c: WOOD_D, c2: WOOD, p: [0, 0.45, 0] }, snowPart(dome(0.5, 8, 3), [0, 0.9, 0], [1, 0.4, 1])]; B.parts(vm, P2, x + s * 3.9, z - 0.9); ob.circ(x + s * 3.9, z - 0.9, 0.5, 1); });
    })();

    // --- the park: snowball field with two forts, gazebo, playground
    (function () {
      const fx = -14, fz = 21;
      [[-1, 0xd93a48], [1, 0x3f8fe0]].forEach(([s, col]) => {
        const P = [], cxx = fx + s * 5.6;
        for (let i = -3; i <= 3; i++) { const a = i * 0.3, bx = -s * Math.cos(a) * 2.6 + s * 2.6, bz = Math.sin(a) * 4.2, hgt = 3 - Math.abs(i % 2); for (let k = 0; k < hgt; k++) P.push({ g: box(0.86, 0.6, 1.25), c: 0xc0d5f0, c2: SNOW_HI, p: [bx, 0.3 + k * 0.6, bz], r: [0, -s * a + (k % 2) * 0.05, 0] }); P.push(snowPart(ball(0.5, 7, 5), [bx, hgt * 0.6, bz], [1.0, 0.36, 1.3])); }
        P.push({ g: cyl(0.07, 0.09, 4.4, 6), c: WOOD_D, c2: WOOD, p: [s * 1.5, 2.2, 0] }, { g: box(1.3, 0.8, 0.06), c: col, p: [s * 1.5 - s * 0.7, 3.95, 0] }, { g: ball(0.12, 6, 5), c: GOLD, p: [s * 1.5, 4.46, 0] });
        [[0, 0], [0.34, 0.1], [-0.3, 0.2], [0.05, 0.38], [0.06, 0.16]].forEach(([a, b], i) => P.push(snowPart(ball(0.2, 7, 5), [s * 1.9 + a, i === 4 ? 0.44 : 0.16, 1.6 + b])));
        B.parts(vm, P, cxx, fz); ob.box(cxx, fz, 0.9, 4.4, 1.8); shadows.push([cxx, fz, 1.6, 4.6]);
      });
      B.parts(vm, fenceParts(8), fx - 6.2, 11.6, 0); ob.box(fx - 6.2, 11.6, 4.1, 0.12, 1.2); B.parts(vm, fenceParts(8), fx + 6.2, 11.6, 0); ob.box(fx + 6.2, 11.6, 4.1, 0.12, 1.2);
      // gazebo with the town bell
      const G = [], gx = -1, gz = 17.4;
      G.push({ g: cyl(2.7, 2.9, 0.4, 8), c: 0x8f99ad, c2: 0xc9d3e4, p: [0, 0.2, 0] }, { g: cone(3.5, 1.9, 8), c: 0x2f7d5b, c2: 0x3f9c70, p: [0, 4.2, 0] }, { g: cone(3.3, 1.5, 8), c: SNOW_LO, c2: 0xffffff, p: [0, 4.62, 0] }, snowPart(ball(0.34, 8, 6), [0, 5.45, 0]), { g: cyl(3.5, 3.5, 0.16, 8), c: TRIM, p: [0, 3.28, 0] });
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8, px = Math.sin(a) * 2.5, pz = Math.cos(a) * 2.5; G.push({ g: box(0.2, 3, 0.2), c: TRIM, p: [px, 1.8, pz] }); if (i !== 3 && i !== 4) { const b = a + Math.PI / 8; G.push({ g: box(1.95, 0.12, 0.1), c: TRIM, p: [Math.sin(b) * 2.32, 1.15, Math.cos(b) * 2.32], r: [0, b, 0] }, { g: box(1.95, 0.5, 0.05), c: 0xd9d2c4, p: [Math.sin(b) * 2.32, 0.8, Math.cos(b) * 2.32], r: [0, b, 0] }); } G.push(snowPart(ball(0.42, 7, 5), [Math.sin(a) * 3.4, 3.42, Math.cos(a) * 3.4], [1.3, 0.4, 1.0])); }
      const GL = []; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; GL.push({ g: ball(0.09, 5, 3), c: [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff][i % 4], p: [Math.sin(a) * 3.44, 3.12, Math.cos(a) * 3.44] }); }
      put({ P: G, L: GL }, gx, gz); ob.circ(gx, gz, 2.9, 5); shadows.push([gx, gz, 3.6]);
      // playground: swing set and slide
      const Y = [], px = -27.5, pz = 14.5;
      [-1, 1].forEach((s) => { [-1, 1].forEach((k) => Y.push({ g: cyl(0.09, 0.09, 3.5, 6), c: 0xd93a48, p: [s * 2.1, 1.65, k * 0.6], r: [k * 0.35, 0, 0] })); Y.push(snowPart(dome(0.5, 7, 3), [s * 2.1, 0, 0], [1, 0.3, 1.6])); });
      Y.push({ g: cyl(0.09, 0.09, 4.5, 6), c: 0xd93a48, p: [0, 3.28, 0], r: [0, 0, Math.PI / 2] }, snowPart(cyl(0.13, 0.13, 4.2, 6), [0, 3.4, 0], [1, 0.6, 1], [0, 0, Math.PI / 2]));
      [-0.9, 0.9].forEach((sx, i) => { [-0.28, 0.28].forEach((d) => Y.push({ g: box(0.035, 2.3, 0.035), c: IRON, p: [sx + d, 2.12, 0] })); Y.push({ g: box(0.74, 0.08, 0.3), c: i ? 0x3f8fe0 : 0xffcf4a, p: [sx, 0.96, 0] }, snowPart(box(0.7, 0.07, 0.28), [sx, 1.03, 0])); });
      Y.push({ g: box(1.3, 0.14, 1.3), c: 0x3f8fe0, p: [5, 2.1, 0] }, { g: box(1.2, 0.12, 3.6), c: 0xffcf4a, c2: 0xffe27a, p: [5, 1.08, 2.25], r: [0.6, 0, 0] }, snowPart(dome(0.8, 8, 3), [5, 0, 4.0], [1, 0.4, 1]));
      [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].forEach(([a, b]) => Y.push({ g: box(0.13, 2.1, 0.13), c: 0xd93a48, p: [5 + a, 1.05, b] }));
      [-1, 1].forEach((s) => { Y.push({ g: box(0.08, 0.36, 3.7), c: 0xd93a48, p: [5 + s * 0.62, 1.22, 2.25], r: [0.6, 0, 0] }); for (let k = 0; k < 4; k++) Y.push({ g: box(0.1, 0.08, 0.5), c: 0xd93a48, p: [5 + s * 0.5, 0.4 + k * 0.45, -0.85] }); });
      B.parts(vm, Y, px, pz, 0.25); ob.box(px, pz, 2.5, 0.9, 3); ob.box(px + 4.6, pz + 0.4, 1.0, 2.4, 2.4); shadows.push([px, pz, 2.6, 1.2], [px + 4.8, pz + 0.6, 1.4, 2.6]);
      // benches
      [[4.6, 12, -1.2], [-7, 12.6, 0.5], [9, 21, -2.2]].forEach(([bx, bz, ry]) => { const b = [{ g: box(1.8, 0.12, 0.6), c: WOOD, p: [0, 0.55, 0] }, { g: box(1.8, 0.5, 0.1), c: WOOD, p: [0, 1.0, -0.3] }, snowPart(box(1.7, 0.1, 0.5), [0, 0.66, 0]), snowPart(ball(0.3, 6, 4), [0, 1.26, -0.3], [3, 0.3, 0.4])]; [-0.75, 0.75].forEach((s) => b.push({ g: box(0.12, 0.55, 0.56), c: IRON, p: [s, 0.28, 0] }, { g: box(0.1, 0.7, 0.1), c: IRON, p: [s, 0.9, -0.3] })); B.parts(vm, b, bx, bz, ry); ob.circ(bx, bz, 0.8, 1); shadows.push([bx, bz, 1.2, 0.6]); });
    })();

    // --- Snowman Workshop: a fenced snowman garden with a workshop shed
    (function () {
      const c = cabin({ w: 5.6, h: 3.0, d: 4, lo: 0x5c3f9a, hi: 0x8a6bd6, roof: 0x3d2a5e, door: 0xffcf4a, wins: [[-1.75, 1.75, 1.0, 1.0], [1.75, 1.75, 1.0, 1.0]] });
      c.P.push({ g: box(2.6, 0.9, 0.12), c: 0xfff6ec, p: [0, 3.55, 2.06] }, { g: ball(0.3, 8, 6), c: 0xffffff, p: [-0.5, 3.45, 2.2] }, { g: ball(0.22, 8, 6), c: 0xffffff, p: [-0.5, 3.82, 2.2] }, { g: cone(0.06, 0.2, 5), c: 0xff8a3d, p: [-0.5, 3.82, 2.44], r: [Math.PI / 2, 0, 0] }, { g: box(0.9, 0.12, 0.1), c: 0x8a5cf0, p: [0.5, 3.7, 2.16] }, { g: box(0.6, 0.12, 0.1), c: 0x8a5cf0, p: [0.38, 3.4, 2.16] });
      put(c, -38.4, -19, 0); ob.box(-38.4, -19, 3.2, 2.4, 6); shadows.push([-38.4, -17.4, 3.8, 2.6]);
      [[-41.6, -12.2, 2.1, 0.5], [-29.9, -15.5, 1.2, -0.6]].forEach(([x, z, s, ry]) => { B.obj(S.snowman(), x, z, ry, s); ob.circ(x, z, 0.85 * s, 2.2 * s); shadows.push([x, z, 1.0 * s]); });
      const cr = [{ g: box(1.1, 0.7, 0.8), c: WOOD_D, c2: WOOD, p: [0, 0.35, 0] }, snowPart(box(1.0, 0.1, 0.7), [0, 0.74, 0])];
      [-0.3, 0, 0.3].forEach((dx, i) => cr.push({ g: cone(0.09, 0.5, 6), c: 0xff8a3d, p: [dx, 0.92, (i % 2) * 0.16 - 0.1], r: [0.3, 0, 0.2 * (i - 1)] }));
      cr.push({ g: cyl(0.3, 0.3, 0.4, 10), c: 0x24304f, p: [1.1, 0.34, 0.1] }, { g: cyl(0.46, 0.46, 0.06, 10), c: 0x24304f, p: [1.1, 0.14, 0.1] }, { g: cyl(0.31, 0.31, 0.1, 10), c: 0xd93a48, p: [1.1, 0.22, 0.1] });
      B.parts(vm, cr, -34.2, -16.6, 0.3); ob.circ(-33.9, -16.6, 1.0, 1);
      [[-40, -8.8, 10, 0], [-28.75, -8.8, 4.7, 0]].forEach(([x, z, l]) => { B.parts(vm, fenceParts(l), x, z, 0); ob.box(x, z, l / 2 + 0.1, 0.12, 1.2); });
      [[-26.4, -11.9, 6.2], [-26.4, -18.4, 6.2]].forEach(([x, z, l]) => { B.parts(vm, fenceParts(l), x, z, Math.PI / 2); ob.box(x, z, 0.12, l / 2 + 0.1, 1.2); });
    })();

    // --- Sled Hill at the east edge: the hill, a marked run, the sled rental shed
    (function () {
      const g = new T3.RingGeometry(0.01, HILL.R, 40, 12), p = g.attributes.position; g.rotateX(-Math.PI / 2);
      for (let i = 0; i < p.count; i++) p.setY(i, hillY(p.getX(i) + HILL.x, p.getZ(i) + HILL.z));
      g.computeVertexNormals();
      const hill = new T3.Mesh(E.merge([{ g, c: 0xc6d8f0, c2: 0xf4f8ff, p: [HILL.x, 0.01, HILL.z] }]), E.vmat({ sparkle: true, rim: 0 })); hill.geometry.userData.shared = true; root.add(hill);
      const P = [], z0 = -8;
      for (let i = 0; i < 9; i++) {
        const xa = 35.5 + i * 2, xb = xa + 2, ya = hillY(xa, z0), yb = hillY(xb, z0), ang = Math.atan2(yb - ya, 2), len = Math.hypot(2, yb - ya);
        [-0.5, 0.5].forEach((dz) => P.push({ g: box(len, 0.05, 0.2), c: 0xa9bbd4, p: [xa + 1, (ya + yb) / 2 + 0.04, z0 + dz], r: [0, 0, ang] }));
        if (i % 2 === 0) [-1, 1].forEach((s) => { const y = hillY(xa, z0 + s * 2); P.push({ g: cyl(0.05, 0.05, 1.5, 5), c: TRIM, p: [xa, y + 0.75, z0 + s * 2] }, { g: box(0.6, 0.4, 0.04), c: s > 0 ? 0xd93a48 : 0x3f8fe0, p: [xa + 0.32, y + 1.3, z0 + s * 2] }); });
      }
      const top = hillY(52, z0); P.push({ g: cyl(0.08, 0.1, 3.4, 6), c: WOOD_D, c2: WOOD, p: [52, top + 1.7, z0 - 2.4] }, { g: box(1.6, 1.0, 0.06), c: 0xd93a48, p: [52.85, top + 2.9, z0 - 2.4] }, { g: box(1.6, 0.34, 0.07), c: 0xffffff, p: [52.85, top + 2.9, z0 - 2.4] });
      B.parts(vm, P, 0, 0);
      const sl = S.sled(); sl.position.set(45, hillY(45, z0) + 0.25, z0); sl.rotation.set(0, Math.PI / 2, 0); sl.rotation.z = 0; B.obj(sl);
      const c = cabin({ w: 4.8, h: 2.7, d: 3.6, lo: 0x9c2f33, hi: 0xd4514c, roof: 0x4a2c2c, door: 0x24304f, doorX: -1.2, wins: [[1.0, 1.6, 1.5, 0.95]] });
      c.P.push({ g: box(2.0, 0.12, 0.5), c: WOOD, p: [1.0, 0.98, 2.0] }, { g: box(3.0, 0.7, 0.1), c: 0xffcf4a, p: [0, 3.2, 1.86] }, { g: box(2.5, 0.14, 0.12), c: 0xd93a48, p: [0, 3.3, 1.9] }, { g: box(1.9, 0.14, 0.12), c: 0xd93a48, p: [0, 3.05, 1.9] });
      put(c, 29.4, -16, 0.3); ob.box(29.4, -16, 3.0, 2.6, 5); shadows.push([29.6, -14.8, 3.4, 2.6]);
      [[33.0, -13.4, -1.15, 0.3], [33.9, -14.3, -1.2, 0.9]].forEach(([x, z, rx, ry]) => { const s = S.sled(); s.position.set(x, 0.62, z); s.rotation.set(rx, ry, 0.1); B.obj(s); ob.circ(x, z, 0.6, 1); shadows.push([x, z + 0.3, 0.9, 0.5]); });
    })();

    // --- Ice Fishing: frozen pond with a hut
    (function () {
      const ice = S.ice(POND.r); ice.position.set(POND.x, 0.035, POND.z); keep.add(ice);
      const rim = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + 0.2; if (a > 3.5 && a < 4.5) continue; rim.push([POND.x + Math.sin(a) * (POND.r + 0.9), POND.z + Math.cos(a) * (POND.r + 0.9), 2.0 + rnd() * 0.8, 0.34 + rnd() * 0.3, 1.5]); }
      B.objAt(S.drifts(rim), POND.x, POND.z);
      const c = cabin({ w: 3.4, h: 2.4, d: 3.0, lo: 0x1f6f8f, hi: 0x39a6c4, roof: 0x24304f, door: 0xff8a3d, doorX: -0.7, wins: [] });
      c.P.push({ g: cyl(0.06, 0.07, 3.0, 6), c: WOOD_D, p: [1.9, 3.4, -1.2] }, { g: box(1.1, 0.7, 0.05), c: 0xff8a3d, p: [2.48, 4.5, -1.2] }, { g: cyl(0.13, 0.13, 1.1, 7), c: IRON, p: [-0.9, 3.6, -0.6] }, { g: box(3.9, 0.16, 0.3), c: WOOD, p: [0, 0.08, 1.4] }, { g: box(3.9, 0.16, 0.3), c: WOOD, p: [0, 0.08, -1.4] });
      c.L.push({ g: cyl(0.34, 0.34, 0.1, 12), c: 0xffc878, c2: 0xfff3c4, p: [0.95, 1.6, 1.52], r: [Math.PI / 2, 0, 0] });
      c.P.push({ g: cyl(0.44, 0.44, 0.08, 12), c: TRIM, p: [0.95, 1.6, 1.5], r: [Math.PI / 2, 0, 0] });
      put(c, 27.4, 26.2, -2.36); ob.circ(27.4, 26.2, 2.6, 5); shadows.push([27.4, 26.2, 2.9]);
      const sm = S.smoke(0.6, 2.6); sm.position.set(28.45, 4.3, 26.0); keep.add(sm);
      // a fishing hole with a rod and a bucket
      const H = [{ g: cyl(0.62, 0.62, 0.04, 14), c: 0x1f4f7a, p: [0, 0.05, 0] }, { g: new T3.TorusGeometry(0.66, 0.1, 5, 14), c: SNOW_LO, c2: 0xffffff, p: [0, 0.06, 0], r: [Math.PI / 2, 0, 0] }, { g: cyl(0.03, 0.04, 2.0, 5), c: WOOD, p: [0.5, 0.75, 0.9], r: [-0.75, 0, 0.3] }, { g: box(0.5, 0.36, 0.5), c: WOOD_D, p: [1.1, 0.2, 0.9] }, { g: cyl(0.24, 0.2, 0.4, 9), c: 0x3f8fe0, p: [-0.9, 0.22, 0.7] }];
      B.parts(vm, H, 21.4, 23.2, 0.4); ob.circ(21.4, 23.2, 1.0, 1);
      [[15.2, 26.5, 0.9, 1], [31.6, 19.4, 1.1, 3], [20.2, 31.2, 0.8, 5]].forEach(([x, z, s, ry]) => { B.obj(S.rock(s), x, z, ry); ob.circ(x, z, 0.9 * s, 1); shadows.push([x, z, 1.1 * s]); });
    })();

    // --- entrances: arch + signpost for each game, a welcome mat at home
    GAME_IDS.forEach((id) => {
      const pl = PLACES[id], gm = SD.Games.get(id) || { name: U.cap(id), icon: "❄️", color: 0xffffff, blurb: "" };
      pl.name = gm.name; pl.icon = gm.icon; pl.blurb = gm.blurb; pl.color = gm.color;
      const ry = Math.atan2(pl.dir[0], pl.dir[1]);
      if (pl.arch) {
        const ax = pl.ent[0] + pl.dir[0] * pl.arch, az = pl.ent[1] + pl.dir[1] * pl.arch; put(archParts(ACCENT[id]), ax, az, ry + Math.PI);
        [-1, 1].forEach((s) => { const qx = ax + s * 1.9 * pl.dir[1], qz = az - s * 1.9 * pl.dir[0]; ob.circ(qx, qz, 0.28, 2); shadows.push([qx, qz, 0.5]); });
      }
      const sp = S.signpost(gm.icon, gm.name, gm.color); sp.scale.setScalar(1.15);
      B.obj(sp, pl.sign[0], pl.sign[1], Math.atan2(pl.ent[0] - pl.dir[0] * 4 - pl.sign[0], pl.ent[1] - pl.dir[1] * 4 - pl.sign[1]));
      signs.push(sp.userData.board); pl.signPos = new T3.Vector3(pl.sign[0], 2.9, pl.sign[1]);
      ob.circ(pl.sign[0], pl.sign[1], 0.4, 2); shadows.push([pl.sign[0], pl.sign[1], 0.8, 0.5]);
    });

    // --- the edge of town: snow banks and woods all the way round (no invisible walls), big soft hills beyond
    const drifts = [], trees = [], far = [], b = BOUND;
    const edge = (x, z, nx, nz, corner) => {
      const hillSide = Math.hypot(x - HILL.x, z - HILL.z) < HILL.R + 3;
      if (!hillSide) drifts.push([x + nx * 2.6, z + nz * 2.6, corner ? 6 : (nz ? 6.4 : 4.2) + rnd() * 1.6, 1.5 + rnd() * 1.7, corner ? 6 : (nz ? 4.2 : 6.4) + rnd() * 1.6]);
      if (rnd() < 0.86) { const d = (hillSide ? 9 : 5.5) + rnd() * 5.5, tx = x + nx * d + rnd(-1.5, 1.5), tz = z + nz * d + rnd(-1.5, 1.5); if (Math.hypot(tx - HILL.x, tz - HILL.z) > HILL.R * 0.72) far.push([tx, tz, 1.25 + rnd() * 0.75]); }
    };
    for (let x = b.x0 + b.r; x <= b.x1 - b.r; x += 5.6) { edge(x, b.z0, 0, -1); edge(x + 2.4, b.z1, 0, 1); }
    for (let z = b.z0 + b.r; z <= b.z1 - b.r; z += 5.6) { edge(b.x0, z, -1, 0); edge(b.x1, z + 2, 1, 0); }
    [[b.x0 + b.r, b.z0 + b.r, Math.PI], [b.x1 - b.r, b.z0 + b.r, Math.PI / 2], [b.x1 - b.r, b.z1 - b.r, 0], [b.x0 + b.r, b.z1 - b.r, -Math.PI / 2]].forEach(([ox, oz, a0]) => { for (let k = 0.5; k < 3; k++) { const a = a0 + k * Math.PI / 6, nx = Math.sin(a), nz = Math.cos(a); edge(ox + nx * b.r, oz + nz * b.r, nx, nz, true); } });
    drifts.push([-26, -44, 26, 6.5, 12], [20, -46, 30, 8, 12], [-4, 52, 38, 5.5, 12], [-66, 4, 13, 6.5, 26], [60, 30, 14, 5.5, 20], [-52, 40, 18, 5, 14], [44, 46, 20, 6, 12]);
    // trees inside the town (obstacles), each well clear of paths
    [[-10.6, -15, 1.2, 0], [9.6, -13.5, 1.3, 2], [11, -21, 1.3, 2], [-10, -20.5, 1.1, 2], [5.5, 25.5, 1.25, 0], [-4.6, 27.6, 1.05, 2], [-22, 27.5, 1.3, 2], [-31, 21.5, 1.15, 0], [12.4, 27.4, 1.1, 2], [36, 21, 1.2, 2], [-41, 23, 1.25, 2], [24, 8.6, 0.95, 0], [-24.5, 7.6, 1.0, 2], [37, -1.0, 1.0, 2]]
      .forEach((t) => { trees.push(t); ob.circ(t[0], t[1], 0.75 * t[2], 3.6 * t[2]); });
    far.forEach(([x, z, sc]) => { tall.push({ x, z, r: 1.1 * sc, h: 3.6 * sc }); B.parts(vm, farTree(), x, z, rnd(0, 6), sc, hillY(x, z) * 0.9); shadows.push([x, z, 1.5 * sc]); });
    const binAt = (list, fn) => { const m = new Map(); list.forEach((t) => { const k = Math.floor(t[0] / CHUNK) + "|" + Math.floor(t[1] / CHUNK); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }); m.forEach((l) => B.objAt(fn(l), l[0][0], l[0][1])); };
    drifts.forEach(([x, z, w, h, d]) => B.parts(vm, [{ g: E.geo("town.drift", () => dome(1, 11, 4)), c: 0xc0d5f0, c2: SNOW_HI, s: [w, h, d] }], x, z)); binAt(trees, (l) => S.forest(l));
    binAt(shadows, (l) => S.shadows(l));
    const chunks = new T3.Group(); B.flush(chunks); root.add(chunks); root.add(keep);
    chunks.children.forEach((m) => m.geometry.computeBoundingSphere());
    buildGrid();
    return { root, signs, lods, chunks: chunks.children };
  }

  /* ---------------- Daily finds + visited places (also mirrored in our own key: save.js drops unknown fields on load) ---------------- */
  const MIRROR = "snowDay.town.v1";
  function mirror(p, write) {
    try { const all = JSON.parse(localStorage.getItem(MIRROR) || "{}"); if (write) { all[p.id] = { found: p.townFound, seen: p.townSeen }; localStorage.setItem(MIRROR, JSON.stringify(all)); } return all[p.id] || {}; } catch (e) { return {}; }
  }
  function memo(p) {
    if (!p) return { found: { day: "", ids: [] }, seen: {} };
    if (!p.townFound || !p.townSeen) { const m = mirror(p); if (!p.townFound) p.townFound = m.found || { day: "", ids: [] }; if (!p.townSeen) p.townSeen = m.seen || {}; }
    const day = SD.save.dayKey(); if (p.townFound.day !== day) p.townFound = { day, ids: [] };
    return { found: p.townFound, seen: p.townSeen };
  }
  function remember(p) { if (!p) return; SD.save.persist(); mirror(p, true); }

  /* ---------------- State of one visit ---------------- */
  let st = null;
  const secrets = [], interactives = [], remotes = new Map();
  const FULL_MAX = 8, FULL_DIST = 20;   // full SD.Kid figures (lod 1): the nearest 8 within 20 units; the rest are 1-draw-call low figures
  Town.FULL_MAX = FULL_MAX;
  const ray = new T3.Raycaster(), ndc = new T3.Vector2(), plane = new T3.Plane(new T3.Vector3(0, 1, 0), 0), hitV = new T3.Vector3(), scr = {}, tmpV = new T3.Vector3();
  const camP = new T3.Vector3(), camL = new T3.Vector3(), wantP = new T3.Vector3(), wantL = new T3.Vector3(), arrP = [0, 0, 0], arrL = [0, 0, 0];
  const keys = {};
  const KEYMAP = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" };
  window.addEventListener("keydown", (e) => { const k = KEYMAP[e.code] || KEYMAP[e.key]; if (k && st && !e.target.closest("input,textarea")) { keys[k] = true; if (st.live()) e.preventDefault(); } });
  window.addEventListener("keyup", (e) => { const k = KEYMAP[e.code] || KEYMAP[e.key]; if (k) keys[k] = false; });
  window.addEventListener("blur", () => { keys.u = keys.d = keys.l = keys.r = false; });
  const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };

  function snowflakeGeo() {
    return E.geo("town.flake", () => {
      const P = []; for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; P.push({ g: box(0.13, 1.1, 0.13), c: 0xf2a81d, c2: 0xffe27a, r: [0, 0, a] }); [-1, 1].forEach((s) => [-1, 1].forEach((k) => P.push({ g: box(0.1, 0.3, 0.1), c: 0xffd75e, p: [Math.sin(-a) * 0.34 * s + Math.cos(a) * 0.1 * k * s, Math.cos(a) * 0.34 * s + Math.sin(a) * 0.1 * k * s, 0], r: [0, 0, a + k * 0.8 * s] }))); }
      P.push({ g: ball(0.16, 8, 6), c: 0xfff1b0 }); return E.merge(P);
    });
  }
  function lowFigure(look) {
    const L = SD.Kid.LOOK, P = [], hy = SD.Kid.HEAD_Y || 2.1;
    [-1, 1].forEach((s) => P.push({ g: box(0.2, 0.8, 0.24), c: L.pants[look.pants], p: [s * 0.14, 0.42, 0] }, { g: box(0.22, 0.16, 0.34), c: L.boots[look.boots], p: [s * 0.14, 0.08, 0.04] }, { g: cyl(0.09, 0.08, 0.66, 5), c: L.jackets[look.jacket], p: [s * 0.36, hy - 0.98, 0], r: [0, 0, s * 0.18] }));
    P.push({ g: cyl(0.25, 0.3, 0.8, 7), c: L.jackets[look.jacket], p: [0, hy - 0.95, 0] }, { g: ball(0.38, 8, 6), c: L.skins[look.skin], p: [0, hy, 0] }, { g: dome(0.41, 8, 4), c: L.hairColors[look.hair], p: [0, hy + 0.03, -0.04] });
    return new T3.Mesh(E.merge(P), VM());
  }

  /* ---------------- Enter ---------------- */
  Town.enter = function (kid, opts) {
    opts = opts || {}; Town.exit();
    E.clearWorld(); E.resetFog(); E.setFog(null, 28, FOG_FAR); E.camSpeed = 3; kid.poseHook = null;
    if (!STATIC) STATIC = buildStatic();
    const W = E.world, dyn = new T3.Group(), player = opts.player || SD.save.player, mem = memo(player);
    W.add(STATIC.root); W.add(dyn);
    if (document.fonts) document.fonts.ready.then(() => STATIC.signs.forEach((b) => b.userData.redraw && b.userData.redraw()));
    const s = st = {
      kid, opts, player, mem, dyn, ringMat: null, goRes: null, path: null, onArrive: null, steer: false, press: null, yaw: 0, camS: 1, camRate: 4, cine: null, token: {}, card: null, armed: {}, t: 0,
      lastX: 0, lastZ: 0, stepD: 0, foot: 0, idleT: 0, hintT: 0, lodT: 0, cullT: 0, cardK: 0, busy: false, intro: false, walked: false, fakeT: null,
      live() { return st === s && !s.cine && !s.busy && $("townMap").hidden; }
    };
    const kidSpeed = kid.speed; s.kidSpeed = kidSpeed; kid.speed = 4.3;

    // home: the front door that swings open, a warm doorway behind it
    const hx = HOME.x, hz = HOME.z + 2.5;
    const way = E.mesh(new T3.PlaneGeometry(1.5, 2.66), new T3.MeshBasicMaterial({ color: 0xffd58a }), hx, 1.65, hz + 0.43); dyn.add(way);
    const hinge = new T3.Group(); hinge.position.set(hx - 0.75, 0, hz + 0.48); dyn.add(hinge);
    hinge.add(E.mesh(E.merge([{ g: box(1.5, 2.65, 0.09), c: 0x1f5245, c2: 0x37806a, p: [0.75, 1.65, 0] }, { g: box(1.1, 0.9, 0.12), c: 0x2a6b59, p: [0.75, 0.95, 0] }, { g: ball(0.09, 7, 5), c: GOLD, p: [1.3, 1.5, 0.1] },
      { g: new T3.TorusGeometry(0.36, 0.13, 7, 14), c: 0x24644a, c2: 0x3f9c70, p: [0.75, 1.85, 0.12] }, { g: ball(0.1, 6, 5), c: 0xd93a48, p: [0.66, 1.5, 0.22], s: [1.3, 0.8, 0.7] }, { g: ball(0.1, 6, 5), c: 0xd93a48, p: [0.84, 1.5, 0.22], s: [1.3, 0.8, 0.7] }]), VM()));
    s.door = hinge; s.doorGoal = 0;

    // entrance rings + map pins
    const ringMat = new T3.MeshBasicMaterial({ color: 0xffb422, transparent: true, opacity: 0.8, depthWrite: false });
    const ringGeo = E.geo("town.ring", () => E.merge([{ g: new T3.RingGeometry(1.42, 1.8, 40) }, { g: new T3.RingGeometry(2.02, 2.12, 40) }]));
    s.ringMat = ringMat; s.pins = [];
    GAME_IDS.forEach((id) => {
      const pl = PLACES[id], r = E.mesh(ringGeo, ringMat, pl.ent[0], 0.05, pl.ent[1]);
      r.rotation.x = -Math.PI / 2; r.renderOrder = 2; dyn.add(r);
      const sp = new T3.Sprite(new T3.SpriteMaterial({ map: pinTex(pl.icon, ACCENT[id]), transparent: true, depthWrite: false, fog: false }));
      const d = pl.arch || 3.4; sp.position.set(pl.ent[0] + pl.dir[0] * d, id === "cocoa" ? 9.2 : 7.4, pl.ent[1] + pl.dir[1] * d); sp.scale.set(2.5, 3.1, 1); sp.renderOrder = 6; dyn.add(sp);
      s.pins.push({ id, ring: r, sp, y: sp.position.y, ph: s.pins.length * 1.3 }); s.armed[id] = true;
    });
    // tap marker, hint arrow, footprints, snow puffs
    s.mark = E.mesh(E.geo("town.mark", () => new T3.RingGeometry(0.42, 0.62, 28)), new T3.MeshBasicMaterial({ color: 0x3f8fe0, transparent: true, opacity: 0, depthWrite: false }), 0, 0.06, 0); s.mark.rotation.x = -Math.PI / 2; s.mark.renderOrder = 2; dyn.add(s.mark);
    const arrow = new T3.Shape(); [[0, 0.75], [0.5, 0.1], [0.2, 0.1], [0.2, -0.55], [-0.2, -0.55], [-0.2, 0.1], [-0.5, 0.1]].forEach(([a, b], i) => (i ? arrow.lineTo(a, b) : arrow.moveTo(a, b)));
    s.hint = E.mesh(E.geo("town.arrow", () => new T3.ShapeGeometry(arrow)), new T3.MeshBasicMaterial({ color: 0xffb422, transparent: true, opacity: 0, depthWrite: false }), 0, 0.07, 0); s.hint.rotation.order = "YXZ"; s.hint.rotation.x = -Math.PI / 2; s.hint.renderOrder = 2; s.hint.visible = false; dyn.add(s.hint);
    const NF = 40; s.feet = new T3.InstancedMesh(E.geo("town.foot", () => new T3.CircleGeometry(0.5, 10)), new T3.MeshBasicMaterial({ color: 0x8fa9d2, transparent: true, opacity: 0.5, depthWrite: false }), NF);
    s.feet.frustumCulled = false; s.feet.renderOrder = 1; s.footAge = new Float32Array(NF).fill(99); s.footPos = []; for (let i = 0; i < NF; i++) { s.footPos.push([0, 0, 0]); s.feet.setMatrixAt(i, M4.makeScale(0, 0, 0)); } dyn.add(s.feet);
    const NP = 48, pp = new Float32Array(NP * 3), pa = new Float32Array(NP * 2), pg = new T3.BufferGeometry(); pg.setAttribute("position", new T3.BufferAttribute(pp, 3)); pg.setAttribute("sa", new T3.BufferAttribute(pa, 2));
    s.puffs = new T3.Points(pg, new T3.ShaderMaterial({ uniforms: { uScale: E.uPointScale }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uScale; attribute vec2 sa; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = sa.x * uScale / max(0.1, -mv.z); vA = sa.y; }",
      fragmentShader: "varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(0.78, 0.87, 0.98), vec3(1.0), smoothstep(0.9, 0.2, r)), smoothstep(1.0, 0.55, r) * vA); }" }));
    s.puffs.frustumCulled = false; s.puffs.renderOrder = 4; s.puffV = []; for (let i = 0; i < NP; i++) s.puffV.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.3 }); s.puffI = 0; dyn.add(s.puffs);
    const birds = S.birds(3); birds.position.set(-12, 9, -34); dyn.add(birds);

    // secrets and things to tap
    s.secrets = secrets.map((sec) => {
      const found = !sec.repeat && mem.found.ids.includes(sec.id), o = { sec, found, obj: null };
      if (!found) { o.obj = sec.make ? sec.make() : E.mesh(snowflakeGeo(), VM()); o.obj.position.set(sec.pos[0], 1.25, sec.pos[1]); dyn.add(o.obj); }
      return o;
    });
    s.inter = interactives.map((it) => ({ it, obj: it.build ? it.build(dyn, s) : null, t: 0 }));

    remotes.forEach((r) => mountRemote(r));
    kid.root.visible = true;
    E.snowAt(0, 0);
    s.upd = E.onUpdate((dt, t) => update(s, dt, t));
    E.pointerHandler = (e) => pointer(s, e);
    hud(true); refreshMap(s);

    const at = opts.at && PLACES[opts.at] ? PLACES[opts.at] : null, test = window.SD_TOWN_TEST || {};
    if (at && at.id !== "home") {   // back from a game: stand at its entrance, looking back toward town
      const back = Math.atan2(-at.dir[0], -at.dir[1]); kid.place(at.ent[0] - at.dir[0] * 2.4, at.ent[1] - at.dir[1] * 2.4, back + 0.5); s.yaw = back + 0.85; s.armed[at.id] = true; snapCam(s);
      mem.seen[at.id] = true; remember(player);
    } else if (opts.intro === false || test.noIntro || at) {
      kid.place(PLACES.home.ent[0], PLACES.home.ent[1], 0); s.yaw = INTRO_YAW; snapCam(s);
    } else intro(s);
    s.lastX = kid.root.position.x; s.lastZ = kid.root.position.z;
  };

  Town.exit = function () {
    const s = st; if (!s) return; st = null; s.token = null;
    E.offUpdate(s.upd); E.pointerHandler = null; s.kid.speed = s.kidSpeed; s.kid.goal = null; s.kid.root.position.y = 0;
    if (s.fakeT) clearInterval(s.fakeT);
    remotes.forEach((r) => unmountRemote(r));
    if (STATIC.root.parent) STATIC.root.parent.remove(STATIC.root);   // kept for the next visit
    if (s.dyn.parent) E.dispose(s.dyn);
    hideCard(); $("townMap").hidden = true; $("emoteWheel").hidden = true; hud(false); E.resetFog();
  };
  function hud(on) { const d = $("dock"); if (d) d.hidden = !on; }

  /* ---------------- The front-door scene ---------------- */
  async function intro(s) {
    const kid = s.kid, tk = s.token, ok = () => st === s && s.token === tk && s.intro, w = (sec) => E.wait(sec);
    s.intro = true; s.busy = true;
    kid.place(HOME.x, HOME.z + 1.3, 0); kid.root.position.y = 0.3;
    s.cine = { p: [3.4, 2.6, -5.2], l: [0, 1.9, -13.5] }; snapCam(s);
    await w(0.7); if (!ok()) return;
    s.doorGoal = -1.95; A.sfx.pop && A.sfx.pop();
    await w(0.7); if (!ok()) return;
    await walkLine(s, HOME.x, HOME.z + 3.6); if (!ok()) return;
    kid.react("wave"); if (s.player) A.say(`Good morning, ${s.player.name}! It’s a snow day!`);
    s.cine = { p: [4.4, 3.0, -3.4], l: [0, 1.7, -12.4], follow: true }; s.camRate = 1.4;
    await w(1.5); if (!ok()) return;
    await walkLine(s, PLACES.home.ent[0], PLACES.home.ent[1]); if (!ok()) return;
    s.doorGoal = 0; s.yaw = INTRO_YAW; s.camRate = 1.3; kid.faceTo(INTRO_YAW);
    endIntro(s);
  }
  const INTRO_YAW = 1.4;
  function endIntro(s) {
    if (!s.intro) return; s.intro = false; s.busy = false; s.cine = null; s.doorGoal = 0;
    SD.UI.banner("Tap the snow to walk!", 7000, true);
  }
  function skipIntro() {
    const s = st; if (!s || !s.intro) return;
    s.intro = false; s.busy = false; s.cine = null; s.doorGoal = 0; s.path = null; s.onArrive = null;
    s.kid.place(PLACES.home.ent[0], PLACES.home.ent[1], 0); s.yaw = INTRO_YAW; s.camRate = 4; snapCam(s);
    SD.UI.banner("Tap the snow to walk!", 7000, true);
  }
  function walkLine(s, x, z) { return new Promise((r) => { s.path = [{ x, z }]; s.onArrive = r; s.kid.goal = null; }); }

  /* ---------------- Walking ---------------- */
  function walkTo(s, x, z, onArrive) {
    const p = s.kid.root.position;
    if (s.goRes) { const r = s.goRes; s.goRes = null; r(false); }
    s.path = findPath(p.x, p.z, x, z); s.onArrive = onArrive || null; s.kid.goal = null; s.steer = false;
    const end = s.path[s.path.length - 1]; s.mark.position.set(end.x, 0.06, end.z); s.markT = 1;
    if (!s.walked) { s.walked = true; SD.UI.banner(""); }
    return end;
  }
  function stop(s) { if (s.goRes) { const r = s.goRes; s.goRes = null; r(false); } s.path = null; s.onArrive = null; s.kid.goal = null; s.markT = 0; }
  /** Walk to a place's entrance ("home" or a game id). Resolves true on arrival, false if interrupted. */
  Town.goTo = function (id) {
    const s = st, pl = PLACES[id]; if (!s || !pl) return Promise.resolve(false);
    hideCard();
    return new Promise((res) => {
      const p = s.kid.root.position, path = findPath(p.x, p.z, pl.ent[0], pl.ent[1]);
      if (pathLen(p.x, p.z, path) > 46 && !s.noHop) {   // far away: a quick snow-puff hop
        s.busy = true; stop(s); s.kid.react("hop"); burst(s, p.x, 0.8, p.z, 14); A.sfx.whoosh && A.sfx.whoosh();
        const tk = s.token;
        E.wait(0.45).then(() => {
          if (st !== s || s.token !== tk) return res(false);
          const f = Math.atan2(pl.dir[0], pl.dir[1]); s.kid.place(pl.ent[0] - pl.dir[0] * 2.6, pl.ent[1] - pl.dir[1] * 2.6, f); s.yaw = f; snapCam(s);
          burst(s, s.kid.root.position.x, 0.8, s.kid.root.position.z, 14); s.kid.react("hop"); s.busy = false; s.armed[id] = true;
          walkTo(s, pl.ent[0], pl.ent[1], () => { s.goRes = null; res(true); }); s.goal = id; s.goRes = res;
        });
        return;
      }
      s.armed[id] = true; walkTo(s, pl.ent[0], pl.ent[1], () => { s.goRes = null; res(true); }); s.goal = id; s.goRes = res;
    });
  };
  const near = (s, pl, r) => Math.hypot(s.kid.root.position.x - pl.ent[0], s.kid.root.position.z - pl.ent[1]) < r;

  function pointer(s, e) {
    if (e.type === "down") {
      if (s.intro) { skipIntro(); return; }
      if (s.busy || s.cine) return;
      $("emoteWheel").hidden = true;
      // a landmark pin or a sign: walk to that entrance
      for (const pn of s.pins) {
        const pl = PLACES[pn.id];
        E.toScreen(pn.sp.position, scr); const d1 = scr.behind ? 1e9 : Math.hypot(scr.x - e.x, scr.y - e.y);
        E.toScreen(pl.signPos, scr); const d2 = scr.behind ? 1e9 : Math.hypot(scr.x - e.x, scr.y - e.y);
        const dist = E.camera.position.distanceTo(pn.sp.position), px = pn.sp.scale.y / dist * window.innerHeight / (2 * Math.tan(E.camera.fov * Math.PI / 360));
        if (d1 < Math.max(48, px * 0.6) || (d2 < 64 && dist < 48)) { A.sfx.tap(); Town.goTo(pn.id); return; }
      }
      for (const o of s.inter) {
        tmpV.set(o.it.pos[0], o.it.pos[1], o.it.pos[2]); E.toScreen(tmpV, scr);
        if (!scr.behind && Math.hypot(scr.x - e.x, scr.y - e.y) < 70 && E.camera.position.distanceTo(tmpV) < 40) { A.sfx.tap(); hideCard(); walkTo(s, o.it.stand[0], o.it.stand[1], () => { s.kid.faceTo(Math.atan2(o.it.pos[0] - s.kid.root.position.x, o.it.pos[2] - s.kid.root.position.z)); o.t = 1; o.it.onUse(s.kid, o, s); }); return; }
      }
      const g = e.ground(); if (!g) return;
      hideCard();
      for (const id of GAME_IDS) if (Math.hypot(g.x - PLACES[id].ent[0], g.z - PLACES[id].ent[1]) < 2.2) { A.sfx.tap(); Town.goTo(id); s.press = null; return; }
      const end = walkTo(s, g.x, g.z); s.goal = null; void end;
      s.press = { x: e.x, y: e.y, x0: e.x, y0: e.y, t: 0, steer: false };
    } else if (e.type === "move") { if (s.press) { s.press.x = e.x; s.press.y = e.y; } }
    else if (e.type === "up") { if (s.press && s.press.steer) stop(s); s.press = null; s.steer = false; }
  }

  function burst(s, x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const k = s.puffI = (s.puffI + 1) % s.puffV.length, v = s.puffV[k], a = Math.random() * 6.28, sp = n > 3 ? U.rand(0.8, 2.4) : U.rand(0.2, 0.7);
      v.life = v.max = U.rand(0.45, 0.8); v.vx = Math.sin(a) * sp; v.vz = Math.cos(a) * sp; v.vy = U.rand(0.5, n > 3 ? 2.6 : 1.1); v.size = n > 3 ? U.rand(0.35, 0.6) : U.rand(0.18, 0.3);
      s.puffs.geometry.attributes.position.setXYZ(k, x + Math.sin(a) * 0.15, y, z + Math.cos(a) * 0.15);
    }
  }

  /* ---------------- Camera ---------------- */
  const CAM_D = 11, CAM_H = 6.4, FOG_FAR = 56, LOD_HOUSE = 23;
  /** Far houses become simple cabins; chunks past the fog are not drawn at all. */
  function cull(s) {
    const c = E.camera.position;
    STATIC.lods.forEach((l) => { const near = Math.hypot(l.x - c.x, l.z - c.z) < (l.hi.visible ? LOD_HOUSE + 3 : LOD_HOUSE); l.hi.visible = near; l.lo.visible = !near; });
    STATIC.chunks.forEach((m) => { const b = m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius < FOG_FAR; });
  }
  function hidden(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    for (let i = 0; i < tall.length; i++) {
      const o = tall[i]; let t;
      if (o.r != null) { t = U.clamp(((o.x - ax) * dx + (o.z - az) * dz) / len2, 0, 1); if (Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) > o.r + 0.3) continue; }
      else {
        let t0 = 0, t1 = 1; const x0 = o.x - o.hw - 0.15, x1 = o.x + o.hw + 0.15, z0 = o.z - o.hd - 0.15, z1 = o.z + o.hd + 0.15;
        if (Math.abs(dx) < 1e-6) { if (ax < x0 || ax > x1) continue; } else { const a = (x0 - ax) / dx, b = (x1 - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
        if (Math.abs(dz) < 1e-6) { if (az < z0 || az > z1) continue; } else { const a = (z0 - az) / dz, b = (z1 - az) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
        if (t0 > t1) continue; t = t1;
      }
      if (ay + (by - ay) * t < o.h + 0.3) return true;
    }
    return false;
  }
  const CAM_S = [1, 0.86, 0.72, 0.58, 0.46, 0.36];
  function camPose(s, sc, out, look) {
    const p = s.kid.root.position, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), d = CAM_D * sc, y = CAM_H * (0.55 + 0.45 * sc) + (1 - sc) * 5.2;
    out.set(p.x - fx * d, p.y + y, p.z - fz * d); if (look) look.set(p.x + fx * 2.4 * sc, p.y + 1.5, p.z + fz * 2.4 * sc);
  }
  function camGoal(s) {
    const p = s.kid.root.position;
    for (let i = 0; i < CAM_S.length; i++) { camPose(s, CAM_S[i], tmpV); if (!hidden(tmpV.x, tmpV.y, tmpV.z, p.x, p.y + 1.6, p.z)) return CAM_S[i]; }
    return 0.3;
  }
  function snapCam(s) {
    if (s.cine) { camP.set(s.cine.p[0], s.cine.p[1], s.cine.p[2]); camL.set(s.cine.l[0], s.cine.l[1], s.cine.l[2]); }
    else { s.camS = camGoal(s); camPose(s, s.camS, camP, camL); }
    pushCam();
  }
  function pushCam() { arrP[0] = camP.x; arrP[1] = camP.y; arrP[2] = camP.z; arrL[0] = camL.x; arrL[1] = camL.y; arrL[2] = camL.z; E.setCamera(arrP, arrL, true); }

  /* ---------------- Every frame ---------------- */
  function update(s, dt, t) {
    const kid = s.kid, p = kid.root.position; s.t += dt;
    // --- input: hold-and-drag or keys steer; a tap follows its path
    let sx = 0, sz = 0, steering = false;
    if (s.live()) {
      if (s.press) {
        s.press.t += dt;
        if (!s.press.steer && (s.press.t > 0.32 || Math.hypot(s.press.x - s.press.x0, s.press.y - s.press.y0) > 18)) { s.press.steer = true; s.path = null; s.onArrive = null; s.markT = 0; }
        if (s.press.steer) {
          ndc.set(s.press.x / window.innerWidth * 2 - 1, -(s.press.y / window.innerHeight) * 2 + 1); ray.setFromCamera(ndc, E.camera);
          if (ray.ray.intersectPlane(plane, hitV)) { const dx = hitV.x - p.x, dz = hitV.z - p.z, d = Math.hypot(dx, dz); if (d > 0.7) { sx = dx / d; sz = dz / d; } steering = true; }
        }
      }
      const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), kz = (keys.u ? 1 : 0) - (keys.d ? 1 : 0);
      if (kx || kz) {
        const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), n = Math.hypot(kx, kz);
        sx = (fx * kz - fz * kx) / n; sz = (fz * kz + fx * kx) / n; steering = true;
        if (s.path) { s.path = null; s.onArrive = null; s.markT = 0; } hideCard(true);
        if (!s.walked) { s.walked = true; SD.UI.banner(""); }
      }
    }
    if (steering) {
      s.steer = true; s.goal = null;
      let gx = 0, gz = 0;
      if (sx || sz) {
        if (!blocked(p.x + sx * 0.6, p.z + sz * 0.6)) { gx = sx; gz = sz; }
        else if (Math.abs(sx) > 0.25 && !blocked(p.x + Math.sign(sx) * 0.6, p.z)) gx = Math.sign(sx);
        else if (Math.abs(sz) > 0.25 && !blocked(p.x, p.z + Math.sign(sz) * 0.6)) gz = Math.sign(sz);
      }
      if (gx || gz) { if (!kid.goal) kid.goal = { x: 0, z: 0, r: NOOP }; kid.goal.x = p.x + gx * 1.5; kid.goal.z = p.z + gz * 1.5; } else kid.goal = null;
    } else if (s.steer) { s.steer = false; kid.goal = null; }
    else if (s.path && !kid.goal) {
      if (s.path.length) { const n = s.path.shift(); if (Math.hypot(n.x - p.x, n.z - p.z) > 0.04) kid.goal = { x: n.x, z: n.z, r: NOOP }; }
      if (!kid.goal && !s.path.length) { const f = s.onArrive; s.path = null; s.onArrive = null; s.markT = 0; if (f) f(); }
    }
    if (!s.intro && blocked(p.x, p.z) && !s.path) { const f = nearestFree(p.x, p.z); p.x = f[0]; p.z = f[1]; }
    // the porch deck and its step
    const lz = p.z - HOME.z, lx = Math.abs(p.x - HOME.x), gy = lx < 1.8 && lz < 4.45 && lz > 0 ? 0.3 : lx < 1.3 && lz < 4.75 && lz > 0 ? 0.15 : 0;
    p.y += (gy - p.y) * Math.min(1, dt * 14);

    // --- how far the kid moved: camera heading, footprints, puffs
    const mx = p.x - s.lastX, mz = p.z - s.lastZ, moved = Math.hypot(mx, mz); s.lastX = p.x; s.lastZ = p.z;
    const walking = moved > dt * 0.6 && dt > 0;
    if (walking) {
      s.idleT = 0;
      const h = Math.atan2(mx, mz), d = angDiff(h, s.yaw), ad = Math.abs(d);
      if (!s.cine && !s.intro) s.yaw += d * Math.min(1, dt * (ad > 2.3 ? 0.3 : ad < 0.2 ? 0.6 : 1.25) * (E.reduceMotion ? 0.6 : 1));
      s.stepD += moved;
      if (s.stepD > 0.62 && p.y < 0.1) {
        s.stepD = 0; s.foot = (s.foot + 1) % s.footAge.length; const side = s.foot % 2 ? 0.16 : -0.16, fx = p.x + Math.cos(h) * side, fz = p.z - Math.sin(h) * side;
        s.footAge[s.foot] = 0; const fp = s.footPos[s.foot]; fp[0] = fx; fp[1] = fz; fp[2] = h;
        burst(s, fx, 0.1, fz, 1);
      }
    } else s.idleT += dt;
    for (let i = 0; i < s.footAge.length; i++) {
      const a = s.footAge[i]; if (a > 12) continue; s.footAge[i] = a + dt;
      const k = a > 9 ? Math.max(0, 1 - (a - 9) / 3) : 1, fp = s.footPos[i];
      M4.compose(V3.set(fp[0], 0.045, fp[1]), Q4.setFromEuler(EU.set(-Math.PI / 2, fp[2], 0, "YXZ")), SC.set(0.2 * k, 0.33 * k, 1)); s.feet.setMatrixAt(i, M4); s.feet.instanceMatrix.needsUpdate = true;
    }
    const pa = s.puffs.geometry.attributes.position, sa = s.puffs.geometry.attributes.sa; let anyP = false;
    for (let i = 0; i < s.puffV.length; i++) {
      const v = s.puffV[i]; if (v.life <= 0) { if (sa.getY(i) !== 0) { sa.setXY(i, 0, 0); anyP = true; } continue; }
      v.life -= dt; v.vy -= dt * 2.2; const k = Math.max(0, v.life / v.max);
      pa.setXYZ(i, pa.getX(i) + v.vx * dt, Math.max(0.05, pa.getY(i) + v.vy * dt), pa.getZ(i) + v.vz * dt); sa.setXY(i, v.size * (1.6 - 0.6 * k), k * 0.85); anyP = true;
    }
    if (anyP) { pa.needsUpdate = true; sa.needsUpdate = true; }

    // --- door, rings, pins, marker
    s.door.rotation.y += (s.doorGoal - s.door.rotation.y) * Math.min(1, dt * 4);
    const pulse = E.reduceMotion ? 0.7 : 0.62 + 0.2 * Math.sin(t * 2.2);
    s.ringMat.opacity = pulse;
    s.pins.forEach((pn) => {
      if (!E.reduceMotion) pn.ring.scale.setScalar(1 + 0.05 * Math.sin(t * 2.2 + pn.ph));
      const d = Math.hypot(E.camera.position.x - pn.sp.position.x, E.camera.position.z - pn.sp.position.z), k = U.clamp(d / 26, 0.62, 1.9); pn.sp.scale.set(2.5 * k, 3.1 * k, 1); pn.sp.material.opacity = U.clamp((d - 9) / 5, 0, 1);
      pn.sp.position.y = pn.y - 2.2 * U.clamp((30 - d) / 16, 0, 1) + (E.reduceMotion ? 0 : Math.sin(t * 1.5 + pn.ph) * 0.22);
    });
    if (s.markT > 0) { s.mark.visible = true; s.mark.material.opacity = 0.75; s.mark.scale.setScalar(1 + 0.18 * Math.sin(t * 6)); if (!s.path) s.markT = 0; }
    else if (s.mark.visible) { s.mark.material.opacity -= dt * 3; if (s.mark.material.opacity <= 0) s.mark.visible = false; }

    // --- entrances: the Play card
    if (s.live() && !s.intro) for (let i = 0; i < GAME_IDS.length; i++) {
      const id = GAME_IDS[i], pl = PLACES[id], d = Math.hypot(p.x - pl.ent[0], p.z - pl.ent[1]);
      if (d > 3.6) { s.armed[id] = true; if (s.card === id) hideCard(); }
      else if (d < 1.5 && s.armed[id] && (!s.path || s.goal === id) && (!walking || s.steer || d < 0.2)) { s.armed[id] = false; if (s.steer) { kid.goal = null; if (s.press) s.press = null; s.steer = false; } showCard(s, id); }
    }
    // --- secrets
    s.secrets.forEach((o) => {
      if (o.found || !o.obj) return;
      o.obj.rotation.y = t * 1.6; o.obj.position.y = 1.25 + Math.sin(t * 2 + o.sec.pos[0]) * 0.14;
      if (s.live() && Math.hypot(p.x - o.sec.pos[0], p.z - o.sec.pos[1]) < (o.sec.radius || 1.5)) {
        o.found = true; burst(s, o.sec.pos[0], 1.2, o.sec.pos[1], 16); E.dispose(o.obj); o.obj = null;
        if (!o.sec.repeat) { s.mem.found.ids.push(o.sec.id); remember(s.player); }
        try { o.sec.onFind && o.sec.onFind(kid, o.sec, s); } catch (err) { console.error(err); }
      }
    });
    s.inter.forEach((o) => { if (o.it.update) o.it.update(o, dt, t, s); });

    // --- hint arrow toward the nearest game the player hasn't visited yet
    s.hintT -= dt;
    if (s.hintT <= 0) {
      s.hintT = 0.6; s.hintTo = null; let best = 1e9;
      if (!s.intro && !s.card) GAME_IDS.forEach((id) => { if (s.mem.seen[id]) return; const pl = PLACES[id], d = Math.hypot(p.x - pl.ent[0], p.z - pl.ent[1]); if (d < best) { best = d; s.hintTo = pl; } });
      if (s.hintTo && best > 5) { const path = findPath(p.x, p.z, s.hintTo.ent[0], s.hintTo.ent[1]); let q = path[0]; for (let i = 0; i < path.length && Math.hypot(path[i].x - p.x, path[i].z - p.z) < 3; i++) q = path[Math.min(path.length - 1, i + 1)]; s.hintA = Math.atan2(q.x - p.x, q.z - p.z); } else s.hintTo = null;
    }
    const hv = s.hintTo && s.live();
    s.hint.material.opacity += ((hv ? 0.7 + 0.25 * Math.sin(t * 3) : 0) - s.hint.material.opacity) * Math.min(1, dt * 5); s.hint.visible = s.hint.material.opacity > 0.02;
    if (s.hint.visible && s.hintA != null) { const r = 1.75 + (E.reduceMotion ? 0 : 0.14 * Math.sin(t * 3)); s.hint.position.set(p.x + Math.sin(s.hintA) * r, 0.07, p.z + Math.cos(s.hintA) * r); s.hint.rotation.y = s.hintA + Math.PI; }

    updateRemotes(s, dt, t);
    s.cullT -= dt; if (s.cullT <= 0) { s.cullT = 0.25; cull(s); }

    // --- camera
    if (s.cine) { wantP.set(s.cine.p[0], s.cine.p[1], s.cine.p[2]); if (s.cine.follow) wantL.set(p.x, p.y + 1.6, p.z); else wantL.set(s.cine.l[0], s.cine.l[1], s.cine.l[2]); }
    else { const g = camGoal(s); s.camS += (g - s.camS) * Math.min(1, dt * (g < s.camS ? 5 : 1.2)); camPose(s, s.camS, wantP, wantL); s.cardK += ((s.card ? 1 : 0) - s.cardK) * Math.min(1, dt * 3); wantL.y -= 2.6 * s.cardK; wantP.y += 1.2 * s.cardK; }
    s.camRate += (4 - s.camRate) * Math.min(1, dt * 0.5);
    const k = 1 - Math.exp(-dt * s.camRate); camP.lerp(wantP, k); camL.lerp(wantL, k); pushCam();
    E.snowAt(p.x, p.z + 4);
  }
  const NOOP = function () {};

  /* ---------------- Play card ---------------- */
  function showCard(s, id) {
    const pl = PLACES[id], arrived = s.goal === id ? s.onArrive : null; s.onArrive = null; if (arrived) s.goRes = null;
    s.card = id; stop(s); if (arrived) arrived(); s.kid.faceTo(Math.atan2(pl.dir[0], pl.dir[1]));
    if (!s.mem.seen[id]) { s.mem.seen[id] = true; remember(s.player); refreshMap(s); }
    $("tcIcon").textContent = pl.icon; $("tcName").textContent = pl.name; $("tcBlurb").textContent = pl.blurb || "";
    $("townCard").hidden = false; s.kid.react("hop"); A.sfx.pop && A.sfx.pop();
    A.say(`${pl.name}. ${pl.blurb || ""} Do you want to play?`);
  }
  function hideCard(quiet) { if (st) st.card = null; const c = $("townCard"); if (c && !c.hidden) { c.hidden = true; if (!quiet) A.hush && A.hush(); } }
  $("tcPlay").onclick = () => { const s = st; if (!s || !s.card) return; const id = s.card; A.sfx.tap(); hideCard(); if (s.opts.onPlay) s.opts.onPlay(id); };
  $("tcNo").onclick = () => { A.sfx.tap(); hideCard(); };

  /* ---------------- Map overlay ---------------- */
  const MAPV = { x: -49, z: -27, w: 92, h: 62 };
  function mapSvg() {
    const o = [], r = (x, z, w, h, f, rx) => o.push(`<rect x="${x}" y="${z}" width="${w}" height="${h}" rx="${rx || 0}" fill="${f}"/>`);
    o.push(`<defs><linearGradient id="tmSnow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3effc"/></linearGradient><clipPath id="tmClip"><rect x="-46" y="-24" width="86" height="56" rx="9"/></clipPath></defs>`);
    r(MAPV.x, MAPV.z, MAPV.w, MAPV.h, "#cfe1f6"); o.push(`<rect x="-46" y="-24" width="86" height="56" rx="9" fill="url(#tmSnow)" stroke="#1d2b4f" stroke-width=".5"/><g clip-path="url(#tmClip)">`);
    o.push(`<circle cx="${HILL.x}" cy="${HILL.z}" r="${HILL.R}" fill="#d3e2f5" stroke="#a9c0e0" stroke-width=".6"/><circle cx="${HILL.x - 2}" cy="${HILL.z - 1}" r="13" fill="#eef4fc"/><path d="M35 -8 L46 -8" stroke="#d93a48" stroke-width=".7" stroke-dasharray="1.2 1"/>`);
    r(-48, -4.7, 92, 9.4, "#e6edf7"); r(-48, -3, 92, 6, "#b9c8de"); o.push(`<path d="M-46 0 H42" stroke="#fff" stroke-width=".5" stroke-dasharray="2.4 2"/>`);
    [[-15.4, 4.7, 2.8, 6], [10.6, 4.7, 2.8, 3], [-34.4, -8.4, 2.8, 3.7], [-2.4, 4.7, 2.8, 9], [-1.2, -11, 2.4, 6.3]].forEach((a) => r(a[0], a[1], a[2], a[3], "#dbe5f3", 1));
    o.push(`<path d="M12 7 L17 16" stroke="#dbe5f3" stroke-width="2.4" stroke-linecap="round"/>`);
    o.push(`<ellipse cx="${POND.x}" cy="${POND.z}" rx="${POND.r}" ry="${POND.r}" fill="#bfe3f7" stroke="#8fc3e6" stroke-width=".6"/><path d="M20 22 l5 -2 M22 27 l6 -1.6" stroke="#fff" stroke-width=".5" stroke-linecap="round"/><rect x="26" y="24.6" width="3" height="2.6" fill="#39a6c4" stroke="#1d2b4f" stroke-width=".3"/>`);
    r(-21, 16.6, 3, 8.8, "#f4f8ff", 1.4); r(-10, 16.6, 3, 8.8, "#f4f8ff", 1.4); o.push(`<rect x="-21" y="16.6" width="3" height="8.8" rx="1.4" fill="none" stroke="#d93a48" stroke-width=".5"/><rect x="-10" y="16.6" width="3" height="8.8" rx="1.4" fill="none" stroke="#3f8fe0" stroke-width=".5"/>`);
    o.push(`<circle cx="-1" cy="17.4" r="3" fill="#3f9c70" stroke="#1d2b4f" stroke-width=".4"/><circle cx="-1" cy="17.4" r="1.9" fill="#fff"/>`);
    [[-41.6, -12.2, 1.7], [-29.6, -17.5, 1.2], [-30.2, -12, 0.9], [-36, -13.6, 0.8]].forEach(([x, z, s]) => o.push(`<circle cx="${x}" cy="${z}" r="${s}" fill="#fff" stroke="#9db7dc" stroke-width=".35"/>`));
    r(-41.2, -21, 5.6, 4, "#8a6bd6", 0.6); r(27, -17.8, 4.8, 3.6, "#d4514c", 0.6); r(9.7, 8.6, 4.6, 3, "#ff8a3d", 0.6);
    const cols = ["#c9554a", "#4f86c9", "#d6a23c", "#3fae8c", "#8a6bd6"];
    HOUSES.forEach(([x, z, ry], i) => { const f = Math.cos(ry); o.push(`<g transform="translate(${x} ${z})"><rect x="-5" y="-2.5" width="10" height="5" rx=".7" fill="${cols[i]}" stroke="#1d2b4f" stroke-width=".4"/><rect x="-5" y="-2.5" width="10" height="2.5" rx=".7" fill="#fff" opacity=".8"/><rect x="-1.6" y="${f > 0 ? 2.5 : -4.3}" width="3.2" height="1.8" fill="#9a6a3e"/></g>`); });
    seed = 5; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, x = -3 + Math.sin(a) * (41.5 + rnd() * 2), z = 4 + Math.cos(a) * (26.5 + rnd() * 2); if (Math.abs(z) < 7 || Math.hypot(x - HILL.x, z - HILL.z) < HILL.R) continue; o.push(`<circle cx="${x.toFixed(1)}" cy="${z.toFixed(1)}" r="1.3" fill="#2f7d5b"/><circle cx="${(x - 0.3).toFixed(1)}" cy="${(z - 0.4).toFixed(1)}" r=".7" fill="#fff"/>`); }
    o.push("</g>");
    return `<svg viewBox="${MAPV.x} ${MAPV.z} ${MAPV.w} ${MAPV.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${o.join("")}</svg>`;
  }
  const MAP_AT = { home: [0, -11.5], snowball: [-14, 19], snowman: [-36, -13], sled: [35.5, -11], fishing: [24.5, 23], cocoa: [7.5, 10.5] };
  const mapPos = (x, z) => `left:${((x - MAPV.x) / MAPV.w * 100).toFixed(2)}%;top:${((z - MAPV.z) / MAPV.h * 100).toFixed(2)}%`;
  function refreshMap(s) {
    const box = $("tmArt"); if (!box) return;
    if (!box.dataset.done) { box.innerHTML = mapSvg() + '<div id="tmSpots"></div><div class="tm-you" id="tmYou"><img alt="You are here"></div>'; box.dataset.done = "1"; }
    const spots = $("tmSpots"); spots.innerHTML = "";
    ["home"].concat(GAME_IDS).forEach((id) => {
      const pl = PLACES[id], b = document.createElement("button"); b.className = "tm-spot" + (id !== "home" && !s.mem.seen[id] ? " new" : ""); b.style.cssText = mapPos(MAP_AT[id][0], MAP_AT[id][1]);
      b.innerHTML = `<span class="tm-ic" aria-hidden="true">${pl.icon}</span><span class="tm-lb">${U.esc(pl.name)}</span>`;
      b.onclick = () => { A.sfx.tap(); $("townMap").hidden = true; A.say(pl.name); Town.goTo(id); };
      spots.appendChild(b);
    });
  }
  function openMap() {
    const s = st; if (!s || s.busy || s.intro) return; A.sfx.tap(); hideCard(); stop(s); s.press = null; $("emoteWheel").hidden = true;
    refreshMap(s); const p = s.kid.root.position, you = $("tmYou"); you.style.cssText = mapPos(p.x, p.z);
    try { you.firstChild.src = SD.Kid.portrait(s.kid.look, 88); } catch (e) { /* no portrait: the ring alone marks the spot */ }
    $("townMap").hidden = false; A.say("Where do you want to go?");
  }
  $("mapBtn").onclick = openMap;
  $("tmClose").onclick = () => { A.sfx.tap(); $("townMap").hidden = true; };
  $("townMap").addEventListener("pointerdown", (e) => { if (e.target.id === "townMap") $("townMap").hidden = true; });

  /* ---------------- Emotes ---------------- */
  Town.emote = function (name) {
    const s = st; if (!s) return; const k = s.kid;
    if (typeof k.emote === "function") k.emote(name); else k.react(name === "cheer" || name === "hop" || name === "wave" ? name : "wave");
    if (name === "cheer") A.sfx.cheer && A.sfx.cheer(); else A.sfx.pop && A.sfx.pop();
    if (name !== "wave") burst(s, k.root.position.x, 0.2, k.root.position.z, 8);
    s.lastEmote = name; if (Town.onEmote) Town.onEmote(name);   // a presence adapter can send this on
  };
  $("emoteBtn").onclick = () => { if (!st || st.busy) return; A.sfx.tap(); const w = $("emoteWheel"); w.hidden = !w.hidden; };
  Array.prototype.forEach.call(document.querySelectorAll("#emoteWheel [data-emote]"), (b) => { b.onclick = () => { $("emoteWheel").hidden = true; if (st && !st.busy) { stop(st); st.kid.faceTo(Math.atan2(E.camera.position.x - st.kid.root.position.x, E.camera.position.z - st.kid.root.position.z)); Town.emote(b.dataset.emote); } }; });
  $("closetBtn").onclick = () => { const s = st; if (!s || s.busy || s.intro) return; A.sfx.tap(); if (s.opts.onCloset) s.opts.onCloset(); };

  /* ---------------- Secrets + things to tap ---------------- */
  Town.addSecret = function (sec) {
    const i = secrets.findIndex((x) => x.id === sec.id); if (i >= 0) secrets.splice(i, 1);
    secrets.push(sec);
    if (st) { const found = !sec.repeat && st.mem.found.ids.includes(sec.id), o = { sec, found, obj: null }; if (!found) { o.obj = sec.make ? sec.make() : E.mesh(snowflakeGeo(), VM()); o.obj.position.set(sec.pos[0], 1.25, sec.pos[1]); st.dyn.add(o.obj); } st.secrets.push(o); }
    return sec;
  };
  Town.addInteractive = function (it) { const i = interactives.findIndex((x) => x.id === it.id); if (i >= 0) interactives.splice(i, 1); interactives.push(it); return it; };
  const flakeFound = (kid, sec, s) => {
    const total = SD.save.addCoins(1); SD.UI.setCoins(total, true); A.sfx.coin(); kid.react("cheer");
    const n = secrets.filter((x) => x.gold && s.mem.found.ids.includes(x.id)).length, all = secrets.filter((x) => x.gold).length;
    SD.UI.toast(n >= all ? "You found every golden snowflake today!" : `A golden snowflake! ${n} of ${all}`); A.say(n >= all ? "You found every golden snowflake today!" : "You found a golden snowflake!");
  };
  [["flake1", [-21.5, -21.6]], ["flake2", [33.4, 27.2]], ["flake3", [-22.2, 29.7]]].forEach(([id, pos]) => Town.addSecret({ id, pos, gold: true, onFind: flakeFound }));
  // the town bell on the gazebo
  Town.addInteractive({
    id: "bell", pos: [-1, 2.5, 14.2], stand: [-1, 12.6],
    build(dyn) {
      const g = new T3.Group(); g.position.set(-1, 3.2, 14.25);
      g.add(E.mesh(E.merge([{ g: cyl(0.03, 0.03, 0.4, 5), c: IRON, p: [0, -0.2, 0] }, { g: cyl(0.16, 0.36, 0.5, 12), c: 0xe2a51c, c2: 0xffe27a, p: [0, -0.62, 0] }, { g: dome(0.17, 10, 4), c: 0xffe27a, p: [0, -0.38, 0] }, { g: cyl(0.4, 0.38, 0.07, 12), c: 0xf2b82e, p: [0, -0.88, 0] }, { g: ball(0.09, 7, 5), c: 0x8a5a14, p: [0, -0.95, 0] }]), VM()));
      dyn.add(g); return g;
    },
    onUse(kid, o) { o.t = 2.2; A.sfx.ding(); setTimeout(() => A.sfx.ding(), 420); kid.react("cheer"); SD.UI.toast("Ding dong!"); },
    update(o, dt, t) { if (o.t > 0) { o.t -= dt; o.obj.rotation.z = Math.sin(t * 9) * 0.5 * Math.min(1, o.t); } else o.obj.rotation.z = 0; }
  });
  // Frosty, the snowman in the front yard, waves back
  Town.addInteractive({
    id: "frosty", pos: [5.6, 1.5, -8.8], stand: [4.4, -7.2], block: [5.6, -8.8, 0.9, 2.4],
    build(dyn) {
      const g = new T3.Group(); g.position.set(5.6, 0, -8.8); g.rotation.y = -0.5;
      const P = [{ g: ball(0.8, 12, 9), c: 0xc9dcf4, c2: 0xffffff, p: [0, 0.66, 0], s: [1, 0.9, 1] }, { g: ball(0.58, 12, 9), c: 0xd3e3f6, c2: 0xffffff, p: [0, 1.6, 0] }, { g: ball(0.42, 12, 9), c: 0xdce9f8, c2: 0xffffff, p: [0, 2.34, 0] },
        { g: cone(0.07, 0.4, 6), c: 0xff8a3d, p: [0, 2.32, 0.55], r: [Math.PI / 2, 0, 0] }, { g: cyl(0.5, 0.5, 0.05, 12), c: 0x24304f, p: [0, 2.66, 0] }, { g: cyl(0.3, 0.32, 0.46, 12), c: 0x24304f, p: [0, 2.9, 0] }, { g: cyl(0.325, 0.325, 0.1, 12), c: 0xd93a48, p: [0, 2.74, 0] },
        { g: new T3.TorusGeometry(0.4, 0.11, 6, 12), c: 0x2f8a57, p: [0, 2.02, 0], r: [Math.PI / 2, 0, 0] }, { g: box(0.2, 0.6, 0.08), c: 0x2f8a57, p: [0.2, 1.74, 0.42], r: [0, 0, 0.2] }, { g: cyl(0.03, 0.04, 0.9, 5), c: 0x5f3d24, p: [-0.85, 1.75, 0], r: [0, 0, 1.0] }];
      [[-0.15, 2.44], [0.15, 2.44]].forEach(([x, y]) => P.push({ g: ball(0.055, 6, 5), c: 0x1d2b4f, p: [x, y, 0.38] }));
      [-0.2, -0.1, 0, 0.1, 0.2].forEach((x) => P.push({ g: ball(0.035, 5, 4), c: 0x1d2b4f, p: [x, 2.2 - 0.04 * Math.cos(x * 8), 0.4] }));
      [1.75, 1.5, 1.25].forEach((y) => P.push({ g: ball(0.06, 6, 5), c: 0x1d2b4f, p: [0, y, 0.56] }));
      g.add(E.mesh(E.merge(P), VM())); g.add(E.blobShadow(1.1));
      const arm = new T3.Group(); arm.position.set(0.5, 1.75, 0); arm.rotation.z = -1.0;
      arm.add(E.mesh(E.merge([{ g: cyl(0.03, 0.04, 0.9, 5), c: 0x5f3d24, p: [0, 0.45, 0] }, { g: ball(0.13, 7, 5), c: 0xd93a48, p: [0, 0.95, 0], s: [1, 1.2, 0.8] }]), VM())); g.add(arm); g.userData.arm = arm;
      dyn.add(g); return g;
    },
    onUse(kid, o) { o.t = 2.4; kid.react("wave"); A.sfx.pop && A.sfx.pop(); SD.UI.toast("Frosty says hi!"); A.say("Hi there!"); },
    update(o, dt, t) { const a = o.obj.userData.arm; if (o.t > 0) { o.t -= dt; const k = Math.min(1, o.t, (2.4 - o.t) * 4); a.rotation.z = -1.0 + k * (0.75 + Math.sin(t * 11) * 0.35); o.obj.rotation.z = Math.sin(t * 5) * 0.04 * k; } else { a.rotation.z = -1.0; o.obj.rotation.z = 0; } }
  });

  /* ---------------- Other kids (multiplayer-ready; nothing here talks to a network) ---------------- */
  Town.addRemote = function (id, look, name) {
    if (remotes.has(id)) Town.removeRemote(id);
    const r = { id, look: SD.Kid.normLook(look), name: String(name || "").slice(0, 14), x: PLACES.home.ent[0], z: PLACES.home.ent[1], f: 0, tx: 0, tz: 0, tf: 0, placed: false, kid: null, low: null, tag: null, full: false, emote: null, hop: 0, mv: 0 };
    r.tx = r.x; r.tz = r.z; remotes.set(id, r); if (st) mountRemote(r); return r;
  };
  Town.updateRemote = function (id, x, z, facing, emote) {
    const r = remotes.get(id); if (!r) return;
    r.tx = x; r.tz = z; if (facing != null) r.tf = facing; if (emote) r.emote = emote;
    if (!r.placed) { r.placed = true; r.x = x; r.z = z; r.f = r.tf; if (r.kid) r.kid.place(x, z, r.f); }
  };
  Town.removeRemote = function (id) { const r = remotes.get(id); if (!r) return; unmountRemote(r); remotes.delete(id); };
  function mountRemote(r) {
    r.low = lowFigure(r.look); r.low.visible = false; st.dyn.add(r.low);
    if (r.name) { r.tag = new T3.Sprite(new T3.SpriteMaterial({ map: tagTex(r.name), transparent: true, depthWrite: false })); r.tag.scale.set(2.3, 0.575, 1); r.tag.renderOrder = 6; st.dyn.add(r.tag); }
    r.full = false; r.kid = null;
  }
  function unmountRemote(r) {
    if (r.kid) { r.kid.dispose(); r.kid = null; } if (r.low) { E.dispose(r.low); r.low = null; } if (r.tag) { E.dispose(r.tag); r.tag = null; } r.full = false;
  }
  const lodList = [];
  function updateRemotes(s, dt, t) {
    if (!remotes.size) return;
    const kp = s.kid.root.position, cam = E.camera.position;
    s.lodT -= dt;
    if (s.lodT <= 0) {   // re-rank a few times a second: the nearest FULL_MAX are full kids
      s.lodT = 0.4; lodList.length = 0; remotes.forEach((r) => { r.d = Math.hypot(r.x - kp.x, r.z - kp.z); lodList.push(r); }); lodList.sort((a, b) => a.d - b.d);
      lodList.forEach((r, i) => {
        const full = i < FULL_MAX && r.d < FULL_DIST;
        if (full && !r.kid) { r.kid = new SD.Kid.Kid(r.look, { parent: s.dyn, lod: 1 }); r.kid.place(r.x, r.z, r.f); }
        if (r.kid) r.kid.root.visible = full; r.low.visible = !full; r.full = full;
      });
    }
    remotes.forEach((r) => {
      if (!r.low) return;
      const dx = r.tx - r.x, dz = r.tz - r.z, d = Math.hypot(dx, dz);
      if (r.full && r.kid) {
        const K = r.kid;
        if (d > 12) K.place(r.tx, r.tz, r.tf);
        else if (d > 0.15) { K.speed = U.clamp(d / 0.3, 2.2, 7.5); if (!K.goal) K.goal = { x: r.tx, z: r.tz, r: NOOP }; else { K.goal.x = r.tx; K.goal.z = r.tz; } }
        else if (!K.goal) K.faceTo(r.tf);
        if (r.emote) { if (typeof K.emote === "function") K.emote(r.emote); else K.react(/^(cheer|hop|wave|oops|sad)$/.test(r.emote) ? r.emote : "wave"); r.emote = null; }
        K.update(dt); r.x = K.root.position.x; r.z = K.root.position.z; r.f = K.facing;
      } else {
        if (d > 12) { r.x = r.tx; r.z = r.tz; } else { const k = Math.min(1, dt * 5); r.x += dx * k; r.z += dz * k; }
        if (d > 0.15) r.f += angDiff(Math.atan2(dx, dz), r.f) * Math.min(1, dt * 8); else r.f += angDiff(r.tf, r.f) * Math.min(1, dt * 8);
        r.mv += ((d > 0.15 ? 1 : 0) - r.mv) * Math.min(1, dt * 8);
        if (r.emote) { r.hop = 0.5; r.emote = null; } if (r.hop > 0) r.hop -= dt;
        r.low.position.set(r.x, Math.abs(Math.sin(t * 9 + r.tx)) * 0.09 * r.mv + (r.hop > 0 ? Math.sin((0.5 - r.hop) / 0.5 * Math.PI) * 0.5 : 0), r.z); r.low.rotation.y = r.f;
      }
      if (r.tag) { r.tag.position.set(r.x, (SD.Kid.HEAD_Y || 2.1) + 0.95, r.z); r.tag.visible = Math.hypot(r.x - cam.x, r.z - cam.z) < 38; }
    });
  }

  Town.stats = function () { const i = E.renderer.info.render; let full = 0; remotes.forEach((r) => { if (r.full) full++; }); return { calls: i.calls, triangles: i.triangles, remotes: remotes.size, full }; };

  /* ---------------- Test hooks ---------------- */
  const fake = [];
  Town.test = {
    /** Walk (no hop) to "home", a game id, a secret id, or [x, z]. Resolves when the kid gets there. */
    walkTo(name) {
      const s = st; if (!s) return Promise.resolve(false); skipIntro();
      const sec = secrets.find((x) => x.id === name), pl = PLACES[name], to = Array.isArray(name) ? name : sec ? sec.pos : pl ? pl.ent : null; if (!to) return Promise.resolve(false);
      hideCard(true);
      return new Promise((r) => { if (pl) { s.armed[name] = true; s.goal = name; } else s.goal = null; walkTo(s, to[0], to[1], () => r(true)); if (pl) s.goal = name; });
    },
    /** Jump next to a place (2.6 units before its entrance), camera behind the kid. */
    teleport(name, back) {
      const s = st, pl = PLACES[name]; if (!s || !pl) return false; skipIntro(); stop(s); hideCard(true);
      const b = back == null ? 2.6 : back, f = Math.atan2(pl.dir[0], pl.dir[1]), q = nearestFree(pl.ent[0] - pl.dir[0] * b, pl.ent[1] - pl.dir[1] * b);
      s.kid.place(q[0], q[1], f); s.yaw = f; s.lastX = q[0]; s.lastZ = q[1]; snapCam(s); s.armed[name] = true; return true;
    },
    /** Put the kid at x, z looking along yaw (radians; 0 = south). */
    place(x, z, yaw) { const s = st; if (!s) return; skipIntro(); stop(s); s.kid.place(x, z, yaw || 0); s.yaw = yaw || 0; s.lastX = x; s.lastZ = z; snapCam(s); },
    tap(x, z) { const s = st; if (!s) return; skipIntro(); walkTo(s, x, z); },
    skipIntro,
    /** n fake kids who wander the town through the same calls a presence adapter would make (10 updates a second). */
    fakeRemotes(n) {
      const s = st; fake.splice(0).forEach((f) => Town.removeRemote(f.id)); if (s && s.fakeT) { clearInterval(s.fakeT); s.fakeT = null; }
      if (!s || !n) return 0;
      const names = ["Ava", "Liam", "Mia", "Noah", "Zoe", "Eli", "Ruby", "Max", "Ivy", "Leo", "Nora", "Sam", "Lily", "Owen", "Ella", "Finn"];
      const p = s.kid.root.position;
      for (let i = 0; i < n; i++) { const id = "fake" + i, q = nearestFree(p.x + Math.sin(i * 2.4) * (3 + i * 0.9), p.z + Math.cos(i * 2.4) * (3 + i * 0.9)); Town.addRemote(id, SD.Kid.randomLook(), names[i % names.length]); fake.push({ id, x: q[0], z: q[1], f: 0, path: [], wait: i * 0.3 }); Town.updateRemote(id, q[0], q[1], 0); }
      s.fakeT = setInterval(() => {
        if (st !== s) return;
        fake.forEach((f) => {
          if (f.wait > 0) { f.wait -= 0.1; if (f.wait <= 0 && Math.random() < 0.3) Town.updateRemote(f.id, f.x, f.z, f.f, U.pick(["wave", "cheer", "hop"])); return; }
          if (!f.path.length) { const k = s.kid.root.position, q = nearestFree(k.x + U.rand(-14, 14), k.z + U.rand(-12, 12)); f.path = findPath(f.x, f.z, q[0], q[1]); }
          const n = f.path[0], dx = n.x - f.x, dz = n.z - f.z, d = Math.hypot(dx, dz), stp = 0.36;
          if (d <= stp) { f.x = n.x; f.z = n.z; f.path.shift(); if (!f.path.length) f.wait = U.rand(0.6, 2.5); } else { f.x += dx / d * stp; f.z += dz / d * stp; f.f = Math.atan2(dx, dz); }
          Town.updateRemote(f.id, f.x, f.z, f.f);
        });
      }, 100);
      return n;
    },
    state() { const s = st; if (!s) return null; const p = s.kid.root.position; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), card: s.card, intro: s.intro, walking: !!(s.path || s.kid.goal), seen: Object.keys(s.mem.seen), found: s.mem.found.ids.slice() }; },
    findPath, blocked, nearestFree
  };
  SD.Town = Town;
})(window.SD);
