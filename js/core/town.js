/* Snow Day core: the walkable winter village (SD.Town). The kid leaves the front door of Maple Lane
   and explores the looping village, Village Square, Timber Resort Lodge, frozen creek & footbridge,
   and all five mini-game trails. Static scenery is baked into a few merged meshes per map chunk;
   everything that moves lives in a small "dyn" group rebuilt on each enter.

   API
     SD.Town.enter(kid, { player, at: placeId | null, intro: bool, onPlay(gameId), onCloset(startTab?) })
         applies player.equip.ride (kid.setRide + walk speed x SD.Rides.speed); exit() takes the ride off again.
         The Timber Resort Lodge (place "rideshop" / alias "lodge") calls onCloset("rides") when approached.
     SD.Town.setRide(id, quiet?)      put a ride on now (id | "boots"); the speed follows
     SD.Town.refreshPet(player?)      sync companion winter pet to player.equip.pet
     SD.Town.refreshPorch(player?)    rebuild custom Home porch & yard accents in porchAnchor
     SD.Town.consumeSquallWarmup()    claim/hand off active squall warm-up to the Lodge (true once per squall)
     SD.Town.exit()
     SD.Town.flyby({ seed, ago })     start a fly-by with three presents (a shared street passes its seed and seconds since the start)
     SD.Town.goTo(placeId)            -> Promise<bool>   walk to "home", "lodge", "rideshop", or a game id
     SD.Town.PLACES                   { id: { id, name, icon, ent:[x,z], dir:[dx,dz] } }
     SD.Town.porchAnchor              THREE.Group anchored at player's house for custom porch items
     SD.Town.addSecret({ id, pos:[x,z], onFind(kid, secret), radius?, repeat?, make?() -> Object3D })
     SD.Town.addInteractive({ id, pos:[x,y,z], stand:[x,z], onUse(kid), icon? })
     SD.Town.addRemote(id, look, name) / updateRemote(id, x, z, facing, emote?) / removeRemote(id)
     SD.Town.stats()                  -> { calls, triangles, remotes, full }
     SD.Town.test                     walkTo(name), teleport(name), fakeRemotes(n), lod(full, kids), skipIntro(), tap(x, z), squall(), state()
   Test switch: window.SD_TOWN_TEST = { noIntro: true } skips the front-door scene. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, A = SD.A, $ = U.$;
  if (!E.ok) return;
  const S = SD.Scenery, Town = {}, T3 = window.THREE;
  const box = (w, h, d) => new T3.BoxGeometry(w, h, d), ball = (r, a, b) => new T3.SphereGeometry(r, a || 8, b || 6),
    dome = (r, a, b) => new T3.SphereGeometry(r, a || 10, b || 5, 0, Math.PI * 2, 0, Math.PI / 2),
    cyl = (r1, r2, h, n) => new T3.CylinderGeometry(r1, r2, h, n || 8), cone = (r, h, n) => new T3.ConeGeometry(r, h, n || 8);
  const SNOW_LO = 0xbcd2f2, SNOW_HI = 0xeef4fc, WOOD = 0x9a6a3e, WOOD_D = 0x6e4627, TRIM = 0xf6f1e7, IRON = 0x34405c, GOLD = 0xffcf4a;
  const snowPart = (g, p, s, r) => ({ g, c: SNOW_LO, c2: SNOW_HI, p, s, r });
  const VM = () => E.vmat({ sparkle: false }), GLOW = () => (S.glowMat ? S.glowMat() : E.basic(0xffffff, { vertexColors: true }));
  let seed = 11; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; const t = seed / 2147483647; return a == null ? t : a + t * (b - a); };

  /* ---------------- Expanded Scenic Village Layout (x = east, z = south) ---------------- */
  const HOME = { x: 0, z: -51.5 };
  const LODGE = { x: -28, z: -8, ry: 0.38 };
  const SQUARE = { x: 4, z: 4 };
  const FIREPIT = { x: 16.5, z: 6.5 };
  const HILL = { x: 126, z: -14, R: 28, h: 17.5 };
  const POND = { x: 56, z: 48, r: 10.5 };
  const BRIDGE = { x: 34, z: 33, ry: 0.65, len: 8.0, archH: 0.62 };
  const CREEK_PTS = [[4, 72], [13, 59], [23, 45], [30, 36], [34, 33], [39, 29], [46, 28], [53, 35], [56, 48]];
  const BOUND = { x0: -112, x1: 112, z0: -78, z1: 78, r: 16 };
  const ACCENT = { snowball: 0x3f8fe0, snowman: 0x8a5cf0, sled: 0xd93a48, fishing: 0x2f8a57, cocoa: 0xff8a3d, skating: 0x1fb4dc, studio: 0xd959a8, delivery: 0xf29f2e, bakery: 0xe67e45, rideshop: 0x1fa2a8 };
  const n2 = (x, z) => { const d = Math.hypot(x, z) || 1; return [x / d, z / d]; };

  const PLACES = {
    home: { id: "home", name: "My house", icon: "🏠", ent: [0, -34.5], dir: [0, -1] },
    snowball: { id: "snowball", ent: [-48, 36], dir: [0, 1], arch: 2.6, sign: [-51.8, 37.4] },
    snowman: { id: "snowman", ent: [-76, 6], dir: [-1, 0], arch: 2.4, sign: [-77.5, 10.2] },
    sled: { id: "sled", ent: [88, -14], dir: [1, 0], arch: 2.9, sign: [89.5, -18.5] },
    fishing: { id: "fishing", ent: [44, 41], dir: n2(1, 0.55), arch: 2.5, sign: [41.5, 44.5], face: [34, 33], swing: 1.25 },
    cocoa: { id: "cocoa", ent: [33, 4], dir: [1, 0], out: -0.85, sign: [33.5, 0.0], face: [16, 5] },
    skating: { id: "skating", ent: [-18, 40], dir: [0, 1], arch: 2.5, sign: [-21.6, 40.8] },
    studio: { id: "studio", ent: [-50, -3], dir: n2(-6, -5), sign: [-46.2, -3.8] },
    delivery: { id: "delivery", ent: [84, 12], dir: [1, 0], arch: 2.6, sign: [85.2, 8.2] },
    bakery: { id: "bakery", ent: [82, 34], dir: [1, 0], arch: 2.6, sign: [83.2, 30.2] },
    rideshop: { id: "rideshop", shop: true, name: "Winter Lodge", icon: "🏔️", blurb: "Winter Lodge! Warm up and shop for pets, clothes, rides & porch flair.", ent: [-24.6, 0.4], dir: [-0.37, -0.93] }
  };
  PLACES.lodge = PLACES.rideshop;   // alias for the Lodge while preserving existing rideshop wiring

  const lodgeCos = Math.cos(LODGE.ry), lodgeSin = Math.sin(LODGE.ry);
  const lodgeWorld = (lx, lz) => [LODGE.x + lx * lodgeCos + lz * lodgeSin, LODGE.z - lx * lodgeSin + lz * lodgeCos];
  const houseWorld = (hx, hz, ry, lx, lz) => { const c = Math.cos(ry), sn = Math.sin(ry); return [hx + lx * c + lz * sn, hz - lx * sn + lz * c]; };
  const PARK_P = lodgeWorld(-7.6, 7.2);
  const PARK = { x: PARK_P[0], z: PARK_P[1], ry: LODGE.ry + 0.55 };
  const KEEP_P = lodgeWorld(2.7, 7.8);
  const KEEPER = { x: KEEP_P[0], z: KEEP_P[1], f: LODGE.ry + 0.1 };

  const TRAIL = { 1: [0.11, 1.0], 2: [0.36, 1.0], 3: [0.22, 1.0], 4: [0.15, 0.22] };
  const RIDE_CAM = { snowmobile: 1.15, reindeer: 1.28, snowboard: 0.45, skis: 0.35, skates: 0.2 };
  Town.PLACES = PLACES;
  Object.defineProperty(Town, "porchAnchor", { get: () => (st ? st.porchAnchor : null) });
  const GAME_IDS = ["snowball", "snowman", "sled", "fishing", "cocoa", "skating", "studio", "delivery", "bakery"], ENT_IDS = GAME_IDS.concat(["rideshop"]);
  const WALK = 5.0;
  const SPAWN_YAW = 0.35;   // R6 #8: spawn facing south/east down Maple Crescent toward Village Square, never the fence

  /* Maple Crescent (7 lots staggered along crescent arc) + 2 Southern Valley cottages = 9 neighborhood lots */
  const HOUSES = [
    [HOME.x, HOME.z, 0, null],
    [-27.0, -56.2, 0.16, 0.58],
    [-53.5, -45.2, 0.26, 0.76],
    [-79.5, -39.5, 0.42, 0.88],
    [27.5, -47.2, -0.18, 0.115],
    [54.0, -54.8, -0.25, 0.44],
    [78.5, -40.5, -0.44, 0.65],
    [-75.0, 55.2, Math.PI - 0.28, 0.52],
    [76.5, 56.8, Math.PI + 0.18, 0.06]
  ];
  const LAMPS = [
    [-68.0, -19.5, 0.2], [-28.5, -26.8, 0.08], [-12, -27.2, 0], [12, -27.2, 0], [26.5, -26.8, -0.08], [62.0, -19.0, -0.2],
    [-10.5, -6.8, 0.4], [19.8, -6.8, -0.4], [-8.5, 12.5, 0.4], [17.0, 12.5, -0.4],
    [-36.0, -4.0, -1.5], [-40.0, 3.8, -1.5], [86.5, -2.5, -1.2], [70.5, 11.5, 1.5],
    [-34.0, 32.5, 0], [-14.0, 32.5, 0], [2.5, 17.5, 0]
  ];

  // Snow flurries: every 8 minutes of town time, counted across visits on the world clock (one visit is at most 3 minutes
  // with the default Brain Boost timer, so a per-visit count never got there), and at most 2 a day.
  const SQUALL_INTERVAL = 480, SQUALLS_A_DAY = 2, SQUALL_WARM_PAY = 3, SQUALL_FLAKE_PAY = 2;
  const squallSecs = () => (SD.save && SD.save.settings && SD.save.settings.calmMode ? 36 : 50);
  const SQUALL_CANDIDATES = [
    [4, 16], [2, -16], [-38, -28], [38, -28], [-50, 22],
    [74, 4], [-22, 34], [50, -6], [-72, -18], [72, -18]
  ];

  /* Organic winding spline roads: Maple Crescent, West Scenic Loop, East Valley Curve, South Riverbend, Central & East Connectors */
  const ROAD_CURVES = [
    [[-82, -20], [-56, -27], [-26, -31], [0, -31.5], [26, -31], [56, -27], [82, -20]],
    [[-58, -26], [-45, -17], [-40, -4], [-45, 14], [-49, 32], [-60, 39], [-74, 44]],
    [[58, -26], [76, -18], [80, -4], [76, 12], [72, 28], [74, 43]],
    [[-49, 32], [-34, 37], [-18, 37], [-4, 28], [14, 24], [27, 27]],
    [[0, -31.5], [2.5, -15], [4, 4], [1.5, 19], [-4, 28]],
    [[14, -4], [28, -2], [48, -6], [79, -4]]
  ];
  const ROAD_SPLINES = ROAD_CURVES.map((pts) => new T3.SplineCurve(pts.map(([x, z]) => new T3.Vector2(x, z))));
  const ROAD_SEGS = [];
  ROAD_SPLINES.forEach((curve) => {
    const pts = curve.getPoints(Math.max(24, Math.round(curve.getLength() / 3.0)));
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x, az = pts[i].y, bx = pts[i + 1].x, bz = pts[i + 1].y;
      const dx = bx - ax, dz = bz - az;
      ROAD_SEGS.push([ax, az, dx, dz, dx * dx + dz * dz || 1]);
    }
  });
  function distToRoad(x, z) {
    let best = 1e9;
    for (let i = 0; i < ROAD_SEGS.length; i++) {
      const s = ROAD_SEGS[i], t = U.clamp(((x - s[0]) * s[2] + (z - s[1]) * s[3]) / s[4], 0, 1);
      const d = Math.hypot(x - (s[0] + s[2] * t), z - (s[1] + s[3] * t));
      if (d < best) best = d;
    }
    return best;
  }
  const rampOnCurve = (ci, u, lat) => {
    const c = ROAD_SPLINES[ci], p = c.getPointAt(u), t = c.getTangentAt(u), d = lat || 0;
    return { x: +(p.x - t.y * d).toFixed(2), z: +(p.y + t.x * d).toFixed(2), yaw: +Math.atan2(t.x, t.y).toFixed(3), len: 4.4, w: 3.2, h: 1.05 };
  };
  const RAMPS = [
    rampOnCurve(0, 0.36, 1.45),
    rampOnCurve(0, 0.61, 1.45),
    rampOnCurve(1, 0.60, 1.35),
    rampOnCurve(2, 0.28, -1.35),
    rampOnCurve(2, 0.84, 1.35),
    rampOnCurve(3, 0.88, -1.25),
    rampOnCurve(5, 0.90, 0) // Sled-Hill Big Air Ramp on East Connector road facing Sled Hill
  ];

  function hillY(x, z) {
    const t = 1 - Math.hypot(x - HILL.x, z - HILL.z) / HILL.R;
    if (t <= 0) return 0;
    const s = t * t * (3 - 2 * t);
    return HILL.h * Math.pow(s, 0.8);
  }
  function inBounds(x, z) {
    const b = BOUND, dx = Math.max(b.x0 + b.r - x, 0, x - (b.x1 - b.r)), dz = Math.max(b.z0 + b.r - z, 0, z - (b.z1 - b.r));
    return Math.hypot(dx, dz) <= b.r && Math.hypot(x - HILL.x, z - HILL.z) > HILL.R - 1.3;
  }

  /* ---------------- Walkable grid + A* ---------------- */
  const CELL = 1.0, GX0 = -118, GZ0 = -84, NX = 236, NZ = 166, PAD = 0.45;
  const grid = new Uint8Array(NX * NZ), airGrid = new Uint8Array(NX * NZ), obstacles = [], creekObs = [], tall = [];
  const ci = (x) => Math.floor((x - GX0) / CELL), cj = (z) => Math.floor((z - GZ0) / CELL), cx = (i) => GX0 + (i + 0.5) * CELL, cz = (j) => GZ0 + (j + 0.5) * CELL;
  const blockedGround = (x, z) => { const i = ci(x), j = cj(z); return i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i] === 1; };
  const blockedAir = (x, z) => { const i = ci(x), j = cj(z); return i < 0 || j < 0 || i >= NX || j >= NZ || airGrid[j * NX + i] === 1; };
  const blocked = (x, z, forceGround) => (!forceGround && st && st.jumpY >= 0.32) ? blockedAir(x, z) : blockedGround(x, z);
  const ob = {
    box(x, z, hw, hd, h, raw) { const o = { x, z, hw, hd, h: h || 1, raw }; obstacles.push(o); if (o.h >= 2.5) tall.push(o); },
    circ(x, z, r, h) { const o = { x, z, r, h: h || 1 }; obstacles.push(o); if (o.h >= 2.5) tall.push(o); }
  };
  /* The masks before the flood fill are kept, so one area can be redone without going over the whole map. */
  const solid = new Uint8Array(NX * NZ), airSolid = new Uint8Array(NX * NZ), seen = new Uint8Array(NX * NZ), stack = new Int32Array(NX * NZ);
  // Closes every cell the child cannot reach from the front path. A cell is stacked at most once, so the stack never overflows.
  function floodGrid(buf) {
    const start = cj(PLACES.home.ent[1]) * NX + ci(PLACES.home.ent[0]);
    seen.fill(0); seen[start] = 1; stack[0] = start;
    let top = 1;
    while (top) {
      const c = stack[--top], i = c % NX;
      let n;
      if (i < NX - 1 && !buf[n = c + 1] && !seen[n]) { seen[n] = 1; stack[top++] = n; }
      if (i > 0 && !buf[n = c - 1] && !seen[n]) { seen[n] = 1; stack[top++] = n; }
      if (c < NX * (NZ - 1) && !buf[n = c + NX] && !seen[n]) { seen[n] = 1; stack[top++] = n; }
      if (c >= NX && !buf[n = c - NX] && !seen[n]) { seen[n] = 1; stack[top++] = n; }
    }
    for (let n = 0; n < buf.length; n++) if (!seen[n]) buf[n] = 1;
  }
  // Closes the cells, within columns i0..i1 and rows j0..j1, whose centre is inside o grown by p. Only o's own cells are tried.
  function stamp(buf, o, p, i0, j0, i1, j1) {
    const round = o.r != null, ex = (round ? o.r : o.hw) + p, ez = (round ? o.r : o.hd) + p;
    const a = Math.max(i0, ci(o.x - ex)), b = Math.min(i1, ci(o.x + ex)), c = Math.max(j0, cj(o.z - ez)), d = Math.min(j1, cj(o.z + ez));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const x = cx(i), z = cz(j);
      if (round ? Math.hypot(x - o.x, z - o.z) < o.r + p : Math.abs(x - o.x) < ex && Math.abs(z - o.z) < ez) buf[j * NX + i] = 1;
    }
  }
  // Redoes a block of cells from the map edge and the obstacle lists, then floods the whole map again:
  // one new or removed fence can open or close a place far from it.
  function buildCells(i0, j0, i1, j1) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) airSolid[j * NX + i] = inBounds(cx(i), cz(j)) ? 0 : 1;
    for (let k = 0; k < obstacles.length; k++) stamp(airSolid, obstacles[k], obstacles[k].raw ? 0 : PAD, i0, j0, i1, j1);
    // the creek stops walkers but not jumpers
    for (let j = j0; j <= j1; j++) solid.set(airSolid.subarray(j * NX + i0, j * NX + i1 + 1), j * NX + i0);
    for (let k = 0; k < creekObs.length; k++) stamp(solid, creekObs[k], PAD, i0, j0, i1, j1);
    airGrid.set(airSolid); grid.set(solid);
    floodGrid(airGrid);
    floodGrid(grid);
  }
  function buildGrid() { buildCells(0, 0, NX - 1, NZ - 1); }
  /* Call after obstacles inside this rectangle (world x, z; any two opposite corners) were added, moved or removed.
     Give the outline of what changed, old and new place both; the walking margin is added here. */
  Town.rebuildGridArea = function (x0, z0, x1, z1) {
    const i0 = Math.max(0, ci(Math.min(x0, x1) - PAD)), i1 = Math.min(NX - 1, ci(Math.max(x0, x1) + PAD));
    const j0 = Math.max(0, cj(Math.min(z0, z1) - PAD)), j1 = Math.min(NZ - 1, cj(Math.max(z0, z1) + PAD));
    if (i0 <= i1 && j0 <= j1) buildCells(i0, j0, i1, j1);
  };
  // For tests/town-grid.test.mjs, which compares these grids with the old cell-by-cell code.
  Town.gridParts = {
    CELL, GX0, GZ0, NX, NZ, PAD, grid, airGrid, obstacles, creekObs, inBounds, start: PLACES.home.ent, build: buildGrid, flood: floodGrid, los, stalled,
    buildTown() { if (!STATIC) STATIC = buildStatic(); }
  };
  function nearestFree(x, z) {
    if (!blockedGround(x, z)) return [x, z];
    const i0 = U.clamp(ci(x), 0, NX - 1), j0 = U.clamp(cj(z), 0, NZ - 1); let best = null, bd = 1e9;
    for (let r = 1; r < 85 && !best; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i]) continue;
      if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
      const d = Math.hypot(cx(i) - x, cz(j) - z); if (d < bd) { bd = d; best = [cx(i), cz(j)]; }
    }
    return best || [PLACES.home.ent[0], PLACES.home.ent[1]];
  }
  /* True when every cell the straight line passes through is open. The walker follows that line exactly and is put
     back whenever it enters a closed cell, so checking points along the way is not enough: a clipped corner between
     two of them left the child jittering there for good. Through a corner point, both cells beside it must be open. */
  function los(ax, az, bx, bz) {
    const u = (ax - GX0) / CELL, v = (az - GZ0) / CELL, du = (bx - GX0) / CELL - u, dv = (bz - GZ0) / CELL - v;
    let i = Math.floor(u), j = Math.floor(v), left = Math.abs(Math.floor(u + du) - i), down = Math.abs(Math.floor(v + dv) - j);
    const si = du > 0 ? 1 : -1, sj = dv > 0 ? 1 : -1;
    const shut = (c, r) => c < 0 || r < 0 || c >= NX || r >= NZ || grid[r * NX + c] === 1;
    // tu, tv: how far along the line (0..1) the next column and the next row begin
    let tu = left ? (du > 0 ? i + 1 - u : u - i) / Math.abs(du) : Infinity, tv = down ? (dv > 0 ? j + 1 - v : v - j) / Math.abs(dv) : Infinity;
    if (shut(i, j)) return false;
    while (left || down) {
      const corner = left && down && Math.abs(tu - tv) < 1e-9;
      if (corner && (shut(i + si, j) || shut(i, j + sj))) return false;
      const across = corner || !down || (left && tu < tv), along = corner || !across;
      if (across) { i += si; left--; tu = left ? tu + 1 / Math.abs(du) : Infinity; }
      if (along) { j += sj; down--; tv = down ? tv + 1 / Math.abs(dv) : Infinity; }
      if (shut(i, j)) return false;
    }
    return true;
  }
  /* A second without getting nearer the next point means the child is caught on something. w is kept by the caller. */
  function stalled(w, x, z, goal, dt) {
    const d = Math.hypot(goal.x - x, goal.z - z);
    if (w.goal !== goal || d < w.best - 0.05) { w.goal = goal; w.best = d; w.t = 0; } else w.t += dt;
    return w.t >= 1;
  }
  const gS = new Float32Array(NX * NZ), came = new Int32Array(NX * NZ), closed = new Uint8Array(NX * NZ);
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
        if (di && dj && (grid[j * NX + u] || grid[v * NX + i])) continue;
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

  /* ---------------- Baker: static props -> merged meshes per chunk ---------------- */
  const CHUNK = 32, WIDE = 3000, M4 = new T3.Matrix4(), Mb = new T3.Matrix4(), V3 = new T3.Vector3(), Q4 = new T3.Quaternion(), EU = new T3.Euler(), SC = new T3.Vector3();
  /* One merged geometry as one piece per cell of `cs` metres, by where each triangle lies (F-14). For what was put in
     one bin but reaches far beyond it (the drifts along the whole creek, the ring of mountains): the pieces outside the
     view are then not sent at all. The same triangles, so the same picture. Leaves small or compact geometry alone. */
  function cutCells(g, cs) {
    const P = g.attributes.position.array, I = g.index && g.index.array;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!I || I.length < 4500 || g.boundingSphere.radius <= cs) return [g];
    const cells = new Map();
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, key = Math.floor((P[a] + P[b] + P[c]) / 3 / cs) + "|" + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / cs);
      let l = cells.get(key); if (!l) cells.set(key, l = []); l.push(I[k], I[k + 1], I[k + 2]);
    }
    if (cells.size < 2) return [g];
    const out = [];
    cells.forEach((idx) => {
      const seen = new Map(), from = [], o = new T3.BufferGeometry();
      for (let k = 0; k < idx.length; k++) { let n = seen.get(idx[k]); if (n === undefined) { seen.set(idx[k], n = from.length); from.push(idx[k]); } idx[k] = n; }
      Object.keys(g.attributes).forEach((name) => {
        const A = g.attributes[name], n = A.itemSize, src = A.array, dst = new src.constructor(from.length * n);
        for (let i = 0; i < from.length; i++) for (let j = 0; j < n; j++) dst[i * n + j] = src[from[i] * n + j];
        o.setAttribute(name, new T3.BufferAttribute(dst, n, A.normalized));
      });
      o.setIndex(idx); o.computeBoundingSphere(); out.push(o);
    });
    if (!g.userData.shared) g.dispose();
    return out;
  }
  function Baker(keep) {
    const bins = new Map();
    const bin = (mat, x, z, order) => {
      const cs = mat.userData.chunk || CHUNK, k = mat.uuid + "|" + Math.floor(x / cs) + "|" + Math.floor(z / cs);
      let b = bins.get(k); if (!b) bins.set(k, b = { mat, parts: [], order: order || 0, x, z }); return b.parts;
    };
    const tris = (b) => b.parts.reduce((n, p) => n + (p.g.index ? p.g.index.count : p.g.attributes.position.count) / 3, 0);
    const B = {
      parts(mat, list, x, z, ry, s, y) {
        M4.compose(V3.set(x, y || 0, z), Q4.setFromEuler(EU.set(0, ry || 0, 0)), SC.setScalar(s || 1));
        const out = bin(mat, x, z);
        list.forEach((pt) => {
          const p = pt.p || [0, 0, 0], r = pt.r || [0, 0, 0], sc = pt.s == null ? 1 : pt.s;
          Mb.compose(V3.set(p[0], p[1], p[2]), Q4.setFromEuler(EU.set(r[0], r[1], r[2])), typeof sc === "number" ? SC.setScalar(sc) : SC.set(sc[0], sc[1], sc[2]));
          out.push({ g: pt.g, c: pt.c, c2: pt.c2, ao: pt.ao, f: pt.f, m: M4.clone().multiply(Mb) });
        });
      },
      obj(o, x, z, ry, s, only) {
        if (x != null) { o.position.x = x; o.position.z = z; } if (ry != null) o.rotation.y = ry; if (s) o.scale.multiplyScalar(s);
        o.updateMatrixWorld(true);
        const bx = x == null ? o.position.x : x, bz = z == null ? o.position.z : z, loose = [];
        o.traverse((c) => {
          if ((c === o && !c.isMesh) || (only && !only(c))) return;
          if (c.isMesh && !c.isInstancedMesh && c.material && !Array.isArray(c.material) && c.material.userData.shared) bin(c.material, bx, bz, c.renderOrder).push({ g: c.geometry, m: c.matrixWorld.clone() });
          else if (c.isMesh || c.isPoints || c.isSprite) loose.push(c);
        });
        loose.forEach((c) => { c.matrixWorld.decompose(c.position, c.quaternion, c.scale); keep.add(c); });
        return o;
      },
      objAt(o, bx, bz) { o.updateMatrixWorld(true); o.traverse((c) => { if (c.isMesh && c.material && c.material.userData.shared) bin(c.material, bx, bz, c.renderOrder).push({ g: c.geometry, m: c.matrixWorld.clone() }); }); return o; },
      /* wide (F-14): a material with few triangles in the whole town (under WIDE: shadows, halos, lamp glass, window
         glow) becomes one mesh; the others keep their chunks, and a chunk that reaches far beyond its cell is cut up.
         Measured on software drawing, one draw costs about as much as a few hundred triangles: so few draws for the
         light things, and no triangles sent from outside the view for the heavy ones. */
      flush(into, wide) {
        if (wide) {
          const all = new Map(), big = new Map();
          bins.forEach((b) => all.set(b.mat, (all.get(b.mat) || 0) + tris(b)));
          bins.forEach((b, k) => {
            if (all.get(b.mat) < WIDE) {
              /* The engine lets a mesh cast a real shadow only under SH_BIG (60 m) across, which the one mesh is not:
                 so it is told here, and what its chunk was too big to cast before stays apart and still does not. */
              const g = E.merge(b.parts); g.computeBoundingSphere();
              b.parts = [{ g }]; b.one = true; b.cast = g.boundingSphere.radius <= 60; k = b.mat.uuid + (b.cast ? "" : "|big");
            }
            const t = big.get(k); if (t) b.parts.forEach((p) => t.parts.push(p)); else big.set(k, b);
          });
          bins.clear(); big.forEach((b, k) => bins.set(k, b));
        }
        bins.forEach((b) => {
          const g = E.merge(b.parts);
          /* Each piece of a chunk that was cut up keeps the whole chunk's round (userData.far) for the distance check in
             cull(), so nothing appears or goes at another distance than before. (Cutting every heavy chunk into quarters
             was tried too: a twentieth fewer triangles for a tenth more draws, no gain.) */
          g.computeBoundingSphere();
          const far = g.boundingSphere;
          (wide && !b.one ? cutCells(g, b.mat.userData.chunk || CHUNK) : [g]).forEach((g) => {
            if (g.boundingSphere !== far) g.userData.far = far; const m = new T3.Mesh(g, b.mat); m.renderOrder = b.order; m.geometry.userData.shared = true; m.matrixAutoUpdate = false; into.add(m);
            const mt = b.mat;   // shadows as the whole chunk had them (engine.js tagShadows)
            if (b.cast) { m.userData.sdSh = 1; m.castShadow = !!(mt.isMeshLambertMaterial || mt.isMeshPhongMaterial || mt.isMeshStandardMaterial || mt.isMeshToonMaterial) && !mt.userData.sdGround && !mt.transparent && mt.opacity >= 1 && mt.depthWrite; }
            else if (far.radius > 60) m.userData.noShadow = true;
          });
        });
        bins.clear();
      }
    };
    return B;
  }

  /* ---------------- Building blocks ---------------- */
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
  function fenceParts(len) {
    const n = Math.max(2, Math.round(len / 1.6) + 1), P = [];
    for (let i = 0; i < n; i++) { const x = -len / 2 + i * len / (n - 1); P.push({ g: box(0.2, 1.25, 0.2), c: 0x5f3d24, c2: WOOD, p: [x, 0.62, 0] }, snowPart(new T3.ConeGeometry(0.2, 0.2, 4, 1, true), [x, 1.33, 0], [1, 1, 1], [0, Math.PI / 4, 0]), snowPart(new T3.ConeGeometry(0.42, 0.16, 5, 1, true), [x, 0.07, 0])); }
    [0.48, 0.95].forEach((y) => P.push({ g: box(len, 0.15, 0.09), c: 0x8d5c36, p: [0, y, 0.02] }, snowPart(box(len - 0.3, 0.07, 0.13), [0, y + 0.1, 0.02])));
    return P;
  }
  let farTreeCache = null;
  function farTree() {
    const lite = !!E.lite;   // the Fastest level: the same outline from half the triangles (two rings to a tier, not four)
    if (farTreeCache && farTreeCache.lite === lite) return farTreeCache;
    const P = [
      { g: cyl(0.2, 0.3, 1.15, 7), c: 0x452717, c2: 0x6e4627, ao: 0.4, p: [0, 0.56, 0] },
      snowPart(dome(0.95, 10, 4), [0, 0, 0], [1.05, 0.28, 0.96])
    ];
    const smoothTier = (r, h, lobes, ph, isCap) => {
      const seg = 18, rings = lite ? 2 : 4, pos = [], idx = [], col = [];
      const pLo = new T3.Color(0x144131), pHi = new T3.Color(0x317c5b);
      const sLo = new T3.Color(0xa6c1e4), sHi = new T3.Color(0xf7fbff), cc = new T3.Color();
      for (let k = 0; k <= rings; k++) {
        const t = k / rings, env = Math.pow(1 - t * 0.88, 0.82);
        for (let j = 0; j < seg; j++) {
          const th = (j / seg) * Math.PI * 2, w = Math.cos(th * lobes + ph);
          const sc = 1 + 0.10 * w * (1 - t * 0.6);
          const ct = isCap ? (0.38 - 0.06 * w + t * (0.62 + 0.06 * w)) : t;
          const cEnv = Math.pow(1 - ct * 0.88, 0.80);
          const rad = r * (isCap ? cEnv * sc * 1.02 : env * sc);
          const y = -h * 0.5 + ct * h + (isCap ? 0.08 * Math.sin(t * Math.PI * 0.8) : 0) - Math.pow(1 - ct, 1.5) * h * 0.12 * Math.max(-0.15, w);
          pos.push(Math.cos(th) * rad, y, Math.sin(th) * rad);
          if (isCap) cc.copy(sLo).lerp(sHi, U.clamp(t * 0.8 + 0.2, 0, 1));
          else cc.copy(pLo).lerp(pHi, U.clamp(t * 0.75 + 0.25 + 0.1 * w, 0, 1));
          col.push(cc.r, cc.g, cc.b);
        }
      }
      const ap = pos.length / 3;
      pos.push(0, h * 0.5 + (isCap ? 0.08 : 0.02), 0);
      cc.copy(isCap ? sHi : pHi); col.push(cc.r, cc.g, cc.b);
      for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
        const i0 = k * seg + j, i1 = k * seg + ((j + 1) % seg);
        if (k === rings - 1) idx.push(i0, ap, i1); else idx.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
      }
      const g = new T3.BufferGeometry();
      g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new T3.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    [[1.72, 1.62, 1.24, 6], [1.38, 1.48, 2.04, 6], [1.04, 1.32, 2.84, 5], [0.68, 1.12, 3.55, 5]].forEach(([r, h, y, lobes], i) => {
      const ry = i * 0.62;
      P.push({ g: smoothTier(r, h, lobes, i * 1.3, false), p: [0, y, 0], r: [0, ry, 0] });
      P.push({ g: smoothTier(r, h, lobes, i * 1.3, true), p: [0, y, 0], r: [0, ry, 0] });
    });
    P.push(snowPart(dome(0.24, 9, 4), [0, 4.08, 0], [1, 0.9, 1]));
    P.lite = lite;
    return (farTreeCache = P);
  }
  function archBaseParts() {
    const P = [], R = 1.9;
    [-1, 1].forEach((s) => {
      P.push(
        { g: box(0.62, 0.32, 0.62), c: 0x56351c, c2: WOOD_D, p: [s * R, 0.16, 0] },
        { g: box(0.52, 0.18, 0.52), c: WOOD_D, c2: WOOD, p: [s * R, 0.41, 0] },
        { g: cyl(0.21, 0.26, 3.15, 8), c: WOOD_D, c2: WOOD, p: [s * R, 1.62, 0] },
        { g: box(0.58, 0.2, 0.58), c: WOOD_D, c2: WOOD, p: [s * R, 2.9, 0] },
        { g: box(0.48, 0.14, 0.48), c: WOOD, c2: 0xb98350, p: [s * R, 3.06, 0] },
        { g: box(0.16, 0.66, 0.18), c: WOOD_D, c2: WOOD, p: [s * (R - 0.31), 2.86, 0], r: [0, 0, -s * 0.72] },
        { g: box(0.46, 0.08, 0.08), c: IRON, p: [s * (R - 0.32), 2.48, 0.18] },
        { g: cyl(0.03, 0.03, 0.18, 5), c: IRON, p: [s * (R - 0.5), 2.38, 0.18] },
        { g: cone(0.17, 0.14, 6), c: IRON, p: [s * (R - 0.5), 2.28, 0.18] },
        snowPart(dome(0.13, 6, 3), [s * (R - 0.5), 2.32, 0.18], [1, 0.5, 1]),
        { g: cyl(0.14, 0.12, 0.06, 6), c: IRON, p: [s * (R - 0.5), 1.98, 0.18] },
        snowPart(dome(0.56, 8, 3), [s * R, 0, 0], [1, 0.42, 1])
      );
    });
    for (let i = 1; i < 8; i++) {
      const a = Math.PI * i / 8, x = Math.cos(a) * R, y = 3.2 + Math.sin(a) * R;
      P.push(snowPart(ball(0.34, 5, 3), [x * 1.04, y + 0.2 * Math.sin(a), 0], [1.25, 0.5, 0.95], [0, 0, a - Math.PI / 2]));
    }
    // snow-dusted evergreen garland swag along the inner arch curve
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, a = 0.14 + u * (Math.PI - 0.28), sag = Math.abs(Math.sin(u * Math.PI * 3)) * 0.09;
      const gx = Math.cos(a) * (R - 0.22), gy = 3.16 + Math.sin(a) * (R - 0.22) - sag;
      P.push(
        { g: ball(0.15, 5, 4), c: 0x1b523d, c2: 0x34825b, p: [gx, gy, 0.16], s: [1.12, 0.86, 0.85] },
        snowPart(ball(0.09, 4, 3), [gx, gy + 0.09, 0.17], [1.1, 0.55, 0.85])
      );
      if (i % 3 === 1) P.push({ g: ball(0.065, 5, 3), c: i % 2 ? 0xd93a48 : GOLD, p: [gx, gy - 0.03, 0.26] });
    }
    return P;
  }
  function getArchTrimGeo() {
    return E.geo("town.archTrim", () => {
      const P = [], R = 1.9;
      [-1, 1].forEach((s) => P.push(
        { g: box(0.54, 0.42, 0.54), c: 0xffffff, p: [s * R, 3.12, 0] },
        { g: box(0.58, 0.12, 0.58), c: 0xffffff, p: [s * R, 2.74, 0] }
      ));
      P.push({ g: new T3.TorusGeometry(R, 0.24, 6, 12, Math.PI), c: 0xffffff, p: [0, 3.2, 0] });
      P.push({ g: box(0.56, 0.44, 0.54), c: 0xffffff, p: [0, 3.2 + R, 0] });
      return E.merge(P);
    });
  }
  function getArchLightsGeo() {
    return E.geo("town.archLights", () => {
      const L = [], R = 1.9, lights = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * i / 8, x = Math.cos(a) * R;
        L.push({ g: ball(0.11, 4, 2), c: lights[i % 4], p: [x * 0.87, 3.2 + Math.sin(a) * R * 0.87, 0.2] });
      }
      [-1, 1].forEach((s) => L.push(
        { g: cyl(0.1, 0.085, 0.22, 6), c: 0xffc65c, c2: 0xfff5cc, p: [s * (R - 0.5), 2.11, 0.18] }
      ));
      return E.merge(L);
    });
  }
  function tagTex(name) {
    const t = E.canvasTex(256, 64, (g) => {
      g.font = '700 32px "Fredoka", "Andika", sans-serif'; const w = Math.min(236, g.measureText(name).width + 40), x = 128 - w / 2;
      g.fillStyle = "rgba(29,43,79,.88)"; g.beginPath(); g.moveTo(x + 26, 6); g.arcTo(x + w, 6, x + w, 58, 26); g.arcTo(x + w, 58, x, 58, 26); g.arcTo(x, 58, x, 6, 26); g.arcTo(x, 6, x + w, 6, 26); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 128, 34, 216);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; return t;
  }
  function tintHouse(h, hue) {
    const m = h.children.find((c) => c.isMesh && c.geometry.attributes.color); if (!m) return;
    const col = m.geometry.attributes.color, c = new T3.Color(), hsl = {};
    for (let i = 0; i < col.count; i++) {
      c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHSL(hsl);
      if ((hsl.h < 0.024 || hsl.h > 0.985) && hsl.s > 0.36 && hsl.l > 0.3 && hsl.l < 0.62) { c.setHSL(hue, hsl.s * 0.82, hsl.l * 1.06); col.setXYZ(i, c.r, c.g, c.b); }
    }
  }

  /* ---------------- Ground markings: winding spline streets, Village Square plaza, footpaths, frozen creek ---------------- */
  const segPath = (x0, z0, x1, z1, w) => { const dx = x1 - x0, dz = z1 - z0; return [(x0 + x1) / 2, (z0 + z1) / 2, w, Math.hypot(dx, dz) + 1.2, Math.atan2(dx, dz)]; };
  const NORTH_ROAD_PTS = ROAD_SPLINES[0].getPoints(160);
  const PATHS = HOUSES.map(([hx, hz, ry], i) => {
    const step = houseWorld(hx, hz, ry, 0, 5.8);
    if (i < 7) {
      let best = step, bd = 1e9;
      for (let k = 0; k < NORTH_ROAD_PTS.length; k++) {
        const pt = NORTH_ROAD_PTS[k], d = Math.hypot(pt.x - step[0], pt.y - step[1]);
        if (d < bd) { bd = d; best = [pt.x, pt.y]; }
      }
      return segPath(step[0], step[1], best[0], best[1], i === 0 ? 3.0 : 2.5);
    }
    const end = houseWorld(hx, hz, ry, 0, 12.2);
    return segPath(step[0], step[1], end[0], end[1], 2.5);
  }).concat([
    segPath(-24.6, 0.4, -10.0, 2.5, 3.6),   // Lodge porch -> Village Square
    segPath(-24.6, 0.4, -40.0, -4.0, 3.2),  // Lodge porch -> West Scenic Loop
    segPath(-50.0, -3.0, -40.0, -4.0, 2.8), // Music Cabin -> West Scenic Loop
    segPath(-45.0, 14.0, -64.0, 11.0, 3.0), // West Scenic Loop -> Playground
    segPath(-64.0, 11.0, -76.0, 6.0, 3.0),  // Playground -> Snowman Craft Grove
    segPath(-48.0, 32.5, -48.0, 44.0, 3.4), // Snowball Park -> South Riverbend
    segPath(-18.0, 37.0, -18.0, 47.0, 3.0), // Skating Rink -> South Riverbend
    segPath(-5.0, 28.5, -6.0, 35.5, 3.0),   // Gazebo -> South Riverbend
    segPath(27.0, 27.0, 31.6, 29.8, 3.0),   // South Riverbend -> Bridge NW
    segPath(36.4, 36.2, 46.5, 42.5, 3.0),   // Bridge SE -> Ice Fishing Pond
    segPath(79.5, -10.5, 91.0, -14.0, 5.2), // East Valley Curve -> Sled Hill
    segPath(76.0, 12.0, 86.0, 12.0, 3.0),   // East Valley Curve -> Delivery Trailhead
    segPath(72.5, 30.5, 84.5, 34.0, 3.0)    // East Valley Curve -> Cookie Bakery
  ]);
  /* Roads and footpaths take the scene's light like the snow around them (unlit, they glowed white at night). */
  const PATH_DAY = new T3.Color(0xe9edf4), PATH_NIGHT = new T3.Color(0xa9b6d6), pathMats = [];   // darker at night: moonlit snow and stone are both blue, so the way needs contrast
  const pathMat = (tex, off) => { const m = E.soft(new T3.MeshLambertMaterial({ map: tex, color: 0xe9edf4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: off }), { sparkle: false, snow: false, rim: 0, fill: 0 }); pathMats.push(m); return m; };
  const hash = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  function flat(list, tex, order, opts) {
    const pos = [], uv = [], idx = [];
    list.forEach(([x, z, w, l, ry, y, vr]) => {
      const c = Math.cos(ry), sn = Math.sin(ry), b = pos.length / 3;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, k]) => { const lx = a * w / 2, lz = k * l / 2; pos.push(x + lx * c + lz * sn, y, z - lx * sn + lz * c); uv.push((a + 1) / 2, (k + 1) / 2 * vr); });
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    const g = new T3.BufferGeometry();
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
    const nrm = new Float32Array(pos.length); for (let ni = 1; ni < nrm.length; ni += 3) nrm[ni] = 1;
    g.setAttribute("normal", new T3.BufferAttribute(nrm, 3));
    g.setAttribute("uv", new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.userData.shared = true;
    const mat = opts && opts.stone
      ? E.soft(new T3.MeshLambertMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: order === -2 ? -3 : -2 }), { stone: true, sparkle: false, snow: false, rim: 0.1, fill: 0.18 })
      : pathMat(tex, order === -2 ? -3 : -2);
    mat.userData.shared = true;
    const m = new T3.Mesh(g, mat); m.renderOrder = order; m.matrixAutoUpdate = false; return m;
  }
  const mip = (t) => { t.generateMipmaps = true; t.minFilter = T3.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy()); return t; };

  function roadTex() {
    const CW = 512, CH = 1024, ux = CW / 10.2;
    const t = E.canvasTex(CW, CH, (g) => {
      g.clearRect(0, 0, CW, CH);
      const wob = (y, k) => (Math.sin(y / CH * Math.PI * 4 + k) * 0.14 + Math.sin(y / CH * Math.PI * 10 + k * 2.3) * 0.08 + Math.sin(y / CH * Math.PI * 22 + k * 5) * 0.035) * ux;
      const body = (inset, fill) => { g.beginPath(); for (let y = -16; y <= CH + 16; y += 12) g.lineTo(inset * ux + wob(y, 1), y); for (let y = CH + 16; y >= -16; y -= 12) g.lineTo(CW - inset * ux + wob(y, 4), y); g.closePath(); g.fillStyle = fill; g.fill(); };
      // soft frosted snow-berm outer halo blending into snowfield
      for (let k = 0; k < 7; k++) body(0.18 + k * 0.1, "rgba(232,241,252,.18)");
      // crisp packed-snow cobblestone base (neutral warm-cool granite/frost, never streaky blue!)
      body(0.84, "#cfd6e1");
      g.globalCompositeOperation = "source-atop";
      // staggered alpine cobblestone pavers embedded in packed snow
      const cobCols = ["#b7c0cf", "#c4cbd8", "#adb6c6", "#ccd2dc", "#c0c4cc"];
      const rows = 36, rowH = CH / rows;
      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH + 2, h = rowH - 3.6;
        const cols = 10 + (r % 2), off = (r % 2) * (CW * 0.045);
        const usableW = CW - 1.7 * ux, stepX = usableW / cols;
        for (let c = 0; c < cols; c++) {
          const x0 = 0.85 * ux + c * stepX + off + (hash(r * 31 + c) - 0.5) * 3;
          const w = stepX - 4.2;
          if (x0 < 0.62 * ux || x0 + w > CW - 0.62 * ux) continue;
          const idx = r * 53 + c;
          g.fillStyle = cobCols[Math.floor(hash(idx) * cobCols.length)];
          g.beginPath();
          g.roundRect ? g.roundRect(x0, y0, w, h, 4.5) : g.rect(x0, y0, w, h);
          g.fill();
          // subtle mortar AO & frosted top-edge highlight
          g.strokeStyle = "rgba(86,98,124,.30)"; g.lineWidth = 1.1; g.stroke();
          g.fillStyle = "rgba(255,255,255,.32)";
          g.fillRect(x0 + 2, y0 + 1, Math.max(2, w - 4), 2.2);
        }
      }
      const line = (x, w, col, k, amp) => { g.beginPath(); for (let y = -16; y <= CH + 16; y += 12) g.lineTo(x * ux + wob(y, k) * amp, y); g.lineWidth = w * ux; g.strokeStyle = col; g.lineCap = "round"; g.stroke(); };
      // packed-snow dusting across the center crown & frost-filled seams
      [1.9, 1.35, 0.85].forEach((w, i) => line(5.1, w * 2, "rgba(244,248,255," + (0.20 + i * 0.12) + ")", 2, 0.3));
      // subtle glinting sled-runner tracks (soft shadow groove + bright ice-glint rim)
      [2.65, 3.5, 6.7, 7.55].forEach((x, i) => {
        line(x, 0.24, "rgba(148,162,188,.26)", i, 0.42);
        line(x, 0.08, "rgba(128,144,172,.28)", i, 0.42);
        line(x + 0.11, 0.055, "rgba(255,255,255,.72)", i, 0.42);
      });
      // subtle snow-dusted mottling
      for (let i = 0; i < 110; i++) {
        const x = (0.9 + hash(i) * 8.4) * ux, y = hash(i + 200) * CH, rx = (0.12 + hash(i + 400) * 0.3) * ux, ry = rx * (1.1 + hash(i + 600) * 1.4);
        g.fillStyle = i % 4 ? "rgba(248,251,255," + (0.16 + hash(i + 800) * 0.18) + ")" : "rgba(142,154,178," + (0.08 + hash(i + 800) * 0.09) + ")";
        [0, -CH, CH].forEach((o) => { g.beginPath(); g.ellipse(x, y + o, rx, ry, 0, 0, Math.PI * 2); g.fill(); });
      }
      // soft frosted snow-berm edges along both sides
      [[0.72, 1], [0.72, 4]].forEach(([ins, k], sd) => {
        const bx = (x, y) => (sd ? CW - x * ux : x * ux) + wob(y, k);
        g.beginPath(); for (let y = -16; y <= CH + 16; y += 12) g.lineTo(bx(ins + 0.28, y), y);
        g.lineWidth = 0.44 * ux; g.strokeStyle = "rgba(196,214,238,.42)"; g.stroke();
        g.beginPath(); for (let y = -16; y <= CH + 16; y += 12) g.lineTo(bx(ins, y), y);
        g.lineWidth = 0.62 * ux; g.strokeStyle = "rgba(244,249,255,.68)"; g.stroke();
        g.lineWidth = 0.30 * ux; g.strokeStyle = "rgba(252,254,255,.84)"; g.stroke();
      });
      // smooth lateral alpha feather so road edges blend organically into snow
      g.globalCompositeOperation = "destination-in";
      const edgeMask = g.createLinearGradient(0, 0, CW, 0);
      edgeMask.addColorStop(0, "rgba(255,255,255,0)");
      edgeMask.addColorStop(0.08, "rgba(255,255,255,.42)");
      edgeMask.addColorStop(0.16, "rgba(255,255,255,.92)");
      edgeMask.addColorStop(0.22, "rgba(255,255,255,1)");
      edgeMask.addColorStop(0.78, "rgba(255,255,255,1)");
      edgeMask.addColorStop(0.84, "rgba(255,255,255,.92)");
      edgeMask.addColorStop(0.92, "rgba(255,255,255,.42)");
      edgeMask.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = edgeMask;
      g.fillRect(0, 0, CW, CH);
      g.globalCompositeOperation = "source-over";
    });
    t.wrapT = T3.RepeatWrapping; return mip(t);
  }
  function pathTex() {
    const CW = 64, CH = 256;
    const t = E.canvasTex(CW, CH, (g) => {
      g.clearRect(0, 0, CW, CH);
      const rr = (i, a) => { const x = i, y = i * 1.6, w = CW - 2 * i, h = CH - 2 * y, r = Math.max(4, 22 - i); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = "rgba(222,232,244," + a + ")"; g.fill(); };
      for (let k = 0; k < 7; k++) rr(3 + k * 1.6, 0.14);
      g.globalCompositeOperation = "source-atop";
      for (let i = 0; i < 60; i++) { const x = 12 + hash(i + 31) * 40, y = 14 + hash(i + 77) * (CH - 28), r = 3 + hash(i + 55) * 6; g.fillStyle = i % 3 ? "rgba(186,198,218," + (0.09 + hash(i) * 0.10) + ")" : "rgba(248,251,255,.28)"; g.beginPath(); g.ellipse(x, y, r, r * 2, 0, 0, 7); g.fill(); }
      g.globalCompositeOperation = "destination-in";
      const fx = g.createLinearGradient(0, 0, CW, 0);
      fx.addColorStop(0, "rgba(255,255,255,0)"); fx.addColorStop(0.22, "rgba(255,255,255,.88)"); fx.addColorStop(0.5, "rgba(255,255,255,1)"); fx.addColorStop(0.78, "rgba(255,255,255,.88)"); fx.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fx; g.fillRect(0, 0, CW, CH);
      const fy = g.createLinearGradient(0, 0, 0, CH);
      fy.addColorStop(0, "rgba(255,255,255,0)"); fy.addColorStop(0.14, "rgba(255,255,255,1)"); fy.addColorStop(0.86, "rgba(255,255,255,1)"); fy.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fy; g.fillRect(0, 0, CW, CH);
      g.globalCompositeOperation = "source-over";
    });
    return mip(t);
  }
  /* Village Square paving, painted here: three close greys with quiet joints, snow lying over about 40% (thicker toward the
     rim) and a snowflake medallion round the tree. The old picture had navy joints that shouted over everything else. */
  function plazaTex() {
    const N = 1024, c = N / 2, R = N * 0.47;
    return mip(E.canvasTex(N, N, (g) => {
      const disc = (x, y, r, col, a, ry, rot) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, "rgba(" + col + "," + a + ")"); gr.addColorStop(0.55, "rgba(" + col + "," + a * 0.72 + ")"); gr.addColorStop(1, "rgba(" + col + ",0)"); g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(r, ry || r); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
      g.fillStyle = "#8896b1"; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
      const stone = ["#a5b0c5", "#adb7ca", "#9da9c0"], r0 = 138, step = 33;
      for (let ri = 0; r0 + ri * step < R; ri++) {
        const rIn = r0 + ri * step + 1.6, rOut = r0 + (ri + 1) * step - 1.6, n = Math.round(Math.PI * 2 * (rIn + 16) / 46), off = ri * 0.37;
        for (let i = 0; i < n; i++) {
          const a0 = off + i / n * Math.PI * 2 + 1.7 / rIn, a1 = off + (i + 1) / n * Math.PI * 2 - 1.7 / rIn;
          g.beginPath(); g.arc(c, c, rOut, a0, a1); g.arc(c, c, rIn, a1, a0, true); g.closePath();
          g.fillStyle = stone[Math.floor(hash(ri * 97 + i) * 3)]; g.fill();
          g.strokeStyle = "rgba(236,243,252,.35)"; g.lineWidth = 1.6; g.beginPath(); g.arc(c, c, rIn + 1.6, a0, a1); g.stroke();
        }
      }
      // medallion: pale disc with a six-armed snowflake reaching out from under the tree
      g.fillStyle = "#a3b0c8"; g.beginPath(); g.arc(c, c, r0, 0, 7); g.fill();
      g.strokeStyle = "#dfe8f4"; g.lineWidth = 5; g.beginPath(); g.arc(c, c, r0 - 6, 0, 7); g.stroke();
      g.lineCap = "round"; g.lineWidth = 7;
      for (let i = 0; i < 6; i++) {
        g.save(); g.translate(c, c); g.rotate(i * Math.PI / 3 + Math.PI / 6);
        g.beginPath(); g.moveTo(60, 0); g.lineTo(122, 0); [92, 107].forEach((x) => { g.moveTo(x, 0); g.lineTo(x + 13, 15); g.moveTo(x, 0); g.lineTo(x + 13, -15); }); g.stroke(); g.restore();
      }
      // wind-blown snow: long soft patches, few near the middle, closing up at the rim
      for (let i = 0; i < 78; i++) {
        const a = hash(i + 300) * Math.PI * 2, u = Math.pow(hash(i + 500), 0.55), rad = 165 + u * (R - 165), sr = 16 + hash(i + 700) * 34 + u * 14;
        disc(c + Math.cos(a) * rad, c + Math.sin(a) * rad, sr * 1.9, "226,236,248", 0.5 + 0.38 * u, sr * 0.8, a + 1.57 + (hash(i + 900) - 0.5));
      }
      for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2 + hash(i + 9) * 0.1; disc(c + Math.cos(a) * R * 0.97, c + Math.sin(a) * R * 0.97, 34 + hash(i + 41) * 30, "228,238,249", 0.9); }
      g.globalCompositeOperation = "destination-in";
      const m = g.createRadialGradient(c, c, N * 0.40, c, c, N * 0.495); m.addColorStop(0, "rgba(255,255,255,1)"); m.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = m; g.fillRect(0, 0, N, N); g.globalCompositeOperation = "source-over";
    }));
  }
  function cocoaApronTex() {
    const W = 512, H = 320, cx = W * 0.56, cy = H * 0.5;
    const t = E.canvasTex(W, H, (g) => {
      g.clearRect(0, 0, W, H);
      // feathered snowy border halo so cobblestone apron melts seamlessly into village snow
      for (let k = 0; k < 5; k++) {
        g.save();
        g.beginPath();
        g.ellipse(cx - 12, cy, W * (0.45 - k * 0.025), H * (0.44 - k * 0.025), 0, 0, Math.PI * 2);
        g.fillStyle = "rgba(232,242,254," + (0.16 + k * 0.06) + ")";
        g.fill();
        g.restore();
      }
      g.save();
      g.beginPath();
      g.moveTo(0, cy - 58);
      g.bezierCurveTo(W * 0.25, cy - 76, W * 0.42, 18, cx + 10, 18);
      g.bezierCurveTo(W - 22, 18, W - 14, cy - 42, W - 14, cy);
      g.bezierCurveTo(W - 14, cy + 42, W - 22, H - 18, cx + 10, H - 18);
      g.bezierCurveTo(W * 0.42, H - 18, W * 0.25, cy + 76, 0, cy + 58);
      g.closePath();
      g.fillStyle = "#b8c4d6";
      g.fill();
      g.clip();
      const stoneCols = ["#a9b4c6", "#bcc2cb", "#9ba7bc", "#c6c4be", "#98a6be", "#cdd2dc"];
      const cw = 26, ch = 22, rows = Math.ceil(H / ch) + 1, cols = Math.ceil(W / cw) + 1;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c < cols; c++) {
          const idx = r * 47 + c + 91;
          const x = c * cw + off + (hash(idx) - 0.5) * 2.4;
          const y = r * ch + (hash(idx + 11) - 0.5) * 2.0;
          g.fillStyle = stoneCols[Math.floor(hash(idx + 23) * stoneCols.length)];
          g.beginPath();
          if (g.roundRect) g.roundRect(x + 1.5, y + 1.5, cw - 3.2, ch - 3.2, 4.5);
          else g.rect(x + 1.5, y + 1.5, cw - 3.2, ch - 3.2);
          g.fill();
          g.strokeStyle = "rgba(94,108,136,.30)"; g.lineWidth = 1.25; g.stroke();
          g.fillStyle = "rgba(255,255,255,.30)";
          g.fillRect(x + 3.5, y + 2.6, cw - 7.5, 2.0);
        }
      }
      // ultra-soft radial curb frost wisps (never opaque patches bleeding over cobblestones)
      for (let i = 0; i < 24; i++) {
        const x = (0.15 + hash(i + 411) * 0.75) * W;
        const y = (hash(i + 523) < 0.5 ? 0.06 + hash(i + 601) * 0.09 : 0.85 + hash(i + 601) * 0.09) * H;
        const sr = 12 + hash(i + 709) * 14;
        const sg = g.createRadialGradient(x, y, 1, x, y, sr);
        sg.addColorStop(0, "rgba(244,249,255,.32)");
        sg.addColorStop(1, "rgba(244,249,255,0)");
        g.fillStyle = sg;
        g.beginPath(); g.arc(x, y, sr, 0, Math.PI * 2); g.fill();
      }
      g.restore();
      // soft outer alpha feather on left neck, right edge & top/bottom borders
      g.globalCompositeOperation = "destination-in";
      const fadeX = g.createLinearGradient(0, 0, W, 0);
      fadeX.addColorStop(0, "rgba(255,255,255,0)");
      fadeX.addColorStop(0.14, "rgba(255,255,255,.95)");
      fadeX.addColorStop(0.86, "rgba(255,255,255,1)");
      fadeX.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fadeX;
      g.fillRect(0, 0, W, H);
      const fadeY = g.createLinearGradient(0, 0, 0, H);
      fadeY.addColorStop(0, "rgba(255,255,255,0)");
      fadeY.addColorStop(0.10, "rgba(255,255,255,1)");
      fadeY.addColorStop(0.90, "rgba(255,255,255,1)");
      fadeY.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = fadeY;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
    });
    return mip(t);
  }
  function creekCurve(n) {
    const pts = CREEK_PTS.map(([x, z]) => new T3.Vector2(x, z));
    const curve = new T3.SplineCurve(pts);
    return curve.getPoints(n || 34);
  }
  function buildCreekMesh(samples) {
    const pos = [], nor = [], uv = [], col = [], idx = [], w = 1.52;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i], p0 = samples[Math.max(0, i - 1)], p1 = samples[Math.min(samples.length - 1, i + 1)];
      const dx = p1.x - p0.x, dz = p1.y - p0.y, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len, ww = w * (0.9 + 0.22 * Math.sin(i * 0.6));
      pos.push(p.x - nx * ww, 0.015, p.y - nz * ww, p.x, 0.014, p.y, p.x + nx * ww, 0.015, p.y + nz * ww);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      const v = (i / (samples.length - 1)) * 8;
      uv.push(0, v, 0.5, v, 1, v);
      const pulse = 0.04 * Math.sin(i * 0.85);
      // ice-white frosted banks fading smoothly into soft glacial-blue core channel
      col.push(0.94, 0.97, 1.0, 0.52 + pulse, 0.74 + pulse, 0.94, 0.94, 0.97, 1.0);
      if (i < samples.length - 1) {
        const b = i * 3;
        idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
      }
    }
    const g = new T3.BufferGeometry();
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T3.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new T3.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new T3.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.userData.shared = true;
    const tex = mip(E.canvasTex(128, 256, (c) => {
      const gr = c.createLinearGradient(0, 0, 128, 0);
      gr.addColorStop(0, "rgba(236,245,255,0)");
      gr.addColorStop(0.18, "rgba(232,243,255,0.85)");
      gr.addColorStop(0.35, "rgba(188,220,248,0.95)");
      gr.addColorStop(0.5, "rgba(170,210,244,0.96)");
      gr.addColorStop(0.65, "rgba(188,220,248,0.95)");
      gr.addColorStop(0.82, "rgba(232,243,255,0.85)");
      gr.addColorStop(1, "rgba(236,245,255,0)");
      c.fillStyle = gr; c.fillRect(0, 0, 128, 256);
      c.strokeStyle = "rgba(246,252,255,.52)"; c.lineCap = "round";
      for (let i = 0; i < 18; i++) {
        c.lineWidth = 1.4 + (i % 2) * 0.8;
        const x = 32 + (i * 21) % 64, y = (i * 31) % 240;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + (i % 2 ? 12 : -10), y + 22); c.stroke();
      }
    }));
    tex.wrapT = T3.RepeatWrapping;
    const mat = E.soft(new T3.MeshLambertMaterial({ map: tex, color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), { ice: true, spec: 0.85, rim: 0.55, sparkle: false, snow: false });
    mat.userData.shared = true;
    const m = new T3.Mesh(g, mat); m.renderOrder = -4; m.matrixAutoUpdate = false;
    return m;
  }
  function buildCurvedRoadMesh(splines, tex, order) {
    const pos = [], uv = [], fade = [], idx = [], hw = 3.2;
    const splinePts = splines.map((c) => c.getPoints(Math.max(32, Math.round(c.getLength() / 1.8))));
    const isJunctionEnd = (pt, ci) => {
      if (Math.hypot(pt.x - SQUARE.x, pt.y - SQUARE.z) < 16.5) return true;
      for (let oi = 0; oi < splinePts.length; oi++) {
        if (oi === ci) continue;
        const o = splinePts[oi];
        for (let j = 0; j < o.length; j++) if (Math.hypot(pt.x - o[j].x, pt.y - o[j].y) < 3.4) return true;
      }
      return false;
    };
    splines.forEach((curve, ci) => {
      const pts = splinePts[ci], base = pos.length / 3, y = 0.020 + ci * 0.0008;
      const totalLen = curve.getLength(), fadeStart = isJunctionEnd(pts[0], ci) ? 3.8 : 4.8, fadeEnd = isJunctionEnd(pts[pts.length - 1], ci) ? 3.8 : 4.8;
      let dist = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
        if (i > 0) dist += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
        const dx = p1.x - p0.x, dz = p1.y - p0.y, len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        let f = 1;
        if (fadeStart > 0 && dist < fadeStart) { const u = dist / fadeStart; f = Math.min(f, u * u * (3 - 2 * u)); }
        if (fadeEnd > 0 && totalLen - dist < fadeEnd) { const u = Math.max(0, (totalLen - dist) / fadeEnd); f = Math.min(f, u * u * (3 - 2 * u)); }
        pos.push(p.x - nx * hw, y, p.y - nz * hw, p.x + nx * hw, y, p.y + nz * hw);
        uv.push(0, dist / 12.0, 1, dist / 12.0);
        fade.push(f, f);
        if (i < pts.length - 1) { const b = base + i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
    });
    const g = new T3.BufferGeometry();
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T3.Float32BufferAttribute(uv, 2));
    const nrm = new Float32Array(pos.length); for (let ni = 1; ni < nrm.length; ni += 3) nrm[ni] = 1;
    g.setAttribute("normal", new T3.BufferAttribute(nrm, 3));
    g.setAttribute("aFade", new T3.Float32BufferAttribute(fade, 1));
    g.setIndex(idx); g.userData.shared = true;
    const mat = pathMat(tex, -2), soft = mat.onBeforeCompile, softKey = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => "road" + softKey();
    mat.onBeforeCompile = (sh) => {
      soft(sh);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aFade;\nvarying float vEndFade;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEndFade = aFade;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vEndFade;")
        .replace("#include <alphamap_fragment>", "#include <alphamap_fragment>\ndiffuseColor.a *= vEndFade;");
    };
    mat.userData.shared = true;
    const m = new T3.Mesh(g, mat); m.renderOrder = order == null ? -3 : order; m.matrixAutoUpdate = false;
    return m;
  }
  function buildVillageRamp(w, h, len) {
    const P = [], L = [], segs = 4, CEDAR_D = 0x5c3419, CEDAR = 0x945b30, DECK_LO = 0xb08456, DECK_HI = 0xcaa276;
    const penCols = [0xd93a48, 0xffcf4a, 0x2f9a5f];
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const z0 = -len * 0.5 + u0 * len, z1 = -len * 0.5 + u1 * len;
      const y0 = h * u0 * u0, y1 = h * u1 * u1, ym = (y0 + y1) * 0.5, zc = (z0 + z1) * 0.5;
      const dz = z1 - z0, dy = y1 - y0, sl = Math.atan2(dy, dz), segLen = Math.hypot(dz, dy) + 0.05;
      // sculpted packed-snow launch bank base + warm light-cedar plank deck
      const baseH = Math.max(0.14, ym + 0.04);
      P.push({ g: box(w + 0.14 - i * 0.04, baseH, dz + 0.08), c: 0xa4bce0, c2: 0xd4e4f7, p: [0, baseH * 0.5, zc] });
      P.push({ g: box(w - 0.54, 0.14, segLen), c: DECK_LO, c2: DECK_HI, p: [0, ym + 0.05, zc], r: [-sl, 0, 0] });
      // crisp frosted snow berm strips + sturdy cedar timber side rails
      [-1, 1].forEach((s) => {
        P.push(
          { g: box(0.22, 0.12, segLen), c: 0xaac2e3, c2: 0xdeecfb, p: [s * (w * 0.5 - 0.28), ym + 0.07, zc], r: [-sl, 0, 0] },
          { g: box(0.22, 0.24, segLen), c: CEDAR_D, c2: CEDAR, p: [s * (w * 0.5 - 0.09), ym + 0.11, zc], r: [-sl, 0, 0] },
          { g: box(0.18, 0.055, segLen * 0.92), c: 0xb6cef0, c2: 0xe6f1fc, p: [s * (w * 0.5 - 0.09), ym + 0.24, zc], r: [-sl, 0, 0] }
        );
      });
    }
    // flared sculpted packed-snow side berms & grounded dark contact AO lip under launch tail
    P.push({ g: box(w + 0.56, 0.05, len + 0.34), c: 0x3b4d74, p: [0, 0.025, 0] });
    [-1, 1].forEach((s) => {
      P.push(
        { g: dome(0.86, 8, 4), c: 0xa8c0e2, c2: 0xdceafc, p: [s * (w * 0.5 + 0.32), -0.02, -len * 0.14], s: [0.88, 0.38, 1.55] },
        { g: dome(0.76, 8, 4), c: 0xa8c0e2, c2: 0xdceafc, p: [s * (w * 0.5 + 0.30), -0.02, len * 0.28], s: [0.80, 0.58, 1.25] }
      );
      // 3 cedar posts with gold finials + miniature red/gold/green holiday pennants
      [0.24, 0.60, 0.95].forEach((u, pi) => {
        const pz = -len * 0.5 + u * len, yu = h * u * u, ph = yu + (pi === 2 ? 1.42 : 0.85), px = s * (w * 0.5 + 0.22);
        P.push(
          { g: cyl(0.055, 0.072, ph, 6), c: CEDAR_D, c2: CEDAR, p: [px, ph * 0.5, pz] },
          { g: ball(0.095, 6, 4), c: GOLD, p: [px, ph + 0.05, pz] },
          { g: box(0.42, 0.26, 0.04), c: penCols[pi % 3], p: [px + s * 0.23, ph - 0.18, pz] }
        );
      });
    });
    // glowing icy cyan & festive gold launch chevrons against warm dark cedar rails
    [0.30, 0.58, 0.84].forEach((u, idx) => {
      const z = -len * 0.5 + u * len, yu = h * u * u, col = idx === 2 ? 0xffd23f : 0x3ce6ff;
      [-1, 1].forEach((s) => L.push({ g: box(0.54, 0.06, 0.21), c: col, p: [s * 0.26, yu + 0.128, z], r: [-Math.atan2(2 * h * u / len, 1), s * 0.56, 0] }));
    });
    return { P, L };
  }
  /* Entrance and yard spots: a filled, soft-edged circle with a clear rim, tinted by its material (2 triangles each). */
  let ringTexture = null;
  function ringTex() {
    if (ringTexture) return ringTexture;
    const N = 256, c = N / 2;
    ringTexture = mip(E.canvasTex(N, N, (g) => {
      const gr = g.createRadialGradient(c, c, 0, c, c, c * 0.86);
      gr.addColorStop(0, "rgba(255,255,255,.30)"); gr.addColorStop(0.7, "rgba(255,255,255,.42)"); gr.addColorStop(1, "rgba(255,255,255,.62)");
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, c * 0.86, 0, 7); g.fill();
      g.strokeStyle = "rgba(255,255,255,1)"; g.lineWidth = c * 0.13; g.beginPath(); g.arc(c, c, c * 0.86, 0, 7); g.stroke();
    }));
    ringTexture.userData = { shared: true }; return ringTexture;
  }
  /* By day a ring covers the snow like paint; toward night it adds to it instead, like light, so warm colors glow on blue snow
     where paint turned grey. Same material, no extra draw. */
  const ringGlow = (sh) => {
    sh.uniforms.uNight = E.nightFactor;
    sh.fragmentShader = "uniform float uNight;\n" + sh.fragmentShader.replace("#include <premultiplied_alpha_fragment>", "#include <premultiplied_alpha_fragment>\ngl_FragColor.a *= 1.0 - 0.85 * smoothstep(0.4, 1.0, uNight);");
  };
  function makeLightPoolTex() {
    const N = 128, c = N / 2;
    const t = E.canvasTex(N, N, (g) => {
      const gr = g.createRadialGradient(c, c, 2, c, c, c - 2);
      gr.addColorStop(0, "rgba(255,222,146,1)");
      gr.addColorStop(0.35, "rgba(255,184,82,.58)");
      gr.addColorStop(0.7, "rgba(255,148,54,.18)");
      gr.addColorStop(1, "rgba(255,140,40,0)");
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    t.userData = { shared: true }; return t;
  }
  function makeAoBlobTex() {
    const N = 128, c = N / 2;
    const t = E.canvasTex(N, N, (g) => {
      const gr = g.createRadialGradient(c, c, 4, c, c, c - 2);
      gr.addColorStop(0, "rgba(20,30,58,.86)");
      gr.addColorStop(0.45, "rgba(28,44,82,.48)");
      gr.addColorStop(0.78, "rgba(38,54,96,.14)");
      gr.addColorStop(1, "rgba(38,54,96,0)");
      g.fillStyle = gr; g.fillRect(0, 0, N, N);
    });
    t.userData = { shared: true }; return t;
  }

  /* ---------------- The static town (built once, kept between visits) ---------------- */
  let STATIC = null;
  function buildStatic() {
    seed = 11; obstacles.length = 0; creekObs.length = 0; tall.length = 0;
    interactives.forEach((it) => { if (it.block) ob.circ(it.block[0], it.block[1], it.block[2], it.block[3]); });
    const root = new T3.Group(), keep = new T3.Group(), B = Baker(keep), BnoSh = Baker(keep), vm = VM(), glow = GLOW(), shadows = [], signs = [], lods = [], lightPools = [], aoBlobs = [], archNodes = {};
    const kitOn = !!(SD.Kit && SD.Kit.enabled);
    glow.userData.chunk = 60;
    if (S.haloMat) S.haloMat().userData.chunk = 60;
    const mtns = S.mountains({ full: true, scale: 2.0, foothills: false });
    if (E.noShadow) E.noShadow(mtns);
    root.add(S.ground(225));
    if (mtns.isMesh && !mtns.children.length) {   // the ring of mountains in pieces: only those in view are sent (F-14)
      const ring = new T3.Group(); ring.position.copy(mtns.position); ring.quaternion.copy(mtns.quaternion); ring.scale.copy(mtns.scale);
      cutCells(mtns.geometry, 200 / mtns.scale.x).forEach((g) => { const m = new T3.Mesh(g, mtns.material); m.renderOrder = mtns.renderOrder; m.frustumCulled = mtns.frustumCulled; Object.assign(m.userData, mtns.userData); m.userData.noShadow = true; g.userData.shared = true; ring.add(m); });
      root.add(ring);
    } else root.add(mtns);
    const put = (pl, x, z, ry, s, fm) => { if (pl.P.length) B.parts(fm ? fm.vm : vm, pl.P, x, z, ry, s); if (pl.L && pl.L.length) B.parts(fm ? fm.glow : glow, pl.L, x, z, ry, s); };
    const fades = [], fadeMats = (x, z, hw, hd) => {
      const a = E.soft(new T3.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), { sparkle: false }), b = new T3.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
      a.userData.shared = b.userData.shared = true; const f = { vm: a, glow: b, mats: [a, b], x, z, hw, hd, o: 1, shown: 1 }; fades.push(f); return f;
    };
    const backWall = (P, w, h, zw) => {
      for (let y = 0.62; y < h - 0.2; y += 0.6) P.push({ g: box(w, 0.045, 0.03), c: 0x5f3a22, p: [0, y, zw - 0.012] });
      for (let i = 0; i < 5; i++) P.push({ g: box(0.035, 0.6, 0.03), c: 0x5f3a22, p: [-w / 2 + 0.5 + i * (w - 1) / 4 + (i % 2 ? 0.22 : -0.18), 0.32 + ((i * 2) % 4) * 0.6, zw - 0.012] });
      P.push({ g: box(w + 0.16, 0.2, 0.09), c: TRIM, p: [0, h - 0.06, zw - 0.03] }, { g: box(w + 0.1, 0.26, 0.1), c: WOOD_D, p: [0, 0.3, zw - 0.03] });
      P.push(snowPart(dome(1, 9, 3), [-w * 0.2, 0, zw - 0.25], [w * 0.36, 0.3, 0.5]), snowPart(dome(1, 8, 3), [w * 0.32, 0, zw - 0.2], [w * 0.22, 0.22, 0.42]));
    };
    const sideWall = (P, xw, h, z0, z1) => {
      const k = Math.sign(xw), d = z1 - z0, zc = (z0 + z1) / 2;
      for (let y = 0.62; y < h - 0.2; y += 0.6) P.push({ g: box(0.03, 0.045, d), c: 0x5f3a22, p: [xw + k * 0.012, y, zc] });
      P.push({ g: box(0.08, 0.18, d + 0.1), c: TRIM, p: [xw + k * 0.03, h - 0.05, zc] }, { g: box(0.09, 0.24, d + 0.06), c: WOOD_D, p: [xw + k * 0.03, 0.3, zc] });
    };
    const crate = (P, x, y, z, s, ry) => {
      P.push({ g: box(s, s * 0.78, s), c: WOOD_D, c2: 0xb98350, p: [x, y + s * 0.39, z], r: [0, ry, 0] }, { g: box(s * 1.06, s * 0.1, s * 1.06), c: 0x5f3a22, p: [x, y + s * 0.39, z], r: [0, ry, 0] }, snowPart(box(s * 0.96, 0.07, s * 0.96), [x, y + s * 0.8, z], [1, 1, 1], [0, ry, 0]));
    };

    // --- winding spline streets, Village Square plaza, Hot Cocoa courtyard apron, footpaths, and frozen creek
    const flatRoad = buildCurvedRoadMesh(ROAD_SPLINES, roadTex(), -3);
    const flatPlaza = flat([[SQUARE.x, SQUARE.z - 0.5, 34, 32, 0, 0.029, 1]], plazaTex(), -2.5, { stone: true });
    const flatCocoaApron = flat([[27.8, 4.4, 20.5, 11.4, 0, 0.036, 1]], cocoaApronTex(), -2.1, { stone: true });
    const flatPaths = flat(PATHS.map(([x, z, w, l, ry], i) => [x, z, w, l, ry || 0, 0.038 + i * 0.00015, 1]), pathTex(), -2);
    if (E.noShadow) { E.noShadow(flatRoad); E.noShadow(flatPlaza); E.noShadow(flatCocoaApron); E.noShadow(flatPaths); }
    root.add(flatRoad); root.add(flatPlaza); root.add(flatCocoaApron); root.add(flatPaths);

    // winding frozen creek + wooden S.bridge() leading to the Ice Fishing pond
    const creekSamples = creekCurve(46);
    const flatCreek = buildCreekMesh(creekSamples);
    if (E.noShadow) E.noShadow(flatCreek);
    root.add(flatCreek);
    const creekDrifts = [];
    creekSamples.forEach((pt, idx) => {
      const distBridge = Math.hypot(pt.x - BRIDGE.x, pt.y - BRIDGE.z);
      if (distBridge > 2.8 && Math.hypot(pt.x - POND.x, pt.y - POND.z) > POND.r - 0.5) creekObs.push({ x: pt.x, z: pt.y, r: 1.35 });
      if (idx >= 1 && idx < creekSamples.length - 1 && distBridge > 3.1 && Math.hypot(pt.x - POND.x, pt.y - POND.z) > POND.r + 0.4) {
        const p0 = creekSamples[idx - 1], p1 = creekSamples[idx + 1], dx = p1.x - p0.x, dz = p1.y - p0.y, L = Math.hypot(dx, dz) || 1;
        [-1, 1].forEach((side) => {
          const off = 1.85 + rnd() * 0.35;
          creekDrifts.push([pt.x + (-dz / L) * side * off, pt.y + (dx / L) * side * off, 1.85 + rnd() * 0.55, 0.24 + rnd() * 0.16, 1.65 + rnd() * 0.4]);
        });
      }
    });
    if (creekDrifts.length) B.objAt(S.drifts(creekDrifts), BRIDGE.x, BRIDGE.z);
    // wooden S.bridge() spanning the creek
    const bridge = S.bridge(BRIDGE.len);
    B.obj(bridge, BRIDGE.x, BRIDGE.z, BRIDGE.ry);
    shadows.push([BRIDGE.x, BRIDGE.z, 3.8, 2.4]);
    // side railing obstacles along the bridge so the kid stays on the bridge deck
    const bCos = Math.cos(BRIDGE.ry), bSin = Math.sin(BRIDGE.ry);
    [-1.75, 1.75].forEach((lx) => [-3.0, -1.0, 1.0, 3.0].forEach((lz) => {
      ob.circ(BRIDGE.x + lx * bCos + lz * bSin, BRIDGE.z - lx * bSin + lz * bCos, 0.35, 1.2);
    }));

    // 7 baked snow-and-timber stunt jump ramps along wide road sections (zero extra draw calls!)
    RAMPS.forEach((rm) => {
      put(buildVillageRamp(rm.w, rm.h, rm.len), rm.x, rm.z, rm.yaw);
      shadows.push([rm.x, rm.z, 2.4, 2.8]);
      aoBlobs.push([rm.x, rm.z, rm.w * 1.18, rm.len * 1.06, rm.yaw]);
    });

    // organic undulating snowbank drifts hugging outer curves & safe outer plaza curb (strictly clear of drive lanes & Cocoa apron!)
    const underLamp = (d) => LAMPS.some((l) => Math.hypot(d[0] - l[0], d[1] - l[1]) < 3.4 + Math.max(d[2], d[4]));   // a drift would cut a dark hole in the lamp's pool of light
    const curveDrifts = [];
    [0, 1, 2, 3, 4, 5].forEach((ci) => {
      const sp = ROAD_SPLINES[ci], n = ci === 0 ? 18 : 11, pts = sp.getPoints(n);
      for (let i = 1; i < pts.length - 1; i++) {
        if ((i + ci) % 2 === 0 && rnd() < 0.45) continue;
        const p0 = pts[i - 1], p1 = pts[i + 1], pt = pts[i];
        const dx = p1.x - p0.x, dz = p1.y - p0.y, len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        // favor alternating/curve-hugging outer banks rather than matching symmetrical pairs
        const sd = (i % 3 === 0 ? -1 : 1) * (ci % 2 ? -1 : 1);
        const off = 4.5 + rnd(0.2, 1.3), lx = pt.x + nx * sd * off + rnd(-0.5, 0.5), lz = pt.y + nz * sd * off + rnd(-0.5, 0.5);
        if (distToRoad(lx, lz) < 4.1) continue;
        if (Math.hypot(lx - SQUARE.x, lz - SQUARE.z) < 16.5) continue;
        if (lx > 16.5 && lx < 39.5 && lz > -2.5 && lz < 11.0) continue;
        if (Math.hypot(lx - FIREPIT.x, lz - FIREPIT.z) < 5.5) continue;
        if (HOUSES.some((h) => Math.hypot(lx - h[0], lz - h[1]) < 12.5)) continue;
        if (RAMPS.some((rm) => { const dx = lx - rm.x, dz = lz - rm.z, sy = Math.sin(rm.yaw), cy = Math.cos(rm.yaw); return Math.hypot(dx, dz) < 7.5 || (Math.abs(dx * sy + dz * cy) < 10.5 && Math.abs(dx * cy - dz * sy) < 4.5); })) continue;
        if (Object.values(PLACES).some((pl) => Math.hypot(lx - pl.ent[0], lz - pl.ent[1]) < 6.5 || (pl.sign && Math.hypot(lx - pl.sign[0], lz - pl.sign[1]) < 4.5))) continue;
        const w = 1.8 + rnd() * 1.4, h = 0.22 + rnd() * 0.20, l = 1.4 + rnd() * 1.3;
        curveDrifts.push([lx, lz, w, h, l]);
      }
    });
    [
      [14.5, 14.0, 2.2, 0.24, 1.3], [11.4, 16.3, 2.0, 0.22, 1.2], [-6.5, 14.0, 2.1, 0.23, 1.25], [-8.8, 10.9, 2.2, 0.24, 1.3],
      [-10.3, 7.3, 1.9, 0.20, 1.2], [-8.8, -3.9, 2.1, 0.23, 1.25], [-6.5, -7.0, 2.2, 0.24, 1.3], [11.4, -9.3, 2.0, 0.22, 1.2]
    ].forEach((d) => curveDrifts.push(d));
    curveDrifts.forEach((d) => { if (!underLamp(d)) B.objAt(S.drifts([d]), d[0], d[1]); });

    // --- 9 houses (7 on Maple Crescent + 2 south valley cottages), yards, mailboxes
    const HOUSE_SCALES = [[1, 1, 1], [0.94, 0.96, 0.98], [1.04, 1.05, 1.02], [0.91, 0.93, 0.95], [1.03, 1.04, 1.02], [0.93, 0.95, 0.96], [1.02, 1.04, 1.01], [0.96, 0.94, 0.97], [1.02, 1.05, 1.02]];
    const FENCE_SPANS = [5.6, 5.2, 5.6, 4.9, 5.5, 5.2, 5.4, 5.4, 5.6];
    const CABIN_ROOFS = [0x5b3a3a, 0x3b445e, 0x4e3b2f];
    const CABIN_DOORS = [0x2a6b59, 0xb9473b, 0x2f5f8f];
    const kitHouses = (SD.Kit && SD.Kit.enabled && SD.KitBridge && SD.KitBridge.upgradeTownHouses) ? [] : null;
    const pilotNeighbors = new T3.Group();
    pilotNeighbors.name = "sdPilotNeighbors";
    root.add(pilotNeighbors);
    const Bnb = Baker(pilotNeighbors);
    HOUSES.forEach(([x, z, ry, hue], i) => {
      const [sx, sy, sz] = HOUSE_SCALES[i] || [1, 1, 1], variant = i % 3;
      const wc = new T3.Color(), lc = hue == null ? [0x93352f, 0xc9554a] : [wc.setHSL(hue, 0.42, 0.4).getHex(), wc.setHSL(hue, 0.42, 0.56).getHex()];
      let h;
      if (i === 0) {
        h = S.house({ noDoor: true }); if (hue != null) tintHouse(h, hue);
      } else {
        h = S.cabin({ w: 9.4, h: 4.3, d: 5.0, lo: lc[0], hi: lc[1], roof: CABIN_ROOFS[variant], rise: variant === 1 ? 4.4 : 3.1, door: CABIN_DOORS[variant], wins: [[-2.9, 2.5, 1.5, 1.28], [2.9, 2.5, 1.5, 1.28]], variant });
        h.scale.set(sx, sy, sz);
      }
      const hi = new T3.Group(), lo = new T3.Group(), Bh = Baker(hi), Bl = Baker(lo);
      let kitBody = null;
      if (i > 0) {
        /* A cabin is the same near and far, apart from its chimney smoke (F-14): one body, drawn at any distance as
           before; only the smoke comes and goes; the window glow and the halos join the town's. */
        const halo = S.haloMat && S.haloMat(), lit = (c) => c.material === glow || c.material === halo, body = new T3.Group();
        if (kitHouses) { Bh.obj(h, x, z, ry); Bh.flush(body); }
        else { Bnb.obj(h, x, z, ry, 0, lit); Bh.obj(h, x, z, ry, 0, (c) => !lit(c)); Bh.flush(body); }
        pilotNeighbors.add(body);
        kitBody = body;
      } else {
      Bh.obj(h, x, z, ry); Bh.flush(hi);
      const farCab = S.cabin({ w: i === 0 ? 10 : 9.4, h: i === 0 ? 4.6 : 4.3, d: 5, lo: lc[0], hi: lc[1], roof: i === 0 ? 0x5b3a3a : CABIN_ROOFS[variant], rise: i === 0 ? 3.2 : (variant === 1 ? 4.4 : 3.1), door: i === 0 ? 0x2a6b59 : CABIN_DOORS[variant], wins: i === 0 ? [[-3.25, 2.75, 1.7, 1.4], [3.25, 2.75, 1.7, 1.4]] : [[-2.9, 2.5, 1.5, 1.28], [2.9, 2.5, 1.5, 1.28]], variant, noSmoke: true });
      if (i > 0) farCab.scale.set(sx, sy, sz);
      Bl.obj(farCab, x, z, ry); Bl.flush(lo);
      }
      lo.visible = false;
      const houseParent = i === 0 ? root : pilotNeighbors;
      houseParent.add(hi); houseParent.add(lo); lods.push({ x, z, hi, lo });
      if (kitHouses) kitHouses.push({ i, x, z, ry, hue, sx, sy, sz, hi, lo, body: kitBody });
      const f = Math.cos(ry);
      tall.push({ x, z: z + f * 0.6, hw: 6.4 * sx, hd: 4.2 * sz, h: 8.2 * sy });
      if (i === 0) {
        ob.box(x, z, 5.3, 2.6, 4);
        ob.box(x - 4.3, z + 2.8, 1.2, 0.7, 3, true);
        ob.box(x + 4.3, z + 2.8, 1.2, 0.7, 3, true);
        ob.box(x - 3.05, z + 4.05, 0.28, 1.65, 2, true);
        ob.box(x + 3.05, z + 4.05, 0.28, 1.65, 2, true);
        ob.box(x - 2.25, z + 5.42, 0.88, 0.28, 2, true);
        ob.box(x + 2.25, z + 5.42, 0.88, 0.28, 2, true);
      } else [-3.2 * sx, 0, 3.2 * sx].forEach((lx) => { const w = houseWorld(x, z, ry, lx, 1.2); ob.circ(w[0], w[1], 2.9, 2); });
      const BhB = i === 0 ? B : Bnb;
      const fZ = i === 0 ? 13.5 : i < 7 ? (z > -49 ? 10.6 : 13.2) : 7.9;
      const fSpan = FENCE_SPANS[i] || 5.4;
      const fRet = i === 0 ? 7.4 : i < 7 ? (z > -49 ? 5.2 : 7.0) : 4.2;
      const fMid = 1.8 + fSpan * 0.5, fOut = 1.8 + fSpan;
      [-1, 1].forEach((s) => {
        const fp = houseWorld(x, z, ry, s * fMid, fZ);
        BhB.parts(vm, fenceParts(fSpan), fp[0], fp[1], ry);
        const rp = houseWorld(x, z, ry, s * fOut, fZ - fRet * 0.5);
        BhB.parts(vm, fenceParts(fRet), rp[0], rp[1], ry + Math.PI / 2);
        [-fSpan * 0.34, 0, fSpan * 0.34].forEach((df) => { const fo = houseWorld(x, z, ry, s * fMid + df, fZ); ob.circ(fo[0], fo[1], 0.45, 1.2); });
        [-fRet * 0.35, 0, fRet * 0.35].forEach((dz) => { const fr = houseWorld(x, z, ry, s * fOut, fZ - fRet * 0.5 + dz); ob.circ(fr[0], fr[1], 0.4, 1.2); });
        const bp = houseWorld(x, z, ry, s * 4.35 * sx, 3.3 * sz);
        if (i === 0) BhB.obj(S.bush(1), bp[0], bp[1], rnd(0, 6));
        else BhB.parts(vm, [{ g: dome(0.8, 8, 3), c: 0x24644a, c2: 0x3f9c70, s: [1.1, 1, 1] }, snowPart(dome(0.62, 8, 2), [0, 0.42, 0], [1.1, 0.75, 1.1]), { g: dome(0.5, 7, 3), c: 0x24644a, c2: 0x3f9c70, p: [0.75, 0, 0.3] }, snowPart(dome(0.38, 7, 2), [0.75, 0.27, 0.3])], bp[0], bp[1], rnd(0, 6));
        ob.circ(bp[0], bp[1], 0.7, 1);
      });
      const mp = houseWorld(x, z, ry, 2.3, i === 0 ? 13.8 : i < 7 ? (z > -49 ? 11.0 : 13.5) : 8.55);
      const mb = [{ g: box(0.14, 1.2, 0.14), c: WOOD_D, c2: WOOD, p: [0, 0.6, 0] }, { g: box(0.36, 0.34, 0.62), c: [0xd93a48, 0x3f8fe0, 0xffcf4a, 0xe86ca8, 0x2fb8a6, 0x9a6bff, 0x5c7cfa, 0x3fc2b8, 0xff8a3d][i], p: [0, 1.3, 0] }, snowPart(ball(0.3, 7, 5), [0, 1.5, 0], [0.75, 0.4, 1.15]), { g: box(0.05, 0.3, 0.1), c: 0xd93a48, p: [0.21, 1.42, 0.12] }, snowPart(dome(0.3, 7, 3), [0, 0, 0], [1, 0.4, 1])];
      BhB.parts(vm, mb, mp[0], mp[1], ry); ob.circ(mp[0], mp[1], 0.25, 1.4); shadows.push([mp[0], mp[1], 0.45]);
      aoBlobs.push([mp[0], mp[1], 0.85, 0.85, 0]);
      if (typeof S.woodStack === "function") {
        const ws = houseWorld(x, z, ry, -5.55 * sx, 1.35 * sz);
        BhB.obj(S.woodStack(0.88), ws[0], ws[1], ry + Math.PI * 0.5);
        ob.circ(ws[0], ws[1], 0.65, 0.9); shadows.push([ws[0], ws[1], 0.95]);
        aoBlobs.push([ws[0], ws[1], 1.45, 1.05, ry]);
      }
      const dp = houseWorld(x, z, ry, 0, 5.8);
      lightPools.push([dp[0], dp[1], 9.0, 6.4]);   // warm spill from the front windows
    });

    // --- Wrought-iron street lamps along Maple Crescent, Village Square, West & East Loops, South Riverbend
    LAMPS.forEach(([x, z, ry]) => {
      B.obj(S.lamp(), x, z, ry); ob.circ(x, z, 0.28, 2); shadows.push([x, z, 0.55]);
      aoBlobs.push([x, z, 0.86, 0.86, 0]);
      lightPools.push([x + 0.42 * Math.cos(ry), z - 0.42 * Math.sin(ry), 9.2, 9.2]);
    });

    // --- Timber Resort Lodge (replaces the Ride Shop stand; id "rideshop" + alias "lodge")
    (function () {
      const lodge = S.lodge();
      B.obj(lodge, LODGE.x, LODGE.z, LODGE.ry);
      if (lodge.userData.board) signs.push(lodge.userData.board);
      tall.push({ x: LODGE.x, z: LODGE.z, hw: 8.6, hd: 6.2, h: 11.0 });
      [[-5.5, -0.3, 4.4], [-1.8, -0.3, 4.4], [1.8, -0.3, 4.4], [5.5, -0.3, 4.4]].forEach(([lx, lz, r]) => {
        const w = lodgeWorld(lx, lz); ob.circ(w[0], w[1], r, 9.0);
      });
      [-3.8, 3.8].forEach((lx) => { const w = lodgeWorld(lx, 5.6); ob.circ(w[0], w[1], 1.9, 4.5); });
      ob.circ(KEEPER.x, KEEPER.z, 0.32, 1.9);
      ob.circ(PARK.x, PARK.z, 1.45, 1.4); shadows.push([PARK.x, PARK.z, 2.1, 1.4]);
      const pl = PLACES.rideshop;
      const signW = lodgeWorld(0, 7.6);
      const lDoor = lodgeWorld(0, 6.0);
      lightPools.push([lDoor[0], lDoor[1], 12.5, 9.5]);
      aoBlobs.push([LODGE.x, LODGE.z, 13.8, 9.2, LODGE.ry]);
      pl.pinPos = new T3.Vector3(LODGE.x, 9.8, LODGE.z);
      pl.signPos = new T3.Vector3(signW[0], 5.2, signW[1]);
    })();

    // --- Village Square: central decorated evergreen, stone firepit, cozy benches
    (function () {
      const sx = SQUARE.x, sz = SQUARE.z;
      if (typeof S.holidayTree === "function") {
        B.obj(S.holidayTree(), sx, sz);
      } else {
        B.obj(S.tree(1.75, 0, { sway: false }), sx, sz);
        const curb = [{ g: cyl(1.42, 1.62, 0.42, 12), c: 0x626e84, c2: 0x9aa6bc, ao: 0.35, p: [0, 0.21, 0] }, snowPart(new THREE.TorusGeometry(1.48, 0.22, 6, 12), [0, 0.4, 0], [1, 1, 0.55], [Math.PI / 2, 0, 0])];
        B.parts(vm, curb, sx, sz);
        const orn = [], cols = [0xff5a5a, 0xffd34d, 0x5ab8ff, 0xff7ab8, 0x5fdc7a];
        [[1.75, 1.65, 8], [1.35, 3.1, 7], [0.92, 4.55, 6]].forEach(([rad, y, cnt], tier) => {
          for (let i = 0; i < cnt; i++) {
            const a = (i / cnt) * Math.PI * 2 + tier * 0.5;
            orn.push({ g: ball(0.11, 6, 4), c: cols[(i + tier) % 5], p: [Math.sin(a) * rad, y, Math.cos(a) * rad] });
          }
        });
        orn.push({ g: new THREE.OctahedronGeometry(0.4, 0), c: 0xffe46b, p: [0, 7.05, 0] });
        B.parts(glow, orn, sx, sz);
      }
      ob.circ(sx, sz, 2.75, 7.5); shadows.push([sx, sz, 2.5]);

      // crackling firepit + benches
      B.obj(S.firepit(), FIREPIT.x, FIREPIT.z);
      ob.circ(FIREPIT.x, FIREPIT.z, 1.45, 1.2); shadows.push([FIREPIT.x, FIREPIT.z, 1.8]);
      aoBlobs.push([FIREPIT.x, FIREPIT.z, 2.9, 2.9, 0]);
      lightPools.push([FIREPIT.x, FIREPIT.z, 10, 10]);
      lightPools.push([sx, sz, 13, 13]);   // the tree lights warm the plaza around it
      [[FIREPIT.x, FIREPIT.z - 2.9, 0], [FIREPIT.x + 2.9, FIREPIT.z + 0.5, -1.2], [FIREPIT.x - 2.5, FIREPIT.z + 2.4, 2.2],
       [-6.5, 10.5, 0.4], [11.5, 15.5, -2.5]].forEach(([bx, bz, ry]) => {
        B.obj(S.bench(), bx, bz, ry); ob.circ(bx, bz, 0.95, 1.1); shadows.push([bx, bz, 1.2, 0.7]);
        aoBlobs.push([bx, bz, 2.1, 1.05, ry]);
      });
    })();

    // --- Hot Cocoa Stand (east side of Village Square, facing west across the plaza)
    (function () {
      const P = [], L = [], x = 37.0, z = 4.5, ry = -Math.PI / 2;
      P.push({ g: box(4.6, 1.15, 1.1), c: WOOD_D, c2: 0xb98350, p: [0, 0.58, 1.0] }, { g: box(4.9, 0.14, 1.4), c: 0xd9a066, p: [0, 1.2, 1.0] }, { g: box(4.6, 3.0, 0.2), c: 0x7d4a2c, c2: 0xa8703f, p: [0, 1.5, -1.0] }, { g: box(4.6, 0.3, 2.2), c: WOOD_D, p: [0, 0.15, 0] });
      const RED = 0xd93a48, CREAM = 0xfff8f0;
      [-1, 1].forEach((s) => {
        for (let k = 0; k < 7; k++) P.push({ g: new T3.CylinderGeometry(0.1, 0.1, 0.45, 6, 1, true), c: k % 2 ? CREAM : RED, p: [s * 2.25, 0.225 + k * 0.45, 1.45] });
        P.push({ g: ball(0.14, 6, 5), c: 0xf2b21b, p: [s * 2.25, 3.24, 1.45] }, { g: box(0.2, 3.5, 0.2), c: WOOD_D, p: [s * 2.25, 1.75, -1.0] }, { g: box(0.16, 2.4, 2.3), c: 0x8d5c36, p: [s * 2.3, 1.2, 0.1] }, snowPart(dome(0.8, 8, 3), [s * 2.9, 0, 0.4], [1, 0.5, 1.6]));
      });
      for (let i = 0; i < 8; i++) P.push({ g: box(0.66, 0.1, 3.3), c: i % 2 ? CREAM : RED, p: [-2.31 + i * 0.66, 3.5, 0.35], r: [0.16, 0, 0] });
      P.push({ g: box(5.3, 0.22, 0.07), c: RED, p: [0, 3.13, 1.98] });
      for (let i = 0; i < 16; i++) P.push({ g: new T3.CircleGeometry(0.165, 8, 0, Math.PI), c: i % 2 ? RED : CREAM, p: [-2.475 + i * 0.33, 3.03, 2.02], r: [0, 0, Math.PI] });
      [-2.0, -0.7, 0.7, 2.0].forEach((sx, i) => P.push(snowPart(ball(0.5, 7, 4), [sx, 3.86 + (i % 2) * 0.05, -1.05], [1.5, 0.4, 0.9])));
      [-0.5, 0.5].forEach((sx) => P.push({ g: box(0.08, 0.5, 0.08), c: WOOD_D, p: [sx, 3.8, 0.5] }));
      P.push({ g: box(1.5, 0.1, 0.5), c: WOOD, p: [0, 4.02, 0.5] }, { g: cyl(0.4, 0.34, 0.62, 12), c: CREAM, c2: 0xffffff, p: [0, 4.38, 0.5] }, { g: cyl(0.41, 0.395, 0.16, 12), c: RED, p: [0, 4.3, 0.5] }, { g: new T3.TorusGeometry(0.2, 0.065, 5, 10), c: CREAM, p: [0.45, 4.38, 0.5] }, { g: cyl(0.35, 0.35, 0.05, 12), c: 0x6b3d22, p: [0, 4.69, 0.5] });
      [[0.1, 0.08], [-0.14, -0.04], [0.02, -0.16]].forEach(([a, b]) => P.push({ g: ball(0.13, 6, 4), c: 0xf2e6d8, c2: 0xffffff, p: [a, 4.74, 0.5 + b], s: [1, 0.7, 1] }));
      [-1.5, -0.9, 1.0, 1.6].forEach((sx, i) => { P.push({ g: cyl(0.15, 0.12, 0.26, 10), c: [0xd93a48, 0x4aa3ff, 0xffcf4a, 0x2fb8a6][i], p: [sx, 1.4, 1.1] }, { g: ball(0.12, 7, 5), c: 0xffffff, p: [sx, 1.54, 1.1], s: [1, 0.6, 1] }); });
      P.push({ g: cyl(0.3, 0.3, 0.5, 12), c: 0x8f99ad, c2: 0xc9d3e4, p: [0, 1.52, 1.0] }, { g: box(1.5, 1.0, 0.08), c: 0x24304f, p: [0, 2.25, -0.86] }, { g: box(1.66, 1.16, 0.06), c: TRIM, p: [0, 2.25, -0.9] });
      [0.2, 0, -0.2].forEach((dy, i) => L.push({ g: box(0.9 - i * 0.2, 0.07, 0.1), c: 0xfff1c0, p: [0, 2.3 + dy, -0.8] }));
      for (let i = 0; i < 9; i++) L.push({ g: ball(0.09, 5, 3), c: [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff][i % 4], p: [-2.2 + i * 0.55, 2.78 - Math.sin(i / 8 * Math.PI) * 0.12, 2.0] });
      backWall(P, 4.6, 3.0, -1.1); [-1, 1].forEach((k) => sideWall(P, k * 2.38, 2.4, -1.05, 1.25));
      crate(P, 0.1, 0, -1.5, 0.66, 0.2); crate(P, -0.52, 0, -1.52, 0.5, -0.3);
      if (!kitOn) put({ P, L }, x, z, ry, 1, fadeMats(x, z, 2.0, 2.7));
      ob.box(x, z, 1.85, 2.65, 2); tall.push({ x: x + 0.3, z, hw: 2.3, hd: 3.0, h: 4.4 }); shadows.push([x, z, 2.5, 3.4]);
      aoBlobs.push([x, z, 3.4, 5.4, ry]);
      lightPools.push([x - 1.8, z, 6.8, 6.4]);
      const sm = S.smoke(0.55, 2.2); sm.position.set(x + 0.5, 4.8, z); keep.add(sm);
      [[-1], [1]].forEach(([s]) => { const P2 = [{ g: cyl(0.5, 0.56, 0.9, 10), c: WOOD_D, c2: WOOD, p: [0, 0.45, 0] }, snowPart(dome(0.5, 8, 3), [0, 0.9, 0], [1, 0.4, 1])]; B.parts(vm, P2, x + 0.9, z + s * 3.8); ob.circ(x + 0.9, z + s * 3.8, 0.5, 1); aoBlobs.push([x + 0.9, z + s * 3.8, 1.2, 1.2, 0]); });
    })();

    // --- South-West Park: snowball field, gazebo with town bell, playground
    (function () {
      const fx = -48, fz = 48.0;
      [[-1, 0xd93a48], [1, 0x3f8fe0]].forEach(([s, col]) => {
        const P = [], cxx = fx + s * 5.6;
        for (let i = -3; i <= 3; i++) { const a = i * 0.3, bx = -s * Math.cos(a) * 2.6 + s * 2.6, bz = Math.sin(a) * 4.2, hgt = 3 - Math.abs(i % 2); for (let k = 0; k < hgt; k++) P.push({ g: box(0.86, 0.6, 1.25), c: 0xc0d5f0, c2: SNOW_HI, p: [bx, 0.3 + k * 0.6, bz], r: [0, -s * a + (k % 2) * 0.05, 0] }); P.push(snowPart(ball(0.5, 7, 5), [bx, hgt * 0.6, bz], [1.0, 0.36, 1.3])); }
        P.push({ g: cyl(0.07, 0.09, 4.4, 6), c: WOOD_D, c2: WOOD, p: [s * 1.5, 2.2, 0] }, { g: box(1.3, 0.8, 0.06), c: col, p: [s * 1.5 - s * 0.7, 3.95, 0] }, { g: ball(0.12, 6, 5), c: GOLD, p: [s * 1.5, 4.46, 0] });
        [[0, 0], [0.34, 0.1], [-0.3, 0.2], [0.05, 0.38], [0.06, 0.16]].forEach(([a, b], i) => P.push(snowPart(ball(0.2, 7, 5), [s * 1.9 + a, i === 4 ? 0.44 : 0.16, 1.6 + b])));
        B.parts(vm, P, cxx, fz); ob.box(cxx, fz, 0.9, 4.4, 1.8); shadows.push([cxx, fz, 1.6, 4.6]);
      });
      B.parts(vm, fenceParts(8), fx - 6.2, 37.5, 0); ob.box(fx - 6.2, 37.5, 4.1, 0.12, 1.2);
      B.parts(vm, fenceParts(8), fx + 6.2, 37.5, 0); ob.box(fx + 6.2, 37.5, 4.1, 0.12, 1.2);

      // gazebo with town bell & holiday garland trim
      const gx = -6, gz = 36;
      if (!kitOn) {
        const G = [];
        G.push({ g: cyl(2.7, 2.9, 0.4, 8), c: 0x8f99ad, c2: 0xc9d3e4, p: [0, 0.2, 0] }, { g: cone(3.5, 1.9, 8), c: 0x2f7d5b, c2: 0x3f9c70, p: [0, 4.2, 0] }, { g: cone(3.3, 1.5, 8), c: SNOW_LO, c2: 0xffffff, p: [0, 4.62, 0] }, snowPart(ball(0.34, 8, 6), [0, 5.45, 0]), { g: cyl(3.5, 3.5, 0.16, 8), c: TRIM, p: [0, 3.28, 0] });
        G.push({ g: cyl(0.03, 0.03, 0.42, 5), c: IRON, p: [0, 3.15, 0] }, { g: cone(0.24, 0.16, 6), c: IRON, p: [0, 2.96, 0] });
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4 + Math.PI / 8, px = Math.sin(a) * 2.5, pz = Math.cos(a) * 2.5;
          G.push({ g: box(0.2, 3, 0.2), c: TRIM, p: [px, 1.8, pz] });
          if (i !== 3 && i !== 4) {
            const b = a + Math.PI / 8;
            G.push({ g: box(1.95, 0.12, 0.1), c: TRIM, p: [Math.sin(b) * 2.32, 1.15, Math.cos(b) * 2.32], r: [0, b, 0] }, { g: box(1.95, 0.5, 0.05), c: 0xd9d2c4, p: [Math.sin(b) * 2.32, 0.8, Math.cos(b) * 2.32], r: [0, b, 0] });
          }
          G.push(snowPart(ball(0.42, 7, 5), [Math.sin(a) * 3.4, 3.42, Math.cos(a) * 3.4], [1.3, 0.4, 1.0]));
          G.push(
            { g: ball(0.14, 6, 4), c: 0xd93a48, p: [Math.sin(a) * 2.62, 3.05, Math.cos(a) * 2.62], s: [1.3, 0.85, 0.8] },
            { g: ball(0.08, 5, 4), c: GOLD, p: [Math.sin(a) * 2.68, 3.05, Math.cos(a) * 2.68] }
          );
        }
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2, sag = Math.abs(Math.sin(i / 24 * Math.PI * 8)) * 0.12;
          G.push({ g: ball(0.16, 5, 4), c: 0x1e5c42, c2: 0x398c64, p: [Math.sin(a) * 2.66, 3.18 - sag, Math.cos(a) * 2.66], s: [1.1, 0.72, 0.8] });
        }
        const GL = [{ g: cyl(0.15, 0.12, 0.28, 6), c: 0xffd77a, c2: 0xfff6d6, p: [0, 2.78, 0] }];
        for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; GL.push({ g: ball(0.09, 5, 3), c: [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff][i % 4], p: [Math.sin(a) * 3.44, 3.12, Math.cos(a) * 3.44] }); }
        put({ P: G, L: GL }, gx, gz);
      }
      ob.circ(gx, gz, 2.9, 5); shadows.push([gx, gz, 3.6]);
      aoBlobs.push([gx, gz, 6.2, 6.2, 0]);
      lightPools.push([gx, gz, 7.6, 7.6]);

      // playground: swing set and slide
      const Y = [], px = -68, pz = 12;
      [-1, 1].forEach((s) => { [-1, 1].forEach((k) => Y.push({ g: cyl(0.09, 0.09, 3.5, 6), c: 0xd93a48, p: [s * 2.1, 1.65, k * 0.6], r: [k * 0.35, 0, 0] })); Y.push(snowPart(dome(0.5, 7, 3), [s * 2.1, 0, 0], [1, 0.3, 1.6])); });
      Y.push({ g: cyl(0.09, 0.09, 4.5, 6), c: 0xd93a48, p: [0, 3.28, 0], r: [0, 0, Math.PI / 2] }, snowPart(cyl(0.13, 0.13, 4.2, 6), [0, 3.4, 0], [1, 0.6, 1], [0, 0, Math.PI / 2]));
      [-0.9, 0.9].forEach((sx, i) => { [-0.28, 0.28].forEach((d) => Y.push({ g: box(0.035, 2.3, 0.035), c: IRON, p: [sx + d, 2.12, 0] })); Y.push({ g: box(0.74, 0.08, 0.3), c: i ? 0x3f8fe0 : 0xffcf4a, p: [sx, 0.96, 0] }, snowPart(box(0.7, 0.07, 0.28), [sx, 1.03, 0])); });
      Y.push({ g: box(1.3, 0.14, 1.3), c: 0x3f8fe0, p: [5, 2.1, 0] }, { g: box(1.2, 0.12, 3.6), c: 0xffcf4a, c2: 0xffe27a, p: [5, 1.08, 2.25], r: [0.6, 0, 0] }, snowPart(dome(0.8, 8, 3), [5, 0, 4.0], [1, 0.4, 1]));
      [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].forEach(([a, b]) => Y.push({ g: box(0.13, 2.1, 0.13), c: 0xd93a48, p: [5 + a, 1.05, b] }));
      [-1, 1].forEach((s) => { Y.push({ g: box(0.08, 0.36, 3.7), c: 0xd93a48, p: [5 + s * 0.62, 1.22, 2.25], r: [0.6, 0, 0] }); for (let k = 0; k < 4; k++) Y.push({ g: box(0.1, 0.08, 0.5), c: 0xd93a48, p: [5 + s * 0.5, 0.4 + k * 0.45, -0.85] }); });
      B.parts(vm, Y, px, pz, 0.2); ob.box(px, pz, 2.5, 0.9, 3); ob.box(px + 4.6, pz + 0.4, 1.0, 2.4, 2.4); shadows.push([px, pz, 2.6, 1.2], [px + 4.8, pz + 0.6, 1.4, 2.6]);
    })();

    // --- Alpine Craft Grove / Snowman Workshop (far west: x = -94..-76, z = -4..16)
    (function () {
      const wx = -88.0, wz = 0.5;
      if (!kitOn) {
        const c = cabin({ w: 5.6, h: 3.0, d: 4, lo: 0x5c3f9a, hi: 0x8a6bd6, roof: 0x3d2a5e, door: 0xffcf4a, wins: [[-1.75, 1.75, 1.0, 1.0], [1.75, 1.75, 1.0, 1.0]] });
        c.P.push({ g: box(2.6, 0.9, 0.12), c: 0xfff6ec, p: [0, 3.55, 2.06] }, { g: ball(0.3, 8, 6), c: 0xffffff, p: [-0.5, 3.45, 2.2] }, { g: ball(0.22, 8, 6), c: 0xffffff, p: [-0.5, 3.82, 2.2] }, { g: cone(0.06, 0.2, 5), c: 0xff8a3d, p: [-0.5, 3.82, 2.44], r: [Math.PI / 2, 0, 0] }, { g: box(0.9, 0.12, 0.1), c: 0x8a5cf0, p: [0.5, 3.7, 2.16] }, { g: box(0.6, 0.12, 0.1), c: 0x8a5cf0, p: [0.38, 3.4, 2.16] });
        put(c, wx, wz, 0.3);
      }
      ob.box(wx, wz, 3.2, 2.4, 6); shadows.push([wx, wz + 1.4, 3.8, 2.6]);
      [[-89.8, 9.2, 2.0, 0.9], [-81.5, 2.2, 1.2, -0.6]].forEach(([x, z, s, ry]) => { B.obj(S.snowman(), x, z, ry, s); ob.circ(x, z, 0.85 * s, 2.2 * s); shadows.push([x, z, 1.0 * s]); aoBlobs.push([x, z, 1.9 * s, 1.9 * s, 0]); });
      lightPools.push([wx + 0.8, wz + 2.4, 5.2, 5.2]);
      const cr = [{ g: box(1.1, 0.7, 0.8), c: WOOD_D, c2: WOOD, p: [0, 0.35, 0] }, snowPart(box(1.0, 0.1, 0.7), [0, 0.74, 0])];
      [-0.3, 0, 0.3].forEach((dx, i) => cr.push({ g: cone(0.09, 0.5, 6), c: 0xff8a3d, p: [dx, 0.92, (i % 2) * 0.16 - 0.1], r: [0.3, 0, 0.2 * (i - 1)] }));
      B.parts(vm, cr, -83.7, 3.0, 0.3); ob.circ(-83.7, 3.0, 0.9, 1);
      const sb = (r, y, x, z) => ({ g: E.geo("town.sball", () => ball(1, 8, 5)), c: 0xbcd2f2, c2: 0xffffff, p: [x || 0, y, z || 0], s: [r, r * 0.92, r] });
      const builds = [
        [-81.5, 8.5, 0.5, [sb(0.72, 0.6)], 0.8],
        [-85.8, 7.4, -0.2, [sb(0.68, 0.58), sb(0.5, 1.4), { g: cyl(0.025, 0.035, 0.8, 5), c: 0x5f3d24, p: [0.78, 1.5, 0], r: [0, 0, -1.0] }], 0.8],
        [-88.5, 13.0, 0.8, [sb(0.6, 0.5), sb(0.44, 1.22), sb(0.33, 1.78), { g: cone(0.06, 0.3, 6), c: 0xff8a3d, p: [0, 1.78, 0.45], r: [Math.PI / 2, 0, 0] }, { g: cyl(0.25, 0.3, 0.3, 8), c: 0x8a5cf0, p: [0, 2.14, 0] }], 0.7]
      ];
      builds.forEach(([x, z, ry, P2, r]) => { B.parts(vm, P2, x, z, ry); ob.circ(x, z, r, 1.6); shadows.push([x, z, r * 1.25]); aoBlobs.push([x, z, r * 2.1, r * 2.1, 0]); });
      [[-87.0, 15.0, 10, 0], [-79.6, 13.1, 6.1, 0.67]].forEach(([x, z, l, ry]) => {
        B.parts(vm, fenceParts(l), x, z, ry);
        for (let k = -1; k <= 1; k++) ob.circ(x + Math.cos(ry) * k * l * 0.32, z - Math.sin(ry) * k * l * 0.32, 0.42, 1.2);
      });
    })();

    // --- Sled Hill at east edge
    (function () {
      const g = new T3.RingGeometry(0.01, HILL.R, 40, 12), p = g.attributes.position; g.rotateX(-Math.PI / 2);
      for (let i = 0; i < p.count; i++) p.setY(i, hillY(p.getX(i) + HILL.x, p.getZ(i) + HILL.z));
      g.computeVertexNormals();
      const hill = new T3.Mesh(E.merge([{ g, c: 0xc6d8f0, c2: 0xf4f8ff, p: [HILL.x, 0.01, HILL.z] }]), E.vmat({ sparkle: true, rim: 0 })); hill.geometry.userData.shared = true; root.add(hill);
      const P = [], z0 = -14, sx0 = 104, sz0 = -14;
      for (let i = 0; i < 9; i++) {
        const xa = 97 + i * 2, xb = xa + 2, ya = hillY(xa, z0), yb = hillY(xb, z0), ang = Math.atan2(yb - ya, 2), len = Math.hypot(2, yb - ya);
        [-0.5, 0.5].forEach((dz) => P.push({ g: box(len, 0.05, 0.2), c: 0xa9bbd4, p: [xa + 1 - sx0, (ya + yb) / 2 + 0.04, z0 + dz - sz0], r: [0, 0, ang] }));
        if (i % 2 === 0) [-1, 1].forEach((s) => { const y = hillY(xa, z0 + s * 2); P.push({ g: cyl(0.05, 0.05, 1.5, 5), c: TRIM, p: [xa - sx0, y + 0.75, z0 + s * 2 - sz0] }, { g: box(0.6, 0.4, 0.04), c: s > 0 ? 0xd93a48 : 0x3f8fe0, p: [xa + 0.32 - sx0, y + 1.3, z0 + s * 2 - sz0] }); });
      }
      const top = hillY(114, z0); P.push({ g: cyl(0.08, 0.1, 3.4, 6), c: WOOD_D, c2: WOOD, p: [114 - sx0, top + 1.7, z0 - 2.4 - sz0] }, { g: box(1.6, 1.0, 0.06), c: 0xd93a48, p: [114.85 - sx0, top + 2.9, z0 - 2.4 - sz0] }, { g: box(1.6, 0.34, 0.07), c: 0xffffff, p: [114.85 - sx0, top + 2.9, z0 - 2.4 - sz0] });
      B.parts(vm, P, sx0, sz0);
      const sl = S.sled(); sl.position.set(106, hillY(106, z0) + 0.25, z0); sl.rotation.set(0, Math.PI / 2, 0); B.obj(sl);
      if (!kitOn) {
        const c = cabin({ w: 4.8, h: 2.7, d: 3.6, lo: 0x9c2f33, hi: 0xd4514c, roof: 0x4a2c2c, door: 0x24304f, doorX: -1.2, wins: [[1.0, 1.6, 1.5, 0.95]] });
        c.P.push({ g: box(2.0, 0.12, 0.5), c: WOOD, p: [1.0, 0.98, 2.0] }, { g: box(3.0, 0.7, 0.1), c: 0xffcf4a, p: [0, 3.2, 1.86] }, { g: box(2.5, 0.14, 0.12), c: 0xd93a48, p: [0, 3.3, 1.9] }, { g: box(1.9, 0.14, 0.12), c: 0xd93a48, p: [0, 3.05, 1.9] });
        put(c, 95.0, -24.0, 0.25);
      }
      ob.box(95.0, -24.0, 2.5, 2.2, 5); tall.push({ x: 95.0, z: -24.0, hw: 2.8, hd: 2.5, h: 5 }); shadows.push([95.2, -22.8, 3.4, 2.6]);
      lightPools.push([95.5, -21.8, 5.0, 5.0]);
      [[92.0, -19.5, -1.15, 0.3], [92.8, -20.3, -1.2, 0.9]].forEach(([x, z, rx, ry]) => { const s = S.sled(); s.position.set(x, 0.62, z); s.rotation.set(rx, ry, 0.1); B.obj(s); ob.circ(x, z, 0.6, 1); shadows.push([x, z + 0.3, 0.9, 0.5]); });
    })();

    // --- Ice Fishing: frozen pond with hut at south-east peninsula
    let fishingIce = null, skatingIce = null;
    (function () {
      const ice = fishingIce = S.ice(POND.r); ice.position.set(POND.x, 0.035, POND.z); keep.add(ice);
      const rim = [];
      for (let i = 0; i < 18; i++) {
        const a = i / 18 * Math.PI * 2 + 0.15;
        if (a > 3.1 && a < 4.7) continue;   // open where creek & entrance approach enter the pond
        rim.push([POND.x + Math.sin(a) * (POND.r + 1.24), POND.z + Math.cos(a) * (POND.r + 1.24), 2.5 + rnd() * 0.85, 0.24 + rnd() * 0.16, 1.75]);
      }
      B.objAt(S.drifts(rim), POND.x, POND.z);
      if (!kitOn) {
        const c = cabin({ w: 3.4, h: 2.4, d: 3.0, lo: 0x1f6f8f, hi: 0x39a6c4, roof: 0x24304f, door: 0xff8a3d, doorX: -0.7, wins: [], variant: 0 });
        c.P.push({ g: cyl(0.06, 0.07, 3.0, 6), c: WOOD_D, p: [1.9, 3.4, -1.2] }, { g: box(1.1, 0.7, 0.05), c: 0xff8a3d, p: [2.48, 4.5, -1.2] }, { g: cyl(0.13, 0.13, 1.1, 7), c: IRON, p: [-0.9, 3.6, -0.6] }, { g: box(3.9, 0.16, 0.3), c: WOOD, p: [0, 0.08, 1.4] }, { g: box(3.9, 0.16, 0.3), c: WOOD, p: [0, 0.08, -1.4] });
        c.L.push({ g: cyl(0.34, 0.34, 0.1, 12), c: 0xffc878, c2: 0xfff3c4, p: [0.95, 1.6, 1.52], r: [Math.PI / 2, 0, 0] });
        c.P.push({ g: cyl(0.44, 0.44, 0.08, 12), c: TRIM, p: [0.95, 1.6, 1.5], r: [Math.PI / 2, 0, 0] });
        put(c, 63.0, 53.0, -2.36);
      }
      ob.circ(63.0, 53.0, 2.6, 5); shadows.push([63.0, 53.0, 2.9]);
      const sm = S.smoke(0.6, 2.6); sm.position.set(64.0, 4.3, 52.8); keep.add(sm);
      const H = [{ g: cyl(0.62, 0.62, 0.04, 14), c: 0x1f4f7a, p: [0, 0.05, 0] }, { g: new T3.TorusGeometry(0.66, 0.1, 5, 14), c: SNOW_LO, c2: 0xffffff, p: [0, 0.06, 0], r: [Math.PI / 2, 0, 0] }, { g: cyl(0.03, 0.04, 2.0, 5), c: WOOD, p: [0.5, 0.75, 0.9], r: [-0.75, 0, 0.3] }, { g: box(0.5, 0.36, 0.5), c: WOOD_D, p: [1.1, 0.2, 0.9] }, { g: cyl(0.24, 0.2, 0.4, 9), c: 0x3f8fe0, p: [-0.9, 0.22, 0.7] }];
      B.parts(vm, H, 52.5, 47.0, 0.4); ob.circ(52.5, 47.0, 1.0, 1);
      [[45.0, 54.0, 0.9, 1], [66.5, 42.0, 1.1, 3], [54.0, 60.5, 0.85, 5]].forEach(([x, z, s, ry]) => { B.obj(S.rock(s), x, z, ry); ob.circ(x, z, 0.9 * s, 1); shadows.push([x, z, 1.1 * s]); });
    })();

    // --- Wave 4 unlockable activity landmarks (Skating Rink, Beat Studio Cabin, Delivery Trail, Cookie Bakery Cabin)
    (function () {
      // 1. Frozen Mirror Rink south-west
      const rink = skatingIce = S.ice(5.0); rink.position.set(-18, 0.032, 50.0); keep.add(rink);
      const rDrifts = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.2;
        if (Math.cos(a) < -0.72) continue;
        rDrifts.push([-18 + Math.sin(a) * 5.85, 50.0 + Math.cos(a) * 5.85, 2.05 + rnd() * 0.5, 0.22 + rnd() * 0.14, 1.55]);
      }
      if (rDrifts.length) B.objAt(S.drifts(rDrifts), -18, 50.0);
      ob.circ(-18, 52.0, 2.2, 0.5);

      // 2. Beat Studio Music Cabin mid-west
      if (!kitOn) {
        const stC = cabin({ w: 4.4, h: 2.5, d: 3.4, lo: 0x8c2c66, hi: 0xc94f94, roof: 0x3b244a, door: 0xffcf4a, wins: [[-1.3, 1.45, 0.95, 0.85], [1.3, 1.45, 0.95, 0.85]] });
        stC.P.push({ g: box(2.4, 0.65, 0.1), c: 0xfff6ec, p: [0, 3.05, 1.75] }, { g: ball(0.22, 7, 5), c: 0xd959a8, p: [-0.55, 3.02, 1.85] }, { g: box(0.08, 0.58, 0.08), c: 0x24304f, p: [-0.39, 3.24, 1.85] }, { g: box(0.45, 0.14, 0.08), c: 0x24304f, p: [-0.2, 3.48, 1.85] });
        put(stC, -56.0, -8.0, 0.55);
      }
      ob.circ(-56.0, -8.0, 2.8, 5); shadows.push([-55.5, -7.2, 3.0, 2.4]);
      lightPools.push([-54.5, -6.2, 5.4, 5.4]);

      // 3. Snowmobile Delivery Rally Trailhead north-east
      const dlP = [
        { g: box(1.2, 0.8, 0.9), c: WOOD_D, c2: WOOD, p: [0, 0.4, 0] },
        { g: box(1.0, 0.55, 0.7), c: 0xd93a48, p: [0.1, 1.08, 0] },
        { g: box(1.04, 0.12, 0.74), c: 0xffcf4a, p: [0.1, 1.12, 0] }
      ];
      B.parts(vm, dlP, 90.0, 12.0, -0.4); ob.circ(90.0, 12.0, 1.0, 1.5); shadows.push([90.0, 12.0, 1.3]);
      aoBlobs.push([90.0, 12.0, 1.9, 1.6, -0.4]);

      // 4. Warm Cookie Bakery Cabin south-east
      if (!kitOn) {
        const bkC = cabin({ w: 4.8, h: 2.6, d: 3.6, lo: 0xa65326, hi: 0xd97c3e, roof: 0x5c3624, door: 0x2fb8a6, doorX: -1.1, wins: [[1.05, 1.5, 1.2, 0.95]] });
        bkC.P.push({ g: cyl(0.55, 0.55, 0.12, 10), c: 0xfff5ea, p: [0, 3.15, 1.88], r: [Math.PI / 2, 0, 0] }, { g: cyl(0.42, 0.42, 0.14, 10), c: 0xff9ec4, p: [0, 3.15, 1.9], r: [Math.PI / 2, 0, 0] });
        put(bkC, 88.5, 34.0, -Math.PI / 2);
      }
      ob.box(88.5, 34.0, 2.3, 2.8, 5); shadows.push([88.5, 34.0, 2.9, 3.0]);
      lightPools.push([86.2, 34.0, 5.4, 5.4]);
      const bSm = S.smoke(0.55, 2.2); bSm.position.set(88.9, 4.4, 33.5); keep.add(bSm);
    })();

    // --- entrances: arch + signpost for each game
    let signEmoRaw = null, signEmoInk = null;
    const drawOutlinedSign = (board, emoji, title, color) => {
      const tex = board && board.material && board.material.map;
      const cv = tex && tex.sdCanvas; if (!cv) return;
      const g = cv.getContext("2d"), W = 320, H = 200, sc = cv.width / W;
      g.setTransform(sc, 0, 0, sc, 0, 0); g.clearRect(0, 0, W, H);
      const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
      const col = new T3.Color(color == null ? 0xffffff : color);
      const hi = "#" + col.clone().lerp(new T3.Color(0xffffff), 0.55).getHexString();
      const lo = "#" + col.clone().multiplyScalar(0.9).getHexString();
      rr(4, 4, W - 8, H - 8, 34); g.fillStyle = "#1d2b4f"; g.fill();
      rr(12, 11, W - 24, H - 25, 27);
      const gr = g.createLinearGradient(0, 11, 0, H - 14);
      gr.addColorStop(0, hi); gr.addColorStop(0.55, U.hex(col.getHex())); gr.addColorStop(1, lo);
      g.fillStyle = gr; g.fill();
      g.save(); g.clip();
      const snowTop = (dy, fill) => {
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 30 + dy);
        for (let i = 0; i < 7; i++) { const x0 = 8 + i * 44; g.quadraticCurveTo(x0 + 22, 44 + dy + (i % 3) * 5, x0 + 44, 28 + dy + ((i + 1) % 2) * 5); }
        g.lineTo(W, 0); g.closePath(); g.fillStyle = fill; g.fill();
      };
      snowTop(4, "rgba(120,160,215,.45)"); snowTop(0, "#ffffff");
      g.restore();
      rr(12, 11, W - 24, H - 25, 27); g.lineWidth = 2.5; g.strokeStyle = "rgba(255,255,255,.75)"; g.stroke();
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      const text = (s, y, px, max) => { g.font = '700 ' + px + 'px SDDigits, "Fredoka", "Andika", sans-serif'; g.lineWidth = px * 0.24; g.strokeStyle = "rgba(255,255,255,.92)"; g.strokeText(s, W / 2, y, max); g.fillStyle = "#1d2b4f"; g.fillText(s, W / 2, y, max); };
      if (!emoji) { text(title, 116, 78, W - 54); tex.needsUpdate = true; return; }
      const emo = (px, x, y) => {
        if (!signEmoRaw) {
          signEmoRaw = document.createElement("canvas"); signEmoRaw.width = signEmoRaw.height = 256;
          signEmoInk = document.createElement("canvas"); signEmoInk.width = signEmoInk.height = 256;
        }
        const S0 = 256, C0 = 128, rg = signEmoRaw.getContext("2d"), ig = signEmoInk.getContext("2d");
        rg.setTransform(1, 0, 0, 1, 0, 0); rg.clearRect(0, 0, S0, S0);
        rg.textAlign = "center"; rg.textBaseline = "middle";
        rg.font = Math.round(px * sc) + "px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif";
        rg.fillStyle = "#1d2b4f"; rg.fillText(emoji, C0, C0);
        ig.setTransform(1, 0, 0, 1, 0, 0); ig.globalCompositeOperation = "source-over"; ig.clearRect(0, 0, S0, S0);
        ig.drawImage(signEmoRaw, 0, 0);
        ig.globalCompositeOperation = "source-in"; ig.fillStyle = "#1d2b4f"; ig.fillRect(0, 0, S0, S0);
        ig.globalCompositeOperation = "source-over";
        const dw = S0 / sc, hw = dw * 0.5, rad = Math.max(2.2, px * 0.032);
        const halo = g.createRadialGradient(x, y, px * 0.12, x, y, px * 0.62);
        halo.addColorStop(0, "rgba(29,43,79,.26)"); halo.addColorStop(1, "rgba(29,43,79,0)");
        g.fillStyle = halo; g.beginPath(); g.arc(x, y, px * 0.62, 0, Math.PI * 2); g.fill();
        g.save(); g.globalAlpha = 0.42; g.drawImage(signEmoInk, x - hw, y - hw + 2.6, dw, dw);
        g.globalAlpha = 0.96;
        for (let ai = 0; ai < 8; ai++) {
          const ang = (ai / 8) * Math.PI * 2;
          g.drawImage(signEmoInk, x - hw + Math.cos(ang) * rad, y - hw + Math.sin(ang) * rad, dw, dw);
        }
        g.restore();
        g.drawImage(signEmoRaw, x - hw, y - hw, dw, dw);
      };
      const fits = (s, px, max) => { g.font = '700 ' + px + 'px SDDigits, "Fredoka", "Andika", sans-serif'; return g.measureText(s).width <= max; };
      if (fits(title, 42, W - 52) || title.indexOf(" ") < 0) { emo(88, W / 2, 92); text(title, 158, 42, W - 52); tex.needsUpdate = true; return; }
      const words = title.split(" "); let best = null;
      g.font = '700 40px SDDigits, "Fredoka", "Andika", sans-serif';
      for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), w = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || w < best.w) best = { a, b, w }; }
      const px = Math.max(26, Math.min(44, Math.floor(40 * (W - 52) / Math.max(1, best.w))));
      const lp = Math.min(px, 42); emo(66, W / 2, 73); text(best.a, 124, lp, W - 52); text(best.b, 124 + lp * 1.0, lp, W - 52);
      tex.needsUpdate = true;
    };
    const archTrimGeo = getArchTrimGeo(), archLightsGeo = getArchLightsGeo();
    GAME_IDS.forEach((id) => {
      const pl = PLACES[id], gm = SD.Games.get(id) || { name: U.cap(id), icon: "❄️", color: 0xffffff, blurb: "" };
      pl.name = gm.name; pl.icon = gm.icon; pl.blurb = gm.blurb; pl.color = gm.color;
      const ry = Math.atan2(pl.dir[0], pl.dir[1]);
      if (pl.arch) {
        const ax = pl.ent[0] + pl.dir[0] * pl.arch, az = pl.ent[1] + pl.dir[1] * pl.arch;
        if (kitOn && (id === "snowball" || id === "bakery")) {
          archNodes[id] = { trimMat: { color: new T3.Color(), opacity: 1 }, lightMat: { color: new T3.Color(), opacity: 1 } };
        } else {
          B.parts(vm, archBaseParts(), ax, az, ry + Math.PI);
          const trimMat = E.soft(new T3.MeshLambertMaterial({ color: ACCENT[id] || 0xffb422, transparent: true, opacity: 1 }), { sparkle: false });
          const trimMesh = new T3.Mesh(archTrimGeo, trimMat);
          trimMesh.position.set(ax, 0, az); trimMesh.rotation.y = ry + Math.PI; trimMesh.matrixAutoUpdate = false; trimMesh.updateMatrix();
          root.add(trimMesh);
          const lightMat = new T3.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 1 });
          const lightMesh = new T3.Mesh(archLightsGeo, lightMat);
          lightMesh.position.set(ax, 0, az); lightMesh.rotation.y = ry + Math.PI; lightMesh.matrixAutoUpdate = false; lightMesh.updateMatrix();
          root.add(lightMesh);
          archNodes[id] = { trimMat, lightMat };
        }
        [-1, 1].forEach((s) => {
          const qx = ax + s * 1.9 * pl.dir[1], qz = az - s * 1.9 * pl.dir[0];
          ob.circ(qx, qz, 0.28, 2); shadows.push([qx, qz, 0.5]); aoBlobs.push([qx, qz, 0.9, 0.9, 0]);
        });
      }
      const sp = S.signpost(gm.icon, gm.name, gm.color); sp.scale.setScalar(1.15);
      const face = pl.face || [pl.ent[0] - pl.dir[0] * 4, pl.ent[1] - pl.dir[1] * 4], sry = Math.atan2(face[0] - pl.sign[0], face[1] - pl.sign[1]);
      const bb = sp.userData.board;
      bb.geometry = E.merge([{ g: bb.geometry }, { g: bb.geometry, p: [0, 0, -0.387], r: [0, Math.PI, 0] }]);   // the same picture on the back, in the same draw (F-14)
      bb.userData.redraw = () => drawOutlinedSign(bb, gm.icon, gm.name, gm.color);
      bb.userData.redraw();
      B.parts(vm, [{ g: box(2.68, 1.68, 0.24), c: 0x84552f, c2: 0xb98350, p: [0, 2.5, -0.105] }], pl.sign[0], pl.sign[1], sry, 1.15);
      B.obj(sp, pl.sign[0], pl.sign[1], sry);
      const pd = pl.arch || 3.9; pl.pinPos = new T3.Vector3(pl.ent[0] + pl.dir[0] * pd, pl.arch ? 6.0 : 5.6, pl.ent[1] + pl.dir[1] * pd);
      signs.push(sp.userData.board); pl.signPos = new T3.Vector3(pl.sign[0], 2.9, pl.sign[1]);
      ob.circ(pl.sign[0], pl.sign[1], 0.4, 2); shadows.push([pl.sign[0], pl.sign[1], 0.8, 0.5]);
      aoBlobs.push([pl.sign[0], pl.sign[1], 1.1, 0.78, sry]);
    });

    // --- village perimeter drifts, pines, and snowy winter birches (bowl-grounded, zero hillside floaters!)
    const drifts = [], trees = [], far = [], b = BOUND;
    const edge = (x, z, nx, nz, corner) => {
      const hillSide = Math.hypot(x - HILL.x, z - HILL.z) < HILL.R + 6;
      if (!hillSide) drifts.push([x + nx * 2.8, z + nz * 2.8, corner ? 7.2 : (nz ? 8.0 : 5.2) + rnd() * 2.0, 1.8 + rnd() * 1.8, corner ? 7.2 : (nz ? 5.2 : 8.0) + rnd() * 2.0]);
      if (!hillSide && rnd() < 0.76) {
        const d = 5.8 + rnd() * 5.2, tx = x + nx * d + rnd(-1.6, 1.6), tz = z + nz * d + rnd(-1.6, 1.6);
        if (Math.hypot(tx - HILL.x, tz - HILL.z) > HILL.R + 6.5) {
          far.push([tx, tz, 1.15 + rnd() * 0.65]);
          if (rnd() < 0.55) far.push([tx + rnd(-2.8, 2.8), tz + rnd(-2.8, 2.8), 0.82 + rnd() * 0.42]);
        }
      }
    };
    for (let x = b.x0 + b.r; x <= b.x1 - b.r; x += 10.5) { edge(x, b.z0, 0, -1); edge(x + 3.2, b.z1, 0, 1); }
    for (let z = b.z0 + b.r; z <= b.z1 - b.r; z += 10.5) { edge(b.x0, z, -1, 0); edge(b.x1, z + 3, 1, 0); }
    [[b.x0 + b.r, b.z0 + b.r, Math.PI], [b.x1 - b.r, b.z0 + b.r, Math.PI / 2], [b.x1 - b.r, b.z1 - b.r, 0], [b.x0 + b.r, b.z1 - b.r, -Math.PI / 2]].forEach(([ox, oz, a0]) => { for (let k = 0.5; k < 3; k++) { const a = a0 + k * Math.PI / 6, nx = Math.sin(a), nz = Math.cos(a); edge(ox + nx * b.r, oz + nz * b.r, nx, nz, true); } });
    drifts.push(
      [-52, -82, 48, 6.2, 18], [46, -84, 52, 6.8, 18], [-6, 86, 68, 5.8, 18],
      [-122, 6, 22, 5.6, 48], [116, 48, 26, 3.8, 34], [112, 22, 20, 3.2, 24],
      [104, 62, 24, 4.0, 26], [-104, 72, 28, 5.2, 20], [98, 74, 28, 5.0, 20]
    );
    [[98, 22, 1.35], [103, 28, 1.55], [96, 36, 1.25], [105, 42, 1.62], [100, 50, 1.4], [108, 16, 1.42], [105, -2, 1.3], [103, 8, 1.48],
      // upper-left Sled Hill shoulder & south flank alpine pines (seated on hillY, clear of sled run z=-14)
      [106, -29, 1.36], [110, -33, 1.54], [115, -28, 1.26], [119, -32, 1.46], [123, -26, 1.22], [128, -33, 1.44], [113, -24, 1.08], [133, -29, 1.36],
      [108, -3, 1.22], [114, 2, 1.40], [121, 5, 1.34], [128, -1, 1.24], [135, -3, 1.38],
      // clustered mid-ground/distant pine groupings across outer rolling hills
      [-84, -62, 1.42], [-80, -65, 1.12], [-58, -66, 1.50], [-53, -69, 1.15], [-26, -68, 1.46], [-21, -71, 1.16],
      [12, -68, 1.45], [17, -71, 1.14], [48, -66, 1.48], [53, -69, 1.20], [82, -60, 1.44], [86, -63, 1.12],
      [-98, 22, 1.42], [-95, 26, 1.08], [-92, 58, 1.46], [-87, 61, 1.14], [-56, 68, 1.48], [-51, 71, 1.16],
      [-14, 72, 1.50], [24, 68, 1.46], [29, 71, 1.15], [76, 66, 1.45], [81, 69, 1.12]
    ].forEach((p) => far.push(p));
    // snowy rocky outcrops along Sled Hill shoulders & sparse rolling horizon hills
    [
      [107, -26, 1.15, 0.6], [117, -29, 1.32, 2.1], [125, -26, 1.18, 4.2], [111, -1, 1.10, 1.4], [124, 2, 1.24, 3.7],
      [-74, -62, 1.25, 0.8], [-38, -66, 1.32, 2.6], [32, -66, 1.28, 4.9], [74, -56, 1.24, 1.1], [-94, 16, 1.20, 3.2], [82, 58, 1.28, 5.1], [-42, 66, 1.22, 2.2]
    ].forEach(([rx, rz, rs, rry]) => {
      const r = S.rock(rs);
      r.position.y = Math.max(0, hillY(rx, rz) - 0.16);
      BnoSh.obj(r, rx, rz, rry);
    });
    // low snow border cushions strictly south of Hot Cocoa apron (zero mounds on north cobblestone road!)
    BnoSh.objAt(S.drifts([[25.6, 10.9, 1.9, 0.22, 1.1], [31.2, 10.8, 2.0, 0.24, 1.15]]), 28.0, 4.4);

    // trees inside the village: asymmetric natural clusters (varied scales 0.80–1.26, clear of roads & ramps!)
    [
      [-65.5, -43.5, 1.18, 0], [-63.0, -46.2, 0.86, 2], [-67.2, -46.8, 0.94, 3],
      [-39.2, -46.2, 1.16, 3], [-41.8, -48.5, 0.84, 0],
      [-13.5, -47.5, 1.12, 2], [-15.8, -50.0, 0.82, 1],
      [13.8, -47.0, 1.14, 3], [16.4, -49.6, 0.85, 0],
      [39.5, -46.2, 1.22, 1], [37.0, -48.8, 0.88, 3],
      [64.8, -43.2, 1.20, 0], [67.4, -45.8, 0.86, 2],
      [-93.0, -28.0, 1.24, 1], [-90.2, -31.2, 0.82, 0], [91.5, -31.5, 1.18, 3], [94.2, -29.2, 0.85, 1],
      [-22.5, -20.5, 1.10, 3], [-25.2, -22.8, 0.80, 0], [21.8, -20.8, 1.16, 0], [24.6, -23.0, 0.82, 2], [-13.5, -14.8, 1.02, 2], [16.2, -15.6, 1.12, 3],
      [-66.5, -15.5, 1.22, 1], [-69.5, -18.0, 0.86, 3], [-58.5, 3.8, 1.05, 3], [-59.2, 22.8, 1.14, 0], [-82.5, 28.0, 1.26, 2], [-85.2, 30.8, 0.84, 1], [-88.5, 45.8, 1.18, 3],
      [-33.2, 17.8, 1.14, 3], [-30.8, 15.2, 0.80, 2], [-23.8, 17.5, 0.96, 0], [-33.5, 56.2, 1.15, 2], [-30.5, 59.5, 0.88, 3], [-27.5, 62.2, 1.24, 1],
      [-4.2, 56.2, 1.18, 1], [-1.5, 58.8, 0.82, 3], [10.2, 44.5, 1.14, 3], [12.8, 47.0, 0.84, 0], [27.0, 13.2, 1.04, 2], [44.5, 15.2, 1.22, 3], [47.2, 17.8, 0.86, 1], [58.2, 12.2, 1.12, 0],
      [49.2, -14.8, 1.18, 3], [52.2, -15.2, 0.80, 1], [61.5, 9.2, 1.08, 1], [92.5, 46.2, 1.22, 2], [95.0, 48.8, 0.84, 0], [69.8, 62.2, 1.16, 3]
    ].forEach((t) => { trees.push(t); ob.circ(t[0], t[1], 0.72 * t[2], 3.8 * t[2]); tall.push({ x: t[0], z: t[1], cone: 1.75 * t[2], h: 4.5 * t[2], crown: t[3] === 3 ? 1.5 * t[2] : 0 }); });   // variant 3: a bare tree with a wide crown

    // --- Chunk-merged village dressing: firewood stacks, frosted holly shrubs, snow boulders & plaza bunting
    if (typeof S.woodStack === "function") {
      const lw = lodgeWorld(8.65, 2.8);
      [
        [lw[0], lw[1], LODGE.ry + Math.PI * 0.5, 1.05],
        [98.1, -24.2, 0.25 + Math.PI * 0.5, 0.92],
        [91.4, 34.4, -Math.PI * 0.5, 0.88],
        [-58.6, -9.2, 0.55, 0.88]
      ].forEach(([wx, wz, wry, ws]) => {
        B.obj(S.woodStack(ws), wx, wz, wry);
        ob.circ(wx, wz, 0.68 * ws, 0.9); shadows.push([wx, wz, 0.95 * ws]);
        aoBlobs.push([wx, wz, 1.5 * ws, 1.05 * ws, wry]);
      });
    }
    if (typeof S.shrub === "function") {
      const lSh0 = lodgeWorld(-8.35, 4.4), lSh1 = lodgeWorld(8.25, 4.7);
      [
        [lSh0[0], lSh0[1], 1.05, 0.4], [lSh1[0], lSh1[1], 1.02, 2.1],
        [-12.8, -5.2, 0.95, 0.7], [-11.8, 12.6, 0.98, 2.6], [19.4, 12.2, 0.92, 1.4], [21.6, -4.6, 0.90, 4.1],
        [-11.8, 34.8, 0.96, 1.1], [0.2, 34.8, 0.94, 3.2],
        [27.8, 32.8, 0.94, 0.8], [33.6, 26.8, 0.90, 2.2], [39.8, 34.4, 0.96, 4.5],
        [-60.5, 37.8, 1.02, 1.9], [-35.5, 37.8, 1.02, 0.3],
        [-65.2, 50.5, 1.05, 2.9], [-31.0, 50.5, 1.05, 1.2],
        [-24.2, 48.0, 0.95, 3.8], [-11.8, 48.0, 0.95, 0.6],
        [43.8, 53.5, 1.00, 1.5], [67.2, 49.5, 0.98, 3.4]
      ].forEach(([sx, sz, ss, sry]) => {
        if (distToRoad(sx, sz) < 4.1) return;
        B.obj(S.shrub(ss), sx, sz, sry);
        ob.circ(sx, sz, 0.56 * ss, 0.9); shadows.push([sx, sz, 0.78 * ss]);
        aoBlobs.push([sx, sz, 1.25 * ss, 1.25 * ss, 0]);
      });
    }
    [
      [-15.2, -16.8, 0.88, 1.2], [17.8, -17.2, 0.92, 3.7],
      [-34.6, 18.8, 0.94, 0.5], [12.4, 43.2, 0.96, 2.8],
      [-55.5, 62.0, 1.04, 4.1], [40.5, 16.8, 0.92, 1.9],
      [-86.2, 24.5, 1.02, 5.2], [69.5, 21.5, 0.95, 0.9]
    ].forEach(([rx, rz, rs, rry]) => {
      if (distToRoad(rx, rz) < 4.3) return;
      BnoSh.obj(S.rock(rs), rx, rz, rry);
      ob.circ(rx, rz, 0.82 * rs, 1.1); shadows.push([rx, rz, 1.05 * rs]);
    });
    if (typeof S.bunting === "function") {
      [
        [-7.2, -10.8, -11.8, -8.8, { height: 2.9, sag: 0.44 }],
        [-12.6, 8.8, -10.2, 13.4, { height: 2.9, sag: 0.44 }],
        [-58.0, 37.5, -52.2, 37.5, { height: 2.7, sag: 0.46 }],
        [-43.8, 37.5, -38.0, 37.5, { height: 2.7, sag: 0.46 }],
        [-12.2, 33.8, -9.4, 37.4, { height: 2.85, sag: 0.42 }],
        [0.6, 37.6, 3.6, 34.4, { height: 2.85, sag: 0.42 }]
      ].forEach(([x0, z0, x1, z1, opts]) => {
        B.obj(S.bunting(x0, z0, x1, z1, opts));
        ob.circ(x0, z0, 0.24, 2.8); ob.circ(x1, z1, 0.24, 2.8);
        shadows.push([x0, z0, 0.42], [x1, z1, 0.42]);
        aoBlobs.push([x0, z0, 0.8, 0.8, 0], [x1, z1, 0.8, 0.8, 0]);
      });
    }

    far.forEach(([x, z, sc]) => { const fy = Math.max(0, hillY(x, z) - 0.12); tall.push({ x, z, r: 1.1 * sc, h: 3.6 * sc }); BnoSh.parts(vm, farTree(), x, z, rnd(0, 6), sc, fy); shadows.push([x, z, 1.5 * sc]); });
    const binAt = (list, fn, cs) => { const m = new Map(); list.forEach((t) => { const k = Math.floor(t[0] / (cs || CHUNK)) + "|" + Math.floor(t[1] / (cs || CHUNK)); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }); m.forEach((l) => B.objAt(fn(l), l[0][0], l[0][1])); };
    drifts.forEach((d) => { if (!underLamp(d)) BnoSh.objAt(S.drifts([d]), d[0], d[1]); });
    if (kitHouses && kitHouses.length) {
      SD.KitBridge.upgradeTownHouses(root, kitHouses, pilotNeighbors);
      if (SD.KitBridge.upgradeTownProps) SD.KitBridge.upgradeTownProps(root, SQUARE, HOME);
    }
    if (SD.Kit && SD.Kit.enabled && SD.KitBridge && SD.KitBridge.upgradeTownTrees) {
      const forestGrp = new T3.Group(), Bf = Baker(forestGrp);
      const fm = new Map(); trees.forEach((t) => { const k = Math.floor(t[0] / 32) + "|" + Math.floor(t[1] / 32); if (!fm.has(k)) fm.set(k, []); fm.get(k).push(t); });
      fm.forEach((l) => Bf.objAt(S.forest(l), l[0][0], l[0][1])); Bf.flush(forestGrp); root.add(forestGrp);
      SD.KitBridge.upgradeTownTrees(root, forestGrp, trees);
    } else binAt(trees, (l) => S.forest(l), 32);
    binAt(shadows, (l) => S.shadows(l), 48);

    // batched contact AO shadow blobs (1 draw call) + twilight-reactive warm amber light pools (1 draw call)
    const decalGeo = E.geo("town.decal", () => { const p = new T3.PlaneGeometry(1, 1); p.rotateX(-Math.PI / 2); return p; });
    if (aoBlobs.length) {
      const aoMat = new T3.MeshBasicMaterial({ map: makeAoBlobTex(), color: 0xffffff, transparent: true, opacity: 0.58, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      aoMat.userData.shared = true;
      const aoMesh = new T3.InstancedMesh(decalGeo, aoMat, aoBlobs.length);
      aoBlobs.forEach(([x, z, sx, sz, ry], idx) => {
        M4.compose(V3.set(x, 0.044, z), Q4.setFromEuler(EU.set(0, ry || 0, 0)), SC.set(sx, 1, sz));
        aoMesh.setMatrixAt(idx, M4);
      });
      aoMesh.instanceMatrix.needsUpdate = true; aoMesh.renderOrder = -1.5; aoMesh.matrixAutoUpdate = false;
      if (E.noShadow) E.noShadow(aoMesh);
      root.add(aoMesh);
    }
    let lightPoolMat = null, lightPool = null;
    if (lightPools.length) {
      lightPoolMat = new T3.MeshBasicMaterial({ map: makeLightPoolTex(), color: 0xffd27d, transparent: true, opacity: 0.14, blending: T3.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, fog: false });
      lightPoolMat.userData.shared = true;
      const lpMesh = new T3.InstancedMesh(decalGeo, lightPoolMat, lightPools.length);
      lightPools.forEach(([x, z, sx, sz], idx) => {
        M4.compose(V3.set(x, 0.048, z), Q4.set(0, 0, 0, 1), SC.set(sx, 1, sz));
        lpMesh.setMatrixAt(idx, M4);
      });
      lpMesh.instanceMatrix.needsUpdate = true; lpMesh.renderOrder = -0.5; lpMesh.matrixAutoUpdate = false;
      if (E.noShadow) E.noShadow(lpMesh);
      root.add(lightPool = lpMesh);
    }

    const chunks = new T3.Group(), noShChunks = new T3.Group();
    B.flush(chunks, true); BnoSh.flush(noShChunks, true); Bnb.flush(pilotNeighbors, true);
    if (E.noShadow) E.noShadow(noShChunks);
    root.add(chunks); root.add(noShChunks); root.add(keep);
    /* Nothing built here moves (a part that a script is to move later must be marked userData.moves): fix the transforms
       once, so no frame works them out again (F-14). */
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!o.userData.moves) o.matrixAutoUpdate = false; });
    /* three.js still goes through every child in every frame, and works every place out again whenever the group above
       says so, which it does in every frame. Nothing in here moves: once, when the town is put up, is enough ("now"). */
    root.updateMatrixWorld = function (how) { if (how === "now") T3.Object3D.prototype.updateMatrixWorld.call(this, true); };
    chunks.children.forEach((m) => m.geometry.computeBoundingSphere());
    noShChunks.children.forEach((m) => m.geometry.computeBoundingSphere());
    buildGrid();
    return { root, pilotNeighbors, signs, lods, chunks: chunks.children.concat(noShChunks.children), fades, lightPoolMat, lightPool, archNodes, fishingIce, skatingIce };
  }

  /* ---------------- Daily finds + visited places ---------------- */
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

  /* ---------------- The first-time tour (js/core/firstrun.js) ----------------
     Fetched only for a child who needs it, or who asks for it on the Map. How far a child is stands in
     player.townSeen.tour = {v, step, done}: saved, merged between tabs and synced like the places seen. */
  let tourFile = null;
  const STAMP = (/\?v=[^#]+/.exec((document.currentScript && document.currentScript.src) || "") || [""])[0];   // the build's name on this file: browsers keep scripts for a year
  /** The teacher's setting "firstRunTutorial", on unless false. */
  const tourOn = () => (SD.save.settings || {}).firstRunTutorial !== false;
  Town.tourOn = tourOn;
  /** Nothing may interrupt now: the front-door scene, or the first tour (four minutes at most). A Brain Boost waits for it (js/main.js). */
  Town.isIntro = () => !!st && (st.intro || !!(Town.tour && Town.tour.holds()));
  /** Is this child new, or in the middle of the tour? A child who played before there was a tour is not sent through it. */
  Town.needsTour = function (p) {
    if (!p || !tourOn() || (SD.Access && SD.Access.is("blind")) || (window.SD_TOWN_TEST || {}).noIntro) return false;
    const seen = p.townSeen || {}, some = (o) => Object.keys(o || {}).length > 0;
    if (seen.tour) return !seen.tour.done;
    return !(p.coins > 0 || some(p.owned) || some(p.achievements) || some(seen) || some(p.stats.plays) || some(p.stats.skills));
  };
  function startTour(s, asked) {
    s.tour = true;
    tourFile = tourFile || new Promise((ok, no) => {
      const l = document.createElement("link"), f = document.createElement("script");
      l.rel = "stylesheet"; l.href = "css/firstrun.css" + STAMP; document.head.appendChild(l);
      f.src = "js/core/firstrun.js" + STAMP; f.onload = ok; f.onerror = () => { tourFile = null; l.remove(); f.remove(); no(); };   // offline: next time
      document.head.appendChild(f);
    });
    tourFile.then(() => { if (st === s) SD.FirstRun.start(s, asked, { findPath, groundHeight, hideCard, hasOpenModal, HOME }); }, () => {
      s.tour = false;
      const p = s.player; if (Town.needsTour(p)) { (p.townSeen = p.townSeen || {}).tour = p.townSeen.tour || { v: 1, step: 0 }; SD.save.persist(); }   // still owed to this child, also after a game
    });
  }

  /* ---------------- State of one visit ---------------- */
  let st = null;
  const secrets = [], interactives = [], remotes = new Map();
  let FULL_MAX = 3, KID_MAX = 10; const FULL_DIST = 30;
  Town.FULL_MAX = FULL_MAX;
  const ray = new T3.Raycaster(), ndc = new T3.Vector2(), plane = new T3.Plane(new T3.Vector3(0, 1, 0), 0), hitV = new T3.Vector3(), scr = {}, tmpV = new T3.Vector3();
  const camP = new T3.Vector3(), camL = new T3.Vector3(), wantP = new T3.Vector3(), wantL = new T3.Vector3(), arrP = [0, 0, 0], arrL = [0, 0, 0];
  const MODAL_IDS = ["settings", "accessModal", "roamModal", "townMap", "confirm", "create", "audioHub", "mathBoard", "yardSpotModal", "pinPad", "goalsModal", "remediationModal", "results"];
  function hasOpenModal(but) {
    for (let i = 0; i < MODAL_IDS.length; i++) {
      const el = $(MODAL_IDS[i]);
      if (el && !el.hidden && MODAL_IDS[i] !== but) return true;
    }
    const qc = $("qCard");
    return !!(qc && qc.classList.contains("open"));
  }
  const isSnowAngel = (s) => !!(s && s.kid && s.kid.act && s.kid.act.type === "snowangel");
  Town.jump = function () {
    const s = st;
    if (!s || !s.live() || s.intro || isSnowAngel(s)) return false;
    s.jumpBuf = 0.14;
    return true;
  };
  let camModePref = 0;
  const CAM_LABELS = ["Far 3rd Person", "Close 3rd Person", "1st Person"];
  function syncCamBody(s) {
    if (!s || !s.kid) return;
    const fp = s.camMode === 2 && !s.cine && !s.intro && !s.card;
    if (s.kid.body) s.kid.body.visible = !fp;
  }
  Town.setCameraMode = function (m) {
    const s = st;
    const next = ((Math.round(+m) || 0) % 3 + 3) % 3;
    camModePref = next;
    if (!s) return camModePref;
    s.camMode = next;
    syncCamBody(s);
    if (SD.UI && SD.UI.toast) SD.UI.toast("🎥 Camera: " + CAM_LABELS[next]);
    if (!s.cine && !s.intro) snapCam(s);
    return next;
  };
  Town.cycleCamera = function () {
    const s = st;
    return Town.setCameraMode(((s ? s.camMode : camModePref) + 1) % 3);
  };
  const keys = {};
  const KEYMAP = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", KeyQ: "pu", KeyE: "pd" };
  function toggleLookUp(force) {
    const s = st; if (!s) return false;
    s.lookUp = force == null ? !s.lookUp : !!force;
    return s.lookUp;
  }
  window.addEventListener("keydown", (e) => {
    if ((e.code === "Space" || e.key === " ") && st && st.live() && !st.intro) {
      if (e.target && e.target.closest && e.target.closest("input,textarea,select")) return;
      if (e.target && e.target.isContentEditable) return;
      if (hasOpenModal()) return;
      if (SD.Access && (SD.Access.is("switchScan") || SD.Access.is("blind"))) return;
      e.preventDefault();
      Town.jump();
      return;
    }
    if ((e.code === "KeyL" || e.key === "l" || e.key === "L") && !e.ctrlKey && !e.metaKey && !e.altKey && st && st.live() && !st.intro) {
      if (e.target && e.target.closest && e.target.closest("input,textarea,select")) return;
      if (e.target && e.target.isContentEditable) return;
      if (hasOpenModal()) return;
      if (SD.Voice && SD.Voice.isListening && SD.Voice.isListening()) return;
      if (st.santa) {
        e.preventDefault();
        toggleLookUp();
        if (A.sfx && A.sfx.tap) A.sfx.tap();
      }
      return;
    }
    if ((e.code === "KeyR" || e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !e.altKey && st && st.live() && !st.intro) {
      if (e.target && e.target.closest && e.target.closest("input,textarea,select")) return;
      if (e.target && e.target.isContentEditable) return;
      if (hasOpenModal()) return;
      if (SD.Access && SD.Access.is("blind")) return;
      if (SD.Voice && SD.Voice.isListening && SD.Voice.isListening()) return;
      e.preventDefault();
      st.camPitch = 0;
      Town.cycleCamera();
      return;
    }
    if ((e.code === "Escape" || e.key === "Escape") && st && st.card) {
      e.preventDefault();
      hideCard();
      return;
    }
    const k = KEYMAP[e.code] || KEYMAP[e.key];
    if (k && st && !(e.target && e.target.closest && e.target.closest("input,textarea"))) {
      if (isSnowAngel(st)) { if (st.live()) e.preventDefault(); return; }
      if (st.card && (e.repeat || (st.cardGuardT || 0) > 0)) { if (st.live()) e.preventDefault(); return; }
      keys[k] = true; if (st.live()) e.preventDefault();
    }
  });
  window.addEventListener("keyup", (e) => { const k = KEYMAP[e.code] || KEYMAP[e.key]; if (k) keys[k] = false; });
  window.addEventListener("blur", () => { keys.u = keys.d = keys.l = keys.r = keys.pu = keys.pd = false; });
  const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };

  function snowflakeGeo() {
    return E.geo("town.flake", () => {
      const P = [];
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI / 3;
        P.push({ g: box(0.13, 1.1, 0.13), c: 0xf2a81d, c2: 0xffe27a, r: [0, 0, a] });
        [-1, 1].forEach((s) => [-1, 1].forEach((k) => P.push({ g: box(0.1, 0.3, 0.1), c: 0xffd75e, p: [Math.sin(-a) * 0.34 * s + Math.cos(a) * 0.1 * k * s, Math.cos(a) * 0.34 * s + Math.sin(a) * 0.1 * k * s, 0], r: [0, 0, a + k * 0.8 * s] })));
      }
      P.push({ g: ball(0.16, 8, 6), c: 0xfff1b0 });
      return E.merge(P);
    });
  }
  function lowFigure(look) {
    const L = SD.Kid.LOOK, P = [], hy = SD.Kid.HEAD_Y || 2.1;
    [-1, 1].forEach((s) => P.push({ g: box(0.2, 0.8, 0.24), c: L.pants[look.pants], p: [s * 0.14, 0.42, 0] }, { g: box(0.22, 0.16, 0.34), c: L.boots[look.boots], p: [s * 0.14, 0.08, 0.04] }, { g: cyl(0.09, 0.08, 0.66, 5), c: L.jackets[look.jacket], p: [s * 0.36, hy - 0.98, 0], r: [0, 0, s * 0.18] }));
    P.push({ g: cyl(0.25, 0.3, 0.8, 7), c: L.jackets[look.jacket], p: [0, hy - 0.95, 0] }, { g: ball(0.38, 8, 6), c: L.skins[look.skin], p: [0, hy, 0] }, { g: dome(0.41, 8, 4), c: L.hairColors[look.hair], p: [0, hy + 0.03, -0.04] });
    [-1, 1].forEach((s) => P.push({ g: ball(0.055, 5, 4), c: 0x1d2b4f, p: [s * 0.14, hy + 0.02, 0.345], s: [1, 1.25, 0.6] }));
    P.push({ g: box(0.14, 0.035, 0.03), c: 0x8c3b3b, p: [0, hy - 0.15, 0.36] });
    return new T3.Mesh(E.merge(P), VM());
  }

  /* ---------------- Persistent Snow Angel (1 per player, 1 per remote) ---------------- */
  let angelMat = null, flakeHaloMat = null;
  function getAngelMat() {
    if (angelMat) return angelMat;
    const t = E.canvasTex(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      // soft snow impression: blue shaded hollow + crisp bright rim highlight
      const paint = (fn, col, blur) => { g.save(); g.shadowColor = col; g.shadowBlur = blur; g.fillStyle = col; fn(); g.restore(); };
      paint(() => {
        g.beginPath(); g.arc(64, 28, 14, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(64, 62, 16, 22, 0, 0, Math.PI * 2); g.fill();
        // swept angel wings
        [-1, 1].forEach((s) => {
          g.beginPath();
          g.moveTo(64 + s * 10, 44);
          g.quadraticCurveTo(64 + s * 54, 24, 64 + s * 54, 62);
          g.quadraticCurveTo(64 + s * 44, 78, 64 + s * 12, 68);
          g.closePath(); g.fill();
          // swept legs skirt
          g.beginPath();
          g.moveTo(64 + s * 6, 74);
          g.quadraticCurveTo(64 + s * 32, 98, 64 + s * 22, 114);
          g.quadraticCurveTo(64 + s * 10, 112, 64, 86);
          g.closePath(); g.fill();
        });
      }, "rgba(130,164,218,0.68)", 8);
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 3;
      [-1, 1].forEach((s) => {
        g.beginPath(); g.arc(64 + s * 28, 56, 24, s > 0 ? -0.9 : Math.PI - 0.8, s > 0 ? 0.8 : Math.PI + 0.9); g.stroke();
      });
    });
    t.userData = { shared: true };
    angelMat = new T3.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    angelMat.userData.shared = true;
    return angelMat;
  }
  function createSnowAngelMesh() {
    let m;
    if (SD.Kid && typeof SD.Kid.makeSnowAngelMesh === "function") m = SD.Kid.makeSnowAngelMesh();
    else {
      const g = E.geo("town.snowangel", () => {
        const p = new T3.PlaneGeometry(2.1, 2.3);
        p.rotateX(-Math.PI / 2);
        p.translate(0, 0, -0.75);   // kid flops backward (-z) so angel aligns directly beneath their body
        return p;
      });
      m = new T3.Mesh(g, getAngelMat());
      m.renderOrder = 1;
    }
    if (m.material && typeof m.material.clone === "function") {
      const first = m.material; m.material = first.clone();
      if (!first.userData.shared) first.dispose();   // never drawn; E.soft would keep it for good
      m.material.userData = Object.assign({}, m.material.userData, { shared: false });
    }
    return m;
  }
  function placeSnowAngel(owner, x, z, facing, dyn, kid) {
    if (!dyn) return;
    if (!owner.snowAngel) {
      owner.snowAngel = createSnowAngelMesh();
      dyn.add(owner.snowAngel);
    }
    const stSc = (kid && kid._gradeP && kid._gradeP.stature) || 1;
    const off = 1.05 * stSc;
    const f = facing || 0;
    const ax = x - Math.sin(f) * off, az = z - Math.cos(f) * off;
    const gy = groundHeight(ax, az);
    owner.snowAngel.position.set(ax, gy + 0.025, az);
    owner.snowAngel.rotation.y = f;
    owner.snowAngel.scale.set(stSc, 1, stSc);
    owner.snowAngel.visible = true;
    owner.snowAngelStSc = stSc;
    owner.snowAngelProg = (kid && kid.act && kid.act.type === "snowangel") ? 0.04 : 1;
    if (owner.snowAngel.material) {
      owner.snowAngel.material.transparent = owner.snowAngelProg < 1;
      owner.snowAngel.material.opacity = owner.snowAngelProg;
    }
  }

  /* ---------------- Surface height & surface type ---------------- */
  function groundHeight(x, z) {
    // Home porch (wider 6.4 x 3.1 deck + front step)
    const hz = z - HOME.z, hx = Math.abs(x - HOME.x);
    if (hx < 3.2 && hz > 0 && hz < 5.65) return 0.3;
    if (hx < 1.35 && hz >= 5.65 && hz < 6.25) return 0.15;
    // Lodge porch
    const dxL = x - LODGE.x, dzL = z - LODGE.z;
    const lxL = dxL * lodgeCos - dzL * lodgeSin, lzL = dxL * lodgeSin + dzL * lodgeCos;
    if (Math.abs(lxL) < 5.3 && lzL > 4.4 && lzL < 7.35) return 0.44;
    if (Math.abs(lxL) < 2.35 && lzL >= 7.35 && lzL < 8.05) return 0.22;
    // Wooden bridge arch
    const dxB = x - BRIDGE.x, dzB = z - BRIDGE.z, cb = Math.cos(BRIDGE.ry), sb = Math.sin(BRIDGE.ry);
    const lxB = dxB * cb - dzB * sb, lzB = dxB * sb + dzB * cb;
    if (Math.abs(lxB) < 1.65 && Math.abs(lzB) <= BRIDGE.len * 0.5) {
      const u = U.clamp(lzB / (BRIDGE.len * 0.5), -1, 1);
      return BRIDGE.archH * 0.5 * (1 + Math.cos(Math.PI * u)) + 0.08;
    }
    // Stunt jump ramps
    for (let i = 0; i < RAMPS.length; i++) {
      const rm = RAMPS[i], dxR = x - rm.x, dzR = z - rm.z;
      if (Math.abs(dxR) > rm.len || Math.abs(dzR) > rm.len) continue;
      const cy = Math.cos(rm.yaw), sy = Math.sin(rm.yaw);
      const lxR = dxR * cy - dzR * sy, lzR = dxR * sy + dzR * cy;
      if (Math.abs(lxR) < rm.w * 0.52 && Math.abs(lzR) <= rm.len * 0.5) {
        const u = U.clamp((lzR + rm.len * 0.5) / rm.len, 0, 1);
        return rm.h * u * u;
      }
    }
    return 0;
  }
  function surfaceAt(x, z, y) {
    if (y > 0.06) return "wood";
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.3 || Math.hypot(x + 18, z - 50.0) < 5.0) return "ice";
    const onSquare = Math.hypot((x - SQUARE.x) / 15.5, (z - SQUARE.z + 0.5) / 14.5) < 1.0;
    if (onSquare || distToRoad(x, z) < 3.4) return "road";
    return "snow";
  }

  const santaTmpPos = new T3.Vector3(), santaTmpTan = new T3.Vector3();
  /* ---------------- Santa's fly-by (or the mail plane's): three presents, one for each child ----------------
     Two halves, kept apart so a whole street can share a fly-by later:
       shared     x.fly = { seed, at }. The seed gives the three drop spots, the path and the times (flybyPlan); `at` is
                  when it started, on x.p. Town.flyby({ seed, ago }) starts one from outside.
       this child x.took (the seed of the fly-by they took a present from), x.n (paid today), x.door (the seed of
                  a missed one whose present waits at home), x.orn (ornaments ever). Taking a present changes only these.
     x is kept inside the saved world clock, but has its own two counters, because the clock's start over at midnight:
     x.p = seconds played, x.t = the same without the time nobody touched anything. x.last and x.due are the last and the
     next visit on x.t. Only x.n starts over on a new day. */
  const SANTA_FIRST = [180, 360], SANTA_GAP = [600, 840], SANTA_BACK = [20, 40];   // seconds of play; wait after coming outside
  const SANTA_IDLE = 60;       // a minute without a tap, move or key: the child is away and x.t stands still
  const PLAN_MS = 3;           // time per frame for working out the next drop spots
  const SANTA_PAY = 5, SANTA_BONUS = 20, SANTA_PAID_A_DAY = 4;
  const SANTA_LIFE = 180;      // the presents of one fly-by are gone this long after it began
  const SANTA_NEEDS = 36;      // flight and a walk to a present; no Brain Boost within 40 s of that
  const SANTA_GIVE_UP = 600;   // due this long with never a good moment (only quick visits to town): leave it at the door
  const SANTA_WALK_SECS = 22;  // from anywhere in town the nearest present is at most this far at walking speed
  const GIFT_FALL = 4.2, GIFT_REACH = 2.1;
  const santaOn = () => !(SD.save && SD.save.settings && SD.save.settings.santaVisits === false);
  /* What a child sees and hears. With Santa switched off everything about it is plain winter post: no holiday words, pictures or colours. */
  const SANTA_THEME = {
    sky: "🎅", skyCue: "Santa's sleigh overhead!", icon: "🎁",
    flying: "🎅 Santa is dropping 3 presents! Pick one!", look: "Look up! Santa's sleigh is flying overhead!", pick: "Santa dropped three presents. Pick one!",
    map: "A present", door: "A present by your door", waits: "A present is waiting by your door!", got: "A present from Santa!",
    extraIcon: "🎄", extra: "A shiny ornament from Santa!", ask: "Santa has a question for you!",
    menu: { icon: "🎁", label: "Open your present", say: "A present is waiting for you! Say Open your present.", aliases: ["present", "open present", "open my present", "gift"] }
  };
  const PLANE_THEME = {
    sky: "✈️", skyCue: "Mail plane overhead!", icon: "📦",
    flying: "✈️ Mail plane! 3 supply packages. Pick one!", look: "Look up! The mail plane is flying overhead!", pick: "The mail plane dropped three supply packages. Pick one!",
    map: "A supply package", door: "A supply package by your door", waits: "A supply package is waiting by your door!", got: "A supply package from the mail plane!",
    extraIcon: "💌", extra: "A letter with a pretty stamp from the mail plane!", ask: "The mail plane has a question for you!",
    menu: { icon: "📦", label: "Open your package", say: "A supply package is waiting for you! Say Open your package.", aliases: ["package", "supply package", "open package", "open my package"] }
  };
  const theme = () => (santaOn() ? SANTA_THEME : PLANE_THEME);

  function normSanta(x) {
    x = x && typeof x === "object" ? x : {};
    const num = (v) => (isFinite(+v) && +v > 0 ? +v : 0), int = (v) => Math.floor(num(v));
    return {
      day: typeof x.day === "string" ? x.day : "", n: int(x.n), door: int(x.door), orn: int(x.orn), took: int(x.took),
      fly: x.fly && int(x.fly.seed) ? { seed: int(x.fly.seed), at: +x.fly.at || 0 } : null,
      p: num(x.p), t: num(x.t), due: num(x.due), last: x.last != null && isFinite(+x.last) ? +x.last : -1e6
    };
  }
  const seededRnd = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const santaGap = (seed) => SANTA_GAP[0] + (SANTA_GAP[1] - SANTA_GAP[0]) * seededRnd(seed ^ 0x6a9)();   // from the seed, so that two tabs agree
  /** Seconds to the first visit of a day: made from the child and the day, so that two tabs agree here too. */
  function firstWait(day) {
    let h = 7; for (const ch of day + ((SD.save.player && SD.save.player.id) || "")) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    return SANTA_FIRST[0] + (SANTA_FIRST[1] - SANTA_FIRST[0]) * seededRnd(h)();
  }
  /** This child's Santa record on the world clock. A LATER day (never an earlier one) starts the paid count again, and its first visit still keeps the distance from the last. */
  function santaRec() {
    const c = E.worldClock, x = c.santa && c.santa.p != null ? c.santa : (c.santa = normSanta(c.santa)), day = c.day || "";
    if (day > x.day || !x.due) { if (day > x.day) { x.day = day; x.n = 0; } x.due = Math.max(x.t + firstWait(x.day), x.last + SANTA_GAP[0]); }
    if (x.due < x.last + SANTA_GAP[0]) x.due = x.last + SANTA_GAP[1];
    if (x.t < x.last) x.t = x.last;                 // another tab was further on
    if (x.fly && x.p < x.fly.at) x.p = x.fly.at;
    return x;
  }
  /** Let the clock notice midnight first, so that the day cannot change halfway through a visit or a payment. */
  const rollDay = () => { const p = SD.save.player; if (p && SD.save.clockOf) SD.save.clockOf(p); };
  /** A visit has happened, `ago` seconds back: the next is 10 to 14 minutes of play after it. */
  const visitDone = (x, seed, ago) => { x.last = Math.max(x.last, x.t - (ago || 0)); x.due = Math.max(x.due, x.last + santaGap(seed)); };
  /* Both counters follow the world clock's play seconds, in every mode. */
  let lastTouch = 0, tickClock = null, tickPlay = 0;
  const touched = () => { lastTouch = performance.now(); };
  ["pointerdown", "pointermove", "keydown", "wheel", "click"].forEach((e) => window.addEventListener(e, touched, { capture: true, passive: true }));   // click: also from voice and switch
  const childHere = () => performance.now() - lastTouch < SANTA_IDLE * 1000;
  E.onUpdate(() => {
    const c = E.worldClock, x = c.santa, d = c === tickClock ? c.play - tickPlay : 0;
    tickClock = c; tickPlay = c.play;
    if (!x || x.p == null || !(d > 0 && d < 2)) return;
    x.p += d; if (childHere()) x.t += d;
  });
  const saveSanta = () => { if (SD.save.saveClock) SD.save.saveClock(); };

  /* Where the three presents land. Nothing here is tied to today's map: it reads the walking grid and the places. */
  /** Walking distance from cell `from` to every cell, in fifths of a cell (5 straight, 7 across a corner). 65535 = no way. */
  function* walkField(from) {
    const d = new Uint16Array(NX * NZ).fill(65535), ring = [[], [], [], [], [], [], [], []];
    d[from] = 0; ring[0].push(from);
    for (let c = 0, left = 1, done = 0; left; c++) {
      const b = ring[c & 7];
      for (let k = 0; k < b.length; k++) {
        const n = b[k]; if (d[n] !== c) continue;
        const i = n % NX, j = (n - i) / NX;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue;
          const m = v * NX + u; if (grid[m] || (di && dj && (grid[j * NX + u] || grid[v * NX + i]))) continue;
          const q = c + (di && dj ? 7 : 5); if (q < d[m]) { d[m] = q; ring[q & 7].push(m); left++; }
        }
      }
      left -= b.length; done += b.length; b.length = 0;
      if (done > 2000) { done = 0; yield; }
    }
    return d;
  }
  /** Open, level snow with room around it, clear of doors, rings, the family's yard, ice and hidden things. */
  function giftSpotOk(i, j) {
    if (i < 2 || j < 2 || i > NX - 3 || j > NZ - 3) return false;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (grid[(j + b) * NX + i + a]) return false;
    const x = cx(i), z = cz(j), near = (q, r) => Math.hypot(x - q[0], z - q[1]) < r;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (groundHeight(x + a * 1.6, z + b * 1.6) > 0) return false;
    if (surfaceAt(x, z, 0) === "ice" || (Math.abs(x - HOME.x) < 9 && z > HOME.z && z < HOME.z + 18)) return false;
    return !Object.keys(PLACES).some((id) => near(PLACES[id].ent, 7)) && !secrets.some((q) => near(q.pos, 3)) && !interactives.some((q) => q.stand && near(q.stand, 3));
  }
  /* Picks three spots so that SANTA_WALK_SECS holds everywhere: start anywhere, then keep pulling the nearest present
     towards the worst-off place on the map; after 25 pulls, start again somewhere else. Stops at the first set that is
     good enough, so every seed looks different.
     A generator: it yields after each slow step, so the town can spread the work over many frames. */
  function* giftSpots(seed) {
    const rand = seededRnd(seed), spots = [], open = [], STEPS = 25, STARTS = 6;
    for (let n = 0; n < grid.length; n++) { if ((n & 1023) === 1023) yield; if (grid[n]) continue; open.push(n); const i = n % NX, j = (n - i) / NX; if (i % 4 === 0 && j % 4 === 0 && giftSpotOk(i, j)) spots.push(n); }
    yield;
    const at = (n) => [cx(n % NX), cz(Math.floor(n / NX))];
    const closest = (x, z) => { let b = spots[0], bd = 1e9; spots.forEach((n) => { const p = at(n), d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = n; } }); return b; };
    const at3 = [], f = [];
    let best = null, worst = 1e9;
    for (let turn = 0; ; turn++) {
      const step = turn % STEPS;
      if (!step) for (let k = 0; k < 3; k++) { at3[k] = spots[Math.floor(rand() * spots.length)]; f[k] = yield* walkField(at3[k]); yield; }
      let far = 0, p = at3[0];
      for (let q = 0; q < open.length; q++) { if ((q & 8191) === 8191) yield; const n = open[q], v = Math.min(f[0][n], f[1][n], f[2][n]); if (v > far) { far = v; p = n; } }
      yield;
      if (far < worst) { worst = far; best = at3.slice(); }
      if (worst / 5 * CELL <= SANTA_WALK_SECS * WALK || turn >= STEPS * STARTS) break;
      let k = 0; for (let q = 1; q < 3; q++) if (f[q][p] < f[k][p]) k = q;
      const a = at(at3[k]), b = at(p), pull = 0.45 * (1 - step / STEPS) + 0.04;
      at3[k] = closest(a[0] + (b[0] - a[0]) * pull, a[1] + (b[1] - a[1]) * pull); f[k] = yield* walkField(at3[k]);
      yield;
    }
    return { spots: best.map(at), secs: +(worst / 5 * CELL / WALK).toFixed(2) };
  }
  let santaPlan = null, santaPlanning = null;   // the last finished plan; the one being worked out { seed, work }
  /** Work on the plan for this seed for about `ms` (left out: until it is done). True when it is ready. */
  function planStep(seed, ms) {
    if (santaPlan && santaPlan.seed === seed) return true;
    if (!santaPlanning || santaPlanning.seed !== seed) santaPlanning = { seed, work: giftSpots(seed) };
    const t0 = performance.now(); let r;
    do { r = santaPlanning.work.next(); } while (!r.done && (ms == null || performance.now() - t0 < ms));
    if (Town.test.onPlanStep) Town.test.onPlanStep(performance.now() - t0);
    if (!r.done) return false;
    santaPlanning = null;
    // fly over them in the order that makes the shortest trip, in either direction
    const S3 = r.value.spots, rand = seededRnd(seed ^ 0x5eed), gap = (a, b) => Math.hypot(S3[a][0] - S3[b][0], S3[a][1] - S3[b][1]);
    const order = [[0, 1, 2], [1, 0, 2], [0, 2, 1]].sort((a, b) => gap(a[0], a[1]) + gap(a[1], a[2]) - gap(b[0], b[1]) - gap(b[1], b[2]))[0];
    if (rand() < 0.5) order.reverse();
    const spots = order.map((k) => S3[k]);
    const past = (a, b) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return new T3.Vector3(a[0] + (a[0] - b[0]) / d * 70, 19, a[1] + (a[1] - b[1]) / d * 70); };
    const curve = new T3.CatmullRomCurve3([past(spots[0], spots[1])].concat(spots.map((p) => new T3.Vector3(p[0], 13.5, p[1])), [past(spots[2], spots[1])]), false, "centripetal");
    curve.arcLengthDivisions = 200;
    const L = curve.getLengths(), len = L[200], dur = U.clamp(len / 19, 14, 24);
    santaPlan = { seed, spots, secs: r.value.secs, curve, dur, drops: [50, 100, 150].map((q) => L[q] / len * dur) };
    return true;
  }
  function flybyPlan(seed) { planStep(seed); return santaPlan; }
  /** The seed of the visit that is due at x.due: known beforehand, so its plan can be worked out quietly. */
  const nextSeed = () => (Math.floor(santaRec().due * 1000) % 0x7ffffff0) + 1;

  function makeFallbackSleigh() {
    const grp = new T3.Group(), P = [], L = [], legs = [];
    // festive red sleigh body + gold runners
    P.push(
      { g: box(1.5, 0.75, 2.2), c: 0xb81e2c, c2: 0xe63946, p: [0, 0.65, -0.4] },
      { g: box(1.6, 0.14, 2.4), c: GOLD, p: [0, 1.05, -0.4] },
      { g: box(1.45, 0.5, 1.0), c: 0xd93a48, p: [0, 0.55, -1.7] },
      { g: cyl(0.32, 0.36, 0.72, 8), c: 0xd93a48, p: [0, 1.2, -0.5] },
      { g: ball(0.24, 8, 6), c: 0xffd7b8, p: [0, 1.7, -0.5] },
      { g: cone(0.25, 0.45, 7), c: 0xd93a48, p: [0, 1.98, -0.5] }
    );
    [-0.65, 0.65].forEach((rx) => P.push({ g: box(0.08, 0.1, 2.8), c: GOLD, p: [rx, 0.12, -0.3] }));
    L.push({ g: ball(0.16, 6, 5), c: 0xffe484, p: [0, 0.9, 0.72] });
    // lead reindeer pair + animated legs
    [-0.55, 0.55].forEach((rx) => {
      const rz = 2.4;
      P.push(
        { g: box(0.42, 0.45, 1.05), c: 0x7e4d30, c2: 0xa66b46, p: [rx, 0.72, rz] },
        { g: box(0.24, 0.45, 0.28), c: 0x7e4d30, c2: 0xa66b46, p: [rx, 1.08, rz + 0.44] },
        { g: ball(0.2, 7, 5), c: 0x925a38, p: [rx, 1.3, rz + 0.54] }
      );
      L.push({ g: ball(0.08, 5, 4), c: 0xff3b4d, p: [rx, 1.3, rz + 0.75] });
      [[-0.14, 0.32], [0.14, 0.32], [-0.14, -0.32], [0.14, -0.32]].forEach(([lx, lz]) => {
        const leg = E.mesh(box(0.1, 0.5, 0.1), VM());
        leg.geometry.translate(0, -0.25, 0);
        const cg = leg.geometry; const pos = cg.attributes.position, cols = new Float32Array(pos.count * 3);
        const col = new T3.Color(0x5c3824); for (let i = 0; i < pos.count; i++) { cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b; }
        cg.setAttribute("color", new T3.BufferAttribute(cols, 3));
        leg.position.set(rx + lx, 0.55, rz + lz);
        grp.add(leg);
        legs.push(leg);
      });
    });
    grp.add(E.mesh(E.merge(P), VM()));
    grp.add(E.mesh(E.merge(L), GLOW()));
    grp.userData.reindeerLegs = legs;
    return grp;
  }
  /** The mail plane that comes instead when the teacher has switched Santa off. */
  function makeMailPlane() {
    const g = new T3.Group(), body = new T3.Group(), prop = new T3.Group(), BODY = 0x2f6fc0, BODY_HI = 0x5b9be6, CREAM = 0xf6f1e7, TIP = 0xf2b53a;
    body.add(E.mesh(E.geo("town.mailPlane", () => {
      const P = [
        { g: cyl(0.85, 0.5, 5.4, 12), c: BODY, c2: BODY_HI, p: [0, 0, -0.4], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.62, 0.87, 0.9, 12), c: CREAM, p: [0, 0, 2.7], r: [Math.PI / 2, 0, 0] },
        { g: ball(0.3, 8, 6), c: GOLD, p: [0, 0, 3.25] },
        { g: ball(0.62, 10, 7), c: 0x9fd4f2, c2: 0xdff3ff, p: [0, 0.72, 0.5], s: [0.8, 0.75, 1.4] },
        { g: box(9.6, 0.16, 1.7), c: CREAM, c2: 0xffffff, p: [0, -0.5, 0.7] },
        { g: box(9.6, 0.16, 1.7), c: CREAM, c2: 0xffffff, p: [0, 1.75, 0.7] },
        { g: box(3.5, 0.13, 1.0), c: CREAM, c2: 0xffffff, p: [0, 0.15, -2.8] },
        { g: box(0.14, 1.5, 1.05), c: BODY, c2: BODY_HI, p: [0, 0.8, -2.85] },
        { g: ball(0.72, 9, 7), c: 0x8a5a30, c2: 0xb98046, p: [0, -1.0, -0.9], s: [0.9, 0.8, 1.1] }   // the mail sack
      ];
      [-1, 1].forEach((k) => {
        [-0.5, 1.75].forEach((y) => P.push({ g: box(1.3, 0.18, 1.72), c: TIP, p: [k * 4.0, y, 0.7] }));
        [2.2, 3.6].forEach((x) => P.push({ g: cyl(0.05, 0.05, 2.25, 5), c: WOOD, p: [k * x, 0.62, 0.7] }));
        P.push({ g: box(0.24, 0.1, 2.6), c: WOOD, c2: 0xb98046, p: [k * 0.75, -1.35, 0.8] }, { g: cyl(0.05, 0.05, 0.8, 5), c: IRON, p: [k * 0.7, -0.95, 0.9] });
      });
      return E.merge(P);
    }), VM()));
    prop.add(E.mesh(E.geo("town.mailProp", () => E.merge([{ g: box(0.2, 2.5, 0.06), c: WOOD }, { g: box(2.5, 0.2, 0.06), c: WOOD }])), VM()));
    prop.position.z = 3.3; body.add(prop); g.add(body);
    g.userData.bob = body; g.userData.prop = prop;
    return g;
  }
  const ornamentGeo = () => E.geo("town.ornament", () => E.merge([
    { g: ball(0.5, 14, 10), c: 0xa81f33, c2: 0xe8475a, p: [0, 0.5, 0] },
    { g: cyl(0.505, 0.505, 0.14, 16), c: GOLD, p: [0, 0.5, 0] },
    { g: cyl(0.13, 0.15, 0.16, 8), c: GOLD, p: [0, 1.04, 0] }
  ]));
  /** A brown-paper parcel tied with string. */
  const parcelGeo = () => E.geo("town.parcel", () => { const PAPER = 0xa87a48, PAPER_HI = 0xcaa06a, STRING = 0xf3ead6; return E.merge([
    { g: box(1.02, 0.78, 0.86), c: PAPER, c2: PAPER_HI, ao: 0.2, p: [0, 0.39, 0] },
    { g: box(0.05, 0.8, 0.89), c: STRING, p: [0.06, 0.39, 0] }, { g: box(1.05, 0.8, 0.05), c: STRING, p: [0, 0.39, -0.04] },
    { g: ball(0.07, 6, 5), c: STRING, p: [0.06, 0.82, -0.04] },
    { g: new T3.TorusGeometry(0.1, 0.02, 5, 9), c: STRING, p: [0.17, 0.83, -0.02], r: [1.3, 0, 0.3] }, { g: new T3.TorusGeometry(0.1, 0.02, 5, 9), c: STRING, p: [-0.05, 0.83, -0.06], r: [1.3, 0, -0.3] },
    { g: box(0.34, 0.02, 0.24), c: 0xffffff, p: [-0.27, 0.79, 0.22] }, { g: box(0.1, 0.022, 0.1), c: 0x4a86c5, p: [-0.17, 0.792, 0.26] }   // the label and its stamp
  ]); });
  /** The letter that comes when the day's paid visits are used up. */
  const letterGeo = () => E.geo("town.letter", () => E.merge([
    { g: box(1.1, 0.74, 0.08), c: 0xe9e2d2, c2: 0xffffff, p: [0, 0.45, 0] },
    { g: box(0.68, 0.035, 0.1), c: 0xb8b0a0, p: [-0.26, 0.6, 0], r: [0, 0, -0.62] }, { g: box(0.68, 0.035, 0.1), c: 0xb8b0a0, p: [0.26, 0.6, 0], r: [0, 0, 0.62] },
    { g: box(0.2, 0.22, 0.1), c: 0x4a86c5, p: [0.38, 0.24, 0] }, { g: ball(0.07, 7, 5), c: 0xf2b53a, p: [0.38, 0.24, 0.03] }
  ]));
  /** The presents' own parachute, its stripes turned blue, white and straw. */
  const plainChuteGeo = (from) => E.geo("town.plainChute", () => {
    const g = from.clone(), c = g.attributes.color;
    for (let i = 0; i < c.count; i++) {
      const R = c.getX(i), G = c.getY(i), B = c.getZ(i);
      if (R > G * 1.4 && R > B * 1.4) c.setXYZ(i, 0.29 * R / 0.85, 0.52 * R / 0.85, 0.77 * R / 0.85);
      else if (G > R * 1.2 && G > B * 1.1) c.setXYZ(i, 0.9 * G / 0.52, 0.8 * G / 0.52, 0.58 * G / 0.52);
    }
    return g;
  });
  /* A soft column of warm light, faint towards the top and the sides, and a ring on the snow. It fades by its own
     colours, so one draw call does for all the presents, and no light is added. */
  const giftGlowGeo = () => E.geo("town.giftGlow", () => {
    const pos = [], col = [], idx = [];
    const strip = (rows, n) => {   // rows of n points [x, y, z, alpha], joined into a sheet
      const o = pos.length / 3;
      rows.forEach((row) => row.forEach(([x, y, z, a]) => { pos.push(x, y, z); col.push(1, 0.72, 0.2, a); }));
      for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n - 1; i++) { const k = o + r * n + i; idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
    };
    for (let q = 0; q < 3; q++) {   // three sheets crossed like a star look round from every side
      const w = q / 3 * Math.PI, sx = Math.cos(w), sz = Math.sin(w);
      strip([[0.05, 0.42], [4, 0.36], [10, 0.2], [17, 0]].map(([y, a]) => [-1.15, -0.45, 0, 0.45, 1.15].map((d, i) => [d * sx, y, d * sz, a * [0, 0.55, 1, 0.55, 0][i]])), 5);
    }
    strip([[0.9, 0], [1.15, 0.85], [1.6, 0]].map(([r, a]) => Array.from({ length: 25 }, (_, i) => [Math.cos(i / 12 * Math.PI) * r, 0.06, Math.sin(i / 12 * Math.PI) * r, a])), 25);
    const g = new T3.BufferGeometry();
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T3.Float32BufferAttribute(col, 4)); g.setIndex(idx);
    return g;
  });
  function emitSkySparkle(s, x, y, z, n) {
    if (!s.trailPts) return;
    const pa = s.trailPts.geometry.attributes.position, ca = s.trailPts.geometry.attributes.col;
    for (let i = 0; i < (n || 2); i++) {
      const k = s.trailI = (s.trailI + 1) % s.trailV.length, v = s.trailV[k];
      v.life = v.max = U.rand(0.5, 0.95);
      v.vx = U.rand(-0.8, 0.8); v.vz = U.rand(-0.8, 0.8); v.vy = U.rand(-0.3, 0.6);
      v.size = U.rand(0.32, 0.56);
      pa.setXYZ(k, x + U.rand(-0.6, 0.6), y + U.rand(-0.3, 0.3), z + U.rand(-0.6, 0.6));
      trailColA.setHex(0xffcf4a).lerp(trailColB.setHex(0xfff6cc), Math.random());
      ca.setXYZ(k, trailColA.r, trailColA.g, trailColA.b);
    }
    pa.needsUpdate = true; ca.needsUpdate = true;
  }
  /** By the front step, clear of the decoration spots. */
  function doorSpot() {
    let best = null, bd = -1;
    for (let z = 6.6; z <= 9.6; z += 0.5) for (let x = -3; x <= 3; x += 0.5) {
      const wx = HOME.x + x, wz = HOME.z + z; if (blockedGround(wx, wz) || groundHeight(wx, wz) > 0) continue;
      const d = Math.min.apply(null, HOME_SPOTS.map((q) => Math.hypot(x - q.pos[0], z - q.pos[2]))) - 0.15 * z;
      if (d > bd) { bd = d; best = [wx, wz]; }
    }
    return best || nearestFree(HOME.x, HOME.z + 8);
  }
  /* The presents in view: s.gifts = up to three of the fly-by and the one at the door, each { key, x, z, k, gone, landed }.
     k is its size, 1 to 0 while it fades away. They share three instanced meshes. */
  function giftRig(s) {
    const last = santaRec().n >= SANTA_PAID_A_DAY, kind = santaOn() ? (last ? "ornament" : "gift") : last ? "letter" : "parcel";
    if (s.giftRig && s.giftRig.kind === kind) return s.giftRig;
    if (s.giftRig) E.dispose(s.giftRig.root);
    const model = S.giftBox(1), chute = model.userData.chute.children[0], root = new T3.Group();
    const add = (geo, mat, order) => { const m = new T3.InstancedMesh(geo, mat, 4); m.frustumCulled = false; m.renderOrder = order || 0; root.add(m); return m; };
    const glowMat = new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T3.DoubleSide });
    s.dyn.add(root);
    return (s.giftRig = {
      kind, root, glowMat, box: add(kind === "gift" ? model.children[0].geometry : ({ ornament: ornamentGeo, parcel: parcelGeo, letter: letterGeo })[kind](), VM()),
      chute: add(santaOn() ? chute.geometry : plainChuteGeo(chute.geometry), chute.material), glow: add(giftGlowGeo(), glowMat, 3)
    });
  }
  const addGift = (s, key, at, drop) => { s.gifts.push({ key, x: at[0], z: at[1], drop, k: 1, gone: false, landed: drop == null, ph: s.gifts.length * 2.1 }); s.mapGiftsOld = true; };
  function fadeGifts(s, which) {
    s.gifts.forEach((g) => { if (!g.gone && which(g)) { g.gone = true; if (g.landed) burst(s, g.x, 0.5, g.z, 9, 0.8, 0.7); s.mapGiftsOld = true; } });
  }
  function disposeFlyer(obj) {
    if (!obj) return;
    obj.userData._kitDisposed = true;
    if (obj.userData._kitSantaSleigh && SD.KitLandmarks && typeof SD.KitLandmarks.releaseObject === "function") {
      SD.KitLandmarks.releaseObject(obj.userData._kitSantaSleigh);
      obj.userData._kitSantaSleigh = null;
    }
    E.dispose(obj);
  }
  function clearSantaAndGifts(s) {
    if (s.santa && s.santa.obj.parent) disposeFlyer(s.santa.obj);
    if (s.giftRig) E.dispose(s.giftRig.root);
    if (s.sled) disposeFlyer(s.sled.obj);
    s.santa = s.giftRig = s.sled = null; s.gifts.length = 0; s.flySeed = 0;
    if (s.asking) {   // leaving town with the offer or its question open
      if (s.asking === "offer") $("confirm").hidden = true;
      if (s.asking === "question" && SD.Q.cancel) SD.Q.cancel();
      if (s.askEnd) s.askEnd();
      s.asking = null; E.paused = false;
    }
  }

  const makeSled = () => {
    const plane = !santaOn();
    const obj = plane ? makeMailPlane() : typeof S.santaSleigh === "function" ? S.santaSleigh() : makeFallbackSleigh();
    if (!plane && SD.Kit && SD.Kit.enabled && SD.KitLandmarks && typeof SD.KitLandmarks.buildSantaSleigh === "function") {
      SD.KitLandmarks.buildSantaSleigh({ scale: 1.38 }).then((kitGrp) => {
        if (!kitGrp) return;
        if (obj.userData._kitDisposed) {
          if (typeof SD.KitLandmarks.releaseObject === "function") SD.KitLandmarks.releaseObject(kitGrp);
          return;
        }
        const host = obj.userData.bob || obj;
        if (obj.userData.bob) {
          if (host.children[0]) host.children[0].visible = false;
          if (obj.userData.santaWaveArm) obj.userData.santaWaveArm.visible = false;
        } else {
          host.children.forEach((c) => {
            if (!obj.userData.reindeerLegs || obj.userData.reindeerLegs.indexOf(c) < 0) c.visible = false;
          });
        }
        kitGrp.position.set(0, 0.02, -0.05);
        host.add(kitGrp);
        obj.userData._kitSantaSleigh = kitGrp;
        obj.userData.kitSantaHolder = kitGrp.userData && kitGrp.userData.santa ? kitGrp.userData.santa : null;
      });
    }
    return { plane, obj };
  };
  /* Building the sleigh and drawing the presents for the first time took a quarter of a second on a slow computer. While
     a visit is on its way this does one part every few frames: the box, the sleigh, then each mesh drawn once at size 0. */
  const WARM_PARTS = 5;
  function warmUp(s) {
    if (s.warm >= WARM_PARTS) return true;
    if (++s.warmT < 4) return false;
    s.warmT = 0;
    if (s.warm === 0) S.giftBox(1);
    else if (s.warm === 1) s.sled = makeSled();
    else { const R = giftRig(s); [R.box, R.chute, R.glow].forEach((m, i) => { m.visible = i === s.warm - 2; }); R.root.visible = true; }
    s.warm++;
    return false;
  }
  /** Put this fly-by in the sky and on the snow, as far along as the clock says. */
  function mountFlyby(s) {
    const x = santaRec(), plan = flybyPlan(x.fly.seed), t = x.p - x.fly.at;
    s.flySeed = x.fly.seed;
    if (s.santa) { disposeFlyer(s.santa.obj); s.santa = null; }
    s.gifts = s.gifts.filter((g) => g.key === "door");
    if (x.took !== x.fly.seed) plan.spots.forEach((p, k) => addGift(s, k, p, plan.drops[k]));
    if (t >= plan.dur) return;
    const plane = !santaOn(), obj = (s.sled && s.sled.plane === plane ? s.sled : makeSled()).obj; s.sled = null;
    obj.rotation.order = "YXZ"; s.dyn.add(obj);
    // The child is told, and shown, when he is near enough to make out: about 42 away, or as near as he will come.
    const p = s.kid.root.position; let seenAt = 0, near = 1e9;
    for (let q = 0; q <= 40; q++) { plan.curve.getPointAt(q / 40, santaTmpPos); const d = Math.hypot(santaTmpPos.x - p.x, santaTmpPos.z - p.z); if (d < near - 0.5 && near > 42) { near = d; seenAt = q / 40 * plan.dur; } }
    s.santa = { obj, plan, plane, prevYaw: null, bank: 0, trailT: 0, tellAt: t < plan.dur * 0.7 ? Math.max(t, seenAt - 1) : Infinity };
  }
  /** Start a fly-by. o.seed and o.ago (seconds since it began) come from outside when a street shares one. False when it is over already. */
  function startFlyby(o) {
    o = o || {};
    rollDay();
    const x = santaRec(), ago = Math.max(0, +o.ago || 0), seed = Math.max(1, Math.floor(o.seed || nextSeed()));
    if (ago >= SANTA_LIFE) return false;
    if (x.fly && x.fly.seed === seed) return true;            // hearing of the same one twice changes nothing
    if (x.fly && x.took !== x.fly.seed && !x.door) x.door = x.fly.seed;   // the last one was never taken. One waits at the door, never two (D100)
    x.fly = { seed, at: x.p - ago };                          // below zero for one that began before this child came
    visitDone(x, seed, ago);
    saveSanta();   // now, so that no reload can bring the same visit back
    if (santaOn() && A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) {
      try { A.playVoiceClip("npc:santa_" + U.randi(0, 2), "npc_santa", ""); } catch (e) {}
    }
    return true;
  }
  /** For a shared street. The fly-by joins in at the right point, also when the child comes outside in the middle of it. */
  Town.flyby = (o) => (SD.save.player ? startFlyby(o) : false);
  function tellFlyby(s) {
    const plane = s.santa.plane;
    if (!E.reduceMotion) s.lookAuto = 2.2;   // the camera tips up by itself; the button is there for longer
    if (plane) { if (A.sfx.whoosh) A.sfx.whoosh(); if (A.sfx.chime) A.sfx.chime(); } else if (A.sfx.santaFlyover) A.sfx.santaFlyover();
    const T = theme(); SD.UI.toast(T.flying);
    if (SD.Access && SD.Access.cue) SD.Access.cue(T.sky, T.skyCue);
    A.say(T.look);
    s.sayNext = { at: s.t + 3.8, text: T.pick };   // for children who cannot read the words above
  }
  const SANTA_WAITS_FOR = ["gsPicker", "audioMixer", "emoteWheel", "rideWheel"];   // small panels that do not stop the keys, so not in MODAL_IDS
  /** Is this a good moment? Outside, the child there, nothing open, no flurry, and well clear of a Brain Boost. */
  function santaMayCome(s) {
    return s.live() && !s.intro && !s.tour && !s.card && !s.squall && !s.asking && childHere() && !hasOpenModal() && !SANTA_WAITS_FOR.some((id) => $(id) && !$(id).hidden) && (!SD.App || !SD.App.clearOfBoost || SD.App.clearOfBoost(SANTA_NEEDS));
  }
  function santaClock(s, dt) {
    const x = santaRec();
    if (x.fly && x.p - x.fly.at >= SANTA_LIFE) {   // over: a present nobody took waits at the door, one at most
      if (x.took !== x.fly.seed && !x.door) { x.door = x.fly.seed; s.doorTell = 2; }   // the one that waits there must be opened first (D100)
      x.fly = null; saveSanta();
    }
    if (!x.fly && s.flySeed) { s.flySeed = 0; fadeGifts(s, (g) => g.key !== "door"); }
    if (x.fly && x.took === x.fly.seed) fadeGifts(s, (g) => g.key !== "door");   // taken, here or in another tab
    if (!x.door) fadeGifts(s, (g) => g.key === "door");
    if (!s.intro && !s.busy) s.outside += dt;
    const flying = x.fly && s.flySeed !== x.fly.seed, due = x.t >= x.due, hub = $("audioHub");
    // The plan is worked out a little in every frame: long before the visit, or while a visit that is due waits for its moment.
    const ready = flying || due || s.outside > 5 ? planStep(flying ? x.fly.seed : nextSeed(), PLAN_MS) : false;
    const warm = ready && !x.fly && warmUp(s);
    if (flying && ready) mountFlyby(s);   // a new one, or back in town in the middle of one
    if (due) {
      if (s.santaWait == null) s.santaWait = s.outside < 1 ? U.rand(SANTA_BACK[0], SANTA_BACK[1]) : 0;   // it was due before they came out
      const waited = s.outside >= Math.max(6, s.santaWait);
      const leave = () => { rollDay(); const seed = nextSeed(); if (!x.door) x.door = seed; visitDone(x, seed); s.santaWait = null; saveSanta(); };
      if (hub && !hub.hidden) { if (waited && !s.asking) { leave(); if (Town.onPresent) Town.onPresent(); } }   // the listening menu: straight to the door
      else if (waited && (warm || (ready && x.fly && !flying)) && santaMayCome(s)) { s.santaWait = null; startFlyby(); }
      else if (x.t - x.due > SANTA_GIVE_UP) { leave(); s.doorTell = 2; }
    }
    if (x.door && !s.gifts.some((g) => g.key === "door" && !g.gone) && s.gifts.length < 4) addGift(s, "door", doorSpot());
    if (s.doorTell > 0 && s.live() && !s.asking && !hasOpenModal() && (s.doorTell -= dt) <= 0 && x.door) {
      const T = theme(); SD.UI.toast(T.icon + " " + T.waits); A.say(T.waits);
    }
    if (s.sayNext && s.t >= s.sayNext.at) { if (!s.asking && x.fly && x.took !== x.fly.seed) A.say(s.sayNext.text); s.sayNext = null; }
  }
  /** Once, for a child whose decoration the shop took coins for and never placed (W-01): offer to place it, then a look at the yard. */
  async function waitingDeco(s) {
    if (!SD.UI || !SD.UI.offerWaitingDeco || !(await SD.UI.offerWaitingDeco(s.player)) || st !== s || !s.live()) return;
    stop(s); hideCard(true);
    const look = s.cine = { p: [HOME.x, 5.2, HOME.z + 24], l: [HOME.x, 1.8, HOME.z + 5] }; if (E.reduceMotion) snapCam(s);
    await E.wait(3.2);
    if (st === s && s.cine === look) { s.cine = null; if (E.reduceMotion) snapCam(s); }
  }
  function updateSantaAndGifts(s, dt, t) {
    if (!s.decoAsked && s.outside > 1.5 && s.live() && !s.intro && !s.tour && !s.card && !s.asking && !hasOpenModal()) { s.decoAsked = true; waitingDeco(s); }
    santaClock(s, dt);
    const x = santaRec(), tt = x.fly ? x.p - x.fly.at : 0, calm = E.reduceMotion;
    if (s.asking && s.asking !== "open") E.paused = true;   // the whiteboard lets go of the pause when it closes
    if (s.santa) {
      const sn = s.santa, u = Math.min(1, tt / sn.plan.dur), ud = sn.obj.userData;
      sn.plan.curve.getPointAt(u, santaTmpPos); sn.plan.curve.getTangentAt(u, santaTmpTan);
      sn.obj.position.copy(santaTmpPos);
      const yaw = Math.atan2(santaTmpTan.x, santaTmpTan.z), pitch = -Math.atan2(santaTmpTan.y, Math.hypot(santaTmpTan.x, santaTmpTan.z));
      const dYaw = dt > 0 && sn.prevYaw != null ? angDiff(yaw, sn.prevYaw) / dt : 0; sn.prevYaw = yaw;
      sn.bank += (U.clamp(-dYaw * 0.45, -0.35, 0.35) - sn.bank) * Math.min(1, dt * 5);
      sn.obj.rotation.set(pitch, yaw, sn.bank, "YXZ");
      (ud.reindeerLegs || []).forEach((leg, i) => { leg.rotation.x = Math.sin(t * 11 + i * 1.35) * 0.48; });
      if (ud.prop) ud.prop.rotation.z += dt * (calm ? 4 : 22);
      if (!calm) {
        if (ud.santaWaveArm) { ud.santaWaveArm.rotation.z = 0.48 + Math.sin(t * 7.5) * 0.38; ud.santaWaveArm.rotation.x = 0.12 + Math.cos(t * 3.75) * 0.12; }
        if (ud.kitSantaHolder) { ud.kitSantaHolder.rotation.z = Math.sin(t * 6.5) * 0.10; ud.kitSantaHolder.rotation.x = Math.cos(t * 3.25) * 0.05; }
        if (ud.bob) ud.bob.position.y = Math.sin(t * 3.8) * 0.06;
        sn.trailT += dt;
        if (sn.trailT >= 0.06) { sn.trailT = 0; emitSkySparkle(s, santaTmpPos.x - santaTmpTan.x * 2.2, santaTmpPos.y - 0.15, santaTmpPos.z - santaTmpTan.z * 2.2, 2); }
      }
      if (tt >= sn.tellAt && s.live() && !s.card) { sn.tellAt = Infinity; tellFlyby(s); }
      if (u >= 1 || !x.fly) { disposeFlyer(sn.obj); s.santa = null; s.lookUp = false; }
    }
    if (!s.gifts.length) { if (s.giftRig) s.giftRig.root.visible = s.warm > 2 && s.warmT < 2; return; }
    const R = giftRig(s), p = s.kid.root.position; let falling = false;
    for (let i = 0; i < 4; i++) {
      const g = s.gifts[i]; let y = 0, k = 0, kGlow = 0, kChute = 0, wx = 0, wz = 0;
      if (g) {
        if (g.gone) g.k = Math.max(0, g.k - dt / 0.9);
        const fall = g.landed ? 1 : U.clamp((tt - g.drop) / GIFT_FALL, 0, 1);
        wx = g.x; wz = g.z;
        if (g.landed || tt >= g.drop) { k = g.k; kGlow = g.k * g.k; }
        if (fall < 1) {
          falling = true; y = 11.5 * (1 - fall); kChute = k; kGlow *= fall;
          if (!calm) wx += Math.sin(t * 2.4 + g.ph) * 0.45 * (1 - fall);
        } else {
          if (!g.landed) { g.landed = true; burst(s, g.x, 0.14, g.z, 8); }
          y = 0.16 + (calm ? 0 : Math.sin(t * 2.6 + g.ph) * 0.11) + (1 - g.k) * 0.8;
        }
      }
      EU.set(0, calm ? i : t * 0.9 + i, 0); Q4.setFromEuler(EU);
      R.box.setMatrixAt(i, M4.compose(V3.set(wx, y, wz), Q4, SC.setScalar(k * 1.25)));
      R.chute.setMatrixAt(i, M4.compose(V3, Q4, SC.setScalar(kChute * 1.25)));
      R.glow.setMatrixAt(i, M4.compose(V3.set(wx, 0, wz), Q4, SC.set(kGlow, k, kGlow)));
    }
    R.box.instanceMatrix.needsUpdate = R.chute.instanceMatrix.needsUpdate = R.glow.instanceMatrix.needsUpdate = true;
    R.root.visible = R.box.visible = R.glow.visible = true; R.chute.visible = falling; R.glowMat.opacity = calm ? 0.9 : 0.86 + 0.14 * Math.sin(t * 2.4);
    if (!calm && (s.giftSparkT -= dt) <= 0) {
      s.giftSparkT = 0.35;
      s.gifts.forEach((g) => { if (g.landed && !g.gone && Math.hypot(g.x - p.x, g.z - p.z) < 45) emitSkySparkle(s, g.x, U.rand(0.8, 3), g.z, 1); });
    }
    if (s.live() && !s.asking && !s.intro && !s.card && s.t >= s.giftHold && !hasOpenModal()) {
      const g = s.gifts.find((q) => q.landed && !q.gone && Math.hypot(p.x - q.x, p.z - q.z) < GIFT_REACH && p.y < 1.5);
      if (g) openGift(s, g);
    }
    if (s.gifts.some((g) => g.gone && g.k <= 0)) s.gifts = s.gifts.filter((g) => !g.gone || g.k > 0);
    if (s.mapGiftsOld) mapGifts(s);
  }

  /** Coins for one thing, once, in whichever tab: stored at once, with everything else that changed. Without the call (a save.js from before it, still in the browser's cache) they are simply added. */
  function claim(id, coins) {
    if (SD.save.collectOnce) return SD.save.collectOnce(id, coins);
    if (coins) SD.save.addCoins(coins);
    SD.save.persist(true); return true;
  }
  const listening = () => !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
  /** Open a present: 5 coins at once, a moment to see it (and the other two fade), then the bonus question. */
  async function openGift(s, g) {
    rollDay(); if (SD.save.sync) SD.save.sync();   // another tab may have opened it
    const x = santaRec(), door = g.key === "door", seed = door ? x.door : x.fly && x.took !== x.fly.seed ? x.fly.seed : 0;
    if (!seed) return;
    // What the child has had changes together with the coins, in one write, or not at all.
    const was = { n: x.n, took: x.took, door: x.door, orn: x.orn }, pays = x.n < SANTA_PAID_A_DAY, id = "santa:" + x.day + ":" + seed;
    if (door) x.door = 0; else x.took = seed;
    if (pays) x.n++; else x.orn++;
    if (!claim(id, pays ? SANTA_PAY : 0)) {
      const f = SD.save.player && SD.save.player.townFound;
      if (!f || !f.ids.includes(id)) { Object.assign(santaRec(), was); s.giftHold = s.t + 10; }   // it could not be stored: it stays there, try again soon
      return;                                                                                   // else another tab was first
    }
    if (pays && SD.save.player) SD.UI.setCoins(SD.save.player.coins, true);
    s.asking = "open"; s.busy = true; stop(s); s.press = null; s.steer = false; s.sayNext = null;
    keys.u = keys.d = keys.l = keys.r = keys.pu = keys.pd = false;
    const q = pays ? SD.Q.next() : null, say = (text) => A.say(text, listening());   // q null: the teacher has every skill off
    burst(s, g.x, 0.5, g.z, 18); emitSkySparkle(s, g.x, 0.8, g.z, 12);
    g.gone = true; g.k = 0; s.mapGiftsOld = true;
    if (!door) fadeGifts(s, (o) => o.key !== "door");
    const T = theme();
    if (santaOn() && A.sfx.giftOpen) A.sfx.giftOpen(); else { A.sfx.pop(); A.sfx.coin(); }   // the first has bells, and a caption about a gift
    s.kid.react("cheer");
    if (pays) {
      SD.UI.toast(T.icon + " " + T.got + " " + fmtDeltaWords(SANTA_PAY) + "!");
      say([T.got, "Plus " + fmtSayAmount(SANTA_PAY) + "!"]);
    } else {
      SD.UI.toast(T.extraIcon + " " + T.extra + (x.orn > 1 ? " You have " + x.orn + "!" : ""));
      say(T.extra);
    }
    if (SD.Ach && SD.Ach.track) try { SD.Ach.track("santa_gift"); } catch (e) { console.error(e); }
    // the pause below holds the Brain Boost back; when that is only seconds away, skip the moment before it
    const r = SD.App && SD.App.roamState ? SD.App.roamState() : null;
    if (!(q && r && r.limit && r.limit - r.sec < 4)) await E.wait(listening() ? 3.5 : 1.6);
    if (st !== s) return;
    s.busy = false;
    if (q) { await askBonus(s, q, id, say); if (st !== s) return; }
    s.asking = null;
  }
  async function askBonus(s, q, visit, say) {
    E.paused = true; s.asking = "offer";
    const T = theme(), head = T.ask, keep = SD.Currency.formatFull(SANTA_PAY), more = "Get it right for " + fmtSayAmount(SANTA_BONUS) + " more!";
    const box = $("confirm"), yes = $("cfYes"), no = $("cfNo"), back = document.activeElement, Acc = SD.Access;
    const voice = listening() || !!(Acc && Acc.is && Acc.is("voice")), scan = Acc && Acc.current ? Acc.current().switchScan : 0;
    const answer = SD.UI.confirm(head, "Get it right for " + SD.Currency.formatFull(SANTA_BONUS) + " more! You keep your " + keep + " either way.", "Yes, please!",
      { no: "No thanks", kind: "green", pic: '<span style="font-size:58px;line-height:1.1" aria-hidden="true">' + T.sky + "❓</span>", told: true });
    /* The keys stay on the card while it is open, starting on Yes. A tap or key in the first moment was meant for walking. */
    let ready = false, stopVoice = null;
    const halt = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const guard = (e) => {
      if (s.asking === "question") { if (e.type === "keydown" && e.key === " ") e.stopPropagation(); return; }   // Space presses the answer; it must not open the listening menu
      if (e.type === "click") { if (!ready && box.contains(e.target)) halt(e); return; }
      if (e.key === "Tab") { halt(e); (document.activeElement === yes ? no : yes).focus(); return; }
      if (e.key === "Escape") { halt(e); if (ready) no.click(); return; }
      if (e.key !== "Enter" && e.key !== " ") return;
      if (!ready) halt(e); else if (!box.contains(document.activeElement)) { halt(e); yes.focus(); }
    };
    window.addEventListener("keydown", guard, true); window.addEventListener("click", guard, true);
    const closeOffer = () => { if (stopVoice) { stopVoice(); stopVoice = null; } if (Acc && Acc.stopScan) Acc.stopScan(); };
    s.askEnd = () => { closeOffer(); window.removeEventListener("keydown", guard, true); window.removeEventListener("click", guard, true); s.askEnd = null; };
    yes.focus({ preventScroll: true });
    say(head + " " + more + (voice ? " Say yes, or no thanks." : ""));
    if (Acc && Acc.announce) Acc.announce(head + " " + more);
    setTimeout(() => {
      ready = true; if (st !== s || s.asking !== "offer") return;
      if (voice && SD.Voice && SD.Voice.listenChoices) stopVoice = SD.Voice.listenChoices({ prompt: head, items: [{ label: "Yes", aliases: ["yes please", "okay", "sure"], onPick: () => yes.click() }, { label: "No thanks", aliases: ["no", "no thank you"], onPick: () => no.click() }] });
      if (scan > 0) Acc.startScan([yes, no], (b) => b.click());
    }, 600);
    const want = await answer;
    if (st !== s) return;
    closeOffer(); A.sfx.tap();
    if (back && back !== document.body && back.isConnected && back.getClientRects().length) back.focus({ preventScroll: true }); else document.activeElement.blur();
    if (want) {
      s.asking = "question";
      let won = false, paid = false;
      await SD.Q.bonus({ question: q, place: "santa", visit, onAnswer(ok) { if (ok) { won = true; paid = claim(visit + ":q", SANTA_BONUS); SD.UI.setCoins(SD.save.player.coins, true); } } });
      if (st !== s) return;
      const p = s.kid.root.position;
      if (won) {
        burst(s, p.x, 1.2, p.z, 22); emitSkySparkle(s, p.x, 2.2, p.z, 24); s.kid.react("cheer"); if (A.sfx.cheer) A.sfx.cheer();
        SD.UI.toast("🎉 " + (paid ? fmtDeltaWords(SANTA_BONUS) + "! " : "") + "Great thinking!"); say(paid ? ["Great thinking!", "Plus " + fmtSayAmount(SANTA_BONUS) + "!"] : "Great thinking!");
      } else { SD.UI.toast(T.icon + " You keep your " + keep + "!"); say("You keep your " + fmtSayAmount(SANTA_PAY) + "!"); }
    }
    if (s.askEnd) s.askEnd();
    E.paused = false;
  }
  /* The listening menu (main.js showAudioHub) has no walking, so it opens the present from its own list. presentWaiting
     gives the words for that entry, or null; Town.onPresent is called when one arrives. */
  Town.presentWaiting = () => { if (!st) return null; const x = santaRec(); return x.door || (x.fly && x.took !== x.fly.seed) ? theme().menu : null; };
  Town.asking = () => !!(st && st.asking);
  /** Open the waiting present where the child is. The same coins, question and daily count. Resolves when all is said. */
  Town.openPresent = async function () {
    const s = st; if (!s || s.asking || !Town.presentWaiting()) return false;
    const key = santaRec().door ? "door" : 0, p = s.kid.root.position;
    await openGift(s, s.gifts.find((g) => g.key === key && !g.gone) || { key, x: p.x, z: p.z });
    if (listening()) await U.sleep(2800);
    return st === s;
  };

  /* ---------------- Snow Squall Weather Events + Golden Snowflakes ---------------- */
  function getFlakeHaloMat() {
    if (flakeHaloMat) return flakeHaloMat;
    const t = E.canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,244,170,1)"); r.addColorStop(0.45, "rgba(255,212,90,.45)"); r.addColorStop(1, "rgba(255,200,80,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    t.userData = { shared: true };
    flakeHaloMat = new T3.SpriteMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    flakeHaloMat.userData.shared = true;
    return flakeHaloMat;
  }
  function clearSquallFlakes(s) {
    if (!s.squall || !s.squall.flakes) return;
    s.squall.flakes.forEach((f) => { if (f.obj && f.obj.parent) E.dispose(f.obj); });
    s.squall.flakes = [];
  }
  function startSquall(s) {
    if (!s || st !== s) return;
    clearSquallFlakes(s);
    const calm = !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
    if (E.setWeather) E.setWeather("squall");
    else if (E.env) E.env({ fogNear: 24, fogFar: 110 });
    if (A.ambient) A.ambient("wind", calm ? 0.5 : 0.9);
    if (A.sfx && A.sfx.squallStart) A.sfx.squallStart();
    else if (A.sfx && A.sfx.whoosh) A.sfx.whoosh();
    SD.UI.banner("Big snow flurry! Head to the Lodge or Home for a warm-up bonus — or find a Golden Snowflake!", 7500, true);

    // pick 2 well-spaced reachable spots for the squall Golden Snowflakes
    const kp = s.kid.root.position, picked = [];
    const pool = U.shuffle(SQUALL_CANDIDATES.slice());
    for (let i = 0; i < pool.length && picked.length < 2; i++) {
      const q = nearestFree(pool[i][0], pool[i][1]);
      if (Math.hypot(q[0] - kp.x, q[1] - kp.z) < 8) continue;
      if (picked.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 16)) continue;
      picked.push(q);
    }
    while (picked.length < 2) {
      const q = nearestFree(SQUALL_CANDIDATES[picked.length][0], SQUALL_CANDIDATES[picked.length][1]);
      picked.push(q);
    }
    const flakes = picked.map(([fx, fz]) => {
      const grp = new T3.Group();
      grp.position.set(fx, 1.35, fz);
      grp.add(E.mesh(snowflakeGeo(), GLOW()));
      const sp = new T3.Sprite(getFlakeHaloMat()); sp.scale.setScalar(2.8); grp.add(sp);
      s.dyn.add(grp);
      return { obj: grp, x: fx, z: fz, collected: false };
    });
    s.squall = { active: true, t: 0, dur: squallSecs(), warmed: false, consumed: false, flakes };
  }
  function fmtDelta(n) {
    return SD.Currency && SD.Currency.formatDelta ? SD.Currency.formatDelta(n) : "+" + n;
  }
  function fmtDeltaWords(n) {
    const d = fmtDelta(n);
    return SD.Currency && SD.Currency.isMoney && SD.Currency.isMoney() ? d : d + (Math.abs(n) === 1 ? " coin" : " coins");
  }
  function fmtSayAmount(n) {
    return SD.Currency && SD.Currency.say ? SD.Currency.say(n) : n + (n === 1 ? " coin" : " coins");
  }
  function endSquall(s, quiet) {
    if (!s || !s.squall) return;
    s.squall.active = false;
    s.kid.shivering = false;
    clearSquallFlakes(s);
    s.squall = null;
    if (E.setWeather) E.setWeather("normal");
    else if (E.env) E.env({ fogNear: 45, fogFar: FOG_FAR });
    if (A.ambient) A.ambient("wind", 0);
    if (!quiet) SD.UI.toast("The snow flurry cleared up!");
  }
  /** Count town time on the world clock and start a flurry when one is due (it waits for a gap around the Brain Boost). */
  function flurryClock(s, dt) {
    const c = E.worldClock;
    if (!s.live()) return;
    c.townT += dt;
    if (s.squall || s.tour || s.t < 6 || c.flurries >= SQUALLS_A_DAY || c.townT < (c.flurryAt || SQUALL_INTERVAL)) return;
    if (SD.App && SD.App.clearOfBoost && !SD.App.clearOfBoost(squallSecs())) return;
    c.flurries++; c.flurryAt = c.townT + SQUALL_INTERVAL;
    if (SD.save.saveClock) SD.save.saveClock();   // now, so a crash or reload cannot replay it
    startSquall(s);
  }
  function updateSquall(s, dt, t, walking) {
    const sq = s.squall; if (!sq || !sq.active) { s.kid.shivering = false; return; }
    sq.t += dt;
    const p = s.kid.root.position;
    sq.flakes.forEach((f, idx) => {
      if (f.collected || !f.obj) return;
      f.obj.rotation.y = t * 2.2 + idx;
      f.obj.position.y = 1.35 + Math.sin(t * 2.5 + idx) * 0.16;
      if (s.live() && Math.hypot(p.x - f.x, p.z - f.z) < 1.8) {
        f.collected = true;
        burst(s, f.x, 1.3, f.z, 18);
        E.dispose(f.obj); f.obj = null;
        const total = SD.save.addCoins(SQUALL_FLAKE_PAY);
        SD.UI.setCoins(total, true);
        if (A.sfx && A.sfx.goldenFlake) A.sfx.goldenFlake();
        else if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
        else A.sfx.coin();
        s.kid.react("cheer");
        SD.UI.toast("Golden Snowflake! " + fmtDeltaWords(SQUALL_FLAKE_PAY) + "!");
        A.say(["You found a Golden Snowflake!", "Plus " + fmtSayAmount(SQUALL_FLAKE_PAY) + "!"]);
      }
    });
    const nearHome = Math.hypot(p.x - PLACES.home.ent[0], p.z - PLACES.home.ent[1]) < 3.6 || (Math.abs(p.x - HOME.x) < 2.5 && p.z > HOME.z && p.z < HOME.z + 6);
    const nearLodge = Math.hypot(p.x - PLACES.rideshop.ent[0], p.z - PLACES.rideshop.ent[1]) < 3.6 || Math.hypot(p.x - LODGE.x, p.z - LODGE.z) < 7.8;
    const nearFire = Math.hypot(p.x - FIREPIT.x, p.z - FIREPIT.z) < 4.5;
    if (s.live() && !sq.warmed && (nearHome || nearLodge)) {
      sq.warmed = true;
      const total = SD.save.addCoins(SQUALL_WARM_PAY);
      SD.UI.setCoins(total, true);
      s.kid.react("cheer");
      if (A.sfx && A.sfx.chime) A.sfx.chime(); else A.sfx.coin();
      SD.UI.toast("Cozy warm-up bonus! " + fmtDeltaWords(SQUALL_WARM_PAY) + "!");
      A.say(["Nice and cozy!", "Warm-up bonus, plus " + fmtSayAmount(SQUALL_WARM_PAY) + "!"]);
    }
    s.kid.shivering = !walking && !nearHome && !nearLodge && !nearFire && p.y < 0.12 && (s.jumpY || 0) < 0.12;
    if (s.kid.shivering && (!s.shiverSfxT || s.t >= s.shiverSfxT)) {
      s.shiverSfxT = s.t + 12;
      if (A.sfx && A.sfx.emote) A.sfx.emote("shiver");
    }
    if (sq.t >= sq.dur) endSquall(s);
  }
  /** Claim the active squall warm-up once per squall (hands off to Lodge without double-paying). */
  Town.consumeSquallWarmup = function () {
    const s = st;
    if (!s || !s.squall || !s.squall.active || s.squall.consumed) return false;
    s.squall.consumed = true;
    if (!s.squall.warmed) {
      s.squall.warmed = true;
      if (SD.save && SD.save.addCoins) {
        const total = SD.save.addCoins(SQUALL_WARM_PAY);
        if (SD.UI && SD.UI.setCoins) SD.UI.setCoins(total, true);
      }
    }
    return true;
  };

  /* ---------------- Wave 2: Snow Trails, Companion Pets, Custom Porch ---------------- */
  const FALLBACK_TRAILS = {
    frost: { id: "frost", color: 0x00ccff, sparkle: 0x5ef2ff, palette: [0x00d4ff, 0x1e90ff, 0x00f5ff, 0x7b61ff] },
    gold: { id: "gold", color: 0xffb300, sparkle: 0xffe94d, palette: [0xffb703, 0xff7b00, 0xffe600, 0xff4d6d] },
    aurora: { id: "aurora", color: 0x00e89d, sparkle: 0xc04dff, palette: [0x00f5a0, 0x00d4ff, 0x8b5cf6, 0xff3ea5, 0x38ef7d] },
    rainbow: { id: "rainbow", color: 0xff3b8d, sparkle: 0x00e5ff, palette: [0xff2e63, 0xff9f1c, 0xffe600, 0x00e676, 0x00c8ff, 0xa855f7] }
  };
  const trailColA = new T3.Color(), trailColB = new T3.Color();
  const REINDEER_TRAIL = { id: "reindeer", color: 0xffbe0b, sparkle: 0xff4d6d, palette: [0xffbe0b, 0xff3b5c, 0x00e699, 0xffe64d] };
  function activeTrail(s) {
    const id = s && s.player && s.player.equip && s.player.equip.trail;
    if (!id || id === "none") return null;
    if (SD.Rides && typeof SD.Rides.getTrail === "function") {
      const tr = SD.Rides.getTrail(id);
      return tr && tr.id !== "none" ? tr : null;
    }
    return FALLBACK_TRAILS[id] || null;
  }
  function sprayTrail(s, x, z, h, tr, wide, n, baseY) {
    if (!s.trailPts || !tr) return;
    const sh = Math.sin(h), ch = Math.cos(h), pa = s.trailPts.geometry.attributes.position, ca = s.trailPts.geometry.attributes.col;
    const y0 = baseY == null ? 0.16 : baseY;
    const pal = Array.isArray(tr.palette) && tr.palette.length ? tr.palette : null;
    for (let i = 0; i < n; i++) {
      const k = s.trailI = (s.trailI + 1) % s.trailV.length, v = s.trailV[k], sd = U.rand(-1, 1);
      v.life = v.max = U.rand(0.70, 1.35);
      v.vx = -sh * U.rand(0.18, 0.72) + ch * sd * 0.55;
      v.vz = -ch * U.rand(0.18, 0.72) - sh * sd * 0.55;
      v.vy = U.rand(0.55, 1.55);
      v.size = U.rand(0.42, 0.78) * (wide > 0.35 ? 0.92 : 1.0);
      const back = wide > 0.35 ? 1.45 : 0.65, ySpawn = Math.max(0.10, y0 - (wide > 0.35 ? 0.04 : 0));
      pa.setXYZ(k, x - sh * back + ch * sd * wide, ySpawn + U.rand(0, 0.14), z - ch * back - sh * sd * wide);
      if (pal) {
        const tIdx = ((s.t * 4.2 + i * 0.65 + k * 0.18) % pal.length + pal.length) % pal.length;
        const i0 = Math.floor(tIdx) % pal.length, i1 = (i0 + 1) % pal.length;
        trailColA.setHex(pal[i0]).lerp(trailColB.setHex(pal[i1]), tIdx - Math.floor(tIdx));
      } else {
        const mix = tr.id === "aurora" ? 0.5 + 0.5 * Math.sin(s.t * 4.2 + i) : Math.random();
        trailColA.setHex(tr.color).lerp(trailColB.setHex(tr.sparkle || tr.color), mix);
      }
      ca.setXYZ(k, trailColA.r, trailColA.g, trailColA.b);
    }
    pa.needsUpdate = true; ca.needsUpdate = true;
  }

  function placePetNearKid(s) {
    if (!s || !s.pet || !s.kid) return;
    const kp = s.kid.root.position, f = s.kid.facing || 0;
    let px, pz;
    if (kp.z < HOME.z + 2.5 && Math.abs(kp.x - HOME.x) < 1.5) {
      px = kp.x; pz = kp.z - 0.75;
    } else {
      px = kp.x + Math.cos(f) * 0.9 - Math.sin(f) * 0.7;
      pz = kp.z - Math.sin(f) * 0.9 - Math.cos(f) * 0.7;
    }
    s.pet.place(px, pz, f);
    s.pet.root.position.y = groundHeight(px, pz);
  }
  function syncPet(s, player, reactOnChange) {
    if (!s) return null;
    if (player) s.player = player;
    const p = s.player || (SD.save && SD.save.player);
    const P = SD.Pets;
    if (!P || !P.Pet) return null;
    const raw = p && p.equip && p.equip.pet;
    const id = raw && raw !== "none" && (!P.get || P.get(raw)) ? raw : null;
    if (!id) {
      if (s.pet) {
        try { s.pet.dispose(); } catch (e) { console.error(e); }
        s.pet = null;
      }
      return null;
    }
    const variant = (SD.save && typeof SD.save.petVariantOf === "function")
      ? SD.save.petVariantOf(id, p)
      : (p && p.equip && p.equip.petVariants && p.equip.petVariants[id]) || undefined;
    const gender = (SD.save && typeof SD.save.petGenderOf === "function")
      ? SD.save.petGenderOf(id, p)
      : (p && p.equip && p.equip.petGenders && p.equip.petGenders[id]) || "girl";
    if (!s.pet) {
      try {
        s.pet = new P.Pet(id, { parent: s.dyn, variant, gender });
        placePetNearKid(s);
        if (reactOnChange) s.pet.react("hop", true);
      } catch (e) {
        console.error(e);
        s.pet = null;
      }
      return s.pet;
    }
    if (s.pet.species !== id || (variant && s.pet.variant !== variant) || s.pet.gender !== gender) {
      s.pet.setSpecies(id, variant, gender);
      placePetNearKid(s);
      if (reactOnChange) s.pet.react("hop", true);
    }
    return s.pet;
  }
  /** Sync or spawn/remove the companion winter pet for the active town visit. */
  Town.refreshPet = function (player) { return st ? syncPet(st, player, true) : null; };

  const PORCH_DECO_CATALOG = {
    icicles: [
      { id: "none", name: "None", icon: "🏠", price: 0, blurb: "Clean snow-dusted eaves." },
      { id: "ice", name: "Crystal Ice Icicles", icon: "🧊", price: 25, blurb: "Sparkling translucent crystal icicles along all eaves." },
      { id: "rainbow", name: "Rainbow Dripping Icicles", icon: "🌈", price: 280, blurb: "Animated rainbow dripping icicle lights!" }
    ],
    yard: [
      { id: "none", name: "Empty Spot", icon: "⭕", price: 0, blurb: "Open snow spot ready for decorating." },
      { id: "mini_pine", name: "Cozy Mini Pine", icon: "🎄", price: 0, blurb: "FREE starter! Festive mini pine in a holiday planter." },
      { id: "snow_lantern", name: "Glowing Snow Lantern", icon: "🏮", price: 35, blurb: "Warm glowing ice-brick snow lantern." },
      { id: "snowdog", name: "Friendly Snow Puppy", icon: "🐶", price: 55, blurb: "A cheerful sculpted snow puppy!" },
      { id: "gift_stack", name: "Holiday Gift Stack", icon: "🎁", price: 65, blurb: "A cheerful stack of wrapped holiday presents!" },
      { id: "inf_snowman", name: "Giant Inflatable Snowman", icon: "⛄", price: 95, inflatable: true, blurb: "Plump glossy inflatable snowman with fan blower!" },
      { id: "inf_penguin", name: "Giant Inflatable Penguin", icon: "🐧", price: 105, inflatable: true, blurb: "Bouncy glossy inflatable winter penguin!" },
      { id: "inf_reindeer", name: "Giant Inflatable Rudolph", icon: "🦌", price: 120, inflatable: true, blurb: "Giant inflatable Rudolph with glowing red nose!" },
      { id: "inf_cat", name: "Giant Inflatable Kitty", icon: "🐱", price: 110, inflatable: true, color: 0xffa64d, blurb: "Plump glossy inflatable winter kitty with cozy scarf and curled tail!" },
      { id: "inf_bear", name: "Giant Inflatable Polar Bear", icon: "🐻‍❄️", price: 115, inflatable: true, blurb: "Huggable giant inflatable polar bear!" },
      { id: "inf_santa", name: "Giant Inflatable Santa", icon: "🎅", price: 130, inflatable: true, blurb: "Jolly giant inflatable waving Santa!" },
      { id: "gold_snowglobe", name: "Golden Snowglobe", icon: "🔮", price: 0, secretReward: true, color: 0xffd23f, blurb: "Achievement Reward! Giant swirling golden holiday lawn snowglobe!" }
    ]
  };
  const HOME_SPOTS = [
    { id: "porchLeft", label: "Left Porch Wing", kind: "yard", pos: [-1.95, 0.30, 4.05], ry: 0.18, porch: true },
    { id: "porchRight", label: "Right Porch Wing", kind: "yard", pos: [1.95, 0.30, 4.05], ry: -0.18, porch: true },
    { id: "lawnLeft", label: "Left Front Lawn", kind: "yard", pos: [-4.6, 0, 8.8], ry: 0.28 },
    { id: "lawnCenter", label: "Walkway Lawn Spot", kind: "yard", pos: [-2.6, 0, 11.6], ry: 0.14 },
    { id: "lawnRight", label: "Right Front Lawn", kind: "yard", pos: [4.6, 0, 9.2], ry: -0.26 }
  ];
  const HOME_MAILBOX_POS = [2.3, 0, 13.8];
  Town.PORCH_DECO_CATALOG = PORCH_DECO_CATALOG;
  /* Shop items that speak of Santa, renamed while his visits are off. Only the words and the icon: the models stay as they are. */
  if (SD.Ach && SD.Ach.wordsWithoutSanta) {
    const swap = SD.Ach.wordsWithoutSanta, item = (list, id) => (list || []).find((x) => x.id === id) || {}, pair = (list, id) => list.find((x) => x[0] === id) || [];
    swap(item(PORCH_DECO_CATALOG.yard, "inf_santa"), { name: "Giant Inflatable Winter Friend", icon: "🎈", blurb: "Jolly giant inflatable waving hello!" });
    swap(item(SD.Kid.GEAR_SHOP.hat, "santa"), { name: "Red pom-pom hat", blurb: "Lush crimson cap with fluffy white fur cuff and pom-pom." });
    swap(item(SD.Kid.GEAR_SHOP.jacket, "santa_coat"), { name: "Red winter coat" });
    swap(pair(SD.Kid.LOOK.hats, "santa"), { 1: "Red pom-pom hat" });
    swap(pair(SD.Kid.LOOK.jacketStyles, "santa_coat"), { 1: "Red winter coat" });
    swap(item(SD.Pets && SD.Pets.LIST, "reindeer"), { blurb: "A cheerful scout with a bright glowing ruby nose and jingle bell!" });
  }
  Town.HOME_SPOTS = HOME_SPOTS;

  let _vinylMat = null, _crystalMat = null;
  function vinylMat() {
    if (!_vinylMat) {
      _vinylMat = new T3.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, shininess: 92, specular: 0xeaf6ff, emissive: 0x424c5c, emissiveIntensity: 0.46 });
      _vinylMat.userData.shared = true;
    }
    return _vinylMat;
  }
  function crystalIcicleMat() {
    if (!_crystalMat) {
      _crystalMat = new T3.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.84, shininess: 115, specular: 0xffffff });
      _crystalMat.userData.shared = true;
    }
    return _crystalMat;
  }
  function getSpotItemId(porch, spotId) {
    const spots = porch && porch.spots && typeof porch.spots === "object" ? porch.spots : null;
    if (spots && typeof spots[spotId] === "string" && spots[spotId]) return spots[spotId];
    if (porch && typeof porch[spotId] === "string" && porch[spotId]) return porch[spotId];
    if (spotId === "lawnLeft" && porch && porch.yardProp && porch.yardProp !== "none") return porch.yardProp;
    return "none";
  }
  function openYardSpot(s, spot) {
    if (!s || !spot) return;
    stop(s);
    s.press = null; s.steer = false;
    if (A.sfx && A.sfx.pop) A.sfx.pop();
    const fn = (s.opts && typeof s.opts.onYardSpot === "function") ? s.opts.onYardSpot
      : (SD.UI && typeof SD.UI.openYardSpot === "function") ? SD.UI.openYardSpot
      : null;
    if (fn) {
      const arg3 = (s.opts && typeof s.opts.onYardSpot === "function")
        ? { player: s.player, refresh: () => Town.refreshPorch(s.player) }
        : (itemId) => {
            Town.refreshPorch(s.player);
            if (itemId && itemId !== "none" && SD.Ach && SD.Ach.track) {
              try { SD.Ach.track("yard_deco", { itemId, spotId: spot.id }); } catch (e) {}
            }
          };
      fn(spot.id, spot.label, arg3);
    } else if (s.opts && typeof s.opts.onCloset === "function") {
      s.opts.onCloset("porch");
    } else if (SD.UI && SD.UI.toast) {
      SD.UI.toast("🏡 " + spot.label);
    }
  }
  function buildYardPropParts(id) {
    const P = [], L = [];
    if (id === "mini_pine") {
      P.push(
        { g: cyl(0.34, 0.26, 0.38, 10), c: 0x9a202c, c2: 0xd93848, p: [0, 0.19, 0] },
        { g: new T3.TorusGeometry(0.34, 0.045, 5, 12), c: GOLD, p: [0, 0.37, 0], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.08, 0.1, 0.4, 7), c: WOOD_D, p: [0, 0.5, 0] },
        { g: cone(0.68, 0.72, 9), c: 0x1e5c42, c2: 0x358c64, p: [0, 0.84, 0] },
        snowPart(cone(0.54, 0.44, 9), [0, 0.98, 0]),
        { g: cone(0.5, 0.62, 9), c: 0x246b4c, c2: 0x3e9e72, p: [0, 1.32, 0] },
        snowPart(cone(0.38, 0.36, 9), [0, 1.45, 0]),
        { g: cone(0.32, 0.5, 8), c: 0x297856, c2: 0x48ad80, p: [0, 1.72, 0] },
        snowPart(cone(0.24, 0.3, 8), [0, 1.82, 0])
      );
      [[0.44, 0.74, 0.24, 0xff5264], [-0.42, 0.76, 0.28, 0xffcf4a], [0.05, 0.72, 0.52, 0x5ab8ff], [-0.28, 1.22, 0.26, 0xffcf4a], [0.28, 1.24, 0.26, 0xff5264], [0.0, 1.62, 0.22, 0x5fdc7a]].forEach(([bx, by, bz, bc]) => {
        L.push({ g: ball(0.058, 5, 4), c: bc, p: [bx, by, bz] });
      });
      L.push({ g: new T3.OctahedronGeometry(0.13, 0), c: 0xffe46b, p: [0, 2.04, 0] });
    } else if (id === "snow_lantern") {
      P.push(
        snowPart(dome(0.66, 10, 4), [0, 0, 0], [1, 0.28, 1]),
        { g: cyl(0.38, 0.46, 0.38, 10), c: 0x9fb8d8, c2: 0xddebfb, p: [0, 0.28, 0] },
        { g: cyl(0.34, 0.36, 0.42, 8), c: 0xc2daf5, c2: 0xf4f9ff, p: [0, 0.72, 0] },
        { g: cone(0.56, 0.42, 10), c: 0xb6d2f0, c2: 0xffffff, p: [0, 1.12, 0] },
        snowPart(ball(0.14, 7, 5), [0, 1.36, 0])
      );
      L.push(
        { g: cyl(0.22, 0.24, 0.34, 8), c: 0xffb84d, c2: 0xfff2ba, p: [0, 0.72, 0] },
        { g: box(0.2, 0.24, 0.14), c: 0xffe082, p: [0, 0.72, 0.28] }
      );
    } else if (id === "gift_stack") {
      const specs = [
        [0, 0.34, 0, 0.86, 0.68, 0.86, 0xb81e2c, 0xe84252, GOLD, 0.12],
        [-0.08, 0.96, 0.06, 0.66, 0.56, 0.66, 0x1d6f49, 0x329c68, 0xe63946, -0.28],
        [0.06, 1.46, -0.02, 0.48, 0.44, 0.48, 0x2458ab, 0x4586eb, 0xffe27a, 0.36]
      ];
      specs.forEach(([x, y, z, w, h, d, c1, c2, rc, ry]) => {
        const gp = [
          { g: box(w, h, d), c: c1, c2, p: [0, 0, 0] },
          { g: box(w + 0.06, h * 0.22, d + 0.06), c: c1, c2, p: [0, h * 0.44, 0] },
          { g: box(w * 0.2, h + 0.06, d + 0.08), c: rc, p: [0, 0.02, 0] },
          { g: box(w + 0.08, h + 0.06, d * 0.2), c: rc, p: [0, 0.02, 0] }
        ];
        pushTransformed(P, gp, x, y, z, ry);
      });
      L.push({ g: ball(0.11, 6, 5), c: 0xffe27a, p: [0.06, 1.76, -0.02] });
    } else if (id === "snowdog") {
      P.push(
        snowPart(dome(0.85, 10, 4), [0, 0, 0], [1.1, 0.28, 1.2]),
        { g: ball(0.42, 10, 7), c: 0xd2e3f8, c2: 0xffffff, p: [0, 0.45, -0.05], s: [0.9, 1, 1.18] },
        { g: ball(0.28, 8, 6), c: 0xe6f1ff, c2: 0xffffff, p: [0, 0.55, 0.25] },
        { g: ball(0.34, 10, 7), c: 0xd8e8fa, c2: 0xffffff, p: [0, 0.95, 0.26] },
        { g: ball(0.16, 8, 6), c: 0xeef5ff, p: [0, 0.9, 0.54], s: [1.1, 0.85, 1.2] },
        { g: ball(0.055, 5, 4), c: 0x1d2b4f, p: [0, 0.96, 0.69] },
        { g: new T3.TorusGeometry(0.24, 0.065, 5, 10), c: 0xd93a48, p: [0, 0.72, 0.24], r: [Math.PI / 2 + 0.2, 0, 0] },
        { g: ball(0.065, 6, 4), c: GOLD, p: [0, 0.66, 0.48] },
        { g: cone(0.09, 0.34, 6), c: 0xd8e8fa, c2: 0xffffff, p: [0, 0.56, -0.58], r: [-0.7, 0, 0] }
      );
      [-1, 1].forEach((s) => P.push(
        { g: ball(0.12, 6, 4), c: 0xc0d5f0, c2: 0xe6f1ff, p: [s * 0.3, 0.92, 0.22], s: [0.65, 1.35, 0.85], r: [0, 0, s * 0.22] },
        { g: ball(0.11, 6, 4), c: 0xd2e3f8, c2: 0xffffff, p: [s * 0.2, 0.14, 0.36], s: [0.9, 0.7, 1.2] },
        { g: ball(0.042, 5, 4), c: 0x1d2b4f, p: [s * 0.13, 1.03, 0.55] }
      ));
    } else if (id === "penguin") {
      P.push(
        snowPart(dome(0.82, 10, 4), [0, 0, 0], [1, 0.25, 1]),
        { g: ball(0.46, 10, 7), c: 0x223452, c2: 0x3b5785, p: [0, 0.58, 0], s: [0.95, 1.15, 0.9] },
        { g: ball(0.38, 10, 7), c: 0xf6faff, p: [0, 0.54, 0.16], s: [0.85, 1.05, 0.7] },
        { g: ball(0.34, 10, 7), c: 0x263854, c2: 0x3d5b8a, p: [0, 1.18, 0.04] },
        { g: cone(0.1, 0.24, 7), c: 0xf2821c, c2: 0xffb340, p: [0, 1.15, 0.42], r: [Math.PI / 2, 0, 0] },
        { g: new T3.TorusGeometry(0.28, 0.075, 5, 10), c: 0x1fa2a8, c2: 0x5fe0ea, p: [0, 0.94, 0.04], r: [Math.PI / 2, 0, 0] }
      );
      [-1, 1].forEach((s) => P.push(
        { g: ball(0.12, 6, 4), c: 0xf2821c, p: [s * 0.18, 0.12, 0.22], s: [1, 0.45, 1.3] },
        { g: ball(0.16, 6, 5), c: 0x223452, c2: 0x3b5785, p: [s * 0.44, 0.66, 0.04], s: [0.45, 1.3, 0.75], r: [0, 0, -s * 0.25] },
        { g: ball(0.045, 5, 4), c: 0xffffff, p: [s * 0.13, 1.24, 0.31] },
        { g: ball(0.025, 4, 3), c: 0x111622, p: [s * 0.13, 1.24, 0.34] }
      ));
    } else if (id === "castle") {
      P.push(
        snowPart(dome(1.15, 10, 3), [0, 0, 0], [1.1, 0.22, 1]),
        { g: box(1.1, 0.95, 0.85), c: 0x9bc4ec, c2: 0xf4f9ff, p: [0, 0.54, 0] },
        { g: box(0.42, 0.56, 0.12), c: 0x4d6894, p: [0, 0.34, 0.4] }
      );
      [-0.36, 0, 0.36].forEach((bx) => P.push({ g: box(0.22, 0.2, 0.22), c: 0xd8e8fa, c2: 0xffffff, p: [bx, 1.1, 0.32] }));
      [-1, 1].forEach((s) => P.push(
        { g: cyl(0.32, 0.36, 1.25, 10), c: 0xaad2f5, c2: 0xffffff, p: [s * 0.66, 0.68, 0.1] },
        { g: cone(0.4, 0.56, 10), c: 0x68bdf8, c2: 0xd8f3ff, p: [s * 0.66, 1.54, 0.1] },
        { g: cyl(0.025, 0.025, 0.36, 5), c: WOOD_D, p: [s * 0.66, 1.92, 0.1] },
        { g: box(0.26, 0.16, 0.04), c: s > 0 ? 0xd93a48 : GOLD, p: [s * 0.66 + 0.13, 2.02, 0.1] }
      ));
    } else if (id === "icestar") {
      P.push(
        snowPart(dome(0.88, 10, 4), [0, 0, 0], [1, 0.24, 1]),
        { g: cyl(0.44, 0.58, 0.36, 10), c: 0x9ec4eb, c2: 0xf2f8ff, p: [0, 0.26, 0] },
        { g: cyl(0.32, 0.42, 0.48, 10), c: 0xb6d8f7, c2: 0xffffff, p: [0, 0.62, 0] },
        { g: new T3.TorusGeometry(0.36, 0.09, 5, 10), c: 0xd8ecff, c2: 0xffffff, p: [0, 0.86, 0], r: [Math.PI / 2, 0, 0] }
      );
      [0, Math.PI / 3, -Math.PI / 3].forEach((rz) => L.push(
        { g: new T3.OctahedronGeometry(0.44, 0), c: 0x6edfff, c2: 0xe8fbff, p: [0, 1.44, 0], r: [0, 0, rz], s: [0.38, 1.18, 0.34] }
      ));
      L.push({ g: ball(0.16, 7, 5), c: 0xffffff, p: [0, 1.44, 0] });
    } else if (id === "gold_snowglobe") {
      P.push(
        snowPart(dome(0.92, 10, 4), [0, 0, 0], [1.05, 0.24, 1.05]),
        { g: cyl(0.56, 0.66, 0.44, 12), c: 0xa86f12, c2: 0xffdf6b, p: [0, 0.28, 0] },
        { g: cyl(0.60, 0.62, 0.10, 12), c: 0xd99e1e, c2: 0xffe885, p: [0, 0.48, 0] },
        { g: box(0.42, 0.16, 0.08), c: 0xffe47a, p: [0, 0.28, 0.58] },
        { g: new T3.TorusGeometry(0.64, 0.055, 6, 16), c: 0xe6ac22, c2: 0xfff0a0, p: [0, 0.54, 0], r: [Math.PI / 2, 0, 0] },
        { g: dome(0.56, 10, 5), c: 0xdfeeff, c2: 0xffffff, p: [0, 0.55, 0], s: [1, 0.28, 1] },
        { g: cyl(0.05, 0.06, 0.18, 6), c: 0x6b4222, p: [-0.14, 0.72, -0.04] },
        { g: cone(0.24, 0.42, 8), c: 0x1e6b46, c2: 0x42b878, p: [-0.14, 0.94, -0.04] },
        { g: cone(0.17, 0.34, 8), c: 0x247d52, c2: 0x56cf8c, p: [-0.14, 1.16, -0.04] },
        { g: box(0.28, 0.24, 0.24), c: 0xb82432, c2: 0xeb4c5a, p: [0.18, 0.78, 0.08] },
        { g: cone(0.24, 0.20, 4), c: 0xffe066, p: [0.18, 1.00, 0.08], r: [0, Math.PI / 4, 0] },
        { g: new T3.TorusGeometry(0.65, 0.032, 6, 18), c: 0xd99e1e, c2: 0xffe885, p: [0, 1.16, 0], r: [0, 0.4, 0] },
        { g: new T3.TorusGeometry(0.65, 0.032, 6, 18), c: 0xd99e1e, c2: 0xffe885, p: [0, 1.16, 0], r: [0, -0.4 + Math.PI / 2, 0] }
      );
      [0, 1, 2, 3, 4, 5].forEach((i) => {
        const a = i * Math.PI / 3;
        L.push({ g: ball(0.055, 5, 4), c: i % 2 ? 0xffe87a : 0xffffff, p: [Math.cos(a) * 0.44, 0.96 + (i % 3) * 0.22, Math.sin(a) * 0.44] });
      });
      L.push(
        { g: new T3.OctahedronGeometry(0.14, 0), c: 0xfff099, p: [-0.14, 1.38, -0.04] },
        { g: new T3.OctahedronGeometry(0.13, 0), c: 0xffe066, p: [0, 1.84, 0] }
      );
    }
    return { P, L };
  }
  function buildInflatableGroup(id) {
    const V = [], G = [];
    // compact air-fan blower box + fabric air tube behind every inflatable
    V.push(
      { g: box(0.46, 0.34, 0.42), c: 0x1d263b, c2: 0x2f3e5c, p: [0, 0.17, -0.88] },
      { g: cyl(0.13, 0.13, 0.08, 8), c: 0x45567a, p: [0, 0.19, -1.1], r: [Math.PI / 2, 0, 0] },
      { g: cyl(0.12, 0.15, 0.52, 8), c: 0xd8e2f0, p: [0, 0.2, -0.58], r: [Math.PI / 2, 0, 0] }
    );
    if (id === "inf_snowman") {
      V.push(
        { g: ball(0.76, 12, 9), c: 0xdceafc, c2: 0xffffff, p: [0, 0.66, 0], s: [1.06, 0.92, 1.06] },
        { g: ball(0.56, 12, 9), c: 0xe4effc, c2: 0xffffff, p: [0, 1.54, 0], s: [1.04, 0.96, 1.04] },
        { g: ball(0.42, 12, 9), c: 0xecf4ff, c2: 0xffffff, p: [0, 2.28, 0.02], s: [1.04, 0.95, 1.04] },
        { g: new T3.TorusGeometry(0.36, 0.11, 7, 14), c: 0xc81e30, c2: 0xff4c5e, p: [0, 1.94, 0.02], r: [Math.PI / 2, 0, 0] },
        { g: ball(0.14, 8, 6), c: 0xd92838, c2: 0xff5a6a, p: [0.22, 1.7, 0.38], s: [0.7, 1.8, 0.5] },
        { g: cone(0.09, 0.42, 8), c: 0xf27018, c2: 0xffa642, p: [0, 2.28, 0.54], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.44, 0.44, 0.07, 12), c: 0x1b2338, c2: 0x334062, p: [0, 2.66, 0], r: [0.06, 0, -0.1] },
        { g: cyl(0.28, 0.31, 0.48, 12), c: 0x1b2338, c2: 0x384870, p: [-0.04, 2.9, 0.01], r: [0.06, 0, -0.1] },
        { g: cyl(0.32, 0.32, 0.11, 12), c: 0xd92838, c2: 0xff5264, p: [-0.02, 2.74, 0.01], r: [0.06, 0, -0.1] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: ball(0.16, 8, 6), c: 0xe6f0fc, c2: 0xffffff, p: [s * 0.62, 1.66, 0.08], s: [1.4, 0.65, 0.65], r: [0, 0, s * 0.45] },
        { g: ball(0.15, 7, 5), c: 0x1ea35e, c2: 0x45d488, p: [s * 0.84, 1.78, 0.12] },
        { g: ball(0.052, 6, 5), c: 0x161c2c, p: [s * 0.15, 2.38, 0.41] },
        { g: ball(0.065, 6, 4), c: 0xff8ea6, p: [s * 0.25, 2.24, 0.35] }
      ));
      G.push({ g: ball(0.24, 8, 6), c: 0xfff0b8, p: [0, 1.54, 0.42], s: [0.7, 0.7, 0.3] });
    } else if (id === "inf_penguin") {
      V.push(
        { g: ball(0.76, 12, 9), c: 0x1b345c, c2: 0x3462a6, p: [0, 0.78, 0], s: [1.0, 1.16, 0.94] },
        { g: ball(0.62, 12, 9), c: 0xeaf4ff, c2: 0xffffff, p: [0, 0.74, 0.24], s: [0.88, 1.04, 0.7] },
        { g: ball(0.5, 12, 9), c: 0x1e3a66, c2: 0x3a6db8, p: [0, 1.76, 0.04], s: [1.02, 0.95, 0.98] },
        { g: cone(0.15, 0.34, 8), c: 0xf27616, c2: 0xffb338, p: [0, 1.72, 0.56], r: [Math.PI / 2, 0, 0] },
        { g: new T3.TorusGeometry(0.42, 0.12, 7, 12), c: 0xd92838, c2: 0xff5a68, p: [0, 1.38, 0.04], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.42, 0.45, 0.14, 12), c: 0xf2f7ff, p: [0, 2.18, 0.04] },
        { g: cone(0.38, 0.62, 12), c: 0xc81d2c, c2: 0xf23d4e, p: [0, 2.48, 0.02], r: [-0.15, 0, 0.12] },
        { g: ball(0.12, 7, 5), c: 0xffffff, p: [-0.08, 2.78, -0.08] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: ball(0.2, 8, 6), c: 0xf27616, c2: 0xffb338, p: [s * 0.34, 0.14, 0.34], s: [1.1, 0.45, 1.4] },
        { g: ball(0.24, 8, 6), c: 0x1b345c, c2: 0x3a6db8, p: [s * 0.72, 1.02, 0.04], s: [0.46, 1.45, 0.72], r: [0, 0, -s * 0.38] },
        { g: ball(0.068, 6, 5), c: 0xffffff, p: [s * 0.2, 1.85, 0.46] },
        { g: ball(0.036, 5, 4), c: 0x111622, p: [s * 0.2, 1.85, 0.51] }
      ));
      G.push({ g: ball(0.24, 8, 6), c: 0xfff3c8, p: [0, 0.76, 0.62], s: [0.7, 0.8, 0.25] });
    } else if (id === "inf_reindeer") {
      V.push(
        { g: ball(0.68, 12, 9), c: 0x7c4422, c2: 0xb56d3c, p: [0, 0.64, 0], s: [0.95, 0.96, 1.15] },
        { g: ball(0.48, 10, 8), c: 0xead5be, c2: 0xfff4e6, p: [0, 0.68, 0.38], s: [0.88, 0.94, 0.72] },
        { g: ball(0.46, 12, 9), c: 0x854a26, c2: 0xbe7442, p: [0, 1.56, 0.14], s: [0.96, 0.94, 1.14] },
        { g: ball(0.26, 10, 7), c: 0xe8cfb4, c2: 0xfff2e2, p: [0, 1.46, 0.56], s: [1.05, 0.85, 1.0] },
        { g: new T3.TorusGeometry(0.38, 0.11, 7, 12), c: 0xb81d2c, c2: 0xe64252, p: [0, 1.16, 0.12], r: [Math.PI / 2 + 0.15, 0, 0] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: ball(0.18, 8, 6), c: 0x7c4422, c2: 0xb56d3c, p: [s * 0.42, 0.22, 0.48], s: [0.95, 0.8, 1.25] },
        { g: ball(0.18, 8, 6), c: 0x7c4422, c2: 0xb56d3c, p: [s * 0.52, 0.94, 0.12], s: [0.75, 1.25, 0.75], r: [0, 0, s * 0.35] },
        { g: ball(0.14, 7, 5), c: 0x9e5d32, p: [s * 0.42, 1.82, 0.04], s: [1.4, 0.55, 0.65], r: [0, 0, s * 0.45] },
        { g: cyl(0.06, 0.08, 0.72, 7), c: 0xd99e26, c2: 0xffe478, p: [s * 0.26, 2.22, 0.08], r: [0, 0, -s * 0.32] },
        { g: cyl(0.045, 0.055, 0.36, 6), c: 0xffe478, p: [s * 0.42, 2.38, 0.14], r: [0.35, 0, -s * 0.6] },
        { g: ball(0.055, 6, 5), c: 0x141926, p: [s * 0.2, 1.66, 0.54] }
      ));
      G.push(
        { g: ball(0.15, 8, 6), c: 0xff1a2b, c2: 0xff8090, p: [0, 1.48, 0.84] },
        { g: ball(0.12, 7, 5), c: 0xffe066, p: [0, 0.98, 0.5] }
      );
    } else if (id === "inf_cat") {
      const fur = 0xe68438, furL = 0xffb66b, cream = 0xfff3e0;
      V.push(
        { g: ball(0.76, 12, 9), c: fur, c2: furL, p: [0, 0.72, 0], s: [1.04, 0.96, 1.0] },
        { g: ball(0.58, 12, 9), c: 0xf4e3ca, c2: cream, p: [0, 0.72, 0.28], s: [0.88, 0.90, 0.68] },
        { g: ball(0.54, 12, 9), c: fur, c2: furL, p: [0, 1.66, 0.04], s: [1.08, 0.94, 0.98] },
        { g: ball(0.24, 10, 7), c: 0xf7e9d4, c2: cream, p: [0, 1.54, 0.50], s: [1.14, 0.80, 0.74] },
        { g: ball(0.088, 7, 5), c: 0xff7da4, c2: 0xffb0ca, p: [0, 1.60, 0.66], s: [1.12, 0.82, 0.75] },
        { g: new T3.TorusGeometry(0.40, 0.115, 7, 14), c: 0xc81e30, c2: 0xff5264, p: [0, 1.24, 0.04], r: [Math.PI / 2, 0, 0] },
        { g: ball(0.14, 7, 5), c: 0xd92838, c2: 0xff5a6a, p: [0.22, 1.00, 0.42], s: [0.75, 1.65, 0.5] },
        { g: new T3.TorusGeometry(0.32, 0.105, 7, 12, Math.PI * 1.15), c: fur, c2: furL, p: [0.46, 0.96, -0.44], r: [0.35, -0.55, 0.28] },
        { g: ball(0.115, 7, 5), c: cream, p: [0.76, 1.10, -0.26] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: cone(0.22, 0.44, 4), c: fur, c2: furL, p: [s * 0.34, 2.18, 0.04], r: [0.12, Math.PI / 4, -s * 0.36], s: [1.0, 1.0, 0.62] },
        { g: cone(0.125, 0.27, 4), c: 0xff8cb2, c2: 0xffbfd6, p: [s * 0.34, 2.15, 0.13], r: [0.12, Math.PI / 4, -s * 0.36], s: [1.0, 1.0, 0.54] },
        { g: ball(0.22, 8, 6), c: fur, c2: furL, p: [s * 0.64, 1.04, 0.18], s: [0.78, 1.18, 0.78], r: [0.25, 0, s * 0.35] },
        { g: ball(0.22, 8, 6), c: cream, c2: 0xffffff, p: [s * 0.34, 0.18, 0.44], s: [0.95, 0.72, 1.18] },
        { g: ball(0.068, 6, 5), c: 0x161c2c, p: [s * 0.20, 1.72, 0.54] },
        { g: ball(0.024, 5, 4), c: 0xffffff, p: [s * 0.18, 1.75, 0.59] },
        { g: box(0.24, 0.026, 0.026), c: 0x5c361d, p: [s * 0.34, 1.56, 0.52], r: [0, 0, s * 0.12] },
        { g: box(0.24, 0.026, 0.026), c: 0x5c361d, p: [s * 0.34, 1.48, 0.51], r: [0, 0, -s * 0.08] }
      ));
      G.push(
        { g: ball(0.14, 7, 5), c: 0xffe066, p: [0, 1.08, 0.48] },
        { g: ball(0.24, 8, 6), c: 0xfff3c8, p: [0, 0.72, 0.64], s: [0.75, 0.75, 0.25] }
      );
    } else if (id === "inf_bear") {
      V.push(
        { g: ball(0.78, 12, 9), c: 0xd8e8fa, c2: 0xffffff, p: [0, 0.72, 0], s: [1.05, 0.98, 0.98] },
        { g: ball(0.54, 12, 9), c: 0xe4effc, c2: 0xffffff, p: [0, 1.66, 0.06], s: [1.06, 0.96, 1.0] },
        { g: ball(0.24, 10, 7), c: 0xf4f9ff, c2: 0xffffff, p: [0, 1.56, 0.5], s: [1.1, 0.86, 0.95] },
        { g: ball(0.095, 7, 5), c: 0x161c2c, p: [0, 1.63, 0.72] },
        { g: new T3.TorusGeometry(0.42, 0.12, 7, 14), c: 0xc81e30, c2: 0xff4c5e, p: [0, 1.28, 0.06], r: [Math.PI / 2, 0, 0] },
        { g: ball(0.14, 7, 5), c: 0x1ea35e, c2: 0x45d488, p: [0.22, 1.04, 0.44], s: [0.75, 1.75, 0.5] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: ball(0.18, 8, 6), c: 0xe4effc, c2: 0xffffff, p: [s * 0.4, 2.08, 0.02], s: [1, 1, 0.65] },
        { g: ball(0.1, 6, 4), c: 0xffa6be, p: [s * 0.4, 2.08, 0.1], s: [0.85, 0.85, 0.4] },
        { g: ball(0.22, 8, 6), c: 0xe4effc, c2: 0xffffff, p: [s * 0.66, 1.04, 0.16], s: [0.85, 1.25, 0.85], r: [0.25, 0, s * 0.35] },
        { g: ball(0.24, 8, 6), c: 0xd8e8fa, c2: 0xffffff, p: [s * 0.36, 0.2, 0.42], s: [0.95, 0.75, 1.2] },
        { g: ball(0.058, 6, 5), c: 0x161c2c, p: [s * 0.2, 1.74, 0.53] }
      ));
      G.push({ g: ball(0.25, 8, 6), c: 0xfff3c8, p: [0, 0.74, 0.68], s: [0.75, 0.75, 0.25] });
    } else {
      // inf_santa
      V.push(
        { g: ball(0.78, 12, 9), c: 0xb81a2a, c2: 0xee3848, p: [0, 0.78, 0], s: [1.06, 1.02, 0.98] },
        { g: cyl(0.76, 0.78, 0.2, 14), c: 0x1b2130, p: [0, 0.76, 0] },
        { g: box(0.26, 0.24, 0.14), c: 0xffd24d, p: [0, 0.76, 0.76] },
        { g: cyl(0.68, 0.78, 0.18, 14), c: 0xf4f9ff, p: [0, 0.32, 0] },
        { g: ball(0.48, 12, 9), c: 0xf5bfa4, c2: 0xffdcc8, p: [0, 1.76, 0.04] },
        { g: ball(0.44, 10, 8), c: 0xf2f7ff, c2: 0xffffff, p: [0, 1.52, 0.3], s: [1.0, 1.05, 0.78] },
        { g: ball(0.11, 7, 5), c: 0xf0827a, p: [0, 1.76, 0.5] },
        { g: cyl(0.48, 0.5, 0.16, 12), c: 0xf4f9ff, p: [0, 2.12, 0.04] },
        { g: cone(0.44, 0.74, 12), c: 0xb81a2a, c2: 0xee3848, p: [0, 2.48, -0.02], r: [-0.22, 0, 0.16] },
        { g: ball(0.14, 7, 5), c: 0xffffff, p: [-0.1, 2.8, -0.18] }
      );
      [-1, 1].forEach((s) => V.push(
        { g: ball(0.22, 8, 6), c: 0x1b2130, p: [s * 0.32, 0.16, 0.22], s: [0.95, 0.65, 1.3] },
        { g: ball(0.2, 8, 6), c: 0xc81e2e, c2: 0xf04050, p: [s * 0.7, 1.24, 0.12], s: [1.3, 0.72, 0.72], r: [0, 0, s > 0 ? 0.82 : -0.45] },
        { g: ball(0.16, 7, 5), c: 0xf4f9ff, p: [s * 0.9, 1.48 - (s < 0 ? 0.35 : 0), 0.16] },
        { g: ball(0.052, 6, 5), c: 0x161c2c, p: [s * 0.17, 1.84, 0.46] }
      ));
      G.push({ g: ball(0.24, 8, 6), c: 0xfff3c8, p: [0, 1.08, 0.68], s: [0.75, 0.75, 0.25] });
    }
    const grp = new THREE.Group();
    grp.add(E.mesh(E.merge(V), vinylMat()));
    if (G.length) grp.add(E.mesh(E.merge(G), GLOW()));
    return grp;
  }
  function buildHouseIcicles(icicleStyle) {
    if (!icicleStyle || icicleStyle === "none") return null;
    const W = 10, Hh = 4.6, F = 2.5, RH = 3.2;
    const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 1.15;
    const at = (d, n, z, s) => [s * (d * ca + n * sa), Hh + RH - d * sa + n * ca, z];
    const pts = [];
    // main house gable front eaves (left & right slopes)
    [-1, 1].forEach((s) => {
      for (let i = 0; i < 7; i++) {
        const d = 0.68 + i * (len - 0.9) / 6, q = at(d, -0.02, F + 0.72, s);
        pts.push([q[0], q[1], q[2], 0.28 + ((i * 5 + (s > 0 ? 2 : 0)) % 4) * 0.08]);
      }
      for (let i = 0; i < 4; i++) {
        const q = at(len - 0.08, -0.02, -F + 0.6 + i * 1.4, s);
        pts.push([q[0], q[1], q[2], 0.30 + (i % 3) * 0.09]);
      }
    });
    // wide front porch eaves (front edge + left/right porch roof side eaves)
    for (let i = 0; i < 11; i++) {
      const px = -3.15 + i * 0.63;
      pts.push([px, 3.43, F + 3.27, 0.26 + ((i * 3) % 4) * 0.075]);
    }
    [-1, 1].forEach((s) => {
      for (let i = 0; i < 4; i++) {
        const pz = F + 0.55 + i * 0.82, py = 3.74 - (pz - (F + 1.62)) * 0.14 - 0.10;
        pts.push([s * 3.34, py, pz, 0.28 + (i % 3) * 0.07]);
      }
    });
    if (icicleStyle === "ice") {
      const P = pts.map(([x, y, z, h]) => ({
        g: cone(0.056, h, 5), c: 0xb6e4ff, c2: 0xf4fbff,
        p: [x, y - h * 0.5, z], r: [Math.PI, 0, 0]
      }));
      return { mesh: E.mesh(E.merge(P), crystalIcicleMat()), drops: null };
    }
    if (icicleStyle === "rainbow") {
      const cols = [0xff4d6d, 0xff9e3d, 0xffe64d, 0x52e07c, 0x45c4ff, 0xa270ff];
      const L = [], dropMeta = [];
      pts.forEach(([x, y, z, h], idx) => {
        const col = cols[idx % cols.length], tubeH = h * 1.15;
        L.push({ g: cyl(0.036, 0.018, tubeH, 6), c: col, c2: 0xffffff, p: [x, y - tubeH * 0.5, z] });
        dropMeta.push({ x, y, z, len: tubeH + 0.32, col, ph: (idx * 0.37) % 1 });
      });
      const grp = new THREE.Group();
      grp.add(E.mesh(E.merge(L), GLOW()));
      const dropMat = new T3.MeshBasicMaterial({ color: 0xffffff });
      const dropMesh = new T3.InstancedMesh(E.geo("town.rainDrop", () => ball(0.052, 6, 5)), dropMat, dropMeta.length);
      const tc = new T3.Color();
      dropMeta.forEach((d, idx) => {
        tc.setHex(d.col);
        dropMesh.setColorAt(idx, tc);
        M4.makeTranslation(d.x, d.y, d.z);
        dropMesh.setMatrixAt(idx, M4);
      });
      if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
      dropMesh.frustumCulled = false;
      grp.add(dropMesh);
      return { mesh: grp, drops: { inst: dropMesh, meta: dropMeta } };
    }
    return null;
  }

  function pushTransformed(out, list, ox, oy, oz, ry, size) {
    M4.compose(V3.set(ox, oy || 0, oz), Q4.setFromEuler(EU.set(0, ry || 0, 0)), SC.setScalar(size || 1));
    list.forEach((pt) => {
      const p = pt.p || [0, 0, 0], r = pt.r || [0, 0, 0], sc = pt.s == null ? 1 : pt.s;
      Mb.compose(V3.set(p[0], p[1], p[2]), Q4.setFromEuler(EU.set(r[0], r[1], r[2])), typeof sc === "number" ? SC.setScalar(sc) : SC.set(sc[0], sc[1], sc[2]));
      out.push(Object.assign({}, pt, { m: pt.m ? M4.clone().multiply(pt.m) : M4.clone().multiply(Mb) }));
    });
  }
  const PORCH_LIGHT_COLS = {
    classic: [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d],
    warm: [0xffc666, 0xffe6a3, 0xffae45, 0xffda78],
    icy: [0x7cd4ff, 0xc8eeff, 0x54b2ff, 0xebf8ff],
    rainbow: [0xff5a7a, 0xffaa44, 0xffe45a, 0x5ce68a, 0x54c6ff, 0xa875ff],
    candy: [0xff3d55, 0xffffff, 0xff7096, 0xffffff]
  };
  const PORCH_GABLE_PTS = (() => {
    const W = 10, Hh = 4.6, F = 2.5, RH = 3.2, ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 1.15, pts = [];
    [-1, 1].forEach((sd) => {
      for (let i = 0; i < 7; i++) {
        const d = 0.75 + i * (len - 1.5) / 6;
        pts.push([sd * (d * ca - 0.18 * sa), Hh + RH - d * sa - 0.18 * ca - 0.12 - (i % 2) * 0.04, F + 0.47, i + (sd > 0 ? 2 : 0)]);
      }
    });
    return pts;
  })();
  function buildPorchDoorParts(porch) {
    const P = [], door = porch.door || "classic", wreath = porch.wreath || "classic";
    if (door === "holly") {
      P.push(
        { g: box(1.5, 2.65, 0.09), c: 0x9c1e2c, c2: 0xd43848, p: [0.75, 1.65, 0] },
        { g: box(1.1, 0.9, 0.12), c: 0xf6f1e7, p: [0.75, 0.95, 0] },
        { g: box(1.14, 1.0, 0.105), c: 0xf6f1e7, p: [0.75, 2.02, 0] },
        { g: box(0.96, 0.84, 0.12), c: 0xb82938, p: [0.75, 2.02, 0] },
        { g: ball(0.09, 7, 5), c: GOLD, p: [1.3, 1.5, 0.1] }
      );
      [0.34, 1.16].forEach((hx) => P.push(
        { g: ball(0.08, 5, 4), c: 0x24644a, p: [hx, 1.26, 0.08], s: [1.3, 0.7, 0.5] },
        { g: ball(0.045, 5, 4), c: 0xff3b4d, p: [hx, 1.26, 0.11] }
      ));
    } else if (door === "gold") {
      P.push(
        { g: box(1.5, 2.65, 0.09), c: 0xb87b16, c2: 0xf2ba44, p: [0.75, 1.65, 0] },
        { g: box(1.12, 0.94, 0.12), c: 0xdf9f28, c2: 0xffe178, p: [0.75, 0.95, 0] },
        { g: cyl(0.24, 0.24, 0.05, 8), c: 0xffe885, p: [0.75, 0.95, 0.06], r: [Math.PI / 2, 0, 0] },
        { g: box(1.16, 0.12, 0.12), c: 0xffe07d, p: [0.75, 2.68, 0] },
        { g: ball(0.095, 7, 5), c: 0xfff2a8, p: [1.3, 1.5, 0.1] }
      );
    } else if (door === "starry") {
      P.push(
        { g: box(1.5, 2.65, 0.09), c: 0x1b2e60, c2: 0x3556a6, p: [0.75, 1.65, 0] },
        { g: box(1.18, 0.98, 0.105), c: 0xcadfff, p: [0.75, 0.95, 0] },
        { g: box(1.06, 0.86, 0.12), c: 0x243e80, p: [0.75, 0.95, 0] },
        { g: ball(0.09, 7, 5), c: 0xe6f2ff, p: [1.3, 1.5, 0.1] }
      );
      [[0.34, 2.52], [1.16, 2.52], [0.42, 0.95], [1.08, 0.95]].forEach(([sx, sy], i) => P.push(
        { g: box(0.18, 0.045, 0.04), c: i < 2 ? 0xfff099 : 0xe8f5ff, p: [sx, sy, 0.08] },
        { g: box(0.045, 0.18, 0.04), c: i < 2 ? 0xfff099 : 0xe8f5ff, p: [sx, sy, 0.08] }
      ));
    } else if (door === "candy") {
      P.push({ g: box(1.5, 2.65, 0.09), c: 0xd93a48, p: [0.75, 1.65, 0] });
      for (let i = 0; i < 5; i++) {
        P.push({ g: box(0.22, 2.38, 0.11), c: i % 2 ? 0xd93a48 : 0xfff8f5, p: [0.27 + i * 0.24, 1.65, 0] });
      }
      P.push(
        { g: box(1.36, 0.22, 0.12), c: 0xfff8f5, p: [0.75, 0.48, 0] },
        { g: cyl(0.11, 0.11, 0.08, 10), c: 0xff4d64, p: [1.3, 1.5, 0.08], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.06, 0.06, 0.09, 8), c: 0xffffff, p: [1.3, 1.5, 0.08], r: [Math.PI / 2, 0, 0] }
      );
    } else {
      P.push(
        { g: box(1.5, 2.65, 0.09), c: 0x1f5245, c2: 0x37806a, p: [0.75, 1.65, 0] },
        { g: box(1.1, 0.9, 0.12), c: 0x2a6b59, p: [0.75, 0.95, 0] },
        { g: ball(0.09, 7, 5), c: GOLD, p: [1.3, 1.5, 0.1] }
      );
    }
    const wLo = wreath === "gold" ? 0xc9921c : wreath === "snowflake" ? 0x82bde8 : 0x24644a;
    const wHi = wreath === "gold" ? 0xffe270 : wreath === "snowflake" ? 0xf0f8ff : 0x3f9c70;
    const bowC = wreath === "gold" ? 0xffcf4a : wreath === "snowflake" ? 0x4fb4ff : 0xd93a48;
    P.push(
      { g: new T3.TorusGeometry(0.36, 0.13, 7, 14), c: wLo, c2: wHi, p: [0.75, 1.85, 0.12] },
      { g: ball(0.1, 6, 5), c: bowC, p: [0.66, 1.5, 0.22], s: [1.3, 0.8, 0.7] },
      { g: ball(0.1, 6, 5), c: bowC, p: [0.84, 1.5, 0.22], s: [1.3, 0.8, 0.7] }
    );
    if (wreath === "berry") {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        P.push({ g: ball(0.062, 5, 4), c: 0xff384c, p: [0.75 + Math.cos(a) * 0.36, 1.85 + Math.sin(a) * 0.36, 0.23] });
      }
    } else if (wreath === "gold") {
      [[0.64, 1.44], [0.75, 1.4], [0.86, 1.44]].forEach(([bx, by]) => P.push({ g: ball(0.072, 6, 4), c: 0xfff094, p: [bx, by, 0.23] }));
    } else if (wreath === "snowflake") {
      for (let i = 0; i < 3; i++) P.push({ g: box(0.065, 0.54, 0.05), c: 0xd6f3ff, c2: 0xffffff, p: [0.75, 1.85, 0.22], r: [0, 0, i * Math.PI / 3] });
      P.push({ g: ball(0.08, 6, 4), c: 0x7ce6ff, p: [0.75, 1.85, 0.24] });
    } else if (wreath === "lights") {
      const cols = [0xff5a5a, 0xffe45e, 0x5fdc7a, 0x5ab8ff];
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        P.push({ g: ball(0.068, 5, 4), c: cols[i % 4], p: [0.75 + Math.cos(a) * 0.36, 1.85 + Math.sin(a) * 0.36, 0.24] });
      }
    }
    return P;
  }
  /* The lamps left and right of the door: [frame, frame top, glass, glass top]. Big enough to tell their colour from the road. The right one
     goes over the small brass lamp that is part of the house, and in front of its warm glow. */
  const LANTERN_COLS = { classic: [0x9a6a1c, 0xf2ba44, 0xffb84d, 0xfff0b8], frost: [0x8fb6d8, 0xf0f8ff, 0x3fb4ff, 0xc4f0ff], berry: [0x1f2433, 0x46506a, 0xf0203c, 0xff8a96] };
  function lanternParts(P, L, id) {
    const c = LANTERN_COLS[id] || LANTERN_COLS.classic;
    [-1.36, 1.36].forEach((x) => {
      P.push(
        { g: box(0.16, 0.36, 0.06), c: c[0], c2: c[1], p: [x, 2.84, 2.54] }, { g: box(0.07, 0.07, 0.4), c: c[1], p: [x, 2.94, 2.74] },
        { g: cone(0.3, 0.2, 4), c: c[0], c2: c[1], p: [x, 2.8, 2.92], r: [0, Math.PI / 4, 0] }, { g: ball(0.055, 6, 4), c: c[1], p: [x, 2.92, 2.92] },
        { g: box(0.38, 0.07, 0.38), c: c[0], c2: c[1], p: [x, 2.24, 2.92] }
      );
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => P.push({ g: box(0.045, 0.44, 0.045), c: c[1], p: [x + a * 0.16, 2.49, 2.92 + b * 0.16] }));
      if (id === "frost") P.push(snowPart(ball(0.2, 8, 5), [x, 2.86, 2.92], [1.1, 0.4, 1.1]));
      L.push({ g: box(0.3, 0.42, 0.3), c: c[2], c2: c[3], p: [x, 2.49, 2.92] });
    });
  }
  /* The mat before the door, on the porch floor (0.30). Each layer lies 0.015 over the last, or they would flicker into each other far away. */
  function matParts(P, id) {
    const layer = (w, d, k, c) => P.push({ g: box(w, 0.03, d), c, p: [0, 0.315 + k * 0.015, 3.75] });
    if (id === "holly") {
      layer(2.1, 1.2, 0, 0xf4ead2); layer(1.9, 1.0, 1, 0x1f7a4a);
      [-0.55, 0.55].forEach((x) => [-1, 1].forEach((s) => P.push({ g: ball(0.2, 8, 4), c: 0x7fd69a, p: [x + s * 0.2, 0.345, 3.75], s: [1.25, 0.1, 0.62], r: [0, s * 0.45, 0] })));
      [-0.55, 0.55].forEach((x) => [[-0.06, 0.07], [0.07, 0.05], [0, -0.07]].forEach(([a, b]) => P.push({ g: ball(0.075, 7, 4), c: 0xe8303f, p: [x + a, 0.355, 3.75 + b], s: [1, 0.4, 1] })));
    } else if (id === "star") {
      layer(2.1, 1.2, 0, 0xf2ba44); layer(1.9, 1.0, 1, 0x24408f);
      [[-0.62, 0.12, 0.2], [0, 0, 0.32], [0.62, -0.1, 0.2], [-0.36, -0.28, 0.1], [0.38, 0.3, 0.1]].forEach(([x, z, r]) => [0, Math.PI / 4].forEach((a) =>
        P.push({ g: new T3.OctahedronGeometry(r, 0), c: 0xffd84d, p: [x, 0.345, 3.75 + z], s: [1, 0.06, 1], r: [0, a, 0] })));
    } else [[1.05, 0x6d4122], [0.86, 0xd9a86c], [0.67, 0x9c4a34], [0.48, 0xe6c08a], [0.29, 0x6d4122]].forEach(([r, c], k) => P.push({ g: cyl(r, r, 0.03, 20), c, p: [0, 0.315 + k * 0.012, 3.75], s: [1, 1, 0.58] }));
  }
  function buildPorchExtrasParts(porch, s) {
    const P = [], L = [], lights = porch.lights || "classic", mailbox = porch.mailbox || "classic";
    const pal = PORCH_LIGHT_COLS[lights] || PORCH_LIGHT_COLS.classic;
    for (let i = 0; i < 13; i++) {
      const lx = -3.15 + i * 0.525, ly = 3.46 - Math.sin((i / 12) * Math.PI) * 0.12;
      L.push({ g: new T3.OctahedronGeometry(0.11, 0), c: pal[i % pal.length], p: [lx, ly, 5.84] });
    }
    if (lights !== "classic") {
      PORCH_GABLE_PTS.forEach(([x, y, z, idx]) => L.push({ g: new T3.OctahedronGeometry(0.135, 0), c: pal[idx % pal.length], p: [x, y, z] }));
    }
    lanternParts(P, L, porch.lantern); matParts(P, porch.mat);
    // mailbox at HOME_MAILBOX_POS [2.3, 0, 13.8]
    const mbP = [];
    if (s.front) { /* the dress-up view shows the house and its porch, not the yard */ }
    else if (mailbox === "snowman") {
      mbP.push(
        { g: box(0.52, 0.44, 0.72), c: 0xd8e8fa, c2: 0xffffff, p: [0, 1.32, 0] },
        { g: ball(0.32, 8, 6), c: 0xd0e2f8, c2: 0xffffff, p: [0, 1.56, 0] },
        { g: ball(0.22, 8, 6), c: 0xd8e8fa, c2: 0xffffff, p: [0, 1.96, 0] },
        { g: new T3.TorusGeometry(0.19, 0.055, 5, 10), c: 0xd93a48, p: [0, 1.78, 0], r: [Math.PI / 2, 0, 0] },
        { g: cone(0.04, 0.18, 6), c: 0xff8a3d, p: [0, 1.96, 0.28], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.22, 0.22, 0.04, 10), c: 0x24304f, p: [0, 2.16, 0] },
        { g: cyl(0.14, 0.15, 0.22, 10), c: 0x24304f, p: [0, 2.28, 0] }
      );
      [-0.08, 0.08].forEach((ex) => mbP.push({ g: ball(0.03, 5, 4), c: 0x1d2b4f, p: [ex, 2.02, 0.2] }));
    } else if (mailbox === "cocoa") {
      mbP.push(
        { g: cyl(0.42, 0.38, 0.62, 12), c: 0xb82432, c2: 0xec4858, p: [0, 1.41, 0] },
        { g: new T3.TorusGeometry(0.22, 0.06, 6, 10), c: 0xf6f1e7, p: [0.42, 1.41, 0] },
        { g: cyl(0.38, 0.38, 0.05, 12), c: 0x5c331c, p: [0, 1.71, 0] },
        { g: box(0.28, 0.1, 0.08), c: GOLD, p: [0, 1.45, 0.41] }
      );
      [[-0.12, 0.06], [0.1, 0.1], [0.02, -0.12]].forEach(([mx, mz]) => mbP.push({ g: ball(0.095, 6, 4), c: 0xffffff, p: [mx, 1.76, mz] }));
    } else if (mailbox === "rocket") {
      mbP.push(
        { g: cyl(0.42, 0.42, 0.14, 10), c: IRON, p: [0, 1.15, 0] },
        { g: cyl(0.4, 0.4, 0.68, 12), c: 0x6336e6, c2: 0x916aff, p: [0, 1.46, 0] },
        { g: cone(0.42, 0.56, 12), c: 0xd93a48, c2: 0xff6e7a, p: [0, 2.08, 0] }
      );
      for (let i = 0; i < 3; i++) {
        const a = i * (Math.PI * 2 / 3);
        mbP.push({ g: box(0.1, 0.34, 0.24), c: 0xffcf4a, p: [Math.sin(a) * 0.42, 1.24, Math.cos(a) * 0.42], r: [0, a, 0] });
      }
      L.push({ g: ball(0.12, 7, 5), c: 0x94eeff, p: [HOME_MAILBOX_POS[0], 1.54, HOME_MAILBOX_POS[2] + 0.36] });
    } else {
      mbP.push(
        { g: box(0.46, 0.42, 0.72), c: 0x2f75c4, c2: 0x5ca8f5, p: [0, 1.33, 0] },
        snowPart(ball(0.32, 7, 5), [0, 1.54, 0], [0.88, 0.42, 1.25]),
        { g: box(0.05, 0.32, 0.1), c: 0xd93a48, p: [0.25, 1.44, 0.12] }
      );
    }
    pushTransformed(P, mbP, HOME_MAILBOX_POS[0], HOME_MAILBOX_POS[1], HOME_MAILBOX_POS[2], 0);

    // 5 interactive yard & porch spots
    s.inflatables = [];
    HOME_SPOTS.forEach((spot, idx) => {
      const itemId = getSpotItemId(porch, spot.id);
      if (!itemId || itemId === "none" || (s.front && !spot.porch)) return;
      const isInf = itemId.indexOf("inf_") === 0;
      if (isInf) {
        const grp = buildInflatableGroup(itemId);
        const sc = spot.porch ? 0.74 : 1.0;
        grp.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);
        grp.rotation.y = spot.ry || 0;
        grp.scale.setScalar(sc);
        s.porchExtras.add(grp);
        s.inflatables.push({
          grp, baseScale: sc, ph: idx * 1.4,
          wx: HOME.x + spot.pos[0], wz: HOME.z + spot.pos[2]
        });
      } else {
        const built = buildYardPropParts(itemId), size = spot.porch ? 0.84 : 1;
        pushTransformed(P, built.P, spot.pos[0], spot.pos[1], spot.pos[2], spot.ry, size);
        pushTransformed(L, built.L, spot.pos[0], spot.pos[1], spot.pos[2], spot.ry, size);
      }
    });

    return { P, L };
  }
  function clearGroupChildren(g) {
    if (!g) return;
    g.children.slice().forEach((c) => E.dispose(c));
  }
  function buildPorch(s, player) {
    if (!s || !s.porchAnchor) return;
    if (player) s.player = player;
    const p = s.player || (SD.save && SD.save.player);
    const raw = (p && p.porch) || {};
    const porch = SD.save && typeof SD.save.normPorch === "function" ? SD.save.normPorch(raw) : raw;
    if (s.door) {
      clearGroupChildren(s.door);
      s.door.add(E.mesh(E.merge(buildPorchDoorParts(porch)), VM()));
    }
    if (s.porchExtras) {
      clearGroupChildren(s.porchExtras);
      s.icicleDrops = null;
      const ex = buildPorchExtrasParts(porch, s);
      if (ex.P.length) s.porchExtras.add(E.mesh(E.merge(ex.P), VM()));
      if (ex.L.length) s.porchExtras.add(E.mesh(E.merge(ex.L), GLOW()));
      const ic = buildHouseIcicles(porch.icicles || "none");
      if (ic) {
        s.porchExtras.add(ic.mesh);
        s.icicleDrops = ic.drops;
      }
    }
  }
  /** Rebuild custom Home porch & yard accents inside Town.porchAnchor (and claimed neighborhood lot cabin when mounted). */
  Town.refreshPorch = function (player) {
    if (st || front) buildPorch(st || front, player);
    if (st && st.nbhd && st.nbhd.myLot != null) refreshMineNeighborhoodCabin(st, player);
  };
  /** The child's own door, wreath, lights, mat and porch for the house in the dress-up view (hub.js). null = that view is over. */
  let front = null;
  Town.homeFront = function (player) {
    front = null; if (!player) return null;
    const g = new T3.Group(), door = new T3.Group(), extras = new T3.Group();
    door.position.set(-0.75, 0, 2.66); g.add(door); g.add(extras);
    front = { front: true, porchAnchor: g, door, porchExtras: extras, player };
    buildPorch(front, player);
    return g;
  };

  /* ---------------- Portal Badge Textures + Status Sync ---------------- */
  let badgePlayTex = null, badgeLockTex = null;
  function makeBadgeTex(bgTop, bgBot, border, label, txtCol, txtStroke) {
    const t = E.canvasTex(256, 96, (g) => {
      g.clearRect(0, 0, 256, 96);
      const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
      rr(8, 13, 240, 72, 36); g.fillStyle = "rgba(18,28,54,.42)"; g.fill();
      rr(8, 7, 240, 72, 36);
      const gr = g.createLinearGradient(0, 7, 0, 79); gr.addColorStop(0, bgTop); gr.addColorStop(1, bgBot);
      g.fillStyle = gr; g.fill();
      g.lineWidth = 5; g.strokeStyle = border; g.stroke();
      rr(13, 12, 230, 62, 31); g.lineWidth = 2; g.strokeStyle = "rgba(255,255,255,.6)"; g.stroke();
      g.font = '700 34px "Fredoka", "Andika", "Segoe UI Emoji", sans-serif';
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.lineWidth = 5; g.strokeStyle = txtStroke || "rgba(22,32,60,.85)"; g.strokeText(label, 128, 44, 210);
      g.fillStyle = txtCol; g.fillText(label, 128, 44, 210);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false;
    t.userData = { shared: true };
    return t;
  }
  function getBadgePlayTex() {
    if (!badgePlayTex) badgePlayTex = makeBadgeTex("#fffbe6", "#ffd65c", "#1d2b4f", "✨ PLAY!", "#1d2b4f", "rgba(255,252,236,.95)");
    return badgePlayTex;
  }
  function getBadgeLockTex() {
    if (!badgeLockTex) badgeLockTex = makeBadgeTex("#5b6782", "#353f56", "#b8c5db", "🔒 Locked", "#eef4fc", "rgba(22,32,60,.85)");
    return badgeLockTex;
  }
  const portalColA = new T3.Color(), portalColB = new T3.Color(0xffd23f), SLATE_ICE = new T3.Color(0x9eb0c8), SLATE_NAVY = new T3.Color(0x3e4c68), RING_NIGHT = new T3.Color(0xfff0c4);
  function refreshPortals(s) {
    if (!s || !s.pins) return;
    const playsMap = (s.player && s.player.stats && s.player.stats.plays) || {};
    const archNodes = (STATIC && STATIC.archNodes) || {};
    s.pins.forEach((pn) => {
      const pl = PLACES[pn.id];
      const unlocked = pl.shop || !SD.save || !SD.save.ownsGame || SD.save.ownsGame(pn.id, s.player);
      const plays = playsMap[pn.id] || 0;
      const state = !unlocked ? "locked" : (!pl.shop && plays === 0) ? "unplayed" : "played";
      pn.state = state;
      const arch = archNodes[pn.id];
      if (pn.lockBorder) pn.lockBorder.visible = state === "locked";
      if (pn.id === "skating" && STATIC && STATIC.skatingIce && STATIC.skatingIce.userData.iceMat) {
        STATIC.skatingIce.material = state === "locked" ? STATIC.skatingIce.userData.iceMatLocked : STATIC.skatingIce.userData.iceMat;
      }
      if (pn.id === "fishing" && STATIC && STATIC.fishingIce && STATIC.fishingIce.userData.iceMat) {
        STATIC.fishingIce.material = state === "locked" ? STATIC.fishingIce.userData.iceMatLocked : STATIC.fishingIce.userData.iceMat;
      }
      if (state === "locked") {
        pn.col.copy(SLATE_NAVY);
        pn.ringMat.opacity = 0.62;
        pn.ring.scale.setScalar(1.0);
        if (arch) {
          arch.trimMat.color.copy(SLATE_NAVY);
          arch.trimMat.opacity = 0.88;
          arch.lightMat.color.copy(SLATE_ICE);
          arch.lightMat.opacity = 0.25;
        }
        pn.badgeMat.map = getBadgeLockTex();
        pn.badgeMat.opacity = 0.92;
        pn.badgeMat.needsUpdate = true;
        pn.badge.visible = true;
        pn.badge.scale.set(2.3, 0.86, 1);
      } else if (state === "unplayed") {
        portalColA.setHex(ACCENT[pn.id] || 0xffb422).lerp(portalColB, 0.45);
        pn.col.copy(portalColA);
        pn.ringMat.opacity = 0.88;
        if (arch) {
          arch.trimMat.color.setHex(ACCENT[pn.id] || 0xffb422).lerp(portalColB, 0.22);
          arch.trimMat.opacity = 1.0;
          arch.lightMat.color.setHex(0xffffff);
          arch.lightMat.opacity = 1.0;
        }
        pn.badgeMat.map = getBadgePlayTex();
        pn.badgeMat.opacity = 1.0;
        pn.badgeMat.needsUpdate = true;
        pn.badge.visible = true;
      } else {
        pn.col.setHex(ACCENT[pn.id] || 0xffb422);
        pn.ringMat.opacity = 0.72;
        if (arch) {
          arch.trimMat.color.setHex(ACCENT[pn.id] || 0xffb422);
          arch.trimMat.opacity = 1.0;
          arch.lightMat.color.setHex(0xffffff);
          arch.lightMat.opacity = 0.92;
        }
        pn.badge.visible = false;
      }
    });
  }
  Town.refreshPortals = function (player) {
    if (!st) return;
    if (player) st.player = player;
    refreshPortals(st);
  };

  /* ---------------- Enter / Exit ---------------- */
  let origStep = null;
  Town.enter = function (kid, opts) {
    opts = opts || {}; Town.exit();
    E.clearWorld(); if (E.env) E.env({ fogNear: 45, fogFar: FOG_FAR }); else E.setFog(null, 45, FOG_FAR); E.camSpeed = 3;
    const tod = SD.save && SD.save.settings && SD.save.settings.timeOfDay;
    if (!tod || tod === "cycle") { if (E.cycleTimeOfDay) E.cycleTimeOfDay(true); }
    else { if (E.cycleTimeOfDay) E.cycleTimeOfDay(false); if (E.env) E.env(tod); }
    kid.poseHook = null; kid.shivering = false; kid.airY = 0; kid.airVy = 0; kid.landSquash = 0;
    if (!STATIC) {
      STATIC = buildStatic();
      STATIC.root.traverse((o) => { if (o.material && o.material.map) o.material.map.userData = { shared: true }; });   // kept for the whole visit, also while the kid plays somewhere else
    }
    const W = E.world, dyn = new T3.Group(), player = opts.player || SD.save.player, mem = memo(player);
    W.add(STATIC.root); W.add(dyn); STATIC.root.updateMatrixWorld("now");
    if (document.fonts) document.fonts.ready.then(() => STATIC.signs.forEach((b) => b.userData.redraw && b.userData.redraw()));

    // clean porchAnchor group ready for Wave 2 custom porch decorations + 5 interactive spots
    const porchAnchor = new T3.Group();
    porchAnchor.name = "porchAnchor";
    porchAnchor.position.set(HOME.x, 0, HOME.z);
    porchAnchor.userData.slots = {
      wreath: [0, 1.85, 2.7], mat: [0, 0.31, 3.65], lantern: [1.3, 2.5, 2.8],
      mailbox: HOME_MAILBOX_POS.slice(), lights: [0, 4.4, 5.8],
      porchLeft: HOME_SPOTS[0].pos.slice(), porchRight: HOME_SPOTS[1].pos.slice(),
      lawnLeft: HOME_SPOTS[2].pos.slice(), lawnCenter: HOME_SPOTS[3].pos.slice(), lawnRight: HOME_SPOTS[4].pos.slice()
    };
    dyn.add(porchAnchor);

    const s = st = {
      kid, opts, player, mem, dyn, porchAnchor, door: null, porchExtras: null, pet: null, ringMat: null, goRes: null, path: null, onArrive: null, watch: {}, replanned: false, steer: false, press: null,
      yaw: 0, yawGoal: null, camS: 1, camOff: 0, camMode: camModePref, gOff: 0, gSc: 1, clearT: 9, side: 1, hintWait: 0, cardDrop: 1.2, hudT: 0, hudB: 96, dockT: 0, camRate: 4,
      lookUp: false, lookUpK: 0, camPitch: 0, inflatables: [], icicleDrops: null, spotRings: [], spotGroup: null, spotArmed: {}, lastInfHum: 0, creekJumpGoal: null,
      cine: null, token: {}, card: null, armed: {}, t: 0, lastX: 0, lastZ: 0, stepD: 0, foot: 0, idleT: 0, breathT: 1.4, hintT: 0, lodT: 0, cullT: 0, cardK: 0,
      jumpY: 0, jumpVy: 0, groundY: 0, coyote: 0, jumpBuf: 0, landSquash: 0, grounded: true, rampCd: 0,
      santa: null, gifts: [], giftRig: null, flySeed: 0, asking: null, santaWait: null, outside: 0, doorTell: 0, giftHold: 0, sayNext: null, askEnd: null, sled: null, warm: 0, warmT: 0, lookAuto: 0, giftSparkT: 0, mapGiftsOld: false,
      busy: false, intro: false, tour: false, walked: false, fakeT: null, snowAngel: null, squall: null, surface: "snow", lastFire: 0, lastJingle: 0, lastJinglePat: null,
      liveEvents: { aurora: null, treeLighting: null, fireworks: null, lanternWalk: null }, fwPts: null, fwV: null, fwI: 0, fallbackAurora: null, lanternAnchorsAdded: false,
      live() { return st === s && !s.cine && !s.busy && $("townMap").hidden; }
    };
    const lub = $("lookUpBtn");
    if (lub) lub.textContent = theme().sky + " Look Up!";
    if (lub && !lub._lookUpBound) {
      lub._lookUpBound = true;
      lub.onclick = () => {
        if (!st || !st.live() || !st.santa) return;
        A.sfx.tap && A.sfx.tap();
        toggleLookUp();
      };
    }

    // surface-aware footsteps (hooks kid.js step(0|1) cleanly without double-playing)
    if (A.sfx && typeof A.sfx.step === "function") {
      origStep = A.sfx.step;
      A.sfx.step = function (arg) {
        if (st && typeof arg === "number") return origStep(st.surface || "snow", arg);
        return origStep.apply(A.sfx, arguments);
      };
    }
    kid.onEmote = (name) => {
      if (st !== s) return;
      if (name === "snowangel") {
        stop(s); s.steer = false; s.press = null; keys.u = keys.d = keys.l = keys.r = false;
        placeSnowAngel(s, kid.root.position.x, kid.root.position.z, kid.facing, s.dyn, kid);
      }
      if (s.pet && s.pet.species !== "none") s.pet.react(name, true);
    };

    const kidSpeed = kid.speed; s.kidSpeed = kidSpeed; kid.speed = WALK; s.ride = "boots"; s.rideMul = 1;
    const initRide = (SD.save && SD.save.rideOf) ? SD.save.rideOf(player) : (player && player.equip && player.equip.ride) || "boots";
    applyRide(s, initRide);

    // home front door hinge + custom porch decorations inside porchAnchor
    const hx = HOME.x, hz = HOME.z + 2.5;
    /* the cottage wall has a flat cream panel at local z 2.60 where the door goes: the warm hallway and the leaf stand in front of it */
    const way = E.mesh(new T3.PlaneGeometry(1.5, 2.66), new T3.MeshBasicMaterial({ color: 0xffd58a }), hx, 1.65, hz + 0.106); dyn.add(way);
    const hinge = new T3.Group(); hinge.position.set(-0.75, 0, 2.66); porchAnchor.add(hinge);
    const porchExtras = new T3.Group(); porchExtras.name = "porchExtras"; porchAnchor.add(porchExtras);
    s.door = hinge; s.doorGoal = 0; s.porchExtras = porchExtras;
    buildPorch(s, player);

    // 5 subtle glowing interactive spot rings for Maya's porch & front lawn
    const spotGroup = new T3.Group();
    spotGroup.name = "yardSpotRings";
    const spotRingGeo = E.geo("town.yardSpotRing", () => new T3.PlaneGeometry(1.36, 1.36));
    HOME_SPOTS.forEach((spot, idx) => {
      const mat = new T3.MeshBasicMaterial({ color: 0x3f9df0, map: ringTex(), transparent: true, opacity: 0.6, depthWrite: false });
      const ring = new T3.Mesh(spotRingGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(spot.pos[0], spot.pos[1] + 0.038, spot.pos[2]);
      ring.renderOrder = 2;
      spotGroup.add(ring);
      s.spotRings.push({ spot, ring, mat, ph: idx * 1.1 });
      s.spotArmed[spot.id] = true;
    });
    spotGroup.visible = false;
    porchAnchor.add(spotGroup);
    s.spotGroup = spotGroup;

    // per-portal entrance rings + hovering status badges + map pins
    const ringGeo = E.geo("town.ring", () => new T3.PlaneGeometry(4.24, 4.24));
    const lockBorderGeo = E.geo("town.lockRing", () => new T3.RingGeometry(2.12, 2.34, 40));
    const lockBorderMat = new T3.MeshBasicMaterial({ color: 0x24304a, transparent: true, opacity: 0.78, depthWrite: false });
    s.pins = [];
    s.pinBox = document.createElement("div"); s.pinBox.className = "town-pins"; document.body.appendChild(s.pinBox);
    ENT_IDS.forEach((id) => {
      const pl = PLACES[id];
      const ringMat = new T3.MeshBasicMaterial({ color: ACCENT[id] || 0xffb422, map: ringTex(), transparent: true, opacity: 0.8, depthWrite: false, premultipliedAlpha: true });
      ringMat.onBeforeCompile = ringGlow;
      if (!s.ringMat) s.ringMat = ringMat;
      const r = E.mesh(ringGeo, ringMat, pl.ent[0], 0.05, pl.ent[1]);
      r.rotation.x = -Math.PI / 2; r.renderOrder = 2; dyn.add(r);
      const lockBorder = E.mesh(lockBorderGeo, lockBorderMat, pl.ent[0], 0.052, pl.ent[1]);
      lockBorder.rotation.x = -Math.PI / 2; lockBorder.renderOrder = 2; lockBorder.visible = false; dyn.add(lockBorder);
      const badgeMat = new T3.SpriteMaterial({ map: getBadgePlayTex(), transparent: true, depthWrite: false });
      const badge = new T3.Sprite(badgeMat);
      const baseY = pl.id === "cocoa" ? 5.35 : pl.arch ? 3.65 : 4.65;
      badge.position.set(pl.ent[0], baseY, pl.ent[1]);
      badge.scale.set(2.45, 0.92, 1);
      badge.renderOrder = 5;
      dyn.add(badge);
      const el = document.createElement("button"); el.className = "town-pin"; el.type = "button"; el.setAttribute("aria-label", "Go to " + pl.name); el.style.setProperty("--pc", U.hex(ACCENT[id]));
      el.innerHTML = '<span class="tp-ar" aria-hidden="true"></span><span class="tp-ic" aria-hidden="true">' + pl.icon + "</span>";
      el.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); if (st === s && s.live() && !s.intro) { A.sfx.tap(); Town.goTo(id); } });
      s.pinBox.appendChild(el);
      s.pins.push({ id, ring: r, ringMat, col: new T3.Color(), lockBorder, badge, badgeMat, baseY, state: "played", el, ar: el.firstChild, ph: s.pins.length * 1.3, o: 0 }); s.armed[id] = true;
    });
    refreshPortals(s);

    // tap marker, hint arrow, footprints, snow puffs, and glowing ride trail flecks
    s.mark = E.mesh(E.geo("town.mark", () => new T3.RingGeometry(0.42, 0.62, 28)), new T3.MeshBasicMaterial({ color: 0x3f8fe0, transparent: true, opacity: 0, depthWrite: false }), 0, 0.06, 0); s.mark.rotation.x = -Math.PI / 2; s.mark.renderOrder = 2; dyn.add(s.mark);
    const arrow = new T3.Shape(); [[0, 0.75], [0.5, 0.1], [0.2, 0.1], [0.2, -0.55], [-0.2, -0.55], [-0.2, 0.1], [-0.5, 0.1]].forEach(([a, b], i) => (i ? arrow.lineTo(a, b) : arrow.moveTo(a, b)));
    s.hint = E.mesh(E.geo("town.arrow", () => new T3.ShapeGeometry(arrow)), new T3.MeshBasicMaterial({ color: 0xffb422, transparent: true, opacity: 0, depthWrite: false }), 0, 0.07, 0); s.hint.rotation.order = "YXZ"; s.hint.rotation.x = -Math.PI / 2; s.hint.renderOrder = 2; s.hint.visible = false; dyn.add(s.hint);
    s.rideShadow = E.blobShadow(1.0);
    s.rideShadow.material = s.rideShadow.material.clone();
    s.rideShadow.material.transparent = true;
    s.rideShadow.material.opacity = 0.72;
    s.rideShadow.material.userData = { shared: false };
    s.rideShadow.renderOrder = 2; s.rideShadow.visible = false; dyn.add(s.rideShadow);
    const NF = 128; s.feet = new T3.InstancedMesh(E.geo("town.foot7", () => new T3.CircleGeometry(0.5, 7)), new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false }), NF);
    s.feet.frustumCulled = false; s.feet.renderOrder = 1; s.footAge = new Float32Array(NF).fill(99); s.footPos = [];
    const baseFootCol = new T3.Color(0x8fa9d2);
    for (let i = 0; i < NF; i++) { s.footPos.push([0, 0, 0, 0, 0.045]); s.feet.setMatrixAt(i, M4.makeScale(0, 0, 0)); s.feet.setColorAt(i, baseFootCol); }
    if (s.feet.instanceColor) s.feet.instanceColor.needsUpdate = true;
    dyn.add(s.feet);
    const NP = 84, pp = new Float32Array(NP * 3), pa = new Float32Array(NP * 2), pg = new T3.BufferGeometry(); pg.setAttribute("position", new T3.BufferAttribute(pp, 3)); pg.setAttribute("sa", new T3.BufferAttribute(pa, 2));
    s.puffs = new T3.Points(pg, new T3.ShaderMaterial({ uniforms: { uScale: E.uPointScale }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uScale; attribute vec2 sa; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = sa.x * uScale / max(0.1, -mv.z); vA = sa.y; }",
      fragmentShader: "varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(vec3(0.78, 0.87, 0.98), vec3(1.0), smoothstep(0.9, 0.2, r)), smoothstep(1.0, 0.55, r) * vA); }" }));
    s.puffs.frustumCulled = false; s.puffs.renderOrder = 4; s.puffV = []; for (let i = 0; i < NP; i++) s.puffV.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.3, grav: 2.2, alpha: 0.85 }); s.puffI = 0; dyn.add(s.puffs);
    const NT = 112, tp = new Float32Array(NT * 3), ta = new Float32Array(NT * 2), tc = new Float32Array(NT * 3), tg = new T3.BufferGeometry();
    tg.setAttribute("position", new T3.BufferAttribute(tp, 3)); tg.setAttribute("sa", new T3.BufferAttribute(ta, 2)); tg.setAttribute("col", new T3.BufferAttribute(tc, 3));
    s.trailPts = new T3.Points(tg, new T3.ShaderMaterial({ uniforms: { uScale: E.uPointScale }, transparent: true, depthWrite: false, blending: T3.NormalBlending,
      vertexShader: "uniform float uScale; attribute vec2 sa; attribute vec3 col; varying float vA; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = sa.x * uScale / max(0.1, -mv.z); vA = sa.y; vC = col; }",
      fragmentShader: "varying float vA; varying vec3 vC; void main(){ vec2 d = abs(gl_PointCoord - 0.5) * 2.0; float r = length(d); float star = max(0.0, 1.0 - (d.x + d.y) * 1.35 - min(d.x, d.y) * 3.8); float glow = smoothstep(1.0, 0.08, r); gl_FragColor = vec4(mix(vC, vec3(1.0), star * 0.42), clamp(glow * 0.92 + star * 0.85, 0.0, 1.0) * vA); }" }));
    s.trailPts.frustumCulled = false; s.trailPts.renderOrder = 5; s.trailPts.visible = false;
    s.trailV = []; for (let i = 0; i < NT; i++) s.trailV.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.25 }); s.trailI = 0; dyn.add(s.trailPts);
    if (typeof S.birds === "function") {
      const birds = S.birds(3); birds.position.set(-16, 12, -56); if (E.reduceMotion) birds.visible = false; dyn.add(birds);
      if (!E.reduceMotion) { const sqBirds = S.birds(3); sqBirds.position.set(SQUARE.x, 15, SQUARE.z - 8); dyn.add(sqBirds); }
    }

    // Lodge shopkeeper NPC + parked snowmobile
    try {
      const K = new SD.Kid.Kid(SD.Kid.normLook({ type: "boy", skin: 2, hair: 2, hairStyle: "curly", jacket: 4, jacketStyle: "vest", pants: 6, boots: 1, hat: "beanie", scarf: "striped", mouth: "smile" }), { parent: dyn, lod: 1 });
      K.place(KEEPER.x, KEEPER.z, KEEPER.f); s.keeper = { kid: K, t: 1.5 };
    } catch (e) { console.error(e); }
    if (SD.Rides && SD.Rides.build) try {
      const b = SD.Rides.build("snowmobile");
      if (b && b.root) { const g = new T3.Group(); b.root.forEach((m) => g.add(m)); g.position.set(PARK.x, 0, PARK.z); g.rotation.y = PARK.ry; dyn.add(g); s.parked = g; }
    } catch (e) { console.error(e); }

    // secrets and interactives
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
    s.liveUpd = typeof E.onLiveUpdate === "function" ? E.onLiveUpdate((dt, t) => updateRemotes(s, dt, t)) : null;
    E.pointerHandler = (e) => pointer(s, e);
    hud(true); refreshMap(s); Town.refreshEmotes(player); refreshRides(s);

    if (Town.needsTour(player) || (Town.tour && Town.tour.asked && Town.tour.id === player.id)) startTour(s); else Town.tour = null;
    const at = opts.at && PLACES[opts.at] ? PLACES[opts.at] : null, test = window.SD_TOWN_TEST || {};
    if (at && at.id !== "home") {
      const back = Math.atan2(-at.dir[0], -at.dir[1]); kid.place(at.ent[0] - at.dir[0] * 2.4, at.ent[1] - at.dir[1] * 2.4, back + 0.5); s.yaw = back + (at.out || 0.85);   // out: where the sign would stand between the child and the camera
      s.armed[at.id] = false; if (opts.at === "lodge") s.armed.rideshop = false;
      snapCam(s);
      mem.seen[at.id] = true; remember(player);
    } else if (opts.intro === false || test.noIntro || at) {
      kid.place(PLACES.home.ent[0], PLACES.home.ent[1], SPAWN_YAW); s.yaw = SPAWN_YAW; snapCam(s);
    } else intro(s);
    s.groundY = groundHeight(kid.root.position.x, kid.root.position.z);
    s.lastX = kid.root.position.x; s.lastZ = kid.root.position.z;
    syncPet(s, player, false);
  };

  Town.exit = function () {
    const s = st; if (!s) return;
    if (Town.tour) Town.tour.leave();
    if (origStep && A.sfx) { A.sfx.step = origStep; origStep = null; }
    if (s.squall) endSquall(s, true);
    clearSantaAndGifts(s);
    if (E.cycleTimeOfDay) E.cycleTimeOfDay(false);
    if (E.setWeather) E.setWeather("normal");
    if (A.ambient) { A.ambient("wind", 0); A.ambient("fireplace", 0); }
    if (A.inflatableHum) A.inflatableHum(0);
    if (A.porchJingle) A.porchJingle(null);
    const lub = $("lookUpBtn"); if (lub) lub.hidden = true;
    s.kid.onEmote = null;
    if (s.pet) { try { s.pet.dispose(); } catch (e) { console.error(e); } s.pet = null; }
    st = null; s.token = null; s.snowAngel = null; s.porchAnchor = null; s.door = null; s.porchExtras = null; s.trailPts = null;
    E.offUpdate(s.upd); if (s.liveUpd && typeof E.offLiveUpdate === "function") E.offLiveUpdate(s.liveUpd); E.pointerHandler = null;
    if (s.kid) {
      s.kid.speed = s.kidSpeed; s.kid.goal = null; s.kid.root.position.y = 0; s.kid.shivering = false;
      s.kid.airY = 0; s.kid.airVy = 0; s.kid.landSquash = 0;
      if (s.kid.body) s.kid.body.visible = true;
    }
    if (typeof s.kid.setRide === "function") { try { s.kid.setRide(null); } catch (e) { console.error(e); } }
    if (A.rideAudio) A.rideAudio(null, 0); else if (A.rideHum) A.rideHum(0);
    if (s.fakeT) clearInterval(s.fakeT);
    remotes.forEach((r) => unmountRemote(r));
    dropCapKit(s);
    if (STATIC && STATIC.lightPoolMat) {
      STATIC.lightPoolMat.color.setHex(0xffffff);
    }
    s.liveEvents = null; s.fwPts = null; s.fwV = null; s.fallbackAurora = null;
    if (s.porchAudio) { try { s.porchAudio.dispose(); } catch (e) { SD.Diag.caught("porch audio", e); } s.porchAudio = null; }
    s.teacherMod = null;
    if (STATIC.root.parent) STATIC.root.parent.remove(STATIC.root);
    if (s.keeper) { try { s.keeper.kid.dispose(); } catch (e) { console.error(e); } s.keeper = null; }
    if (STATIC.fades) STATIC.fades.forEach((f) => { f.o = f.shown = 1; f.mats.forEach((m) => { m.opacity = 1; m.transparent = false; }); });
    if (s.pins) s.pins.forEach((pn) => { if (pn.badgeMat) pn.badgeMat.map = null; });
    if (s.dyn.parent) E.dispose(s.dyn);
    if (s.pinBox && s.pinBox.parentNode) s.pinBox.parentNode.removeChild(s.pinBox);
    hideCard(); $("townMap").hidden = true; $("emoteWheel").hidden = true;
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    hud(false);
  };
  function hud(on) { const d = $("dock"); if (d) d.hidden = !on; }
  const RIDE_UI = {
    boots: { icon: "🥾", label: "Walk" },
    skates: { icon: "⛸️", label: "Skates" },
    skis: { icon: "🎿", label: "Skis" },
    snowboard: { icon: "🏂", label: "Board" },
    snowmobile: { icon: "🏍️", label: "Mobile" },
    reindeer: { icon: "🦌", label: "Reindeer" }
  };
  function ownsRideFor(s, id) {
    if (!id || id === "boots") return true;
    const p = (s && s.player) || (SD.save && SD.save.player);
    if (SD.save && typeof SD.save.ownsRide === "function") return SD.save.ownsRide(id, p);
    return !!(p && Array.isArray(p.owned) && p.owned.includes("ride:" + id));
  }
  function refreshRides(s) {
    if (!s) s = st;
    if (!s) return;
    const btn = $("rideBtn"), wheel = $("rideWheel");
    const curId = s.ride || "boots";
    const curMeta = RIDE_UI[curId] || { icon: "🥾", label: U.cap(curId) };
    if (btn) {
      btn.innerHTML = '<span class="tb-ic" aria-hidden="true">' + curMeta.icon + "</span>" + U.esc(curMeta.label);
      btn.setAttribute("aria-label", "Ride: " + curMeta.label);
    }
    if (!wheel) return;
    wheel.innerHTML = "";
    const catalog = (SD.Rides && Array.isArray(SD.Rides.LIST) && SD.Rides.LIST.length)
      ? SD.Rides.LIST
      : [{ id: "boots", name: "Boots", icon: "🥾" }];
    const owned = catalog.filter((r) => ownsRideFor(s, r.id));
    owned.forEach((r) => {
      const meta = RIDE_UI[r.id] || { icon: r.icon || "🥾", label: r.name || U.cap(r.id) };
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ride-opt";
      b.dataset.ride = r.id;
      b.setAttribute("aria-pressed", r.id === curId ? "true" : "false");
      b.innerHTML = '<span aria-hidden="true">' + meta.icon + "</span>" + U.esc(meta.label);
      b.onclick = () => {
        if (!st || st.busy) return;
        A.sfx.tap();
        Town.setRide(r.id);
      };
      wheel.appendChild(b);
    });
    if (owned.length <= 1) {
      const shop = document.createElement("button");
      shop.type = "button";
      shop.className = "ride-opt ride-shop-hint";
      shop.innerHTML = '<span aria-hidden="true">🏔️</span>Get rides at Winter Lodge!';
      shop.onclick = () => {
        A.sfx.tap();
        wheel.hidden = true;
        Town.goTo("rideshop");
      };
      wheel.appendChild(shop);
    }
  }
  function applyRide(s, id) {
    id = id && id !== "boots" ? id : "boots";
    const R = SD.Rides, mul = R && R.speed ? +R.speed(id) || 1 : 1;
    s.ride = id; s.rideMul = U.clamp(mul, 0.5, 5.0); s.kid.speed = WALK * s.rideMul; s.rideCam = RIDE_CAM[id] || 0; if (s.rideK == null) s.rideK = s.rideCam;
    if (id === "boots") s.kid.poseHook = null;
    if (typeof s.kid.setRide === "function") {
      try {
        const rideId = id === "boots" ? null : id;
        const paint = s.player && s.player.equip && s.player.equip.sledPaint;
        if (rideId === "snowmobile" && s.kid.ride === "snowmobile") s.kid.setRide(null);
        s.kid.setRide(rideId, { paint });
      } catch (e) { console.error(e); }
    }
    if (id === "boots") { if (A.rideAudio) A.rideAudio(null, 0); else if (A.rideHum) A.rideHum(0); }
    else if (id !== "snowmobile" && !A.rideAudio && A.rideHum) A.rideHum(0);
    if (s && s.player && (id === "skis" || id === "snowboard") && SD.Ach && SD.Ach.track) {
      try { SD.Ach.track("ride", { id }); } catch (e) {}
    }
    refreshRides(s);
  }
  Town.refreshRides = function (player) {
    if (st && player) st.player = player;
    if (st) refreshRides(st);
  };
  Town.setRide = function (rideId, quiet) {
    const s = st; if (!s) return false;
    const id = !rideId || rideId === "boots" ? "boots" : String(rideId);
    if (id !== "boots" && (!SD.Rides || !SD.Rides.get || !SD.Rides.get(id))) return false;
    if (!ownsRideFor(s, id)) return false;
    if (SD.save && typeof SD.save.equipRide === "function") SD.save.equipRide(id, s.player);
    if (s.player) {
      s.player.equip = s.player.equip || {};
      if (id === "boots") delete s.player.equip.ride;
      else s.player.equip.ride = id;
    }
    applyRide(s, id);
    if (!quiet) {
      const kp = s.kid.root.position;
      burst(s, kp.x, 0.35, kp.z, 12);
      if (A.sfx.pop) A.sfx.pop();
      if (A.sfx.whoosh) A.sfx.whoosh();
    }
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    return true;
  };

  /* ---------------- The front-door scene ---------------- */
  async function intro(s) {
    const kid = s.kid, tk = s.token, ok = () => st === s && s.token === tk && s.intro, w = (sec) => E.wait(sec);
    s.intro = true; s.busy = true;
    kid.place(HOME.x, HOME.z + 1.3, 0); kid.root.position.y = 0.3;
    s.cine = { p: [-4.6, 3.0, HOME.z + 13.8], l: [0.4, 2.0, HOME.z + 2.5] }; snapCam(s);
    await w(0.7); if (!ok()) return;
    s.doorGoal = -1.95; A.sfx.pop && A.sfx.pop();
    await w(0.7); if (!ok()) return;
    await walkLine(s, HOME.x, HOME.z + 5.1); if (!ok()) return;
    kid.react("wave"); if (s.player) A.say("Good morning! It's a snow day!");
    s.cine = { p: [-6.8, 3.8, HOME.z + 12.6], l: [0, 1.8, HOME.z + 3.2], follow: true }; s.camRate = 1.1;
    await w(1.4); if (!ok()) return;
    await walkLine(s, PLACES.home.ent[0], PLACES.home.ent[1]); if (!ok()) return;
    s.doorGoal = 0; s.yaw = SPAWN_YAW; s.camRate = 1.0; kid.faceTo(SPAWN_YAW);
    endIntro(s);
  }
  function endIntro(s) {
    if (!s.intro) return; s.intro = false; s.busy = false; s.cine = null; s.doorGoal = 0;
    s.hintWait = 0.001;
  }
  function skipIntro() {
    const s = st; if (!s || !s.intro) return;
    s.intro = false; s.busy = false; s.cine = null; s.doorGoal = 0; s.path = null; s.onArrive = null;
    s.kid.place(PLACES.home.ent[0], PLACES.home.ent[1], SPAWN_YAW); s.yaw = SPAWN_YAW; s.camRate = 4; snapCam(s);
    placePetNearKid(s);
    walkTip(s);
  }
  const walkTip = (s) => { if (!s.tour) SD.UI.banner("Tap the snow to walk!", 7000, true); };   // the tour says it its own way
  function walkLine(s, x, z) { return new Promise((r) => { s.path = [{ x, z }]; s.onArrive = r; s.kid.goal = null; }); }

  /* ---------------- Walking ---------------- */
  function hideMark(s) {
    if (!s) return;
    s.markT = 0;
    if (s.mark) { s.mark.visible = false; s.mark.material.opacity = 0; }
  }
  function hideHint(s) {
    if (s && s.hint) { s.hint.visible = false; s.hint.material.opacity = 0; }
  }
  function walkTo(s, x, z, onArrive, showMark) {
    const p = s.kid.root.position;
    if (s.goRes) { const r = s.goRes; s.goRes = null; r(false); }
    s.path = findPath(p.x, p.z, x, z); s.onArrive = onArrive || null; s.kid.goal = null; s.steer = false; s.replanned = false;
    const end = s.path[s.path.length - 1];
    if (showMark) { s.mark.position.set(end.x, 0.06, end.z); s.markT = 1; } else hideMark(s);
    if (!s.walked) { s.walked = true; SD.UI.banner(""); }
    return end;
  }
  function stop(s) { if (s.goRes) { const r = s.goRes; s.goRes = null; r(false); } s.path = null; s.onArrive = null; s.kid.goal = null; hideMark(s); }
  Town.goTo = function (id) {
    const s = st, pl = PLACES[id]; if (!s || !pl) return Promise.resolve(false);
    hideCard();
    return new Promise((res) => {
      const p = s.kid.root.position, path = findPath(p.x, p.z, pl.ent[0], pl.ent[1]);
      if (pathLen(p.x, p.z, path) > 54 && !s.noHop) {
        s.busy = true; stop(s); s.kid.react("hop"); burst(s, p.x, 0.8, p.z, 14); A.sfx.whoosh && A.sfx.whoosh();
        const tk = s.token;
        E.wait(0.45).then(() => {
          if (st !== s || s.token !== tk) return res(false);
          const f = Math.atan2(pl.dir[0], pl.dir[1]); s.kid.place(pl.ent[0] - pl.dir[0] * 2.6, pl.ent[1] - pl.dir[1] * 2.6, f); s.yaw = f; snapCam(s);
          placePetNearKid(s);
          burst(s, s.kid.root.position.x, 0.8, s.kid.root.position.z, 14); s.kid.react("hop"); s.busy = false; s.armed[pl.id] = true;
          walkTo(s, pl.ent[0], pl.ent[1], () => { s.goRes = null; res(true); }); s.goal = pl.id; s.goRes = res;
        });
        return;
      }
      s.armed[pl.id] = true; walkTo(s, pl.ent[0], pl.ent[1], () => { s.goRes = null; res(true); }); s.goal = pl.id; s.goRes = res;
    });
  };

  function pointer(s, e) {
    if (e.type === "down") {
      if (s.intro) { skipIntro(); return; }
      if (s.busy || s.cine) return;
      $("emoteWheel").hidden = true;
      const rw = $("rideWheel"); if (rw) rw.hidden = true;
      if (isSnowAngel(s)) { s.press = null; s.steer = false; return; }
      for (const pn of s.pins) {
        const pl = PLACES[pn.id];
        E.toScreen(pl.signPos, scr); const d2 = scr.behind ? 1e9 : Math.hypot(scr.x - e.x, scr.y - e.y);
        if (d2 < 64 && E.camera.position.distanceTo(pl.signPos) < 50) { A.sfx.tap(); Town.goTo(pn.id); return; }
      }
      for (const o of s.inter) {
        tmpV.set(o.it.pos[0], o.it.pos[1], o.it.pos[2]); E.toScreen(tmpV, scr);
        if (!scr.behind && Math.hypot(scr.x - e.x, scr.y - e.y) < 70 && E.camera.position.distanceTo(tmpV) < 40) { A.sfx.tap(); hideCard(); walkTo(s, o.it.stand[0], o.it.stand[1], () => { s.kid.faceTo(Math.atan2(o.it.pos[0] - s.kid.root.position.x, o.it.pos[2] - s.kid.root.position.z)); o.t = 1; o.it.onUse(s.kid, o, s); }); return; }
      }
      if (s.pet && s.pet.species !== "none" && s.pet.root.visible) {
        let petHit = typeof e.hit === "function" && e.hit([s.pet.root]);
        if (!petHit && typeof E.toScreen === "function") {
          tmpV.copy(s.pet.root.position); tmpV.y += 0.32;
          E.toScreen(tmpV, scr);
          if (!scr.behind && Math.hypot(scr.x - e.x, scr.y - e.y) < 54 && E.camera.position.distanceTo(s.pet.root.position) < 24) {
            petHit = true;
          }
        }
        if (petHit) {
          if (typeof s.pet.poke === "function") s.pet.poke();
          else s.pet.react("hop", true);
          if (SD.Ach && SD.Ach.track) try { SD.Ach.track("pet", { species: s.pet.species }); } catch (err) {}
          s.press = null;
          return;
        }
      }
      if (s.spotGroup && s.spotGroup.visible && s.spotRings.length) {
        for (let i = 0; i < s.spotRings.length; i++) {
          const sr = s.spotRings[i];
          tmpV.set(HOME.x + sr.spot.pos[0], sr.spot.pos[1] + 0.2, HOME.z + sr.spot.pos[2]);
          E.toScreen(tmpV, scr);
          if (!scr.behind && Math.hypot(scr.x - e.x, scr.y - e.y) < 48 && E.camera.position.distanceTo(tmpV) < 34) {
            A.sfx.tap(); hideCard();
            const wx = HOME.x + sr.spot.pos[0], wz = HOME.z + sr.spot.pos[2];
            s.spotArmed[sr.spot.id] = false;
            walkTo(s, wx, wz, () => openYardSpot(s, sr.spot));
            s.press = null;
            return;
          }
        }
      }
      if (s.gifts && s.gifts.length) {
        for (let i = 0; i < s.gifts.length; i++) {
          const gf = s.gifts[i];
          E.toScreen(gf.obj.position, scr);
          if (!scr.behind && Math.hypot(scr.x - e.x, scr.y - e.y) < 62 && E.camera.position.distanceTo(gf.obj.position) < 55) {
            A.sfx.tap(); hideCard(); walkTo(s, gf.x, gf.z); s.goal = null; s.press = null; return;
          }
        }
      }
      const g = e.ground(); if (!g) return;
      hideCard();
      if (s.gifts && s.gifts.length) {
        for (let i = 0; i < s.gifts.length; i++) {
          const gf = s.gifts[i];
          if (Math.hypot(g.x - gf.x, g.z - gf.z) < 2.2) { A.sfx.tap(); walkTo(s, gf.x, gf.z); s.goal = null; s.press = null; return; }
        }
      }
      for (const id of ENT_IDS) if (Math.hypot(g.x - PLACES[id].ent[0], g.z - PLACES[id].ent[1]) < 2.5) { A.sfx.tap(); Town.goTo(id); s.press = null; return; }
      if (Math.hypot(g.x - LODGE.x, g.z - LODGE.z) < 7.8) { A.sfx.tap(); Town.goTo("rideshop"); s.press = null; return; }
      s.hideHint = false;
      const end = walkTo(s, g.x, g.z, null, true); s.goal = null; void end;
      s.press = { x: e.x, y: e.y, x0: e.x, y0: e.y, t: 0, steer: false };
    } else if (e.type === "move") { if (isSnowAngel(s)) { s.press = null; s.steer = false; return; } if (s.press) { s.press.x = e.x; s.press.y = e.y; } }
    else if (e.type === "up") { if (s.press && s.press.steer) stop(s); s.press = null; s.steer = false; }
  }

  function burst(s, x, y, z, n, sc, al) {
    const kSc = sc == null ? 1 : sc, kAl = al == null ? 0.85 : al;
    for (let i = 0; i < n; i++) {
      const k = s.puffI = (s.puffI + 1) % s.puffV.length, v = s.puffV[k], a = Math.random() * 6.28, sp = (n > 3 ? U.rand(0.8, 2.4) : U.rand(0.2, 0.7)) * kSc;
      v.life = v.max = U.rand(0.45, 0.8); v.vx = Math.sin(a) * sp; v.vz = Math.cos(a) * sp; v.vy = U.rand(0.45, n > 3 ? 2.3 : 1.1) * kSc; v.size = (n > 3 ? U.rand(0.35, 0.6) : U.rand(0.18, 0.3)) * kSc;
      v.grav = 2.2; v.alpha = kAl;
      s.puffs.geometry.attributes.position.setXYZ(k, x + Math.sin(a) * 0.15, y, z + Math.cos(a) * 0.15);
    }
  }
  function spray(s, x, z, h, sp, n, wide) {
    const sh = Math.sin(h), ch = Math.cos(h), pa = s.puffs.geometry.attributes.position, bigVeh = wide > 0.35;
    const back = bigVeh ? 1.45 : 0.65, yBase = Math.max(0.06, ((s && s.groundY) || 0) + (bigVeh ? 0.08 : 0.12));
    for (let i = 0; i < n; i++) {
      const k = s.puffI = (s.puffI + 1) % s.puffV.length, v = s.puffV[k], sd = U.rand(-1, 1), out = sd * U.rand(0.45, 1.35), bk = U.rand(0.12, 0.32) * sp;
      v.life = v.max = U.rand(0.38, 0.72); v.vx = -sh * bk + ch * out; v.vz = -ch * bk - sh * out;
      v.vy = bigVeh ? U.rand(0.45, 1.15) : U.rand(0.9, 1.9) + sp * 0.1;
      v.size = bigVeh ? U.rand(0.18, 0.30) : U.rand(0.24, 0.42) * (wide > 0.3 ? 1.25 : 1);
      v.grav = 2.2; v.alpha = bigVeh ? 0.62 : 0.85;
      pa.setXYZ(k, x - sh * back + ch * sd * wide, yBase, z - ch * back - sh * sd * wide);
    }
  }
  function emitBreath(s) {
    const p = s.kid.root.position, f = s.kid.facing + s.kid.head.rotation.y;
    const fx = Math.sin(f), fz = Math.cos(f), pa = s.puffs.geometry.attributes.position;
    for (let i = 0; i < 2; i++) {
      const k = s.puffI = (s.puffI + 1) % s.puffV.length, v = s.puffV[k], sp = U.rand(0.42, 0.78);
      v.life = v.max = U.rand(0.7, 1.0); v.vx = fx * sp + U.rand(-0.1, 0.1); v.vz = fz * sp + U.rand(-0.1, 0.1);
      v.vy = U.rand(0.18, 0.34); v.grav = -0.24; v.alpha = 0.34; v.size = U.rand(0.2, 0.32);
      pa.setXYZ(k, p.x + fx * 0.34 + U.rand(-0.04, 0.04), p.y + 2.02 + U.rand(-0.03, 0.03), p.z + fz * 0.34 + U.rand(-0.04, 0.04));
    }
  }
  function segBox(ax, az, bx, bz, o, pad) {
    let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az, x0 = o.x - o.hw - pad, x1 = o.x + o.hw + pad, z0 = o.z - o.hd - pad, z1 = o.z + o.hd + pad;
    if (Math.abs(dx) < 1e-6) { if (ax < x0 || ax > x1) return false; } else { const a = (x0 - ax) / dx, b = (x1 - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (Math.abs(dz) < 1e-6) { if (az < z0 || az > z1) return false; } else { const a = (z0 - az) / dz, b = (z1 - az) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    return t0 <= t1;
  }
  function fadeStands(s, dt) {
    const c = E.camera.position, p = s.kid.root.position;
    STATIC.fades.forEach((f) => {
      const dc = Math.hypot(Math.max(Math.abs(c.x - f.x) - f.hw, 0), Math.max(Math.abs(c.z - f.z) - f.hd, 0));
      let want = U.clamp(0.14 + (dc - 2.4) / 3.4, 0.14, 1);
      if (want > 0.26 && Math.hypot(p.x - f.x, p.z - f.z) < 14 && segBox(c.x, c.z, p.x, p.z, f, 0.2)) want = 0.26;
      f.o += (want - f.o) * Math.min(1, dt * 7); const o = f.o > 0.985 ? 1 : f.o;
      if (o === f.shown) return; f.shown = o;
      f.mats.forEach((m) => { m.opacity = o; m.transparent = o < 1; });
    });
  }

  /* ---------------- Camera ---------------- */
  const CAM_D = 11.5, CAM_H = 5.4, FOG_FAR = 265, CULL_FAR = 115;
  function cull(s) {
    const c = E.camera.position, lodDist = E.fx ? 56 : 40;
    STATIC.lods.forEach((l) => { const near = Math.hypot(l.x - c.x, l.z - c.z) < (l.hi.visible ? lodDist + 3 : lodDist); l.hi.visible = near; l.lo.visible = !near; });
    STATIC.chunks.forEach((m) => { const b = m.geometry.userData.far || m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius < CULL_FAR; });
    if (s.lite !== E.lite) { s.lite = E.lite; s.pinBox.classList.toggle("lite", !!E.lite); }   // Fastest: no frosted glass behind the pins (css/town.css)
  }
  function hidden(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    for (let i = 0; i < tall.length; i++) {
      const o = tall[i]; let t;
      if (o.cone) {   // a tree's boughs, not just its trunk: skip it when it stands beside or behind the child
        t = U.clamp(((o.x - ax) * dx + (o.z - az) * dz) / len2, 0, 1); if (t > 0.9) continue;
        const y = ay + (by - ay) * t; const w = o.crown ? (y > o.crown ? o.cone : 0) : o.cone * (1 - y / o.h); if (y < o.h + 0.4 && Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) < w + 0.45) return true;
        continue;
      }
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
  const LOOK_F = 3.0, LOOK_Y = 1.9, PITCH_MAX = Math.tan(40 * Math.PI / 180);
  const CAM_TRY = [[0.42, 1], [-0.42, 1], [0.84, 1], [-0.84, 1], [1.26, 1], [-1.26, 1], [0, 0.72], [0.5, 0.72], [-0.5, 0.72], [1.0, 0.72], [-1.0, 0.72], [1.65, 0.85], [-1.65, 0.85], [0, 0.5], [0.8, 0.5], [-0.8, 0.5], [1.6, 0.5], [-1.6, 0.5]];
  function camPose(s, off, sc, out, look) {
    const p = s.kid.root.position, a = s.yaw + off;
    let fx = Math.sin(a), fz = Math.cos(a);
    const rk = s.rideK || 0, lkU = s.lookUpK || 0;
    let pitch = U.clamp((s.camPitch || 0) + lkU * 0.58, -0.25, 1.15);
    const sObj = s.santa && (s.santa.obj || s.santa.group);
    if (lkU > 0.01 && sObj) {
      const sp = sObj.position;
      const sdx = sp.x - p.x, sdz = sp.z - p.z, sd = Math.hypot(sdx, sdz) || 1;
      fx = U.lerp(fx, sdx / sd, lkU);
      fz = U.lerp(fz, sdz / sd, lkU);
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const santaAng = Math.atan2(Math.max(4, sp.y - (p.y + 1.4)), Math.max(8, sd));
      pitch = U.lerp(pitch, U.clamp(santaAng, 0.25, 1.05), lkU);
    }
    if (s.camMode === 2 && !s.cine && !s.intro && !s.card) {
      const eyeY = p.y + (s.ride === "reindeer" ? 2.42 : s.ride === "snowmobile" ? 2.25 : 2.02);
      out.set(p.x + fx * 0.22, eyeY, p.z + fz * 0.22);
      if (look) {
        const horiz = Math.cos(pitch) * 14, dy = Math.sin(pitch) * 14 - 0.16 * (1 - lkU);
        look.set(p.x + fx * horiz, eyeY + dy, p.z + fz * horiz);
      }
      return;
    }
    const baseD = s.camMode === 1 ? 5.8 : CAM_D, baseH = s.camMode === 1 ? 3.05 : CAM_H, lkF = s.camMode === 1 ? 4.4 : LOOK_F, lkY = s.camMode === 1 ? 2.05 : LOOK_Y;
    const d = baseD * sc * (1 + (s.camMode === 1 ? 0.12 : 0.1) * rk) * (1 + 0.22 * lkU);
    let y = Math.max(s.camMode === 1 ? 2.1 : 2.7, baseH * (0.35 + 0.65 * sc)) + (s.camMode === 1 ? 0.85 : 1.5) * rk * sc;
    if (pitch > 0) y = Math.max(0.85, y - Math.min(2.1, pitch * 2.15));
    else if (pitch < 0) y += -pitch * 1.4;
    out.set(p.x - fx * d, p.y + y, p.z - fz * d);
    if (look) {
      const span = d + lkF * sc;
      look.set(p.x + fx * lkF * sc, p.y + lkY + Math.tan(pitch) * span, p.z + fz * lkF * sc);
    }
  }
  function camGoal(s, dt) {
    const p = s.kid.root.position, ok = (o, sc) => { camPose(s, o, sc, tmpV); return !hidden(tmpV.x, tmpV.y, tmpV.z, p.x, p.y + 1.6, p.z); };
    if (ok(0, 1)) { s.clearT += dt; if (s.gOff === 0 && s.gSc === 1) return; if (s.clearT > 0.6 || !ok(s.gOff, s.gSc)) { s.gOff = 0; s.gSc = 1; } return; }
    s.clearT = 0; if ((s.gOff !== 0 || s.gSc !== 1) && ok(s.gOff, s.gSc)) return;
    const sg = s.gOff < 0 || (s.gOff === 0 && s.side < 0) ? -1 : 1;
    for (let i = 0; i < CAM_TRY.length; i++) { const o = CAM_TRY[i][0] * sg, sc = CAM_TRY[i][1]; if (ok(o, sc)) { s.gOff = o; s.gSc = sc; return; } }
    s.gSc = 0.42;
  }
  function snapCam(s) {
    if (s.cine) { camP.set(s.cine.p[0], s.cine.p[1], s.cine.p[2]); camL.set(s.cine.l[0], s.cine.l[1], s.cine.l[2]); }
    else { s.rideK = s.rideCam || 0; s.gOff = 0; s.gSc = 1; s.clearT = 9; camGoal(s, 0); s.camOff = s.gOff; s.camS = s.gSc; camPose(s, s.camOff, s.camS, camP, camL); }
    pushCam();
  }
  function pushCam() { arrP[0] = camP.x; arrP[1] = camP.y; arrP[2] = camP.z; arrL[0] = camL.x; arrL[1] = camL.y; arrL[2] = camL.z; E.setCamera(arrP, arrL, true); }

  /* ---------------- Every frame ---------------- */
  function update(s, dt, t) {
    const kid = s.kid, p = kid.root.position; s.t += dt;
    if (s.cardGuardT > 0) s.cardGuardT = Math.max(0, s.cardGuardT - dt);
    let sx = 0, sz = 0, steering = false;
    const angelLocked = isSnowAngel(s);
    if (angelLocked) {
      s.press = null; s.steer = false; s.path = null; s.onArrive = null; kid.goal = null; s.jumpBuf = 0;
      keys.u = keys.d = keys.l = keys.r = false;
    } else if (s.live()) {
      if (s.press) {
        s.press.t += dt;
        if (!s.press.steer && (s.press.t > 0.32 || Math.hypot(s.press.x - s.press.x0, s.press.y - s.press.y0) > 18)) { s.press.steer = true; s.path = null; s.onArrive = null; hideMark(s); }
        if (s.press.steer) {
          ndc.set(s.press.x / window.innerWidth * 2 - 1, -(s.press.y / window.innerHeight) * 2 + 1); ray.setFromCamera(ndc, E.camera);
          if (ray.ray.intersectPlane(plane, hitV)) { const dx = hitV.x - p.x, dz = hitV.z - p.z, d = Math.hypot(dx, dz); if (d > 0.7) { sx = dx / d; sz = dz / d; } steering = true; }
        }
      }
      const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), kz = (keys.u ? 1 : 0) - (keys.d ? 1 : 0);
      if (kx || kz) {
        if (s.camMode === 2 && !s.cine && !s.intro && !s.card) {
          if (kx) { s.yaw -= kx * dt * 2.3; kid.faceTo(s.yaw); }
          if (kz) { const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); sx = fx * kz; sz = fz * kz; }
        } else {
          const fx = Math.sin(s.yaw + s.camOff), fz = Math.cos(s.yaw + s.camOff), n = Math.hypot(kx, kz);
          sx = (fx * kz - fz * kx) / n; sz = (fz * kz + fx * kx) / n;
        }
        steering = true;
        s.hideHint = false;
        if (s.path) { s.path = null; s.onArrive = null; hideMark(s); } if (!s.cardGuardT) hideCard(true);
        if (!s.walked) { s.walked = true; SD.UI.banner(""); }
      }
    }
    if (steering) {
      s.steer = true; s.goal = null;
      const ahead = 0.6 + Math.max(0, s.rideMul - 1) * 0.28;
      const step = 1.6 * Math.max(1, s.rideMul * 0.92);
      let gx = 0, gz = 0;
      if (sx || sz) {
        if (!blocked(p.x + sx * ahead, p.z + sz * ahead)) { gx = sx; gz = sz; }
        else if (Math.abs(sx) > 0.25 && !blocked(p.x + Math.sign(sx) * ahead, p.z)) gx = Math.sign(sx);
        else if (Math.abs(sz) > 0.25 && !blocked(p.x, p.z + Math.sign(sz) * ahead)) gz = Math.sign(sz);
      }
      if (gx || gz) { if (!kid.goal) kid.goal = { x: 0, z: 0, r: NOOP }; kid.goal.x = p.x + gx * step; kid.goal.z = p.z + gz * step; } else kid.goal = null;
    } else if (s.steer) { s.steer = false; kid.goal = null; }
    else if (s.path && !kid.goal) {
      if (s.path.length) { const n = s.path.shift(); if (Math.hypot(n.x - p.x, n.z - p.z) > 0.04) kid.goal = { x: n.x, z: n.z, r: NOOP }; }
      if (!kid.goal && !s.path.length) { const f = s.onArrive; s.path = null; s.onArrive = null; hideMark(s); if (f) f(); }
    }
    if (!s.intro && blocked(p.x, p.z) && (!s.path || (s.jumpY < 0.32 && blockedGround(p.x, p.z)))) { const f = nearestFree(p.x, p.z); p.x = f[0]; p.z = f[1]; }
    // caught on the way: plan again from here, and if that does not help either, stop rather than jitter
    if (s.path && kid.goal && !s.steer && !s.intro && stalled(s.watch, p.x, p.z, kid.goal, dt)) {
      const to = s.path.length ? s.path[s.path.length - 1] : kid.goal;
      if (s.replanned) stop(s); else { s.replanned = true; s.path = findPath(p.x, p.z, to.x, to.z); kid.goal = null; }
    }
    if (s.creekJumpGoal) {
      if (p.x >= 32.5 || !s.path) s.creekJumpGoal = null;
      else if (s.grounded && s.jumpY <= 0.02 && p.x >= 27.6 && p.x < 30.0) s.jumpBuf = 0.14;
    }

    // ground height (Home porch, Lodge porch, arched Bridge, jump ramps) + jumping + surface for footsteps
    const gy = groundHeight(p.x, p.z);
    const prevGroundY = s.groundY;
    s.groundY += (gy - s.groundY) * Math.min(1, dt * 16);
    if (!s.grounded && prevGroundY > s.groundY) s.jumpY += (prevGroundY - s.groundY);
    if (s.rampCd > 0) s.rampCd = Math.max(0, s.rampCd - dt);
    if (s.grounded && s.jumpY <= 0.02) s.coyote = 0.12;
    else s.coyote = Math.max(0, s.coyote - dt);
    s.jumpBuf = Math.max(0, s.jumpBuf - dt);
    if (s.jumpBuf > 0 && s.coyote > 0) {
      s.jumpVy = s.ride === "reindeer" ? 10.6 : s.ride === "snowmobile" ? 8.8 : 7.6;
      s.jumpBuf = 0; s.coyote = 0; s.grounded = false;
      s.airborneTrack = true; s.takeoffX = p.x; s.takeoffZ = p.z; s.overCreekAir = false; s.creekPt = null;
      burst(s, p.x, s.groundY + 0.12, p.z, s.ride === "reindeer" ? 10 : 6);
      if (A.sfx && A.sfx.jump) A.sfx.jump(s.ride === "reindeer");
    }
    if (!s.grounded || s.jumpY > 0) {
      if (!s.airborneTrack) { s.airborneTrack = true; s.takeoffX = p.x; s.takeoffZ = p.z; s.overCreekAir = false; s.creekPt = null; }
      if (s.jumpY >= 0.25 && !s.overCreekAir) {
        for (let ci2 = 0; ci2 < creekObs.length; ci2++) {
          const c = creekObs[ci2];
          if (Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.55) { s.overCreekAir = true; s.creekPt = c; break; }
        }
      }
      const gAcc = s.ride === "reindeer" ? 18.5 : 21.0;
      s.jumpVy -= gAcc * dt;
      s.jumpY += s.jumpVy * dt;
      if (s.jumpY <= 0) {
        s.jumpY = 0; s.jumpVy = 0; s.grounded = true; s.landSquash = 1.0;
        if (!s.intro && blockedGround(p.x, p.z)) { const f = nearestFree(p.x, p.z); p.x = f[0]; p.z = f[1]; }
        if (s.overCreekAir && s.creekPt) {
          const c = s.creekPt;
          const oppSide = (s.takeoffX - c.x) * (p.x - c.x) + (s.takeoffZ - c.z) * (p.z - c.z) < 0;
          if ((oppSide || Math.hypot(p.x - s.takeoffX, p.z - s.takeoffZ) > 2.8) && SD.Ach && SD.Ach.track) {
            try { SD.Ach.track("creek_jump"); } catch (e) {}
          }
        }
        s.airborneTrack = false; s.overCreekAir = false; s.creekPt = null;
        burst(s, p.x, s.groundY + 0.08, p.z, s.ride === "reindeer" ? 9 : 5);
        if (A.sfx && A.sfx.land) A.sfx.land(s.surface);
      }
    }
    if (s.snowAngel && s.snowAngel.visible && s.snowAngelProg != null && s.snowAngelProg < 1) {
      const ap = (kid.act && kid.act.type === "snowangel") ? U.clamp((kid.act.p - 0.14) / 0.68, 0.04, 1) : 1;
      s.snowAngelProg = Math.max(s.snowAngelProg, ap);
      const rv = s.snowAngelProg, sc = s.snowAngelStSc || 1;
      s.snowAngel.scale.set(sc * (0.68 + 0.32 * rv), 0.15 + 0.85 * rv, sc * (0.72 + 0.28 * rv));
      if (s.snowAngel.material) {
        s.snowAngel.material.transparent = rv < 0.99;
        s.snowAngel.material.opacity = rv;
      }
    }
    s.landSquash = Math.max(0, s.landSquash - dt * 6.5);
    p.y = s.groundY + s.jumpY;
    kid.airY = s.jumpY; kid.airVy = s.jumpVy; kid.landSquash = s.landSquash;
    if (s.rideShadow) {
      const riding = !!(s.ride && s.ride !== "boots");
      s.rideShadow.visible = riding;
      if (kid.shadow) kid.shadow.visible = !riding;
      if (riding) {
        const air = Math.max(0, s.jumpY), att = 1 / (1 + air * 0.12);
        const rx = s.ride === "snowmobile" ? 1.22 : s.ride === "reindeer" ? 1.08 : 0.90;
        const rz = s.ride === "snowmobile" ? 2.25 : s.ride === "reindeer" ? 2.00 : 1.35;
        s.rideShadow.position.set(p.x, s.groundY + 0.035, p.z);
        s.rideShadow.rotation.set(-Math.PI / 2, 0, s.yaw != null ? s.yaw : (kid.facing || 0));
        s.rideShadow.scale.set(rx * att, rz * att, 1);
        s.rideShadow.material.opacity = 0.72 / (1 + air * 0.10);
        if (E.shadowTint) s.rideShadow.material.color.copy(E.shadowTint.value).multiplyScalar(0.48);
      }
    }
    s.surface = surfaceAt(p.x, p.z, s.groundY);
    kid.surface = s.surface;

    const mx = p.x - s.lastX, mz = p.z - s.lastZ, moved = Math.hypot(mx, mz); s.lastX = p.x; s.lastZ = p.z;
    const walking = moved > dt * 0.6 && dt > 0;
    const curSpeed = walking && dt > 0 ? moved / dt : (kid.walk > 0.05 ? kid.speed : 0);

    // Vehicle stunt jump ramps
    if (s.live() && !s.intro && s.ride && s.ride !== "boots" && curSpeed > 3.2 && (s.rampCd || 0) <= 0 && s.jumpY < 0.45) {
      const mLen = moved || 1, fx = moved > 0.001 ? mx / mLen : Math.sin(kid.facing || 0), fz = moved > 0.001 ? mz / mLen : Math.cos(kid.facing || 0);
      for (let i = 0; i < RAMPS.length; i++) {
        const rm = RAMPS[i], dxR = p.x - rm.x, dzR = p.z - rm.z;
        if (Math.abs(dxR) > rm.len || Math.abs(dzR) > rm.len) continue;
        const sy = Math.sin(rm.yaw), cy = Math.cos(rm.yaw);
        const lxR = dxR * cy - dzR * sy, lzR = dxR * sy + dzR * cy;
        if (Math.abs(lxR) < rm.w * 0.56 && lzR > -rm.len * 0.2 && lzR < rm.len * 0.65 && (sy * fx + cy * fz > 0.2)) {
          s.jumpVy = 11.4 + Math.min(3.6, s.rideMul * 0.85);
          s.jumpY = Math.max(s.jumpY, 0.08);
          s.grounded = false; s.coyote = 0; s.rampCd = 2.4;
          if (A.sfx && A.sfx.jump) A.sfx.jump(true);
          if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
          const jYaw = s.yaw != null ? s.yaw : (kid.facing || 0), jx = Math.sin(jYaw), jz = Math.cos(jYaw);
          burst(s, p.x - jx * 1.45, Math.max(0.08, s.groundY + 0.12), p.z - jz * 1.45, 12, 0.72, 0.62);
          emitSkySparkle(s, p.x - jx * 1.15, s.groundY + 0.55, p.z - jz * 1.15, 8);
          if (SD.UI && SD.UI.toast) SD.UI.toast("🚀 Big Air Ramp!");
          if (SD.Ach && SD.Ach.track) try { SD.Ach.track("ramp", { rampIndex: i }); } catch (e) {}
          break;
        }
      }
    }
    if (walking) {
      s.idleT = 0;
      const h = Math.atan2(mx, mz), d = angDiff(h, s.yaw), ad = Math.abs(d);
      if (!s.cine && !s.intro) s.yaw += d * Math.min(1, dt * (ad > 2.3 ? 0.3 : ad < 0.2 ? 0.6 : 1.25) * (E.reduceMotion ? 0.6 : 1));
      s.stepD += moved;
      const riding = s.ride !== "boots", isReindeer = s.ride === "reindeer";
      const tr = activeTrail(s);
      const effTrail = tr || (isReindeer ? REINDEER_TRAIL : null);
      s.feet.material.opacity = effTrail ? 0.84 : 0.48;
      if (s.stepD > (isReindeer ? 0.78 : riding ? 0.42 : 0.58) && s.jumpY < 0.12) {
        s.stepD = 0;
        const kind = !riding ? 0 : isReindeer ? 4 : s.ride === "snowboard" ? 2 : s.ride === "snowmobile" ? 3 : 1;
        const w = kind === 3 ? 0.4 : kind === 2 ? 0 : isReindeer ? 0.22 : 0.15;
        (isReindeer ? [(s.foot + 1) % 2 ? w : -w] : riding ? (kind === 2 ? [0] : [-w, w]) : [(s.foot + 1) % 2 ? 0.16 : -0.16]).forEach((side) => {
          s.foot = (s.foot + 1) % s.footAge.length; const fx = p.x + Math.cos(h) * side, fz = p.z - Math.sin(h) * side;
          s.footAge[s.foot] = 0; const fp = s.footPos[s.foot]; fp[0] = fx; fp[1] = fz; fp[2] = h; fp[3] = kind; fp[4] = s.groundY + 0.045;
          fp[5] = effTrail ? 1.32 : 1.0;
          if (effTrail) {
            const pal = Array.isArray(effTrail.palette) && effTrail.palette.length ? effTrail.palette : null;
            if (pal) {
              const tIdx = ((s.t * 3.8 + s.foot * 0.55) % pal.length + pal.length) % pal.length;
              const i0 = Math.floor(tIdx) % pal.length, i1 = (i0 + 1) % pal.length;
              trailColA.setHex(pal[i0]).lerp(trailColB.setHex(pal[i1]), tIdx - Math.floor(tIdx));
            } else if (effTrail.id === "aurora" && effTrail.sparkle) {
              trailColA.setHex(effTrail.color).lerp(trailColB.setHex(effTrail.sparkle), 0.5 + 0.5 * Math.sin(s.t * 3.6 + s.foot * 0.45));
            } else {
              trailColA.setHex(effTrail.color);
            }
          } else trailColA.setHex(0x8fa9d2);
          s.feet.setColorAt(s.foot, trailColA);
          if (s.feet.instanceColor) s.feet.instanceColor.needsUpdate = true;
          if ((!riding || isReindeer) && s.surface === "snow") burst(s, fx, s.groundY + 0.1, fz, 1);
        });
      }
      if (riding && s.jumpY < 0.12) {
        const sp = moved / dt; s.sprayD = (s.sprayD || 0) + moved * (s.ride === "snowmobile" ? 3.0 : isReindeer ? 1.8 : 2.2) * (E.reduceMotion ? 0.4 : 1);
        const n = Math.min(6, Math.floor(s.sprayD)); if (n > 0) { s.sprayD -= n; spray(s, p.x, p.z, h, sp, n, s.ride === "snowmobile" ? 0.45 : isReindeer ? 0.28 : 0.2); }
        if (effTrail) {
          s.trailD = (s.trailD || 0) + moved * (s.ride === "snowmobile" ? 4.8 : isReindeer ? 3.8 : 3.4) * (E.reduceMotion ? 0.4 : 1);
          const tn = Math.min(6, Math.floor(s.trailD));
          if (tn > 0) { s.trailD -= tn; sprayTrail(s, p.x, p.z, h, effTrail, s.ride === "snowmobile" ? 0.46 : isReindeer ? 0.30 : 0.24, tn, s.groundY + 0.16); }
        }
      } else if (isReindeer && s.jumpY >= 0.12 && effTrail) {
        s.trailD = (s.trailD || 0) + dt * 18 * (E.reduceMotion ? 0.4 : 1);
        const tn = Math.min(5, Math.floor(s.trailD));
        if (tn > 0) { s.trailD -= tn; sprayTrail(s, p.x, p.z, h, effTrail, 0.28, tn, p.y + 0.28); }
      } else if (!riding && effTrail && s.jumpY < 0.12) {
        s.trailD = (s.trailD || 0) + moved * 2.2 * (E.reduceMotion ? 0.4 : 1);
        const tn = Math.min(4, Math.floor(s.trailD));
        if (tn > 0) { s.trailD -= tn; sprayTrail(s, p.x, p.z, h, effTrail, 0.20, tn, s.groundY + 0.15); }
      }
    } else {
      s.idleT += dt;
      if (!E.reduceMotion && !s.busy && !s.intro && s.idleT > 0.6) {
        s.breathT -= dt;
        if (s.breathT <= 0) { s.breathT = U.rand(2.6, 3.8); emitBreath(s); }
      }
    }

    if (s.pet && s.pet.species !== "none") {
      s.pet.follow(kid.root.position.x, kid.root.position.z, kid.facing, dt, kid.walk > 0.05, curSpeed);
      const pp = s.pet.root.position;
      pp.y += (groundHeight(pp.x, pp.z) - pp.y) * Math.min(1, dt * 14);
    }

    // ride audio (with fallback to rideHum) + fireplace ambience + Porch Jingle proximity playback
    const sp01 = walking && dt > 0 ? Math.min(1, moved / dt / (WALK * s.rideMul)) : 0;
    if (A.rideAudio) A.rideAudio(kid.ride || null, sp01);
    else if (s.ride === "snowmobile" && A.rideHum) A.rideHum(walking && dt > 0 ? Math.min(1, moved / dt / (WALK * 2)) : 0);

    if (A.ambient) {
      const dFire = Math.min(Math.hypot(p.x - FIREPIT.x, p.z - FIREPIT.z), Math.hypot(p.x - LODGE.x, p.z - LODGE.z) - 4);
      const fireLvl = U.clamp(1 - (dFire - 3) / 13, 0, 1) * 0.65;
      if (Math.abs(fireLvl - s.lastFire) > 0.03 || (fireLvl === 0 && s.lastFire > 0)) {
        s.lastFire = fireLvl;
        A.ambient("fireplace", fireLvl);
      }
    }
    if (s.porchAudio) {
      s.porchAudio.update(p.x, p.z, dt);
    } else if (A.porchJingle) {
      const jingle = s.player && s.player.porch && s.player.porch.jingle;
      const dHome = Math.hypot(p.x - HOME.x, p.z - HOME.z);
      const jLvl = jingle && dHome < 14 ? U.clamp((14 - dHome) / 10, 0, 1) : 0;
      if (jLvl <= 0.005) {
        if (s.lastJingle > 0) { s.lastJingle = 0; s.lastJinglePat = null; A.porchJingle(null); }
      } else if (Math.abs(jLvl - s.lastJingle) > 0.02 || s.lastJingle === 0 || s.lastJinglePat !== jingle) {
        s.lastJingle = jLvl; s.lastJinglePat = jingle;
        A.porchJingle(jingle, jLvl);
      }
    }

    // Snow flurries and Santa (both on the world clock) & Look Up / Q-E pitch
    flurryClock(s, dt);
    if (s.squall) updateSquall(s, dt, t, walking);
    updateSantaAndGifts(s, dt, t);
    const lub = $("lookUpBtn");
    if (lub) {
      const show = !!(s.santa && !E.paused && !s.busy);
      lub.hidden = !show;
      lub.setAttribute("aria-pressed", s.lookUp ? "true" : "false");
    }
    if (s.live() && !s.intro && !hasOpenModal()) {
      const pitchDir = (keys.pu ? 1 : 0) - (keys.pd ? 1 : 0);
      if (pitchDir) s.camPitch = U.clamp(s.camPitch + pitchDir * dt * 1.15, -0.22, 0.85);
    }
    if (s.lookAuto > 0) s.lookAuto = s.santa ? s.lookAuto - dt : 0;
    s.lookUpK += ((s.lookUp || s.lookAuto > 0 ? 1 : 0) - s.lookUpK) * Math.min(1, dt * 4.2);

    // Home yard: interactive spot rings, inflatables breathing + fan hum, rainbow dripping icicles
    const dYard = Math.hypot(p.x - HOME.x, p.z - (HOME.z + 7.5));
    if (s.spotGroup) {
      const showSpots = dYard < 16 && !s.intro;
      s.spotGroup.visible = showSpots;
      if (showSpots) {
        for (let i = 0; i < s.spotRings.length; i++) {
          const sr = s.spotRings[i], sx = HOME.x + sr.spot.pos[0], sz = HOME.z + sr.spot.pos[2];
          sr.mat.opacity = E.reduceMotion ? 0.8 : 0.78 + 0.14 * Math.sin(t * 2.2 + sr.ph);
          const sc = E.reduceMotion ? 1 : 1 + 0.06 * Math.sin(t * 2.6 + sr.ph);
          sr.ring.scale.setScalar(sc);
          const dSpot = Math.hypot(p.x - sx, p.z - sz);
          if (dSpot > 1.85) s.spotArmed[sr.spot.id] = true;
          else if (s.live() && !hasOpenModal() && dSpot < 0.95 && Math.abs(p.y - sr.spot.pos[1]) < 0.8 && s.spotArmed[sr.spot.id] && !s.path) {
            s.spotArmed[sr.spot.id] = false;
            openYardSpot(s, sr.spot);
          }
        }
      }
    }
    let minInfDist = 1e9;
    if (s.inflatables && s.inflatables.length) {
      for (let i = 0; i < s.inflatables.length; i++) {
        const inf = s.inflatables[i];
        minInfDist = Math.min(minInfDist, Math.hypot(p.x - inf.wx, p.z - inf.wz));
        if (!E.reduceMotion) {
          const b = Math.sin(t * 2.6 + inf.ph);
          inf.grp.scale.set(inf.baseScale * (1 + b * 0.028), inf.baseScale * (1 - b * 0.022), inf.baseScale * (1 + b * 0.028));
          inf.grp.rotation.z = Math.sin(t * 1.4 + inf.ph * 1.7) * 0.032;
        }
      }
    }
    const infProx = minInfDist < 18 ? U.clamp(1 - (minInfDist - 2) / 16, 0, 1) : 0;
    if (A.inflatableHum && (infProx > 0 || s.lastInfHum > 0)) {
      s.lastInfHum = infProx;
      A.inflatableHum(infProx);
    }
    if (s.icicleDrops && !E.reduceMotion) {
      const dm = s.icicleDrops.meta, di = s.icicleDrops.inst;
      for (let i = 0; i < dm.length; i++) {
        const d = dm[i], u = (t * 0.85 + d.ph) % 1, sc = u > 0.82 ? Math.max(0.05, (1 - u) / 0.18) : (u < 0.12 ? 0.5 + 0.5 * (u / 0.12) : 1);
        M4.compose(V3.set(d.x, d.y - u * d.len, d.z), Q4.set(0, 0, 0, 1), SC.setScalar(sc));
        di.setMatrixAt(i, M4);
      }
      di.instanceMatrix.needsUpdate = true;
    }

    let anyF = false;
    for (let i = 0; i < s.footAge.length; i++) {
      const a = s.footAge[i]; if (a > 12) continue; s.footAge[i] = a + dt;
      const k = a > 9 ? Math.max(0, 1 - (a - 9) / 3) : 1, fp = s.footPos[i];
      const tw = fp[5] || 1;
      M4.compose(V3.set(fp[0], fp[4] || 0.045, fp[1]), Q4.setFromEuler(EU.set(-Math.PI / 2, fp[2], 0, "YXZ")), TRAIL[fp[3]] ? SC.set(TRAIL[fp[3]][0] * k * tw, TRAIL[fp[3]][1] * k * tw, 1) : SC.set(0.2 * k * tw, 0.33 * k * tw, 1));
      s.feet.setMatrixAt(i, M4); anyF = true;
    }
    if (anyF) s.feet.instanceMatrix.needsUpdate = true;
    const pa = s.puffs.geometry.attributes.position, sa = s.puffs.geometry.attributes.sa; let anyP = false;
    for (let i = 0; i < s.puffV.length; i++) {
      const v = s.puffV[i]; if (v.life <= 0) { if (sa.getY(i) !== 0) { sa.setXY(i, 0, 0); anyP = true; } continue; }
      v.life -= dt; v.vy -= dt * (v.grav == null ? 2.2 : v.grav); const k = Math.max(0, v.life / v.max);
      pa.setXYZ(i, pa.getX(i) + v.vx * dt, Math.max(0.05, pa.getY(i) + v.vy * dt), pa.getZ(i) + v.vz * dt); sa.setXY(i, v.size * (1.6 - 0.6 * k), k * (v.alpha == null ? 0.85 : v.alpha)); anyP = true;
    }
    if (anyP) { pa.needsUpdate = true; sa.needsUpdate = true; }
    if (s.trailPts) {
      const tpa = s.trailPts.geometry.attributes.position, tsa = s.trailPts.geometry.attributes.sa; let anyT = false;
      for (let i = 0; i < s.trailV.length; i++) {
        const v = s.trailV[i]; if (v.life <= 0) { if (tsa.getY(i) !== 0) tsa.setXY(i, 0, 0); continue; }
        v.life -= dt; v.vy -= dt * 0.9; const k = Math.max(0, v.life / v.max), tw = 0.65 + 0.35 * Math.sin(t * 14 + i * 1.7);
        tpa.setXYZ(i, tpa.getX(i) + v.vx * dt, Math.max(0.06, tpa.getY(i) + v.vy * dt), tpa.getZ(i) + v.vz * dt);
        tsa.setXY(i, v.size * (0.7 + 0.5 * k), k * tw); anyT = true;
      }
      if (anyT) { tpa.needsUpdate = true; tsa.needsUpdate = true; }
      s.trailPts.visible = anyT;
    }

    // door, twilight-reactive light pools, per-portal rings & status badges, pins, marker
    s.door.rotation.y += (s.doorGoal - s.door.rotation.y) * Math.min(1, dt * 4);
    updateLiveEvents(s, dt, t);
    if (STATIC && STATIC.lightPoolMat) {
      const nf = (E.nightFactor && E.nightFactor.value) || 0;
      const lw = s.liveEvents && s.liveEvents.lanternWalk && s.liveEvents.lanternWalk.active;
      const baseOp = 0.02 + 0.74 * nf * (0.4 + 0.6 * nf) + (E.reduceMotion ? 0 : 0.025 * Math.sin(t * 7.2) * nf);
      STATIC.lightPoolMat.opacity = lw ? Math.max(baseOp, 0.58 + (E.reduceMotion ? 0 : 0.06 * Math.sin(t * 4.5))) : baseOp;
      STATIC.lightPoolMat.color.setHex(lw ? 0xffd27a : 0xffffff);
      STATIC.lightPool.visible = lw || !(E.lite && nf <= 0);   // Fastest: by day the pools are a fiftieth of their light, and are not drawn (F-14)
    }
    const nfT = (E.nightFactor && E.nightFactor.value) || 0; for (let i = 0; i < pathMats.length; i++) pathMats[i].color.copy(PATH_DAY).lerp(PATH_NIGHT, nfT);
    s.feet.material.color.setRGB(1 - 0.62 * nfT, 1 - 0.56 * nfT, 1 - 0.36 * nfT);   // unlit prints darken with the snow
    const camPos = E.camera.position;
    s.pins.forEach((pn) => {
      const by = pn.baseY || 3.65;
      /* game circles glow at night: their own color warmed and lifted (unlit, so no light is needed); locked ones stay dark */
      pn.ringMat.color.copy(pn.col); if (nfT > 0 && pn.state !== "locked") pn.ringMat.color.lerp(RING_NIGHT, 0.12 * nfT);
      if (pn.state === "locked") {
        pn.ringMat.opacity = 0.62;
        pn.ring.scale.setScalar(1.0);
        if (pn.badge) {
          pn.badge.position.y = by + (E.reduceMotion ? 0 : Math.sin(t * 2.0 + pn.ph) * 0.06);
          const dCam = camPos.distanceTo(pn.badge.position);
          const farFade = U.clamp(1 - (dCam - 24) / 10, 0, 1);
          pn.badge.visible = farFade > 0.02;
          pn.badgeMat.opacity = 0.92 * farFade;
        }
      } else if (pn.state === "unplayed") {
        pn.ringMat.opacity = E.reduceMotion ? 0.85 : 0.84 + 0.16 * Math.sin(t * 4.2 + pn.ph);
        pn.ring.scale.setScalar(E.reduceMotion ? 1.04 : 1.04 + 0.1 * Math.sin(t * 4.2 + pn.ph));
        if (pn.badge) {
          pn.badge.visible = true;
          pn.badge.position.y = by + (E.reduceMotion ? 0 : Math.sin(t * 3.0 + pn.ph) * 0.14);
          pn.badgeMat.opacity = 1.0;
          const bs = E.reduceMotion ? 1.0 : 1.0 + 0.09 * Math.sin(t * 4.6 + pn.ph);
          pn.badge.scale.set(2.45 * bs, 0.92 * bs, 1);
        }
      } else {
        pn.ringMat.opacity = E.reduceMotion ? 0.85 : 0.84 + 0.1 * Math.sin(t * 2.2 + pn.ph);
        pn.ring.scale.setScalar(E.reduceMotion ? 1.0 : 1.0 + 0.05 * Math.sin(t * 2.2 + pn.ph));
      }
    });
    if (s.markT > 0 && (s.path || kid.goal)) { s.mark.visible = true; s.mark.material.opacity = 0.75; s.mark.scale.setScalar(1 + 0.18 * Math.sin(t * 6)); }
    else hideMark(s);

    // entrances: walking onto any game or lodge circle asks Yes/No before entering
    if (s.live() && !s.intro) for (let i = 0; i < ENT_IDS.length; i++) {
      const id = ENT_IDS[i], pl = PLACES[id], d = Math.hypot(p.x - pl.ent[0], p.z - pl.ent[1]);
      if (d > 3.8) { s.armed[id] = true; if (s.card === id) hideCard(); }
      else if (d < 1.85 && s.armed[id] && (!s.goal || s.goal === id)) {
        s.armed[id] = false;
        if (s.steer) { kid.goal = null; if (s.press) s.press = null; s.steer = false; }
        showCard(s, id);
        break;
      }
    }

    // daily secrets
    s.secrets.forEach((o) => {
      if (o.found || !o.obj) return;
      o.obj.rotation.y = t * 1.6; o.obj.position.y = 1.25 + Math.sin(t * 2 + o.sec.pos[0]) * 0.14;
      if (s.live() && Math.hypot(p.x - o.sec.pos[0], p.z - o.sec.pos[1]) < (o.sec.radius || 1.5)) {
        o.found = true; burst(s, o.sec.pos[0], 1.2, o.sec.pos[1], 16); E.dispose(o.obj); o.obj = null;
        if (!o.sec.repeat) {
          const isNew = SD.save.collectOnce(o.sec.id, o.sec.coins || 0);   // pays; false = already taken in another tab
          remember(s.player); if (!isNew) return;
        }
        try { o.sec.onFind && o.sec.onFind(kid, o.sec, s); } catch (err) { console.error(err); }
      }
    });
    s.inter.forEach((o) => { if (o.it.update) o.it.update(o, dt, t, s); });

    // hint arrow toward nearest unvisited game (only while walking on foot after user input)
    const hv = s.live() && !s.hideHint && !s.tour && s.ride === "boots" && (s.path || kid.goal);
    if (!hv) {
      s.hintTo = null;
      hideHint(s);
    } else {
      s.hintT -= dt;
      if (s.hintT <= 0) {
        s.hintT = 0.6; s.hintTo = null; let best = 1e9;
        if (!s.intro && !s.card) GAME_IDS.forEach((id) => { if (s.mem.seen[id]) return; const pl = PLACES[id], d = Math.hypot(p.x - pl.ent[0], p.z - pl.ent[1]); if (d < best) { best = d; s.hintTo = pl; } });
        if (s.hintTo && best > 5) { const path = findPath(p.x, p.z, s.hintTo.ent[0], s.hintTo.ent[1]); let q = path[0]; for (let i = 0; i < path.length && Math.hypot(path[i].x - p.x, path[i].z - p.z) < 3; i++) q = path[Math.min(path.length - 1, i + 1)]; s.hintA = Math.atan2(q.x - p.x, q.z - p.z); } else s.hintTo = null;
      }
      if (!s.hintTo) {
        hideHint(s);
      } else {
        s.hint.material.opacity += ((0.7 + 0.25 * Math.sin(t * 3)) - s.hint.material.opacity) * Math.min(1, dt * 5);
        s.hint.visible = s.hint.material.opacity > 0.02;
        if (s.hint.visible && s.hintA != null) { const r = 1.75 + (E.reduceMotion ? 0 : 0.14 * Math.sin(t * 3)); s.hint.position.set(p.x + Math.sin(s.hintA) * r, 0.07, p.z + Math.cos(s.hintA) * r); s.hint.rotation.y = s.hintA + Math.PI; }
      }
    }

    s.rideK += ((s.rideCam || 0) - s.rideK) * Math.min(1, dt * 1.6);
    if (s.keeper) {
      const K = s.keeper.kid, dk = Math.hypot(p.x - LODGE.x, p.z - LODGE.z), on = Math.hypot(E.camera.position.x - LODGE.x, E.camera.position.z - LODGE.z) < 34;
      K.root.visible = on; if (s.parked) s.parked.visible = on;
      if (on) {
        s.keeper.t -= dt;
        if (s.keeper.t <= 0 && dk < 18) { s.keeper.t = dk < 8 ? U.rand(3.5, 5.5) : U.rand(6, 9); K.faceTo(dk < 11 ? Math.atan2(p.x - KEEPER.x, p.z - KEEPER.z) : KEEPER.f); K.react("wave"); }
        K.update(dt); K.root.position.x = KEEPER.x; K.root.position.z = KEEPER.z;
      }
    }
    s.cullT -= dt; if (s.cullT <= 0) { s.cullT = 0.25; cull(s); }

    // camera
    syncCamBody(s);
    const inFp = s.camMode === 2 && !s.cine && !s.intro && !s.card;
    if (s.cine) { wantP.set(s.cine.p[0], s.cine.p[1], s.cine.p[2]); if (s.cine.follow) wantL.set(p.x, p.y + 1.6, p.z); else wantL.set(s.cine.l[0], s.cine.l[1], s.cine.l[2]); }
    else if (inFp) {
      s.gOff = 0; s.gSc = 1; s.camOff = 0; s.camS = 1;
      camPose(s, 0, 1, wantP, wantL);
      if (walking && !E.reduceMotion && s.jumpY < 0.05) {
        const bob = Math.sin(t * 11) * 0.04;
        wantP.y += bob; wantL.y += bob;
      }
      if (s.hintWait) { s.hintWait = 0; if (!s.walked) walkTip(s); }
    } else {
      camGoal(s, dt);
      s.camOff += (s.gOff - s.camOff) * Math.min(1, dt * (s.gOff === 0 ? 1.5 : 3.2)); s.camS += (s.gSc - s.camS) * Math.min(1, dt * (s.gSc < s.camS ? 4 : 1.2));
      s.cardK += ((s.card ? 1 : 0) - s.cardK) * Math.min(1, dt * 2.6);
      if (s.card && s.yawGoal != null) s.yaw += angDiff(s.yawGoal, s.yaw) * Math.min(1, dt * 2.2);
      camPose(s, s.camOff, s.camS * (1 + 0.16 * s.cardK), wantP, wantL);
      if (s.card) { const pl = PLACES[s.card], q = 0.75 * s.cardK; wantL.x += (p.x + pl.dir[0] * 2.2 - wantL.x) * q; wantL.z += (p.z + pl.dir[1] * 2.2 - wantL.z) * q; }
      wantL.y -= s.cardDrop * s.cardK; wantP.y += 0.5 * s.cardK;
      wantP.y = Math.min(wantP.y, wantL.y + Math.hypot(wantP.x - wantL.x, wantP.z - wantL.z) * PITCH_MAX);
      if (s.hintWait) {
        s.hintWait += dt;
        if (camP.distanceTo(wantP) < 0.45 || s.hintWait > 4.5) { s.hintWait = 0; if (!s.walked) walkTip(s); }
      }
    }
    s.camRate += (4 - s.camRate) * Math.min(1, dt * 0.5);
    const k = inFp ? 1 : 1 - Math.exp(-dt * s.camRate * (s.cine ? 1 : 1 + Math.max(0, s.rideMul - 1) * 1.15)); camP.lerp(wantP, k); camL.lerp(wantL, k);
    if (!s.cine && !inFp) camP.y = Math.min(camP.y, camL.y + Math.hypot(camP.x - camL.x, camP.z - camL.z) * PITCH_MAX);
    pushCam();
    fadeStands(s, dt);
    updatePins(s, dt, t);
    E.snowAt(p.x, p.z + 4);
  }
  const NOOP = function () {};
  const pinV = new T3.Vector3();
  function updatePins(s, dt, t) {
    const W = window.innerWidth, H = window.innerHeight, p = s.kid.root.position, cam = E.camera;
    const jb = $("jumpBtn");
    s.hudT -= dt;
    if (s.hudT <= 0 || !s.dockT) {
      s.hudT = 0.25;
      const h = $("hud"), d = $("dock");
      /* Measuring the bars makes the browser lay the page out: at once when the window or what is shown changed, and
         otherwise once a second (F-14). */
      const sig = W + "|" + H + "|" + !(h && !h.hidden) + !(d && !d.hidden) + !(jb && !jb.hidden);
      if (sig !== s.hudSig || !s.dockT || ++s.hudN >= 4) {
      s.hudSig = sig; s.hudN = 0;
      s.hudB = h && !h.hidden ? h.getBoundingClientRect().bottom : 96;
      let dtTop = d && !d.hidden ? d.getBoundingClientRect().top : H - 96;
      if (jb && !jb.hidden && jb.offsetHeight) dtTop = Math.min(dtTop, jb.getBoundingClientRect().top);
      s.dockT = dtTop;
      s.jbRect = (jb && !jb.hidden && jb.offsetWidth) ? jb.getBoundingClientRect() : null;
      }
    }
    const show = st === s && !s.cine && !s.busy && !s.intro && !s.card, base = U.clamp(H * 0.046, 38, 46);
    const half = base / 2;
    const x0 = half + 14, x1 = Math.max(x0 + 10, W - half - 14);
    const y0 = Math.max(114 + half, (s.hudB || 84) + 32 + half);
    const jbTop = s.jbRect ? s.jbRect.top : (s.dockT || H - 150);
    const y1 = Math.max(y0 + 10, Math.min(H - 134 - half, jbTop - 42 - half));
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, Hb = y1 - y0;
    const mX0 = W * 0.09, mX1 = W * 0.91, mY0 = H * 0.09, mY1 = H * 0.91;
    const minEdgeY = Math.max(y0 + Hb * 0.24, 158), maxEdgeY = Math.max(minEdgeY + 8, Math.min(y1 - 12, jbTop - 46 - half));
    const hidePin = (pn) => {
      pn.o = 0;
      if (pn.vis || pn.el.style.opacity !== "0") {
        pn.vis = false;
        pn.el.style.opacity = pn.co = "0";
        pn.el.classList.remove("on");
      }
    };
    const inWorld = [], edgeRaw = [];
    s.pins.forEach((pn) => {
      const pl = PLACES[pn.id], dk = Math.hypot(p.x - pl.ent[0], p.z - pl.ent[1]);
      if (!show || dk <= 8) { hidePin(pn); return; }
      pinV.copy(pl.pinPos); if (!E.reduceMotion) pinV.y += Math.sin(t * 1.5 + pn.ph) * 0.18;
      const dist = cam.position.distanceTo(pinV);
      E.toScreen(pinV, scr);
      if (!scr.behind && scr.x >= mX0 && scr.x <= mX1 && scr.y >= mY0 && scr.y <= mY1) {
        hidePin(pn);
        return;
      }
      let x = scr.x, y = scr.y - half - 12, tx = scr.x, ty = scr.y, ang = Math.PI / 2, edge = false;
      if (scr.behind) {
        pinV.applyMatrix4(cam.matrixWorldInverse);
        const dx = pinV.x, goRight = dx >= 0;
        x = goRight ? x1 : x0;
        y = U.clamp(y0 + Hb * (0.62 - pinV.y * 0.03), minEdgeY, maxEdgeY);
        tx = x + (goRight ? 80 : -80); ty = y;
        edge = true; ang = Math.atan2(ty - y, tx - x);
      } else if (x < x0 || x > x1 || y < y0 || y > y1) {
        edge = true;
        const goRight = tx >= cx;
        x = goRight ? x1 : x0;
        const dx = tx - cx, dy = ty - cy;
        const tX = Math.abs(dx) > 1e-4 ? Math.abs((x - cx) / dx) : 1;
        y = U.clamp(cy + dy * Math.min(1, tX), minEdgeY, maxEdgeY);
        ang = Math.atan2(ty - y, tx - x);
      }
      const item = { pn, x, y, tx, ty, ang, edge, dist };
      if (edge) edgeRaw.push(item);
      else inWorld.push(item);
    });
    edgeRaw.sort((a, b) => a.dist - b.dist || (a.pn.id < b.pn.id ? -1 : 1));
    const keptEdge = edgeRaw.slice(0, 4);
    for (let i = 4; i < edgeRaw.length; i++) hidePin(edgeRaw[i].pn);
    const active = [];
    inWorld.concat(keptEdge).forEach((it) => {
      it.pn.o += (1 - it.pn.o) * Math.min(1, dt * 6);
      if (it.pn.o < 0.02) { if (it.pn.vis) { it.pn.vis = false; it.pn.el.style.opacity = it.pn.co = "0"; it.pn.el.classList.remove("on"); } return; }
      active.push(it);
    });
    const leftEdge = [], rightEdge = [];
    for (let i = 0; i < active.length; i++) {
      const it = active[i];
      if (it.edge) (it.x > cx ? rightEdge : leftEdge).push(it);
    }
    [leftEdge, rightEdge].forEach((side) => {
      if (side.length < 2) return;
      side.sort((a, b) => a.y - b.y || (a.pn.id < b.pn.id ? -1 : 1));
      const gap = Math.min(64, (maxEdgeY - minEdgeY) / Math.max(1, side.length - 1));
      for (let i = 1; i < side.length; i++) side[i].y = Math.max(side[i].y, side[i - 1].y + gap);
      if (side[side.length - 1].y > maxEdgeY) {
        side[side.length - 1].y = maxEdgeY;
        for (let i = side.length - 2; i >= 0; i--) side[i].y = Math.min(side[i].y, side[i + 1].y - gap);
      }
      for (let i = 0; i < side.length; i++) side[i].y = U.clamp(side[i].y, minEdgeY, maxEdgeY);
    });
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          const a = active[i], b = active[j];
          if (a.edge && b.edge) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d < 66) {
            const ux = d > 1e-3 ? dx / d : 0, uy = d > 1e-3 ? dy / d : -1, push = 68 - d;
            const m = a.edge ? b : a;
            m.x = U.clamp(m.x + (m === b ? ux : -ux) * push, x0, x1);
            m.y = U.clamp(m.y + (m === b ? uy : -uy) * push, y0, m.edge ? maxEdgeY : y1);
          }
        }
      }
    }
    if (s.jbRect) {
      const pad = half + 26, jx = s.jbRect.left - pad, jy = s.jbRect.top - pad;
      for (let i = 0; i < active.length; i++) {
        const it = active[i];
        if (it.x > jx && it.y > jy) it.y = Math.max(y0, jy);
      }
    }
    for (let i = 0; i < active.length; i++) {
      const it = active[i], pn = it.pn;
      if (it.edge) it.ang = Math.atan2(it.ty - it.y, it.tx - it.x);
      const k = it.edge ? 0.82 : U.clamp(1.3 - it.dist / 70, 0.85, 1.12);
      // the page is only told what changed (F-14): a pin at the edge of a still picture costs nothing
      const cw = base + "px", ct = "translate(" + (it.x - half).toFixed(1) + "px," + (it.y - half).toFixed(1) + "px) scale(" + k.toFixed(3) + ")";
      const co = (pn.o * (it.edge ? 0.92 : 1)).toFixed(2), ca = "rotate(" + it.ang.toFixed(3) + "rad) translateX(" + (half + 3).toFixed(0) + "px)";
      if (pn.cw !== cw) pn.el.style.width = pn.el.style.height = pn.cw = cw;
      if (pn.ct !== ct) pn.el.style.transform = pn.ct = ct;
      if (pn.co !== co) pn.el.style.opacity = pn.co = co;
      if (pn.ca !== ca) pn.ar.style.transform = pn.ca = ca;
      if (!pn.vis) { pn.vis = true; pn.el.classList.add("on"); }
    }
  }

  /* ---------------- Play card ---------------- */
  function showCard(s, id) {
    const pl = PLACES[id], arrived = s.goal === id ? s.onArrive : null; s.onArrive = null; if (arrived) s.goRes = null;
    s.card = id; stop(s);
    keys.u = keys.d = keys.l = keys.r = false;
    s.press = null; s.steer = false;
    s.cardGuardT = 0.45;
    if (arrived) arrived(); s.kid.faceTo(Math.atan2(pl.dir[0], pl.dir[1]));
    s.side = pl.side || 1; s.yawGoal = Math.atan2(pl.dir[0], pl.dir[1]) + s.side * (pl.swing == null ? 0.55 : pl.swing);
    if (!s.mem.seen[id]) { s.mem.seen[id] = true; remember(s.player); refreshMap(s); }
    const gm = SD.Games.get(id), unlocked = pl.shop || !SD.save || !SD.save.ownsGame || SD.save.ownsGame(id, s.player);
    $("tcIcon").textContent = unlocked ? pl.icon : "🔒";
    $("tcName").textContent = pl.name;
    let blurb = unlocked ? `Do you want to ${pl.shop ? "enter" : "play"} ${pl.name}?` : (pl.blurb || "");
    let btn = unlocked ? "Yes" : (pl.shop ? "Yes" : "Play");
    let speak = `${pl.name}. ${unlocked ? (pl.shop ? "Do you want to enter?" : "Do you want to play?") : (blurb + " Do you want to unlock it?")}`;
    if (!unlocked && gm && gm.unlock) {
      if (gm.unlock.ride) {
        blurb = "Locked! " + gm.unlock.label;
        btn = "Go to Lodge";
        speak = `${pl.name} is locked. ${gm.unlock.label}`;
      } else if (gm.unlock.price) {
        const priceTxt = SD.Currency ? SD.Currency.formatFull(gm.unlock.price) : gm.unlock.price + " coins";
        const priceBtn = SD.Currency ? SD.Currency.format(gm.unlock.price) : gm.unlock.price + "c";
        blurb = `Unlock ${pl.name} forever for ${priceTxt}!`;
        btn = "Unlock " + priceBtn;
        speak = `${pl.name} is locked. Unlock it for ${SD.Currency ? SD.Currency.say(gm.unlock.price) : priceTxt}!`;
      }
    }
    $("tcBlurb").textContent = blurb;
    $("tcPlay").textContent = btn;
    if ($("tcNo")) $("tcNo").textContent = "No";
    $("townCard").hidden = false; s.kid.react("hop"); A.sfx.pop && A.sfx.pop();
    s.cardDrop = U.clamp(12 * (1 - $("townCard").getBoundingClientRect().top / window.innerHeight) - 1.7, 0.8, 3);
    A.say(speak);
  }
  function hideCard(quiet) { if (st) { st.card = null; st.cardGuardT = 0; } const c = $("townCard"); if (c && !c.hidden) { c.hidden = true; if (!quiet) A.hush && A.hush(); } }
  $("tcPlay").onclick = async () => {
    const s = st; if (!s || !s.card) return;
    const id = s.card, pl = PLACES[id], gm = SD.Games.get(id);
    const unlocked = pl.shop || !SD.save || !SD.save.ownsGame || SD.save.ownsGame(id, s.player);
    A.sfx.tap();
    if (pl.shop) { hideCard(); if (s.opts.onCloset) s.opts.onCloset("rides"); return; }
    if (!unlocked && gm && gm.unlock) {
      if (gm.unlock.ride) {
        hideCard(); if (s.opts.onCloset) s.opts.onCloset("rides"); return;
      }
      if (gm.unlock.price) {
        if (s.buying) return; s.buying = true;
        const bought = await SD.save.buyAsync("game:" + id, gm.unlock.price); s.buying = false;
        if (st !== s) return;
        if (!bought) {
          A.sfx.wrong && A.sfx.wrong();
          const need = gm.unlock.price - ((s.player && s.player.coins) || 0);
          const needTxt = SD.Currency ? SD.Currency.formatFull(need) : need + " more coins";
          SD.UI.toast("Need " + needTxt + "!");
          A.say(["You need " + (SD.Currency ? SD.Currency.say(need) : needTxt) + " more.", "Play other games to earn more!"]);
          return;
        }
        A.sfx.buy && A.sfx.buy();
        SD.UI.setCoins && SD.UI.setCoins(s.player.coins, true);
        SD.UI.toast("Unlocked " + pl.name + "!");
        refreshMap(s);
        refreshPortals(s);
        hideCard();
        if (s.opts.onPlay) s.opts.onPlay(id);
        return;
      }
    }
    hideCard(); if (s.opts.onPlay) s.opts.onPlay(id);
  };
  $("tcNo").onclick = () => { A.sfx.tap(); hideCard(); };

  /* ---------------- Map overlay ---------------- */
  const MAPV = { x: -120, z: -84, w: 240, h: 170 };
  function mapSvg() {
    const o = [], r = (x, z, w, h, f, rx) => o.push(`<rect x="${x}" y="${z}" width="${w}" height="${h}" rx="${rx || 0}" fill="${f}"/>`);
    o.push(`<defs><linearGradient id="tmSnow" x1="0" y1="0" x2=".18" y2="1"><stop offset="0" stop-color="#edf4fc"/><stop offset=".55" stop-color="#e4effb"/><stop offset="1" stop-color="#dbe9f9"/></linearGradient><radialGradient id="tmPond" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#e2f6ff"/><stop offset=".6" stop-color="#a5dbf6"/><stop offset="1" stop-color="#6fb9e6"/></radialGradient><linearGradient id="tmOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd6f2"/><stop offset="1" stop-color="#d2e4f8"/></linearGradient><radialGradient id="tmHaloSq" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#dfeafa" stop-opacity=".9"/><stop offset="1" stop-color="#dfeafa" stop-opacity="0"/></radialGradient><radialGradient id="tmHaloPark" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#d4e7fb" stop-opacity=".85"/><stop offset="1" stop-color="#d4e7fb" stop-opacity="0"/></radialGradient><radialGradient id="tmHaloGrove" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#e5dcf7" stop-opacity=".8"/><stop offset="1" stop-color="#e5dcf7" stop-opacity="0"/></radialGradient><radialGradient id="tmHaloPond" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#d4eee3" stop-opacity=".85"/><stop offset="1" stop-color="#d4eee3" stop-opacity="0"/></radialGradient><radialGradient id="tmHaloCocoa" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fbe6ce" stop-opacity=".85"/><stop offset="1" stop-color="#fbe6ce" stop-opacity="0"/></radialGradient><clipPath id="tmClip"><rect x="-115" y="-80" width="230" height="161" rx="15"/></clipPath></defs>`);
    const sh = (x, z, w, h, rx) => o.push(`<rect x="${x + 0.65}" y="${z + 0.9}" width="${w}" height="${h}" rx="${rx || 0}" fill="#1d2b4f" opacity=".17"/>`);
    r(MAPV.x, MAPV.z, MAPV.w, MAPV.h, "url(#tmOut)");
    o.push(`<rect x="-114.0" y="-78.2" width="230" height="161" rx="15" fill="#1d2b4f" opacity=".08"/>`);
    o.push(`<rect x="-115" y="-80" width="230" height="161" rx="15" fill="url(#tmSnow)" stroke="#1d2b4f" stroke-width=".75"/>`);
    o.push(`<rect x="-112.4" y="-77.4" width="224.8" height="155.8" rx="13" fill="none" stroke="#d93a48" stroke-width=".65" stroke-dasharray="3.2 2.4" opacity=".5"/>`);
    o.push(`<g clip-path="url(#tmClip)">`);

    // subtle illustrated topographic elevation rings & alpine drift contours
    o.push(
      `<ellipse cx="0" cy="-42" rx="95" ry="28" fill="none" stroke="#c0d7f0" stroke-width=".55" opacity=".7"/>` +
      `<ellipse cx="0" cy="-46" rx="72" ry="18" fill="none" stroke="#c8ddf4" stroke-width=".45" stroke-dasharray="3 2.5" opacity=".6"/>` +
      `<ellipse cx="4" cy="6" rx="98" ry="58" fill="none" stroke="#c0d7f0" stroke-width=".5" stroke-dasharray="4 3" opacity=".6"/>` +
      `<ellipse cx="-32" cy="18" rx="46" ry="32" fill="none" stroke="#c4dbf2" stroke-width=".45" opacity=".52"/>` +
      `<ellipse cx="101" cy="-16" rx="22" ry="17" fill="none" stroke="#b5cee9" stroke-width=".5" opacity=".7"/>` +
      `<ellipse cx="101" cy="-16" rx="17" ry="13" fill="none" stroke="#adc7e4" stroke-width=".45" stroke-dasharray="2.5 2" opacity=".7"/>` +
      `<path d="M-98 -68 Q-55 -75 0 -72 Q55 -75 98 -66" fill="none" stroke="#b9d2ec" stroke-width=".5" opacity=".65"/>` +
      `<path d="M-96 68 Q-40 75 20 71 Q68 74 96 65" fill="none" stroke="#b9d2ec" stroke-width=".5" opacity=".65"/>`
    );
    o.push(`<ellipse cx="-82" cy="7" rx="22" ry="18" fill="url(#tmHaloGrove)"/><ellipse cx="-34" cy="48" rx="34" ry="20" fill="url(#tmHaloPark)"/><ellipse cx="${POND.x}" cy="${POND.z}" rx="${POND.r + 12}" ry="${POND.r + 10}" fill="url(#tmHaloPond)"/><ellipse cx="37" cy="4.5" rx="14" ry="12" fill="url(#tmHaloCocoa)"/><ellipse cx="${SQUARE.x}" cy="${SQUARE.z}" rx="25" ry="22" fill="url(#tmHaloSq)"/>`);

    // Sled Hill run indicator (cleanly inside right margin, no clipped semicircle!)
    o.push(`<ellipse cx="98" cy="-16" rx="13" ry="11" fill="#d5e4f6" opacity=".65"/><path d="M89 -14.8 L106 -14.8 M89 -13.0 L106 -13.0" stroke="#d93a48" stroke-width=".65" stroke-dasharray="1.4 1.0"/><path d="M106.5 -19.5 L106.5 -14.5" stroke="#1d2b4f" stroke-width=".5"/><polygon points="106.5,-19.5 110.2,-18.2 106.5,-16.8" fill="#d93a48" stroke="#1d2b4f" stroke-width=".25"/>`);

    // Feathered winding spline road network (matching 3D SplineCurve paths!)
    const roadPaths = ROAD_SPLINES.map((curve) => curve.getPoints(28).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" "));
    roadPaths.forEach((d) => o.push(`<path d="${d}" stroke="#e9f2fc" stroke-width="9.4" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".72"/>`));
    roadPaths.forEach((d) => o.push(`<path d="${d}" stroke="#d5e2f2" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".9"/>`));
    roadPaths.forEach((d) => o.push(`<path d="${d}" stroke="#b9c8de" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`));
    roadPaths.forEach((d) => o.push(`<path d="${d}" stroke="#f7fbff" stroke-width=".55" stroke-dasharray="2.4 2" stroke-linecap="round" fill="none"/>`));
    o.push(`<ellipse cx="${SQUARE.x}" cy="${SQUARE.z - 0.5}" rx="15.8" ry="14.8" fill="#e6effa" opacity=".75"/><ellipse cx="${SQUARE.x}" cy="${SQUARE.z - 0.5}" rx="13.8" ry="12.8" fill="#cfdbed" stroke="#dce7f5" stroke-width="1.1"/>`);

    // Winding frozen creek + Pond (tapered south spring tip so it doesn't end as a blunt bar)
    const cAll = creekCurve(32);
    const cTail = cAll.slice(0, 5).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const cMain = cAll.slice(3).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    o.push(`<path d="${cTail}" stroke="#a8d9f3" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="${cMain}" stroke="#9ad1ef" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="${cMain}" stroke="#dff3ff" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`);
    o.push(`<ellipse cx="${POND.x}" cy="${POND.z}" rx="${POND.r + 1.1}" ry="${POND.r + 1.1}" fill="#eef6ff"/><ellipse cx="${POND.x}" cy="${POND.z}" rx="${POND.r}" ry="${POND.r}" fill="url(#tmPond)" stroke="#5fa6d6" stroke-width=".65"/>`);

    // Gazebo (octagonal pavilion + crisp label positioned clear of south-west road & skating pin), Skating Rink, Central Holiday Tree (labeled Town Square), Firepit (clearly right of Town Square pill)
    o.push(`<g transform="translate(-6 34.5)"><polygon points="0,-3.1 2.2,-2.2 3.1,0 2.2,2.2 0,3.1 -2.2,2.2 -3.1,0 -2.2,-2.2" fill="#3f9c70" stroke="#1d2b4f" stroke-width=".4"/><polygon points="0,-2.0 1.4,-1.4 2.0,0 1.4,1.4 0,2.0 -1.4,1.4 -2.0,0 -1.4,-1.4" fill="#eef6ff"/><circle cx="0" cy="0" r=".6" fill="#ffd966" stroke="#1d2b4f" stroke-width=".25"/><rect x="-7.4" y="-8.2" width="14.8" height="4.2" rx="2.1" fill="#1d2b4f" opacity=".88"/><text x="0" y="-5.2" text-anchor="middle" fill="#fff" font-size="2.9" font-weight="700" font-family="Fredoka,Andika,sans-serif">Gazebo</text></g>`);
    o.push(`<circle cx="-18" cy="50" r="5.0" fill="url(#tmPond)" stroke="#7abce6" stroke-width=".5"/>`);
    o.push(`<g transform="translate(${SQUARE.x} ${SQUARE.z})"><circle cx="0" cy=".4" r="3.1" fill="#1d2b4f" opacity=".14"/><polygon points="0,-3.4 2.6,1.2 1.4,1.2 2.9,2.8 -2.9,2.8 -1.4,1.2 -2.6,1.2" fill="#2f7d5b" stroke="#1d2b4f" stroke-width=".4"/><circle cx="0" cy="-3.4" r=".95" fill="#ffd966" stroke="#1d2b4f" stroke-width=".3"/><rect x="-15.2" y="4.4" width="23.6" height="4.2" rx="2.1" fill="#1d2b4f" opacity=".88"/><circle cx="-12.6" cy="6.5" r="1.15" fill="#ffd966"/><text x="-1.8" y="7.3" text-anchor="middle" fill="#fff" font-size="2.8" font-weight="700" font-family="Fredoka,Andika,sans-serif">Town Square</text></g>`);
    o.push(`<g transform="translate(${(FIREPIT.x + 1.0).toFixed(1)} ${(FIREPIT.z + 1.0).toFixed(1)})"><circle cx="0" cy="0" r="1.8" fill="#7f8da6" stroke="#1d2b4f" stroke-width=".35"/><path d="M0,-1.2 C.9,-.2 1.0,1.0 0,1.2 C-1.0,1.0 -.9,-.2 0,-1.2 Z" fill="#ff7b29"/><path d="M0,-.42 C.46,.14 .46,.80 0,.94 C-.46,.80 -.46,.14 0,-.42 Z" fill="#ffe27a"/></g>`);
    void sh;

    // 9 Neighborhood Pitched-Roof Cottages (chimney, dark roof overhang, glowing yellow window)
    const cols = ["#c9554a", "#4f86c9", "#9a6bd6", "#c9559e", "#d6a23c", "#3fae8c", "#506ed6", "#42b5c9", "#d87a4a"];
    HOUSES.forEach(([x, z, ry], i) => {
      const tilt = (-ry * 180 / Math.PI * 0.22).toFixed(1);
      o.push(
        `<g transform="translate(${x} ${z}) rotate(${tilt})">` +
        `<ellipse cx=".4" cy="2.6" rx="5.2" ry="1.8" fill="#1d2b4f" opacity=".16"/>` +
        `<rect x="1.8" y="-4.6" width="1.35" height="2.4" rx=".25" fill="#5b4343" stroke="#1d2b4f" stroke-width=".3"/>` +
        `<ellipse cx="2.48" cy="-4.6" rx=".95" ry=".45" fill="#f7fbff"/>` +
        `<rect x="-4.1" y="-1.0" width="8.2" height="3.8" rx=".5" fill="${cols[i]}" stroke="#1d2b4f" stroke-width=".38"/>` +
        `<rect x="-2.9" y="-.1" width="1.65" height="1.5" rx=".25" fill="#ffe57a" stroke="#1d2b4f" stroke-width=".25"/>` +
        `<rect x="1.25" y="-.1" width="1.65" height="1.5" rx=".25" fill="#ffe57a" stroke="#1d2b4f" stroke-width=".25"/>` +
        `<rect x="-.7" y=".45" width="1.4" height="2.35" rx=".2" fill="#7a4a2e" stroke="#1d2b4f" stroke-width=".25"/>` +
        `<polygon points="-5.1,-.7 0,-4.4 5.1,-.7 4.4,.1 0,-3.1 -4.4,.1" fill="#3a293a" stroke="#1d2b4f" stroke-width=".35"/>` +
        `<polygon points="-4.5,-1.0 0,-4.15 4.5,-1.0 0,-3.3" fill="#f7fbff" opacity=".92"/>` +
        `</g>`
      );
    });

    // clustered peripheral pines cleanly inside margins
    const pineAt = (x, z, sc) => `<g transform="translate(${x.toFixed(1)} ${z.toFixed(1)}) scale(${sc})"><polygon points="0,-2.8 1.8,.6 -1.8,.6" fill="#2b7454" stroke="#1d2b4f" stroke-width=".3"/><polygon points="0,-2.8 1.0,-.8 -1.0,-.8" fill="#f7fbff" opacity=".9"/></g>`;
    [
      [-104, -59, 1.05], [-100, -61, 0.85], [-91, -61, 0.95], [-64, -62, 0.95], [-60, -60, 0.8],
      [-38, -62, 1.0], [-14, -61, 0.9], [14, -61, 0.95], [38, -62, 1.0], [63, -62, 0.9], [67, -60, 0.8],
      [91, -60, 0.95], [96, -58, 0.85],
      [-105, -34, 0.95], [-104, -15, 1.0], [-105, 18, 0.95], [-102, 21, 0.8], [-104, 44, 1.0], [-100, 64, 0.95], [-95, 66, 0.82],
      [-66, 68, 0.95], [-40, 68, 1.0], [-36, 70, 0.82], [-12, 68, 0.9], [16, 68, 0.95], [40, 69, 0.95], [68, 69, 0.95],
      [97, 64, 0.95], [102, 61, 0.82], [104, 46, 0.95], [104, 19, 0.9]
    ].forEach(([x, z, sc]) => o.push(pineAt(x, z, sc)));
    o.push("</g>");
    return `<svg viewBox="${MAPV.x} ${MAPV.z} ${MAPV.w} ${MAPV.h}" preserveAspectRatio="none" aria-hidden="true">${o.join("")}</svg>`;
  }
  const MAP_AT = {
    home: [0, -45.5], snowball: [-51, 51], snowman: [-86, 5.5], sled: [90, -18],
    fishing: [47, 52], cocoa: [37, 4.5], skating: [-18, 52], studio: [-56, -12],
    delivery: [88, 11], bakery: [82, 36], rideshop: [-25, -2.5]
  };
  const mapPos = (x, z) => `left:${((x - MAPV.x) / MAPV.w * 100).toFixed(2)}%;top:${((z - MAPV.z) / MAPV.h * 100).toFixed(2)}%`;
  function refreshMap(s) {
    const box = $("tmArt"); if (!box) return;
    if (!box.dataset.done) { box.innerHTML = mapSvg() + '<div id="tmSpots"></div><div class="tm-you" id="tmYou"><img alt="You are here"></div>'; box.dataset.done = "1"; }
    const spots = $("tmSpots"); spots.innerHTML = "";
    ["home"].concat(ENT_IDS).forEach((id) => {
      const pl = PLACES[id], unlocked = id === "home" || pl.shop || !SD.save || !SD.save.ownsGame || SD.save.ownsGame(id, s.player);
      const b = document.createElement("button"); b.dataset.id = id;
      b.className = "tm-spot" + (id !== "home" && unlocked && !s.mem.seen[id] ? " new" : "") + (!unlocked ? " st-locked" : "");
      b.style.cssText = mapPos(MAP_AT[id][0], MAP_AT[id][1]);
      b.innerHTML = `<span class="tm-ic" aria-hidden="true">${unlocked ? pl.icon : "🔒"}</span><span class="tm-lb">${U.esc(pl.name)}</span>`;
      b.onclick = () => { A.sfx.tap(); $("townMap").hidden = true; A.say(pl.name); Town.goTo(id); };
      spots.appendChild(b);
    });
    spots.querySelectorAll(".tm-lot").forEach((b) => b.remove());
    if (s.nbhd && SD.TownLayouts && typeof SD.TownLayouts.getLayout === "function") {
      const layout = SD.TownLayouts.getLayout(s.nbhd.layoutIdx || 0);
      const byLot = s.nbhd.byLot || {};
      layout.lots.forEach((geom) => {
        const entry = byLot[geom.lot_no];
        const occ = !!(entry && entry.occupied && entry.house);
        const isMine = occ && !!entry.house.is_mine;
        const label = occ
          ? (isMine ? "My House" : String(entry.house.owner_name || ("Lot " + (geom.lot_no + 1))).slice(0, 12))
          : ("Lot " + (geom.lot_no + 1));
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.lot = String(geom.lot_no);
        b.className = "tm-spot tm-lot" + (isMine ? " is-mine" : occ ? " is-occ" : " is-free");
        b.style.cssText = mapPos(geom.x, geom.z) + ";z-index:2;padding:3px 6px;min-height:36px;min-width:36px;font-size:11px;border-width:2px;" + (occ ? (isMine ? "background:#fff6cc;" : "background:#e8f2ff;") : "background:#e5f9ec;border-style:dashed;border-color:#2c7a4d;");
        b.setAttribute("aria-label", occ ? (label + ", Lot " + (geom.lot_no + 1)) : ("Free Lot " + (geom.lot_no + 1)));
        b.innerHTML = `<span class="tm-ic" aria-hidden="true" style="font-size:14px">${isMine ? "🏠" : occ ? "🏡" : "🌱"}</span><span class="tm-lb" style="font-size:10px">${U.esc(label)}</span>`;
        b.onclick = () => { A.sfx.tap(); $("townMap").hidden = true; A.say(label); Town.walkToPoint(geom.ent[0], geom.ent[1]); };
        spots.appendChild(b);
      });
    }
    mapGifts(s);
  }
  /** The presents on the map. A tap walks there; there is no hop to one. */
  function mapGifts(s) {
    s.mapGiftsOld = false;
    const spots = $("tmSpots"); if (!spots) return;
    spots.querySelectorAll(".tm-gift").forEach((b) => b.remove());
    s.gifts.forEach((g) => {
      if (g.gone) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "tm-gift"; b.setAttribute("aria-label", g.key === "door" ? theme().door : theme().map);
      b.style.cssText = mapPos(g.x, g.z) + ";position:absolute;transform:translate(-50%,-50%);z-index:3;width:44px;height:44px;padding:0;border:3px solid var(--ink);border-radius:50%;background:#ffe9a6;box-shadow:0 0 0 5px rgba(255,207,74,.55),0 3px 0 var(--ink);font-size:24px;line-height:1;cursor:pointer";
      b.innerHTML = '<span aria-hidden="true">' + theme().icon + "</span>";
      b.onclick = () => { A.sfx.tap(); $("townMap").hidden = true; if (st === s && !s.busy) walkTo(s, g.x, g.z, null, true); };
      spots.appendChild(b);
    });
  }
  function openMap() {
    const s = st; if (!s || s.busy || s.intro) return; A.sfx.tap(); hideCard(); stop(s); s.press = null; $("emoteWheel").hidden = true;
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    refreshMap(s); const p = s.kid.root.position, you = $("tmYou"); you.style.cssText = mapPos(p.x, p.z);
    try { you.firstChild.src = SD.Kid.portrait(s.kid.look, 88); } catch (e) {}
    again.lastChild.textContent = s.mem.seen.tour ? "Show me around again" : "Show me around";
    $("townMap").hidden = false; A.say("Where do you want to go?");
    const art = $("tmArt").getBoundingClientRect(), R = you.offsetWidth / 2 + 8, rects = Array.prototype.map.call(document.querySelectorAll("#tmSpots .tm-spot"), (b) => b.getBoundingClientRect());
    let mx = art.left + (p.x - MAPV.x) / MAPV.w * art.width, my = art.top + (p.z - MAPV.z) / MAPV.h * art.height; const x0 = mx, y0 = my;
    const hit = (x, y) => rects.find((r) => x > r.left - R && x < r.right + R && y > r.top - R && y < r.bottom + R);
    for (let i = 0, r; i < 40 && (r = hit(mx, my)); i++) { let dx = x0 - (r.left + r.right) / 2, dy = y0 - (r.top + r.bottom) / 2; if (Math.abs(dx) < 4 && Math.abs(dy) < 4) { dx = 1; dy = 0.4; } const d = Math.hypot(dx, dy); mx += dx / d * 8; my += dy / d * 8; }
    mx = U.clamp(mx, art.left + R, art.right - R); my = U.clamp(my, art.top + R, art.bottom - R);
    you.style.cssText = "left:" + (mx - art.left).toFixed(1) + "px;top:" + (my - art.top).toFixed(1) + "px";
  }
  const again = document.createElement("button");
  again.type = "button"; again.id = "tmTour"; again.className = "btn white small"; again.innerHTML = '<span aria-hidden="true">🦊</span><span></span>';
  again.onclick = () => { A.sfx.tap(); $("townMap").hidden = true; if (st) startTour(st, true); };
  $("tmClose").before(again);
  $("mapBtn").onclick = openMap;
  $("tmClose").onclick = () => { A.sfx.tap(); $("townMap").hidden = true; };
  $("townMap").addEventListener("pointerdown", (e) => { if (e.target.id === "townMap") $("townMap").hidden = true; });

  /* ---------------- Emotes + Persistent Snow Angel ---------------- */
  let emoteDismountToastShown = false;
  Town.emote = function (name) {
    const s = st; if (!s) return; const k = s.kid;
    if (name === "snowangel") {
      stop(s); s.steer = false; s.press = null; keys.u = keys.d = keys.l = keys.r = false;
    }
    if (s.ride && s.ride !== "boots") {
      Town.setRide("boots", true);
      if (!emoteDismountToastShown && SD.UI && SD.UI.toast) {
        emoteDismountToastShown = true;
        SD.UI.toast("Hopped off to emote! Tap Ride to hop back on");
      }
    }
    const ok = typeof k.emote === "function" && k.emote(name);
    if (!ok) {
      const fb = name === "spin" ? "spin" : (name === "backflip" || name === "waddle") ? "hop" : (name === "juggle" || name === "robot") ? "dance" : (name === "cheer" || name === "hop" || name === "wave" ? name : "wave");
      k.react(fb);
      if (name === "snowangel") placeSnowAngel(s, k.root.position.x, k.root.position.z, k.facing, s.dyn, k);
      if (typeof k.onEmote === "function") k.onEmote(name, k);
    }
    if (A.sfx && A.sfx.emote) A.sfx.emote(name);
    else if (name === "cheer") A.sfx.cheer && A.sfx.cheer();
    else A.sfx.pop && A.sfx.pop();
    if (name === "frostcomet") {
      emitSkySparkle(s, k.root.position.x, k.root.position.y + 1.1, k.root.position.z, 14);
    }
    if (name !== "wave") burst(s, k.root.position.x, 0.2, k.root.position.z, 8);
    if (SD.Ach && SD.Ach.track) try { SD.Ach.track("emote", { name }); } catch (e) {}
    s.lastEmote = name; if (Town.onEmote) Town.onEmote(name);
  };
  const rideBtn = $("rideBtn");
  if (rideBtn) rideBtn.onclick = () => {
    if (!st || st.busy || st.intro) return;
    A.sfx.tap();
    const ew = $("emoteWheel"); if (ew) ew.hidden = true;
    const rw = $("rideWheel");
    if (rw) {
      if (rw.hidden) refreshRides(st);
      rw.hidden = !rw.hidden;
    }
  };
  $("emoteBtn").onclick = () => {
    if (!st || st.busy) return;
    A.sfx.tap();
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    const w = $("emoteWheel"); w.hidden = !w.hidden;
  };
  const EMOTE_UI = { wave: ["👋", "Wave"], cheer: ["🙌", "Cheer"], clap: ["👏", "Clap"], dance: ["💃", "Dance"], thumbsup: ["👍", "Thumbs up"], hop: ["🐇", "Hop"], snowangel: ["❄️", "Snow angel"], frostcomet: ["☄️", "Frost Comet"] };
  const SHOP_EMOTES = [
    { id: "backflip", icon: "🤸", label: "Backflip", price: 30 },
    { id: "juggle", icon: "🤹", label: "Juggle", price: 45 },
    { id: "waddle", icon: "🐧", label: "Waddle", price: 35 },
    { id: "robot", icon: "🤖", label: "Robot", price: 50 },
    { id: "spin", icon: "🌀", label: "Super Spin", price: 40 }
  ];
  const SHOP_EMOTE_IDS = SHOP_EMOTES.map((e) => e.id);
  const SECRET_EMOTE_IDS = { frostcomet: true };
  const STARTER_EMOTE_IDS = (SD.Kid.EMOTES || ["wave", "cheer", "hop"]).filter((id) => !SHOP_EMOTE_IDS.includes(id) && !SECRET_EMOTE_IDS[id]);
  Town.emotes = STARTER_EMOTE_IDS.map((id) => ({
    id, icon: (EMOTE_UI[id] || ["😊"])[0], label: (EMOTE_UI[id] || [0, U.cap(id)])[1], locked: false, price: 0, shop: false
  })).concat(SHOP_EMOTES.map((e) => ({
    id: e.id, icon: e.icon, label: e.label, locked: false, price: e.price, shop: true
  }))).concat([
    { id: "frostcomet", icon: "☄️", label: "Frost Comet", locked: false, price: 0, shop: false, secretReward: true }
  ]);
  Town.refreshEmotes = function (player) {
    const w = $("emoteWheel"); if (!w) return; w.innerHTML = "";
    const p = player || (st && st.player) || (SD.save && SD.save.player);
    const owned = p && Array.isArray(p.owned) ? p.owned : [];
    const list = Town.emotes.filter((em) => em.secretReward ? owned.includes("emote:" + em.id) : (!em.shop || owned.includes("emote:" + em.id)));
    w.dataset.n = list.length;
    list.forEach((em) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "emote" + (em.locked ? " locked" : ""); b.dataset.emote = em.id; if (em.locked) b.setAttribute("aria-disabled", "true");
      b.innerHTML = '<span aria-hidden="true">' + em.icon + "</span>" + U.esc(em.label) + (em.locked ? '<i class="em-lock" aria-hidden="true">🔒' + (em.price ? " " + em.price : "") + "</i>" : "");
      b.onclick = () => {
        if (em.locked) { A.sfx.tap(); SD.UI.toast("Coming soon!"); return; }
        w.hidden = true; if (st && !st.busy) { stop(st); st.kid.faceTo(Math.atan2(E.camera.position.x - st.kid.root.position.x, E.camera.position.z - st.kid.root.position.z)); Town.emote(em.id); }
      };
      w.appendChild(b);
    });
  };
  Town.refreshEmotes();
  $("closetBtn").onclick = () => {
    const s = st; if (!s || s.busy || s.intro) return;
    A.sfx.tap();
    const ew = $("emoteWheel"); if (ew) ew.hidden = true;
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    if (s.opts.onCloset) s.opts.onCloset();
  };

  /* ---------------- Secrets + Interactives ---------------- */
  Town.addSecret = function (sec) {
    const i = secrets.findIndex((x) => x.id === sec.id); if (i >= 0) secrets.splice(i, 1);
    secrets.push(sec);
    if (st) { const found = !sec.repeat && st.mem.found.ids.includes(sec.id), o = { sec, found, obj: null }; if (!found) { o.obj = sec.make ? sec.make() : E.mesh(snowflakeGeo(), VM()); o.obj.position.set(sec.pos[0], 1.25, sec.pos[1]); st.dyn.add(o.obj); } st.secrets.push(o); }
    return sec;
  };
  Town.addInteractive = function (it) { const i = interactives.findIndex((x) => x.id === it.id); if (i >= 0) interactives.splice(i, 1); interactives.push(it); return it; };
  const flakeFound = (kid, sec, s) => {
    SD.UI.setCoins(s.player.coins, true); A.sfx.coin(); kid.react("cheer");
    const n = secrets.filter((x) => x.gold && s.mem.found.ids.includes(x.id)).length, all = secrets.filter((x) => x.gold).length;
    SD.UI.toast(n >= all ? "You found every golden snowflake today! " + fmtDeltaWords(1) + "!" : `A golden snowflake! ${fmtDeltaWords(1)} (${n} of ${all})`);
    A.say(n >= all ? ["You found every golden snowflake today!", `Plus ${fmtSayAmount(1)}!`] : ["You found a golden snowflake!", `Plus ${fmtSayAmount(1)}!`]);
  };
  [["flake1", [-90.0, -24.0]], ["flake2", [86.0, 44.0]], ["flake3", [-38.0, 60.0]]].forEach(([id, pos]) => Town.addSecret({ id, pos, gold: true, coins: 1, onFind: flakeFound }));

  // Town bell on the gazebo
  Town.addInteractive({
    id: "bell", pos: [-6, 2.5, 32.8], stand: [-6, 30.8],
    build(dyn) {
      const g = new T3.Group(); g.position.set(-6, 3.2, 36 - 3.15);
      g.add(E.mesh(E.merge([{ g: cyl(0.03, 0.03, 0.4, 5), c: IRON, p: [0, -0.2, 0] }, { g: cyl(0.16, 0.36, 0.5, 12), c: 0xe2a51c, c2: 0xffe27a, p: [0, -0.62, 0] }, { g: dome(0.17, 10, 4), c: 0xffe27a, p: [0, -0.38, 0] }, { g: cyl(0.4, 0.38, 0.07, 12), c: 0xf2b82e, p: [0, -0.88, 0] }, { g: ball(0.09, 7, 5), c: 0x8a5a14, p: [0, -0.95, 0] }]), VM()));
      dyn.add(g); return g;
    },
    onUse(kid, o) { o.t = 2.2; A.sfx.ding(); setTimeout(() => A.sfx.ding(), 420); kid.react("cheer"); SD.UI.toast("Ding dong!"); },
    update(o, dt, t) { if (o.t > 0) { o.t -= dt; o.obj.rotation.z = Math.sin(t * 9) * 0.5 * Math.min(1, o.t); } else o.obj.rotation.z = 0; }
  });

  // Frosty in the player's front yard on Maple Crescent
  Town.addInteractive({
    id: "frosty", pos: [6.2, 1.5, -40.3], stand: [4.2, -40.3], block: [6.2, -40.3, 0.9, 2.4],
    build(dyn) {
      const g = new T3.Group(); g.position.set(6.2, 0, -40.3); g.rotation.y = -0.5;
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

  /* ---------------- Remotes (multiplayer) ----------------
     Two looks. Plain addRemote(id, look, name): the full kid, by level of detail (fakeRemotes, the perf tests).
     addRemote(id, look, name, { capsule: true, appearanceGrade, role, vis, seated }) with SD.Capsules loaded (js/net,
     only when neighborhoods is on or ?rt=loop): a greybox band capsule (k1 1.55 / g23 1.80 / g45 2.073 u, pivot at
     y = 0, facing +Z; the band comes from the appearance grade alone, never a question level) whose name shares ONE
     instanced atlas draw with every other capsule's. An invisible teacher (vis 1) gets nothing on screen at all.
     A remote stands where the other child's own game put it: no blocked()/nearestFree() here (that made them jump).
     They only lean apart, 0.9 u at 10 Hz, and not at all within 3 u of a door. They move on during a question card
     (E.onLiveUpdate): it holds this child's game, not the others. */
  const SEP_RADIUS = 0.9, SEP_HZ = 0.1;
  let remoteDoors = null;
  const placeDoors = () => Object.keys(PLACES).map((k) => PLACES[k].ent);
  /** The street's lot doors join the town's (SD.TownLayouts, D74): nobody is pushed aside in a doorway. */
  /** Shared-street porch audio (SD.PorchAudio): plays at most one jingle when standing on a porch, never street-wide. */
  Town.setPorchLots = function (lots, opts) {
    const s = st, PA = SD.PorchAudio;
    if (!s || !PA || typeof PA.create !== "function") return false;
    if (s.porchAudio && typeof s.porchAudio.setLots === "function") { s.porchAudio.setLots(lots || []); return true; }
    s.porchAudio = PA.create(Object.assign({
      lots: lots || [],
      audio: A,
      isEyesUp: () => !!(s.teacherMod && typeof s.teacherMod.isEyesUp === "function" && s.teacherMod.isEyesUp())
    }, opts || {}));
    return true;
  };
  /** Attach a live moderation controller (SD.TeacherMod) so porch audio & events respect Eyes Up / Ghost Mode. */
  Town.setTeacherMod = function (ctrl) { if (st) st.teacherMod = ctrl || null; return !!ctrl; };
  const NBHD_TREE_POS = { x: SQUARE.x + 6.0, z: SQUARE.z - 19.0 };
  const FW_PALETTE = [0xffd94a, 0xff5a7a, 0x4de0ff, 0x5ce68a, 0xb47cff, 0xfff6d6];
  const fwColTmp = new T3.Color();

  function ensureFireworkPool(s) {
    if (!s || !s.dyn) return null;
    if (s.fwPts) return s.fwPts;
    const NF = 180;
    const pos = new Float32Array(NF * 3), sa = new Float32Array(NF * 2), col = new Float32Array(NF * 3);
    const geo = new T3.BufferGeometry();
    geo.setAttribute("position", new T3.BufferAttribute(pos, 3));
    geo.setAttribute("sa", new T3.BufferAttribute(sa, 2));
    geo.setAttribute("col", new T3.BufferAttribute(col, 3));
    const pts = new T3.Points(geo, new T3.ShaderMaterial({
      uniforms: { uScale: E.uPointScale },
      transparent: true,
      depthWrite: false,
      blending: T3.NormalBlending,
      vertexShader: "uniform float uScale; attribute vec2 sa; attribute vec3 col; varying float vA; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = sa.x * uScale / max(0.1, -mv.z); vA = sa.y; vC = col; }",
      fragmentShader: "varying float vA; varying vec3 vC; void main(){ vec2 d = abs(gl_PointCoord - 0.5) * 2.0; float r = length(d); float star = max(0.0, 1.0 - (d.x + d.y) * 1.35 - min(d.x, d.y) * 4.2); float core = smoothstep(0.55, 0.02, r); float halo = smoothstep(1.0, 0.25, r) * 0.45; float a = clamp(core + star * 0.95 + halo, 0.0, 1.0) * vA; if (a < 0.02) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), core * 0.35), a); }"
    }));
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    pts.visible = false;
    s.fwPts = pts;
    s.fwV = [];
    for (let i = 0; i < NF; i++) s.fwV.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, grav: 3.4, size: 0.9 });
    s.fwI = 0;
    s.dyn.add(pts);
    return pts;
  }

  function launchFireworkBurst(s, cx, cy, cz, count, paletteOverride) {
    const pts = ensureFireworkPool(s);
    if (!pts || !s.fwV) return;
    const calm = !!(E.reduceMotion || (SD.save && SD.save.settings && SD.save.settings.calmMode));
    const n = calm ? Math.max(10, Math.floor((count || 32) * 0.45)) : (count || 36);
    const pa = pts.geometry.attributes.position, ca = pts.geometry.attributes.col, sa = pts.geometry.attributes.sa;
    const pal = Array.isArray(paletteOverride) && paletteOverride.length ? paletteOverride : FW_PALETTE;
    const baseHex = pal[Math.floor(Math.random() * pal.length)];
    const altHex = pal[(pal.indexOf(baseHex) + 1 + Math.floor(Math.random() * Math.max(1, pal.length - 1))) % pal.length];
    for (let i = 0; i < n; i++) {
      const k = s.fwI = (s.fwI + 1) % s.fwV.length;
      const v = s.fwV[k];
      const theta = (i / n) * Math.PI * 2 + U.rand(-0.1, 0.1);
      const elev = ((i % 5) - 2) * 0.34 + U.rand(-0.14, 0.14);
      const ring = (i % 3 === 0) ? 1.15 : 0.72 + (i % 2) * 0.25;
      const spd = (calm ? U.rand(3.0, 5.2) : U.rand(6.8, 11.4)) * ring;
      v.life = v.max = calm ? U.rand(1.6, 2.2) : U.rand(1.6, 2.5);
      v.vx = Math.cos(theta) * Math.cos(elev) * spd;
      v.vy = Math.sin(elev) * spd + (calm ? 0.5 : 1.4);
      v.vz = Math.sin(theta) * Math.cos(elev) * spd;
      v.grav = calm ? 0.9 : 2.3;
      v.size = calm ? U.rand(0.65, 1.0) : U.rand(0.75, 1.25);
      pa.setXYZ(k, cx + Math.cos(theta) * 0.6, cy + Math.sin(elev) * 0.5, cz + Math.sin(theta) * 0.6);
      sa.setXY(k, v.size, 1.0);
      fwColTmp.setHex(i % 2 === 0 ? baseHex : altHex);
      ca.setXYZ(k, fwColTmp.r, fwColTmp.g, fwColTmp.b);
    }
    pa.needsUpdate = true; ca.needsUpdate = true; sa.needsUpdate = true;
    pts.visible = true;
    if (SD.WinterVFX && typeof SD.WinterVFX.burstStars === "function") {
      try { SD.WinterVFX.burstStars(cx, cy, cz, calm ? 6 : 16); } catch (e) { /* optional */ }
    }
  }

  function emitTreeSparkles(s, tx, ty, tz, count) {
    const pts = ensureFireworkPool(s);
    if (!pts || !s.fwV) return;
    const pa = pts.geometry.attributes.position, ca = pts.geometry.attributes.col, sa = pts.geometry.attributes.sa;
    const n = count || 24;
    for (let i = 0; i < n; i++) {
      const k = s.fwI = (s.fwI + 1) % s.fwV.length;
      const v = s.fwV[k];
      const f = i / n;
      const ang = f * Math.PI * 6 + U.rand(-0.25, 0.25);
      const h = 1.8 + f * 6.8;
      const rad = 2.75 * (1 - f * 0.72) + U.rand(-0.2, 0.35);
      v.life = v.max = U.rand(1.1, 1.9);
      v.vx = Math.cos(ang) * U.rand(0.4, 1.3);
      v.vy = U.rand(0.6, 1.8);
      v.vz = Math.sin(ang) * U.rand(0.4, 1.3);
      v.grav = 0.35;
      v.size = U.rand(0.55, 0.95);
      pa.setXYZ(k, tx + Math.cos(ang) * rad, ty + h, tz + Math.sin(ang) * rad);
      sa.setXY(k, v.size, 1.0);
      fwColTmp.setHex(i % 3 === 0 ? 0xfff6cc : 0xffd24d);
      ca.setXYZ(k, fwColTmp.r, fwColTmp.g, fwColTmp.b);
    }
    pa.needsUpdate = true; ca.needsUpdate = true; sa.needsUpdate = true;
    pts.visible = true;
  }

  function emitLanternGlow(s, count) {
    const pts = ensureFireworkPool(s);
    if (!pts || !s.fwV || !s.kid) return;
    const kp = s.kid.root.position;
    const pa = pts.geometry.attributes.position, ca = pts.geometry.attributes.col, sa = pts.geometry.attributes.sa;
    let emitted = 0;
    for (let i = 0; i < LAMPS.length && emitted < (count || 10); i++) {
      const l = LAMPS[i];
      if (Math.hypot(l[0] - kp.x, l[1] - kp.z) > 65) continue;
      const k = s.fwI = (s.fwI + 1) % s.fwV.length;
      const v = s.fwV[k];
      v.life = v.max = U.rand(1.6, 2.8);
      v.vx = U.rand(-0.22, 0.22); v.vy = U.rand(0.45, 1.05); v.vz = U.rand(-0.22, 0.22);
      v.grav = -0.05; v.size = U.rand(0.65, 1.05);
      pa.setXYZ(k, l[0] + U.rand(-0.6, 0.6), groundHeight(l[0], l[1]) + 3.1 + U.rand(-0.3, 0.4), l[1] + U.rand(-0.6, 0.6));
      sa.setXY(k, v.size, 0.92);
      fwColTmp.setHex(0xffc95c).lerp(trailColB.setHex(0xfff4c2), Math.random());
      ca.setXYZ(k, fwColTmp.r, fwColTmp.g, fwColTmp.b);
      emitted++;
    }
    if (emitted > 0) {
      pa.needsUpdate = true; ca.needsUpdate = true; sa.needsUpdate = true;
      pts.visible = true;
    }
  }

  function ensureFallbackAurora(s) {
    if (!s || !s.dyn) return null;
    if (s.fallbackAurora) { s.fallbackAurora.visible = true; return s.fallbackAurora; }
    const g = new T3.Group();
    g.name = "sdFallbackAurora";
    const cols = [0x2ee8a6, 0x3ecfff, 0x9b6eff];
    const tex = E.canvasTex(256, 64, (c) => {
      const grd = c.createLinearGradient(0, 64, 0, 0);
      grd.addColorStop(0, "rgba(255,255,255,0)");
      grd.addColorStop(0.28, "rgba(255,255,255,0.85)");
      grd.addColorStop(0.65, "rgba(255,255,255,0.45)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = grd;
      c.fillRect(0, 0, 256, 64);
      const mask = c.createLinearGradient(0, 0, 256, 0);
      mask.addColorStop(0, "rgba(0,0,0,1)");
      mask.addColorStop(0.14, "rgba(0,0,0,0)");
      mask.addColorStop(0.86, "rgba(0,0,0,0)");
      mask.addColorStop(1, "rgba(0,0,0,1)");
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = mask;
      c.fillRect(0, 0, 256, 64);
    });
    for (let i = 0; i < 3; i++) {
      const geo = new T3.PlaneGeometry(180, 22, 24, 1);
      const pos = geo.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        const vx = pos.getX(vi);
        pos.setZ(vi, Math.sin(vx * 0.045 + i * 1.4) * 14);
        pos.setY(vi, pos.getY(vi) + Math.cos(vx * 0.032 + i) * 4.5);
      }
      const mat = new T3.MeshBasicMaterial({ map: tex, color: cols[i], transparent: true, opacity: 0.42 - i * 0.08, side: T3.DoubleSide, blending: T3.AdditiveBlending, depthWrite: false, fog: false });
      const m = new T3.Mesh(geo, mat);
      m.position.set(i * 14 - 8, 25 + i * 6, 98 + i * 16);
      m.renderOrder = -1;
      g.add(m);
    }
    s.dyn.add(g);
    s.fallbackAurora = g;
    return g;
  }

  function updateLiveEvents(s, dt, t) {
    if (!s || !s.liveEvents) return;
    const ev = s.liveEvents;
    const calm = !!(E.reduceMotion || (SD.save && SD.save.settings && SD.save.settings.calmMode));
    const tx = s.nbhd && s.nbhd.tree ? s.nbhd.tree.group.position.x : NBHD_TREE_POS.x;
    const tz = s.nbhd && s.nbhd.tree ? s.nbhd.tree.group.position.z : NBHD_TREE_POS.z;
    const ty = groundHeight(tx, tz);

    if (ev.aurora && ev.aurora.active) {
      ev.aurora.t += dt;
      if (s.fallbackAurora && s.fallbackAurora.visible && !calm) {
        s.fallbackAurora.children.forEach((m, i) => { m.position.y = 25 + i * 6 + Math.sin(t * 0.7 + i * 1.3) * 1.8; });
      }
      if (ev.aurora.t >= ev.aurora.dur) {
        ev.aurora.active = false;
        if (s.fallbackAurora) s.fallbackAurora.visible = false;
      }
    }

    if (ev.treeLighting && ev.treeLighting.active) {
      ev.treeLighting.t += dt;
      ev.treeLighting.sparkT -= dt;
      if (s.nbhd && s.nbhd.tree && s.nbhd.tree.star && !calm) {
        const sc = 1.0 + 0.16 * Math.abs(Math.sin(t * 6.5));
        s.nbhd.tree.star.scale.setScalar(sc);
      }
      if (!calm && ev.treeLighting.sparkT <= 0) {
        ev.treeLighting.sparkT = 0.22;
        const ang = t * 4.2;
        const h = 2.0 + ((ev.treeLighting.t * 2.4) % 6.4);
        const rad = 2.6 * (1 - (h - 2.0) / 8.5);
        emitSkySparkle(s, tx + Math.cos(ang) * rad, ty + h, tz + Math.sin(ang) * rad, 5);
      }
      if (ev.treeLighting.t >= ev.treeLighting.dur) {
        ev.treeLighting.active = false;
        if (s.nbhd && s.nbhd.tree && s.nbhd.tree.star) s.nbhd.tree.star.scale.setScalar(1);
      }
    }

    if (ev.fireworks && ev.fireworks.active) {
      ev.fireworks.t += dt;
      ev.fireworks.nextBurst -= dt;
      if (ev.fireworks.nextBurst <= 0) {
        ev.fireworks.nextBurst = calm ? 2.2 : 1.05;
        const bx = SQUARE.x + U.rand(-16, 18);
        const by = U.rand(9.5, 14.5);
        const bz = SQUARE.z + U.rand(6, 26);
        launchFireworkBurst(s, bx, by, bz, calm ? 16 : 34);
        if (A.sfx && A.sfx.sparkle && Math.random() < 0.45) try { A.sfx.sparkle(); } catch (e) {}
      }
      if (ev.fireworks.t >= ev.fireworks.dur) ev.fireworks.active = false;
    }

    if (ev.lanternWalk && ev.lanternWalk.active) {
      ev.lanternWalk.t += dt;
      ev.lanternWalk.sparkT -= dt;
      if (!calm && ev.lanternWalk.sparkT <= 0) {
        ev.lanternWalk.sparkT = 0.35;
        emitLanternGlow(s, 6);
      }
      if (ev.lanternWalk.t >= ev.lanternWalk.dur) ev.lanternWalk.active = false;
    }

    if (s.fwPts && s.fwV) {
      const pa = s.fwPts.geometry.attributes.position, sa = s.fwPts.geometry.attributes.sa;
      let any = false;
      for (let i = 0; i < s.fwV.length; i++) {
        const v = s.fwV[i];
        if (v.life <= 0) { sa.setXY(i, 0, 0); continue; }
        v.life -= dt;
        if (v.life <= 0) { sa.setXY(i, 0, 0); continue; }
        any = true;
        v.vy -= v.grav * dt;
        v.vx *= Math.max(0.85, 1 - dt * 0.9);
        v.vz *= Math.max(0.85, 1 - dt * 0.9);
        pa.setXYZ(i, pa.getX(i) + v.vx * dt, Math.max(0.15, pa.getY(i) + v.vy * dt), pa.getZ(i) + v.vz * dt);
        const k = Math.max(0, v.life / v.max);
        sa.setXY(i, v.size * (0.45 + 0.55 * k), k);
      }
      if (any) { pa.needsUpdate = true; sa.needsUpdate = true; }
      s.fwPts.visible = any;
    }
  }

  /** Apply a signed 0x8B street or moderation event via SD.TeacherMod / SD.StreetEvents (no coin payout client-side). */
  Town.applyLiveEvent = function (ev, serverNowS) {
    const s = st; if (!s || !ev) return false;
    if (s.teacherMod && typeof s.teacherMod.handleEvent === "function") {
      try { const r = s.teacherMod.handleEvent(ev); if (r && r.handled) return true; } catch (e) { SD.Diag.caught("teacher mod", e); }
    }
    const SE = SD.StreetEvents;
    const nowS = serverNowS != null ? serverNowS : (Date.now() / 1000);
    const kind = ev.kind || (SE && SE.KIND_NAMES && SE.KIND_NAMES[ev.k]);
    if (!kind) return false;
    if (!s.liveEvents) s.liveEvents = { aurora: null, treeLighting: null, fireworks: null, lanternWalk: null };
    const tx = s.nbhd && s.nbhd.tree ? s.nbhd.tree.group.position.x : NBHD_TREE_POS.x;
    const tz = s.nbhd && s.nbhd.tree ? s.nbhd.tree.group.position.z : NBHD_TREE_POS.z;
    const ty = groundHeight(tx, tz);

    if (kind === "flyby" && SD.save.player) { return startFlyby({ seed: ev.seed, ago: Math.max(0, nowS - (ev.t0 || nowS)) }); }
    if (kind === "squall") { if (!s.squall) startSquall(s); return true; }
    if (kind === "aurora") {
      if (E.cycleTimeOfDay) E.cycleTimeOfDay(false);
      if (E.env) E.env("twilight");
      if (SD.WeatherDirector) {
        try {
          if (typeof SD.WeatherDirector.setTimeOfDay === "function") SD.WeatherDirector.setTimeOfDay("twilight");
          if (typeof SD.WeatherDirector.setMood === "function") SD.WeatherDirector.setMood("aurora_twilight", 0.15);
        } catch (e) { /* optional */ }
      }
      let usedVfx = false;
      if (SD.WinterVFX && typeof SD.WinterVFX.setMood === "function") {
        try {
          const stats = typeof SD.WinterVFX.getStats === "function" ? SD.WinterVFX.getStats() : null;
          if ((!stats || !stats.mounted) && typeof SD.WinterVFX.mount === "function" && E.world) {
            SD.WinterVFX.mount(E.world, { mood: "aurora", instantMood: true });
          }
          SD.WinterVFX.setMood("aurora", { instant: true });
          usedVfx = !(stats && stats.lite) && !E.lite;
        } catch (e) { /* fallback below */ }
      }
      // Complement WinterVFX northern dome with a soft southern-horizon aurora curtain so aurora reads vividly facing south from spawn too.
      ensureFallbackAurora(s);
      s.liveEvents.aurora = { active: true, t: 0, dur: Math.max(10, Number(ev.dur) || 180), via: usedVfx ? "WinterVFX" : "fallback" };
      if (A.sfx) { if (A.sfx.sparkle) try { A.sfx.sparkle(); } catch (e) {} else if (A.sfx.chime) try { A.sfx.chime(); } catch (e) {} }
      SD.UI && SD.UI.toast && SD.UI.toast("Look up — the aurora is glowing!");
      return true;
    }
    if (kind === "lantern_walk") {
      s.liveEvents.lanternWalk = { active: true, t: 0, dur: Math.max(12, Number(ev.dur) || 240), sparkT: 0 };
      if (!s.lanternAnchorsAdded && SD.WinterVFX && typeof SD.WinterVFX.addGlowAnchor === "function") {
        s.lanternAnchorsAdded = true;
        for (let i = 0; i < LAMPS.length; i++) {
          const l = LAMPS[i];
          try { SD.WinterVFX.addGlowAnchor(l[0], groundHeight(l[0], l[1]) + 3.15, l[1], 2.2, 0xffc85c); } catch (e) { /* optional */ }
        }
      }
      emitLanternGlow(s, 12);
      if (A.sfx && A.sfx.chime) try { A.sfx.chime(); } catch (e) {}
      SD.UI && SD.UI.toast && SD.UI.toast("Lantern walk is glowing along the lane!");
      return true;
    }
    if (kind === "group_snowman") {
      SD.UI && SD.UI.toast && SD.UI.toast("Neighbors are gathering at the snowman yard!");
      return true;
    }
    if (kind === "tree_lighting") {
      const goal = (s.nbhd && s.nbhd.treeGoal) || 20;
      const lit = ev.arg != null ? ev.arg : goal;
      if (s.nbhd) Town.setNeighborhoodTree(lit, goal);
      for (let tier = 0; tier < 5; tier++) {
        const ang = tier * 1.25;
        const rad = 2.4 * (1 - tier * 0.16);
        emitSkySparkle(s, tx + Math.cos(ang) * rad, ty + 2.2 + tier * 1.5, tz + Math.sin(ang) * rad, 8);
      }
      emitTreeSparkles(s, tx, ty, tz, 26);
      if (SD.WinterVFX && typeof SD.WinterVFX.burstStars === "function") {
        try { SD.WinterVFX.burstStars(tx, ty + 6.8, tz, 24); } catch (e) { /* optional */ }
      }
      s.liveEvents.treeLighting = { active: true, t: 0, dur: 4.5, sparkT: 0.15 };
      if (A.sfx) {
        if (A.sfx.chime) try { A.sfx.chime(); } catch (e) {}
        if (A.sfx.sparkle) try { A.sfx.sparkle(); } catch (e) {}
      }
      SD.UI && SD.UI.toast && SD.UI.toast("The Neighborhood Tree is glowing bright!");
      return true;
    }
    if (kind === "goal_fireworks") {
      launchFireworkBurst(s, SQUARE.x + 11.5, ty + 11.2, SQUARE.z + 10, 36, [0xffd94a, 0xff5a7a]);
      launchFireworkBurst(s, SQUARE.x - 10.5, ty + 12.0, SQUARE.z + 16, 36, [0x4de0ff, 0xb47cff]);
      launchFireworkBurst(s, SQUARE.x + 1.5, ty + 13.0, SQUARE.z + 22, 34, [0x5ce68a, 0xffd94a]);
      s.liveEvents.fireworks = { active: true, t: 0, dur: Math.min(30, Math.max(8, Number(ev.dur) || 18)), nextBurst: 1.0 };
      if (A.sfx) {
        if (A.sfx.cheer) try { A.sfx.cheer(); } catch (e) {}
        if (A.sfx.sparkle) try { A.sfx.sparkle(); } catch (e) {}
      }
      SD.UI && SD.UI.toast && SD.UI.toast("Hooray for our neighborhood goal!");
      return true;
    }
    return false;
  };
  Town.liveEventState = function () {
    const ev = st && st.liveEvents;
    if (!ev) return { aurora: false, treeLighting: false, fireworks: false, lanternWalk: false };
    return {
      aurora: !!(ev.aurora && ev.aurora.active),
      auroraVia: ev.aurora ? ev.aurora.via : null,
      treeLighting: !!(ev.treeLighting && ev.treeLighting.active),
      fireworks: !!(ev.fireworks && ev.fireworks.active),
      lanternWalk: !!(ev.lanternWalk && ev.lanternWalk.active)
    };
  };
  Town.setStreetLayout = function (layoutIdx) {
    const L = SD.TownLayouts;
    remoteDoors = placeDoors();
    if (L && typeof L.allEntrances === "function" && layoutIdx != null) { try { remoteDoors = remoteDoors.concat(L.allEntrances(layoutIdx)); } catch (e) { SD.Diag.caught("street layout", e); } }
    return remoteDoors.length;
  };
  const capsulesOn = () => !!(SD.Capsules && typeof SD.Capsules.createCapsulePool === "function");
  Town.addRemote = function (id, look, name, opts) {
    const o = opts || {};
    if (o.vis === 1) { if (remotes.has(id)) Town.removeRemote(id); return null; }
    if (remotes.has(id)) Town.removeRemote(id);
    const usePixar = !!(SD.Kit && SD.Kit.enabled && !o.forceCapsule && look && typeof SD.Kit.kid === "function");
    const cap = !!o.capsule && !usePixar && capsulesOn();
    const r = { id, look: cap ? null : SD.Kid.normLook(look), name: String(name || "").slice(0, 14), x: PLACES.home.ent[0], z: PLACES.home.ent[1], f: 0, tx: 0, tz: 0, tf: 0, ox: 0, oz: 0, ph: remotes.size * 2.4 + 0.7, placed: false, kid: null, far: null, low: null, tier: -1, tag: null, full: false, emote: null, hop: 0, mv: 0, snowAngel: null,
      cap, capH: null, person: cap ? { role: o.role === "staff" || o.role === "teacher" ? "staff" : "student", appearance_grade: o.appearanceGrade != null ? o.appearanceGrade : o.appearance_grade, vis: o.vis === 1 ? 1 : 0, seated: !!o.seated } : null };
    r.tx = r.x; r.tz = r.z; remotes.set(id, r); if (st) mountRemote(r); return r;
  };
  Town.updateRemote = function (id, x, z, facing, emote) {
    const r = remotes.get(id); if (!r) return;
    if (x != null && z != null) { r.tx = x; r.tz = z; }
    if (facing != null) r.tf = facing;
    if (emote) r.emote = emote;
    if (!r.placed && x != null && z != null) {
      r.placed = true; r.x = x; r.z = z; r.f = r.tf;
      if (r.kid) r.kid.place(x, z, r.f);
      if (r.far) r.far.place(x, z, r.f);
    }
  };
  Town.remoteState = function (id) {
    const r = remotes.get(id); if (!r) return null;
    return { id: r.id, x: r.x, z: r.z, f: r.f, emote: r.emote, lastEmote: r.lastEmote || null, hop: r.hop || 0 };
  };
  Town.removeRemote = function (id) { const r = remotes.get(id); if (!r) return; unmountRemote(r); remotes.delete(id); };
  Town.remoteIds = () => Array.from(remotes.keys());
  Town.getLocalPose = function () {
    const s = st; if (!s || !s.kid) return null;
    const p = s.kid.root.position;
    return { x: p.x, z: p.z, yaw: s.kid.facing || 0, moving: !!(s.path || s.kid.goal) };
  };
  /** The capsule look shares one pool of geometries/materials and one name atlas for the whole visit. */
  function capKit(s) {
    if (!s.capKit) {
      const C = SD.Capsules, tier = E.lite || E.quality === "low" ? "low" : E.fx ? "high" : "mid";
      const big = !!(SD.Access && SD.Access.is && (SD.Access.is("largePrint") || SD.Access.is("highContrast")));
      s.capKit = { pool: C.createCapsulePool(T3), atlas: C.createNameTagAtlas(T3, { parent: s.dyn, tier, largePrint: big, highContrast: big }), items: [], proj: new T3.Vector3() };
    }
    return s.capKit;
  }
  /* ---------------- 10-Lot Neighborhood & Shared Tree (multiplayer) ---------------- */
  function freeSignTex(label) {
    const t = E.canvasTex(256, 96, (g) => {
      g.fillStyle = "#fdf8ec"; g.fillRect(6, 6, 244, 84);
      g.strokeStyle = "#2f7a4d"; g.lineWidth = 8; g.strokeRect(10, 10, 236, 76);
      g.fillStyle = "#1d2b4f"; g.font = '800 28px "Fredoka", "Andika", sans-serif';
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(label || "This lot is free!", 128, 48, 220);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; return t;
  }
  function noteSpriteTex() {
    const t = E.canvasTex(64, 64, (g) => {
      g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.fillStyle = "rgba(255,244,204,.94)"; g.fill();
      g.lineWidth = 4; g.strokeStyle = "#1d2b4f"; g.stroke();
      g.fillStyle = "#1d2b4f"; g.font = '800 34px system-ui, sans-serif';
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("♪", 32, 35);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; return t;
  }
  function parseHexColor(val, fallback) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val)) return parseInt(val.slice(1), 16);
    return fallback;
  }
  const MINE_DOOR_COLS = { classic: 0x2f8a57, holly: 0xb82938, gold: 0xdf9f28, starry: 0x243e80, candy: 0xd93a48 };
  const MINE_WREATH_COLS = { classic: 0x2f7d4d, berry: 0x24644a, gold: 0xffe270, snowflake: 0x82bde8, lights: 0x2f7d4d };
  const MINE_MAILBOX_COLS = { classic: 0x3a82d4, snowman: 0xe6f2ff, cocoa: 0xc83040, rocket: 0x7a4ff0 };

  function resolveCabinPorch(house, player) {
    if (!house || !house.is_mine) return (house && house.porch) || null;
    const raw = (player && player.porch) || (SD.save && SD.save.player && SD.save.player.porch) || (house && house.porch) || {};
    return SD.save && typeof SD.save.normPorch === "function" ? SD.save.normPorch(raw) : Object.assign({}, raw);
  }

  function buildOccupiedCabin(lot, house, player) {
    const g = new T3.Group();
    const gy = groundHeight(lot.x, lot.z);
    g.position.set(lot.x, gy, lot.z);
    g.rotation.y = lot.ry;
    const look = (house && house.look) || {};
    const isMine = !!(house && house.is_mine);
    const porch = resolveCabinPorch(house, player);
    const doorStyle = (isMine && porch && porch.door) || "classic";
    const wreathStyle = (isMine && porch && porch.wreath) || "classic";
    const lightsStyle = (isMine && porch && porch.lights) || (porch && porch.lights === true ? "warm" : null);
    const lanternStyle = (isMine && porch && porch.lantern) || "classic";
    const mailboxStyle = (isMine && porch && porch.mailbox) || "classic";
    const iciclesStyle = (isMine && porch && porch.icicles) || "none";
    const wallCol = parseHexColor(look.colour, 0x4e8cd9);
    const roofCol = look.roof === "candy" ? 0xc94f5d : look.roof === "aurora" ? 0x2f5f7a : look.roof === "star" ? 0x324268 : 0x5d4536;
    const shutterCol = look.colour === "#3c9a68" ? 0x8f3f3a : 0x2f7d52;
    const doorCol = isMine ? (MINE_DOOR_COLS[doorStyle] || 0x2f8a57) : 0xb33f3f;
    const wreathCol = isMine ? (MINE_WREATH_COLS[wreathStyle] || 0x2f7d4d) : 0x2f7d4d;
    const mbCol = isMine ? (MINE_MAILBOX_COLS[mailboxStyle] || 0x3a82d4) : 0xd93a48;
    const parts = [
      // Stone plinth & timber cabin walls (uniform 10x5 lot footprint, front +Z)
      { g: box(7.0, 0.42, 4.4), c: 0x8a95a8, p: [0, 0.21, -0.3] },
      { g: box(6.6, 2.75, 4.0), c: wallCol, p: [0, 1.78, -0.3] },
      // Gabled front & back wall triangles (simple pitched prism via rotated ridge cap + side slabs)
      { g: box(6.6, 1.15, 2.0), c: wallCol, p: [0, 3.65, -0.3] },
      { g: box(6.6, 0.65, 1.0), c: wallCol, p: [0, 4.45, -0.3] },
      // Pitched cozy roof slabs with generous snowy eaves (matches town's home cabin aesthetic)
      { g: box(7.5, 0.24, 3.3), c: roofCol, p: [0, 3.72, -1.62], r: [-0.62, 0, 0] },
      { g: box(7.5, 0.24, 3.3), c: roofCol, p: [0, 3.72, 1.02], r: [0.62, 0, 0] },
      { g: box(7.6, 0.24, 3.35), c: 0xf4f8ff, p: [0, 3.92, -1.66], r: [-0.62, 0, 0] },
      { g: box(7.6, 0.24, 3.35), c: 0xf4f8ff, p: [0, 3.92, 1.06], r: [0.62, 0, 0] },
      // Rounded snow ridge beam along peak
      { g: cyl(0.24, 0.24, 7.62, 8), c: 0xffffff, p: [0, 4.88, -0.3], r: [0, 0, Math.PI / 2] },
      // Brick chimney with snow collar
      { g: box(0.76, 1.85, 0.76), c: 0x8f4d43, p: [2.1, 4.55, -1.1] },
      { g: box(0.92, 0.22, 0.92), c: 0xeff5ff, p: [2.1, 5.52, -1.1] },
      // Corner trim boards
      { g: box(0.18, 2.75, 0.18), c: 0xf5efe2, p: [-3.28, 1.78, 1.68] },
      { g: box(0.18, 2.75, 0.18), c: 0xf5efe2, p: [3.28, 1.78, 1.68] },
      { g: box(0.18, 2.75, 0.18), c: 0xf5efe2, p: [-3.28, 1.78, -2.28] },
      { g: box(0.18, 2.75, 0.18), c: 0xf5efe2, p: [3.28, 1.78, -2.28] },
      // Wooden front porch deck, posts, steps, awning with snow cap
      { g: box(4.6, 0.28, 1.95), c: 0x8f623d, p: [0, 0.14, 2.68] },
      { g: box(1.9, 0.18, 0.85), c: 0x8f623d, p: [0, 0.09, 4.02] },
      { g: cyl(0.11, 0.11, 2.22, 6), c: 0x6f4b2f, p: [-2.05, 1.25, 3.45] },
      { g: cyl(0.11, 0.11, 2.22, 6), c: 0x6f4b2f, p: [2.05, 1.25, 3.45] },
      { g: box(4.8, 0.18, 2.1), c: roofCol, p: [0, 2.38, 2.62], r: [0.16, 0, 0] },
      { g: box(4.9, 0.18, 2.15), c: 0xf4f8ff, p: [0, 2.52, 2.64], r: [0.16, 0, 0] },
      // Front door (+Z) with wreath (reflects player.porch on is_mine lot)
      { g: box(1.22, 2.02, 0.16), c: doorCol, p: [0, 1.26, 1.72] },
      { g: new T3.TorusGeometry(0.28, 0.08, 6, 12), c: wreathCol, p: [0, 1.68, 1.84] },
      // Window shutters + sills
      { g: box(0.24, 1.0, 0.14), c: shutterCol, p: [-2.68, 1.98, 1.72] },
      { g: box(0.24, 1.0, 0.14), c: shutterCol, p: [-1.34, 1.98, 1.72] },
      { g: box(1.48, 0.14, 0.24), c: 0xf5efe2, p: [-2.01, 1.44, 1.76] },
      { g: box(0.24, 1.0, 0.14), c: shutterCol, p: [1.34, 1.98, 1.72] },
      { g: box(0.24, 1.0, 0.14), c: shutterCol, p: [2.68, 1.98, 1.72] },
      { g: box(1.48, 0.14, 0.24), c: 0xf5efe2, p: [2.01, 1.44, 1.76] },
      // Cozy side bushes dusted with snow
      { g: ball(0.55, 7, 5), c: 0x2b7048, p: [-3.4, 0.48, 2.35], s: [1.1, 0.85, 1.0] },
      { g: ball(0.46, 7, 5), c: 0xf4f8ff, p: [-3.4, 0.72, 2.35], s: [1.0, 0.45, 0.9] },
      { g: ball(0.52, 7, 5), c: 0x2b7048, p: [3.35, 0.45, 2.25], s: [1.1, 0.85, 1.0] },
      { g: ball(0.43, 7, 5), c: 0xf4f8ff, p: [3.35, 0.68, 2.25], s: [1.0, 0.45, 0.9] },
      // Mailbox
      { g: cyl(0.06, 0.06, 1.0, 5), c: 0x5f3d24, p: [2.4, 0.5, 4.55] },
      { g: box(0.38, 0.26, 0.52), c: mbCol, p: [2.4, 1.05, 4.55] }
    ];
    if (isMine && doorStyle === "candy") {
      parts.push({ g: box(0.22, 1.88, 0.18), c: 0xfff8f5, p: [-0.26, 1.26, 1.72] }, { g: box(0.22, 1.88, 0.18), c: 0xfff8f5, p: [0.26, 1.26, 1.72] });
    }
    const shell = E.mesh(E.merge(parts), VM());
    g.add(shell);
    // Porch lights, flanking lanterns, and icicles (always visible, including over Kit shell)
    const porchGlow = [];
    if (lightsStyle && PORCH_LIGHT_COLS[lightsStyle]) {
      const pal = PORCH_LIGHT_COLS[lightsStyle];
      for (let li = 0; li < 9; li++) {
        const lx = -2.1 + li * 0.525;
        const sag = Math.sin((li / 8) * Math.PI) * 0.08;
        porchGlow.push({ g: new T3.OctahedronGeometry(0.095, 0), c: pal[li % pal.length], p: [lx, 2.18 - sag, 3.68] });
      }
    }
    if (isMine) {
      const lc = LANTERN_COLS[lanternStyle] || LANTERN_COLS.classic;
      [-0.95, 0.95].forEach((lx) => {
        porchGlow.push({ g: box(0.2, 0.28, 0.2), c: lc[2], c2: lc[3], p: [lx, 1.88, 1.88] });
      });
      if (iciclesStyle === "ice" || iciclesStyle === "rainbow") {
        const rCols = [0xff4d6d, 0xff9e3d, 0xffe64d, 0x52e07c, 0x45c4ff, 0xa270ff];
        for (let ii = 0; ii < 9; ii++) {
          const ix = -2.0 + ii * 0.5;
          const ic = iciclesStyle === "rainbow" ? rCols[ii % rCols.length] : 0xb6e4ff;
          porchGlow.push({ g: cone(0.048, 0.28, 5), c: ic, p: [ix, 2.04, 3.64], r: [Math.PI, 0, 0] });
        }
      }
    }
    if (porchGlow.length) {
      const porchMesh = E.mesh(E.merge(porchGlow), GLOW());
      porchMesh.name = "sdCabinPorchLights";
      g.add(porchMesh);
    }
    g.userData.porchApplied = isMine ? { door: doorStyle, wreath: wreathStyle, lights: lightsStyle, lantern: lanternStyle, icicles: iciclesStyle, mailbox: mailboxStyle } : null;
    // Warm glowing front windows with cross mullions
    const winMat = new T3.MeshBasicMaterial({ color: 0xffe494 });
    const mulMat = new T3.MeshBasicMaterial({ color: 0xf5efe2 });
    [-2.01, 2.01].forEach((wx) => {
      const w = new T3.Mesh(box(1.06, 0.92, 0.14), winMat);
      w.position.set(wx, 1.98, 1.71);
      g.add(w);
      const vBar = new T3.Mesh(box(0.07, 0.92, 0.17), mulMat); vBar.position.set(wx, 1.98, 1.71); g.add(vBar);
      const hBar = new T3.Mesh(box(1.06, 0.07, 0.17), mulMat); hBar.position.set(wx, 1.98, 1.71); g.add(hBar);
    });
    // Owner nameplate sprite
    const label = (house && house.is_mine) ? "My House" : String((house && (house.owner_name || house.owner_id)) || ("Lot " + (lot.lot_no + 1))).slice(0, 14);
    const nameSp = new T3.Sprite(new T3.SpriteMaterial({ map: tagTex(label), transparent: true, depthWrite: false }));
    nameSp.scale.set(2.8, 0.7, 1); nameSp.position.set(0, 5.95, 0); nameSp.renderOrder = 5;
    g.add(nameSp);
    // Floating ♪ porch jingle indicator clearly above the porch roof edge
    let noteSp = null;
    if (house && house.jingle) {
      noteSp = new T3.Sprite(new T3.SpriteMaterial({ map: noteSpriteTex(), transparent: true, depthWrite: false }));
      noteSp.scale.set(1.05, 1.05, 1); noteSp.position.set(2.6, 3.45, 3.55); noteSp.renderOrder = 6;
      g.add(noteSp);
    }
    // Optional Pixar home kit shell upgrade when ?kit=1 is active (prefers KitBridge lifted 1-draw mesh, falls back to Kit.instance)
    const kitRefs = [];
    if (SD.Kit && SD.Kit.enabled && SD.KitBridge && typeof SD.KitBridge.buildKitHouseMesh === "function") {
      SD.KitBridge.buildKitHouseMesh(look, { lod: 1, scale: 0.84 }).then((mesh) => {
        if (!mesh || !g.parent) return;
        mesh.position.set(0, 0, -0.3);
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        g.add(mesh);
        kitRefs.push(mesh);
        shell.visible = false;
      }).catch(() => { /* keep procedural cabin */ });
    } else if (SD.Kit && SD.Kit.enabled && typeof SD.Kit.asset === "function" && typeof SD.Kit.instance === "function") {
      const roofId = "home_roof." + (["plain", "woolhat", "candy", "star", "aurora", "rainbow", "toadstool", "icecrown"].includes(look.roof) ? look.roof : "plain");
      Promise.all([
        SD.Kit.asset("home_body.s" + (look.tier >= 3 ? "2" : "1")),
        SD.Kit.asset(roofId),
        SD.Kit.asset("home_porch.lit")
      ]).then((assets) => {
        if (!g.parent) return;
        const kitGrp = new T3.Group();
        assets.forEach((a) => { if (a && a.lods && a.lods.length) kitGrp.add(SD.Kit.instance(a)); });
        if (!kitGrp.children.length) return;
        kitGrp.position.set(0, 0, -0.3);
        g.add(kitGrp);
        kitRefs.push(kitGrp);
        shell.visible = false;
      }).catch(() => { /* keep procedural cabin */ });
    }
    return { group: g, nameSp, noteSp, baseNoteY: 3.45, kitRefs };
  }
  function buildFreePlot(lot) {
    const g = new T3.Group();
    const gy = groundHeight(lot.x, lot.z);
    g.position.set(lot.x, gy, lot.z);
    g.rotation.y = lot.ry;
    const parts = [
      // Soft snowy pad marking the free yard
      { g: box(9.8, 0.14, 4.9), c: 0xe6f2ff, p: [0, 0.05, 0] },
      // Post-and-rail fence with open front gate (matches SD.TownLayouts.EMPTY_PLOT_BASE)
      { g: box(10.0, 0.1, 0.12), c: 0x8f623d, p: [0, 0.42, -2.5] },
      { g: box(10.0, 0.1, 0.12), c: 0x8f623d, p: [0, 0.86, -2.5] },
      { g: box(0.12, 0.1, 5.0), c: 0x8f623d, p: [-5.0, 0.42, 0] },
      { g: box(0.12, 0.1, 5.0), c: 0x8f623d, p: [-5.0, 0.86, 0] },
      { g: box(0.12, 0.1, 5.0), c: 0x8f623d, p: [5.0, 0.42, 0] },
      { g: box(0.12, 0.1, 5.0), c: 0x8f623d, p: [5.0, 0.86, 0] },
      { g: box(3.7, 0.1, 0.12), c: 0x8f623d, p: [-3.15, 0.42, 2.5] },
      { g: box(3.7, 0.1, 0.12), c: 0x8f623d, p: [-3.15, 0.86, 2.5] },
      { g: box(3.7, 0.1, 0.12), c: 0x8f623d, p: [3.15, 0.42, 2.5] },
      { g: box(3.7, 0.1, 0.12), c: 0x8f623d, p: [3.15, 0.86, 2.5] },
      // Sign post
      { g: cyl(0.08, 0.08, 1.5, 6), c: 0x6f4b2f, p: [0, 0.75, 2.5] }
    ];
    [[-5, -2.5], [0, -2.5], [5, -2.5], [-5, 0], [5, 0], [-5, 2.5], [-1.3, 2.5], [1.3, 2.5], [5, 2.5]].forEach(([px, pz]) => {
      parts.push({ g: box(0.18, 1.05, 0.18), c: 0x734e30, p: [px, 0.525, pz] });
    });
    g.add(E.mesh(E.merge(parts), VM()));
    const signSp = new T3.Sprite(new T3.SpriteMaterial({ map: freeSignTex("This lot is free!"), transparent: true, depthWrite: false }));
    signSp.scale.set(2.9, 1.08, 1); signSp.position.set(0, 1.95, 2.65); signSp.renderOrder = 5;
    g.add(signSp);
    return { group: g, signSp };
  }
  function makeStarGeo(outerR, innerR, depth) {
    const sh = new T3.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    sh.closePath();
    const g = new T3.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.25, bevelSize: outerR * 0.05, bevelSegments: 1 });
    g.center();
    return g;
  }
  function buildNeighborhoodTree(lights, goal) {
    // Positioned cleanly on the open north-east snow green with an unobstructed sightline from spawn view (clear of foreground pine at 16.2,-15.6).
    const tx = NBHD_TREE_POS.x, tz = NBHD_TREE_POS.z;
    const g = new T3.Group();
    g.position.set(tx, groundHeight(tx, tz), tz);
    // Layered evergreen pine with tucked natural snow tufts + soft drift dome base (matches town's pine silhouette).
    const parts = [
      { g: ball(1.0, 14, 8), c: 0xecf4ff, p: [0, 0.02, 0], s: [3.2, 0.42, 3.2] },
      { g: cyl(0.42, 0.58, 1.9, 8), c: 0x6b472b, p: [0, 0.95, 0] },
      { g: cone(2.85, 2.9, 10), c: 0x1d5d3b, p: [0, 2.65, 0] },
      { g: cone(2.25, 2.55, 10), c: 0x246f47, p: [0, 4.35, 0] },
      { g: cone(1.6, 2.15, 10), c: 0x2d8253, p: [0, 5.95, 0] },
      { g: cone(0.98, 1.55, 10), c: 0x35945f, p: [0, 7.1, 0] },
      // Soft tucked snow tufts along tier crests (no flat frisbee collars)
      { g: cone(1.05, 0.72, 10), c: 0xf6faff, p: [0, 7.58, 0] },
      { g: new T3.TorusGeometry(2.05, 0.075, 6, 18), c: 0xffd24d, p: [0, 2.45, 0], r: [Math.PI / 2, 0, 0] },
      { g: new T3.TorusGeometry(1.5, 0.065, 6, 16), c: 0xffd24d, p: [0, 4.18, 0], r: [Math.PI / 2, 0, 0] },
      { g: new T3.TorusGeometry(0.96, 0.055, 6, 14), c: 0xffd24d, p: [0, 5.72, 0], r: [Math.PI / 2, 0, 0] }
    ];
    // Natural drooping snow pillows tucked around each green tier
    [[2.12, 1.92, 0.44, 7, 0], [1.62, 3.65, 0.36, 6, 0.4], [1.1, 5.3, 0.28, 5, 0.8]].forEach(([rad, y, sz, n, off]) => {
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        parts.push({ g: ball(sz, 7, 5), c: 0xf4f8ff, p: [Math.cos(a) * rad, y, Math.sin(a) * rad], s: [1.35, 0.48, 1.15] });
      }
    });
    const procTree = E.mesh(E.merge(parts), VM());
    g.add(procTree);
    const kitRefs = [];
    if (SD.Kit && SD.Kit.enabled && SD.KitLandmarks && typeof SD.KitLandmarks.upgradeNeighborhoodTree === "function") {
      SD.KitLandmarks.upgradeNeighborhoodTree(g, procTree, kitRefs);
    }
    g.add(E.blobShadow(3.0));
    // Real 5-point beveled golden star topper with crisp dark rim
    const starMat = new T3.MeshBasicMaterial({ color: lights >= goal ? 0xffe866 : 0xffcf4a });
    const star = new T3.Mesh(makeStarGeo(0.72, 0.32, 0.16), starMat);
    star.position.set(0, 8.32, 0);
    g.add(star);
    const starRim = new T3.Mesh(makeStarGeo(0.82, 0.38, 0.18), new T3.MeshBasicMaterial({ color: 0x1d2b4f, side: T3.BackSide }));
    starRim.position.set(0, 8.32, 0);
    g.add(starRim);
    const bulbGeo = new T3.SphereGeometry(0.18, 7, 6);
    const bulbs = [];
    const total = Math.max(6, Math.min(30, goal || 20));
    const onColors = [0xffd966, 0xff5f6b, 0x5cc4ff, 0x73e084];
    for (let i = 0; i < total; i++) {
      const f = i / total;
      const y = 2.0 + f * 4.9;
      const rad = 2.42 * (1 - f * 0.72);
      const ang = i * 2.39996;
      const mat = new T3.MeshBasicMaterial({ color: i < lights ? onColors[i % onColors.length] : 0x5c6d86 });
      const b = new T3.Mesh(bulbGeo, mat);
      b.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      g.add(b);
      bulbs.push(b);
    }
    return { group: g, star, starMat, bulbs, lights: lights || 0, goal: total, kitRefs };
  }
  function unmountNeighborhood(s) {
    s = s || st;
    const n = s && s.nbhd;
    if (!n) return;
    // Detach shared SD.Kit instances BEFORE E.dispose(n.root) so cached GLB geometries/materials are never disposed.
    if (n.kitGroups && n.kitGroups.length) {
      for (let i = 0; i < n.kitGroups.length; i++) {
        const list = n.kitGroups[i];
        for (let j = 0; j < list.length; j++) {
          const kg = list[j];
          if (kg && kg.parent) kg.parent.remove(kg);
        }
      }
      n.kitGroups.length = 0;
    }
    n.tags.forEach((sp) => { try { disposeTag(sp); } catch (e) { /* ignore */ } });
    n.tags.length = 0;
    if (n.root) { try { E.dispose(n.root); } catch (e) { /* ignore */ } }
    s.nbhd = null;
    if (STATIC && STATIC.pilotNeighbors) STATIC.pilotNeighbors.visible = true;
    if (s && s.player) refreshMap(s);
  }
  function refreshMineNeighborhoodCabin(s, player) {
    const n = s && s.nbhd;
    if (!n || n.myLot == null || !n.root) return false;
    const L = SD.TownLayouts;
    const entry = n.byLot && n.byLot[n.myLot];
    if (!L || !entry || !entry.occupied || !entry.house || !entry.house.is_mine) return false;
    const old = n.myCabin;
    if (old) {
      if (old.kitRefs) {
        for (let i = 0; i < old.kitRefs.length; i++) {
          const kg = old.kitRefs[i];
          if (kg && kg.parent) kg.parent.remove(kg);
        }
        old.kitRefs.length = 0;
      }
      if (old.nameSp) {
        const ti = n.tags.indexOf(old.nameSp);
        if (ti >= 0) n.tags.splice(ti, 1);
        try { disposeTag(old.nameSp); } catch (e) {}
      }
      if (old.noteSp) {
        const ni = n.tags.indexOf(old.noteSp);
        if (ni >= 0) n.tags.splice(ni, 1);
        for (let k = n.noteSprites.length - 1; k >= 0; k--) {
          if (n.noteSprites[k] && n.noteSprites[k].sp === old.noteSp) n.noteSprites.splice(k, 1);
        }
        try { disposeTag(old.noteSp); } catch (e) {}
      }
      if (old.group && old.group.parent) { try { E.dispose(old.group); } catch (e) {} }
    }
    const geom = L.getLot(n.layoutIdx, n.myLot);
    const rebuilt = buildOccupiedCabin(geom, entry.house, player || s.player);
    n.root.add(rebuilt.group);
    n.myCabin = rebuilt;
    n.myPorchApplied = rebuilt.group.userData.porchApplied || null;
    if (rebuilt.nameSp) n.tags.push(rebuilt.nameSp);
    if (rebuilt.kitRefs) n.kitGroups.push(rebuilt.kitRefs);
    if (rebuilt.noteSp) { n.tags.push(rebuilt.noteSp); n.noteSprites.push({ sp: rebuilt.noteSp, y0: rebuilt.baseNoteY, ph: n.myLot * 0.9 }); }
    return true;
  }
  /** Render all 10 neighborhood house lots + Shared Neighborhood Tree when neighborhoods !== "off" or ?rt=loop. */
  Town.mountNeighborhood = function (lots, houses, opts) {
    const s = st, L = SD.TownLayouts;
    if (!s || !L) return false;
    unmountNeighborhood(s);
    if (STATIC && STATIC.pilotNeighbors) STATIC.pilotNeighbors.visible = false;
    const o = opts || {};
    const curPlayer = o.player || s.player || (SD.save && SD.save.player) || null;
    const layoutIdx = L.normalizeLayoutIdx(o.layoutIdx || 0);
    const layout = L.getLayout(layoutIdx);
    const root = new T3.Group();
    root.name = "sdNeighborhood";
    const tags = [], noteSprites = [], kitGroups = [];
    let cabins = 0, freePlots = 0, myLot = null, myCabin = null, myPorchApplied = null;
    const byLot = {};
    const src = Array.isArray(lots) && lots.length ? lots : (Array.isArray(houses) ? houses : []);
    for (let i = 0; i < src.length; i++) {
      const e = src[i];
      if (!e) continue;
      const k = e.lot != null ? e.lot : (e.lot_no != null ? e.lot_no : i);
      byLot[k] = e;
    }
    for (let lotNo = 0; lotNo < layout.lots.length; lotNo++) {
      const geom = layout.lots[lotNo];
      const entry = byLot[lotNo];
      const occ = !!(entry && entry.occupied && entry.house);
      if (occ) {
        const c = buildOccupiedCabin(geom, entry.house, curPlayer);
        root.add(c.group);
        tags.push(c.nameSp);
        if (c.kitRefs) kitGroups.push(c.kitRefs);
        if (c.noteSp) { tags.push(c.noteSp); noteSprites.push({ sp: c.noteSp, y0: c.baseNoteY, ph: lotNo * 0.9 }); }
        if (entry.house.is_mine) {
          myLot = lotNo;
          myCabin = c;
          myPorchApplied = c.group.userData.porchApplied || null;
        }
        cabins++;
      } else {
        const fp = buildFreePlot(geom);
        root.add(fp.group);
        tags.push(fp.signSp);
        freePlots++;
      }
    }
    const tree = buildNeighborhoodTree(o.treeLights || 0, o.treeGoal || 20);
    if (tree.kitRefs) kitGroups.push(tree.kitRefs);
    root.add(tree.group);
    s.dyn.add(root);
    s.nbhd = { root, tags, noteSprites, kitGroups, tree, layoutIdx, cabins, freePlots, treeLights: tree.lights, treeGoal: tree.goal, byLot, myLot, myCabin, myPorchApplied };
    if (s.player) refreshMap(s);
    return true;
  };
  Town.walkToPoint = function (x, z) {
    const s = st; if (!s) return false;
    skipIntro(); hideCard(true);
    walkTo(s, x, z, null, true);
    return true;
  };
  Town.unmountNeighborhood = function () { unmountNeighborhood(st); };
  Town.setNeighborhoodTree = function (lights, goal) {
    const n = st && st.nbhd; if (!n || !n.tree) return false;
    const onColors = [0xffd966, 0xff6b6b, 0x6bc5ff, 0x7be08a];
    const lit = Math.max(0, Math.floor(Number(lights) || 0));
    const g = Math.max(1, Math.floor(Number(goal) || n.treeGoal || 20));
    n.treeLights = lit; n.treeGoal = g;
    n.tree.bulbs.forEach((b, i) => { b.material.color.setHex(i < lit ? onColors[i % onColors.length] : 0x5c6b82); });
    n.tree.starMat.color.setHex(lit >= g ? 0xffe866 : 0xffcf4a);
    return true;
  };
  Town.neighborhoodState = function () {
    const n = st && st.nbhd;
    if (!n) return { mounted: false, cabins: 0, freePlots: 0, treeLights: 0, treeGoal: 0, treePos: { x: NBHD_TREE_POS.x, z: NBHD_TREE_POS.z }, myLot: null, myPorchApplied: null };
    return {
      mounted: true,
      layoutIdx: n.layoutIdx,
      cabins: n.cabins,
      freePlots: n.freePlots,
      treeLights: n.treeLights,
      treeGoal: n.treeGoal,
      treePos: { x: n.tree.group.position.x, z: n.tree.group.position.z },
      myLot: n.myLot != null ? n.myLot : null,
      myPorchApplied: n.myPorchApplied || null
    };
  };

  function dropCapKit(s) {
    unmountNeighborhood(s);
    const k = s && s.capKit; if (!k) return;
    try { k.atlas.dispose(); } catch (e) { SD.Diag.caught("tag atlas", e); }
    try { k.pool.dispose(); } catch (e) { SD.Diag.caught("capsules", e); }
    k.items.length = 0; s.capKit = null;
  }
  /** A sprite name tag owns its canvas texture: free it by name (E.dispose alone left the canvas behind). */
  function disposeTag(tag) {
    const m = tag.material, map = m && m.map;
    if (map) { map.dispose(); if (map.image && map.image.width) { map.image.width = 0; map.image.height = 0; } m.map = null; }
    E.dispose(tag);
  }
  function mountRemote(r) {
    r.full = false; r.tier = -1; r.kid = r.far = null; r.snowAngel = null;
    if (r.cap) {
      const k = capKit(st);
      r.capH = k.pool.build(r.person, { phase: r.ph });
      if (r.capH) { st.dyn.add(r.capH.root); if (r.name) k.atlas.setTag(r.id, r.name, { isTeacher: r.person.role === "staff" }); }
      return;
    }
    r.low = lowFigure(r.look); r.low.visible = false; st.dyn.add(r.low);
    if (r.name) { r.tag = new T3.Sprite(new T3.SpriteMaterial({ map: tagTex(r.name), transparent: true, depthWrite: false })); r.tag.scale.set(2.3, 0.575, 1); r.tag.renderOrder = 6; st.dyn.add(r.tag); }
  }
  function unmountRemote(r) {
    if (r.capH) { r.capH.dispose(); r.capH = null; if (st && st.capKit) st.capKit.atlas.removeTag(r.id); }
    if (r.kid) { r.kid.dispose(); r.kid = null; } if (r.far) { r.far.dispose(); r.far = null; }
    if (r.low) { E.dispose(r.low); r.low = null; } if (r.tag) { disposeTag(r.tag); r.tag = null; }
    if (r.snowAngel) { E.dispose(r.snowAngel); r.snowAngel = null; }
    r.full = false;
  }
  const lodList = [], sepList = [], TAG_PX = [14 * 64 / 34, 22 * 64 / 34];
  /** Screen position of a capsule's tag point, for the atlas layout (pixels, y down). */
  function projectTag(it, out) {
    const k = st && st.capKit; if (!k) { out.visible = false; return; }
    const v = k.proj.set(it.x, it.y, it.z).project(E.camera);
    out.visible = v.z < 1 && v.z > -1; out.depth = 1 - v.z;
    out.sx = (v.x + 1) / 2 * window.innerWidth; out.sy = (1 - v.y) / 2 * window.innerHeight;
  }
  function updateRemotes(s, dt, t) {
    if (!remotes.size || st !== s) return;
    const kp = s.kid.root.position, cam = E.camera.position, C = SD.Capsules;
    s.lodT -= dt;
    if (s.lodT <= 0) {
      s.lodT = 0.4; lodList.length = 0; remotes.forEach((r) => { if (r.cap) return; r.d = Math.hypot(r.x - kp.x, r.z - kp.z); lodList.push(r); }); lodList.sort((a, b) => a.d - b.d);
      lodList.forEach((r, i) => {
        const tier = i < FULL_MAX && r.d < FULL_DIST ? 0 : i < KID_MAX ? 1 : 2;
        if (tier === r.tier) return;
        if (tier === 0 && !r.kid) r.kid = new SD.Kid.Kid(r.look, { parent: s.dyn, lod: 1 });
        if (tier === 1 && !r.far) r.far = new SD.Kid.Kid(r.look, { parent: s.dyn, lod: 2 });
        const K = tier === 0 ? r.kid : tier === 1 ? r.far : null;
        if (K) K.place(r.x, r.z, r.f);
        if (r.kid) r.kid.root.visible = tier === 0; if (r.far) r.far.root.visible = tier === 1; r.low.visible = tier === 2;
        r.tier = tier; r.full = tier === 0; r.mv = 0;
      });
    }
    // 10 Hz soft separation: offsets only (never blocks anyone), clamped to 0 near doors.
    s.sepT = (s.sepT || 0) - dt;
    if (s.sepT <= 0) {
      s.sepT = SEP_HZ; sepList.length = 0; remotes.forEach((r) => { if (r.low || r.capH) sepList.push(r); });
      if (!remoteDoors) remoteDoors = placeDoors();
      if (C && typeof C.solveSeparation === "function") C.solveSeparation(sepList, remoteDoors, { x: kp.x, z: kp.z }, { radius: SEP_RADIUS, maxOffset: SEP_RADIUS });
      else sepList.forEach((r) => { r.ox = r.oz = 0; });
    }
    const F = window.innerHeight / (2 * Math.tan(E.camera.fov * Math.PI / 360));
    let tags = 0; const kit = s.capKit;
    remotes.forEach((r) => {
      if (!r.low && !r.capH) return;
      const gx = r.tx + r.ox, gz = r.tz + r.oz;
      const dx = gx - r.x, dz = gz - r.z, d = Math.hypot(dx, dz);
      const K = r.tier === 0 ? r.kid : r.tier === 1 ? r.far : null;
      if (r.emote === "snowangel" && !r.cap) placeSnowAngel(r, r.x, r.z, r.f, s.dyn, K);
      if (K) {
        if (d > 12) K.place(gx, gz, r.tf);
        else if (d > 0.15) { K.speed = U.clamp(d / 0.3, 2.2, 9.5); if (!K.goal) K.goal = { x: gx, z: gz, r: NOOP }; else { K.goal.x = gx; K.goal.z = gz; } }
        else if (!K.goal) K.faceTo(r.tf);
        if (r.emote) { r.lastEmote = r.emote; if (typeof K.emote === "function") K.emote(r.emote); else K.react(/^(cheer|hop|wave|oops|sad)$/.test(r.emote) ? r.emote : "wave"); r.emote = null; }
        K.update(dt); r.x = K.root.position.x; r.z = K.root.position.z; r.f = K.facing;
        K.root.position.y = groundHeight(r.x, r.z);
      } else {
        if (d > 12) { r.x = gx; r.z = gz; } else { const k = Math.min(1, dt * 5); r.x += dx * k; r.z += dz * k; }
        if (d > 0.15) r.f += angDiff(Math.atan2(dx, dz), r.f) * Math.min(1, dt * 8); else r.f += angDiff(r.tf, r.f) * Math.min(1, dt * 8);
        r.mv += ((d > 0.15 ? 1 : 0) - r.mv) * Math.min(1, dt * 8);
        if (r.emote) {
          r.lastEmote = r.emote;
          r.hop = 0.55;
          if (!E.reduceMotion) emitSkySparkle(s, r.x, groundHeight(r.x, r.z) + 2.1, r.z, 5);
          r.emote = null;
        }
        if (r.hop > 0) r.hop -= dt;
        const ry = groundHeight(r.x, r.z), hopY = r.hop > 0 ? Math.sin((0.5 - r.hop) / 0.5 * Math.PI) * 0.5 : 0;
        if (r.capH) {
          C.updateCapsuleTransform(r.capH, r.x, ry, r.z, r.f, E.reduceMotion ? 0 : r.mv, hopY, t);
          if (kit && r.name) {
            const it = kit.items[tags] || (kit.items[tags] = { id: "", name: "", x: 0, y: 0, z: 0, dist: 0, isTeacher: false });
            it.id = String(r.id); it.name = r.name; it.isTeacher = r.person.role === "staff";
            it.x = r.x; it.y = ry + hopY + r.capH.spec.tagY; it.z = r.z; it.dist = Math.hypot(r.x - cam.x, it.y - cam.y, r.z - cam.z);
            tags++;
          }
        } else {
          r.low.position.set(r.x, ry + Math.abs(Math.sin(t * 9 + r.tx)) * 0.09 * r.mv + hopY, r.z); r.low.rotation.y = r.f;
        }
      }
      if (r.tag) {
        const ry = K ? K.root.position.y : r.low.position.y;
        const hy = ry + (SD.Kid.HEAD_Y || 2.1) + 0.72; r.tag.visible = Math.hypot(r.x - cam.x, r.z - cam.z) < 38;
        if (r.tag.visible) { const dc = Math.max(0.5, Math.hypot(r.x - cam.x, hy - cam.y, r.z - cam.z)), h = U.clamp(0.575 / dc * F, TAG_PX[0], TAG_PX[1]) * dc / F; r.tag.scale.set(h * 4, h, 1); r.tag.position.set(r.x, hy + h * 0.5, r.z); }
      }
    });
    if (kit) { kit.items.length = tags; kit.atlas.update(dt, kit.items, projectTag, window.innerWidth, window.innerHeight); }
    if (s.nbhd && s.nbhd.noteSprites && s.nbhd.noteSprites.length && !E.reduceMotion) {
      for (let i = 0; i < s.nbhd.noteSprites.length; i++) {
        const ns = s.nbhd.noteSprites[i];
        ns.sp.position.y = ns.y0 + Math.sin(t * 2.2 + ns.ph) * 0.14;
      }
    }
  }

  Town.stats = function () { const i = E.renderer.info.render; let full = 0; remotes.forEach((r) => { if (r.full) full++; }); return { calls: i.calls, triangles: i.triangles, remotes: remotes.size, full }; };

  /* ---------------- Test hooks ---------------- */
  const fake = [];
  Town.test = {
    walkTo(name) {
      const s = st; if (!s) return Promise.resolve(false); skipIntro();
      const sec = secrets.find((x) => x.id === name), pl = PLACES[name], to = Array.isArray(name) ? name : sec ? sec.pos : pl ? pl.ent : null; if (!to) return Promise.resolve(false);
      hideCard(true);
      return new Promise((r) => { if (pl) { s.armed[pl.id] = true; s.goal = pl.id; } else s.goal = null; walkTo(s, to[0], to[1], () => r(true)); if (pl) s.goal = pl.id; });
    },
    teleport(name, back) {
      const s = st, pl = PLACES[name]; if (!s || !pl) return false; skipIntro(); stop(s); hideCard(true);
      s.hideHint = true; hideHint(s);
      if (pl.id === "home") {
        s.kid.place(pl.ent[0], pl.ent[1], SPAWN_YAW); s.yaw = SPAWN_YAW; s.lastX = pl.ent[0]; s.lastZ = pl.ent[1]; snapCam(s); placePetNearKid(s); s.armed.home = true; return true;
      }
      const b = back == null ? 2.6 : back, f = Math.atan2(pl.dir[0], pl.dir[1]), q = nearestFree(pl.ent[0] - pl.dir[0] * b, pl.ent[1] - pl.dir[1] * b);
      s.kid.place(q[0], q[1], f); s.yaw = f; s.lastX = q[0]; s.lastZ = q[1]; snapCam(s); placePetNearKid(s); s.armed[pl.id] = true; return true;
    },
    place(x, z, yaw) { const s = st; if (!s) return; skipIntro(); stop(s); s.hideHint = true; hideHint(s); s.kid.place(x, z, yaw || 0); s.yaw = yaw || 0; s.lastX = x; s.lastZ = z; snapCam(s); placePetNearKid(s); },
    tap(x, z) { const s = st; if (!s) return; skipIntro(); s.hideHint = false; walkTo(s, x, z, null, true); },
    skipIntro,
    jump() { return Town.jump(); },
    ramp(idx) {
      const s = st; if (!s) return null;
      skipIntro(); stop(s); hideCard(true);
      s.hideHint = true; hideHint(s);
      const rm = RAMPS[((idx | 0) % RAMPS.length + RAMPS.length) % RAMPS.length];
      if (!s.ride || s.ride === "boots") applyRide(s, "skis");
      const sy = Math.sin(rm.yaw), cy = Math.cos(rm.yaw);
      const ax = rm.x - sy * (rm.len * 0.72), az = rm.z - cy * (rm.len * 0.72);
      s.kid.place(ax, az, rm.yaw);
      s.yaw = rm.yaw; s.lastX = ax; s.lastZ = az;
      s.rampCd = 0; s.jumpY = 0; s.jumpVy = 0; s.grounded = true;
      s.groundY = groundHeight(ax, az);
      snapCam(s); placePetNearKid(s);
      walkTo(s, rm.x + sy * (rm.len * 2.4), rm.z + cy * (rm.len * 2.4));
      return { idx: RAMPS.indexOf(rm), x: rm.x, z: rm.z, yaw: rm.yaw };
    },
    camera(m) { return Town.setCameraMode(m); },
    cameraLook(pos, look) { const s = st; if (!s) return false; s.cine = { p: pos, l: look }; snapCam(s); return true; },
    resetCamera() { const s = st; if (!s) return false; s.cine = null; snapCam(s); return true; },
    lookUp(on) { return toggleLookUp(on); },
    creekJump() {
      const s = st; if (!s) return false;
      skipIntro(); stop(s); hideCard(true);
      s.hideHint = true; hideHint(s);
      const yaw = Math.atan2(34 - 26, 33 - 36);
      s.kid.place(26, 36, yaw);
      s.yaw = yaw; s.lastX = 26; s.lastZ = 36;
      s.jumpY = 0; s.jumpVy = 0; s.grounded = true;
      s.groundY = groundHeight(26, 36);
      snapCam(s); placePetNearKid(s);
      Town.jump();
      s.creekJumpGoal = { x: 34, z: 33 };
      s.path = [{ x: 34, z: 33 }];
      s.onArrive = () => { s.creekJumpGoal = null; };
      s.kid.goal = null;
      return true;
    },
    santa(o) { if (!st) return false; skipIntro(); return startFlyby(Object.assign({ seed: U.randi(1, 1e9) }, o)); },
    flybyPlan: (seed) => { const p = flybyPlan(seed); return { spots: p.spots, secs: p.secs, limit: SANTA_WALK_SECS, dur: p.dur, drops: p.drops }; },
    /** Every colour used by what flies and falls, for the check that nothing of the holiday is left with Santa off. */
    santaColors() {
      const out = {}; if (!st) return out;
      [["flyer", st.santa && st.santa.obj], ["parcels", st.giftRig && st.giftRig.root]].forEach(([k, o]) => { out[k] = []; if (o) o.traverse((m) => { const c = m.geometry && m.geometry.attributes.color; for (let i = 0; c && i < c.count; i++) out[k].push([c.getX(i), c.getY(i), c.getZ(i)]); }); });
      return Object.assign(out, { kind: st.giftRig && st.giftRig.kind });
    },
    giftSpotOk: (x, z) => giftSpotOk(ci(x), cj(z)),
    santaState() {
      const s = st; if (!s) return null; const x = santaRec();
      return { day: x.day, p: x.p, t: x.t, due: x.due, last: x.last, n: x.n, door: x.door, orn: x.orn, fly: x.fly && { seed: x.fly.seed, at: x.fly.at }, took: !!x.fly && x.took === x.fly.seed, sleigh: s.santa ? (s.santa.plane ? "plane" : "santa") : null,
        gifts: s.gifts.filter((g) => !g.gone).map((g) => ({ key: g.key, x: g.x, z: g.z, landed: g.landed })), asking: s.asking, lookUpK: s.lookUpK, planned: !!santaPlan && santaPlan.seed === nextSeed(), outside: s.outside, wait: s.santaWait };
    },
    squall() { if (!st) return false; skipIntro(); startSquall(st); return true; },
    endSquall() { if (!st || !st.squall) return false; endSquall(st); return true; },
    lod(full, kids) { FULL_MAX = Town.FULL_MAX = full; KID_MAX = kids; if (st) st.lodT = 0; return [FULL_MAX, KID_MAX]; },
    fakeRemotes(n) {
      const s = st; fake.splice(0).forEach((f) => Town.removeRemote(f.id)); if (s && s.fakeT) { clearInterval(s.fakeT); s.fakeT = null; }
      if (!s || !n) return 0;
      const names = ["Ava", "Liam", "Mia", "Noah", "Zoe", "Eli", "Ruby", "Max", "Ivy", "Leo", "Nora", "Sam", "Lily", "Owen", "Ella", "Finn"];
      const p = s.kid.root.position;
      for (let i = 0; i < n; i++) { const id = "fake" + i, q = nearestFree(p.x + Math.sin(i * 2.4) * (3 + i * 0.9), p.z + Math.cos(i * 2.4) * (3 + i * 0.9)); Town.addRemote(id, SD.Kid.randomLook(), names[i % names.length]); fake.push({ id, x: q[0], z: q[1], f: 0, path: [], wait: i * 0.3 }); Town.updateRemote(id, q[0], q[1], 0); }
      s.fakeT = setInterval(() => {
        if (st !== s) return;
        fake.forEach((f) => {
          if (f.wait > 0) { f.wait -= 0.1; if (f.wait <= 0 && Math.random() < 0.3) Town.updateRemote(f.id, f.x, f.z, f.f, U.pick(["wave", "cheer", "hop", "snowangel"])); return; }
          if (!f.path.length) { const k = s.kid.root.position, q = nearestFree(k.x + U.rand(-14, 14), k.z + U.rand(-12, 12)); f.path = findPath(f.x, f.z, q[0], q[1]); }
          const n = f.path[0], dx = n.x - f.x, dz = n.z - f.z, d = Math.hypot(dx, dz), stp = 0.36;
          if (d <= stp) { f.x = n.x; f.z = n.z; f.path.shift(); if (!f.path.length) f.wait = U.rand(0.6, 2.5); } else { f.x += dx / d * stp; f.z += dz / d * stp; f.f = Math.atan2(dx, dz); }
          Town.updateRemote(f.id, f.x, f.z, f.f);
        });
      }, 100);
      return n;
    },
    state() { const s = st; if (!s) return null; const p = s.kid.root.position; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(2), jumpY: +s.jumpY.toFixed(2), camMode: s.camMode, lookUp: !!s.lookUp, camPitch: +(s.camPitch || 0).toFixed(3), surface: s.surface, squall: !!(s.squall && s.squall.active), santa: !!s.santa, gifts: s.gifts.length, gift0: s.gifts.length ? { x: +s.gifts[0].x.toFixed(1), z: +s.gifts[0].z.toFixed(1), landed: s.gifts[0].landed } : null, shivering: !!s.kid.shivering, hasSnowAngel: !!s.snowAngel, pet: s.pet ? s.pet.species : null, card: s.card, intro: s.intro, walking: !!(s.path || s.kid.goal), ramps: RAMPS.length, seen: Object.keys(s.mem.seen), found: s.mem.found.ids.slice() }; },
    findPath, blocked, nearestFree
  };
  SD.Town = Town;
})(window.SD);
