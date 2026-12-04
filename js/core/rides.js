/* Snow Day core: rides. Things the kid buys with coins to get around town faster (SD.Rides).
   This file is the ONLY place for the catalog (prices, speeds, the buy ladder) and for the ride models.

   SD.Rides.LIST            [{ id, name, icon, price, speed, needs, blurb }] in ladder order (boots first)
   SD.Rides.get(id)         one entry, or null
   SD.Rides.speed(id)       town speed factor (1 for boots, null or anything unknown)
   SD.Rides.thumb(id, size) data URL: a small 3D picture of the ride on a clear background (cached)
   SD.Rides.build(id)       used by kid.setRide(id): { root: [meshes under the kid], foot: () => mesh for one boot,
                            poles: mesh, h: how high the boots stand on it, shadow: [wide, long] }
   kid.setRide(id) / kid.ride and the riding poses live in kid.js.

   Models: each ride is one or two meshes of merged, vertex-colored shapes (E.merge + the kid's own material), built
   once and shared by every kid. They face +z and stand on y = 0. Skates 2 draw calls (one per boot), skis 2
   (skis, poles), snowboard 2 (board, printed deck), snowmobile 2 (body, lights). */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, T3 = THREE, V3 = T3.Vector3;

  const LIST = [
    { id: "boots", name: "Boots", icon: "🥾", price: 0, speed: 1, needs: null, blurb: "Your trusty snow boots." },
    { id: "skates", name: "Ice Skates", icon: "⛸️", price: 30, speed: 1.15, needs: null, blurb: "Glide down the street!" },
    { id: "skis", name: "Skis", icon: "🎿", price: 80, speed: 1.3, needs: "skates", blurb: "Push with your poles and zoom." },
    { id: "snowboard", name: "Snowboard", icon: "🏂", price: 160, speed: 1.5, needs: "skis", blurb: "Stand sideways and carve. Whoosh!" },
    { id: "snowmobile", name: "Snowmobile", icon: "🏍️", price: 400, speed: 2, needs: "snowboard", blurb: "Vroom! Twice as fast as boots." }
  ];
  const BY = {}; LIST.forEach((r) => { BY[r.id] = r; });
  const Rides = { LIST, get: (id) => BY[id] || null, speed: (id) => (BY[id] ? BY[id].speed : 1) };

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
  const mat = () => E.vmat({ side: T3.DoubleSide, rim: 1.5, fill: 0.3, sparkle: false });      // the kid's own material (same cache key)
  const geo = (key, parts) => E.geo("ride." + key, () => E.merge(parts()));

  /* ---------- ice skates: blade, holder and a white toe cap under one boot (in the shin's space: sole at y = -0.46) ---------- */
  const STEEL = 0x7f97b8, STEEL_HI = 0xe6f0fb;
  function skateParts() {
    const y = -0.46;
    return [
      { g: bend(box(0.034, 0.075, 0.52, 1, 1, 6), (v) => { const k = Math.max(0, (v.z - 0.12) / 0.14), b = Math.max(0, (-v.z - 0.2) / 0.06); v.y += 0.075 * k * k + 0.02 * b; }), c: STEEL, c2: STEEL_HI, p: [0, y - 0.085, 0.075] },
      { g: box(0.06, 0.028, 0.4), c: 0x1fb4dc, p: [0, y - 0.04, 0.07] },
      { g: box(0.07, 0.05, 0.085), c: 0x1fb4dc, c2: 0x5fd4f0, p: [0, y - 0.012, -0.06] },
      { g: box(0.07, 0.05, 0.085), c: 0x1fb4dc, c2: 0x5fd4f0, p: [0, y - 0.012, 0.19] },
      { g: ball(8, 5), c: 0xdfe8f5, c2: 0xffffff, p: [0, -0.398, 0.2], s: [0.137, 0.084, 0.1] }];
  }

  /* ---------- skis and poles ---------- */
  const SKI = 0x3f9a2c, SKI_HI = 0x74d63c, SUN = 0xffd23f, POLE = SD.Kid && SD.Kid.POLE ? SD.Kid.POLE : [1.12, 0.4];
  function skiParts() {
    const P = [];
    [-1, 1].forEach((s) => {
      const x = s * 0.155;
      P.push({ g: skiGeo(0.145, 0.04, 1.9, 0.2, 8), p: [x, 0.02, 0.24], f: (c, vx, vy, vz) => { c.set(vz > 0.46 ? SUN : vy > 0 ? SKI_HI : SKI); if (vy < 0) c.multiplyScalar(0.8); } });
      P.push({ g: box(0.125, 0.008, 0.09), c: 0xffffff, p: [x, 0.044, 0.78] }, { g: box(0.13, 0.008, 0.16), c: 0xffffff, p: [x, 0.044, -0.46] });
      P.push({ g: box(0.15, 0.05, 0.1), c: 0x2b2f3a, c2: 0x4a5266, p: [x, 0.06, 0.43] }, { g: box(0.15, 0.07, 0.09), c: 0x2b2f3a, c2: 0x4a5266, p: [x, 0.07, -0.03] });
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
  const BW = 0.46, BL = 1.76, BT = 0.05;
  function boardBend(v) {
    const e = Math.sin(U.clamp(v.z / (BL / 2), -1, 1) * Math.PI / 2), a = Math.abs(e), q = Math.max(0, (a - 0.7) / 0.3), k = Math.max(0, (a - 0.66) / 0.34);
    v.z = e * BL / 2 * (1 - 0.03 * k * k); v.x *= Math.sqrt(Math.max(0.02, 1 - q * q)); v.y += 0.13 * k * k;
  }
  function boardParts() {
    const P = [{ g: bend(box(BW, BT, BL, 2, 1, 14), boardBend), p: [0, BT / 2, 0], f: (c, x, y) => { c.set(y > 0 ? 0xff4f9a : 0x27357e); } }];
    [-1, 1].forEach((s) => {
      const z = s * 0.35;
      P.push({ g: box(0.34, 0.03, 0.22), c: 0x12b3c7, c2: 0x5fe0ea, p: [0.01, BT + 0.015, z] });
      P.push({ g: box(0.035, 0.2, 0.2), c: 0x0e8fa3, c2: 0x5fe0ea, p: [-0.15, BT + 0.11, z], r: [0, 0, 0.12] });
    });
    return P;
  }
  const deckGeo = () => E.geo("ride.deck", () => { const g = new T3.PlaneGeometry(BW * 0.94, BL, 2, 14); g.rotateX(-Math.PI / 2); bend(g, boardBend); g.translate(0, BT + 0.004, 0); return g; });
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
    deckM = E.soft(new T3.MeshLambertMaterial({ map: tex }), { rim: 1.5, fill: 0.3 }); deckM.userData.shared = true;
    return deckM;
  }

  /* ---------- snowmobile: kid-sized, round and bright. Body mesh + a small unlit mesh for the lights ---------- */
  const BODY = 0xffbe1a, BODY_HI = 0xffe36b, TRIM = 0xf2452e, DARK = 0x2b2f3a, DARK_HI = 0x4a5266, SEAT_Y = 0.47;
  function mobileParts() {
    const P = [], cB = new T3.Color(BODY), cH = new T3.Color(BODY_HI), cT = new T3.Color(TRIM), cD = new T3.Color(0x3a4050);
    // tread: a loop under the tunnel, with lugs and wheels
    const R = 0.17, zr = -0.95, zf = 0.0, sh = new T3.Shape();
    sh.moveTo(zr, 0); sh.lineTo(zf, 0); sh.absarc(zf, R, R, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(zr, 2 * R); sh.absarc(zr, R, R, Math.PI / 2, Math.PI * 1.5, false);
    const tr = new T3.ExtrudeGeometry(sh, { depth: 0.38, bevelEnabled: false, curveSegments: 5 }); tr.rotateY(-Math.PI / 2); tr.translate(0.19, 0, 0);
    P.push({ g: tr, c: 0x23262f, c2: 0x3a4050 });
    for (let i = 0; i < 4; i++) P.push({ g: box(0.43, 0.035, 0.06), c: 0x596273, p: [0, 0.012, zr + 0.02 + i * 0.3] });
    for (let i = 0; i < 4; i++) { const a = Math.PI * (0.62 + i * 0.25); P.push({ g: box(0.43, 0.035, 0.06), c: 0x596273, p: [0, R + Math.sin(a) * (R + 0.01), zr + Math.cos(a) * (R + 0.01)], r: [Math.PI / 2 - a, 0, 0] }); }
    [-1, 1].forEach((s) => [zr, (zr + zf) / 2, zf].forEach((z, i) => P.push({ g: new T3.CylinderGeometry(1, 1, 1, 8), c: i === 1 ? 0xcfd6e2 : SUN, p: [s * 0.196, i === 1 ? 0.12 : R, z], r: [0, 0, Math.PI / 2], s: [i === 1 ? 0.085 : 0.115, 0.02, i === 1 ? 0.085 : 0.115] })));
    // tunnel, tank, seat, back rest
    P.push({ g: box(0.44, 0.2, 1.36), c: mulHex(BODY, 0.82), c2: BODY, p: [0, 0.37, -0.42] });
    P.push({ g: ball(9, 6), c: mulHex(BODY, 0.85), c2: BODY_HI, p: [0, 0.42, 0.2], s: [0.3, 0.2, 0.34] });
    P.push({ g: ball(12, 7), c: DARK, c2: DARK_HI, p: [0, SEAT_Y, -0.5], s: [0.215, 0.1, 0.53] });
    P.push({ g: ball(8, 5), c: DARK, c2: DARK_HI, p: [0, 0.67, -0.99], s: [0.19, 0.14, 0.075], r: [-0.2, 0, 0] });
    // hood: bright, with a racing stripe and a dark belly
    const nose = (v) => { const f = Math.max(0, v.z); v.y -= 0.3 * f * f * (v.y > 0 ? 1 : 0.25); v.x *= 1 - 0.16 * f * f; };
    P.push({ g: bend(ball(14, 9), nose), p: [0, 0.45, 0.85], s: [0.41, 0.32, 0.58], f: (c, x, y) => { if (y < -0.5) c.copy(cD); else c.copy(cB).lerp(cH, U.clamp(y * 0.9 + 0.2, 0, 1)); } });
    P.push({ g: bend(new T3.SphereGeometry(1, 2, 7, Math.PI / 2 - 0.19, 0.38, 0.1, 1.5), nose), c: TRIM, c2: 0xff6a4a, p: [0, 0.45, 0.85], s: [0.418, 0.327, 0.592] });
    // windscreen: a clear-blue shield, brighter along the top edge
    P.push({ g: new T3.SphereGeometry(1, 8, 4, Math.PI / 2 - 1.05, 2.1, 0.3, 1.2), c: 0x4aa8ea, c2: 0xd6f0ff, p: [0, 0.5, 0.2], s: [0.39, 0.58, 0.33] });
    // headlight housing (the lens is in the light mesh), nose bumper
    P.push({ g: ball(9, 6), c: DARK, c2: DARK_HI, p: [0, 0.5, 1.3], s: [0.15, 0.15, 0.12] });
    // steering: post, bar, grips, a yellow hub
    P.push(rod([0, 0.6, 0.38], [0, 0.9, 0.1], 0.035, 0x3a4050, 6, true));
    P.push(rod([-0.36, 0.905, 0.09], [0.36, 0.905, 0.09], 0.028, 0x8f9bb0, 6, true));
    [-1, 1].forEach((s) => P.push(rod([s * 0.21, 0.905, 0.09], [s * 0.38, 0.905, 0.09], 0.045, 0x1c1e25, 6)));
    P.push({ g: ball(7, 5), c: TRIM, p: [0, 0.905, 0.09], s: 0.06 });
    // running boards, front skis on struts
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.25, 0.045, 1.02), c: 0x3a4050, c2: 0x596273, p: [s * 0.335, 0.225, -0.18] });
      P.push({ g: skiGeo(0.17, 0.045, 0.98, 0.17, 6), p: [s * 0.47, 0.024, 0.96], f: (c, x, y) => { c.set(y > 0 ? 0xff6a4a : TRIM); if (y < 0) c.multiplyScalar(0.75); } });
      P.push(rod([s * 0.47, 0.05, 0.9], [s * 0.27, 0.42, 0.8], 0.034, 0x3a4050, 6, true));
      P.push({ g: ball(6, 4), c: SUN, p: [s * 0.47, 0.07, 0.9], s: [0.055, 0.045, 0.09] });
    });
    // snow flap, whip flag
    P.push({ g: box(0.36, 0.2, 0.025), c: 0x23262f, p: [0, 0.27, -1.13], r: [0.3, 0, 0] });
    P.push(rod([0.17, 0.45, -1.04], [0.17, 1.5, -1.12], 0.013, 0x3a4050, 5, true));
    P.push({ g: bend(box(0.02, 0.2, 0.3, 1, 1, 1), (v) => { if (v.z < 0) v.y *= 0.1; }), c: TRIM, c2: 0xff8a3d, p: [0.17, 1.4, -1.27] });
    return P;
  }
  function mobileLights() {
    return [
      { g: ball(9, 5), c: 0xffe9a0, c2: 0xffffff, p: [0, 0.5, 1.345], s: [0.115, 0.115, 0.085] },
      { g: box(0.24, 0.06, 0.03), c: 0xff3b30, p: [0, 0.5, -1.105] }];
  }
  function mulHex(hex, k) { return new T3.Color(hex).multiplyScalar(k).getHex(); }

  /** Fresh meshes of a ride for one kid (the geometry is shared). See the file header. */
  Rides.build = function (id) {
    const M = (g, m) => new T3.Mesh(g, m || mat());
    if (id === "skates") return { foot: () => M(geo("skate", skateParts)), h: 0.118, shadow: [1, 1.2] };
    if (id === "skis") return { root: [M(geo("skis", skiParts))], poles: M(geo("poles", poleParts)), h: 0.058, shadow: [1.05, 2.1] };
    if (id === "snowboard") return { root: [M(geo("board", boardParts)), M(deckGeo(), deckMat())], h: BT + 0.035, shadow: [1.15, 2.1] };
    if (id === "snowmobile") return { root: [M(geo("mobile", mobileParts)), M(geo("mobileL", mobileLights), E.basic(0xffffff, { vertexColors: true }))], h: SEAT_Y + 0.1 - 0.64, shadow: [1.75, 2.9] };
    return null;
  };

  /* ---------- shop pictures ---------- */
  /** What the shop card shows: the ride alone, laid out so it reads at a glance. */
  function display(id) {
    const g = new T3.Group(), add = (m, x, y, z, rx, ry, rz) => { m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m; };
    const M = (parts, m) => new T3.Mesh(Array.isArray(parts) ? E.merge(parts) : parts, m || mat());
    if (id === "boots" || id === "skates") {
      const sk = id === "skates", col = sk ? 0xf4f6fb : 0x8a5a3a, lo = mulHex(col, 0.8);
      const boot = () => {
        const P = [
          { g: new T3.CylinderGeometry(0.125, 0.135, 0.3, 10), c: lo, c2: col, p: [0, -0.2, 0] },
          { g: ball(10, 6), c: lo, c2: col, p: [0, -0.4, 0.07], s: [0.135, 0.085, 0.21] },
          { g: new T3.CylinderGeometry(1, 1, 1, 10), c: sk ? 0x1fb4dc : 0x3d2a1c, p: [0, -0.4425, 0.07], s: [0.14, 0.036, 0.218] },
          { g: new T3.TorusGeometry(0.135, 0.045, 5, 10), c: sk ? 0x1fb4dc : 0xd5dded, c2: sk ? 0x5fd4f0 : 0xf6f8fc, p: [0, -0.05, 0], r: [Math.PI / 2, 0, 0] }];
        for (let i = 0; i < 3; i++) P.push({ g: box(0.11, 0.018, 0.03), c: sk ? 0x1fb4dc : 0xffd23f, p: [0, -0.3 + i * 0.07, 0.125 + i * 0.004] });
        return M(sk ? P.concat(skateParts().slice(0, 4)) : P);
      };
      add(boot(), -0.17, 0, 0.05, 0, 0.5, 0); add(boot(), 0.2, 0, -0.08, 0, -0.25, 0);
      g.userData.view = [0.75, 0.28];
    } else if (id === "skis") {
      add(M(geo("skis", skiParts)), 0, 0, 0, 0, 0, 0);
      const pl = M(geo("poles", poleParts)); add(pl, 0, 0.055, 0.75, Math.PI / 2, 0, 0); pl.scale.x = 0.85;
      g.rotation.order = "ZXY"; g.rotation.set(1.0, Math.PI, 0.5); g.userData.view = [0.3, 0.3, 1.04];
    } else if (id === "snowboard") {
      add(M(geo("board", boardParts))); add(M(deckGeo(), deckMat()));
      g.rotation.order = "ZXY"; g.rotation.set(1.05, Math.PI, 0.6); g.userData.view = [0.3, 0.3, 1.04];
    } else if (id === "snowmobile") {
      add(M(geo("mobile", mobileParts))); add(M(geo("mobileL", mobileLights), E.basic(0xffffff, { vertexColors: true })));
      g.userData.view = [0.72, 0.3, 1.22];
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
  Rides.thumb = function (id, size) {
    if (!BY[id]) id = "boots";
    const S = Math.round(U.clamp(+size || 128, 32, 512)), key = id + ":" + S;
    if (thumbs[key]) return thumbs[key];
    try {
      const st = getStudio(), R = E.renderer, B = S > 128 ? 512 : 256, obj = display(id), v = obj.userData.view;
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
