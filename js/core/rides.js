/* Snow Day core: rides. Things the kid buys with coins to get around town faster (SD.Rides).
   This file is the ONLY place for the catalog (prices, speeds, the buy ladder) and for the ride models.

   SD.Rides.LIST            [{ id, name, icon, price, speed, needs, unlocks, unlocksName, blurb }] in ladder order (boots first)
   SD.Rides.get(id)         one entry, or null
   SD.Rides.speed(id)       town speed factor (1 for boots, null or anything unknown)
   SD.Rides.PAINTS          [{ id, name, price, body, hi, trim }] snowmobile paint presets
   SD.Rides.getPaint(id)    one paint preset (defaults to Classic Sunbeam "gold")
   SD.Rides.TRAILS          [{ id, name, icon, price, color, sparkle, blurb }] ride snow trails
   SD.Rides.getTrail(id)    one trail preset (defaults to Classic Tracks "none")
   SD.Rides.thumb(id, size, paintId) data URL: a small 3D picture of the ride on a clear background (cached)
   SD.Rides.build(id, opts) used by kid.setRide(id): { root: [meshes under the kid], foot: () => mesh for one boot,
                            poles: mesh, h: how high the boots stand on it, shadow: [wide, long] }
                            opts.paint tints the snowmobile using a PAINTS preset (cached as "mobile:<paintId>").
   kid.setRide(id) / kid.ride and the riding poses live in kid.js.

   Models: each ride is one or two meshes of merged, vertex-colored shapes (E.merge + the kid's own material), built
   once and shared by every kid. They face +z and stand on y = 0. Skates 2 draw calls (one per boot), skis 2
   (skis, poles), snowboard 2 (board, printed deck), snowmobile 2 (body, lights).
   Sizes are chosen for the town camera (about 12 units behind and above the kid): the snowmobile is wider than the
   kid with side panels that show from behind, board and skis are long with a bright edge plank under them, skate
   blades are tall and near white over a dark holder. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, T3 = THREE, V3 = T3.Vector3;

  const LIST = [
    { id: "boots", name: "Boots", icon: "🥾", price: 0, speed: 1, needs: null, unlocks: null, unlocksName: null, blurb: "Your trusty snow boots." },
    { id: "skates", name: "Ice Skates", icon: "⛸️", price: 30, speed: 1.45, needs: null, unlocks: "skating", unlocksName: "Frozen Pond Skating", blurb: "Glide down the street and unlock Frozen Pond Skating!" },
    { id: "skis", name: "Skis", icon: "🎿", price: 80, speed: 1.9, needs: "skates", unlocks: "sled:pine", unlocksName: "Pine Run (Sled Hill Tier 2)", blurb: "Push with your poles, zoom fast, and unlock Pine Run on Sled Hill!" },
    { id: "snowboard", name: "Snowboard", icon: "🏂", price: 160, speed: 2.5, needs: "skis", unlocks: "sled:peak", unlocksName: "Avalanche Peak (Sled Hill Tier 3)", blurb: "Stand sideways and carve — unlocks Avalanche Peak on Sled Hill!" },
    { id: "snowmobile", name: "Snowmobile", icon: "🏍️", price: 400, speed: 3.3, needs: "snowboard", unlocks: "delivery", unlocksName: "Snowmobile Delivery Rally", blurb: "Over 3x faster than boots — unlocks the Snowmobile Delivery Rally!" },
    { id: "reindeer", name: "Holiday Reindeer", icon: "🦌", price: 900, speed: 4.3, needs: "snowmobile", secret: true, unlocks: null, unlocksName: null, blurb: "The legendary winter mount! Unlock every vehicle to reveal — blazing speed & soaring leap!" }
  ];
  const BY = {}; LIST.forEach((r) => { BY[r.id] = r; });

  const PAINTS = [
    { id: "gold", name: "Candy-Apple Red", price: 0, body: 0xa6101e, hi: 0xd92234, trim: 0xffcf40 },
    { id: "crimson", name: "Midnight Navy", price: 0, body: 0x1e3468, hi: 0x476bb8, trim: 0xffd23f },
    { id: "teal", name: "Glacier Teal", price: 0, body: 0x17b8c9, hi: 0x6be8f2, trim: 0xffd23f },
    { id: "purple", name: "Cosmic Violet", price: 0, body: 0x7c4dff, hi: 0xb388ff, trim: 0x4ae6ff },
    { id: "mint", name: "Frost Mint", price: 0, body: 0x2ec486, hi: 0x7df0be, trim: 0xff7a2f },
    { id: "sunbeam", name: "Sunbeam Gold", price: 0, body: 0xffbe1a, hi: 0xffe36b, trim: 0xf2452e },
    { id: "pine", name: "Evergreen Pine", price: 0, body: 0x1f8a52, hi: 0x4fd188, trim: 0xffd23f }
  ];
  const PAINT_BY = {}; PAINTS.forEach((p) => { PAINT_BY[p.id] = p; });
  const getPaint = (id) => PAINT_BY[id] || PAINTS[0];

  const TRAILS = [
    { id: "none", name: "Classic Tracks", icon: "🐾", price: 0, color: 0x8fa9d2, sparkle: false, blurb: "Clean snow tracks behind your ride." },
    { id: "frost", name: "Frost Sparkle", icon: "❄️", price: 25, color: 0x00ccff, sparkle: 0x5ef2ff, palette: [0x00d4ff, 0x1e90ff, 0x00f5ff, 0x7b61ff], blurb: "Bright electric-cyan frost glints and icy blue tracks." },
    { id: "gold", name: "Starlight Dust", icon: "✨", price: 45, color: 0xffb300, sparkle: 0xffe94d, palette: [0xffb703, 0xff7b00, 0xffe600, 0xff4d6d], blurb: "Radiant golden amber & coral starlight trails your path." },
    { id: "aurora", name: "Aurora Glow", icon: "🌌", price: 65, color: 0x00e89d, sparkle: 0xc04dff, palette: [0x00f5a0, 0x00d4ff, 0x8b5cf6, 0xff3ea5, 0x38ef7d], blurb: "Vivid emerald, cyan & violet northern lights dance behind you." },
    { id: "rainbow", name: "Rainbow Ribbon", icon: "🌈", price: 55, color: 0xff3b8d, sparkle: 0x00e5ff, palette: [0xff2e63, 0xff9f1c, 0xffe600, 0x00e676, 0x00c8ff, 0xa855f7], blurb: "Vibrant rainbow ribbon & colorful sparkles behind every move!" }
  ];
  const TRAIL_BY = {}; TRAILS.forEach((t) => { TRAIL_BY[t.id] = t; });
  const getTrail = (id) => TRAIL_BY[id] || TRAILS[0];

  const Rides = {
    LIST, PAINTS, TRAILS,
    get: (id) => BY[id] || null,
    speed: (id) => (BY[id] ? BY[id].speed : 1),
    getPaint,
    getTrail
  };

  /* ---------- shapes ---------- */
  const box = (w, h, d, a, b, c) => new T3.BoxGeometry(w, h, d, a || 1, b || 1, c || 1);
  const ball = (n, m) => new T3.SphereGeometry(1, n || 10, m || 7);
  const UP = new V3(0, 1, 0);
  /** A round bar from a to b (E.merge part). */
  function rod(a, b, r, c, n, open, c2) {
    const A = new V3(a[0], a[1], a[2]), B = new V3(b[0], b[1], b[2]), d = B.clone().sub(A), len = d.length();
    return { g: new T3.CylinderGeometry(1, 1, 1, n || 6, 1, !!open), c, c2, m: new T3.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T3.Quaternion().setFromUnitVectors(UP, d.normalize()), new V3(r, len, r)) };
  }
  /** Move every point of a geometry with fn(v), then smooth the normals again. */
  function bend(g, fn) {
    const p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g;
  }
  /** A ski: a long plank with a waist, a round tip that curls up (+z) and a small lift at the tail. */
  function skiGeo(w, t, L, rise, nz) {
    return bend(box(w, t, L, 1, 1, nz || 8), (v) => {
      const u = 1 - Math.pow(U.clamp(0.5 - v.z / L, 0, 1), 1.6), k = Math.max(0, (u - 0.78) / 0.22), tl = Math.max(0, (0.07 - u) / 0.07);
      v.z = (u - 0.5) * L - 0.3 * rise * k * k; v.y += rise * k * k + 0.025 * tl;
      v.x *= (1 - 0.1 * Math.sin(Math.PI * u)) * Math.sqrt(Math.max(0.1, 1 - 0.92 * k * k));
    });
  }
  const mat = (opts) => E.vmat(Object.assign({ side: T3.DoubleSide, rim: 1.5, fill: 0.3, sparkle: false }, opts || {}));      // the kid's own material (same cache key by default)
  const geo = (key, parts) => E.geo("ride." + key, () => E.merge(parts()));
  /** A round bar with tapered end radii from a to b (E.merge part). */
  function taperRod(a, b, rTop, rBot, c, n, open, c2) {
    const A = new V3(a[0], a[1], a[2]), B = new V3(b[0], b[1], b[2]), d = B.clone().sub(A), len = d.length();
    return { g: new T3.CylinderGeometry(rTop, rBot, 1, n || 7, 1, !!open), c, c2, m: new T3.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T3.Quaternion().setFromUnitVectors(UP, d.normalize()), new V3(1, len, 1)) };
  }
  /** Add a smooth chain of rods along a 3-point quadratic curve passing through mid at t=0.5. */
  function curveRod(p0, pMid, p1, r, c, c2, segs) {
    const P0 = new V3(p0[0], p0[1], p0[2]), PM = new V3(pMid[0], pMid[1], pMid[2]), P1 = new V3(p1[0], p1[1], p1[2]);
    const C = PM.clone().multiplyScalar(2).sub(P0.clone().add(P1).multiplyScalar(0.5));
    const n = segs || 4, out = [], pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([
        u * u * P0.x + 2 * u * t * C.x + t * t * P1.x,
        u * u * P0.y + 2 * u * t * C.y + t * t * P1.y,
        u * u * P0.z + 2 * u * t * C.z + t * t * P1.z
      ]);
    }
    for (let i = 0; i < n; i++) out.push(rod(pts[i], pts[i + 1], r, c, 6, false, c2));
    return out;
  }

  /* ---------- ice skates: a tall bright blade, a dark holder and a colored toe cap under one boot (in the shin's space:
     sole at y = -0.46). The blade is longer than the boot and near white over a dark holder, so it reads from the town camera. ---------- */
  const STEEL = 0x9db3cf, STEEL_HI = 0xffffff, SK_DARK = 0x1d2b5e, SK_DARK_HI = 0x3a4d9a, SK_TRIM = 0x1fb4dc;
  function skateParts(ySole, withToeCap) {
    const y = ySole != null ? ySole : -0.46;
    const p = [
      { g: bend(box(0.05, 0.11, 0.64, 1, 1, 6), (v) => { const k = Math.max(0, (v.z - 0.16) / 0.16), b = Math.max(0, (-v.z - 0.26) / 0.06); v.y += 0.1 * k * k + 0.03 * b; }), c: STEEL, c2: STEEL_HI, p: [0, y - 0.115, 0.08] },
      { g: box(0.078, 0.036, 0.47), c: SK_DARK, p: [0, y - 0.045, 0.07] },
      { g: box(0.084, 0.06, 0.1), c: SK_DARK, c2: SK_DARK_HI, p: [0, y - 0.015, -0.07] },
      { g: box(0.084, 0.06, 0.1), c: SK_DARK, c2: SK_DARK_HI, p: [0, y - 0.015, 0.2] }
    ];
    if (withToeCap !== false) p.push({ g: ball(8, 5), c: SK_TRIM, c2: 0x8fe6f7, p: [0, -0.398, 0.2], s: [0.137, 0.084, 0.1] });
    return p;
  }

  /* ---------- skis and poles ---------- */
  const SKI = 0x3f9a2c, SKI_HI = 0x74d63c, SKI_EDGE = 0xff4a2a, SUN = 0xffd23f, POLE = SD.Kid && SD.Kid.POLE ? SD.Kid.POLE : [1.12, 0.4];
  function skiParts() {
    const P = [], L = 2.35, Z = 0.28;
    [-1, 1].forEach((s) => {
      const x = s * 0.16;
      P.push({ g: skiGeo(0.255, 0.03, L + 0.05, 0.2, 6), c: SKI_EDGE, p: [x, 0.015, Z] });       // the bright edge: a wider plank under the ski
      P.push({ g: skiGeo(0.185, 0.04, L, 0.2, 8), p: [x, 0.032, Z], f: (c, vx, vy, vz) => { c.set(vz > 0.58 ? SUN : vy > 0 ? SKI_HI : SKI); if (vy < 0) c.multiplyScalar(0.8); } });
      P.push({ g: box(0.16, 0.008, 0.1), c: 0xffffff, p: [x, 0.056, 0.98] }, { g: box(0.165, 0.008, 0.18), c: 0xffffff, p: [x, 0.056, -0.6] });
      P.push({ g: box(0.17, 0.05, 0.1), c: 0x2b2f3a, c2: 0x4a5266, p: [x, 0.072, 0.43] }, { g: box(0.17, 0.07, 0.09), c: 0x2b2f3a, c2: 0x4a5266, p: [x, 0.082, -0.03] });
    });
    return P;
  }
  function poleParts() {
    const P = [], L = POLE[0];
    [-1, 1].forEach((s) => {
      const x = s * POLE[1];
      P.push(rod([x, 0.06, 0], [x, -L, 0], 0.021, 0xff7a2f, 6, true, 0xffa64d));
      P.push(rod([x, -0.07, 0], [x, 0.11, 0], 0.034, 0x23262f, 6));
      P.push(rod([x, -L + 0.11, 0], [x, -L + 0.135, 0], 0.085, 0x23262f, 8));
    });
    return P;
  }

  /* ---------- snowboard: the board (with bindings) + its printed deck ---------- */
  const BW = 0.56, BL = 2.2, BT = 0.05, BIND_Z = 0.45, EDGE = 0xffc21a;
  /* round ends that curl up; L = the plank's own length (the board, or the slightly bigger edge plank under it) */
  const boardBend = (L) => (v) => {
    const e = Math.sin(U.clamp(v.z / (L / 2), -1, 1) * Math.PI / 2), a = Math.abs(e), q = Math.max(0, (a - 0.7) / 0.3), k = Math.max(0, (a - 0.66) / 0.34);
    const camber = 0.018 * Math.cos(e * Math.PI);
    v.z = e * L / 2 * (1 - 0.03 * k * k); v.x *= Math.sqrt(Math.max(0.02, 1 - q * q)); v.y += 0.145 * k * k + camber;
  };
  function boardParts() {
    const STRAP = 0x17315e, STRAP_HI = 0x265494, BUCKLE = 0xffd23f, BUCKLE_HI = 0xfff099;
    const strapArch = (w, t, span, rise, segs) => bend(box(w, t, span, 1, 1, segs || 8), (v) => {
      const u = v.z / (span * 0.5);
      v.y += rise * (1 - u * u);
    });
    const P = [
      { g: bend(box(BW + 0.1, BT * 0.7, BL + 0.1, 2, 1, 14), boardBend(BL + 0.1)), c: EDGE, p: [0, BT * 0.35, 0] },        // the bright edge all around (and the whole underside)
      { g: bend(box(BW, BT, BL, 2, 1, 14), boardBend(BL)), p: [0, BT / 2 + 0.012, 0], f: (c, x, y) => { c.set(y > 0 ? 0xff4f9a : EDGE); } }];
    [-1, 1].forEach((s) => {
      const z = s * BIND_Z;
      // sculpted baseplate + padded footbed
      P.push({ g: box(0.42, 0.034, 0.26), c: 0x12b3c7, c2: 0x5fe0ea, p: [0.01, BT + 0.029, z] });
      P.push({ g: box(0.36, 0.020, 0.21), c: STRAP, c2: STRAP_HI, p: [0.02, BT + 0.048, z] });
      // contoured highback + forward-lean spine
      P.push({ g: box(0.038, 0.22, 0.23), c: 0x17315e, c2: 0x2e64b0, p: [-0.18, BT + 0.132, z], r: [0, 0, 0.14] });
      P.push({ g: box(0.028, 0.09, 0.075), c: BUCKLE, c2: BUCKLE_HI, p: [-0.205, BT + 0.125, z], r: [0, 0, 0.14] });
      // sculpted gold-anodized heel-cup loop + side mounting rails
      [-1, 1].forEach((side) => {
        P.push({ g: box(0.23, 0.038, 0.026), c: BUCKLE, c2: BUCKLE_HI, p: [-0.08, BT + 0.072, z + side * 0.118] });
        P.push({ g: box(0.052, 0.030, 0.026), c: BUCKLE, c2: BUCKLE_HI, p: [-0.185, BT + 0.086, z + side * 0.106], r: [0, side * 0.45, 0] });
      });
      // bold over-boot ankle binding strap + high-contrast cyan trim & gold ratchet buckle
      P.push({ g: strapArch(0.094, 0.034, 0.27, 0.118, 8), c: STRAP, c2: STRAP_HI, p: [-0.015, BT + 0.108, z], r: [0, 0, -0.34] });
      P.push({ g: strapArch(0.060, 0.016, 0.245, 0.118, 8), c: 0x19d4ea, c2: 0x8ef7ff, p: [-0.012, BT + 0.122, z], r: [0, 0, -0.34] });
      P.push({ g: box(0.072, 0.038, 0.042), c: BUCKLE, c2: BUCKLE_HI, p: [-0.02, BT + 0.142, z + 0.128], r: [0.22, 0, -0.34] });
      // bold over-boot toe cap binding strap + gold ratchet buckle
      P.push({ g: strapArch(0.072, 0.030, 0.25, 0.088, 8), c: STRAP, c2: STRAP_HI, p: [0.132, BT + 0.078, z], r: [0, 0, 0.26] });
      P.push({ g: strapArch(0.044, 0.014, 0.225, 0.088, 8), c: 0x19d4ea, c2: 0x8ef7ff, p: [0.134, BT + 0.090, z], r: [0, 0, 0.26] });
      P.push({ g: box(0.058, 0.032, 0.036), c: BUCKLE, c2: BUCKLE_HI, p: [0.132, BT + 0.105, z + 0.120], r: [0.2, 0, 0.26] });
    });
    return P;
  }
  const deckGeo = () => E.geo("ride.deck", () => { const g = new T3.PlaneGeometry(BW * 0.94, BL, 2, 14); g.rotateX(-Math.PI / 2); bend(g, boardBend(BL)); g.translate(0, BT + 0.016, 0); return g; });
  let deckM = null;
  function deckMat() {
    if (deckM) return deckM;
    const tex = E.canvasTex(128, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#ff3d8f"); gr.addColorStop(0.5, "#ff8a3d"); gr.addColorStop(1, "#ffe14a");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const chev = (y, col, t) => { g.strokeStyle = col; g.lineWidth = t; g.lineJoin = "miter"; g.beginPath(); g.moveTo(-10, y + 44); g.lineTo(w / 2, y); g.lineTo(w + 10, y + 44); g.stroke(); };
      chev(52, "#ffffff", 20); chev(92, "#17c3d6", 20); chev(404, "#17c3d6", 20); chev(444, "#ffffff", 20);
      g.fillStyle = "#ffffff"; g.strokeStyle = "#27357e"; g.lineWidth = 7; g.lineJoin = "round"; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 50, a = i * Math.PI / 5 - Math.PI / 2; g[i ? "lineTo" : "moveTo"](w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * 1.25); }
      g.closePath(); g.stroke(); g.fill();
    });
    tex.userData = { shared: true };
    deckM = E.soft(new T3.MeshLambertMaterial({ map: tex }), { rim: 1.5, fill: 0.3, spec: 1.1 }); deckM.userData.shared = true;
    return deckM;
  }

  /* ---------- snowmobile: kid-sized, round and bright. Body mesh + a small unlit mesh for the lights ---------- */
  const DARK = 0x2b2f3a, DARK_HI = 0x4a5266, SEAT_Y = 0.47;
  function mobileParts(paint) {
    const p = paint || PAINTS[0], BODY = p.body, BODY_HI = p.hi, TRIM = p.trim;
    const TRIM_HI = p.id === "gold" ? 0xfff3d4 : lerpHex(TRIM, 0xffffff, 0.28);
    const FLAG_HI = p.id === "gold" ? 0xfff3d4 : TRIM_HI;
    const CREAM_INLAY = p.id === "gold" ? 0xfff3e0 : BODY_HI;
    const P = [], cB = new T3.Color(BODY), cH = new T3.Color(BODY_HI), cD = new T3.Color(0x3a4050);
    // tread: a wide loop under the tunnel, with lugs and wheels
    const R = 0.17, zr = -1.12, zf = 0.0, TW = 0.56, sh = new T3.Shape();
    sh.moveTo(zr, 0); sh.lineTo(zf, 0); sh.absarc(zf, R, R, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(zr, 2 * R); sh.absarc(zr, R, R, Math.PI / 2, Math.PI * 1.5, false);
    const tr = new T3.ExtrudeGeometry(sh, { depth: TW, bevelEnabled: false, curveSegments: 5 }); tr.rotateY(-Math.PI / 2); tr.translate(TW / 2, 0, 0);
    P.push({ g: tr, c: 0x23262f, c2: 0x3a4050 });
    for (let i = 0; i < 4; i++) P.push({ g: box(TW + 0.06, 0.035, 0.07), c: 0x596273, p: [0, 0.012, zr + 0.04 + i * 0.35] });
    for (let i = 0; i < 4; i++) { const a = Math.PI * (0.62 + i * 0.25); P.push({ g: box(TW + 0.06, 0.035, 0.07), c: 0x596273, p: [0, R + Math.sin(a) * (R + 0.01), zr + Math.cos(a) * (R + 0.01)], r: [Math.PI / 2 - a, 0, 0] }); }
    [-1, 1].forEach((s) => [zr, (zr + zf) / 2, zf].forEach((z, i) => P.push({ g: new T3.CylinderGeometry(1, 1, 1, 8), c: i === 1 ? 0xcfd6e2 : SUN, p: [s * (TW / 2 + 0.008), i === 1 ? 0.12 : R, z], r: [0, 0, Math.PI / 2], s: [i === 1 ? 0.085 : 0.125, 0.02, i === 1 ? 0.085 : 0.125] })));
    // contoured ergonomic saddle bolster, lumbar backrest, cargo box behind it
    P.push({ g: box(0.64, 0.2, 1.52), c: mulHex(BODY, 0.82), c2: BODY, p: [0, 0.37, -0.52] });
    P.push({ g: ball(9, 6), c: mulHex(BODY, 0.85), c2: BODY_HI, p: [0, 0.43, 0.22], s: [0.37, 0.22, 0.36] });
    P.push({ g: ball(12, 7), c: DARK, c2: DARK_HI, p: [0, SEAT_Y + 0.01, -0.50], s: [0.24, 0.095, 0.54] });
    P.push({ g: ball(8, 5), c: DARK, c2: DARK_HI, p: [0, 0.49, -0.06], s: [0.21, 0.095, 0.16], r: [0.22, 0, 0] });
    P.push({ g: ball(8, 5), c: DARK, c2: DARK_HI, p: [0, 0.67, -1.00], s: [0.26, 0.16, 0.09], r: [-0.24, 0, 0] });
    P.push({ g: box(0.56, 0.2, 0.24), c: mulHex(TRIM, 0.85), c2: TRIM_HI, p: [0, 0.57, -1.2] });
    if (p.id === "gold") P.push({ g: box(0.5, 0.045, 0.2), c: CREAM_INLAY, p: [0, 0.68, -1.2] });
    // side panels: a round fender on each side behind the rider's legs, with a trim stripe (this is what shows from behind)
    [-1, 1].forEach((s) => {
      P.push({ g: ball(8, 5), c: mulHex(BODY, 0.82), c2: BODY_HI, p: [s * 0.4, 0.4, -0.8], s: [0.15, 0.18, 0.5] });
      P.push({ g: box(0.02, 0.075, 0.62), c: TRIM, p: [s * 0.548, 0.42, -0.8] });
      if (p.id === "gold") P.push({ g: box(0.022, 0.042, 0.54), c: CREAM_INLAY, p: [s * 0.544, 0.49, -0.8] });
    });
    // hood: big and bright, with a racing stripe and a dark belly
    const nose = (v) => { const f = Math.max(0, v.z); v.y -= 0.3 * f * f * (v.y > 0 ? 1 : 0.25); v.x *= 1 - 0.16 * f * f; };
    P.push({ g: bend(ball(14, 9), nose), p: [0, 0.47, 0.92], s: [0.56, 0.37, 0.66], f: (c, x, y) => { if (y < -0.5) c.copy(cD); else c.copy(cB).lerp(cH, U.clamp(y * 0.9 + 0.2, 0, 1)); } });
    P.push({ g: bend(new T3.SphereGeometry(1, 2, 7, Math.PI / 2 - 0.19, 0.38, 0.1, 1.5), nose), c: TRIM, c2: TRIM_HI, p: [0, 0.47, 0.92], s: [0.571, 0.378, 0.674] });
    // windscreen: sleek contoured tinted shield clearing young riders' chests & handlebars
    P.push({ g: new T3.SphereGeometry(1, 8, 4, Math.PI / 2 - 0.95, 1.9, 0.35, 1.05), c: 0x4aa8ea, c2: 0xd6f0ff, p: [0, 0.56, 0.30], s: [0.44, 0.32, 0.28] });
    // headlight: a wide, flat bezel low on the nose (the lens is in the light mesh). Wide and flat on purpose: a round
    // dark housing with a round lens read as a little face on the hood (review R5 #10).
    P.push({ g: ball(10, 5), c: DARK, c2: DARK_HI, p: [0, 0.47, 1.5], s: [0.27, 0.075, 0.1] });
    // steering: post, crossbar pad, ergonomic grips at [±0.28, 0.845, 0.06], brake lever & bar-end caps
    P.push(rod([0, 0.62, 0.36], [0, 0.84, 0.06], 0.04, 0x3a4050, 6, true));
    P.push(rod([-0.34, 0.845, 0.06], [0.34, 0.845, 0.06], 0.028, 0x8f9bb0, 6, true));
    [-1, 1].forEach((s) => {
      P.push(rod([s * 0.19, 0.845, 0.06], [s * 0.36, 0.845, 0.06], 0.046, 0x1c1e25, 7, false, 0x343a48));
      P.push({ g: ball(6, 4), c: TRIM, p: [s * 0.365, 0.845, 0.06], s: [0.024, 0.048, 0.048] });
    });
    P.push(rod([-0.22, 0.828, 0.105], [-0.32, 0.828, 0.118], 0.011, 0xcfd6e2, 5));
    P.push({ g: box(0.20, 0.062, 0.072), c: DARK, c2: DARK_HI, p: [0, 0.845, 0.06] });
    P.push({ g: ball(7, 5), c: TRIM, p: [0, 0.855, 0.06], s: 0.052 });
    // wide contoured footwell cockpit, outer recess edge trim, big front skis on struts
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.36, 0.052, 1.06), c: 0x3a4050, c2: 0x596273, p: [s * 0.44, 0.222, -0.22] });
      P.push({ g: box(0.24, 0.030, 0.52), c: 0x1e222c, c2: 0x2f3545, p: [s * 0.42, 0.255, -0.14] });
      // sleek contoured outer footwell rim & curved forward toe-pocket cowling so boots nestle inside
      P.push(rod([s * 0.59, 0.265, -0.68], [s * 0.59, 0.275, 0.22], 0.032, mulHex(BODY, 0.88), 6, false, BODY_HI));
      P.push(rod([s * 0.59, 0.275, 0.22], [s * 0.51, 0.34, 0.38], 0.034, BODY, 6, false, BODY_HI));
      P.push(rod([s * 0.51, 0.34, 0.38], [s * 0.31, 0.39, 0.45], 0.034, BODY, 6, false, BODY_HI));
      P.push(rod([s * 0.565, 0.292, -0.58], [s * 0.565, 0.298, 0.20], 0.016, 0x1e222c, 6));
      P.push({ g: ball(8, 5), c: mulHex(BODY, 0.88), c2: BODY_HI, p: [s * 0.42, 0.33, 0.35], s: [0.17, 0.12, 0.14], r: [0.22, -s * 0.28, 0] });
      P.push({ g: skiGeo(0.24, 0.064, 1.32, 0.15, 6), p: [s * 0.68, 0.015, 1.06], f: (c, x, y) => { c.set(y > 0 ? TRIM_HI : TRIM); if (y < 0) c.multiplyScalar(0.75); } });
      P.push(rod([s * 0.68, 0.035, 0.98], [s * 0.36, 0.44, 0.86], 0.045, 0x3a4050, 6, true));
      P.push({ g: ball(6, 4), c: SUN, p: [s * 0.68, 0.062, 0.98], s: [0.072, 0.052, 0.105] });
    });
    // snow flap, angled rear whip flag behind the cargo rack
    P.push({ g: box(0.54, 0.22, 0.025), c: 0x23262f, p: [0, 0.25, -1.33], r: [0.3, 0, 0] });
    P.push({ g: ball(6, 4), c: 0x3a4050, p: [0.28, 0.56, -1.32], s: 0.032 });
    P.push(rod([0.28, 0.56, -1.32], [0.34, 1.56, -1.78], 0.015, 0x3a4050, 5, true));
    P.push({ g: bend(box(0.02, 0.28, 0.4, 1, 1, 1), (v) => { if (v.z < 0) v.y *= 0.1; }), c: TRIM, c2: FLAG_HI, p: [0.34, 1.44, -1.96] });
    return P;
  }
  function mobileLights() {
    const P = [
      { g: ball(10, 4), c: 0xffe9a0, c2: 0xffffff, p: [0, 0.475, 1.54], s: [0.23, 0.05, 0.08] },
      { g: box(0.42, 0.07, 0.03), c: 0xff3b30, p: [0, 0.57, -1.33] }];
    [-1, 1].forEach((s) => P.push({ g: ball(6, 4), c: 0xff3b30, p: [s * 0.4, 0.42, -1.27], s: [0.06, 0.06, 0.04] }));
    return P;
  }
  function mulHex(hex, k) { return new T3.Color(hex).multiplyScalar(k).getHex(); }
  function lerpHex(a, b, t) { return new T3.Color(a).lerp(new T3.Color(b), t).getHex(); }

  /* ---------- holiday reindeer: secret prestige mount with glowing ruby nose, golden antlers & velvet saddle ---------- */
  const REIN_HIP_Y = 0.72, REIN_SEAT_Y = 1.165;
  function reindeerLegParts(isFront) {
    const COAT = 0x7c4322, COAT_HI = 0xb56d3d, CREAM = 0xf5e5cf, HOOF = 0x2b1d17, HOOF_HI = 0x4b352c;
    const zKnee = isFront ? 0.052 : -0.095, zFet = isFront ? 0.022 : -0.015;
    const P = [
      { g: ball(9, 6), c: COAT, c2: COAT_HI, p: [0, -0.025, isFront ? 0.005 : -0.01], s: isFront ? [0.12, 0.185, 0.14] : [0.145, 0.22, 0.185] },
      taperRod([0, -0.04, 0], [0, -0.38, zKnee], isFront ? 0.088 : 0.112, 0.058, COAT, 7, false, COAT_HI),
      { g: ball(7, 5), c: mulHex(COAT, 0.9), c2: COAT_HI, p: [0, -0.38, zKnee], s: [0.060, 0.056, 0.062] },
      taperRod([0, -0.38, zKnee], [0, -0.64, zFet], 0.052, 0.044, mulHex(COAT, 0.92), 6, false, COAT),
      { g: ball(7, 5), c: 0xe6d0b4, c2: CREAM, p: [0, -0.632, zFet + 0.004], s: [0.06, 0.046, 0.066] },
      { g: new T3.CylinderGeometry(0.052, 0.066, 0.084, 7), c: HOOF, c2: HOOF_HI, p: [0, -REIN_HIP_Y + 0.042, zFet + 0.008] }
    ];
    return P;
  }
  function reindeerBodyParts() {
    const COAT = 0x7c4322, COAT_HI = 0xb56d3d, CREAM = 0xf5e5cf, CRIMSON = 0xb81828, CRIMSON_HI = 0xef3344;
    const GOLD = 0xf7be2a, GOLD_HI = 0xffe885;
    const P = [], cLo = new T3.Color(COAT), cHi = new T3.Color(COAT_HI), cCr = new T3.Color(CREAM);
    // warm chestnut barrel torso with creamy chest & belly highlights
    P.push({
      g: ball(14, 9), p: [0, 0.88, -0.04], s: [0.31, 0.28, 0.68],
      f: (c, x, y, z) => {
        const belly = U.clamp((-y - 0.05) * 1.4 + Math.max(0, z - 0.35) * 0.8, 0, 1);
        c.copy(cLo).lerp(cHi, U.clamp(y * 0.65 + 0.45, 0, 1)).lerp(cCr, belly * 0.82);
      }
    });
    P.push({
      g: ball(10, 7), p: [0, 0.90, 0.44], s: [0.27, 0.26, 0.28],
      f: (c, x, y, z) => {
        const chest = U.clamp(z * 0.9 - y * 0.4, 0, 1);
        c.copy(cLo).lerp(cHi, U.clamp(y * 0.5 + 0.5, 0, 1)).lerp(cCr, chest * 0.78);
      }
    });
    P.push({ g: ball(8, 6), c: 0xebd4b6, c2: CREAM, p: [0, 0.88, 0.60], s: [0.20, 0.22, 0.15] });
    // smooth rear rump + lateral haunch sockets for seamless hip-to-thigh transition
    P.push({ g: ball(11, 8), c: COAT, c2: COAT_HI, p: [0, 0.89, -0.47], s: [0.30, 0.26, 0.28] });
    [-1, 1].forEach((s) => P.push({ g: ball(9, 6), c: COAT, c2: COAT_HI, p: [s * 0.165, 0.81, -0.45], s: [0.165, 0.185, 0.24] }));
    // fluffy white tail
    P.push({ g: ball(7, 5), c: COAT, c2: CREAM, p: [0, 1.03, -0.73], r: [0.55, 0, 0], s: [0.065, 0.09, 0.065] });
    P.push({ g: new T3.ConeGeometry(0.088, 0.18, 7), c: 0xeddcc6, c2: 0xffffff, p: [0, 1.10, -0.78], r: [-0.62, 0, 0] });
    // arched strong neck + creamy throat mane
    P.push({
      g: ball(11, 7), p: [0, 1.24, 0.59], r: [0.42, 0, 0], s: [0.19, 0.34, 0.21],
      f: (c, x, y, z) => { c.copy(cLo).lerp(cHi, U.clamp(y * 0.5 + 0.5, 0, 1)).lerp(cCr, U.clamp(z * 0.7 - 0.1, 0, 1) * 0.65); }
    });
    // crimson collar
    P.push({ g: new T3.TorusGeometry(0.215, 0.044, 6, 12), c: CRIMSON, c2: CRIMSON_HI, p: [0, 1.18, 0.57], r: [Math.PI / 2 + 0.38, 0, 0] });
    // expressive head, muzzle, cheeks, glossy dark eyes, ears
    P.push({ g: ball(12, 8), c: COAT, c2: COAT_HI, p: [0, 1.54, 0.72], s: [0.21, 0.195, 0.23] });
    P.push({ g: ball(10, 6), c: 0xe6ccb0, c2: CREAM, p: [0, 1.48, 0.93], r: [0.14, 0, 0], s: [0.125, 0.098, 0.165] });
    P.push({ g: ball(7, 5), c: 0xd11828, p: [0, 1.505, 1.10], s: 0.052 });
    [-1, 1].forEach((s) => {
      P.push({ g: ball(6, 4), c: 0xe87b8a, p: [s * 0.142, 1.49, 0.84], s: [0.045, 0.036, 0.045] });
      P.push({ g: ball(7, 5), c: 0x161114, c2: 0x2c2229, p: [s * 0.118, 1.585, 0.875], s: [0.042, 0.048, 0.036] });
      P.push({ g: ball(5, 4), c: 0xffffff, p: [s * 0.128, 1.602, 0.903], s: 0.015 });
      P.push({ g: ball(7, 5), c: COAT, c2: COAT_HI, p: [s * 0.20, 1.64, 0.66], r: [-0.15, 0, s * 0.65], s: [0.095, 0.052, 0.14] });
      P.push({ g: ball(5, 4), c: 0xebd2b5, c2: CREAM, p: [s * 0.205, 1.645, 0.68], r: [-0.15, 0, s * 0.65], s: [0.068, 0.025, 0.10] });
    });
    // crimson/gold plush velvet saddle & stirrup leathers
    P.push({ g: ball(11, 6), c: GOLD, c2: GOLD_HI, p: [0, 1.115, -0.14], s: [0.34, 0.04, 0.46] });
    P.push({ g: ball(11, 6), c: CRIMSON, c2: CRIMSON_HI, p: [0, 1.135, -0.14], s: [0.325, 0.055, 0.44] });
    P.push({ g: ball(11, 6), c: 0x80101c, c2: 0xc92232, p: [0, REIN_SEAT_Y, -0.15], s: [0.24, 0.055, 0.34] });
    P.push({ g: ball(8, 5), c: CRIMSON, c2: GOLD, p: [0, 1.21, 0.02], s: [0.16, 0.065, 0.075] });
    P.push({ g: ball(8, 5), c: CRIMSON, c2: GOLD_HI, p: [0, 1.23, -0.32], s: [0.20, 0.075, 0.07] });
    // bold crimson muzzle noseband cleanly outside muzzle, cheek straps, browband, crownpiece, saddle flaps & taut crimson+gold reins
    const BRIDLE_CRIMSON = 0xd92234, BRIDLE_HI = 0xff4757, BRIDLE_GOLD = 0xffcf40;
    P.push({ g: new T3.TorusGeometry(0.148, 0.022, 6, 14), c: BRIDLE_CRIMSON, c2: BRIDLE_GOLD, p: [0, 1.485, 0.91], r: [0.14, 0, 0], s: [1, 0.85, 1] });
    curveRod([-0.205, 1.605, 0.64], [0, 1.745, 0.57], [0.205, 1.605, 0.64], 0.018, BRIDLE_CRIMSON, BRIDLE_HI, 4).forEach((pt) => P.push(pt));
    curveRod([-0.205, 1.605, 0.64], [0, 1.672, 0.918], [0.205, 1.605, 0.64], 0.016, BRIDLE_CRIMSON, BRIDLE_GOLD, 4).forEach((pt) => P.push(pt));
    [-1, 1].forEach((s) => {
      P.push({ g: ball(7, 5), c: CRIMSON, c2: CRIMSON_HI, p: [s * 0.255, 1.07, -0.05], r: [0, 0, s * 0.16], s: [0.055, 0.14, 0.18] });
      P.push(rod([s * 0.24, 1.12, -0.02], [s * 0.29, 0.96, 0.19], 0.026, 0x6b281c, 6, false, BRIDLE_CRIMSON));
      P.push(rod([s * 0.148, 1.48, 0.90], [s * 0.192, 1.545, 0.79], 0.018, BRIDLE_CRIMSON, 6, false, BRIDLE_HI));
      P.push(rod([s * 0.192, 1.545, 0.79], [s * 0.205, 1.605, 0.64], 0.018, BRIDLE_CRIMSON, 6, false, BRIDLE_HI));
      curveRod([s * 0.148, 1.475, 0.90], [s * 0.255, 1.44, 0.56], [s * 0.22, 1.44, 0.24], 0.028, BRIDLE_CRIMSON, BRIDLE_HI, 4).forEach((pt) => P.push(pt));
    });
    return P;
  }
  function reindeerHardwareParts() {
    const GOLD = 0xffcf40, GOLD_HI = 0xfff099, ANT_LO = 0x8f6239, ANT_HI = 0xc99c68, BRASS = 0xe5aa24;
    const P = [];
    // golden sleigh bells
    P.push({ g: ball(8, 5), c: GOLD, c2: GOLD_HI, p: [0, 1.07, 0.78], s: 0.066 });
    [-1, 1].forEach((s) => P.push({ g: ball(7, 5), c: GOLD, c2: GOLD_HI, p: [s * 0.11, 1.11, 0.74], s: 0.048 }));
    // majestic golden-tipped branching antlers
    [-1, 1].forEach((s) => {
      P.push(rod([s * 0.09, 1.69, 0.69], [s * 0.21, 1.96, 0.58], 0.026, ANT_LO, 5, false, ANT_HI));
      P.push(rod([s * 0.21, 1.96, 0.58], [s * 0.30, 2.24, 0.66], 0.020, ANT_LO, 5, false, ANT_HI));
      P.push(rod([s * 0.13, 1.78, 0.65], [s * 0.16, 1.88, 0.86], 0.015, ANT_LO, 5, false, ANT_HI));
      P.push(rod([s * 0.22, 1.97, 0.59], [s * 0.33, 2.12, 0.74], 0.015, ANT_LO, 5, false, ANT_HI));
      P.push(rod([s * 0.29, 2.20, 0.65], [s * 0.40, 2.38, 0.60], 0.013, ANT_LO, 5, false, ANT_HI));
      P.push(rod([s * 0.29, 2.20, 0.65], [s * 0.26, 2.38, 0.74], 0.013, ANT_LO, 5, false, ANT_HI));
      [[s * 0.16, 1.88, 0.86], [s * 0.33, 2.12, 0.74], [s * 0.40, 2.38, 0.60], [s * 0.26, 2.38, 0.74]].forEach((pt) => {
        P.push({ g: ball(6, 4), c: GOLD, c2: 0xfff4ad, p: pt, s: 0.024 });
      });
      // bold gleaming brass bit rings, gold rein trim, bridle studs, stirrup buckle & enlarged brass U-stirrups
      P.push({ g: new T3.TorusGeometry(0.038, 0.013, 6, 12), c: BRASS, c2: GOLD_HI, p: [s * 0.148, 1.475, 0.90], r: [0, Math.PI / 2, 0] });
      curveRod([s * 0.148, 1.498, 0.90], [s * 0.255, 1.463, 0.56], [s * 0.22, 1.463, 0.24], 0.012, GOLD, GOLD_HI, 4).forEach((pt) => P.push(pt));
      P.push({ g: ball(6, 4), c: BRASS, c2: GOLD_HI, p: [s * 0.205, 1.605, 0.64], s: 0.026 });
      P.push({ g: box(0.034, 0.032, 0.034), c: BRASS, c2: GOLD_HI, p: [s * 0.265, 1.04, 0.08] });
      P.push({ g: new T3.TorusGeometry(0.068, 0.018, 6, 12, Math.PI * 1.45), c: BRASS, c2: GOLD_HI, p: [s * 0.29, 0.90, 0.19], r: [0, Math.PI * 0.5, Math.PI * 0.8] });
      P.push({ g: box(0.044, 0.024, 0.115), c: BRASS, c2: GOLD_HI, p: [s * 0.29, 0.842, 0.19] });
    });
    P.push({ g: box(0.064, 0.026, 0.028), c: BRASS, c2: GOLD_HI, p: [0, 1.610, 0.922], r: [0.14, 0, 0] });
    return P;
  }
  function reindeerGlowParts() {
    return [{ g: ball(9, 6), c: 0xffc8ce, c2: 0xffffff, p: [0, 1.505, 1.102], s: 0.064 }];
  }

  function glbMobileBodyGeo(paint) {
    const geos = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_snowmobile.glb");
    if (!geos || !geos.body_paint || !geos.trim_paint || !geos.chassis_dark || !geos.windscreen) return null;
    const p = paint || PAINTS[0];
    return E.geo("ride.glb.mobile:" + p.id, () => E.merge([
      { g: SD.Assets.tintGeo(geos.body_paint, mulHex(p.body, 0.86), p.hi) },
      { g: SD.Assets.tintGeo(geos.trim_paint, mulHex(p.trim, 0.88), lerpHex(p.trim, 0xffffff, 0.28)) },
      { g: geos.chassis_dark },
      { g: geos.windscreen }
    ]));
  }

  /** Subtle flying-glide hover charm for the Pixar sculpted reindeer when moving fast. */
  Rides.applyReindeerHover = function (holder, speed, tSec) {
    if (!holder || !holder.userData) return null;
    const mesh = holder.userData.mesh || (holder.children && holder.children[0]);
    if (!mesh) return null;
    const base = (mesh.userData && mesh.userData.basePos) || { x: 0, y: 0, z: 0 };
    const glide = U.clamp(((speed || 0) - 2.6) / 8.0, 0, 1);
    const t = tSec || 0;
    const lift = glide * (0.14 + Math.sin(t * 4.8) * 0.055);
    const pitch = glide * (-0.07 + Math.cos(t * 4.8) * 0.028);
    const roll = glide * Math.sin(t * 2.4) * 0.032;
    mesh.position.y = base.y + lift;
    mesh.rotation.x = pitch;
    mesh.rotation.z = roll;
    holder.userData.glide = glide;
    return { glide, lift, pitch, roll };
  };

  function bindReindeerHover(kitRide) {
    const holder = kitRide && kitRide.root && kitRide.root[0];
    if (!holder || !holder.userData) return kitRide;
    const st = { init: false, x: 0, z: 0, t: 0, v: 0 };
    const attachToMesh = (mesh) => {
      if (!mesh || mesh.userData._reindeerHoverBound) return;
      mesh.userData._reindeerHoverBound = true;
      const prev = mesh.onBeforeRender;
      mesh.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
        if (typeof prev === "function") prev.apply(this, arguments);
        const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        const e = holder.matrixWorld && holder.matrixWorld.elements;
        if (e && e.length >= 16) {
          const wx = e[12], wz = e[14];
          if (st.init) {
            const dt = U.clamp((now - st.t) * 0.001, 0.004, 0.12);
            const rawV = Math.hypot(wx - st.x, wz - st.z) / dt;
            st.v += (Math.min(rawV, 32) - st.v) * Math.min(1, dt * 8);
            Rides.applyReindeerHover(holder, st.v, now * 0.001);
            if (typeof mesh.updateMatrix === "function") {
              mesh.updateMatrix();
              if (mesh.matrixWorld && mesh.matrixWorld.multiplyMatrices) {
                mesh.matrixWorld.multiplyMatrices(holder.matrixWorld, mesh.matrix);
              }
            }
          }
          st.x = wx; st.z = wz; st.t = now; st.init = true;
        }
      };
    };
    if (holder.userData.mesh) attachToMesh(holder.userData.mesh);
    holder.userData.onPopulate = (mesh) => attachToMesh(mesh);
    return kitRide;
  }

  /** Fresh meshes of a ride for one kid (the geometry is shared). See the file header. */
  Rides.build = function (id, opts) {
    const M = (g, m) => new T3.Mesh(g, m || mat());
    if (SD.Kit && SD.Kit.enabled && SD.KitLandmarks && typeof SD.KitLandmarks.buildRide === "function") {
      const kitOpts = Object.assign({}, opts || {}, id === "skis" ? { makePoles: () => M(geo("poles", poleParts), mat({ spec: 1.1 })) } : null);
      const kitRide = SD.KitLandmarks.buildRide(id, kitOpts);
      if (kitRide) return id === "reindeer" ? bindReindeerHover(kitRide) : kitRide;
    }
    if (id === "skates") return { foot: () => M(geo("skateKid2", () => skateParts(-0.585, false)), mat({ spec: 1.1 })), h: 0.165, shadow: [1, 1.3] };
    if (id === "skis") return { root: [M(geo("skis", skiParts), mat({ spec: 1.1 }))], poles: M(geo("poles", poleParts), mat({ spec: 1.1 })), h: 0.07, shadow: [1.15, 2.5] };
    if (id === "snowboard") return { root: [M(geo("board", boardParts), mat({ spec: 1.1 })), M(deckGeo(), deckMat())], h: BT + 0.047, shadow: [1.3, 2.5] };
    if (id === "snowmobile") {
      const paint = getPaint(opts && opts.paint);
      const glbBody = glbMobileBodyGeo(paint);
      const glbGeos = glbBody && SD.Assets.getGeos("assets/models/hero_snowmobile.glb");
      if (glbBody && glbGeos && glbGeos.lights_glow) {
        return { root: [M(glbBody, mat({ spec: 0.35, fill: 0.05, rim: 0.4 })), M(glbGeos.lights_glow, E.basic(0xffffff, { vertexColors: true }))], h: SEAT_Y + 0.1 - 0.64, shadow: [2.4, 3.5] };
      }
      return { root: [M(geo("mobile:" + paint.id, () => mobileParts(paint)), mat({ spec: 0.95, gloss: 0.7, fill: 0.06, rim: 0.7 })), M(geo("mobileL", mobileLights), E.basic(0xffffff, { vertexColors: true }))], h: SEAT_Y + 0.1 - 0.64, shadow: [2.4, 3.5] };
    }
    if (id === "reindeer") {
      const rg = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_reindeer.glb");
      if (rg && rg.body_coat && rg.hardware_gold && rg.nose_glow && rg.leg_fl && rg.leg_fr && rg.leg_bl && rg.leg_br) {
        const bodyMesh = M(rg.body_coat);
        const hwMesh = M(rg.hardware_gold, mat({ spec: 0.40, fill: 0.08, rim: 0.5 }));
        const glowMesh = M(rg.nose_glow, E.basic(0xff3344, { vertexColors: true }));
        const fl = M(rg.leg_fl); fl.position.set(-0.24, REIN_HIP_Y, 0.46); fl.rotation.x = -0.20;
        const fr = M(rg.leg_fr); fr.position.set(0.24, REIN_HIP_Y, 0.46); fr.rotation.x = 0.14;
        const bl = M(rg.leg_bl); bl.position.set(-0.24, REIN_HIP_Y, -0.46); bl.rotation.x = 0.18;
        const br = M(rg.leg_br); br.position.set(0.24, REIN_HIP_Y, -0.46); br.rotation.x = -0.16;
        const legs = [fl, fr, bl, br];
        return { root: [bodyMesh, hwMesh, glowMesh, fl, fr, bl, br], legs, anim: { legs, body: bodyMesh }, h: REIN_SEAT_Y + 0.055 - 0.72, shadow: [2.2, 3.6] };
      }
      const bodyMesh = M(geo("reindeerBody", reindeerBodyParts));
      const hwMesh = M(geo("reindeerHw", reindeerHardwareParts), mat({ spec: 1.1 }));
      const glowMesh = M(geo("reindeerGlow", reindeerGlowParts), E.basic(0xff3344, { vertexColors: true }));
      const fl = M(geo("reindeerLegF", () => reindeerLegParts(true))); fl.position.set(-0.24, REIN_HIP_Y, 0.46); fl.rotation.x = -0.20;
      const fr = M(geo("reindeerLegF", () => reindeerLegParts(true))); fr.position.set(0.24, REIN_HIP_Y, 0.46); fr.rotation.x = 0.14;
      const bl = M(geo("reindeerLegB", () => reindeerLegParts(false))); bl.position.set(-0.24, REIN_HIP_Y, -0.46); bl.rotation.x = 0.18;
      const br = M(geo("reindeerLegB", () => reindeerLegParts(false))); br.position.set(0.24, REIN_HIP_Y, -0.46); br.rotation.x = -0.16;
      const legs = [fl, fr, bl, br];
      return { root: [bodyMesh, hwMesh, glowMesh, fl, fr, bl, br], legs, anim: { legs, body: bodyMesh }, h: REIN_SEAT_Y + 0.055 - 0.72, shadow: [2.2, 3.6] };
    }
    return null;
  };

  /* ---------- shop pictures ---------- */
  /** What the shop card shows: the ride alone, laid out so it reads at a glance. */
  function display(id, paintId) {
    const g = new T3.Group(), add = (m, x, y, z, rx, ry, rz) => { m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m; };
    const M = (parts, m) => new T3.Mesh(Array.isArray(parts) ? E.merge(parts) : parts, m || mat());
    if (id === "boots" || id === "skates") {
      const sk = id === "skates", col = sk ? 0x3a52b4 : 0x8a5a3a, lo = mulHex(col, sk ? 0.62 : 0.8);      // skates: a dark blue boot, so boot and blade stand out on a pale card
      const boot = () => {
        const P = [
          { g: new T3.CylinderGeometry(0.125, 0.135, 0.3, 10), c: lo, c2: col, p: [0, -0.2, 0] },
          { g: ball(10, 6), c: lo, c2: col, p: [0, -0.4, 0.07], s: [0.135, 0.085, 0.21] },
          { g: new T3.CylinderGeometry(1, 1, 1, 10), c: sk ? 0x1fb4dc : 0x3d2a1c, p: [0, -0.4425, 0.07], s: [0.14, 0.036, 0.218] },
          { g: new T3.TorusGeometry(0.135, 0.045, 5, 10), c: sk ? 0x1fb4dc : 0xd5dded, c2: sk ? 0x5fd4f0 : 0xf6f8fc, p: [0, -0.05, 0], r: [Math.PI / 2, 0, 0] }];
        for (let i = 0; i < 3; i++) P.push({ g: box(0.11, 0.018, 0.03), c: sk ? 0xffffff : 0xffd23f, p: [0, -0.3 + i * 0.07, 0.125 + i * 0.004] });
        if (sk) { const b = skateParts().slice(0, 4); b[0].c = 0x5f7aa3; b[0].c2 = 0xdde9f7; return M(P.concat(b), mat({ spec: 1.1 })); }      // the card is pale: a deeper steel than on the street
        return M(P);
      };
      if (sk) { add(boot(), -0.11, 0, 0.2, 0, -0.62, 0); add(boot(), 0.14, 0, -0.22, 0, -0.3, 0); g.userData.view = [0.6, 0.16, 1.06]; }      // side-on and low: the whole blade shows
      else { add(boot(), -0.17, 0, 0.05, 0, 0.5, 0); add(boot(), 0.2, 0, -0.08, 0, -0.25, 0); g.userData.view = [0.75, 0.28]; }
    } else if (id === "skis") {
      add(M(geo("skis", skiParts), mat({ spec: 1.1 })), 0, 0, 0, 0, 0, 0);
      const pl = M(geo("poles", poleParts), mat({ spec: 1.1 })); add(pl, 0, 0.055, 0.75, Math.PI / 2, 0, 0); pl.scale.x = 0.85;
      g.rotation.order = "ZXY"; g.rotation.set(1.0, Math.PI, 0.5); g.userData.view = [0.3, 0.3, 1.04];
    } else if (id === "snowboard") {
      add(M(geo("board", boardParts), mat({ spec: 1.1 }))); add(M(deckGeo(), deckMat()));
      g.rotation.order = "ZXY"; g.rotation.set(1.0, Math.PI, 0.78); g.userData.view = [0.3, 0.3, 1.2];      // deck up, on the diagonal of the card
    } else if (id === "snowmobile") {
      const paint = getPaint(paintId);
      const glbBody = glbMobileBodyGeo(paint);
      const glbGeos = glbBody && SD.Assets.getGeos("assets/models/hero_snowmobile.glb");
      if (glbBody && glbGeos && glbGeos.lights_glow) {
        add(new T3.Mesh(glbBody, mat({ spec: 0.35, fill: 0.05, rim: 0.4 })));
        add(new T3.Mesh(glbGeos.lights_glow, E.basic(0xffffff, { vertexColors: true })));
      } else {
        add(M(geo("mobile:" + paint.id, () => mobileParts(paint)), mat({ spec: 1.2, gloss: 1.3, fill: 0.08, rim: 1.0 }))); add(M(geo("mobileL", mobileLights), E.basic(0xffffff, { vertexColors: true })));
      }
      g.userData.view = [0.72, 0.3, 1.22];
    } else if (id === "reindeer") {
      const b = Rides.build("reindeer", { syncOnly: true });
      b.root.forEach((m) => g.add(m));
      if (b.anim && b.anim.legs && b.anim.legs.length >= 4) {
        b.anim.legs[0].rotation.x = -0.42; b.anim.legs[0].position.y += 0.045;
        b.anim.legs[1].rotation.x = 0.14;
        b.anim.legs[2].rotation.x = 0.24;
        b.anim.legs[3].rotation.x = -0.16;
      }
      g.userData.view = [0.74, 0.22, 1.18];
    } else return null;
    return g;
  }
  let studio = null; const thumbs = {};
  function getStudio() {
    if (studio) return studio;
    const scene = new T3.Scene(), cam = new T3.PerspectiveCamera(24, 1, 0.1, 60);
    E.scene.traverse((o) => { if (o.isLight) { const l = o.clone(); l.position.copy(o.position); scene.add(l); if (l.target) scene.add(l.target); } });
    return (studio = { scene, cam, rts: {}, col: new T3.Color(), box: new T3.Box3(), sph: new T3.Sphere() });
  }
  function emojiThumb(id, S) {
    const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
    g.font = Math.round(S * 0.62) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText((BY[id] || BY.boots).icon, S / 2, S * 0.54);
    return c.toDataURL("image/png");
  }
  /** A small 3D picture of a ride for shop cards: a PNG data URL (clear background), size x size pixels, cached. */
  Rides.thumb = function (id, size, paintId) {
    if (!BY[id]) id = "boots";
    const paint = id === "snowmobile" && paintId ? getPaint(paintId) : null;
    const baseKey = paint ? (id + ":" + paint.id) : id;
    const S = Math.round(U.clamp(+size || 128, 32, 512)), key = baseKey + ":" + S;
    if (thumbs[key]) return thumbs[key];
    try {
      const st = getStudio(), R = E.renderer, B = S > 128 ? 512 : 256, obj = display(id, paint ? paint.id : undefined), v = obj.userData.view;
      const rt = st.rts[B] || (st.rts[B] = new T3.WebGLRenderTarget(B, B));
      st.scene.add(obj); obj.updateMatrixWorld(true);
      st.box.setFromObject(obj).getBoundingSphere(st.sph);
      const d = st.sph.radius / Math.sin(12 * Math.PI / 180) * 0.94 / (v[2] || 1), c = st.sph.center;
      st.cam.position.set(c.x + Math.sin(v[0]) * Math.cos(v[1]) * d, c.y + Math.sin(v[1]) * d, c.z + Math.cos(v[0]) * Math.cos(v[1]) * d); st.cam.lookAt(c);
      const oldT = R.getRenderTarget(), oldA = R.getClearAlpha(), buf = new Uint8Array(B * B * 4); R.getClearColor(st.col);
      R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(st.scene, st.cam);
      R.readRenderTargetPixels(rt, 0, 0, B, B, buf);
      R.setRenderTarget(oldT); R.setClearColor(st.col, oldA);
      st.scene.remove(obj); obj.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
      const raw = document.createElement("canvas"); raw.width = raw.height = B;
      const rg = raw.getContext("2d"), img = rg.createImageData(B, B), row = B * 4;
      for (let y = 0; y < B; y++) img.data.set(buf.subarray((B - 1 - y) * row, (B - y) * row), y * row);
      rg.putImageData(img, 0, 0);
      const out = document.createElement("canvas"); out.width = out.height = S;
      const g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(raw, 0, 0, S, S);
      return (thumbs[key] = out.toDataURL("image/png"));
    } catch (e) { return (thumbs[key] = emojiThumb(id, S)); }
  };

  SD.Rides = Rides;
})(window.SD);
