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
     pauseOn = an event name ("ask", "gates", "green", "right", "wrong", "finish"): sets E.paused when it happens (screenshots).
     The game writes its progress to SD_SLED_TEST.state. */
(function (SD) {
  "use strict";
  const K = 0.3, SLOPE = Math.atan(K), COS = Math.cos(SLOPE);
  const SZ = 4;                          // the sled's z (the world scrolls past it)
  /* The hill: a straight slope near the sled that rounds over a brow ahead (BROW) and drops away, so far things
     rise over the crest instead of popping in, and the valley + ridges show beyond it. Uphill it rounds over a top. */
  const BROW = SZ - 28, BC = 0.015, TOPZ = SZ + 30, TC = 0.004;
  const h = (z) => {                     // ground height at z
    let y = (z + 70) * K;
    if (z < BROW) { const d = Math.min(BROW - z, 140); y -= BC * d * d; }
    else if (z > TOPZ) { const d = Math.min(z - TOPZ, 90); y -= TC * d * d; }
    return y;
  };
  const SPAWN_Z = -125, GATE_Z = -95, KILL_Z = SZ + 16, CL_KILL = SZ + 40;   // things spawn far behind the brow
  const HOLD = 27;                       // the answer gates wait on the crest this far ahead while the question is up
  const CAM_B = 6.6, CAM_H = 6.0, PITCH = Math.tan(20 * Math.PI / 180);      // ride camera: back, up, pitch (steeper than the slope: the run falls away below the horizon)
  const SIGN_Y = 4.0;                    // gate board height (above the kid's head on screen)
  const XMAX = 10.6;
  const CRUISE = 15, BOOST = 24, SLOW = 8.5;
  const ROUNDS = 5, ROUND_GAP = 16;
  const LANE_COL = [0xe84855, 0x3a8ee6, 0xff9f1c, 0x9b5de5];
  const LANE_CSS = ["#e84855", "#3a8ee6", "#ff9f1c", "#9b5de5"];
  const LANE_NAME = ["Red", "Blue", "Orange", "Purple"];
  let sledShadowMat = null;   // page-lifetime, made once (see the sled rig)
  const BARK = 0x7a4a2e, SNOW = 0xeef4fc, SHADE = 0xd3e0f0;   // the S.forest palette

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
      lump(list, x, z, sx, sy, sz) { list.push({ g: dome(1), c: SNOW, p: [x, z * K - 0.1, z], s: [sx, sy, sz], ao: 0.86 }); }
    };
  }

  /* ---------- Canvas textures ---------- */
  function rr(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const FONT = "Sniglet, 'Trebuchet MS', 'Arial Rounded MT Bold', sans-serif";
  const NUM_FONT = "SDDigits, Andika, 'Century Gothic', 'Trebuchet MS', Verdana, sans-serif";   // digits: Sniglet's 5 reads as S
  function tick(g, x, y, r) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#1f9e4a"; g.fill();
    g.lineWidth = r * 0.18; g.strokeStyle = "#ffffff"; g.stroke();
    g.beginPath(); g.moveTo(x - r * 0.45, y + r * 0.02); g.lineTo(x - r * 0.12, y + r * 0.36); g.lineTo(x + r * 0.5, y - r * 0.34);
    g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = r * 0.26; g.stroke();
  }
  /** Answer board: state 0 normal, 1 right answer (green + tick badge). */
  function drawGate(g, text, lane, state) {
    const W = 512, H = 256;
    g.clearRect(0, 0, W, H);
    g.fillStyle = state === 1 ? "#14692f" : LANE_CSS[lane]; g.fillRect(0, 0, W, H);
    rr(g, 16, 16, W - 32, H - 32, 34); g.fillStyle = state === 1 ? "#2fbf5b" : "#ffffff"; g.fill();
    g.fillStyle = "rgba(255,255,255,.95)"; rr(g, 0, 0, W, 22, 10); g.fill();          // snow on top
    g.textAlign = "center"; g.textBaseline = "middle";
    const maxW = state === 1 ? W - 196 : W - 64;
    let fs = 196; g.font = `700 ${fs}px ${NUM_FONT}`;
    while (fs > 56 && g.measureText(text).width > maxW) { fs -= 6; g.font = `700 ${fs}px ${NUM_FONT}`; }
    const tx = state === 1 ? (30 + W - 142) / 2 : W / 2, ty = H / 2 + 10;
    g.lineJoin = "round"; g.lineWidth = Math.max(8, fs * 0.08);
    g.strokeStyle = state === 1 ? "#0f5a27" : "rgba(29,43,79,.12)"; g.strokeText(text, tx, ty);
    g.fillStyle = state === 1 ? "#ffffff" : "#1d2b4f"; g.fillText(text, tx, ty);
    if (state === 1) tick(g, W - 78, H / 2 + 8, 52);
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
      try { if (document.fonts && document.fonts.load) document.fonts.load("700 100px Andika"); } catch (e) { /* the fallback font still works */ }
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
      const ANISO = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
      hillTex.anisotropy = ANISO;
      // one bent strip: straight slope by the sled, rounding over the brow ahead and over the top behind
      const HZ0 = -170, HZ1 = SZ + 110, HROWS = 96;
      const hillGeo = new THREE.PlaneGeometry(HILL_W, HILL_L, 6, HROWS);
      const bend = (geo, lift) => { const pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) { const z = HZ1 - (pa.getY(i) + HILL_L / 2) / HILL_L * (HZ1 - HZ0); pa.setXYZ(i, pa.getX(i), h(z) + lift, z); }
        geo.computeVertexNormals(); geo.computeBoundingSphere(); return geo; };
      bend(hillGeo, 0);
      hillTex.repeat.set(HILL_W / TILE, (HZ1 - HZ0) / COS / TILE);
      const hill = new THREE.Mesh(hillGeo, E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, map: hillTex }), { snow: true, rim: 0, detail: true, sparkle: true }));   // the shared snow look
      hill.position.set(0, 0, 0); ctx.add(hill);
      /* the run: a packed corridor between the fences (one see-through overlay on the hill, same rows so it never
         z-fights): pale packed snow, groomer ripples across, old sled ruts, blue dye dashes along both edges. It
         scrolls with the hill, so the ripples and dashes rushing past are the main speed cue. */
      const TRK_W = 25.6;
      const trackTex = E.canvasTex(512, 512, (g) => {
        g.clearRect(0, 0, 512, 512);
        const C = "150,186,232", gr = g.createLinearGradient(0, 0, 512, 0);
        gr.addColorStop(0, `rgba(${C},0)`); gr.addColorStop(0.07, `rgba(${C},.3)`); gr.addColorStop(0.5, `rgba(${C},.15)`); gr.addColorStop(0.93, `rgba(${C},.3)`); gr.addColorStop(1, `rgba(${C},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 64) {
          const b = g.createLinearGradient(0, y, 0, y + 30); b.addColorStop(0, "rgba(118,158,214,0)"); b.addColorStop(0.5, "rgba(118,158,214,.2)"); b.addColorStop(1, "rgba(118,158,214,0)");
          g.fillStyle = b; g.fillRect(34, y, 444, 30);
        }
        g.lineCap = "round";
        for (let i = 0; i < 6; i++) {
          const x0 = 64 + i * 74 + U.rand(-14, 14), k = U.randi(1, 2), ph = U.rand(0, 6), A = U.rand(4, 10);
          for (let s = 0; s < 4; s++) {   // two runner lines, each with a light lip beside it
            g.beginPath(); for (let y = -8; y <= 520; y += 8) g.lineTo(x0 + (s >> 1) * 24 + (s & 1) * 3.5 + Math.sin(y / 512 * 6.283 * k + ph) * A, y);
            g.strokeStyle = s & 1 ? "rgba(255,255,255,.45)" : "rgba(100,142,206,.3)"; g.lineWidth = s & 1 ? 2 : 3.5; g.stroke();
          }
        }
        for (let y = 0; y < 512; y += 128) [24, 488].forEach((x) => { g.fillStyle = "rgba(58,142,230,.82)"; rr(g, x - 7, y + 16, 14, 68, 7); g.fill(); });
      });
      trackTex.wrapS = trackTex.wrapT = THREE.RepeatWrapping; trackTex.anisotropy = ANISO;
      trackTex.repeat.set(1, (HZ1 - HZ0) / COS / TRK_W);
      const track = new THREE.Mesh(bend(new THREE.PlaneGeometry(TRK_W, HILL_L, 1, HROWS), 0.012),
        new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      track.renderOrder = -1; ctx.add(track);
      // this game sees further than the yard: the shared fog, pushed out (the next scene's E.clearWorld resets the env)
      const FOG_C = E.env({ fogNear: 60, fogFar: 300 }).fog;

      /* ----- two far ridge layers with trees (pre-tinted toward the fog colour, unlit: one draw call each) ----- */
      function ridge(zr, yTop, amp, halfW, snow, pine, mix, nTrees, treeH) {
        const fc = new THREE.Color(FOG_C), cs = new THREE.Color(snow).lerp(fc, mix), cp = new THREE.Color(pine).lerp(fc, mix * 0.85);
        const ph1 = U.rand(0, 6), ph2 = U.rand(0, 6), ry = (x) => yTop + amp * (Math.sin(x * 0.011 + ph1) * 0.6 + Math.sin(x * 0.031 + ph2) * 0.3 + Math.sin(x * 0.083) * 0.1);
        const shp = new THREE.Shape(); shp.moveTo(-halfW, yTop - 110);
        for (let x = -halfW; x <= halfW + 0.1; x += halfW / 48) shp.lineTo(x, ry(x));
        shp.lineTo(halfW, yTop - 110); shp.closePath();
        const l = [{ g: new THREE.ShapeGeometry(shp), c: cs.getHex(), ao: 0.55 }];
        for (let i = 0, cx = 0; i < nTrees; i++) {
          if (i % 4 === 0) cx = U.rand(-halfW, halfW);   // small clumps, so the snowy ridge shows between them
          const x = cx + U.rand(-treeH * 1.4, treeH * 1.4), th = treeH * U.rand(0.6, 1.3), y = ry(x);
          l.push({ g: P.cone(th * 0.34, th, 5), c: cp.getHex(), p: [x, y + th * 0.42, 1.5], ao: 0.8 });
        }
        const m = new THREE.Mesh(bake(THREE, l), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
        m.position.z = zr; return ctx.add(m);
      }
      ridge(-195, 14, 5, 300, 0xe4eefa, 0x3f7f72, 0.55, 46, 14);
      ridge(-120, 9, 3.5, 200, 0xdfeaf8, 0x2c6e55, 0.3, 52, 12);
      // the shared far mountains (one style for every scene), sunk so they rise over the valley beyond the ridges
      { const mt = ctx.Scenery.mountains({ scale: 2.6, foothills: false }); mt.position.y = -40; ctx.add(mt); }

      /* ----- geometry variants (baked once) ----- */
      /* Trees are the shared S.forest pines (rounded boughs, snow clumps, soft shadows), like every other scene. A
         forest patch is flat, so each copy sits in a sheared group (y += K * z): it lies on the slope, trunks upright. */
      const shearK = new THREE.Matrix4(); shearK.elements[9] = K;
      const onHill = (tpl) => {
        const g = new THREE.Group(), inner = new THREE.Group(); inner.matrixAutoUpdate = false; inner.matrix.copy(shearK);
        for (const ch of tpl.children) inner.add(ch.clone());   // shares geometry + material with the template
        g.add(inner); return g;
      };
      const setPatch = (g, tpl) => { const ch = g.children[0].children; for (let i = 0; i < ch.length; i++) ch[i].geometry = tpl.children[i].geometry; };
      const clusterTpl = [0, 1, 2].map((v) => {
        const l = [], n = 2;   // two big pines per patch, the 3- and 2-tier silhouettes: about 1k triangles a patch
        for (let i = 0; i < n; i++) l.push([U.rand(-2.4, 2.4), -4 + i * (8 / n) + U.rand(-1, 1), U.rand(1.05, 1.6), (i + v) % 2 ? 2 : 0]);
        return S.forest(l);
      });
      const treeTpl = [0, 1].map((v) => S.forest([[0, 0, 1, v * 2]]));
      const rockGeo = (() => {
        const l = [{ g: P.disc(1.25), c: SHADE, p: [0, 0.05, 0], r: P.onSlope }];
        l.push({ g: new THREE.DodecahedronGeometry(0.75, 0), c: 0x8d97a8, p: [0, 0.32, 0], s: [1.35, 0.8, 1.1], r: [0.3, 0.5, 0], ao: 0.6 });
        l.push({ g: new THREE.SphereGeometry(0.78, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: SNOW, p: [0, 0.5, 0], s: [1.2, 0.45, 0.95], ao: 0.85 });
        return bake(THREE, l);
      })();
      const bumpGeo = (() => { const l = []; P.lump(l, 0, 0, 2.4, 0.55, 1.7); return bake(THREE, l); })();

      /* ----- pools ----- */
      const clusters = [];
      const CL_N = 11, CL_GAP = 15, CL_SPAN = CL_N * CL_GAP, CL_X0 = 18.5, CL_X1 = 21.5;
      [-1, 1].forEach((side) => {
        for (let i = 0; i < CL_N; i++) {
          const m = ctx.add(onHill(clusterTpl[(i + (side > 0 ? 1 : 0)) % 3]));
          clusters.push({ m, side, x: side * U.rand(CL_X0, CL_X1), z: CL_KILL - (i + (side > 0 ? 0.5 : 0)) * CL_GAP });
        }
      });
      for (const c of clusters) c.m.scale.setScalar(U.rand(0.85, 1.3));
      /* the course edge: striped poles with bunting between them (ONE instanced draw call), and snowman fans that hop
         when the sled comes by (two variants, one call each). Close to the lane, so they whoosh past: the speed cue. */
      const imat = E.mat(0xffffff, { vertexColors: true, sparkle: false });   // own material: instanced + plain meshes must not share a program
      const FN_N = 20, FN_SEG = CL_SPAN / FN_N, FN_X = 13.4, RB6 = [0xe84855, 0xffd166, 0x3dbb63, 0x3a8ee6, 0x9b5de5, 0xff9f1c];
      const fence = (() => {
        const l = [];
        for (let i = 0; i < 4; i++) l.push({ g: new THREE.CylinderGeometry(0.09, 0.09, 0.62, 6, 1, true), c: i % 2 ? 0xffffff : 0xe84855, p: [0, 0.31 + i * 0.62, 0] });
        l.push({ g: new THREE.SphereGeometry(0.15, 6, 4), c: 0xffd166, p: [0, 2.58, 0] });
        l.push({ g: new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), c: SNOW, p: [0, -0.06, 0], s: [0.5, 0.3, 0.5], ao: 0.85 });
        l.push({ g: new THREE.BoxGeometry(0.035, 0.035, FN_SEG), c: 0x6b4a32, p: [0, 2.3, -FN_SEG / 2] });
        for (let i = 0; i < 7; i++) l.push({ g: P.cone(0.24, 0.52, 3), c: RB6[i % 6], p: [0, 2.04 - Math.sin((i + 0.5) / 7 * Math.PI) * 0.1, -FN_SEG * (i + 0.5) / 7], r: [Math.PI, 0, 0], s: [0.22, 1, 1] });
        const m = new THREE.InstancedMesh(bake(THREE, l), imat, FN_N * 2); m.frustumCulled = false; ctx.add(m);
        return { m, off: 0, mx: new THREE.Matrix4() };
      })();
      const fans = [0, 1].map((vr) => {
        const l = [], sc = vr ? 0x3a8ee6 : 0xe84855;
        l.push({ g: new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), c: SNOW, p: [0, -0.08, 0], s: [1.05, 0.3, 1.05], ao: 0.85 });
        [[0.62, 0.52], [0.46, 1.34], [0.34, 1.98]].forEach(([r, y]) => l.push({ g: new THREE.SphereGeometry(r, 10, 7), c: 0xffffff, p: [0, y, 0], ao: 0.8 }));
        l.push({ g: P.cone(0.06, 0.32, 6), c: 0xff8a2a, p: [0, 1.97, 0.45], r: [Math.PI / 2, 0, 0] });
        [-1, 1].forEach((s) => {
          l.push({ g: new THREE.SphereGeometry(0.05, 6, 4), c: 0x1d2b4f, p: [s * 0.12, 2.08, 0.3] });
          l.push({ g: new THREE.BoxGeometry(0.055, 0.75, 0.055), c: BARK, p: [s * 0.66, 1.72, 0], r: [0, 0, -s * 0.85] });
        });
        [1.25, 1.02].forEach((y) => l.push({ g: new THREE.SphereGeometry(0.05, 6, 4), c: 0x1d2b4f, p: [0, y + 0.2, 0.44] }));
        l.push({ g: new THREE.TorusGeometry(0.3, 0.095, 6, 12), c: sc, p: [0, 1.72, 0], r: [Math.PI / 2, 0, 0] });
        l.push({ g: new THREE.BoxGeometry(0.16, 0.42, 0.07), c: sc, p: [0.2, 1.5, 0.33], r: [0.15, 0, -0.15] });
        if (vr) {   // beanie + a little flag in the hand
          l.push({ g: P.dome(0.33), c: 0xff9f1c, p: [0, 2.12, 0], s: [1, 0.95, 1], ao: 0.8 });
          l.push({ g: new THREE.SphereGeometry(0.1, 6, 4), c: 0xffffff, p: [0, 2.5, 0] });
          l.push({ g: P.cone(0.2, 0.5, 3), c: 0xffd166, p: [1.12, 2.2, 0], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.22] });
        } else {    // top hat
          l.push({ g: P.cyl(0.32, 0.32, 0.05, 10), c: 0x1d2b4f, p: [0, 2.26, 0] });
          l.push({ g: P.cyl(0.2, 0.22, 0.36, 10), c: 0x1d2b4f, p: [0, 2.45, 0], ao: 0.8 });
          l.push({ g: P.cyl(0.225, 0.225, 0.08, 10), c: 0xe84855, p: [0, 2.34, 0] });
        }
        const m = new THREE.InstancedMesh(bake(THREE, l), imat, 4); m.frustumCulled = false; ctx.add(m);
        return m;
      });
      const FAN_GAP = CL_SPAN / 4, fan = [], fanD = new THREE.Object3D();
      for (let i = 0; i < 8; i++) { const side = i % 2 ? 1 : -1; fan.push({ side, x: side * U.rand(FN_X + 1.3, FN_X + 2), z: CL_KILL - 14 - (i >> 1) * FAN_GAP - (i % 2) * FAN_GAP * 0.5 - U.rand(0, 8), s: U.rand(0.95, 1.2), ph: U.rand(0, 6) }); }
      function stepEdge(dz) {
        fence.off = (fence.off + dz) % FN_SEG;
        const m = fence.mx, e = m.elements;
        for (let i = 0; i < FN_N; i++) {
          const z = CL_KILL - (i + 1) * FN_SEG + fence.off, y = h(z), sh = (y - h(z - FN_SEG)) / FN_SEG;   // sheared, so the bunting follows the hill and the poles stay upright
          for (let sd = 0; sd < 2; sd++) { m.identity(); e[9] = sh; e[12] = sd ? FN_X : -FN_X; e[13] = y; e[14] = z; fence.m.setMatrixAt(i * 2 + sd, m); }
        }
        fence.m.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < 8; i++) {
          const f = fan[i]; f.z += dz;
          if (f.z > CL_KILL) { f.z -= CL_SPAN; f.x = f.side * U.rand(FN_X + 1.3, FN_X + 2); }
          const near = U.clamp(1 - Math.abs(f.z - (SZ - 7)) / 16, 0, 1), calm = E.reduceMotion ? 0.3 : 1;   // hop + wave as the sled comes by
          fanD.position.set(f.x, h(f.z) + Math.abs(Math.sin(T * 7.5 + f.ph)) * 0.38 * near * calm, f.z);
          fanD.rotation.set(0, Math.atan2(-f.side, 0.7), Math.sin(T * (2 + 5.5 * near) + f.ph) * (0.05 + 0.1 * near) * calm);
          fanD.scale.setScalar(f.s); fanD.updateMatrix();
          fans[i >> 2].setMatrixAt(i & 3, fanD.matrix);
        }
        fans[0].instanceMatrix.needsUpdate = true; fans[1].instanceMatrix.needsUpdate = true;
      }
      const obs = [];   // trees, rocks, bumps in the lane
      const addObs = (geo, kind, n) => { for (let i = 0; i < n; i++) { const m = ctx.add(geo ? new THREE.Mesh(geo, vmat) : onHill(treeTpl[i % 2])); m.visible = false; obs.push({ m, kind, on: false, x: 0, z: 0, s: 1, wob: 0, hit: false }); } };
      addObs(null, "tree", 6); addObs(rockGeo, "rock", 3); addObs(bumpGeo, "bump", 3);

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
      const spray = makePts(320, dotTex, 0.62), puff = makePts(70, dotTex, 1.0), spark = makePts(240, starTex, 0.62, true);
      spray.pts.material.color.setHex(0xdcebfc); puff.pts.material.color.setHex(0xeaf3ff);
      const FL_N = 30, flakes = makePts(FL_N, flakeTex, 2.9);   // big, with a glow: seen from the crest
      const drift = makePts(56, dotTex, 0.42); drift.pts.material.opacity = 0.85;   // blowing snow rushing up the run at the camera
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
          if (L[i] <= 0 || p[j + 2] > SZ + 3.4 || (grav > 6 && p[j + 1] < h(p[j + 2]))) { L[i] = 0; p[j + 1] = -9999; }   // gone before they reach the ride camera (no giant sprites)
        }
        Pt.geo.attributes.position.needsUpdate = true;
        if (Pt.col) Pt.geo.attributes.color.needsUpdate = true;
      }
      const SPARK_C = [[1, 0.82, 0.2], [1, 0.45, 0.7], [0.35, 0.85, 1], [1, 1, 1], [0.5, 1, 0.5]];
      function sparkBurst(x, y, z, n, spd) {
        for (let i = 0; i < n; i++) { const c = SPARK_C[i % 5], a = Math.random() * 6.283, u = U.rand(-0.6, 1);
          emit(spark, x, y, z, Math.cos(a) * spd * U.rand(0.4, 1), (u + 0.7) * spd * 0.8, Math.sin(a) * spd * U.rand(0.4, 1), U.rand(0.6, 1.1), c[0], c[1], c[2]); }
      }
      /** A ring of stars in the gate's plane (the "you went through it" pop). */
      function ringBurst(x, y, z, n, rad, spd) {
        for (let i = 0; i < n; i++) { const c = SPARK_C[i % 5], a = i / n * 6.283, ca = Math.cos(a), sa = Math.sin(a);
          emit(spark, x + ca * rad, y + sa * rad * 0.6, z, ca * spd, sa * spd * 0.7 + 1.5, U.rand(-1, 1), U.rand(0.7, 1.1), c[0], c[1], c[2]); }
      }
      function puffBurst(x, y, z, n, spd) { for (let i = 0; i < n; i++) emit(puff, x + U.rand(-0.5, 0.5), y + U.rand(0, 0.6), z + U.rand(-0.5, 0.5), U.rand(-spd, spd), U.rand(0.5, 1.6) * spd, U.rand(-spd, spd), U.rand(0.5, 0.9)); }

      // gates: 4 arches (one per lane colour) + 4 sign boards; finish arch
      const GATE_HW = 1.9;
      // a faint lane line on the snow from each gate toward the sled (lane colour, fading out): part of the gate group
      const laneTex = E.canvasTex(32, 128, (g) => {
        const id = g.createImageData(32, 128);
        for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) { const u = Math.abs(x - 15.5) / 15.5, j = (y * 32 + x) * 4; id.data[j] = id.data[j + 1] = id.data[j + 2] = 255; id.data[j + 3] = 255 * (1 - y / 127) * Math.min(1, (1 - u) * 3); }
        g.putImageData(id, 0, 0);
      });
      const laneGeo = new THREE.PlaneGeometry(2, 14, 1, 1); laneGeo.rotateX(-Math.PI / 2); laneGeo.translate(0, 0, 7.4);
      { const pa = laneGeo.attributes.position; for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getZ(i) * K + 0.03); laneGeo.computeBoundingSphere(); }
      const gates = LANE_COL.map((c, lane) => {
        const l = [];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 9; i++) l.push({ g: P.cyl(0.17, 0.17, 0.6, 8), c: i % 2 ? 0xffffff : c, p: [s * GATE_HW, 0.3 + i * 0.6, 0] });
          l.push({ g: new THREE.SphereGeometry(0.26, 10, 8), c: 0xffd166, p: [s * GATE_HW, 5.52, 0] });
          l.push({ g: P.dome(1), c: SNOW, p: [s * GATE_HW, -0.05, 0], s: [0.6, 0.38, 0.6], ao: 0.85 });
        });
        l.push({ g: new THREE.BoxGeometry(GATE_HW * 2 + 0.74, 2.5, 0.3), c, p: [0, SIGN_Y, 0.06], ao: 0.85 });   // in front of the posts: they never cover the answer
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), vmat));
        const tex = E.canvasTex(512, 256, (g) => drawGate(g, "", lane, 0)); tex.anisotropy = ANISO;
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.44, 2.22), new THREE.MeshBasicMaterial({ map: tex }));
        sign.position.set(0, SIGN_Y, 0.225); grp.add(sign);
        const lane1 = new THREE.Mesh(laneGeo, new THREE.MeshBasicMaterial({ map: laneTex, color: c, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
        grp.add(lane1); ctx.add(grp);
        return { grp, tex, x: 0, z: 0, sc: 1, pulse: 0, text: "", green: false, fly: -1, fx: 0, fz: 0 };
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
        const ftex = E.canvasTex(512, 72, drawFinish); ftex.anisotropy = ANISO;
        const fmat = new THREE.MeshBasicMaterial({ map: ftex }), fgeo = new THREE.PlaneGeometry(18.6, 2.62);
        const sign = new THREE.Mesh(fgeo, fmat); sign.position.set(0, 6.5, 0.07); grp.add(sign);
        const back = new THREE.Mesh(fgeo, fmat); back.position.set(0, 6.5, -0.17); back.rotation.y = Math.PI; grp.add(back);   // seen by the finish camera
        ctx.add(grp);
        return { grp, z: 0, on: false };
      })();

      /* ----- the sled + seated kid ----- */
      const rig = new THREE.Group(); rig.rotation.order = "YXZ"; ctx.add(rig);
      const sledM = new THREE.Mesh(sledParts(THREE, P), vmat); sledM.scale.setScalar(1.25); rig.add(sledM);
      const shadow = E.blobShadow(1); shadow.rotation.x = -Math.PI / 2 - SLOPE; ctx.add(shadow);
      /* the sled's own blob, hidden in ultra (the real sun shadow points the true way); other tiers look the same */
      if (E.ultraHide) {
        if (!sledShadowMat) { sledShadowMat = E.ultraHide(E.blobMat().clone()); sledShadowMat.opacity = 0.4; sledShadowMat.userData = { shared: true }; }
        sledShadowMat.color.copy(E.blobMat().color); shadow.material = sledShadowMat;
      }
      const hidden = [];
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
      kid.poseHook = seatPose;   // runs at the end of kid.update (cleared on dismount)

      /* ----- runner trails: one ribbon mesh (two strips) rewritten in place ----- */
      const TR_N = 64, TR_SEG = 0.5, TR_W = 0.085, RUN_X = 0.56;
      const trX = new Float32Array(TR_N), trZ = new Float32Array(TR_N), trAir = new Uint8Array(TR_N);
      const trGeo = new THREE.BufferGeometry(), trPos = new Float32Array(TR_N * 4 * 3), trCol = new Float32Array(TR_N * 4 * 3), trNor = new Float32Array(TR_N * 4 * 3);
      { const idx = [];
        for (let r = 0; r < 2; r++) for (let i = 0; i < TR_N - 1; i++) { const a = (r * TR_N + i) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }   // wound to face up
        for (let i = 0; i < TR_N * 4; i++) { trNor[i * 3 + 1] = COS; trNor[i * 3 + 2] = Math.sin(SLOPE); }
        trGeo.setIndex(idx); }
      trGeo.setAttribute("position", new THREE.BufferAttribute(trPos, 3));
      trGeo.setAttribute("color", new THREE.BufferAttribute(trCol, 3));
      trGeo.setAttribute("normal", new THREE.BufferAttribute(trNor, 3));
      const trail = new THREE.Mesh(trGeo, E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { rim: 0 }));
      trail.frustumCulled = false; ctx.add(trail);
      for (let i = 0; i < TR_N; i++) { trX[i] = 0; trZ[i] = SZ - 0.6 + i * TR_SEG; trAir[i] = 1; }
      const TRC0 = new THREE.Color(0x7f9fd0), TRC1 = new THREE.Color(0xf3f8fe);
      function stepTrail(dz, x, air) {
        for (let i = 1; i < TR_N; i++) trZ[i] += dz;
        trX[0] = x; trZ[0] = SZ - 0.6; trAir[0] = air ? 1 : 0;
        if (trZ[1] - trZ[0] > TR_SEG) {
          for (let i = TR_N - 1; i > 0; i--) { trX[i] = trX[i - 1]; trZ[i] = trZ[i - 1]; trAir[i] = trAir[i - 1]; }
          trZ[1] = trZ[0] + 0.001;
        }
        for (let r = 0; r < 2; r++) {
          const ox = r ? RUN_X : -RUN_X;
          for (let i = 0; i < TR_N; i++) {
            // tapers to nothing with age (no visible end), zero width where the sled was in the air
            const j = ((r * TR_N + i) * 2) * 3, y = h(trZ[i]) + 0.03, age = i / TR_N, k = 0.1 + 0.55 * age, w = trAir[i] ? 0 : TR_W * Math.sqrt(1 - age);
            trPos[j] = trX[i] + ox - w; trPos[j + 1] = y; trPos[j + 2] = trZ[i];
            trPos[j + 3] = trX[i] + ox + w; trPos[j + 4] = y; trPos[j + 5] = trZ[i];
            const cr = TRC0.r + (TRC1.r - TRC0.r) * k, cg = TRC0.g + (TRC1.g - TRC0.g) * k, cb = TRC0.b + (TRC1.b - TRC0.b) * k;
            trCol[j] = trCol[j + 3] = cr; trCol[j + 1] = trCol[j + 4] = cg; trCol[j + 2] = trCol[j + 5] = cb;
          }
        }
        trGeo.attributes.position.needsUpdate = true; trGeo.attributes.color.needsUpdate = true;
      }

      /* ----- a striped scarf on the kid's neck (tail flaps with speed); removed on exit. Skipped when the kid already
         wears its own scarf (kid.look.scarf). ----- */
      const SC_SEG = 7, SC_L = 0.95, SC_W = 0.085;
      const scarf = (kid.look && kid.look.scarf && kid.look.scarf !== "none") ? { m: null, on: false } : (() => {
        const ring = new THREE.TorusGeometry(0.25, 0.085, 6, 16).toNonIndexed(); ring.rotateX(Math.PI / 2); ring.translate(0, -0.04, 0);
        const rn = ring.attributes.position.count, tn = SC_SEG * 6, n = rn + tn;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
        pos.set(ring.attributes.position.array); nor.set(ring.attributes.normal.array);
        const cA = new THREE.Color(0xff5d73), cB = new THREE.Color(0xfff3d6);
        for (let i = 0; i < rn; i++) { const c = (Math.floor((Math.atan2(pos[i * 3 + 2], pos[i * 3]) + Math.PI) / (Math.PI / 4)) % 2) ? cB : cA; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        for (let s = 0; s < SC_SEG; s++) { const c = s % 2 ? cB : cA; for (let v = 0; v < 6; v++) { const j = (rn + s * 6 + v) * 3; col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b; nor[j + 1] = 0.7; nor[j + 2] = -0.7; } }
        ring.dispose();
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        let mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        if (E.soft) mat = E.soft(mat, { rim: 0.8, fill: 0.25 }) || mat;
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
        const neck = kid.anchors && kid.anchors.neck; if (neck) neck.add(m);
        return { m, g, mat, pos, rn, pts: new Float32Array((SC_SEG + 1) * 6), on: !!neck };
      })();
      function stepScarf(f) {
        if (!scarf.on) return;
        const th = 0.3 + 1.1 * f, c = Math.cos(th), s = Math.sin(th), amp = 0.03 + 0.1 * f, P2 = scarf.pts;
        for (let k = 0; k <= SC_SEG; k++) {
          const t = k / SC_SEG, a = t * SC_L, w = Math.sin(T * (9 + 9 * f) - t * 7) * amp * t, side = Math.sin(T * 6.3 - t * 4) * 0.05 * t * f;
          const x = 0.1 + side, y = -0.06 - c * a + s * w, z = -0.24 - s * a - c * w, j = k * 6;
          P2[j] = x - SC_W; P2[j + 1] = y; P2[j + 2] = z; P2[j + 3] = x + SC_W; P2[j + 4] = y; P2[j + 5] = z;
        }
        const p = scarf.pos;
        for (let k = 0; k < SC_SEG; k++) {
          const a = k * 6, b = (k + 1) * 6, o = (scarf.rn + k * 6) * 3;
          // two triangles: a0 a1 b0, a1 b1 b0
          p[o] = P2[a]; p[o + 1] = P2[a + 1]; p[o + 2] = P2[a + 2];
          p[o + 3] = P2[a + 3]; p[o + 4] = P2[a + 4]; p[o + 5] = P2[a + 5];
          p[o + 6] = P2[b]; p[o + 7] = P2[b + 1]; p[o + 8] = P2[b + 2];
          p[o + 9] = P2[a + 3]; p[o + 10] = P2[a + 4]; p[o + 11] = P2[a + 5];
          p[o + 12] = P2[b + 3]; p[o + 13] = P2[b + 4]; p[o + 14] = P2[b + 5];
          p[o + 15] = P2[b]; p[o + 16] = P2[b + 1]; p[o + 17] = P2[b + 2];
        }
        scarf.g.attributes.position.needsUpdate = true;
      }

      /* ----- speed streaks: 8 additive quads in camera space (one draw call), only at high speed ----- */
      const ST_N = 16, ST_LEN = 3.6, ST_W = 0.06;
      const stGeo = new THREE.BufferGeometry(), stPos = new Float32Array(ST_N * 4 * 3), stCol = new Float32Array(ST_N * 4 * 3);
      { const idx = []; for (let i = 0; i < ST_N; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } stGeo.setIndex(idx); }
      { const uv = new Float32Array(ST_N * 8); for (let i = 0; i < ST_N; i++) uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); stGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }
      stGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3));
      // white core with a pale blue edge, fading at both ends: reads on the white snow and on the sky
      const stTex = E.canvasTex(16, 64, (g) => {
        const id = g.createImageData(16, 64);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 16; x++) {
          const u = Math.abs(x - 7.5) / 7.5, a = Math.sin(y / 63 * Math.PI) * (1 - u * u), w = 1 - u, j = (y * 16 + x) * 4;
          id.data[j] = 150 + 105 * w; id.data[j + 1] = 195 + 60 * w; id.data[j + 2] = 255; id.data[j + 3] = 255 * a;
        }
        g.putImageData(id, 0, 0);
      });
      const stMat = new THREE.MeshBasicMaterial({ map: stTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide });
      const streaks = new THREE.Mesh(stGeo, stMat); streaks.frustumCulled = false; streaks.visible = false; streaks.renderOrder = 6; ctx.add(streaks);
      const stD = new Float32Array(ST_N), stX = new Float32Array(ST_N), stY = new Float32Array(ST_N), stA = new Float32Array(ST_N);
      function spawnStreak(i, d) {
        const a = -0.3 * Math.PI + Math.random() * 1.6 * Math.PI, R = U.rand(4.6, 6.4);   // the upper arc + sides (not under the kid)
        stA[i] = a; stX[i] = Math.cos(a) * R * 1.55; stY[i] = Math.sin(a) * R; stD[i] = d;
      }
      for (let i = 0; i < ST_N; i++) spawnStreak(i, U.rand(4, 20));
      function stepStreaks(dt, amt) {
        stMat.opacity = Math.min(1, amt * 1.1); streaks.visible = amt > 0.02;
        if (!streaks.visible) return;
        streaks.position.copy(E.camera.position); streaks.quaternion.copy(E.camera.quaternion);
        for (let i = 0; i < ST_N; i++) {
          stD[i] -= v * 1.7 * dt; if (stD[i] < 0.8) spawnStreak(i, U.rand(14, 22));
          const tx = -Math.sin(stA[i]) * ST_W, ty = Math.cos(stA[i]) * ST_W, d0 = -stD[i], d1 = -(stD[i] + ST_LEN), j = i * 12;
          stPos[j] = stX[i] - tx; stPos[j + 1] = stY[i] - ty; stPos[j + 2] = d0;
          stPos[j + 3] = stX[i] + tx; stPos[j + 4] = stY[i] + ty; stPos[j + 5] = d0;
          stPos[j + 6] = stX[i] - tx; stPos[j + 7] = stY[i] - ty; stPos[j + 8] = d1;
          stPos[j + 9] = stX[i] + tx; stPos[j + 10] = stY[i] + ty; stPos[j + 11] = d1;
        }
        stGeo.attributes.position.needsUpdate = true;
      }

      /* ----- screen-edge flash (camera space, one draw call, only while it shows): green-gold on a right gate, a soft
         glow at the edges for the whole boost, gold at the finish ----- */
      const flTex = E.canvasTex(128, 128, (g) => {
        const r = g.createRadialGradient(64, 64, 18, 64, 64, 90);
        r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.45, "rgba(255,255,255,.3)"); r.addColorStop(0.8, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,1)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      });
      const flMat = new THREE.MeshBasicMaterial({ map: flTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false });
      const flashM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flMat); flashM.frustumCulled = false; flashM.visible = false; flashM.renderOrder = 7; ctx.add(flashM);
      const flDir = new THREE.Vector3();
      let flashA = 0;
      function flash(hex, a) { flMat.color.setHex(hex); flashA = Math.max(flashA, E.reduceMotion || (ctx.settings && ctx.settings.calmMode) ? a * 0.4 : a); }
      function stepFlash(dt) {
        flashA = Math.max(0, flashA - dt * 1.5);
        const a = Math.max(flashA, boostT > 0 && phase === "run" ? 0.26 * Math.min(1, boostT * 2) : 0);
        flashM.visible = a > 0.01; if (!flashM.visible) return;
        flMat.opacity = Math.min(0.85, a);
        const d = 1.5, sy = Math.tan(E.camera.fov * Math.PI / 360) * d * 1.4;   // oversized: the engine may still ease the camera after this runs, the quad must never show an edge
        E.camera.getWorldDirection(flDir);
        flashM.position.copy(E.camera.position).addScaledVector(flDir, d); flashM.quaternion.copy(E.camera.quaternion);
        flashM.scale.set(sy * E.camera.aspect, sy, 1);
      }

      /* ----- two friends wait at the finish line and cheer (far-LOD kids; hidden, so free, until the last stretch) ----- */
      const friends = [];
      try {
        if (SD.Kid && SD.Kid.randomLook) for (let i = 0; i < 2; i++) {
          const k = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: E.world, lod: 1 }); k.root.visible = false;
          const fr = { k, side: i ? 1 : -1, t: U.rand(0, 1) }; friends.push(fr);
          E.animate(k.root, (dt) => {   // keeps running on the results screen
            if (!k.root.visible) return;
            k.update(dt); fr.t -= dt;
            if (fr.t <= 0 && !k.act) { fr.t = U.rand(0.5, 1.2); k.react(Math.random() < 0.6 ? "cheer" : "clap"); }
          });
        }
      } catch (e) { console.error(e); friends.length = 0; }
      function placeFriend(fr, x, z, face) { fr.k.place(x, z, face); fr.k.root.position.y = h(z); fr.k.root.visible = true; }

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
      let boostT = 0, slowT = 0, fovKick = 0, shake = 0, invT = 0, hillOff = 0, trackOff = 0, driftAcc = 0;
      let dist = 0, nextEvt = 30, lastLineX = 99;
      let rowT = 0, roundI = 0, rs = "idle", nextAskT = 5.4, askT = 0, rowZ = 0, q = null, ans = null, rightLane = 0, nAns = 0, lastPassT = 0;
      let choiceSpeech = "", choiceUntil = 0, finCut = false, holdT = 0, holdG = null, boostAcc = 0, confAcc = 0;
      let right = 0, nFlakes = 0, coinsEarned = 0;
      const gx = [0, 0, 0, 0];
      const camP = [0, 0, 0], camL = [0, 0, 0], cam = { a: Math.PI * 0.9, r: 7.2, h: 1.5, c: 0 }, cl = new THREE.Vector3(0, h(SZ) + 1.3, SZ);
      const baseFov = E.camera.fov; let fov = baseFov;
      const report = (extra) => { if (HOOK) { HOOK.state = { phase, round: roundI, right, flakes: nFlakes, coins: coinsEarned, T: +T.toFixed(1), extra: extra || "" }; if (extra && HOOK.pauseOn === extra) { HOOK.pauseOn = ""; E.paused = true; } } };
      const chips = () => ctx.chips([{ id: "gates", icon: "🚩", value: `${roundI}/${ROUNDS}` }, { id: "flakes", icon: "❄️", value: nFlakes }]);
      chips(); report();
      E.snow.position.set(0, h(SZ) - 6, SZ - 10);

      function placeAll() {
        for (const c of clusters) c.m.position.set(c.x, h(c.z), c.z);
        rig.position.set(sx, h(SZ), SZ); rig.rotation.set(SLOPE, Math.PI, 0);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95, 1.6, 1);
        stepEdge(0);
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
        let x = U.rand(-7.5, 7.5); if (Math.abs(x - lastLineX) < 2) x = -x;
        const x2 = Math.random() < 0.5 ? x : U.clamp(x + U.rand(-5, 5), -7.5, 7.5);
        let n = 0;
        for (let i = 0; i < FL_N && n < 5; i++) if (!fl[i].on) { const f = fl[i]; f.on = true; f.x = x + (x2 - x) * n / 4; f.z = SPAWN_Z - n * 3; n++; }
        lastLineX = x;
        return x;
      }
      function spawnEvent() {
        const r = Math.random();
        if (r < 0.34) { const lx = spawnLine(); let ox = U.rand(-8, 8); if (Math.abs(ox - lx) < 2.5) ox = lx > 0 ? lx - 4.5 : lx + 4.5; if (Math.random() < 0.6) spawnObs("tree", ox); }
        else if (r < 0.46) spawnObs("bump", U.rand(-5, 5));
        else {
          const x1 = U.rand(-8, 8); spawnObs(Math.random() < 0.75 ? "tree" : "rock", x1);
          if (Math.random() < 0.45) { let x2 = U.rand(-8, 8); if (Math.abs(x2 - x1) < 4) x2 = x1 > 0 ? x1 - 6 : x1 + 6; spawnObs("tree", U.clamp(x2, -8, 8)); }
        }
      }
      function quiet() {
        if (finish.on || phase !== "run") return true;
        if (rs === "ask") return true;          // the far side of the crest waits with the gates (see "hold" in the loop)
        if (rs === "gates") return false;
        return roundI >= ROUNDS;
      }

      /* ----- gate rounds -----
         ask: the question shows and the gates rise at once on the crest HOLD ahead, readable from the start. While the
         question is up they wait there (with everything beyond them); after HOLD_T they are released and come at the
         sled at its speed (about 2 s). The total time to answer matches the old 'lead + far approach'. */
      const HOLD_T = LEAD + 4.5;
      function ask() {
        q = ctx.Q.next({ inWorld: true }); ans = q.answers.slice();
        if (ans.length > 4) { const c = ans.find((a) => a.correct) || ans[0]; ans = U.shuffle(U.shuffle(ans.filter((a) => a !== c)).slice(0, 3).concat([c])); }
        nAns = ans.length; rightLane = Math.max(0, ans.findIndex((a) => a.correct));
        askT = T; rs = "ask"; rowZ = SZ - HOLD; rowT = T;
        const spread = nAns >= 4 ? 6.95 : nAns === 3 ? 9.8 : 12.4, sc = nAns >= 4 ? 1.16 : nAns === 3 ? 1.5 : 1.88;   // as big as the course allows, with a third to half a board of open snow between gates (they read as lanes, not a wall)
        for (let i = 0; i < 4; i++) {
          const G = gates[i];
          if (i >= nAns) { G.grp.visible = false; continue; }
          G.x = gx[i] = (i - (nAns - 1) / 2) * spread; G.z = rowZ; G.sc = sc; G.pulse = 0; G.green = false; G.fly = -1; G.text = String(ans[i].text);
          drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, 0); G.tex.needsUpdate = true;
          G.grp.visible = true; G.grp.scale.setScalar(0.01); G.grp.position.set(G.x, h(rowZ) - 3, rowZ);
        }
        // nothing may wait right behind the gate line (it would hit the kid just after the gates)
        for (const o of obs) if (o.on && o.z > rowZ - 7 && o.z < rowZ + 3) o.z = rowZ - 7 - Math.random() * 4;
        for (const f of fl) if (f.on && f.z > rowZ - 7 && f.z < rowZ + 3) f.z = rowZ - 7 - Math.random() * 4;
        say(q.title, 0, q.speak || q.title);
        sfx("whoosh");
        report("ask");
      }
      function showGates() {
        rs = "gates";
        const names = [];
        for (let i = 0; i < nAns; i++) names.push(`${LANE_NAME[i]}: ${gates[i].text}`);
        const st = ctx.settings || {};
        choiceSpeech = st.readChoices === false || q.speakChoices === false ? "" : names.join(". ");
        choiceUntil = T + 2.5 * TS;
        report("gates");
      }
      function setGreen(G, i) { if (G.green) return; G.green = true; drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, 1); G.tex.needsUpdate = true; G.pulse = 1; }
      let laterT = -1, laterText = "";
      function judge() {
        let lane = -1;
        for (let i = 0; i < nAns; i++) if (Math.abs(sx - gx[i]) < GATE_HW * gates[i].sc + 0.25) lane = i;
        const ok = lane === rightLane, ms = Math.round((T - askT) * 1000 / TS), rightText = gates[rightLane].text;
        try { ctx.Q.record(q, ok, ms); } catch (e) { console.error(e); }
        roundI++; rs = "after"; lastPassT = T; nextAskT = Math.max(askT + ROUND_GAP, T + 3.5);
        const G = gates[rightLane];
        setGreen(G, rightLane); G.pulse = 1;
        choiceSpeech = "";
        if (ok) {
          right++; coinsEarned += 2; ctx.coins(2);
          sfx("right"); sfx("boost", "whoosh");
          boostT = 2.4; fovKick = 1; slowT = 0; shake = Math.max(shake, E.reduceMotion ? 0 : 0.22);
          sparkBurst(G.x, h(rowZ) + SIGN_Y * G.sc, rowZ, 40, 7); sparkBurst(sx, h(SZ) + 1.5, SZ - 1.5, 30, 5);
          ringBurst(sx, h(SZ - 3) + 2.2, SZ - 3, 26, 2.4, 5.5);
          flash(0x8dff8a, 0.8);
          say(`Yes! ${rightText}  ⭐ +2`, 1900);
          kid.react("cheer");
        } else {
          sfx("wrong"); sfx("splat");
          slowT = 1.7; v *= 0.7; boostT = 0; shake = 0.6;
          hopV = Math.max(hopV, 4.2);                                  // a snow-puff bump
          puffBurst(sx, h(SZ) + 0.6, SZ - 1, 30, 3.4); puffBurst(sx, h(SZ) + 0.3, SZ + 0.5, 14, 2.2);
          // the right gate pops out in front of the kid, green with a tick, so the right answer is seen
          G.fly = 0; G.fx = G.x; G.fz = rowZ;
          holdT = 1.6; holdG = G;                                      // the camera holds on the green right gate
          nextAskT = Math.max(nextAskT, T + 5);
          // teach: the skill's explain (HTML, decoded to text) shown and read aloud; no explain = name the answer
          const ex = q.explain ? plain(q.explain) : "", exSay = q.explainSay ? plain(q.explainSay) : ex;
          if (ex) say(`Not quite. ${ex}`, Math.min(7000, 3200 + ex.length * 45), `Not quite. ${exSay}`);
          else { say("Not quite.", 1300, "Not quite."); laterT = T + 1.2 * TS; laterText = rightText; }
          kid.react("oops");
        }
        chips(); report(ok ? "right" : "wrong");
      }

      /** Skill explains are HTML (e.g. "567 &gt; 562"): decode to plain text (the banner shows text, not HTML). */
      const plain = (x) => { const d = document.createElement("div"); d.innerHTML = String(x == null ? "" : x); return d.textContent.replace(/\s+/g, " ").trim(); };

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
        // results framing: the card covers the right, the kid cheers on the left. The arch (its post would be cut by
        // the frame edge) goes away; the sled waits small, behind the kid and toward the middle of the course.
        finish.grp.visible = false;
        if (!mounted) {
          // Staged in the results camera's frame (Games.celebrate looks at the kid from the current camera's side, the
          // kid left of the card): both friends go to the kid's screen-left, staggered back, so nobody stands behind
          // the kid or peeks out from behind the card. (a = to screen-left, b = away from the camera.)
          const kp = kid.root.position, cp = E.camera.position;
          let dx = cp.x - kp.x, dz = cp.z - kp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
          const at = (a, b) => [kp.x - dz * a - dx * b, kp.z + dx * a - dz * b];
          const sp = at(2.6, 6.5), bz = sp[1];
          rig.position.set(sp[0], h(bz), bz); rig.rotation.set(SLOPE, Math.PI + 0.3, 0);
          shadow.position.set(rig.position.x, h(bz) + 0.04, bz); shadow.scale.set(0.95, 1.6, 1);
          friends.forEach((fr, i) => { const p = i ? at(3.5, 3.6) : at(1.85, 1.7); placeFriend(fr, p[0], p[1], Math.atan2(cp.x - p[0], cp.z - p[1])); });
        }
        ctx.finish({
          title: right >= 4 ? "Super sledding!" : right >= 2 ? "What a ride!" : "Nice ride!",
          lines: [`Right gates: ${right} of ${ROUNDS}`, `Snowflakes caught: ${nFlakes}`, `Coins earned: ${coinsEarned}`],
          coins: 0, earned: coinsEarned, score: right * 10 + nFlakes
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
        if (phase === "finish") vt = Math.max(0, SZ + 6 - finish.z) * 1.6;   // glide to a stop with the arch just behind the kid
        v += (vt - v) * Math.min(1, dt * (phase === "finish" ? 3 : vt > v ? 1.6 : 2.5));
        if (v < 0.01) v = 0;
        const dz = v * dt; dist += dz;

        // steering
        if (phase === "run") {
          const kd = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
          if (kd) tx = U.clamp(tx + kd * 12 * dt, -XMAX, XMAX);
          if (HOOK && HOOK.steer && (rs === "gates" || (rs === "ask" && T > askT + HOLD_T - 1))) tx = gx[HOOK.steer === "wrong" ? (rightLane + 1) % nAns : rightLane];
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
        hillOff = (hillOff + dz / (COS * TILE)) % 1; hillTex.offset.y = hillOff; trackOff = (trackOff + dz / (COS * TRK_W)) % 1; trackTex.offset.y = trackOff; E.snowScroll.value.y -= dz;

        const hold = rs === "ask";   // while the question is up, the gates and everything beyond them wait on the crest
        // spawning by distance
        while (dist >= nextEvt) { nextEvt += U.rand(9, 13); if (!quiet()) spawnEvent(); }

        // scenery
        stepEdge(dz);
        for (let i = 0; i < clusters.length; i++) {
          const c = clusters[i]; c.z += dz;
          if (c.z > CL_KILL) { c.z -= CL_SPAN; c.x = c.side * U.rand(CL_X0, CL_X1); setPatch(c.m, clusterTpl[U.randi(0, 2)]); c.m.scale.setScalar(U.rand(0.85, 1.3)); }
          c.m.position.set(c.x, h(c.z), c.z);
        }
        for (let i = 0; i < obs.length; i++) {
          const o = obs[i]; if (!o.on) continue;
          const pz = o.z; o.z += (hold && o.z < rowZ - 1) ? 0 : dz;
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
          const pz = f.z; f.z += (hold && f.z < rowZ - 1) ? 0 : dz;
          if (f.z > KILL_Z) { f.on = false; flakes.pos[j + 1] = -9999; continue; }
          const y = h(f.z) + 1.55 + Math.sin(T * 3 + i) * 0.18;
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
          else if (rs === "ask" && T >= askT + HOLD_T) showGates();
          else if (rs === "idle" && roundI >= ROUNDS && !finish.on && T >= lastPassT + 1.5) { finish.on = true; finish.z = GATE_Z; finish.grp.visible = true; say("Last stretch! Ride to the finish!", 2200); report("finishline"); }
        }
        if (rs === "ask" || rs === "gates" || rs === "after") {
          if (rs !== "ask") {
            const prev = rowZ; rowZ += dz;
            if (rs === "gates" && rowZ >= SZ - 0.4 && prev < SZ - 0.4) judge();
          }
          let alive = false;
          const g0 = U.clamp((T - rowT) / 0.7, 0, 1), grow = g0 < 1 ? 1 + 2.7 * Math.pow(g0 - 1, 3) + 1.7 * Math.pow(g0 - 1, 2) : 1;   // ease-out-back
          for (let i = 0; i < nAns; i++) {
            const G = gates[i]; if (!G.grp.visible) continue;
            if (G.pulse > 0) G.pulse = Math.max(0, G.pulse - dt / TS * 2.2);
            const bounce = 1 + Math.sin(G.pulse * Math.PI) * 0.22;
            // going through the right gate: it lights up green with a tick just before the pass
            if (rs === "gates" && i === rightLane && !G.green && rowZ >= SZ - 10 && Math.abs(sx - gx[i]) < GATE_HW * G.sc + 0.25) { setGreen(G, i); report("green"); }
            if (G.fly >= 0) {
              // wrong pass: the right gate pops out ahead of the kid and rides along for a moment, then pops away
              const pf = G.fly; G.fly += dt / TS / 2.1;
              if (pf < 0.3 && G.fly >= 0.3) G.pulse = 1;
              const e = 1 - Math.pow(1 - Math.min(1, G.fly / 0.16), 3), out = U.clamp((G.fly - 0.82) / 0.18, 0, 1);
              const z = G.fz + (SZ - 10 - G.fz) * e, x = G.fx + (sx * 0.8 - G.fx) * e;
              G.grp.position.set(x, h(z), z);
              G.grp.scale.setScalar(Math.max(0.001, G.sc * (0.75 + 0.25 * e) * bounce * (1 - out * out)));
              if (G.fly >= 1) { G.fly = -1; G.grp.visible = false; } else alive = true;
              continue;
            }
            // after the pass the gates pop away (before they reach the camera)
            const gone = rs === "ask" ? 0 : U.clamp((rowZ - SZ - 0.6) / 2.4, 0, 1);
            G.grp.position.set(G.x, h(rowZ) - (1 - g0) * (1 - g0) * 3, rowZ);
            G.grp.scale.setScalar(Math.max(0.001, G.sc * grow * bounce * (1 - gone * gone)));
            if (gone >= 1) G.grp.visible = false; else alive = true;
          }
          if (rs === "after" && !alive) rs = "idle";
        }
        if (laterT >= 0 && T >= laterT) { laterT = -1; say(`The answer is ${laterText}`, 2600, `The answer is ${laterText}`); }
        if (choiceSpeech && (T >= choiceUntil || !(window.speechSynthesis && speechSynthesis.speaking))) { A.say(choiceSpeech); choiceSpeech = ""; }
        if (finish.on) {
          finish.z += dz; finish.grp.position.set(0, h(finish.z), finish.z);
          // the friends stand just inside the posts (watching the sled come, then turning to the kid); the last metres funnel the sled between them
          if (phase === "run") tx = U.clamp(tx, -6.4, 6.4);
          if (!ended) for (const fr of friends) { const x = fr.side * 8.4, z = finish.z - 0.6; placeFriend(fr, x, z, phase === "run" ? Math.atan2(-fr.side * 0.5, 1) : Math.atan2(sx - x, -3)); }
          if (phase === "run" && finish.z >= SZ - 0.5) {
            phase = "finish"; finT = 0; tx = sx; finCut = true;
            say("You made it! 🎉", 3500, "You made it!"); sfx("cheer");
            for (let i = 0; i < 5; i++) sparkBurst(-8 + i * 4 + U.rand(-1, 1), h(finish.z) + 9.6, finish.z + 4.5, 22, 4);   // above the sign and behind the arch: never across the FINISH lettering
            flash(0xffe27a, 0.75);
            report("finish");
          }
          if (finish.z > KILL_Z + 30) { finish.grp.visible = false; }
        }
        if (phase === "finish") {
          const pf = finT; finT += dt;
          if (pf < 2 && finT >= 2) { kid.react("cheer"); sparkBurst(kid.root.position.x, h(SZ) + 3.3, SZ - 0.8, 30, 4); sfx("jingle"); sfx("win", "jingle"); }
          // confetti keeps falling BEHIND the arch (the sign hides it as it passes: the lettering stays clean)
          confAcc += dt * 34;
          while (confAcc >= 1) { confAcc -= 1; const c = SPARK_C[(Math.random() * 5) | 0], cz = finish.z + Math.max(0, SZ + 6 - finish.z) * 0.45 + U.rand(1, 4.5);
            emit(spark, U.rand(-9.5, 9.5), h(cz) + U.rand(8.5, 10.5), cz, U.rand(-0.6, 0.6), U.rand(-1.5, 0), U.rand(-0.3, 0.3), U.rand(1.8, 2.6), c[0], c[1], c[2]); }
          if (pf < 0.9 && finT >= 0.9) dismount(true);
          if (finT >= 4.2) { end(); return; }   // finish() runs exit(): touch nothing after it
        }

        // particles: steady spray off the runners, a big rooster tail off the outside runner when steering
        const steer = Math.abs(vx);
        sprayAcc += dt * (v > 1 ? 10 + v * 2.2 + steer * 16 + (boostT > 0 ? 40 : 0) : 0);
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const turning = steer > 1.5 && Math.random() < 0.75;
          const s = turning ? (vx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
          const kick = turning ? steer * U.rand(0.25, 0.5) : 0, out = s * (U.rand(0.8, 2.6) + kick);
          emit(spray, sx + s * 0.62, h(SZ) + 0.15, SZ + U.rand(-0.6, 1.2), out, U.rand(2.2, 4.4) + v * 0.05 + kick * 0.6, U.rand(0.5, 3), U.rand(0.25, 0.5) + kick * 0.04);
        }
        if (boostT > 0 && phase === "run") {   // a star trail off both runners for the whole boost
          boostAcc += dt * 60;
          while (boostAcc >= 1) { boostAcc -= 1; const c = SPARK_C[(Math.random() * 5) | 0], s = Math.random() < 0.5 ? -1 : 1;
            emit(spark, sx + s * U.rand(0.5, 0.9), h(SZ) + hopY + U.rand(0.2, 1.3), SZ + U.rand(0.6, 1.4), s * U.rand(0.3, 2.2), U.rand(1, 3.2), U.rand(-3, 1), U.rand(0.45, 0.8), c[0], c[1], c[2]); }
        }
        if (phase === "run" && !E.reduceMotion) {   // blowing snow low over the run, coming at the camera faster than the hill
          driftAcc += dt * v * 1.5;
          while (driftAcc >= 1) { driftAcc -= 1; const z = SZ - U.rand(12, 42), vz = v * U.rand(0.7, 1.1); emit(drift, cam.c + U.rand(-14, 14), h(z) + U.rand(0.15, 1.7), z, U.rand(-1.2, 1.2), vz * K, vz, 1.5); }
        }
        stepPts(spray, dt, 14, v, 0.5); stepPts(puff, dt, 2.5, v, 2.2); stepPts(spark, dt, 4, v * 0.6, 1.2); stepPts(drift, dt, 0, v, 0);
        if (mounted) stepTrail(dz, sx, hopY > 0.12); else stepTrail(dz, sx, false);
        stepScarf(U.clamp(v / BOOST, 0, 1));

        // sled + kid
        const roll = U.clamp(vx * 0.022, -0.22, 0.22);
        rig.position.set(sx, h(SZ) + hopY + (phase === "intro" ? 0 : Math.sin(T * 9) * 0.02 * Math.min(1, v / CRUISE)), SZ);
        rig.rotation.set(SLOPE - hopV * 0.015, Math.PI - U.clamp(vx * 0.03, -0.28, 0.28), roll);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95 / (1 + hopY * 0.3), 1.6 / (1 + hopY * 0.3), 1);
        lean = roll * 1.05; look = -vx * 0.025; fwd = boostT > 0 ? 0.18 : slowT > 0 ? -0.08 : 0.06;

        /* camera: orbits around the sled. Ride: low and close behind, pitched so the horizon sits in the top third
           and the gates on the crest show above the kid's head. Intro: in front. Finish: straight downhill of the kid
           looking back up (level, no apparent roll), framing the kid with the finish arch behind. */
        const sp = U.clamp((v - CRUISE) / (BOOST - CRUISE), -1, 1);
        let gA, gR, gH, gC, glx, gly, glz, rate;
        if (phase === "intro") { gA = Math.PI * 0.9; gR = 7.2; gH = 1.5; gC = sx; glx = sx; gly = h(SZ) + 1.5; glz = SZ; rate = 3; }   // in front, looking up the hill (level)
        else if (phase === "finish") {
          const cx = (sx + (sx > 0 ? -1.8 : 1.8)) * 0.4;   // between the kid and the middle of the arch
          gA = Math.PI; gR = FIN_R; gH = 0.7; gC = cx; glx = cx; gly = h(SZ) + 5.3; glz = SZ + 3; rate = 0.8;   // looks a little up: the FINISH sign sits below the banner
        }
        else { gA = 0; gR = CAM_B + Math.max(0, sp) * 1.0; gH = CAM_H - Math.max(0, sp) * 0.3; gC = sx * 0.8; glx = sx * 0.85; glz = SZ - 12; gly = h(SZ) + gH - PITCH * (gR + 12); rate = T < 5.6 ? 2.2 : 7; }
        holdT -= dt / TS;
        if (holdT > 0 && holdG && holdG.fly >= 0 && phase === "run") {   // wrong pass: frame the green right gate (sign centred, a little higher)
          const gp = holdG.grp.position; gC = (sx + gp.x) * 0.5; gR = CAM_B + 1.2; gH = CAM_H + 0.6;
          glx = gp.x; glz = gp.z; gly = gp.y + SIGN_Y * holdG.sc * 0.75; rate = 4;
        }
        const kc = 1 - Math.exp(-dt * rate);
        if (finCut) { finCut = false; cam.a = gA; cam.r = gR + 1.5; cam.h = gH; cam.c = gC; cl.set(glx, gly, glz); }   // cut to the finish shot
        cam.a += (gA - cam.a) * kc; cam.r += (gR - cam.r) * kc; cam.h += (gH - cam.h) * kc; cam.c += (gC - cam.c) * kc;
        cl.x += (glx - cl.x) * kc; cl.y += (gly - cl.y) * kc; cl.z += (glz - cl.z) * kc;
        shake = Math.max(0, shake - dt * 1.6);
        camP[0] = cam.c + Math.sin(cam.a) * cam.r + Math.sin(T * 53) * shake * 0.3;
        camP[1] = h(SZ) + cam.h + Math.cos(T * 47) * shake * 0.22 + (E.reduceMotion ? 0 : Math.sin(T * 61) * 0.014 * Math.max(0, sp));   // a fine rumble at boost speed
        camP[2] = SZ + Math.cos(cam.a) * cam.r;
        camL[0] = cl.x; camL[1] = cl.y; camL[2] = cl.z;
        E.setCamera(camP, camL, true);
        const r = phase === "run" ? U.clamp(vx * 0.007, -0.075, 0.075) * (E.reduceMotion ? 0.3 : 1) : 0;   // the camera rolls a few degrees into the turn
        E.camera.up.set(Math.sin(r), Math.cos(r), 0);
        fovKick = Math.max(0, fovKick - dt * 1.3);
        const fGoal = phase === "intro" ? baseFov : phase === "finish" ? 58 : U.clamp(62 + Math.max(0, v - CRUISE) / (BOOST - CRUISE) * (E.reduceMotion ? 6 : 11) + fovKick * 4, 60, 78);
        fov += (fGoal - fov) * Math.min(1, dt * 4);
        if (Math.abs(E.camera.fov - fov) > 0.02) { E.camera.fov = fov; E.camera.updateProjectionMatrix(); }
        stepStreaks(dt, phase === "run" ? Math.max(E.reduceMotion ? 0 : U.clamp((v - 9) / (CRUISE - 9), 0, 1) * 0.5, U.clamp((v - CRUISE - 1) / (BOOST - CRUISE - 3), 0, 1)) : 0);
        stepFlash(dt);
      });

      /** Kid hops off the sled and cheers beside it (toward the middle), facing the camera (finish, or leaving early). */
      const FIN_R = 10.5;
      function dismount(cheer) {
        if (!mounted) return; mounted = false;
        kid.poseHook = null;
        E.scene.add(kid.root);
        kid.body.rotation.set(0, 0, 0); kid.head.rotation.set(0, 0, 0);
        for (let i = 0; i < 2; i++) kid.legs[i].rotation.z = 0;
        hidden.forEach((o) => { o.visible = true; });
        const x = sx + (sx > 0 ? -1.8 : 1.8), z = SZ - 0.8;
        const fx = x * 0.4, fz = SZ - FIN_R;   // where the finish camera ends up
        kid.place(x, z, Math.atan2(fx - x, fz - z)); kid.root.position.y = h(z);
        if (cheer) { kid.react("cheer"); puffBurst(x, h(z) + 0.2, z, 8, 1.5); }
      }

      ctx.sledCleanup = () => {
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur);
        dismount(false);   // the yard places the kid again when it opens
        if (scarf.m) { if (scarf.m.parent) scarf.m.parent.remove(scarf.m); scarf.g.dispose(); scarf.mat.dispose(); }
        scarf.on = false;
        E.camera.up.set(0, 1, 0); E.camera.fov = baseFov; E.camera.updateProjectionMatrix();
        E.snowAt(0, 0);
      };
    },
    exit(ctx) { if (ctx.sledCleanup) { ctx.sledCleanup(); ctx.sledCleanup = null; } }
  });
})(window.SD);
