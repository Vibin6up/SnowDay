/* Mini-game: Sled Hill.  Spec: DESIGN.md "Game 3: Sled Hill" + DESIGN_v2 "Game 3".
   Question pattern: GATES. A ~90 s downhill run with 5 gate rounds. Each round the question shows in the banner
   (and is read aloud) for a grade-aware lead time (5.75 s grades 1-2, 4 s grades 3-5), then answer gates come
   out of the fog. Steer through the right one: boost, sparkles, +2 coins. Wrong gate or a miss: snow puff, short
   slowdown, the right answer is shown. Trees and rocks bump and wobble (never a crash-out). Snowflakes: +1 coin per 5.

   How it moves: the sled stays at z = SZ and the hill scrolls toward +z (keeps everything inside the sky dome).
   Everything on the slope comes from fixed pools (no create/destroy in the loop, no per-frame allocations).
   Static scenery is merged into one vertex-coloured mesh per object (trees, clusters, gates, sled) to stay far
   under the draw-call budget.

   Test hook (harmless when unset): window.SD_SLED_TEST = { time: 3, steer: "right" | "wrong" }
     time  = game-clock multiplier, steer = autopilot through the right / a wrong gate.
     The game writes its progress to SD_SLED_TEST.state. */
(function (SD) {
  "use strict";
  const K = 0.3, SLOPE = Math.atan(K), COS = Math.cos(SLOPE);
  const h = (z) => (z + 70) * K;         // ground height at z (bottom of the hill is z = -70)
  const SZ = 4;                          // the sled's z (the world scrolls past it)
  const SPAWN_Z = -125, GATE_Z = -95, KILL_Z = SZ + 16;   // things spawn far out in the fog; gates grow out of the snow
  const XMAX = 7.4;
  const CRUISE = 15, BOOST = 24, SLOW = 8.5;
  const ROUNDS = 5, ROUND_GAP = 16;
  const LANE_COL = [0xe84855, 0x3a8ee6, 0xff9f1c, 0x9b5de5];
  const LANE_CSS = ["#e84855", "#3a8ee6", "#ff9f1c", "#9b5de5"];
  const LANE_NAME = ["Red", "Blue", "Orange", "Purple"];
  const PINE = 0x2f7d5b, PINE_D = 0x24644a, BARK = 0x7a4a2e, SNOW = 0xf4f9ff, SHADE = 0xd3e0f0;

  /* ---------- Geometry baking: many parts -> one vertex-coloured BufferGeometry (one draw call) ---------- */
  function bake(THREE, parts) {
    const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const c = new THREE.Color(), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (const pt of parts) {
      const g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
      const r = pt.r || [0, 0, 0], p = pt.p || [0, 0, 0], s = pt.s == null ? 1 : pt.s;
      e.set(r[0], r[1], r[2]); q.setFromEuler(e); P.set(p[0], p[1], p[2]);
      if (typeof s === "number") S.set(s, s, s); else S.set(s[0], s[1], s[2]);
      m.compose(P, q, S); g.applyMatrix4(m);
      const pa = g.attributes.position, na = g.attributes.normal;
      let y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
      c.setHex(pt.c); const ao = pt.ao == null ? 1 : pt.ao;
      for (let i = 0; i < pa.count; i++) {
        pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); nor.push(na.getX(i), na.getY(i), na.getZ(i));
        const k = y1 > y0 ? (pa.getY(i) - y0) / (y1 - y0) : 1, sh = ao + (1 - ao) * k;
        col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      g.dispose(); pt.g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  function parts(THREE) {
    const cyl = (a, b, hh, n) => new THREE.CylinderGeometry(a, b, hh, n || 8);
    const cone = (r, hh, n) => new THREE.ConeGeometry(r, hh, n || 8);
    const dome = (r) => new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const disc = (r) => new THREE.CircleGeometry(r, 14);
    const onSlope = [-Math.PI / 2 - SLOPE, 0, 0];
    return {
      cyl, cone, dome, disc, onSlope,
      /** One snowy pine at local (x, z) on the slope, scale s. */
      tree(list, x, z, s) {
        const y = z * K;
        list.push({ g: disc(1.45 * s), c: SHADE, p: [x, y + 0.05, z], r: onSlope });
        list.push({ g: cyl(0.18, 0.24, 0.9, 7), c: BARK, p: [x, y + 0.45 * s, z], s, ao: 0.6 });
        [[1.5, 1.6, 1.3], [1.15, 1.4, 2.2], [0.8, 1.2, 3.0]].forEach(([r, hh, yy], i) => {
          list.push({ g: cone(r, hh, 8), c: i % 2 ? PINE_D : PINE, p: [x, y + yy * s, z], s, r: [0, i * 0.4, 0], ao: 0.68 });
          list.push({ g: cone(r * 0.6, hh * 0.45, 8), c: SNOW, p: [x, y + (yy + hh * 0.3) * s, z], s, r: [0, i * 0.4, 0], ao: 0.88 });
        });
      },
      lump(list, x, z, sx, sy, sz) { list.push({ g: dome(1), c: SNOW, p: [x, z * K - 0.1, z], s: [sx, sy, sz], ao: 0.86 }); }
    };
  }

  /* ---------- Canvas textures ---------- */
  function rr(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const FONT = "Sniglet, 'Trebuchet MS', 'Arial Rounded MT Bold', sans-serif";
  /** Answer board: state 0 normal, 1 right answer (green). */
  function drawGate(g, text, lane, state) {
    const W = 512, H = 256;
    g.fillStyle = LANE_CSS[lane]; g.fillRect(0, 0, W, H);
    rr(g, 16, 16, W - 32, H - 32, 34); g.fillStyle = state === 1 ? "#2fbf5b" : "#ffffff"; g.fill();
    g.fillStyle = "rgba(255,255,255,.95)"; rr(g, 0, 0, W, 22, 10); g.fill();          // snow on top
    g.textAlign = "center"; g.textBaseline = "middle";
    let fs = 188; g.font = `800 ${fs}px ${FONT}`;
    while (fs > 60 && g.measureText(text).width > W - 70) { fs -= 8; g.font = `800 ${fs}px ${FONT}`; }
    g.lineJoin = "round"; g.lineWidth = Math.max(8, fs * 0.09);
    g.strokeStyle = state === 1 ? "#14692f" : "rgba(29,43,79,.15)"; g.strokeText(text, W / 2, H / 2 + 12);
    g.fillStyle = state === 1 ? "#ffffff" : "#1d2b4f"; g.fillText(text, W / 2, H / 2 + 12);
    if (state === 1) { g.font = `800 64px ${FONT}`; g.fillStyle = "#fff"; g.fillText("✓", W - 62, 66); }
  }
  function drawFinish(g) {
    const W = 512, H = 72, sq = 12;
    g.fillStyle = "#d93a48"; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += sq) for (let x = 0; x < 72; x += sq) { g.fillStyle = ((x + y) / sq) % 2 ? "#1d2b4f" : "#fff"; g.fillRect(x, y, sq, sq); g.fillRect(W - 72 + x, y, sq, sq); }
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 54px ${FONT}`;
    g.lineWidth = 8; g.strokeStyle = "#7d1f2a"; g.strokeText("FINISH!", W / 2, H / 2 + 3);
    g.fillStyle = "#fff"; g.fillText("FINISH!", W / 2, H / 2 + 3);
  }

  function sledParts(THREE, P) {
    const list = [], RED = 0xd93a48, RED_L = 0xf06a72, MET = 0x8b95a6, WOOD = 0xa8703f;
    list.push({ g: new THREE.BoxGeometry(1.1, 0.12, 2.2), c: RED, p: [0, 0.32, 0], ao: 0.8 });
    list.push({ g: new THREE.BoxGeometry(0.9, 0.03, 1.9), c: RED_L, p: [0, 0.395, -0.05] });
    [-1, 1].forEach((s) => {
      list.push({ g: new THREE.BoxGeometry(0.1, 0.16, 2.2), c: WOOD, p: [s * 0.55, 0.42, 0], ao: 0.7 });
      list.push({ g: new THREE.BoxGeometry(0.08, 0.06, 2.4), c: MET, p: [s * 0.45, 0.04, -0.05] });
      list.push({ g: new THREE.TorusGeometry(0.22, 0.045, 6, 10, Math.PI), c: MET, p: [s * 0.45, 0.26, 1.15], r: [0, Math.PI / 2, 0] });
      [-0.75, 0.55].forEach((z) => list.push({ g: new THREE.BoxGeometry(0.08, 0.26, 0.08), c: MET, p: [s * 0.45, 0.19, z] }));
    });
    list.push({ g: new THREE.TorusGeometry(0.42, 0.035, 5, 14, Math.PI), c: 0xffd166, p: [0, 0.45, 1.05], r: [-0.25, 0, 0] });   // rope loop
    return bake(THREE, list);
  }

  SD.Games.register({
    id: "sled", name: "Sled Hill", icon: "🛷", color: 0xffd5d9, status: "ready",
    blurb: "Zoom down the hill and ride through the right answer!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid;
      const P = parts(THREE), HOOK = window.SD_SLED_TEST || null;
      const TS = (HOOK && +HOOK.time) || 1;
      const grade = ctx.grade || (ctx.player && ctx.player.grade) || 3;
      const LEAD = grade <= 2 ? 5.75 : 4;
      const vmat = E.mat(0xffffff, { vertexColors: true, sparkle: false });   // sparkle is world-space: it would slide on moving things
      const sfx = (name, alt) => { const f = A.sfx[name] || A.sfx[alt] || A.sfx.tap; try { f(); } catch (e) { /* audio is optional */ } };
      const say = (text, ms, speak) => {
        if (ctx.banner.length >= 3) ctx.banner(text, ms, speak);
        else { ctx.banner(text, ms); if (speak) A.say(speak); }
      };

      /* ----- the hill: one big plane on the slope with a scrolling snow texture ----- */
      const HILL_W = 220, HILL_L = 240, TILE = 12;
      const hillTex = E.canvasTex(256, 256, (g) => {
        g.fillStyle = "#f3f8fe"; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 26; i++) {
          const x = U.rand(0, 256), y = U.rand(0, 256), r = U.rand(16, 50);
          for (let ox = -256; ox <= 256; ox += 256) for (let oy = -256; oy <= 256; oy += 256) {
            const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
            gr.addColorStop(0, "rgba(186,208,236,0.42)"); gr.addColorStop(1, "rgba(186,208,236,0)");
            g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
          }
        }
        g.strokeStyle = "rgba(160,188,224,0.35)"; g.lineWidth = 2.5;
        for (let i = 0; i < 9; i++) {
          const y0 = U.rand(0, 256), k = U.randi(1, 3), ph = U.rand(0, 6);
          for (let oy = -256; oy <= 256; oy += 256) { g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y0 + oy + Math.sin(x / 256 * Math.PI * 2 * k + ph) * 5); g.stroke(); }
        }
        g.fillStyle = "rgba(255,255,255,0.95)";
        for (let i = 0; i < 70; i++) g.fillRect(U.rand(0, 256), U.rand(0, 256), 2, 2);
      });
      hillTex.wrapS = hillTex.wrapT = THREE.RepeatWrapping;
      hillTex.repeat.set(HILL_W / TILE, HILL_L / COS / TILE);
      hillTex.anisotropy = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
      const hill = new THREE.Mesh(new THREE.PlaneGeometry(HILL_W, HILL_L / COS), new THREE.MeshLambertMaterial({ color: 0xffffff, map: hillTex }));
      hill.rotation.x = -Math.PI / 2 - SLOPE; hill.position.set(0, h(-80), -80); ctx.add(hill);
      const mtn = S.mountains(); mtn.position.set(0, -22, -10); mtn.scale.set(1.55, 1.75, 1.55);
      // this game sees further than the yard: push the fog out (restored on exit)
      const fog = E.scene.fog, fogNear = fog ? fog.near : 0, fogFar = fog ? fog.far : 0;
      if (fog) { fog.near = 45; fog.far = 175; } ctx.add(mtn);

      /* ----- geometry variants (baked once) ----- */
      const clusterGeos = [0, 1, 2].map((v) => {
        const l = [];
        const n = 3 + v % 2;
        for (let i = 0; i < n; i++) P.tree(l, U.rand(-2.6, 2.6), -5 + i * (10 / n) + U.rand(-1, 1), U.rand(0.85, 1.5));
        P.lump(l, U.rand(-2, 2), U.rand(-4, 4), U.rand(1.8, 2.6), 0.7, U.rand(1.2, 1.8));
        if (v !== 1) P.lump(l, U.rand(-2, 2), U.rand(-4, 4), 1.4, 0.55, 1.1);
        return bake(THREE, l);
      });
      const treeGeo = (() => { const l = []; P.tree(l, 0, 0, 1); return bake(THREE, l); })();
      const rockGeo = (() => {
        const l = [{ g: P.disc(1.25), c: SHADE, p: [0, 0.05, 0], r: P.onSlope }];
        l.push({ g: new THREE.DodecahedronGeometry(0.75, 0), c: 0x8d97a8, p: [0, 0.32, 0], s: [1.35, 0.8, 1.1], r: [0.3, 0.5, 0], ao: 0.6 });
        l.push({ g: new THREE.SphereGeometry(0.78, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: SNOW, p: [0, 0.5, 0], s: [1.2, 0.45, 0.95], ao: 0.85 });
        return bake(THREE, l);
      })();
      const bumpGeo = (() => { const l = []; P.lump(l, 0, 0, 2.4, 0.55, 1.7); return bake(THREE, l); })();

      /* ----- pools ----- */
      const clusters = [];
      const CL_N = 13, CL_GAP = 13, CL_SPAN = CL_N * CL_GAP;
      [-1, 1].forEach((side) => {
        for (let i = 0; i < CL_N; i++) {
          const m = ctx.add(new THREE.Mesh(clusterGeos[(i + (side > 0 ? 1 : 0)) % 3], vmat));
          clusters.push({ m, side, x: side * U.rand(13, 17), z: KILL_Z - (i + (side > 0 ? 0.5 : 0)) * CL_GAP });
        }
      });
      const obs = [];   // trees, rocks, bumps in the lane
      const addObs = (geo, kind, n) => { for (let i = 0; i < n; i++) { const m = ctx.add(new THREE.Mesh(geo, vmat)); m.visible = false; obs.push({ m, kind, on: false, x: 0, z: 0, s: 1, wob: 0, hit: false }); } };
      addObs(treeGeo, "tree", 7); addObs(rockGeo, "rock", 3); addObs(bumpGeo, "bump", 3);

      // particles: one THREE.Points each
      const dotTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.45, "rgba(250,253,255,.9)"); r.addColorStop(1, "rgba(235,245,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      const starTex = E.canvasTex(64, 64, (g) => {
        g.translate(32, 32); g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(160,90,0,.55)"; g.lineWidth = 3;
        g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 9 : 29, a = i * Math.PI / 4; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } g.closePath(); g.stroke(); g.fill();
      });
      const flakeTex = E.canvasTex(128, 128, (g) => {
        g.translate(64, 64);
        const gl = g.createRadialGradient(0, 0, 0, 0, 0, 62); gl.addColorStop(0, "rgba(140,210,255,.75)"); gl.addColorStop(0.6, "rgba(140,210,255,.35)"); gl.addColorStop(1, "rgba(140,210,255,0)");
        g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 62, 0, Math.PI * 2); g.fill();
        const arm = () => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a); g.moveTo(0, 0); g.lineTo(ca * 44, sa * 44);
          [[24, 13], [36, 9]].forEach(([d, b]) => { const px = ca * d, py = sa * d; g.moveTo(px, py); g.lineTo(px + Math.cos(a + 0.8) * b, py + Math.sin(a + 0.8) * b); g.moveTo(px, py); g.lineTo(px + Math.cos(a - 0.8) * b, py + Math.sin(a - 0.8) * b); }); } g.stroke(); };
        g.lineCap = "round"; g.strokeStyle = "#1f74c9"; g.lineWidth = 14; arm(); g.strokeStyle = "#ffffff"; g.lineWidth = 7; arm();
      });
      function makePts(n, tex, size, colors) {
        const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        let col = null; if (colors) { col = new Float32Array(n * 3).fill(1); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, transparent: true, depthWrite: false, vertexColors: !!colors, alphaTest: 0.03 }));
        pts.frustumCulled = false; ctx.add(pts);
        return { pts, geo, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), n, i: 0 };
      }
      const spray = makePts(200, dotTex, 0.5), puff = makePts(70, dotTex, 1.0), spark = makePts(110, starTex, 0.55, true);
      spray.pts.material.color.setHex(0xffffff); puff.pts.material.color.setHex(0xeaf3ff);
      const FL_N = 30, flakes = makePts(FL_N, flakeTex, 1.6);
      const fl = []; for (let i = 0; i < FL_N; i++) fl.push({ on: false, x: 0, z: 0 });
      function emit(Pt, x, y, z, vx, vy, vz, life, r, g, b) {
        const i = Pt.i; Pt.i = (i + 1) % Pt.n;
        Pt.pos[i * 3] = x; Pt.pos[i * 3 + 1] = y; Pt.pos[i * 3 + 2] = z;
        Pt.vel[i * 3] = vx; Pt.vel[i * 3 + 1] = vy; Pt.vel[i * 3 + 2] = vz; Pt.life[i] = life;
        if (Pt.col) { Pt.col[i * 3] = r; Pt.col[i * 3 + 1] = g; Pt.col[i * 3 + 2] = b; }
      }
      function stepPts(Pt, dt, grav, scroll, drag) {
        const p = Pt.pos, v = Pt.vel, L = Pt.life, dk = Math.exp(-dt * drag);
        for (let i = 0; i < Pt.n; i++) {
          if (L[i] <= 0) continue;
          L[i] -= dt;
          const j = i * 3;
          v[j + 1] -= grav * dt; v[j] *= dk; v[j + 1] *= dk; v[j + 2] *= dk;
          p[j] += v[j] * dt; p[j + 1] += (v[j + 1] + scroll * K) * dt; p[j + 2] += (v[j + 2] + scroll) * dt;   // scroll along the slope
          if (L[i] <= 0 || (grav > 6 && p[j + 1] < h(p[j + 2]))) { L[i] = 0; p[j + 1] = -9999; }
        }
        Pt.geo.attributes.position.needsUpdate = true;
        if (Pt.col) Pt.geo.attributes.color.needsUpdate = true;
      }
      const SPARK_C = [[1, 0.82, 0.2], [1, 0.45, 0.7], [0.35, 0.85, 1], [1, 1, 1], [0.5, 1, 0.5]];
      function sparkBurst(x, y, z, n, spd) {
        for (let i = 0; i < n; i++) { const c = SPARK_C[i % 5], a = Math.random() * 6.283, u = U.rand(-0.6, 1);
          emit(spark, x, y, z, Math.cos(a) * spd * U.rand(0.4, 1), (u + 0.7) * spd * 0.8, Math.sin(a) * spd * U.rand(0.4, 1), U.rand(0.6, 1.1), c[0], c[1], c[2]); }
      }
      function puffBurst(x, y, z, n, spd) { for (let i = 0; i < n; i++) emit(puff, x + U.rand(-0.5, 0.5), y + U.rand(0, 0.6), z + U.rand(-0.5, 0.5), U.rand(-spd, spd), U.rand(0.5, 1.6) * spd, U.rand(-spd, spd), U.rand(0.5, 0.9)); }

      // gates: 4 arches (one per lane colour) + 4 sign boards; finish arch
      const GATE_HW = 1.9;
      const gates = LANE_COL.map((c, lane) => {
        const l = [];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 8; i++) l.push({ g: P.cyl(0.17, 0.17, 0.6, 8), c: i % 2 ? 0xffffff : c, p: [s * GATE_HW, 0.3 + i * 0.6, 0] });
          l.push({ g: new THREE.SphereGeometry(0.26, 10, 8), c: 0xffd166, p: [s * GATE_HW, 4.92, 0] });
          l.push({ g: P.cone(0.34, 0.95, 3), c, p: [s * (GATE_HW + 0.5), 4.55, 0], r: [0, 0, -s * Math.PI / 2], s: [1, 1, 0.25] });
          l.push({ g: P.dome(1), c: SNOW, p: [s * GATE_HW, -0.05, 0], s: [0.6, 0.38, 0.6], ao: 0.85 });
        });
        l.push({ g: new THREE.BoxGeometry(GATE_HW * 2 + 0.5, 2.45, 0.16), c, p: [0, 3.4, -0.02], ao: 0.85 });
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), vmat));
        const tex = E.canvasTex(512, 256, (g) => drawGate(g, "", lane, 0));
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: tex }));
        sign.position.set(0, 3.4, 0.08); grp.add(sign); ctx.add(grp);
        return { grp, tex, x: 0, sc: 1, pulse: 0, text: "" };
      });
      const finish = (() => {
        const l = [], RB = [0xe84855, 0xffd166, 0x3dbb63, 0x3a8ee6, 0x9b5de5, 0xff9f1c];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 11; i++) l.push({ g: P.cyl(0.3, 0.3, 0.7, 10), c: i % 2 ? 0x1d2b4f : 0xffffff, p: [s * 10, 0.35 + i * 0.7, 0] });
          l.push({ g: new THREE.SphereGeometry(0.42, 12, 8), c: 0xffd166, p: [s * 10, 7.9, 0] });
          l.push({ g: P.cone(0.6, 1.6, 3), c: 0xe84855, p: [s * 10.9, 7.4, 0], r: [0, 0, -s * Math.PI / 2], s: [1, 1, 0.25] });
          l.push({ g: P.dome(1), c: SNOW, p: [s * 10, -0.1, 0], s: [1.2, 0.6, 1.2], ao: 0.85 });
        });
        l.push({ g: new THREE.BoxGeometry(19.2, 2.9, 0.2), c: 0xd93a48, p: [0, 6.5, -0.05], ao: 0.85 });
        l.push({ g: new THREE.BoxGeometry(19.6, 0.06, 0.06), c: 0x6b4a32, p: [0, 4.95, 0] });
        for (let i = 0; i < 24; i++) l.push({ g: P.cone(0.32, 0.75, 3), c: RB[i % 6], p: [-9.2 + i * 0.8, 4.55 - Math.sin(i / 23 * Math.PI) * 0.35, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.25] });
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), vmat));
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(18.6, 2.62), new THREE.MeshBasicMaterial({ map: E.canvasTex(512, 72, drawFinish) }));
        sign.position.set(0, 6.5, 0.07); grp.add(sign); ctx.add(grp);
        return { grp, z: 0, on: false };
      })();

      /* ----- the sled + seated kid ----- */
      const rig = new THREE.Group(); rig.rotation.order = "YXZ"; ctx.add(rig);
      const sledM = new THREE.Mesh(sledParts(THREE, P), vmat); sledM.scale.setScalar(1.25); rig.add(sledM);
      const shadow = E.blobShadow(1); shadow.rotation.x = -Math.PI / 2 - SLOPE; ctx.add(shadow);
      const hidden = [];
      const proto = Object.getPrototypeOf(kid);
      let lean = 0, look = 0, fwd = 0;
      function seatPose(k) {
        for (let i = 0; i < 2; i++) { k.legs[i].rotation.x = -1.5; k.legs[i].rotation.z = (i ? 1 : -1) * 0.1; }
        if (!k.act || k.act.type === "oops") for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; k.arms[i].rotation.set(-1.15 + fwd * 0.5, 0, -s * 0.22); }
        k.body.rotation.set(fwd, 0, lean);
        k.head.rotation.set(0.04, look, -lean * 1.4);   // keep the head about level while the body leans
      }
      let mounted = true;
      rig.add(kid.root);
      kid.place(0, -0.55, 0); kid.root.position.y = -0.07; kid.act = null;
      kid.root.children.forEach((o) => { if (o.isMesh && o.visible) { o.visible = false; hidden.push(o); } });
      kid.update = function (dt) { proto.update.call(this, dt); seatPose(this); };

      /* ----- input ----- */
      const keys = { l: false, r: false };
      const onKey = (e) => {
        const down = e.type === "keydown", k = e.key;
        if (k === "ArrowLeft" || k === "a" || k === "A") { keys.l = down; e.preventDefault(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { keys.r = down; e.preventDefault(); }
      };
      const onBlur = () => { keys.l = keys.r = false; };
      window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlur);
      let drag = null;
      ctx.onPointer((e) => {
        if (e.type === "down") drag = { x: e.x, tx0: tx, moved: 0 };
        else if (e.type === "move" && drag) { drag.moved = Math.max(drag.moved, Math.abs(e.x - drag.x)); tx = U.clamp(drag.tx0 + (e.x - drag.x) * (2 * XMAX) / (0.55 * window.innerWidth), -XMAX, XMAX); }
        else if (e.type === "up" && drag) { if (drag.moved < 10) tx = U.clamp(tx + (e.x < window.innerWidth / 2 ? -2.6 : 2.6), -XMAX, XMAX); drag = null; }
      });

      /* ----- state ----- */
      let T = 0, phase = "intro", introStep = 0, finT = 0, ended = false;
      let v = 0, sx = 0, tx = 0, vx = 0, knock = 0, hopY = 0, hopV = 0, sprayAcc = 0;
      let boostT = 0, slowT = 0, fovKick = 0, shake = 0, invT = 0, hillOff = 0;
      let dist = 0, nextEvt = 30, lastLineX = 99;
      let rowT = 0, roundI = 0, rs = "idle", nextAskT = 5.4, askT = 0, rowZ = 0, q = null, ans = null, rightLane = 0, nAns = 0, lastPassT = 0;
      let choiceSpeech = "", choiceUntil = 0;
      let right = 0, nFlakes = 0, coinsEarned = 0;
      const gx = [0, 0, 0, 0];
      const camP = [0, 0, 0], camL = [0, 0, 0], cam = { a: Math.PI * 0.8, r: 7.5, h: 2.4, c: 0 }, cl = new THREE.Vector3(0, h(SZ) + 1.3, SZ);
      const baseFov = E.camera.fov; let fov = baseFov;
      const report = (extra) => { if (HOOK) HOOK.state = { phase, round: roundI, right, flakes: nFlakes, coins: coinsEarned, T: +T.toFixed(1), extra: extra || "" }; };
      const chips = () => ctx.chips([{ id: "gates", icon: "🚩", value: `${roundI}/${ROUNDS}` }, { id: "flakes", icon: "❄️", value: nFlakes }]);
      chips(); report();
      E.snow.position.set(0, h(SZ) - 6, SZ - 10);

      function placeAll() {
        for (const c of clusters) c.m.position.set(c.x, h(c.z), c.z);
        rig.position.set(sx, h(SZ), SZ); rig.rotation.set(SLOPE, Math.PI, 0);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95, 1.6, 1);
      }
      placeAll();
      camP[0] = Math.sin(cam.a) * cam.r; camP[1] = h(SZ) + cam.h; camP[2] = SZ + Math.cos(cam.a) * cam.r; cl.toArray(camL); E.setCamera(camP, camL, true);

      /* ----- spawning ----- */
      function freeObs(kind) { for (const o of obs) if (!o.on && o.kind === kind) return o; return null; }
      function spawnObs(kind, x) {
        const o = freeObs(kind); if (!o) return;
        o.on = true; o.hit = false; o.wob = 0; o.x = x; o.z = SPAWN_Z; o.s = kind === "tree" ? U.rand(0.75, 1.0) : 1;
        o.m.visible = true; o.m.scale.setScalar(o.s); o.m.rotation.set(0, 0, 0);
      }
      function spawnLine() {
        let x = U.rand(-6.5, 6.5); if (Math.abs(x - lastLineX) < 2) x = -x;
        const x2 = Math.random() < 0.5 ? x : U.clamp(x + U.rand(-5, 5), -6.5, 6.5);
        let n = 0;
        for (let i = 0; i < FL_N && n < 5; i++) if (!fl[i].on) { const f = fl[i]; f.on = true; f.x = x + (x2 - x) * n / 4; f.z = SPAWN_Z - n * 3; n++; }
        lastLineX = x;
        return x;
      }
      function spawnEvent() {
        const r = Math.random();
        if (r < 0.34) { const lx = spawnLine(); let ox = U.rand(-7, 7); if (Math.abs(ox - lx) < 2.5) ox = lx > 0 ? lx - 4.5 : lx + 4.5; if (Math.random() < 0.6) spawnObs("tree", ox); }
        else if (r < 0.46) spawnObs("bump", U.rand(-5, 5));
        else {
          const x1 = U.rand(-7, 7); spawnObs(Math.random() < 0.75 ? "tree" : "rock", x1);
          if (Math.random() < 0.45) { let x2 = U.rand(-7, 7); if (Math.abs(x2 - x1) < 4) x2 = x1 > 0 ? x1 - 6 : x1 + 6; spawnObs("tree", U.clamp(x2, -7, 7)); }
        }
      }
      function quiet() {
        if (finish.on || phase !== "run") return true;
        if (rs === "ask") return T > askT + LEAD - (GATE_Z - SPAWN_Z + 42) / CRUISE;   // keep the lane in front of the gates clear
        if (rs === "gates") return false;
        return roundI >= ROUNDS;
      }

      /* ----- gate rounds ----- */
      function ask() {
        q = ctx.Q.next({ inWorld: true }); ans = q.answers.slice();
        if (ans.length > 4) { const c = ans.find((a) => a.correct) || ans[0]; ans = U.shuffle(U.shuffle(ans.filter((a) => a !== c)).slice(0, 3).concat([c])); }
        nAns = ans.length; rightLane = Math.max(0, ans.findIndex((a) => a.correct));
        askT = T; rs = "ask";
        say(q.title, 0, q.speak || q.title);
        report("ask");
      }
      function showGates() {
        rs = "gates"; rowZ = GATE_Z; rowT = T;
        const spread = nAns >= 4 ? 3.8 : nAns === 3 ? 5 : 6.8, sc = nAns >= 4 ? 0.86 : 1;
        const names = [];
        for (let i = 0; i < 4; i++) {
          const G = gates[i];
          if (i >= nAns) { G.grp.visible = false; continue; }
          G.x = gx[i] = (i - (nAns - 1) / 2) * spread; G.sc = sc; G.pulse = 0; G.text = String(ans[i].text);
          drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, 0); G.tex.needsUpdate = true;
          G.grp.visible = true; G.grp.scale.setScalar(sc);
          names.push(`${LANE_NAME[i]}: ${G.text}`);
        }
        const st = ctx.settings || {};
        choiceSpeech = st.readChoices === false || q.speakChoices === false ? "" : names.join(". ");
        choiceUntil = T + 2.5 * TS;
        sfx("whoosh");
        report("gates");
      }
      function judge() {
        let lane = -1;
        for (let i = 0; i < nAns; i++) if (Math.abs(sx - gx[i]) < GATE_HW * gates[i].sc + 0.25) lane = i;
        const ok = lane === rightLane, ms = Math.round((T - askT) * 1000 / TS), rightText = gates[rightLane].text;
        try { ctx.Q.record(q, ok, ms); } catch (e) { console.error(e); }
        roundI++; rs = "after"; lastPassT = T; nextAskT = Math.max(askT + ROUND_GAP, T + 3.5);
        const G = gates[rightLane];
        drawGate(G.tex.sdCanvas.getContext("2d"), rightText, rightLane, 1); G.tex.needsUpdate = true; G.pulse = 1;
        choiceSpeech = "";
        if (ok) {
          right++; coinsEarned += 2; ctx.coins(2);
          sfx("right"); sfx("whoosh");
          boostT = 2.4; fovKick = 1; slowT = 0;
          sparkBurst(G.x, h(rowZ) + 3.4, rowZ, 46, 7); sparkBurst(sx, h(SZ) + 1.5, SZ, 24, 4);
          say(`Yes! ${rightText}  ⭐ +2`, 1900);
          kid.react("cheer");
        } else {
          sfx("wrong"); sfx("splat");
          slowT = 1.7; v *= 0.7; boostT = 0; shake = 0.5;
          puffBurst(sx, h(SZ) + 0.6, SZ - 1, 26, 3.2);
          say(lane < 0 ? `Missed! The answer is ${rightText}` : `The answer is ${rightText}`, 3000, `The answer is ${rightText}`);
          kid.react("oops");
        }
        chips(); report(ok ? "right" : "wrong");
      }

      function bump(o) {
        o.hit = true; invT = 0.7;
        if (o.kind === "bump") { hopV = 5.5 + v * 0.12; sfx("whoosh"); return; }
        v = Math.max(7, v * 0.55); knock = (sx >= o.x ? 1 : -1) * 9; shake = 0.7;
        if (o.kind === "tree") { o.wob = 1; puffBurst(o.x, h(o.z) + 2.6 * o.s, o.z, 18, 2); }
        puffBurst(sx, h(SZ) + 0.5, SZ - 0.8, 12, 2.4);
        sfx("crunch"); sfx("splat", "pop");
        if (!kid.act) kid.react("oops");
      }

      function end() {
        if (ended) return; ended = true;
        ctx.finish({
          title: right >= 4 ? "Super sledding!" : right >= 2 ? "What a ride!" : "Nice ride!",
          lines: [`Right gates: ${right} of ${ROUNDS}`, `Snowflakes caught: ${nFlakes}`, `Coins earned: ${coinsEarned}`],
          coins: 0, score: right * 10 + nFlakes
        });
      }

      /* ----- the loop ----- */
      ctx.every((dt0) => {
        if (dt0 <= 0) return;
        const dt = dt0 * TS; T += dt;

        // intro countdown
        if (phase === "intro") {
          if (introStep === 0 && T > 0.2) { introStep = 1; say("Drag or use ← → to steer!", 1700, "Drag left and right to steer!"); kid.react("wave"); }
          else if (introStep === 1 && T > 1.9) { introStep = 2; say("Ready…", 900); sfx("tick"); }
          else if (introStep === 2 && T > 2.9) { introStep = 3; say("Set…", 900); sfx("tick"); }
          else if (introStep === 3 && T > 3.9) { introStep = 4; say("GO! 🛷", 1100); sfx("jingle"); sfx("whoosh"); phase = "run"; report(); }
        }

        // speed
        boostT -= dt; slowT -= dt; invT -= dt;
        let vt = phase === "run" ? (boostT > 0 ? BOOST : slowT > 0 ? SLOW : CRUISE) : 0;
        if (phase === "finish") vt = 0;
        v += (vt - v) * Math.min(1, dt * (phase === "finish" ? 1.4 : vt > v ? 1.6 : 2.5));
        if (v < 0.01) v = 0;
        const dz = v * dt; dist += dz;

        // steering
        if (phase === "run") {
          const kd = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
          if (kd) tx = U.clamp(tx + kd * 12 * dt, -XMAX, XMAX);
          if (HOOK && HOOK.steer && rs === "gates") tx = gx[HOOK.steer === "wrong" ? (rightLane + 1) % nAns : rightLane];
        }
        const want = U.clamp((tx - sx) * 7, -12, 12);
        vx += (want - vx) * Math.min(1, dt * 10);
        sx += (vx + knock) * dt; knock *= Math.exp(-dt * 5);
        if (sx > XMAX) { sx = XMAX; knock = Math.min(knock, 0); } else if (sx < -XMAX) { sx = -XMAX; knock = Math.max(knock, 0); }
        if (hopV !== 0 || hopY > 0) {
          hopV -= 22 * dt; hopY += hopV * dt;
          if (hopY <= 0) { hopY = 0; if (hopV < -3) { puffBurst(sx, h(SZ) + 0.2, SZ, 8, 2); shake = Math.max(shake, 0.25); sfx("crunch"); } hopV = 0; }
        }

        // hill texture scroll
        hillOff = (hillOff + dz / (COS * TILE)) % 1; hillTex.offset.y = hillOff;

        // spawning by distance
        while (dist >= nextEvt) { nextEvt += U.rand(9, 13); if (!quiet()) spawnEvent(); }

        // scenery
        for (let i = 0; i < clusters.length; i++) {
          const c = clusters[i]; c.z += dz;
          if (c.z > KILL_Z) { c.z -= CL_SPAN; c.x = c.side * U.rand(13, 17); c.m.geometry = clusterGeos[U.randi(0, 2)]; }
          c.m.position.set(c.x, h(c.z), c.z);
        }
        for (let i = 0; i < obs.length; i++) {
          const o = obs[i]; if (!o.on) continue;
          const pz = o.z; o.z += dz;
          if (o.z > KILL_Z) { o.on = false; o.m.visible = false; continue; }
          const r = o.kind === "bump" ? 2.0 : 0.55 + 0.9 * o.s;
          if (!o.hit && invT <= 0 && hopY < 0.6 && o.z >= SZ - 0.9 && pz <= SZ + 0.9 && Math.abs(sx - o.x) < r) bump(o);
          const behind = o.z - SZ - 1.5;   // once past the sled, sink into the snow so nothing passes through the camera
          o.m.position.set(o.x, h(o.z) - (behind > 0 ? behind * behind * 0.12 : 0), o.z);
          if (o.wob > 0) { o.wob = Math.max(0, o.wob - dt * 0.9); o.m.rotation.z = Math.sin(T * 17) * 0.22 * o.wob; o.m.rotation.x = Math.cos(T * 13) * 0.08 * o.wob; }
        }
        // snowflake pickups
        for (let i = 0; i < FL_N; i++) {
          const f = fl[i], j = i * 3;
          if (!f.on) { flakes.pos[j + 1] = -9999; continue; }
          const pz = f.z; f.z += dz;
          if (f.z > KILL_Z) { f.on = false; flakes.pos[j + 1] = -9999; continue; }
          const y = h(f.z) + 1.1 + Math.sin(T * 3 + i) * 0.18;
          if (f.z >= SZ - 1 && pz <= SZ + 1 && Math.abs(sx - f.x) < 1.25 && hopY < 2.5) {
            f.on = false; flakes.pos[j + 1] = -9999; nFlakes++;
            sparkBurst(f.x, y, f.z, 7, 3);
            if (nFlakes % 5 === 0) { coinsEarned++; ctx.coins(1); sfx("jingle"); } else sfx("pop");
            chips(); continue;
          }
          flakes.pos[j] = f.x; flakes.pos[j + 1] = y; flakes.pos[j + 2] = f.z;
        }
        flakes.geo.attributes.position.needsUpdate = true;

        // gate rounds
        if (phase === "run") {
          if (rs === "idle" && roundI < ROUNDS && T >= nextAskT) ask();
          else if (rs === "ask" && T >= askT + LEAD) showGates();
          else if (rs === "idle" && roundI >= ROUNDS && !finish.on && T >= lastPassT + 1.5) { finish.on = true; finish.z = GATE_Z; finish.grp.visible = true; say("Last stretch! Ride to the finish!", 2200); report("finishline"); }
        }
        if (rs === "gates" || rs === "after") {
          const prev = rowZ; rowZ += dz;
          if (rs === "gates" && rowZ >= SZ - 0.4 && prev < SZ - 0.4) judge();
          if (rowZ > KILL_Z) { rs = "idle"; for (let i = 0; i < 4; i++) gates[i].grp.visible = false; }
          else for (let i = 0; i < nAns; i++) {
            const G = gates[i]; G.grp.position.set(G.x, h(rowZ), rowZ);
            // after the pass the gates pop away (before they reach the camera), the right one with a little bounce
            const gone = U.clamp((rowZ - SZ - 0.8) / 2.6, 0, 1);
            if (G.pulse > 0) G.pulse = Math.max(0, G.pulse - dt * 2.5);
            const g0 = U.clamp((T - rowT) / 0.55, 0, 1), grow = g0 < 1 ? 1 + 2.7 * Math.pow(g0 - 1, 3) + 1.7 * Math.pow(g0 - 1, 2) : 1;   // ease-out-back
            G.grp.scale.setScalar(G.sc * grow * (1 + Math.sin(G.pulse * Math.PI) * 0.25) * (1 - gone * gone));
            if (gone >= 1) G.grp.visible = false;
          }
        }
        if (choiceSpeech && (T >= choiceUntil || !(window.speechSynthesis && speechSynthesis.speaking))) { A.say(choiceSpeech); choiceSpeech = ""; }
        if (finish.on) {
          finish.z += dz; finish.grp.position.set(0, h(finish.z), finish.z);
          if (phase === "run" && finish.z >= SZ - 0.5) {
            phase = "finish"; finT = 0; tx = sx;
            say("You made it! 🎉", 3500, "You made it!"); sfx("cheer");
            for (let i = 0; i < 5; i++) sparkBurst(U.rand(-9, 9), h(SZ - 2) + 6, SZ - 2, 22, 6);
            report("finish");
          }
          if (finish.z > KILL_Z + 30) { finish.grp.visible = false; }
        }
        if (phase === "finish") {
          const pf = finT; finT += dt;
          if (pf < 2 && finT >= 2) { kid.react("cheer"); sparkBurst(sx, h(SZ) + 2, SZ, 30, 5); sfx("jingle"); }
          if (pf < 0.9 && finT >= 0.9) dismount(true);
          if (finT >= 4.2) { end(); return; }   // finish() runs exit(): touch nothing after it
        }

        // particles
        sprayAcc += dt * (v > 1 ? 30 + v * 2 + Math.abs(vx) * 8 : 0);
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const s = Math.random() < 0.5 ? -1 : 1, turn = Math.max(0, s * vx) * 0.25, out = s * (U.rand(1, 3) + turn);
          emit(spray, sx + s * 0.65, h(SZ) + 0.2, SZ + U.rand(0.2, 1.4), out, U.rand(2.4, 4.6) + v * 0.06 + turn * 0.5, U.rand(0.5, 3), U.rand(0.25, 0.45));
        }
        if (boostT > 0 && Math.random() < dt * 40) { const c = SPARK_C[(Math.random() * 5) | 0]; emit(spark, sx + U.rand(-0.7, 0.7), h(SZ) + U.rand(0.4, 1.6), SZ + 1, U.rand(-1, 1), U.rand(0.5, 2), U.rand(2, 5), 0.6, c[0], c[1], c[2]); }
        stepPts(spray, dt, 14, v, 0.5); stepPts(puff, dt, 2.5, v, 2.2); stepPts(spark, dt, 4, v * 0.6, 1.2);

        // sled + kid
        const roll = U.clamp(vx * 0.022, -0.22, 0.22);
        rig.position.set(sx, h(SZ) + hopY + (phase === "intro" ? 0 : Math.sin(T * 9) * 0.02 * Math.min(1, v / CRUISE)), SZ);
        rig.rotation.set(SLOPE - hopV * 0.015, Math.PI - U.clamp(vx * 0.03, -0.28, 0.28), roll);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95 / (1 + hopY * 0.3), 1.6 / (1 + hopY * 0.3), 1);
        lean = roll * 0.6; look = -vx * 0.025; fwd = boostT > 0 ? 0.18 : slowT > 0 ? -0.08 : 0.06;

        // camera: orbits around the sled (front for the intro and the finish, behind while riding)
        const sp = U.clamp((v - CRUISE) / (BOOST - CRUISE), -1, 1);
        let gA, gR, gH, gC, glx, gly, glz, rate;
        if (phase === "intro") { gA = Math.PI * 0.8; gR = 7.5; gH = 2.4; gC = sx; glx = sx; gly = h(SZ) + 1.3; glz = SZ; rate = 3; }
        else if (phase === "finish") { gA = Math.PI * 0.8; gR = 8.5; gH = 3; gC = sx + 0.9; glx = sx + 0.9; gly = h(SZ) + 1.2; glz = SZ; rate = 1.7; }
        else { gA = 0; gR = 10.5 + sp; gH = 7 - sp * 0.4; gC = sx * 0.7; glx = sx * 0.85; gly = h(SZ) - 0.2; glz = SZ - 14; rate = T < 5.6 ? 2.2 : 7; }
        const kc = 1 - Math.exp(-dt / TS * rate);
        cam.a += (gA - cam.a) * kc; cam.r += (gR - cam.r) * kc; cam.h += (gH - cam.h) * kc; cam.c += (gC - cam.c) * kc;
        cl.x += (glx - cl.x) * kc; cl.y += (gly - cl.y) * kc; cl.z += (glz - cl.z) * kc;
        shake = Math.max(0, shake - dt * 1.6);
        camP[0] = cam.c + Math.sin(cam.a) * cam.r + Math.sin(T * 53) * shake * 0.3;
        camP[1] = h(SZ) + cam.h + Math.cos(T * 47) * shake * 0.22;
        camP[2] = SZ + Math.cos(cam.a) * cam.r;
        camL[0] = cl.x; camL[1] = cl.y; camL[2] = cl.z;
        E.setCamera(camP, camL, true);
        const r = phase === "run" ? U.clamp(vx * 0.004, -0.05, 0.05) : 0;
        E.camera.up.set(Math.sin(r), Math.cos(r), 0);
        fovKick = Math.max(0, fovKick - dt * 1.3);
        const fGoal = phase === "intro" ? baseFov : 47 + Math.max(0, v - CRUISE) * 0.5 + fovKick * 8;
        fov += (fGoal - fov) * Math.min(1, dt * 4);
        if (Math.abs(E.camera.fov - fov) > 0.02) { E.camera.fov = fov; E.camera.updateProjectionMatrix(); }
      });

      /** Kid hops off the sled and cheers beside it, facing the camera (finish, or leaving early). */
      function dismount(cheer) {
        if (!mounted) return; mounted = false;
        delete kid.update;
        E.scene.add(kid.root);
        kid.body.rotation.set(0, 0, 0); kid.head.rotation.set(0, 0, 0);
        for (let i = 0; i < 2; i++) kid.legs[i].rotation.z = 0;
        hidden.forEach((o) => { o.visible = true; });
        const x = sx + 1.8, z = SZ - 0.8;
        const fa = Math.PI * 0.8, fx = sx + 0.9 + Math.sin(fa) * 8.5, fz = SZ + Math.cos(fa) * 8.5;   // where the finish camera ends up
        kid.place(x, z, Math.atan2(fx - x, fz - z)); kid.root.position.y = h(z);
        if (cheer) { kid.react("cheer"); puffBurst(x, h(z) + 0.2, z, 8, 1.5); }
      }

      ctx.sledCleanup = () => {
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur);
        dismount(false);   // the yard places the kid again when it opens
        if (fog) { fog.near = fogNear; fog.far = fogFar; }
        E.camera.up.set(0, 1, 0); E.camera.fov = baseFov; E.camera.updateProjectionMatrix();
        E.snowAt(0, 0);
      };
    },
    exit(ctx) { if (ctx.sledCleanup) { ctx.sledCleanup(); ctx.sledCleanup = null; } }
  });
})(window.SD);
