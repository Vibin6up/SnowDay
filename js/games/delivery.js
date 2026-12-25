/* Mini-game: Snowmobile Rally (Delivery).
   Question pattern: CABIN STOPS (5 stops). Between stops, steer across the snowy alpine trail to scoop
   floating Cocoa Parcels (they pay a little at the end), hit Golden Boost Pads (turbo burst),
   and plow through Soft Snowdrifts (celebratory powder puffs, never a crash-out).
   At each of the 5 Cozy Delivery Cabins, steer into the color-coded Answer Mailbox / Porch Gate matching
   ctx.nextQuestion():
     - Right answer: launches warm cocoa parcel to the porch, plays ding + combo chime, refuels turbo boost,
       and earns coins.
     - Wrong answer: shows friendly q.explain, highlights the right answer, cabin still waves warmly (no coins).

   How it moves: kid + snowmobile stay at z = PZ (4) steering along x in [-XMAX, XMAX] while the snowy forest
   trail scrolls smoothly toward +z (keeps everything inside the sky dome and fog).
   Chromebook budget: < 65 draw calls total (far under 90), zero per-frame allocations.

   Test hook (harmless when unset): window.SD_DELIVERY_TEST = { time, steer: "right" | "wrong", autoDeliver, pauseOn }
     Writes progress to SD_DELIVERY_TEST.state. */
(function (SD) {
  "use strict";

  const TOTAL_STOPS = 5;
  const PZ = 4;                        // rider's z position (world scrolls past toward +z)
  const XMAX = 9.0;                    // steering half-width
  const K = 0.085;                     // gentle scenic downhill slope
  const SLOPE = Math.atan(K);
  const COS = Math.cos(SLOPE);
  const BROW = PZ - 38;                // crest ahead where distant scenery dips into the valley
  const TOPZ = PZ + 26;
  const BC = 0.013, TC = 0.005;
  const h = (z) => {
    let y = (z - PZ) * K;
    if (z < BROW) { const d = Math.min(BROW - z, 130); y -= BC * d * d; }
    else if (z > TOPZ) { const d = Math.min(z - TOPZ, 80); y -= TC * d * d; }
    return y;
  };

  const SPAWN_Z = -98;
  const STOP_HOLD_Z = PZ - 21;         // cabin + answer mailbox gates wait cleanly ahead while reading
  const KILL_Z = PZ + 16;
  const CL_KILL = PZ + 36;
  const GATE_HW = 1.75;
  const SIGN_Y = 2.68;

  const CAM_B = 10.6, CAM_H = 7.2, PITCH = Math.tan(16.0 * Math.PI / 180);
  const LANE_COL = [0xe84855, 0x3a8ee6, 0xff9f1c, 0x9b5de5];
  const LANE_CSS = ["#e84855", "#3a8ee6", "#ff9f1c", "#9b5de5"];
  const LANE_NAME = ["Red", "Blue", "Orange", "Purple"];
  const CABIN_NAMES = [
    "Pinecrest Cabin",
    "Maple Hollow",
    "Cocoa Ridge",
    "Starlight Chalet",
    "Summit Lodge"
  ];

  const SNOW = 0xeef4fc, SHADE = 0xcfe0f5, BARK = 0x6f4324;
  const FONT = '"Fredoka", "Andika", sans-serif';
  const NUM_FONT = 'SDDigits, "Fredoka", "Andika", sans-serif';
  function drawCbPill(g, lane, x, y) {
    const pw = 88, ph = 40, r = 20;
    g.save();
    rr(g, x, y, pw, ph, r);
    g.fillStyle = "#1d2b4f"; g.fill();
    g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 24px ${FONT}`; g.fillStyle = "#ffffff";
    g.fillText(["A", "B", "C", "D"][lane % 4], x + 26, y + ph / 2 + 1);
    const cx = x + 62, cy = y + ph / 2, s = lane % 4;
    g.fillStyle = "#ffd859";
    if (s === 0) { g.beginPath(); g.arc(cx, cy, 9.5, 0, Math.PI * 2); g.fill(); }
    else if (s === 1) { g.beginPath(); g.moveTo(cx, cy - 10.5); g.lineTo(cx + 10.5, cy + 9); g.lineTo(cx - 10.5, cy + 9); g.closePath(); g.fill(); }
    else if (s === 2) { g.fillRect(cx - 8.5, cy - 8.5, 17, 17); }
    else {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? 5 : 11, a = i * Math.PI / 5 - Math.PI / 2;
        if (i === 0) g.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
    }
    g.restore();
  }

  /* ---------- Geometry baking (non-indexed merged BufferGeometry with vertex colors + soft base AO) ---------- */
  function bake(THREE, parts) {
    const pos = [], nor = [], col = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const c = new THREE.Color(), c2 = new THREE.Color(), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (const pt of parts) {
      const g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
      const r = pt.r || [0, 0, 0], p = pt.p || [0, 0, 0], s = pt.s == null ? 1 : pt.s;
      e.set(r[0], r[1], r[2]); q.setFromEuler(e); P.set(p[0], p[1], p[2]);
      if (typeof s === "number") S.set(s, s, s); else S.set(s[0], s[1], s[2]);
      m.compose(P, q, S); g.applyMatrix4(m);
      const pa = g.attributes.position, na = g.attributes.normal;
      let y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < pa.count; i++) {
        const y = pa.getY(i);
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      c.setHex(pt.c != null ? pt.c : 0xffffff);
      c2.setHex(pt.c2 != null ? pt.c2 : (pt.c != null ? pt.c : 0xffffff));
      const ao = pt.ao == null ? 1 : pt.ao;
      for (let i = 0; i < pa.count; i++) {
        pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
        nor.push(na.getX(i), na.getY(i), na.getZ(i));
        const k = y1 > y0 ? (pa.getY(i) - y0) / (y1 - y0) : 1;
        const sh = ao + (1 - ao) * k;
        const cr = (c.r + (c2.r - c.r) * k) * sh;
        const cg = (c.g + (c2.g - c.g) * k) * sh;
        const cb = (c.b + (c2.b - c.b) * k) * sh;
        col.push(cr, cg, cb);
      }
      g.dispose();
      if (!pt.keepGeo) pt.g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  /* ---------- 2D Canvas Drawing Helpers ---------- */
  function rr(g, x, y, w, hh, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + hh, r);
    g.arcTo(x + w, y + hh, x, y + hh, r);
    g.arcTo(x, y + hh, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawCheck(g, x, y, r) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#1f9e4a"; g.fill();
    g.lineWidth = r * 0.18; g.strokeStyle = "#ffffff"; g.stroke();
    g.beginPath();
    g.moveTo(x - r * 0.44, y + r * 0.04);
    g.lineTo(x - r * 0.1, y + r * 0.36);
    g.lineTo(x + r * 0.48, y - r * 0.34);
    g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = r * 0.26; g.stroke();
  }

  function drawMailboxBoard(g, text, lane, state) {
    const W = 512, H = 256, cb = !!(SD.Access && SD.Access.is("colorblind"));
    g.clearRect(0, 0, W, H);
    g.fillStyle = state === 1 ? "#14692f" : LANE_CSS[lane];
    g.fillRect(0, 0, W, H);
    rr(g, 16, 16, W - 32, H - 32, 34);
    g.fillStyle = state === 1 ? "#2fbf5b" : "#ffffff";
    g.fill();
    g.fillStyle = "rgba(255,255,255,.95)";
    rr(g, 0, 0, W, 22, 10);
    g.fill();
    g.textAlign = "center"; g.textBaseline = "middle";
    const maxW = state === 1 ? W - 196 : W - 64;
    let fs = cb ? 156 : 176;
    const isNum = /^[\d.,+\-−×÷$%\s]+$/.test(text);
    const fFamily = isNum ? NUM_FONT : FONT;
    g.font = `700 ${fs}px ${fFamily}`;
    while (fs > 46 && g.measureText(text).width > maxW) {
      fs -= 6;
      g.font = `700 ${fs}px ${fFamily}`;
    }
    const tx = state === 1 ? (30 + W - 142) / 2 : W / 2, ty = H / 2 + (cb ? 18 : 10);
    g.lineJoin = "round"; g.lineWidth = Math.max(8, fs * 0.08);
    g.strokeStyle = state === 1 ? "#0f5a27" : "rgba(29,43,79,.12)";
    g.strokeText(text, tx, ty);
    g.fillStyle = state === 1 ? "#ffffff" : "#1d2b4f";
    g.fillText(text, tx, ty);
    if (cb) drawCbPill(g, lane, 26, 26);
    if (state === 1) drawCheck(g, W - 78, H / 2 + 8, 50);
  }

  function drawCabinSign(g, stopNum, name) {
    const W = 512, H = 192;
    g.clearRect(0, 0, W, H);
    rr(g, 6, 6, W - 12, H - 12, 28);
    g.fillStyle = "#3f2414"; g.fill();
    rr(g, 14, 14, W - 28, H - 28, 22);
    const gr = g.createLinearGradient(0, 14, 0, H - 14);
    gr.addColorStop(0, "#fff4d8");
    gr.addColorStop(1, "#f7d79c");
    g.fillStyle = gr; g.fill();
    g.lineWidth = 4; g.strokeStyle = "#c98544"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 32px ${FONT}`;
    g.fillStyle = "#b9473b";
    g.fillText(`☕ STOP ${stopNum} OF ${TOTAL_STOPS}`, W / 2, 56);
    let fs = 54;
    g.font = `700 ${fs}px ${FONT}`;
    while (fs > 30 && g.measureText(name).width > W - 56) {
      fs -= 3;
      g.font = `700 ${fs}px ${FONT}`;
    }
    g.fillStyle = "#1d2b4f";
    g.fillText(name, W / 2, 122);
  }

  function drawFinishBanner(g) {
    const W = 512, H = 96, sq = 16;
    g.fillStyle = "#b9473b"; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += sq) {
      for (let x = 0; x < 64; x += sq) {
        g.fillStyle = ((x + y) / sq) % 2 ? "#1d2b4f" : "#ffffff";
        g.fillRect(x, y, sq, sq);
        g.fillRect(W - 64 + x, y, sq, sq);
      }
    }
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 44px ${FONT}`;
    g.lineWidth = 8; g.strokeStyle = "#4d1b16";
    g.strokeText("RALLY FINISH!", W / 2, H / 2 + 2);
    g.fillStyle = "#fff6d8";
    g.fillText("RALLY FINISH!", W / 2, H / 2 + 2);
  }

  function scallopCone(THREE, r, hh, lobes, ph, droop) {
    const seg = lobes * 2, pos = [0, hh * 0.5, 0], idx = [];
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * Math.PI * 2, tip = (j & 1) === 0;
      const rad = r * (tip ? 1.18 : 0.72), dy = tip ? -hh * (droop || 0.08) : hh * 0.04;
      pos.push(Math.cos(th + ph) * rad, -hh * 0.5 + dy, Math.sin(th + ph) * rad);
    }
    for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function plain(x) {
    const d = document.createElement("div");
    d.innerHTML = String(x == null ? "" : x);
    return d.textContent.replace(/\s+/g, " ").trim();
  }

  /* ---------- Cozy Snowmobile Delivery Game ---------- */
  SD.Games.register({
    id: "delivery",
    name: "Snowmobile Rally",
    icon: "🏍️",
    color: 0xffe4b5,
    status: "ready",
    blurb: "Zoom down snowy trails delivering cocoa to cozy cabins!",
    unlock: { ride: "snowmobile", label: "Get the Snowmobile at the Lodge!" },

    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid;
      const HOOK = window.SD_DELIVERY_TEST || null;
      const TS = (HOOK && +HOOK.time) || 1;
      const grade = ctx.grade || (ctx.player && ctx.player.grade) || 3;
      const a11yT = ctx.timeScale || 1;
      const LEAD = (grade <= 2 ? 5.75 : 4.25) * a11yT;
      const calm = !!(E.reduceMotion || (ctx.settings && ctx.settings.calmMode));
      const paintId = ctx.player && ctx.player.equip && ctx.player.equip.sledPaint;

      try { if (document.fonts && document.fonts.load) document.fonts.load("700 100px Andika"); } catch (e) {}

      const cyl = (a, b, hh, n) => new THREE.CylinderGeometry(a, b, hh, n || 8);
      const cone = (r, hh, n) => new THREE.ConeGeometry(r, hh, n || 8);
      const box = (w, hh, d) => new THREE.BoxGeometry(w, hh, d);
      const ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6);
      const dome = (r, a, b) => new THREE.SphereGeometry(r, a || 10, b || 5, 0, Math.PI * 2, 0, Math.PI / 2);

      const sfx = (name, alt) => {
        const f = (A.sfx && (A.sfx[name] || (alt && A.sfx[alt]))) || (A.sfx && A.sfx.tap);
        if (f) try { f(); } catch (e) {}
      };
      const say = (text, ms, speak) => {
        if (ctx.banner.length >= 3) ctx.banner(text, ms, speak);
        else { ctx.banner(text, ms); if (speak) A.say(speak); }
      };

      // Dedicated materials: vmat for static merged props, imat for InstancedMeshes (never share programs!)
      const vmat = E.vmat({ sparkle: false });
      const imat = E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), { sparkle: false });
      const glowBasicMat = new THREE.MeshBasicMaterial({ vertexColors: true });

      const FOG_C = E.env({ fogNear: 52, fogFar: 245 }).fog;
      const ANISO = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());

      /* ----- 1. Ground + Packed Snowmobile Trail Corridor (2 draw calls) ----- */
      const GROUND_W = 210, GROUND_L = 230, TILE = 12;
      const snowTex = E.canvasTex(256, 256, (g) => {
        g.fillStyle = "#f2f7fd"; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 24; i++) {
          const x = U.rand(0, 256), y = U.rand(0, 256), r = U.rand(18, 48);
          for (let ox = -256; ox <= 256; ox += 256) for (let oy = -256; oy <= 256; oy += 256) {
            const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
            gr.addColorStop(0, "rgba(186,209,237,0.42)"); gr.addColorStop(1, "rgba(186,209,237,0)");
            g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
          }
        }
        g.fillStyle = "rgba(255,255,255,0.92)";
        for (let i = 0; i < 65; i++) g.fillRect(U.rand(0, 256), U.rand(0, 256), 2, 2);
      });
      snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping; snowTex.anisotropy = ANISO;

      const HZ0 = -155, HZ1 = PZ + 75, HROWS = 84;
      const bend = (geo, lift) => {
        const pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const z = HZ1 - (pa.getY(i) + GROUND_L / 2) / GROUND_L * (HZ1 - HZ0);
          pa.setXYZ(i, pa.getX(i), h(z) + lift, z);
        }
        geo.computeVertexNormals(); geo.computeBoundingSphere();
        return geo;
      };
      snowTex.repeat.set(GROUND_W / TILE, (HZ1 - HZ0) / COS / TILE);
      const groundMesh = new THREE.Mesh(
        bend(new THREE.PlaneGeometry(GROUND_W, GROUND_L, 6, HROWS), 0),
        E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, map: snowTex }), { snow: true, rim: 0, detail: true, sparkle: true })
      );
      groundMesh.userData.noShadow = true;
      ctx.add(groundMesh);

      const TRK_W = 22.8;
      const trailTex = E.canvasTex(512, 512, (g) => {
        g.clearRect(0, 0, 512, 512);
        const C = "146,184,230", gr = g.createLinearGradient(0, 0, 512, 0);
        gr.addColorStop(0, `rgba(${C},0)`);
        gr.addColorStop(0.08, `rgba(${C},0.34)`);
        gr.addColorStop(0.5, `rgba(${C},0.16)`);
        gr.addColorStop(0.92, `rgba(${C},0.34)`);
        gr.addColorStop(1, `rgba(${C},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, 512, 512);

        // Snowmobile corduroy / packed snow ripples
        for (let y = 0; y < 512; y += 64) {
          const b = g.createLinearGradient(0, y, 0, y + 28);
          b.addColorStop(0, "rgba(118,158,214,0)");
          b.addColorStop(0.5, "rgba(118,158,214,0.18)");
          b.addColorStop(1, "rgba(118,158,214,0)");
          g.fillStyle = b; g.fillRect(34, y, 444, 28);
        }
        // Subtle snowmobile tread + ski ruts along the trail
        g.lineCap = "round";
        [152, 256, 360].forEach((x0, idx) => {
          const ph = idx * 1.4;
          [-18, 0, 18].forEach((ox, k) => {
            g.beginPath();
            for (let y = -8; y <= 520; y += 10) {
              g.lineTo(x0 + ox + Math.sin(y / 512 * Math.PI * 2 + ph) * 8, y);
            }
            g.strokeStyle = k === 1 ? "rgba(105,146,204,0.22)" : "rgba(255,255,255,0.42)";
            g.lineWidth = k === 1 ? 6 : 2.5;
            g.stroke();
          });
        });
        // Warm amber trail edge guide dashes
        for (let y = 0; y < 512; y += 128) {
          [24, 488].forEach((x) => {
            g.fillStyle = "rgba(242,166,64,0.78)";
            rr(g, x - 6, y + 18, 12, 62, 6);
            g.fill();
          });
        }
      });
      trailTex.wrapS = trailTex.wrapT = THREE.RepeatWrapping; trailTex.anisotropy = ANISO;
      trailTex.repeat.set(1, (HZ1 - HZ0) / COS / TRK_W);
      const trailMesh = new THREE.Mesh(
        bend(new THREE.PlaneGeometry(TRK_W, GROUND_L, 1, HROWS), 0.015),
        new THREE.MeshBasicMaterial({ map: trailTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      );
      trailMesh.renderOrder = -1;
      ctx.add(trailMesh);

      /* ----- 2. Far Alpine Ridges + Shared S.mountains() (3 draw calls) ----- */
      function ridge(zr, yTop, amp, halfW, snow, pine, mix, nTrees, treeH) {
        const fc = new THREE.Color(FOG_C), cs = new THREE.Color(snow).lerp(fc, mix), cp = new THREE.Color(pine).lerp(fc, mix * 0.85);
        const cTree = cp.getHex(), cFrost = cp.clone().lerp(cs, 0.25).getHex();
        const ph1 = U.rand(0, 6), ph2 = U.rand(0, 6);
        const ry = (x) => yTop + amp * (Math.sin(x * 0.012 + ph1) * 0.6 + Math.sin(x * 0.032 + ph2) * 0.3 + Math.sin(x * 0.08) * 0.1);
        const shp = new THREE.Shape(); shp.moveTo(-halfW, yTop - 95);
        for (let x = -halfW; x <= halfW + 0.1; x += halfW / 40) shp.lineTo(x, ry(x));
        shp.lineTo(halfW, yTop - 95); shp.closePath();
        const l = [{ g: new THREE.ShapeGeometry(shp), c: cs.getHex(), ao: 0.6 }];
        for (let i = 0, cx = 0; i < nTrees; i++) {
          if (i % 4 === 0) cx = U.rand(-halfW, halfW);
          const x = cx + U.rand(-treeH * 1.4, treeH * 1.4), th = treeH * U.rand(0.65, 1.25), y = ry(x), ph = U.rand(0, 6.28);
          l.push({ g: scallopCone(THREE, th * 0.4, th * 0.56, 5, ph, 0.08), c: cTree, p: [x, y + th * 0.28, 1.2], ao: 0.68 });
          l.push({ g: scallopCone(THREE, th * 0.27, th * 0.48, 5, ph + 0.6, 0.07), c: cFrost, p: [x, y + th * 0.62, 1.2], ao: 0.74 });
        }
        const m = new THREE.Mesh(bake(THREE, l), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
        m.position.z = zr;
        return ctx.add(m);
      }
      ridge(-155, -18, 6.0, 260, 0xe4eefa, 0x3b7b6e, 0.52, 42, 14);
      ridge(-96, -15, 3.8, 180, 0xd4e2f4, 0x2a6a52, 0.38, 64, 12);
      {
        const mt = S.mountains({ scale: 2.5, foothills: false });
        mt.position.y = -46;
        ctx.add(mt);
      }

      const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
      const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
      const kitHandles = [];
      /* ----- 3. Side Forest Clusters using S.forest (8 clusters = 16 draw calls; ?kit=1 = 1 instanced Pixar pine draw call) ----- */
      const shearK = new THREE.Matrix4(); shearK.elements[9] = K;
      const onHill = (tpl) => {
        const g = new THREE.Group(), inner = new THREE.Group();
        inner.matrixAutoUpdate = false; inner.matrix.copy(shearK);
        const kids = tpl.children ? tpl.children : [tpl];
        for (const ch of kids) inner.add(ch.clone());
        g.add(inner);
        return g;
      };
      const setPatch = (g, tpl) => {
        const ch = g.children[0].children;
        for (let i = 0; i < ch.length; i++) ch[i].geometry = tpl.children[i].geometry;
      };
      // 3 lush S.forest templates mixing scalloped pines (0, 1, 2) and snowy birches (3)
      const clusterTpl = kitOn ? [] : [0, 1, 2].map((v) => {
        const l = [];
        for (let i = 0; i < 3; i++) {
          const vr = (i + v) % 4 === 3 ? 3 : (i + v) % 3;
          l.push([U.rand(-2.1, 2.1), -6 + i * 5.8 + U.rand(-1.2, 1.2), U.rand(1.05, 1.55), vr]);
        }
        return S.forest(l);
      });
      // Clusters swap between the three. The templates sit hidden in the world, or the shapes of one that no cluster wears at the end would never be freed.
      clusterTpl.forEach((t) => { t.visible = false; ctx.add(t); });
      const clusters = [];
      const CL_N = 4, CL_GAP = 32, CL_SPAN = CL_N * CL_GAP, CL_X0 = 21.8, CL_X1 = 26.0;
      const kitPines = kitOn ? SD.KitGames.mountPineForest(kitRoot, null, {
        count: CL_N * 2 * 3,
        lod: 1,
        scaleMul: 1.25,
        dynamic: true,
        name: "sd_kit_delivery_pines"
      }) : null;
      if (kitPines) kitHandles.push(kitPines);
      [-1, 1].forEach((side, si) => {
        for (let i = 0; i < CL_N; i++) {
          const idx = clusters.length;
          const sc = U.rand(0.9, 1.25);
          const x = side * U.rand(CL_X0, CL_X1);
          const z = CL_KILL - (i + (side > 0 ? 0.5 : 0)) * CL_GAP;
          const m = kitOn ? null : ctx.add(onHill(clusterTpl[(i + si) % 3]));
          if (m) m.scale.setScalar(sc);
          const offs = [
            [U.rand(-2.2, 2.2), -6 + U.rand(-1.2, 1.2), U.rand(1.05, 1.5)],
            [U.rand(-2.2, 2.2), U.rand(-1.2, 1.2), U.rand(1.05, 1.5)],
            [U.rand(-2.2, 2.2), 5.8 + U.rand(-1.2, 1.2), U.rand(1.05, 1.5)]
          ];
          clusters.push({ m, idx, side, sc, offs, x, z });
        }
      });

      /* ----- 4. Instanced Wooden Trail Markers + Sculpted Edge Snowbanks (2 draw calls) ----- */
      const MK_N = 8, MK_SEG = CL_SPAN / MK_N, MK_X = 11.4;
      const markerGeo = bake(THREE, [
        { g: dome(0.42, 8, 3), c: SNOW, p: [0, -0.02, 0], s: [1, 0.38, 1], ao: 0.85 },
        { g: cyl(0.09, 0.12, 1.95, 7), c: BARK, c2: 0x8f5b34, p: [0, 0.96, 0], ao: 0.65 },
        { g: box(0.56, 0.56, 0.08), c: 0xffa62b, c2: 0xffd55a, p: [0, 1.72, 0.05], r: [0, 0, Math.PI / 4] },
        { g: box(0.32, 0.32, 0.1), c: 0x1d2b4f, p: [0, 1.72, 0.06], r: [0, 0, Math.PI / 4] },
        { g: dome(0.18, 7, 3), c: SNOW, p: [0, 1.98, 0], s: [1, 0.65, 1] }
      ]);
      const markerInst = new THREE.InstancedMesh(markerGeo, imat, MK_N * 2);
      markerInst.frustumCulled = false;
      ctx.add(markerInst);

      const bankGeo = bake(THREE, [
        { g: dome(1.0, 10, 4), c: SHADE, c2: SNOW, p: [0, -0.04, 0], s: [2.1, 0.65, 3.6], ao: 0.88 },
        { g: dome(0.75, 8, 4), c: SHADE, c2: SNOW, p: [0.55, -0.04, 1.2], s: [1.4, 0.48, 2.1], ao: 0.88 }
      ]);
      const bankInst = new THREE.InstancedMesh(bankGeo, imat, MK_N * 2);
      bankInst.frustumCulled = false;
      ctx.add(bankInst);

      let edgeOff = 0;
      const edgeMx = new THREE.Matrix4(), bankMx = new THREE.Matrix4(), bankQ = new THREE.Quaternion(), bankE = new THREE.Euler(), bankP = new THREE.Vector3(), bankS = new THREE.Vector3();
      const edgeHideM = new THREE.Matrix4().makeTranslation(0, -9999, 0);
      function stepEdge(dz) {
        edgeOff = (edgeOff + dz) % MK_SEG;
        const e = edgeMx.elements;
        const cabOpen = typeof cabinGrp !== "undefined" && cabinGrp.visible;
        const cabZ = cabOpen ? cabinGrp.position.z : -9999;
        const cabSideIdx = typeof stopSide !== "undefined" && stopSide > 0 ? 1 : 0;
        for (let i = 0; i < MK_N; i++) {
          const z = CL_KILL - (i + 1) * MK_SEG + edgeOff, y = h(z), sh = (y - h(z - MK_SEG)) / MK_SEG;
          for (let sd = 0; sd < 2; sd++) {
            const clearDoor = cabOpen && sd === cabSideIdx && Math.abs(z - cabZ) < 8.5;
            if (clearDoor) {
              markerInst.setMatrixAt(i * 2 + sd, edgeHideM);
              bankInst.setMatrixAt(i * 2 + sd, edgeHideM);
              continue;
            }
            const x = sd ? MK_X : -MK_X;
            edgeMx.identity(); e[9] = sh; e[12] = x; e[13] = y; e[14] = z;
            markerInst.setMatrixAt(i * 2 + sd, edgeMx);
            bankP.set(sd ? 13.4 : -13.4, y, z + MK_SEG * 0.4);
            bankQ.setFromEuler(bankE.set(-SLOPE, sd ? -0.15 : 0.15, 0));
            bankS.set(1.0, 0.95 + (i % 2) * 0.2, 1.05);
            bankMx.compose(bankP, bankQ, bankS);
            bankInst.setMatrixAt(i * 2 + sd, bankMx);
          }
        }
        markerInst.instanceMatrix.needsUpdate = true;
        bankInst.instanceMatrix.needsUpdate = true;
      }

      /* ----- 5. Plowable Soft Snowdrifts, Cocoa Parcels & Golden Boost Pads (3 InstancedMeshes = 3 draw calls) ----- */
      // Soft Snowdrifts: multi-lobe tapered powder drifts with a snowy twig detail
      const DR_N = 6;
      const trailDriftGeo = bake(THREE, [
        { g: dome(1.0, 12, 5), c: SHADE, c2: 0xf7fbff, p: [0, -0.04, 0], s: [1.65, 0.62, 1.15], ao: 0.88 },
        { g: dome(0.85, 10, 4), c: SHADE, c2: 0xf9fcff, p: [-0.75, -0.04, 0.2], s: [1.1, 0.45, 0.88], ao: 0.88 },
        { g: dome(0.8, 10, 4), c: SHADE, c2: 0xf9fcff, p: [0.72, -0.04, -0.15], s: [1.05, 0.42, 0.84], ao: 0.88 },
        { g: cyl(0.03, 0.04, 0.55, 5), c: BARK, p: [0.4, 0.42, 0.1], r: [0.2, 0, -0.45] }
      ]);
      const driftInst = new THREE.InstancedMesh(trailDriftGeo, imat, DR_N);
      driftInst.frustumCulled = false;
      ctx.add(driftInst);
      const drifts = [];
      for (let i = 0; i < DR_N; i++) drifts.push({ on: false, hit: false, x: 0, z: 0, s: 1, squash: 0 });

      // Floating Cocoa Parcels: warm cream box, berry-red ribbon cross, golden bow + mini cocoa emblem
      const PC_N = 8;
      const parcelGeo = bake(THREE, [
        { g: box(0.88, 0.66, 0.88), c: 0xf5dfb8, c2: 0xfff4df, p: [0, 0.33, 0], ao: 0.82 },
        { g: box(0.92, 0.16, 0.92), c: 0xd93a48, c2: 0xf25c69, p: [0, 0.6, 0] },
        { g: box(0.91, 0.68, 0.18), c: 0xd93a48, p: [0, 0.34, 0] },
        { g: box(0.18, 0.68, 0.91), c: 0xd93a48, p: [0, 0.34, 0] },
        { g: cyl(0.16, 0.14, 0.24, 10), c: 0x6b3a22, p: [0, 0.8, 0] },
        { g: ball(0.15, 7, 5), c: 0xfff8f0, p: [0, 0.94, 0], s: [1, 0.65, 1] },
        { g: new THREE.TorusGeometry(0.15, 0.045, 5, 10), c: 0xffcf4a, p: [-0.14, 0.72, 0], r: [0.3, 0, 0.5] },
        { g: new THREE.TorusGeometry(0.15, 0.045, 5, 10), c: 0xffcf4a, p: [0.14, 0.72, 0], r: [0.3, 0, -0.5] }
      ]);
      const parcelInst = new THREE.InstancedMesh(parcelGeo, imat, PC_N);
      parcelInst.frustumCulled = false;
      ctx.add(parcelInst);
      const parcelsPool = [];
      for (let i = 0; i < PC_N; i++) parcelsPool.push({ on: false, x: 0, z: 0, ph: i * 0.9 });
      const kitParcels = kitOn ? SD.KitGames.mountProp(kitRoot, "prop_giftbox", {
        count: PC_N + 1,
        lod: 0,
        scaleMul: 1.05,
        dynamic: true,
        pal: { main: "#D93A48", hat: "#F56572", accent: "#FFC54D", trim: "#FFF0D8" },
        name: "sd_kit_delivery_parcels"
      }) : null;
      if (kitParcels) {
        kitHandles.push(kitParcels);
        parcelInst.visible = false;
      }

      // Golden Turbo Boost Pads: glowing chevron strip flat on the trail
      const BP_N = 4;
      const boostGeo = bake(THREE, [
        { g: box(2.5, 0.06, 3.6), c: 0x243154, p: [0, 0.03, 0] },
        { g: box(2.3, 0.075, 3.4), c: 0x3a4f82, p: [0, 0.035, 0] },
        // 3 bright golden chevrons pointing toward -z (ahead)
        ...[-0.95, 0, 0.95].flatMap((cz) => [
          { g: box(0.95, 0.09, 0.28), c: 0xffcf4a, c2: 0xfff6b8, p: [-0.36, 0.048, cz], r: [0, -0.58, 0] },
          { g: box(0.95, 0.09, 0.28), c: 0xffcf4a, c2: 0xfff6b8, p: [0.36, 0.048, cz], r: [0, 0.58, 0] }
        ])
      ]);
      const boostInst = new THREE.InstancedMesh(boostGeo, glowBasicMat, BP_N);
      boostInst.frustumCulled = false;
      ctx.add(boostInst);
      const boostPool = [];
      for (let i = 0; i < BP_N; i++) boostPool.push({ on: false, hit: false, x: 0, z: 0 });

      // Flying parcel (arcs from snowmobile to cabin porch on delivery!)
      const flyParcelMesh = new THREE.Mesh(parcelGeo, vmat);
      flyParcelMesh.visible = false;
      flyParcelMesh.scale.setScalar(0.82);
      ctx.add(flyParcelMesh);
      const flyParcel = { active: false, t: 0, dur: 0.72, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };

      /* ----- 6. Cozy Delivery Cabin Stop Group (reused across all 5 stops, ~5 draw calls) ----- */
      const cabinGrp = new THREE.Group();
      cabinGrp.visible = false;
      ctx.add(cabinGrp);

      // Cabin static timber shell + porch + snow roof + stone chimney + wreath + snowdrifts
      const cabinParts = [], cabinLights = [];
      {
        const W = 7.4, Hh = 3.5, D = 4.6, F = D / 2, RH = 2.5;
        const lightCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff];
        // stone foundation + snow skirt
        cabinParts.push({ g: box(W + 0.4, 0.46, D + 0.4), c: 0x626e84, c2: 0x8995ab, p: [0, 0.23, 0], ao: 0.7 });
        cabinParts.push({ g: dome(4.8, 12, 4), c: SHADE, c2: SNOW, p: [0, -0.05, 0.2], s: [1.1, 0.14, 0.85], ao: 0.85 });
        // warm log cabin body + gable
        cabinParts.push({ g: box(W, Hh, D), c: 0x804d28, c2: 0xaa6e3e, p: [0, Hh / 2 + 0.2, 0], ao: 0.78 });
        for (let y = 0.75; y < Hh + 0.1; y += 0.52) {
          cabinParts.push({ g: box(W + 0.1, 0.06, D + 0.1), c: 0x61391e, p: [0, y, 0] });
        }
        const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
        cabinParts.push({ g: new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: 0x995e33, c2: 0xb87b48, p: [0, Hh + 0.2, -F] });
        // steep roof + thick snow blanket + string lights
        const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), rLen = Math.hypot(RH, W / 2) + 0.85;
        [-1, 1].forEach((s) => {
          const at = (d, n, z) => [s * (d * ca + n * sa), Hh + 0.2 + RH - d * sa + n * ca, z];
          cabinParts.push({ g: box(rLen, 0.22, D + 1.1), c: 0x4b2f2f, c2: 0x6b453f, p: at(rLen / 2 - 0.08, 0.12, 0), r: [0, 0, -s * ang] });
          cabinParts.push({ g: box(rLen + 0.1, 0.34, D + 1.25), c: SHADE, c2: 0xffffff, p: at(rLen / 2 - 0.1, 0.38, 0), r: [0, 0, -s * ang] });
          for (let i = 0; i < 5; i++) {
            const q = at(0.5 + i * (rLen - 1.0) / 4, -0.12, F + 0.45);
            cabinLights.push({ g: new THREE.OctahedronGeometry(0.11, 0), c: lightCols[(i + (s > 0 ? 1 : 0)) % 4], p: [q[0], q[1] - 0.08, q[2]] });
          }
        });
        cabinParts.push({ g: cyl(0.32, 0.32, D + 1.25, 8), c: SNOW, p: [0, Hh + 0.2 + RH + 0.4, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.8, 1] });
        // stone chimney
        cabinParts.push({ g: box(1.05, 3.6, 1.05), c: 0x636f86, c2: 0x95a1b8, p: [-2.4, 4.9, -0.8], ao: 0.75 });
        cabinParts.push({ g: box(1.26, 0.22, 1.26), c: 0x5c687f, p: [-2.4, 6.75, -0.8] });
        cabinParts.push({ g: dome(0.58, 8, 3), c: SNOW, p: [-2.4, 6.84, -0.8], s: [1, 0.45, 1] });
        // front porch deck, posts, canopy, steps
        cabinParts.push({ g: box(5.4, 0.34, 1.85), c: 0x6b4022, c2: 0x9c673a, p: [0, 0.17, F + 0.9], ao: 0.72 });
        cabinParts.push({ g: box(2.8, 0.18, 0.55), c: 0x7d4e2a, p: [0, 0.09, F + 2.05] });
        [-2.35, -1.0, 1.0, 2.35].forEach((px) => {
          cabinParts.push({ g: cyl(0.12, 0.14, 2.65, 7), c: 0x5c361e, c2: 0x8f5b34, p: [px, 1.62, F + 1.62] });
        });
        cabinParts.push({ g: box(5.8, 0.18, 2.1), c: 0x4b2f2f, p: [0, 3.02, F + 0.95], r: [0.18, 0, 0] });
        cabinParts.push({ g: box(5.9, 0.24, 2.2), c: SHADE, c2: 0xffffff, p: [0, 3.18, F + 0.96], r: [0.18, 0, 0] });
        // door + festive wreath + warm glowing windows
        cabinParts.push({ g: box(1.36, 2.25, 0.14), c: 0x2c6b58, c2: 0x3b8a70, p: [0, 1.45, F + 0.06] });
        cabinParts.push({ g: new THREE.TorusGeometry(0.32, 0.09, 5, 10), c: 0x24644a, c2: 0x3fa56b, p: [0, 1.95, F + 0.18] });
        cabinParts.push({ g: ball(0.08, 5, 4), c: 0xd93a48, p: [0, 1.62, F + 0.25] });
        [-2.25, 2.25].forEach((wx) => {
          cabinParts.push({ g: box(1.5, 1.35, 0.14), c: 0x4b2c18, p: [wx, 2.0, F + 0.05] });
          cabinParts.push({ g: box(1.66, 0.14, 0.34), c: 0x5c361e, p: [wx, 1.28, F + 0.16] });
          cabinParts.push({ g: dome(0.42, 6, 3), c: SNOW, p: [wx, 1.34, F + 0.2], s: [1.9, 0.32, 0.55] });
          cabinLights.push({ g: box(1.26, 1.12, 0.12), c: 0xffb85c, c2: 0xfff3be, p: [wx, 2.0, F + 0.08] });
        });
        // sign backing above porch
        cabinParts.push({ g: box(3.4, 1.42, 0.14), c: 0x54311b, c2: 0x865430, p: [0, 4.1, F + 1.18] });
        cabinParts.push({ g: dome(0.5, 7, 3), c: SNOW, p: [0, 4.8, F + 1.18], s: [3.3, 0.24, 0.32] });
      }
      cabinGrp.add(new THREE.Mesh(bake(THREE, cabinParts), vmat));
      cabinGrp.add(new THREE.Mesh(bake(THREE, cabinLights), glowBasicMat));

      // Helper: build vertex-colored additive glow quads (0 textures, WebGL1-safe)
      function pushGlowQuad(pos, col, a, b, c, d, ca, cb, cc, cd) {
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
        col.push(ca[0], ca[1], ca[2], cc[0], cc[1], cc[2], cd[0], cd[1], cd[2]);
      }

      // Welcoming glowing cabin window warmth halos + porch doorstep spill (1 draw call, 0 textures)
      const cabinWarmthMat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: calm ? 0.30 : 0.34,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      });
      const cabinWarmthGeo = (() => {
        const pos = [], col = [];
        const Z0 = [0, 0, 0], MID = [0.95, 0.56, 0.16], HI = [1.0, 0.84, 0.45], DOOR = [1.0, 0.72, 0.32];
        const addHalo = (cx, cy, cz, rx, ry, mid) => {
          const steps = 10;
          for (let i = 0; i < steps; i++) {
            const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
            pos.push(cx, cy, cz, cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry, cz, cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry, cz);
            col.push(mid[0], mid[1], mid[2], 0, 0, 0, 0, 0, 0);
          }
        };
        // Window hearthlight halos projecting gently beyond frames
        [-2.25, 2.25].forEach((wx) => {
          addHalo(wx, 2.0, 2.48, 1.85, 1.48, HI);
          // Warm amber light spill onto snow / porch deck under each window
          pushGlowQuad(pos, col,
            [wx - 0.72, 0.41, 2.42], [wx + 0.72, 0.41, 2.42],
            [wx + 1.38, 0.41, 4.95], [wx - 1.38, 0.41, 4.95],
            MID, MID, Z0, Z0);
        });
        // Welcoming porch doorstep lantern glow
        pushGlowQuad(pos, col,
          [-0.95, 0.40, 2.44], [0.95, 0.40, 2.44],
          [1.85, 0.40, 5.25], [-1.85, 0.40, 5.25],
          DOOR, DOOR, Z0, Z0);
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.computeBoundingSphere();
        return g;
      })();
      const cabinWarmthMesh = new THREE.Mesh(cabinWarmthGeo, cabinWarmthMat);
      cabinWarmthMesh.renderOrder = 2;
      cabinGrp.add(cabinWarmthMesh);

      // Curling hearth-tinted chimney wisps (replaces S.smoke: 0 extra draw calls, 0 textures, respects both reduceMotion & calmMode)
      const CHIMNEY_N = E.lite ? 8 : 14;
      const chimneyGeo = new THREE.BufferGeometry();
      const chPos = new Float32Array(CHIMNEY_N * 3), chSeed = new Float32Array(CHIMNEY_N);
      for (let i = 0; i < CHIMNEY_N; i++) chSeed[i] = i / CHIMNEY_N + ((i * 7) % 5) * 0.012;
      chimneyGeo.setAttribute("position", new THREE.BufferAttribute(chPos, 3));
      chimneyGeo.setAttribute("aSeed", new THREE.BufferAttribute(chSeed, 1));
      const chimneyUniforms = {
        uPhase: { value: 0 },
        uScale: E.uPointScale || { value: 1000 },
        uSize: { value: 1.05 },
        uRise: { value: 4.8 },
        uWindDir: { value: 1.0 }
      };
      const chimneyMat = new THREE.ShaderMaterial({
        uniforms: chimneyUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: [
          "uniform float uPhase;",
          "uniform float uScale;",
          "uniform float uSize;",
          "uniform float uRise;",
          "uniform float uWindDir;",
          "attribute float aSeed;",
          "varying float vA;",
          "varying float vK;",
          "void main() {",
          "  float k = fract(uPhase + aSeed);",
          "  float sway = sin(k * 6.28318 + aSeed * 18.84) * (0.26 + 0.34 * k) * k;",
          "  float curlZ = cos(k * 4.71239 + aSeed * 25.13) * 0.28 * k;",
          "  vec3 p = vec3(sway + k * k * 1.75 * uWindDir, k * uRise, curlZ) * uSize;",
          "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = min(84.0, (0.48 + k * 1.85) * uSize * uScale / max(0.1, -mv.z));",
          "  vA = smoothstep(0.0, 0.12, k) * (1.0 - k) * (1.0 - k) * 0.78;",
          "  vK = k;",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying float vA;",
          "varying float vK;",
          "void main() {",
          "  vec2 d = gl_PointCoord - 0.5;",
          "  float r = length(d) * 2.0;",
          "  float mask = (1.0 - smoothstep(0.42, 1.0, r)) * vA;",
          "  if (mask < 0.01) discard;",
          "  vec3 warmCol = mix(vec3(1.0, 0.90, 0.74), vec3(0.84, 0.90, 0.98), smoothstep(0.0, 0.38, vK));",
          "  vec3 col = mix(warmCol, vec3(1.0, 0.99, 0.98), 1.0 - smoothstep(-0.45, 0.35, d.y));",
          "  gl_FragColor = vec4(col, mask);",
          "}"
        ].join("\n")
      });
      const chimneyWisps = new THREE.Points(chimneyGeo, chimneyMat);
      chimneyWisps.position.set(-2.4, 7.0, -0.8);
      chimneyWisps.frustumCulled = false;
      chimneyWisps.renderOrder = 4;
      cabinGrp.add(chimneyWisps);

      const cabinSignTex = E.canvasTex(512, 192, (g) => drawCabinSign(g, 1, CABIN_NAMES[0]));
      cabinSignTex.anisotropy = ANISO;
      const cabinSignMat = new THREE.MeshBasicMaterial({ map: cabinSignTex, transparent: true, alphaTest: 0.05 });
      const cabinSignMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), cabinSignMat);
      cabinSignMesh.position.set(0, 4.1, 2.3 + 1.265);
      cabinGrp.add(cabinSignMesh);

      // Friendly neighbor waiting on/beside the cabin porch (lod: 2 = 1 draw call!)
      let neighbor = null;
      try {
        if (SD.Kid && SD.Kid.randomLook) {
          neighbor = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: cabinGrp, lod: 2 });
          neighbor.place(1.45, 3.25, 0.25);
          neighbor.root.position.y = 0.34;
        }
      } catch (e) { neighbor = null; }

      /* ----- 7. Color-Coded Answer Mailbox / Porch Gates (4 reusable gates) ----- */
      const laneTex = E.canvasTex(32, 128, (g) => {
        const id = g.createImageData(32, 128);
        for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
          const u = Math.abs(x - 15.5) / 15.5, j = (y * 32 + x) * 4;
          id.data[j] = id.data[j + 1] = id.data[j + 2] = 255;
          id.data[j + 3] = 255 * (1 - y / 127) * Math.min(1, (1 - u) * 3);
        }
        g.putImageData(id, 0, 0);
      });
      const laneGeo = new THREE.PlaneGeometry(2.1, 16, 1, 1);
      laneGeo.rotateX(-Math.PI / 2);
      laneGeo.translate(0, 0, 8.4);
      {
        const pa = laneGeo.attributes.position;
        for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getZ(i) * K + 0.035);
        laneGeo.computeBoundingSphere();
      }

      const gates = LANE_COL.map((c, lane) => {
        const l = [];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 6; i++) {
            l.push({ g: cyl(0.15, 0.15, 0.58, 8), c: i % 2 ? 0xffffff : c, p: [s * GATE_HW, 0.29 + i * 0.58, 0] });
          }
          l.push({ g: ball(0.24, 8, 6), c: 0xffd166, p: [s * GATE_HW, 3.74, 0] });
          l.push({ g: dome(0.65, 8, 3), c: SNOW, p: [s * GATE_HW, -0.04, 0], s: [0.95, 0.55, 0.95], ao: 0.85 });
        });
        // Cute colorful delivery mailbox attached on the right gate post!
        const mx = GATE_HW + 0.48;
        l.push({ g: cyl(0.07, 0.08, 1.35, 6), c: BARK, p: [mx, 0.68, 0.1] });
        l.push({ g: box(0.56, 0.44, 0.82), c, p: [mx, 1.48, 0.1], ao: 0.82 });
        l.push({ g: cyl(0.28, 0.28, 0.82, 8), c, p: [mx, 1.7, 0.1], r: [Math.PI / 2, 0, 0] });
        l.push({ g: box(0.52, 0.12, 0.78), c: 0xffffff, p: [mx, 1.96, 0.1] });
        l.push({ g: box(0.05, 0.34, 0.08), c: 0xffd166, p: [mx + 0.31, 1.72, 0.22], r: [0.25, 0, 0] });
        // Header sign backing (in front of posts so posts never cover answer text)
        l.push({ g: box(GATE_HW * 2 + 0.68, 2.38, 0.26), c, p: [0, SIGN_Y, 0.06], ao: 0.85 });

        const grp = new THREE.Group();
        grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), vmat));

        const tex = E.canvasTex(512, 256, (g) => drawMailboxBoard(g, "", lane, 0));
        tex.anisotropy = ANISO;
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.24, 2.12), new THREE.MeshBasicMaterial({ map: tex }));
        sign.position.set(0, SIGN_Y, 0.205);
        grp.add(sign);

        const laneMat = new THREE.MeshBasicMaterial({
          map: laneTex, color: c, transparent: true, opacity: 0.68,
          depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
        });
        const laneStrip = new THREE.Mesh(laneGeo, laneMat);
        grp.add(laneStrip);
        ctx.add(grp);

        return { grp, tex, laneMat, x: 0, z: 0, sc: 1, pulse: 0, aim: 0, text: "", green: false, fly: -1, fx: 0, fz: 0 };
      });

      /* ----- 8. Grand Finish Arch (1 draw call + 1 sign mesh) ----- */
      const finish = (() => {
        const l = [], RB = [0xe84855, 0xffd166, 0x3dbb63, 0x3a8ee6, 0x9b5de5, 0xff9f1c];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 10; i++) l.push({ g: cyl(0.28, 0.28, 0.7, 9), c: i % 2 ? 0x1d2b4f : 0xffffff, p: [s * 9.5, 0.35 + i * 0.7, 0] });
          l.push({ g: ball(0.4, 9, 6), c: 0xffd166, p: [s * 9.5, 7.25, 0] });
          l.push({ g: dome(1.1, 9, 4), c: SNOW, p: [s * 9.5, -0.08, 0], s: [1, 0.55, 1], ao: 0.85 });
        });
        l.push({ g: box(18.4, 2.75, 0.22), c: 0xb9473b, p: [0, 6.0, -0.05], ao: 0.85 });
        l.push({ g: box(18.8, 0.06, 0.06), c: BARK, p: [0, 4.5, 0] });
        for (let i = 0; i < 20; i++) {
          l.push({ g: cone(0.3, 0.7, 3), c: RB[i % 6], p: [-8.6 + i * 0.9, 4.1 - Math.sin(i / 19 * Math.PI) * 0.3, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.25] });
        }
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), vmat));
        const ftex = E.canvasTex(512, 96, drawFinishBanner); ftex.anisotropy = ANISO;
        const fmat = new THREE.MeshBasicMaterial({ map: ftex }), fgeo = new THREE.PlaneGeometry(17.6, 2.48);
        const front = new THREE.Mesh(fgeo, fmat); front.position.set(0, 6.0, 0.08); grp.add(front);
        const back = new THREE.Mesh(fgeo, fmat); back.position.set(0, 6.0, -0.18); back.rotation.y = Math.PI; grp.add(back);
        ctx.add(grp);
        return { grp, z: 0, on: false };
      })();

      /* ----- 9. Rider Rig + Kid on Snowmobile ----- */
      const rig = new THREE.Group();
      rig.rotation.order = "YXZ";
      ctx.add(rig);

      let mounted = true;
      let lean = 0, look = 0, fwd = 0;
      const riderTilt = kid.rideTilt = { fwd: 0, side: 0 };   // the ride pose adds this and keeps both hands on the handlebars
      function snowmobilePose(k) {
        if (k.head && k.head.rotation) k.head.rotation.y = look;
        riderTilt.fwd = fwd * 0.18; riderTilt.side = lean * 0.55;
      }

      let kitSnowmobileRide = null;
      if (typeof kid.setRide === "function") {
        try { kid.setRide("snowmobile", { paint: paintId }); } catch (e) { console.error(e); }
      } else if (kitOn) {
        kitSnowmobileRide = SD.KitGames.mountRide("snowmobile", { paint: paintId, lod: 0 });
        if (kitSnowmobileRide && kitSnowmobileRide.root && kitSnowmobileRide.root[0]) rig.add(kitSnowmobileRide.root[0]);
      }
      rig.add(kid.root);
      kid.place(0, 0, 0);
      kid.root.position.y = 0;
      kid.poseHook = snowmobilePose;
      kid.update(0);

      // Warm cozy snowmobile headlight beam accent (mounted on rig, 1 draw call, 0 textures, WebGL1-safe)
      const headlightMat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: calm ? 0.18 : 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      const headlightGeo = (() => {
        const pos = [], col = [];
        const Z0 = [0, 0, 0], HOT = [1.0, 0.90, 0.62], MID = [0.98, 0.76, 0.36], SOFT = [0.85, 0.58, 0.22];
        // Split center-bright ground beam fan from headlight nose (0, 0.475, 1.54) ahead onto snow
        const zs = [1.58, 4.8, 8.6, 12.6];
        const ys = [0.28, 0.14, 0.08, 0.06];
        const hw = [0.24, 1.05, 2.05, 3.05];
        const cc = [HOT, MID, SOFT, Z0];
        const ec = [Z0, Z0, Z0, Z0];
        for (let i = 0; i < zs.length - 1; i++) {
          const z0 = zs[i], z1 = zs[i + 1], y0 = ys[i], y1 = ys[i + 1], w0 = hw[i], w1 = hw[i + 1];
          // Left half fan
          pushGlowQuad(pos, col, [-w0, y0, z0], [0, y0, z0], [0, y1, z1], [-w1, y1, z1], ec[i], cc[i], cc[i + 1], ec[i + 1]);
          // Right half fan
          pushGlowQuad(pos, col, [0, y0, z0], [w0, y0, z0], [w1, y1, z1], [0, y1, z1], cc[i], ec[i], ec[i + 1], cc[i + 1]);
        }
        // Subtle volumetric warm nose flare right off the headlamp lens
        pushGlowQuad(pos, col, [-0.34, 0.49, 1.57], [0, 0.49, 1.57], [0, 0.40, 3.4], [-0.95, 0.40, 3.4], Z0, HOT, Z0, Z0);
        pushGlowQuad(pos, col, [0, 0.49, 1.57], [0.34, 0.49, 1.57], [0.95, 0.40, 3.4], [0, 0.40, 3.4], HOT, Z0, Z0, Z0);
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.computeBoundingSphere();
        return g;
      })();
      const headlightMesh = new THREE.Mesh(headlightGeo, headlightMat);
      headlightMesh.renderOrder = 3;
      rig.add(headlightMesh);

      /* ----- 10. Snowmobile Tread + Dual Ski Ribbon Trail (1 draw call) ----- */
      const TR_N = 54, TR_SEG = 0.52;
      const trX = new Float32Array(TR_N), trZ = new Float32Array(TR_N);
      const trGeo = new THREE.BufferGeometry();
      const trPos = new Float32Array(TR_N * 6 * 3), trCol = new Float32Array(TR_N * 6 * 3), trNor = new Float32Array(TR_N * 6 * 3);
      {
        const idx = [];
        for (let r = 0; r < 3; r++) {
          for (let i = 0; i < TR_N - 1; i++) {
            const a = (r * TR_N + i) * 2;
            idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          }
        }
        for (let i = 0; i < TR_N * 6; i++) { trNor[i * 3 + 1] = COS; trNor[i * 3 + 2] = Math.sin(SLOPE); }
        trGeo.setIndex(idx);
      }
      trGeo.setAttribute("position", new THREE.BufferAttribute(trPos, 3));
      trGeo.setAttribute("color", new THREE.BufferAttribute(trCol, 3));
      trGeo.setAttribute("normal", new THREE.BufferAttribute(trNor, 3));
      const trailRibbon = new THREE.Mesh(
        trGeo,
        E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { rim: 0 })
      );
      trailRibbon.frustumCulled = false;
      ctx.add(trailRibbon);
      function resetTrail() { for (let i = 0; i < TR_N; i++) { trX[i] = 0; trZ[i] = PZ + 0.2 + i * TR_SEG; } }
      resetTrail();
      const TRC0 = new THREE.Color(0x88a9d6), TRC1 = new THREE.Color(0xf2f7fd);
      const TR_OFFS = [-0.68, 0, 0.68], TR_WIDS = [0.09, 0.28, 0.09];
      function stepTrail(dz, x) {
        for (let i = 1; i < TR_N; i++) trZ[i] += dz;
        trX[0] = x; trZ[0] = PZ + 0.2;
        if (trZ[1] - trZ[0] > TR_SEG) {
          for (let i = TR_N - 1; i > 0; i--) { trX[i] = trX[i - 1]; trZ[i] = trZ[i - 1]; }
          trZ[1] = trZ[0] + 0.001;
        }
        for (let r = 0; r < 3; r++) {
          const ox = TR_OFFS[r], bw = TR_WIDS[r];
          for (let i = 0; i < TR_N; i++) {
            const j = ((r * TR_N + i) * 2) * 3, y = h(trZ[i]) + 0.025, age = i / TR_N, k = 0.1 + 0.65 * age, w = bw * Math.sqrt(1 - age);
            trPos[j] = trX[i] + ox - w; trPos[j + 1] = y; trPos[j + 2] = trZ[i];
            trPos[j + 3] = trX[i] + ox + w; trPos[j + 4] = y; trPos[j + 5] = trZ[i];
            const cr = TRC0.r + (TRC1.r - TRC0.r) * k, cg = TRC0.g + (TRC1.g - TRC0.g) * k, cb = TRC0.b + (TRC1.b - TRC0.b) * k;
            trCol[j] = trCol[j + 3] = cr; trCol[j + 1] = trCol[j + 4] = cg; trCol[j + 2] = trCol[j + 5] = cb;
          }
        }
        trGeo.attributes.position.needsUpdate = true;
        trGeo.attributes.color.needsUpdate = true;
      }

      /* ----- 11. Particles, Speed Streaks & Screen Flash (5 draw calls) ----- */
      const dotTex = E.canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.45, "rgba(250,253,255,.9)"); r.addColorStop(1, "rgba(235,245,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      });
      const starTex = E.canvasTex(64, 64, (g) => {
        g.translate(32, 32); g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(160,90,0,.55)"; g.lineWidth = 3;
        g.beginPath();
        for (let i = 0; i < 8; i++) { const r = i % 2 ? 9 : 29, a = i * Math.PI / 4; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
        g.closePath(); g.stroke(); g.fill();
      });
      function makePts(n, tex, size, colors) {
        const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        let col = null;
        if (colors) { col = new Float32Array(n * 3).fill(1); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, transparent: true, depthWrite: false, vertexColors: !!colors, alphaTest: 0.03 }));
        pts.frustumCulled = false; ctx.add(pts);
        return { pts, geo, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), n, i: 0 };
      }
      const spray = makePts(220, dotTex, 0.6, false); spray.pts.material.color.setHex(0xe2eefc);
      const puff = makePts(90, dotTex, 1.15, false); puff.pts.material.color.setHex(0xf2f7ff);
      const spark = makePts(200, starTex, 0.65, true);

      // Twin snowmobile ski-track powder roostertails (pooled, zero per-frame allocations, reuses dotTex)
      const ROOSTER_N = E.lite ? 96 : 168;
      const roosterGeo = new THREE.BufferGeometry();
      const roosterPos = new Float32Array(ROOSTER_N * 3), roosterCol = new Float32Array(ROOSTER_N * 3).fill(1);
      for (let i = 0; i < ROOSTER_N; i++) roosterPos[i * 3 + 1] = -9999;
      roosterGeo.setAttribute("position", new THREE.BufferAttribute(roosterPos, 3));
      roosterGeo.setAttribute("color", new THREE.BufferAttribute(roosterCol, 3));
      const roosterMat = new THREE.PointsMaterial({ size: 0.82, map: dotTex, transparent: true, opacity: 0.92, depthWrite: false, vertexColors: true, alphaTest: 0.03 });
      const roosterPts = new THREE.Points(roosterGeo, roosterMat);
      roosterPts.frustumCulled = false;
      ctx.add(roosterPts);
      const rooster = {
        pts: roosterPts, geo: roosterGeo, mat: roosterMat, pos: roosterPos, col: roosterCol,
        vel: new Float32Array(ROOSTER_N * 3), life: new Float32Array(ROOSTER_N), maxLife: new Float32Array(ROOSTER_N),
        boostTint: new Uint8Array(ROOSTER_N), n: ROOSTER_N, i: 0
      };
      function emitRooster(x, y, z, vx0, vy0, vz0, life, warm) {
        const i = rooster.i; rooster.i = (i + 1) % rooster.n;
        const j = i * 3;
        rooster.pos[j] = x; rooster.pos[j + 1] = y; rooster.pos[j + 2] = z;
        rooster.vel[j] = vx0; rooster.vel[j + 1] = vy0; rooster.vel[j + 2] = vz0;
        rooster.life[i] = life; rooster.maxLife[i] = life; rooster.boostTint[i] = warm ? 1 : 0;
        rooster.col[j] = warm ? 1.0 : 0.98;
        rooster.col[j + 1] = warm ? 0.93 : 0.99;
        rooster.col[j + 2] = warm ? 0.72 : 1.0;
      }
      function emitRoosterPair(cx, baseY, cz, steerVx, speed, isBoost, burstScale) {
        const sc = burstScale == null ? 1 : burstScale;
        const damp = calm ? 0.52 : 1.0;
        for (let k = 0; k < 2; k++) {
          const s = k === 0 ? -1 : 1;
          const isOuter = Math.abs(steerVx) > 1.2 && ((steerVx > 0 && s < 0) || (steerVx < 0 && s > 0));
          const carve = isOuter ? U.clamp(Math.abs(steerVx) / 10, 0, 1.35) : U.clamp(Math.abs(steerVx) / 22, 0, 0.45);
          const ox = s * (0.68 + U.rand(-0.08, 0.08));
          const fanX = s * (U.rand(0.95, 2.35) + carve * 2.5) * sc * damp;
          const fanY = (U.rand(1.9, 3.85) + speed * 0.055 + carve * 1.45 + (isBoost ? 0.9 : 0)) * sc * damp;
          const fanZ = U.rand(0.75, 2.4) * sc;
          const life = U.rand(0.28, 0.52) * (isOuter ? 1.15 : 0.95);
          emitRooster(cx + ox, baseY, cz + U.rand(0.35, 1.0), fanX, fanY, fanZ, life, isBoost && (rooster.i % 3 === 0));
        }
      }
      function stepRooster(dt, grav, scroll, drag) {
        const p = rooster.pos, v0 = rooster.vel, L = rooster.life, ML = rooster.maxLife, c = rooster.col, bt = rooster.boostTint;
        const dk = Math.exp(-dt * drag);
        for (let i = 0; i < rooster.n; i++) {
          if (L[i] <= 0) continue;
          L[i] -= dt;
          const j = i * 3;
          v0[j + 1] -= grav * dt; v0[j] *= dk; v0[j + 1] *= dk; v0[j + 2] *= dk;
          p[j] += v0[j] * dt; p[j + 1] += (v0[j + 1] + scroll * K) * dt; p[j + 2] += (v0[j + 2] + scroll) * dt;
          if (L[i] <= 0 || p[j + 2] > PZ + 5.2 || p[j + 1] < h(p[j + 2]) - 0.1) { L[i] = 0; p[j + 1] = -9999; continue; }
          const age = 1 - L[i] / (ML[i] || 0.4);
          if (bt[i]) { c[j] = 1.0; c[j + 1] = 0.92 - age * 0.22; c[j + 2] = 0.70 - age * 0.30; }
          else { c[j] = 0.99 - age * 0.26; c[j + 1] = 1.0 - age * 0.14; c[j + 2] = 1.0 - age * 0.02; }
        }
        rooster.geo.attributes.position.needsUpdate = true;
        rooster.geo.attributes.color.needsUpdate = true;
      }

      // Warm porch arrival glow (1 draw call only when visible for ~1s on parcel delivery, reuses dotTex)
      const arrivalGlowGeo = new THREE.PlaneGeometry(1, 1);
      const arrivalGlowMat = new THREE.MeshBasicMaterial({
        map: dotTex, color: 0xffd27a, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      const arrivalGlow = new THREE.Mesh(arrivalGlowGeo, arrivalGlowMat);
      arrivalGlow.visible = false;
      arrivalGlow.renderOrder = 5;
      ctx.add(arrivalGlow);
      const arrivalFx = { active: false, t: 0, dur: 1.05, x: 0, yOff: 1.35, zOff: 2.65 };

      function emit(Pt, x, y, z, vx, vy, vz, life, r, g, b) {
        const i = Pt.i; Pt.i = (i + 1) % Pt.n;
        Pt.pos[i * 3] = x; Pt.pos[i * 3 + 1] = y; Pt.pos[i * 3 + 2] = z;
        Pt.vel[i * 3] = vx; Pt.vel[i * 3 + 1] = vy; Pt.vel[i * 3 + 2] = vz;
        Pt.life[i] = life;
        if (Pt.col) { Pt.col[i * 3] = r; Pt.col[i * 3 + 1] = g; Pt.col[i * 3 + 2] = b; }
      }
      function stepPts(Pt, dt, grav, scroll, drag) {
        const p = Pt.pos, v = Pt.vel, L = Pt.life, dk = Math.exp(-dt * drag);
        for (let i = 0; i < Pt.n; i++) {
          if (L[i] <= 0) continue;
          L[i] -= dt;
          const j = i * 3;
          v[j + 1] -= grav * dt; v[j] *= dk; v[j + 1] *= dk; v[j + 2] *= dk;
          p[j] += v[j] * dt; p[j + 1] += (v[j + 1] + scroll * K) * dt; p[j + 2] += (v[j + 2] + scroll) * dt;
          if (L[i] <= 0 || p[j + 2] > PZ + 4.2 || (grav > 6 && p[j + 1] < h(p[j + 2]))) { L[i] = 0; p[j + 1] = -9999; }
        }
        Pt.geo.attributes.position.needsUpdate = true;
        if (Pt.col) Pt.geo.attributes.color.needsUpdate = true;
      }
      const SPARK_C = [[1, 0.82, 0.2], [1, 0.52, 0.35], [0.4, 0.9, 1], [1, 1, 1], [0.55, 1, 0.55]];
      function sparkBurst(x, y, z, n, spd) {
        for (let i = 0; i < n; i++) {
          const c = SPARK_C[i % 5], a = Math.random() * 6.283, u = U.rand(-0.5, 1);
          emit(spark, x, y, z, Math.cos(a) * spd * U.rand(0.4, 1), (u + 0.7) * spd * 0.8, Math.sin(a) * spd * U.rand(0.4, 1), U.rand(0.55, 1.05), c[0], c[1], c[2]);
        }
      }
      function puffBurst(x, y, z, n, spd) {
        for (let i = 0; i < n; i++) {
          emit(puff, x + U.rand(-0.7, 0.7), y + U.rand(0, 0.55), z + U.rand(-0.6, 0.6), U.rand(-spd, spd), U.rand(0.6, 1.7) * spd, U.rand(-spd * 0.6, spd), U.rand(0.45, 0.85));
        }
      }

      // Camera-space speed streaks (1 draw call)
      const ST_N = 20, ST_LEN = 3.4, ST_W = 0.075;
      const stGeo = new THREE.BufferGeometry(), stPos = new Float32Array(ST_N * 4 * 3);
      { const idx = [], uv = new Float32Array(ST_N * 8); for (let i = 0; i < ST_N; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); } stGeo.setIndex(idx); stGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }
      stGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3));
      const stTex = E.canvasTex(16, 64, (g) => {
        const id = g.createImageData(16, 64);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 16; x++) {
          const u = Math.abs(x - 7.5) / 7.5, a = Math.sin(y / 63 * Math.PI) * (1 - u * u), w = 1 - u, j = (y * 16 + x) * 4;
          id.data[j] = 255; id.data[j + 1] = 232 + 23 * w; id.data[j + 2] = 150 + 105 * w; id.data[j + 3] = 255 * a;
        }
        g.putImageData(id, 0, 0);
      });
      const stMat = new THREE.MeshBasicMaterial({ map: stTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide });
      const streaks = new THREE.Mesh(stGeo, stMat); streaks.frustumCulled = false; streaks.visible = false; streaks.renderOrder = 6; ctx.add(streaks);
      const stD = new Float32Array(ST_N), stX = new Float32Array(ST_N), stY = new Float32Array(ST_N), stA = new Float32Array(ST_N);
      function spawnStreak(i, d) {
        const a = -0.35 * Math.PI + Math.random() * 1.7 * Math.PI, R = U.rand(4.2, 6.2);
        stA[i] = a; stX[i] = Math.cos(a) * R * 1.55; stY[i] = Math.sin(a) * R; stD[i] = d;
      }
      for (let i = 0; i < ST_N; i++) spawnStreak(i, U.rand(3, 20));
      function stepStreaks(dt, amt, speed) {
        stMat.opacity = Math.min(1, amt); streaks.visible = amt > 0.02;
        if (!streaks.visible) return;
        streaks.position.copy(E.camera.position); streaks.quaternion.copy(E.camera.quaternion);
        for (let i = 0; i < ST_N; i++) {
          stD[i] -= speed * 1.75 * dt; if (stD[i] < 0.8) spawnStreak(i, U.rand(14, 22));
          const tx = -Math.sin(stA[i]) * ST_W, ty = Math.cos(stA[i]) * ST_W, d0 = -stD[i], d1 = -(stD[i] + ST_LEN), j = i * 12;
          stPos[j] = stX[i] - tx; stPos[j + 1] = stY[i] - ty; stPos[j + 2] = d0;
          stPos[j + 3] = stX[i] + tx; stPos[j + 4] = stY[i] + ty; stPos[j + 5] = d0;
          stPos[j + 6] = stX[i] - tx; stPos[j + 7] = stY[i] - ty; stPos[j + 8] = d1;
          stPos[j + 9] = stX[i] + tx; stPos[j + 10] = stY[i] + ty; stPos[j + 11] = d1;
        }
        stGeo.attributes.position.needsUpdate = true;
      }

      // Screen-edge flash (1 draw call)
      const flTex = E.canvasTex(128, 128, (g) => {
        const r = g.createRadialGradient(64, 64, 18, 64, 64, 90);
        r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.45, "rgba(255,255,255,.3)");
        r.addColorStop(0.8, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,1)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      });
      const flMat = new THREE.MeshBasicMaterial({ map: flTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false });
      const flashM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flMat);
      flashM.frustumCulled = false; flashM.visible = false; flashM.renderOrder = 7; ctx.add(flashM);
      const flDir = new THREE.Vector3();
      let flashA = 0;
      function flash(hex, a) { flMat.color.setHex(hex); flashA = Math.max(flashA, calm ? a * 0.4 : a); }
      function stepFlash(dt) {
        flashA = Math.max(0, flashA - dt * 1.5);
        const a = Math.max(flashA, boostT > 0 && phase === "run" ? 0.24 * Math.min(1, boostT * 2) : 0);
        flashM.visible = a > 0.01;
        if (!flashM.visible) return;
        flMat.opacity = Math.min(0.82, a);
        const d = 1.5, sy = Math.tan(E.camera.fov * Math.PI / 360) * d * 1.4;
        E.camera.getWorldDirection(flDir);
        flashM.position.copy(E.camera.position).addScaledVector(flDir, d);
        flashM.quaternion.copy(E.camera.quaternion);
        flashM.scale.set(sy * E.camera.aspect, sy, 1);
      }

      /* ----- 12. Controls ----- */
      const keys = { l: false, r: false };
      let phase = "intro", rs = "idle";
      let launchRequested = false, touched = false;     // touched = the child has steered or pressed Deliver on this ride
      let picked = -1;                                  // the lane chosen in the workspace: the ride steers there by itself until the child steers
      function requestDeliver() {
        if (phase === "run" && rs === "ask") { launchRequested = true; touched = true; }
      }
      const onKey = (e) => {
        const down = e.type === "keydown", k = e.key;
        if (down && E.paused) { keys.l = keys.r = false; return; }
        if (k === "ArrowLeft" || k === "a" || k === "A") { keys.l = down; e.preventDefault(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { keys.r = down; e.preventDefault(); }
        else if (down && (k === "ArrowUp" || k === "w" || k === "W" || k === " " || k === "Enter")) {
          if (phase === "run" && rs === "ask") { requestDeliver(); e.preventDefault(); }
        }
      };
      const onBlur = () => { keys.l = keys.r = false; };
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKey);
      window.addEventListener("blur", onBlur);

      const gateHits = gates.map((g) => g.grp);
      let drag = null;
      ctx.onPointer((e) => {
        if (phase !== "run") return;
        if (e.type !== "move" || drag) { touched = true; picked = -1; }     // a pointer that only passes over is not steering
        if (e.type === "down") {
          drag = { x: e.x, tx0: tx, moved: 0 };
        } else if (e.type === "move" && drag) {
          drag.moved = Math.max(drag.moved, Math.abs(e.x - drag.x));
          tx = U.clamp(drag.tx0 + (e.x - drag.x) * (2 * XMAX) / (0.55 * window.innerWidth), -XMAX, XMAX);
        } else if (e.type === "up" && drag) {
          if (drag.moved < 10) {
            // Check if player tapped a visible Answer Mailbox Gate directly!
            const hit = (rs === "ask" || rs === "deliver") ? e.hit(gateHits.filter((g) => g.visible)) : null;
            if (hit) {
              let o = hit.object;
              const gi = gates.findIndex((g) => { let p = o; while (p) { if (p === g.grp) return true; p = p.parent; } return false; });
              if (gi >= 0 && gi < nAns) {
                tx = gx[gi];
                if (rs === "ask" && T - askT > 0.75) requestDeliver();
                drag = null;
                return;
              }
            }
            tx = U.clamp(tx + (e.x < window.innerWidth / 2 ? -2.8 : 2.8), -XMAX, XMAX);
          }
          drag = null;
        }
      });

      /* ----- 13. State & HUD ----- */
      const CRUISE = 18.0, BOOST = 28.5, APPROACH = 11.5;
      let T = 0, introStep = 0, runStartT = 0, finT = 0, ended = false;
      let v = 0, sx = 0, tx = 0, vx = 0, hopY = 0, hopV = 0;
      let boostT = 0, turboFuel = 0.5, fovKick = 0, shake = 0;
      let snowOff = 0, trailOff = 0, sprayAcc = 0, boostAcc = 0, confAcc = 0;
      let roosterAcc = 0, parcelSparkAcc = 0, cabinWarmthFlare = 0;
      let prevVx = 0, driftRoll = 0, driftRollV = 0, driftYaw = 0, camBank = 0;
      let squashY = 1, squashV = 0, prevHopY = 0, prevHopV = 0;
      let dist = 0, nextEvt = 20, lastLineX = 99;
      let stopI = 0, nextAskT = 8.5, askT = 0, rowZ = 0, cabinZ = SPAWN_Z, rowT = 0, stopSide = 1, deliverBtnShown = false;
      let q = null, ans = null, nAns = 0, rightLane = 0;
      let choiceSpeech = "", choiceUntil = 0, laterT = -1, laterText = "";
      let lastPassT = 0, holdT = 0, holdG = null, finCut = false;
      let right = 0, streak = 0, bestStreak = 0, parcels = 0, driftsPlowed = 0;

      const gx = [0, 0, 0, 0];
      const camP = [0, 0, 0], camL = [0, 0, 0];
      const cam = { a: Math.PI * 0.88, r: 6.4, h: 1.7, c: 0 };
      const cl = new THREE.Vector3(0, h(PZ) + 1.2, PZ);
      const baseFov = E.camera.fov;
      let fov = baseFov;

      const report = (extra) => {
        if (HOOK) {
          HOOK.state = {
            phase, stop: stopI, rs, right, streak, parcels,
            drifts: driftsPlowed, coins: ctx.earned(), boostT: +Math.max(0, boostT).toFixed(2),
            T: +T.toFixed(1), extra: extra || ""
          };
          if (extra && HOOK.pauseOn === extra) { HOOK.pauseOn = ""; E.paused = true; }
        }
      };

      const chips = () => {
        ctx.chips([
          { id: "stops", icon: "🏠", value: `${stopI}/${TOTAL_STOPS}` },
          { id: "parcels", icon: "☕", value: parcels },
          { id: "turbo", icon: "⚡", value: boostT > 0.1 ? "BOOST!" : `${Math.round(turboFuel * 100)}%` }
        ]);
      };
      chips();

      // Reusable temp objects for instanced transforms (0 per-frame allocations!)
      const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
      const hideM = new THREE.Matrix4().makeTranslation(0, -9999, 0);

      function syncInstanced() {
        for (let i = 0; i < DR_N; i++) {
          const d = drifts[i];
          if (!d.on) { driftInst.setMatrixAt(i, hideM); continue; }
          const sq = d.squash > 0 ? Math.max(0.28, 1 - d.squash * 0.72) : 1;
          tmpP.set(d.x, h(d.z), d.z);
          tmpQ.setFromEuler(tmpE.set(-SLOPE, (i * 0.9) % 3, 0));
          tmpS.set(d.s * (1 + d.squash * 0.35), d.s * sq, d.s * (1 + d.squash * 0.25));
          tmpM.compose(tmpP, tmpQ, tmpS);
          driftInst.setMatrixAt(i, tmpM);
        }
        driftInst.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < PC_N; i++) {
          const p = parcelsPool[i];
          if (!p.on) {
            if (kitParcels) kitParcels.setHidden(i);
            else parcelInst.setMatrixAt(i, hideM);
            continue;
          }
          const py = h(p.z) + 0.9 + Math.sin(T * 3.4 + p.ph) * 0.18;
          const ry = T * 2.1 + p.ph;
          const rz = Math.sin(T * 2.5 + p.ph) * 0.08;
          if (kitParcels) {
            kitParcels.setInstance(i, p.x, py, p.z, ry, 1, 1, 1, 0, rz);
          } else {
            tmpP.set(p.x, py, p.z);
            tmpQ.setFromEuler(tmpE.set(0, ry, rz));
            tmpS.setScalar(1);
            tmpM.compose(tmpP, tmpQ, tmpS);
            parcelInst.setMatrixAt(i, tmpM);
          }
        }
        if (kitParcels) {
          if (flyParcel.active && flyParcelMesh.visible) {
            flyParcelMesh.visible = false;
            kitParcels.setInstance(PC_N, flyParcelMesh.position.x, flyParcelMesh.position.y, flyParcelMesh.position.z, flyParcelMesh.rotation.y, 0.85, 0.85, 0.85, flyParcelMesh.rotation.x, 0);
          } else {
            kitParcels.setHidden(PC_N);
          }
          kitParcels.commit();
        } else {
          parcelInst.instanceMatrix.needsUpdate = true;
        }

        for (let i = 0; i < BP_N; i++) {
          const b = boostPool[i];
          if (!b.on) { boostInst.setMatrixAt(i, hideM); continue; }
          const pulse = 1 + Math.sin(T * 8 + i) * 0.05;
          tmpP.set(b.x, h(b.z) + 0.03, b.z);
          tmpQ.setFromEuler(tmpE.set(-SLOPE, 0, 0));
          tmpS.set(pulse, 1, pulse);
          tmpM.compose(tmpP, tmpQ, tmpS);
          boostInst.setMatrixAt(i, tmpM);
        }
        boostInst.instanceMatrix.needsUpdate = true;
      }

      /* ----- 14. Trail Spawning (Cocoa Parcels, Golden Boost Pads, Soft Snowdrifts) ----- */
      function spawnParcelLine(zStart) {
        let x = U.rand(-6.8, 6.8);
        if (Math.abs(x - lastLineX) < 2.2) x = -x;
        const x2 = Math.random() < 0.5 ? x : U.clamp(x + U.rand(-5.2, 5.2), -6.8, 6.8);
        let n = 0;
        for (let i = 0; i < PC_N && n < 3; i++) {
          if (!parcelsPool[i].on) {
            const p = parcelsPool[i];
            p.on = true; p.x = x + (x2 - x) * n / 2; p.z = (zStart == null ? SPAWN_Z : zStart) - n * 4.0;
            n++;
          }
        }
        lastLineX = x;
        return x;
      }
      function spawnBoostPad(x, z) {
        const b = boostPool.find((o) => !o.on);
        if (!b) return false;
        b.on = true; b.hit = false;
        b.x = x == null ? U.rand(-6.2, 6.2) : x;
        b.z = z == null ? SPAWN_Z : z;
        return true;
      }
      function spawnDrift(x, z) {
        const d = drifts.find((o) => !o.on);
        if (!d) return false;
        d.on = true; d.hit = false; d.squash = 0;
        d.x = x == null ? U.rand(-6.8, 6.8) : x;
        d.z = z == null ? SPAWN_Z : z;
        d.s = U.rand(0.9, 1.25);
        return true;
      }
      function spawnTrailEvent() {
        const r = Math.random();
        if (r < 0.34) {
          const bx = U.rand(-5.8, 5.8);
          if (spawnBoostPad(bx, SPAWN_Z)) {
            // Place a welcoming parcel just ahead of the boost pad
            const p = parcelsPool.find((o) => !o.on);
            if (p) { p.on = true; p.x = bx; p.z = SPAWN_Z - 6.5; }
            return;
          }
        }
        if (r < 0.72) {
          const lx = spawnParcelLine(SPAWN_Z);
          const dx = lx > 0 ? U.rand(-7.2, -1.5) : U.rand(1.5, 7.2);
          spawnDrift(dx, SPAWN_Z - 3);
        } else {
          const dx = U.rand(-6.5, 6.5);
          spawnDrift(dx, SPAWN_Z);
          if (Math.random() < 0.45) {
            const dx2 = dx > 0 ? dx - U.rand(4.5, 7.0) : dx + U.rand(4.5, 7.0);
            spawnDrift(U.clamp(dx2, -7.2, 7.2), SPAWN_Z - 6.5);
          }
        }
      }

      /* ----- 15. Cabin Delivery Stops (5 stops) ----- */
      function clearTrailNear(zMid, span) {
        for (const d of drifts) if (d.on && Math.abs(d.z - zMid) < span) d.on = false;
        for (const b of boostPool) if (b.on && Math.abs(b.z - zMid) < span) b.on = false;
        for (const p of parcelsPool) if (p.on && Math.abs(p.z - zMid) < span) p.on = false;
      }

      function askStop() {
        const nq = ctx.nextQuestion();
        if (nq.card) { askOnCard(nq.q); return; }
        q = nq;
        ans = q.answers.slice();
        if (ans.length > 4) {
          const c = ans.find((a) => a.correct) || ans[0];
          ans = U.shuffle(U.shuffle(ans.filter((a) => a !== c)).slice(0, 3).concat([c]));
        }
        nAns = ans.length;
        rightLane = Math.max(0, ans.findIndex((a) => a.correct));
        askT = T; rs = "ask"; launchRequested = false; deliverBtnShown = false;
        const cName = showCabin();

        // Position color-coded Answer Mailbox Gates across the trail
        const spread = nAns >= 4 ? 5.2 : nAns === 3 ? 7.4 : 9.6;
        const sc = nAns >= 4 ? 0.94 : nAns === 3 ? 1.14 : 1.32;
        for (let i = 0; i < 4; i++) {
          const G = gates[i];
          if (i >= nAns) { G.grp.visible = false; continue; }
          G.x = gx[i] = (i - (nAns - 1) / 2) * spread;
          G.z = rowZ; G.sc = sc; G.pulse = 0; G.aim = 0; G.green = false; G.fly = -1;
          G.text = String(ans[i].text != null && ans[i].text !== "" ? ans[i].text : plain(ans[i].html || "?"));
          drawMailboxBoard(G.tex.sdCanvas.getContext("2d"), G.text, i, 0);
          G.tex.needsUpdate = true;
          G.laneMat.opacity = 0.6;
          G.grp.visible = true;
          G.grp.scale.setScalar(0.01);
          G.grp.position.set(G.x, h(rowZ) - 3, rowZ);
        }

        clearTrailNear(rowZ, 15);
        picked = -1;
        if (SD.Whiteboard) SD.Whiteboard.setPick(q, ans, (i) => { if (rs === "ask" || rs === "deliver") { picked = i; touched = true; requestDeliver(); } });
        say(`Stop ${stopI + 1} (${cName}): ${q.title}`, 0, q.speak || q.title);
        sfx("whoosh");
        report("ask");
      }

      /** The next cabin comes up beside the trail (its sign, its waving neighbor). Returns its name. */
      function showCabin() {
        rowZ = STOP_HOLD_Z; cabinZ = rowZ - 4; rowT = T;
        stopSide = stopI % 2 === 0 ? 1 : -1;
        const cName = CABIN_NAMES[stopI % CABIN_NAMES.length];
        drawCabinSign(cabinSignTex.sdCanvas.getContext("2d"), stopI + 1, cName);
        cabinSignTex.needsUpdate = true;
        cabinGrp.visible = true;
        cabinGrp.position.set(stopSide * 15.2, h(cabinZ), cabinZ);
        cabinGrp.rotation.y = stopSide > 0 ? -0.58 : 0.58;
        if (neighbor) {
          neighbor.place(1.45, 3.25, 0.25); neighbor.root.position.y = 0.34; neighbor.react("wave");
          if (A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) {
            const ng = neighbor.look && neighbor.look.type === "girl" ? "girl" : "boy";
            A.playVoiceClip("npc:delivery_hi_" + U.randi(0, 3), ng, "");
          }
        }
        return cName;
      }

      /** No allowed skill has short answers for the mailboxes: ask on the card (the ride pauses), then deliver. */
      async function askOnCard(cq) {
        rs = "card"; nAns = 0; askT = T;
        for (const G of gates) G.grp.visible = false;
        showCabin();
        clearTrailNear(rowZ, 15);
        const ok = await ctx.askCard(cq);
        nextStop();
        if (ok) deliverRight();
        else {
          deliverWrong();
          say(`Not quite. On to the next cabin!`, 2400 * a11yT, "Not quite. On to the next cabin!");
          report("wrong");
        }
        chips();
      }

      const refreshMailboxes = () => {
        if (!ctx.alive) return;
        for (let i = 0; i < gates.length; i++) {
          const G = gates[i];
          if (G.grp.visible) { drawMailboxBoard(G.tex.sdCanvas.getContext("2d"), G.text, i, G.green ? 1 : 0); G.tex.needsUpdate = true; }
        }
      };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshMailboxes);
      const unsubAccess = SD.Access && SD.Access.onChange ? SD.Access.onChange(refreshMailboxes) : null;

      function launchDelivery() {
        if (rs !== "ask") return;
        rs = "deliver";
        deliverBtnShown = false;
        ctx.actions([]);
        const names = [];
        for (let i = 0; i < nAns; i++) names.push(`${LANE_NAME[i]}: ${gates[i].text}`);
        const st = ctx.settings || {};
        choiceSpeech = st.readChoices === false || q.speakChoices === false ? "" : names.join(". ");
        choiceUntil = T + 2.4 * TS * a11yT;
        report("deliver");
      }

      function setGreen(G, i) {
        if (G.green) return;
        G.green = true;
        drawMailboxBoard(G.tex.sdCanvas.getContext("2d"), G.text, i, 1);
        G.tex.needsUpdate = true;
        G.pulse = 1;
      }

      function nearestLane() {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < nAns; i++) {
          const d = Math.abs(sx - gx[i]);
          if (d < bestD) { bestD = d; best = i; }
        }
        return best;
      }

      /** This stop is answered: count it and send the cocoa parcel flying to the cabin porch. */
      function nextStop() {
        stopI++;
        rs = "after";
        lastPassT = T;
        nextAskT = T + 11.5 * a11yT;
        choiceSpeech = "";
        ctx.actions([]);

        flyParcel.active = true;
        flyParcel.t = 0;
        parcelSparkAcc = 0;
        flyParcel.x0 = sx; flyParcel.y0 = h(PZ) + 0.9; flyParcel.z0 = PZ - 0.6;
        flyParcel.x1 = cabinGrp.position.x - stopSide * 1.4;
        flyParcel.y1 = h(cabinGrp.position.z) + 1.25;
        flyParcel.z1 = cabinGrp.position.z + 2.6;
        flyParcelMesh.scale.setScalar(0.82);
        flyParcelMesh.visible = true;
        puffBurst(sx, h(PZ) + 0.72, PZ - 0.35, calm ? 3 : 6, 1.5);
      }

      /** Right answer (already paid when it was recorded): turbo and a happy neighbor. */
      function deliverRight() {
        streak++;
        if (streak > bestStreak) bestStreak = streak;
        right++;
        turboFuel = 1.0;
        boostT = Math.max(boostT, 2.7);
        fovKick = 1.0;
        shake = Math.max(shake, calm ? 0 : 0.24);

        sfx("ding");
        if (A.sfx && A.sfx.combo) { try { A.sfx.combo(streak); } catch (e) {} }
        sfx("boost", "whoosh");

        sparkBurst(sx, h(PZ) + 1.4, PZ - 1.2, 26, 4.8);
        flash(0x96ff8e, 0.78);
        kid.react("cheer");
        if (neighbor) {
          neighbor.react("cheer");
          if (A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) {
            const ng = neighbor.look && neighbor.look.type === "girl" ? "girl" : "boy";
            A.playVoiceClip("npc:delivery_thanks_" + U.randi(0, 5), ng, "");
          }
        }

        const coinTag = ctx.money(ctx.gain());
        const streakTag = streak >= 3 ? ` 🔥 ${streak}x Streak!` : streak === 2 ? ` ⭐ 2x Streak!` : "";
        say(`Warm cocoa delivered!${streakTag} ${coinTag}`, 2200);
        report("right");
      }

      /** Wrong answer: the cabin still waves warmly. */
      function deliverWrong() {
        streak = 0;
        sfx("wrong");
        sfx("chime", "tap");
        puffBurst(sx, h(PZ) + 0.5, PZ - 0.8, 18, 2.6);
        flash(0xffd27a, 0.38);
        kid.react("oops");
        if (neighbor) neighbor.react("wave");
      }

      function judge() {
        const lane = picked >= 0 ? picked : nearestLane();      // chosen too late to get there: the choice still counts
        const ok = lane === rightLane;
        const ms = Math.round((T - askT) * 1000 / TS) + (SD.Whiteboard ? SD.Whiteboard.spent() : 0);
        picked = -1;
        const rightText = gates[rightLane].text;
        // a right answer always pays; a ride nobody has steered yet earns nothing on top (no finish bonus, no pickups)
        const noInput = !touched;
        q.picked = gates[lane] && gates[lane].text;
        try { ctx.Q.record(q, ok, ms, { noInput }); } catch (e) { console.error(e); }
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();

        nextStop();

        const G = gates[rightLane];
        setGreen(G, rightLane);
        G.pulse = 1;

        if (ok) {
          sparkBurst(G.x, h(rowZ) + SIGN_Y * G.sc, rowZ, 36, 6.8);
          deliverRight();
        } else {
          deliverWrong();

          // Highlight the right answer gate floating clearly ahead
          G.fly = 0; G.fx = G.x; G.fz = rowZ;
          holdT = 1.7 * a11yT; holdG = G;
          nextAskT = Math.max(nextAskT, T + 5.2 * a11yT);

          const ex = q.explain ? plain(q.explain) : "", exSay = q.explainSay ? plain(q.explainSay) : ex;
          if (ex) {
            say(`Not quite. ${ex}`, Math.min(12000, (3400 + ex.length * 45) * a11yT), `Not quite. ${exSay}`);
          } else {
            say(`Not quite — the answer is ${rightText}.`, 2400 * a11yT, `Not quite. The answer is ${rightText}.`);
            laterT = T + 1.1 * TS * a11yT; laterText = rightText;
          }
          report("wrong");
        }
        chips();
      }

      /* ----- 16. Finish Sequence ----- */
      function end() {
        if (ended) return;
        ended = true;
        finish.grp.visible = false;
        const lines = [
          `Deliveries: ${TOTAL_STOPS} of ${TOTAL_STOPS} cabins`,
          `Right answers: ${right} of ${TOTAL_STOPS}`
        ];
        if (bestStreak >= 2) lines.push(`Best streak: ${bestStreak} in a row`);
        lines.push(`Cocoa parcels grabbed: ${parcels}`);
        if (driftsPlowed > 0) lines.push(`Snowdrifts plowed: ${driftsPlowed}`);
        ctx.finish({
          title: right >= 4 ? "Super Snowmobile Delivery!" : right >= 2 ? "Cozy Delivery Complete!" : "Warm Cocoa Delivered!",
          lines,
          right,
          total: TOTAL_STOPS
        });
      }

      function dismount(cheer) {
        if (!mounted) return;
        mounted = false;
        kid.poseHook = null; kid.rideTilt = null;
        E.scene.add(kid.root);
        if (typeof kid.setRide === "function") { try { kid.setRide(null); } catch (e) {} }
        if (kid.body && kid.body.rotation) kid.body.rotation.set(0, 0, 0);
        if (kid.torso && kid.torso.rotation) kid.torso.rotation.set(0, 0, 0);
        if (kid.torso && kid.torso.position) kid.torso.position.set(0, 0, 0);
        if (kid.head && kid.head.rotation) kid.head.rotation.set(0, 0, 0);
        if (kid.legs) for (let i = 0; i < 2; i++) if (kid.legs[i] && kid.legs[i].rotation) kid.legs[i].rotation.z = 0;
        const x = sx, z = PZ - 0.8;
        kid.place(x, z, Math.PI);
        kid.root.position.y = h(z);
        rig.scale.set(1, 1, 1);
        headlightMesh.visible = false;
        if (cheer) kid.react("cheer");
      }

      function startRunNow() {
        if (phase !== "intro") return;
        ctx.actions([]);
        phase = "run";
        runStartT = T;
        nextAskT = T + 8.5;
        say("GO! Grab Cocoa & Hit Boost Pads! 🏍️", 1600);
        sfx("jingle");
        sfx("boost", "whoosh");
        boostT = 1.1;
        report("run");
      }

      function placeInitial() {
        for (const c of clusters) {
          if (kitPines) {
            for (let k = 0; k < 3; k++) {
              const off = c.offs[k];
              const tz = c.z + off[1] * c.sc;
              kitPines.setInstance(c.idx * 3 + k, c.x + off[0] * c.sc, h(tz) - 0.12, tz, ((c.idx * 3 + k) * 2.39996) % 6.283, off[2] * c.sc);
            }
          } else if (c.m) {
            c.m.position.set(c.x, h(c.z), c.z);
          }
        }
        if (kitPines) kitPines.commit();
        rig.position.set(sx, h(PZ), PZ);
        rig.rotation.set(SLOPE, Math.PI, 0);
        rig.scale.set(1, 1, 1);
        headlightMesh.visible = true;
        stepEdge(0);
        syncInstanced();
        E.snow.position.set(0, h(PZ) - 6, PZ - 10);
        camP[0] = Math.sin(cam.a) * cam.r;
        camP[1] = h(PZ) + cam.h;
        camP[2] = PZ + Math.cos(cam.a) * cam.r;
        cl.toArray(camL);
        E.setCamera(camP, camL, true);
      }
      placeInitial();

      /* ----- 17. Main Loop ----- */
      ctx.every((dt0) => {
        if (dt0 <= 0) {
          if (A.rideAudio) A.rideAudio(null, 0);
          if (A.ambient) A.ambient(null, 0);
          return;
        }
        const dt = dt0 * TS;
        T += dt;

        // Intro countdown
        if (phase === "intro") {
          if (introStep === 0 && T > 0.15) {
            introStep = 1;
            say("Snowmobile Rally! Drag or use ← → to steer!", 2200, "Snowmobile Rally! Drag left and right to steer!");
            kid.react("wave");
            if (!HOOK) ctx.actions([{ label: "Start Rally! ▶", kind: "green", onClick: startRunNow }]);
          } else if (introStep === 1 && T > 1.8) {
            introStep = 2; say("Ready…", 800); sfx("tick");
          } else if (introStep === 2 && T > 2.65) {
            introStep = 3; say("Set…", 800); sfx("tick");
          } else if (introStep === 3 && T > 3.45) {
            introStep = 4; startRunNow();
          }
        }

        // Speed & Turbo Fuel
        if (boostT > 0) {
          boostT = Math.max(0, boostT - dt);
          turboFuel = Math.max(0, turboFuel - dt * 0.25);
        }
        let vt = 0;
        if (phase === "run") {
          if (rs === "ask") vt = 6.2; // gentle scenic glide while reading question & lining up
          else vt = boostT > 0 ? BOOST : rs === "deliver" ? APPROACH + 5.5 : CRUISE;
        } else if (phase === "finish") {
          vt = Math.max(0, PZ + 5.5 - finish.z) * 1.8;
        }
        v += (vt - v) * Math.min(1, dt * (phase === "finish" ? 3.2 : vt > v ? 2.4 : 3.2));
        if (v < 0.01) v = 0;
        const dz = v * dt;
        dist += dz;

        // Snowmobile engine purr & light alpine wind
        if (phase === "run" || (phase === "finish" && v > 0.4)) {
          const sp01 = U.clamp(v / BOOST, 0, 1);
          if (A.rideAudio) A.rideAudio("snowmobile", sp01);
          if (A.ambient) A.ambient("wind", sp01 * 0.26);
        } else {
          if (A.rideAudio) A.rideAudio(null, 0);
          if (A.ambient) A.ambient(null, 0);
        }

        // Steering
        if (phase === "run") {
          const kd = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
          if (kd) { tx = U.clamp(tx + kd * 13 * dt, -XMAX, XMAX); touched = true; picked = -1; }
          if (picked >= 0) tx = gx[picked];
          if (HOOK && HOOK.steer && (rs === "deliver" || (rs === "ask" && T > askT + (HOOK.autoDeliver ? 0.35 : LEAD)))) {
            touched = true;
            tx = gx[HOOK.steer === "wrong" ? (rightLane + 1) % nAns : rightLane];
            if (rs === "ask" && HOOK.autoDeliver && T > askT + 0.55) requestDeliver();
          }
        }
        const want = U.clamp((tx - sx) * 7.5, -13.5, 13.5);
        vx += (want - vx) * Math.min(1, dt * 11);
        sx = U.clamp(sx + vx * dt, -XMAX, XMAX);

        if (hopV !== 0 || hopY > 0) {
          hopV -= 22 * dt;
          hopY += hopV * dt;
          if (hopY <= 0) { hopY = 0; hopV = 0; }
        }

        // Scroll ground textures & snow shader
        snowOff = (snowOff + dz / (COS * TILE)) % 1;
        snowTex.offset.y = snowOff;
        trailOff = (trailOff + dz / (COS * TRK_W)) % 1;
        trailTex.offset.y = trailOff;
        E.snowScroll.value.y -= dz;

        // Trail events spawning
        const quiet = finish.on || phase !== "run" || rs === "ask" || rs === "card" || rs === "deliver" || stopI >= TOTAL_STOPS || T > nextAskT - 2.6;
        while (dist >= nextEvt) {
          nextEvt += U.rand(10.5, 14.5);
          if (!quiet) spawnTrailEvent();
        }

        // Side forest clusters + edge markers
        stepEdge(dz);
        for (let i = 0; i < clusters.length; i++) {
          const c = clusters[i];
          c.z += dz;
          if (c.z > CL_KILL) {
            c.z -= CL_SPAN;
            c.x = c.side * U.rand(CL_X0, CL_X1);
            c.sc = U.rand(0.9, 1.25);
            if (!kitPines) {
              setPatch(c.m, clusterTpl[U.randi(0, 2)]);
              c.m.scale.setScalar(c.sc);
            }
          }
          if (kitPines) {
            for (let k = 0; k < 3; k++) {
              const off = c.offs[k];
              const tz = c.z + off[1] * c.sc;
              kitPines.setInstance(c.idx * 3 + k, c.x + off[0] * c.sc, h(tz) - 0.12, tz, ((c.idx * 3 + k) * 2.39996) % 6.283, off[2] * c.sc);
            }
          } else {
            c.m.position.set(c.x, h(c.z), c.z);
          }
        }
        if (kitPines) kitPines.commit();

        // Drifts, Cocoa Parcels, Boost Pads (pause items behind the cabin while waiting in ask)
        const hold = rs === "ask";
        for (let i = 0; i < DR_N; i++) {
          const d = drifts[i];
          if (!d.on) continue;
          const pz = d.z;
          d.z += (hold && d.z < rowZ - 1) ? 0 : dz;
          if (d.z > KILL_Z) { d.on = false; continue; }
          if (d.squash > 0) d.squash = Math.min(1, d.squash + dt * 5);
          if (!d.hit && phase === "run" && d.z >= PZ - 1.1 && pz <= PZ + 0.9 && Math.abs(sx - d.x) < 1.55 * d.s) {
            d.hit = true;
            d.squash = 0.2;
            driftsPlowed++;
            hopV = Math.max(hopV, 3.6);
            squashY = Math.max(squashY, calm ? 1.05 : 1.18);
            squashV = calm ? 0.2 : 0.9;
            puffBurst(d.x, h(PZ) + 0.45, PZ - 0.5, calm ? 10 : 22, 3.2);
            emitRoosterPair(sx, h(PZ) + 0.16, PZ + 0.2, vx, v, boostT > 0, 1.35);
            sfx("snowPack", "crunch");
            shake = Math.max(shake, calm ? 0 : 0.16);
          }
        }

        for (let i = 0; i < PC_N; i++) {
          const p = parcelsPool[i];
          if (!p.on) continue;
          const pz = p.z;
          p.z += (hold && p.z < rowZ - 1) ? 0 : dz;
          if (p.z > KILL_Z) { p.on = false; continue; }
          if (phase === "run" && p.z >= PZ - 1.1 && pz <= PZ + 0.9 && Math.abs(sx - p.x) < 1.45) {
            p.on = false;
            parcels++;
            ctx.pickup("parcel");
            sparkBurst(p.x, h(PZ) + 1.0, PZ - 0.3, 12, 3.6);
            if (parcels % 4 === 0) {
              sfx("jingle", "chime");
              say(`${parcels} cocoa parcels! ☕`, 1300);
            } else {
              sfx("marshmallow", "pop");
            }
            chips();
          }
        }

        for (let i = 0; i < BP_N; i++) {
          const b = boostPool[i];
          if (!b.on) continue;
          const pz = b.z;
          b.z += (hold && b.z < rowZ - 1) ? 0 : dz;
          if (b.z > KILL_Z) { b.on = false; continue; }
          if (!b.hit && phase === "run" && b.z >= PZ - 1.5 && pz <= PZ + 1.2 && Math.abs(sx - b.x) < 1.75) {
            b.hit = true;
            boostT = Math.max(boostT, 2.35);
            turboFuel = Math.min(1, turboFuel + 0.45);
            fovKick = Math.max(fovKick, 0.9);
            squashY = calm ? 0.96 : 0.86;
            squashV = calm ? 0.7 : 2.6;
            shake = Math.max(shake, calm ? 0 : 0.22);
            sfx("boost", "whoosh");
            sparkBurst(sx, h(PZ) + 0.75, PZ, 18, 5.2);
            flash(0xffe178, 0.45);
            chips();
          }
        }
        syncInstanced();

        // Cabin Stop & Mailbox Gate Progression
        if (phase === "run") {
          if (rs === "idle" && stopI < TOTAL_STOPS && T >= nextAskT) {
            askStop();
          } else if (rs === "ask") {
            if (!deliverBtnShown && T - askT > 0.8 && !launchRequested && !HOOK) {
              deliverBtnShown = true;
              ctx.actions([{ label: "Deliver! ▶", kind: "green", onClick: launchDelivery }]);
            }
            if (launchRequested || T >= askT + LEAD + 2.2 * a11yT) {
              launchDelivery();
            }
          } else if (rs === "idle" && stopI >= TOTAL_STOPS && !finish.on && T >= lastPassT + 1.4) {
            finish.on = true;
            finish.z = SPAWN_Z;
            finish.grp.visible = true;
            say("All 5 cabins served! Zoom to the finish! 🏁", 2200);
            report("finishline");
          }
        }

        if (rs === "ask" || rs === "deliver" || rs === "after") {
          if (rs !== "ask") {
            const prev = rowZ;
            rowZ += dz;
            if (rs === "deliver" && rowZ >= PZ - 0.35 && prev < PZ - 0.35) judge();
          }

          // Update Mailbox Gates + live alignment highlight
          const aimLane = (rs === "ask" || rs === "deliver") ? nearestLane() : -1;
          let alive = false;
          const g0 = U.clamp((T - rowT) / 0.55, 0, 1);
          const grow = g0 < 1 ? 1 + 2.5 * Math.pow(g0 - 1, 3) + 1.5 * Math.pow(g0 - 1, 2) : 1;
          for (let i = 0; i < nAns; i++) {
            const G = gates[i];
            if (!G.grp.visible) continue;
            if (G.pulse > 0) G.pulse = Math.max(0, G.pulse - dt / TS * 2.2);
            const targetAim = i === aimLane ? 1 : 0;
            G.aim += (targetAim - G.aim) * Math.min(1, dt * 12);
            G.laneMat.opacity = 0.42 + G.aim * 0.48;

            if (rs === "deliver" && i === rightLane && !G.green && rowZ >= PZ - 8 && nearestLane() === rightLane) {
              setGreen(G, i);
            }

            if (G.fly >= 0) {
              // Wrong answer: float the right mailbox gate smoothly in front of the rider so they see the answer
              G.fly += dt / TS / 2.2;
              const e = 1 - Math.pow(1 - Math.min(1, G.fly / 0.16), 3);
              const out = U.clamp((G.fly - 0.82) / 0.18, 0, 1);
              const z = G.fz + (PZ - 9.5 - G.fz) * e;
              const x = G.fx + (sx * 0.78 - G.fx) * e;
              G.grp.position.set(x, h(z), z);
              G.grp.scale.setScalar(Math.max(0.001, G.sc * (0.78 + 0.22 * e) * (1 + Math.sin(G.pulse * Math.PI) * 0.2) * (1 - out * out)));
              if (G.fly >= 1) { G.fly = -1; G.grp.visible = false; } else alive = true;
              continue;
            }
            const gone = rs === "ask" ? 0 : U.clamp((rowZ - PZ - 0.8) / 2.2, 0, 1);
            const bounce = (1 + G.aim * 0.08) * (1 + Math.sin(G.pulse * Math.PI) * 0.2);
            G.grp.position.set(G.x, h(rowZ) - (1 - g0) * (1 - g0) * 3, rowZ);
            G.grp.scale.setScalar(Math.max(0.001, G.sc * grow * bounce * (1 - gone * gone)));
            if (gone >= 1) G.grp.visible = false; else alive = true;
          }
          if (rs === "after" && !alive && (!cabinGrp.visible || cabinZ > PZ + 4)) rs = "idle";
        }
        // Keep visible cabin scrolling naturally down the trail past the rider & camera
        if (cabinWarmthFlare > 0) cabinWarmthFlare = Math.max(0, cabinWarmthFlare - dt * 0.85);
        if (cabinGrp.visible) {
          if (rs === "ask") cabinZ = rowZ - 4;
          else cabinZ += dz;
          cabinGrp.position.set(stopSide * 15.2, h(cabinZ) - Math.max(0, cabinZ - PZ - 2) * 0.12, cabinZ);
          if (cabinZ > KILL_Z + 14) cabinGrp.visible = false;
          else {
            if (neighbor) neighbor.update(dt);
            // Welcoming glowing cabin window hearth breathing + curling chimney wisps (reduceMotion & calmMode safe)
            if (!calm) {
              chimneyUniforms.uPhase.value = (chimneyUniforms.uPhase.value + dt * 0.22) % 1;
              chimneyUniforms.uWindDir.value = stopSide > 0 ? 1.0 : -1.0;
              const flicker = 0.30 + Math.sin(T * 2.1) * 0.045 + Math.sin(T * 5.3) * 0.022;
              cabinWarmthMat.opacity = Math.min(0.66, flicker + cabinWarmthFlare * 0.22);
            } else {
              cabinWarmthMat.opacity = 0.30 + cabinWarmthFlare * 0.10;
            }
          }
        }

        // Sparkling flying delivered cocoa parcel arc animation + warm arrival glow
        if (flyParcel.active) {
          flyParcel.z1 = cabinZ + 2.6;
          flyParcel.y1 = h(cabinZ) + 1.25;
          flyParcel.t += dt / flyParcel.dur;
          if (flyParcel.t >= 1) {
            flyParcel.active = false;
            flyParcelMesh.visible = false;
            flyParcelMesh.scale.setScalar(0.82);
            sparkBurst(flyParcel.x1, flyParcel.y1 + 0.3, flyParcel.z1, calm ? 10 : 22, 4.4);
            puffBurst(flyParcel.x1, flyParcel.y1 + 0.05, flyParcel.z1, calm ? 4 : 8, 1.8);
            cabinWarmthFlare = 1.0;
            arrivalFx.active = true;
            arrivalFx.t = 0;
            arrivalFx.x = flyParcel.x1;
            arrivalFx.yOff = 1.45;
            arrivalFx.zOff = 2.65;
            arrivalGlow.visible = true;
          } else {
            const u = flyParcel.t;
            const ease = u * u * (3 - 2 * u);
            const arc = Math.sin(u * Math.PI) * (calm ? 2.6 : 4.1);
            const px = U.lerp(flyParcel.x0, flyParcel.x1, ease);
            const py = U.lerp(flyParcel.y0, flyParcel.y1, ease) + arc;
            const pz = U.lerp(flyParcel.z0, flyParcel.z1, ease);
            flyParcelMesh.position.set(px, py, pz);
            flyParcelMesh.rotation.set(u * 4.5, u * 7.8, Math.sin(u * Math.PI) * 0.35);
            const pop = 0.82 * (1 + Math.sin(u * Math.PI) * (calm ? 0.14 : 0.38));
            flyParcelMesh.scale.setScalar(pop);
            // Sparkling comet trail reusing pooled spark buffer (zero allocs)
            parcelSparkAcc += dt * (E.lite ? 20 : calm ? 14 : 44);
            while (parcelSparkAcc >= 1) {
              parcelSparkAcc -= 1;
              const sc = SPARK_C[spark.i % 3 === 0 ? 0 : (spark.i % 3 === 1 ? 3 : 1)];
              emit(spark, px + U.rand(-0.22, 0.22), py + U.rand(-0.18, 0.22), pz + U.rand(-0.18, 0.18),
                U.rand(-0.85, 0.85), U.rand(-0.25, 1.15), U.rand(-0.65, 0.65), U.rand(0.28, 0.56), sc[0], sc[1], sc[2]);
            }
          }
        }
        if (arrivalFx.active) {
          arrivalFx.t += dt / arrivalFx.dur;
          if (arrivalFx.t >= 1 || !cabinGrp.visible) {
            arrivalFx.active = false;
            arrivalGlow.visible = false;
          } else {
            const u = arrivalFx.t;
            arrivalGlow.position.set(arrivalFx.x, h(cabinZ) + arrivalFx.yOff, cabinZ + arrivalFx.zOff);
            arrivalGlow.quaternion.copy(E.camera.quaternion);
            const sc = 0.9 + Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) * 4.8;
            arrivalGlow.scale.setScalar(sc);
            arrivalGlowMat.opacity = Math.sin(Math.pow(u, 0.68) * Math.PI) * (calm ? 0.42 : 0.86);
          }
        }

        if (laterT >= 0 && T >= laterT) {
          laterT = -1;
          say(`The answer is ${laterText}`, 2600, `The answer is ${laterText}`);
        }
        if (choiceSpeech && (T >= choiceUntil || !(window.speechSynthesis && speechSynthesis.speaking))) {
          A.say(choiceSpeech);
          choiceSpeech = "";
        }

        // Finish Arch
        if (finish.on) {
          finish.z += dz;
          finish.grp.position.set(0, h(finish.z), finish.z);
          if (phase === "run") tx = U.clamp(tx, -6.2, 6.2);
          if (phase === "run" && finish.z >= PZ - 0.5) {
            phase = "finish";
            finT = 0;
            tx = sx;
            finCut = true;
            say("Delivery Rally Complete! 🎉", 3200, "Delivery Rally Complete!");
            sfx("cheer");
            for (let i = 0; i < 5; i++) sparkBurst(-8 + i * 4, h(finish.z) + 8.6, finish.z + 3.5, 20, 4.2);
            flash(0xffe27a, 0.72);
            report("finish");
          }
        }
        if (phase === "finish") {
          const pf = finT; finT += dt;
          confAcc += dt * 32;
          while (confAcc >= 1) {
            confAcc -= 1;
            const c = SPARK_C[(Math.random() * 5) | 0], cz = finish.z + Math.max(0, PZ + 5 - finish.z) * 0.4 + U.rand(1, 4);
            emit(spark, U.rand(-9, 9), h(cz) + U.rand(8, 10), cz, U.rand(-0.5, 0.5), U.rand(-1.4, 0), U.rand(-0.3, 0.3), U.rand(1.6, 2.4), c[0], c[1], c[2]);
          }
          if (pf < 0.8 && finT >= 0.8) dismount(true);
          if (finT >= 2.8) { end(); return; }
        }

        // Spray, Twin Ski-Track Roostertails & Turbo Boost Sparkle Trail
        const steer = Math.abs(vx);
        const isBoost = boostT > 0 && phase === "run";
        sprayAcc += dt * (v > 1 ? 14 + v * 1.8 + steer * 12 + (boostT > 0 ? 30 : 0) : 0);
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const s = steer > 1.5 && Math.random() < 0.72 ? (vx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
          const kick = steer > 1.5 ? steer * U.rand(0.2, 0.45) : 0;
          emit(spray, sx + s * 0.38, h(PZ) + 0.14, PZ + U.rand(0.8, 1.5), s * (U.rand(0.6, 2.2) + kick), U.rand(1.8, 3.8) + v * 0.04, U.rand(0.6, 2.6), U.rand(0.24, 0.46));
        }
        const roosterRate = (v > 1.2 && hopY <= 0.15)
          ? (10 + v * 0.85 + steer * 2.2 + (isBoost ? 10 : 0)) * (E.lite ? 0.5 : 1) * (calm ? 0.38 : 1)
          : 0;
        roosterAcc += dt * roosterRate;
        while (roosterAcc >= 1) {
          roosterAcc -= 1;
          emitRoosterPair(sx, h(PZ) + 0.14, PZ, vx, v, isBoost, 1.0);
        }
        if (isBoost) {
          boostAcc += dt * (E.lite ? 28 : 52);
          while (boostAcc >= 1) {
            boostAcc -= 1;
            const c = SPARK_C[(Math.random() * 5) | 0];
            emit(spark, sx + U.rand(-0.4, 0.4), h(PZ) + 0.35 + U.rand(0, 0.6), PZ + 1.35, U.rand(-1.2, 1.2), U.rand(1.0, 2.6), U.rand(0.5, 2.5), U.rand(0.4, 0.7), c[0], c[1], c[2]);
          }
        }
        // Jump landing detection: snappy squash-stretch spring + twin powder burst!
        if (prevHopY > 0 && hopY <= 0 && mounted) {
          const impact = U.clamp(Math.abs(prevHopV) / 5.5, 0.35, 1.0);
          squashY = 1 - (calm ? 0.06 : 0.25) * impact;
          squashV = (calm ? 0.9 : 3.2) * impact;
          const burstN = calm ? 5 : Math.round(10 + impact * 10);
          puffBurst(sx - 0.65, h(PZ) + 0.18, PZ + 0.25, Math.ceil(burstN * 0.5), 2.5 + impact);
          puffBurst(sx + 0.65, h(PZ) + 0.18, PZ + 0.25, Math.ceil(burstN * 0.5), 2.5 + impact);
          for (let b = 0; b < (calm ? 2 : 5); b++) emitRoosterPair(sx, h(PZ) + 0.16, PZ + 0.2, vx, v, isBoost, 1.2 + impact * 0.45);
          sfx("snowPack", "crunch");
          shake = Math.max(shake, calm ? 0 : 0.16 * impact);
        }
        prevHopY = hopY;
        prevHopV = hopV;

        stepPts(spray, dt, 14, v, 0.5);
        stepRooster(dt, 11.5, v * 0.96, 1.15);
        stepPts(puff, dt, 2.5, v, 2.0);
        stepPts(spark, dt, 4, v * 0.6, 1.2);
        stepTrail(dz, sx);

        // Rider Rig Update: Dynamic drift banking + squash-stretch spring + warm headlight beam pulse
        const dtS = Math.min(dt, 0.05);
        const steerAccel = U.clamp((vx - prevVx) / Math.max(dt, 0.008), -40, 40);
        prevVx = vx;
        const targetRoll = U.clamp(vx * (calm ? 0.011 : 0.029), calm ? -0.12 : -0.34, calm ? 0.12 : 0.34);
        driftRollV += ((targetRoll - driftRoll) * 68 + steerAccel * (calm ? 0.0005 : 0.0022) - driftRollV * 11) * dtS;
        driftRoll = U.clamp(driftRoll + driftRollV * dtS, -0.4, 0.4);
        const driftMag = U.clamp((steer - 2.0) / 10.0, 0, 1);
        const yawSign = vx > 0 ? 1 : (vx < 0 ? -1 : 0);
        const targetYaw = U.clamp(vx * (calm ? 0.012 : 0.028) + driftMag * yawSign * (calm ? 0.02 : 0.075), calm ? -0.12 : -0.34, calm ? 0.12 : 0.34);
        driftYaw += (targetYaw - driftYaw) * Math.min(1, dtS * 10);

        squashV += ((1 - squashY) * 190 - squashV * 13) * dtS;
        squashY = U.clamp(squashY + squashV * dtS, 0.68, 1.32);
        const sqXZ = 1 / Math.sqrt(squashY);
        const carveDip = hopY <= 0 && !calm ? -driftMag * 0.045 : 0;
        const engineVib = phase === "run" && !calm ? Math.sin(T * 26) * 0.014 : 0;
        rig.position.set(sx, h(PZ) + hopY + carveDip + engineVib, PZ);
        rig.rotation.set(SLOPE - hopV * 0.022 - (isBoost ? 0.032 : 0), Math.PI - driftYaw, driftRoll);
        if (mounted) rig.scale.set(sqXZ, squashY, sqXZ);
        lean = driftRoll * 1.25;
        look = -vx * 0.028;
        fwd = isBoost ? 0.24 : 0.06;
        if (headlightMesh.visible) {
          const breathe = calm ? 0 : Math.sin(T * 3.1) * 0.025;
          headlightMat.opacity = phase === "run" ? (isBoost ? 0.33 : 0.22) + breathe : 0.14 + breathe * 0.5;
          headlightMesh.scale.z = isBoost && !calm ? 1.18 : 1.0;
        }

        // Camera Framing
        const sp = U.clamp((v - CRUISE) / (BOOST - CRUISE), -1, 1);
        let gA, gR, gH, gC, glx, gly, glz, rate;
        if (phase === "intro") {
          gA = Math.PI * 0.88; gR = 6.4; gH = 1.7; gC = sx;
          glx = sx; gly = h(PZ) + 1.25; glz = PZ; rate = 3;
        } else if (phase === "finish") {
          gA = Math.PI; gR = 9.2; gH = 1.4; gC = sx * 0.5;
          glx = sx * 0.5; gly = h(PZ) + 4.2; glz = PZ + 2; rate = 1.1;
        } else {
          gA = 0; gR = CAM_B + Math.max(0, sp) * 0.85; gH = CAM_H + hopY * 0.35 - Math.max(0, sp) * 0.2;
          gC = sx * 0.76; glx = sx * 0.84; glz = PZ - 14;
          gly = h(PZ) + gH - PITCH * (gR + 14) + hopY * 0.2;
          rate = T - runStartT < 1.6 ? 2.5 : 7.5;
        }
        holdT -= dt / TS;
        if (holdT > 0 && holdG && holdG.fly >= 0 && phase === "run") {
          const gp = holdG.grp.position;
          gC = (sx + gp.x) * 0.5; gR = CAM_B + 1.2; gH = CAM_H + 0.7;
          glx = gp.x; glz = gp.z; gly = gp.y + SIGN_Y * holdG.sc * 0.72; rate = 4.5;
        }
        const kc = 1 - Math.exp(-dt * rate);
        if (finCut) { finCut = false; cam.a = gA; cam.r = gR + 1.2; cam.h = gH; cam.c = gC; cl.set(glx, gly, glz); }
        cam.a += (gA - cam.a) * kc; cam.r += (gR - cam.r) * kc; cam.h += (gH - cam.h) * kc; cam.c += (gC - cam.c) * kc;
        cl.x += (glx - cl.x) * kc; cl.y += (gly - cl.y) * kc; cl.z += (glz - cl.z) * kc;
        shake = Math.max(0, shake - dt * 1.6);
        camP[0] = cam.c + Math.sin(cam.a) * cam.r + Math.sin(T * 51) * shake * 0.26;
        camP[1] = h(PZ) + cam.h + Math.cos(T * 45) * shake * 0.2;
        camP[2] = PZ + Math.cos(cam.a) * cam.r;
        camL[0] = cl.x; camL[1] = cl.y; camL[2] = cl.z;
        E.setCamera(camP, camL, true);

        const bankGoal = phase === "run" ? U.clamp(vx * 0.011, -0.095, 0.095) * (calm ? 0.25 : 1) : 0;
        camBank += (bankGoal - camBank) * Math.min(1, dtS * 9);
        E.camera.up.set(Math.sin(camBank), Math.cos(camBank), 0);
        fovKick = Math.max(0, fovKick - dt * 1.3);
        const fGoal = phase === "intro" ? baseFov : phase === "finish" ? 56 : U.clamp(58 + Math.max(0, v - CRUISE) / (BOOST - CRUISE) * (calm ? 4 : 9) + fovKick * 3.5, 56, 72);
        fov += (fGoal - fov) * Math.min(1, dt * 4);
        if (Math.abs(E.camera.fov - fov) > 0.02) { E.camera.fov = fov; E.camera.updateProjectionMatrix(); }

        const streakAmt = phase === "run" && boostT > 0 ? U.clamp((v - CRUISE * 0.85) / (BOOST - CRUISE * 0.85), 0.3, 1) * (calm ? 0.35 : 0.9) : 0;
        stepStreaks(dt, streakAmt, v);
        stepFlash(dt);
      });

      ctx.deliveryCleanup = () => {
        if (kitOn) {
          SD.KitGames.disposeAll(kitHandles);
          if (kitSnowmobileRide) { SD.KitGames.releaseRide(kitSnowmobileRide); kitSnowmobileRide = null; }
        }
        if (unsubAccess) unsubAccess();
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("keyup", onKey);
        window.removeEventListener("blur", onBlur);
        ctx.actions([]);
        if (A.rideAudio) A.rideAudio(null, 0);
        if (A.ambient) A.ambient(null, 0);
        dismount(false);
        rig.scale.set(1, 1, 1);
        [
          [roosterPts, roosterGeo, roosterMat],
          [headlightMesh, headlightGeo, headlightMat],
          [arrivalGlow, arrivalGlowGeo, arrivalGlowMat],
          [cabinWarmthMesh, cabinWarmthGeo, cabinWarmthMat],
          [chimneyWisps, chimneyGeo, chimneyMat]
        ].forEach(([obj, geo, mat]) => {
          if (obj && obj.parent) obj.parent.remove(obj);
          if (geo && geo.dispose) geo.dispose();
          if (mat && mat.dispose) mat.dispose();
        });
        E.camera.up.set(0, 1, 0);
        E.camera.fov = baseFov;
        E.camera.updateProjectionMatrix();
        E.snowAt(0, 0);
      };
    },

    exit(ctx) {
      if (ctx.deliveryCleanup) { ctx.deliveryCleanup(); ctx.deliveryCleanup = null; }
      if (ctx.A && ctx.A.rideAudio) ctx.A.rideAudio(null, 0);
      if (ctx.A && ctx.A.ambient) ctx.A.ambient(null, 0);
      if (ctx.kid && typeof ctx.kid.setRide === "function") {
        try { ctx.kid.setRide(null); } catch (e) { console.error(e); }
      }
    }
  });
})(window.SD);
