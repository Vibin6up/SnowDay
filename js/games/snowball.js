/* Mini-game: Snowball Fight.  Spec: DESIGN.md "Game 1: Snowball Fight" + DESIGN_v2 "Game 1".
   Question pattern: TIME BANK. Build the fort (~30 s) -> round 1 (teacher setting 60/90/120 s) -> question break
   (ctx.settings.qCount questions, one try each) -> bonus round of 20 s + 20 s per right answer -> results.

   Controls: tap the field to throw in an arc (0.5 s cooldown; press-and-drag shows the aim and the arc first).
   Hold the big Duck button (or S / Down) to hide behind the wall: while ducking the kid packs a snowball every 0.6 s
   (up to 6). Drag along the bottom of the screen (or A/D, Left/Right) to slide along the fort. Space / W throws at
   the nearest kid that is up. Ducking blocks hits when the wall in front has 2 or more blocks.
   Calm Mode (ctx.settings.calmMode): the other kids pop up as targets but never throw.
   Rewards: 1 coin per 2 hits + 1 per right answer (paid by ctx.finish).

   Drawing: both forts are ONE InstancedMesh (blocks chip and shrink per hit), all snowballs ONE InstancedMesh, their
   ground shadows one more, puffs / chunks / stars are THREE.Points. No allocations in the frame loop.

   Test hook (harmless when unset): window.SD_SNOW_TEST = { time: 4, auto: true, duck: true|false|undefined }
     time = game-clock multiplier, auto = autoplay (packs the fort, throws, ducks for snowballs),
     duck = force ducking on/off. The game writes progress to SD_SNOW_TEST.state and puts helpers on
     SD_SNOW_TEST.api: hitMe() (a hit on the player), ready() (end the build phase), end() (end the current round). */
(function (SD) {
  "use strict";
  const KID_Z = 4.9, BUILD_Z = 3.55 - 1.2, WALL_Z = 3.55, FW_Z = -6.7, FOE_Z = -7.85;     // player kid, player wall, enemy wall, enemy kids
  const SPOT = 1.12, BH = 0.6, COLS = 7, MAXH = 3, XMAX = 3.4;
  const GRAV = 14, NB = 24, DOWN_Y = -1.8, UP_Y = 0.12;
  const FOE_X = [-3.0, 0, 3.0], FOE_BASE = [2, 3, 2, 2, 2, 3, 2];
  const PACK_S = 0.6, AMMO_MAX = 6, COOL = 0.5, BUILD_S = 30, BUILD_BLOCKS = 14;
  const spotX = (c) => (c - 3) * SPOT;
  const colAt = (x) => { const c = Math.round(x / SPOT + 3); return c >= 0 && c < COLS && Math.abs(x - spotX(c)) <= 0.62 ? c : -1; };
  const backOut = (t) => { if (t <= 0) return 0.001; if (t >= 1) return 1; const s = 1.9, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; };

  /** Bonus seconds after the question break. Exported so tests can check it. */
  function bonusSeconds(correct) { return 20 + 20 * correct; }

  /** One chunky packed-snow block: a rounded, slightly lumpy box with a blue-to-white vertex gradient. */
  function blockGeo(E, THREE) {
    return E.geo("sb.block3", () => {
      const w = 1.02, h = 0.56, d = 0.82, r = 0.13, ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
      const g = new THREE.BoxGeometry(w, h, d, 4, 2, 3), p = g.attributes.position, n = g.attributes.normal, col = [];
      const cA = new THREE.Color(0x9fb8df), cB = new THREE.Color(0xffffff), c = new THREE.Color();
      const cl = (v, a) => (v < -a ? -a : v > a ? a : v);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), cx = cl(x, ix), cy = cl(y, iy), cz = cl(z, iz);
        let nx = x - cx, ny = y - cy, nz = z - cz; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
        const rr = r * (1 + 0.32 * Math.sin(x * 13.1 + z * 7.3 + y * 5.7) * Math.sin(z * 11.7 - x * 3.1 + y * 2.3));
        p.setXYZ(i, cx + nx * rr, cy + ny * rr, cz + nz * rr); n.setXYZ(i, nx, ny, nz);
        const t = Math.pow(Math.min(1, Math.max(0, (y + h / 2) / h)), 0.8); c.copy(cA).lerp(cB, t); if (ny > 0.7) c.lerp(cB, 0.6);
        col.push(c.r, c.g, c.b);
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere(); return g;
    });
  }

  SD.Games.register({
    id: "snowball", name: "Snowball Fight", icon: "❄️", color: 0xbfe0f7, status: "ready",
    blurb: "Build a fort, then win the snowball fight!",
    bonusSeconds,
    enter(ctx) {
      const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, S = ctx.Scenery, kid = ctx.kid, UI = ctx.UI;
      const HOOK = window.SD_SNOW_TEST || null, TS = (HOOK && +HOOK.time) || 1;
      const set = ctx.settings || {}, grade = ctx.grade || 3, young = grade <= 2, calm = !!set.calmMode;
      const ROUND1 = [60, 90, 120].indexOf(+set.fightRound) >= 0 ? +set.fightRound : 120;
      const QN = U.clamp(+set.qCount || 5, 3, 5);
      const sfx = (n) => { const f = A.sfx[n]; if (f) try { f(); } catch (e) { /* audio is optional */ } };
      const W = () => window.innerWidth, H = () => window.innerHeight;

      /* ---------- scenery (static, a handful of draw calls) ---------- */
      ctx.add(S.ground(80));
      const mtn = S.mountains(); mtn.position.z = -8; ctx.add(mtn);
      ctx.add(S.forest([[-11, -2, 1.2], [-13.5, -8, 1.4], [-10.5, -13.5, 1.1], [-15, -16, 1.5], [-12.5, 3.5, 1.0],
        [11.5, -3, 1.3], [13.5, -9, 1.1], [10.5, -14, 1.5], [12.5, 2.5, 1.1],
        [-6, -17.5, 1.3], [-2, -20, 1.5], [3, -18.5, 1.2], [7, -16.5, 1.4], [-9.5, -22, 1.4], [9.5, -22, 1.3]]));
      ctx.add(S.drifts([[-8, -6, 2.2, 0.7, 1.4], [8.5, -5, 2.6, 0.8, 1.5], [-7.5, 7, 2, 0.6, 1.3], [8.2, 7.5, 2.4, 0.7, 1.4],
        [0, FW_Z - 2.4, 5.6, 0.45, 1.1], [-4.6, WALL_Z + 0.1, 0.8, 0.5, 0.75], [4.6, WALL_Z + 0.1, 0.8, 0.5, 0.75],
        [-4.6, FW_Z, 0.8, 0.55, 0.75], [4.6, FW_Z, 0.8, 0.55, 0.75], [0, WALL_Z, 4.5, 0.2, 0.7], [0, FW_Z, 4.5, 0.2, 0.7],
        [-3.2, -1.2, 1.4, 0.35, 0.9], [3.8, 0.4, 1.1, 0.3, 0.8]]));
      (function decor() {
        const P = [], ball = (r) => new THREE.SphereGeometry(r, 9, 7), cyl = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 7);
        const flag = (x, z, col, dir) => {
          P.push({ g: cyl(0.05, 0.06, 2.7), c: 0x5f3d24, c2: 0x9a6a3e, p: [x, 1.35, z] });
          P.push({ g: new THREE.BoxGeometry(0.78, 0.46, 0.04), c: col, c2: col, p: [x + dir * 0.42, 2.38, z], r: [0, 0, dir * -0.06] });
          P.push({ g: ball(0.09), c: 0xffcf4a, p: [x, 2.74, z] });
        };
        flag(-4.75, WALL_Z, 0x3f8fe0, 1); flag(4.75, FW_Z, 0xd93a48, -1);
        const pile = (x, z) => { [[0, 0], [0.3, 0.05], [-0.28, 0.1], [0.05, 0.3], [0.14, 0.12]].forEach(([dx, dz], i) => P.push({ g: ball(0.17), c: 0xd5e3f6, c2: 0xffffff, p: [x + dx, i === 4 ? 0.42 : 0.15, z + dz] })); };
        pile(-4.1, WALL_Z + 0.9); pile(3.9, FW_Z - 0.9); pile(-2.2, FW_Z - 1.1);
        ctx.add(E.mesh(E.merge(P), E.vmat({ sparkle: false })));
      })();
      const sm = S.snowman(); sm.position.set(-7.4, 0, -2.2); sm.rotation.y = 0.55; ctx.add(sm);
      const sl = S.sled(); sl.position.set(-6.0, 0, 0.6); sl.rotation.y = 0.9; ctx.add(sl);
      const birds = S.birds(3); birds.position.set(2, 10, -22); ctx.add(birds);
      E.snowAt(0, -2);

      /* ---------- forts: one InstancedMesh for every block of both walls ---------- */
      const blocks = new THREE.InstancedMesh(blockGeo(E, THREE), E.vmat({ sparkle: false }), 2 * COLS * MAXH);
      blocks.frustumCulled = false; ctx.add(blocks);
      const dummy = new THREE.Object3D(), tc = new THREE.Color(), v3 = new THREE.Vector3();
      function mkFort(i, z, hp, cr, cg, cb) {
        const n = COLS * MAXH, f = { i, z, hp, off: i * n, cols: [], gp: new Float32Array(n).fill(1), jx: new Float32Array(n), jz: new Float32Array(n), ry: new Float32Array(n), tint: new Float32Array(n * 3) };
        for (let c = 0; c < COLS; c++) f.cols.push([]);
        for (let k = 0; k < n; k++) { f.jx[k] = U.rand(-0.04, 0.04); f.jz[k] = U.rand(-0.05, 0.05); f.ry[k] = U.rand(-0.07, 0.07); const t = U.rand(0.94, 1.02); f.tint[k * 3] = cr * t; f.tint[k * 3 + 1] = cg * t; f.tint[k * 3 + 2] = cb * t; }
        return f;
      }
      const mine = mkFort(0, WALL_Z, 3, 1, 1, 1), theirs = mkFort(1, FW_Z, 2, 0.9, 0.95, 1.04), forts = [mine, theirs];
      let blocksDirty = true, growing = false;
      function writeFort(f) {
        for (let c = 0; c < COLS; c++) {
          const col = f.cols[c]; let y = 0;
          for (let r = 0; r < MAXH; r++) {
            const k = c * MAXH + r, idx = f.off + k;
            if (r < col.length) {
              const ratio = col[r] / f.hp, g = backOut(f.gp[k]), sy = (0.7 + 0.3 * ratio) * g, sxz = (0.8 + 0.2 * ratio) * Math.min(1.15, g);
              dummy.position.set(spotX(c) + f.jx[k], y + BH * sy * 0.5, f.z + f.jz[k]); dummy.rotation.set(0, f.ry[k] * (2 - ratio), 0); dummy.scale.set(sxz, sy, sxz);
              y += BH * sy * 0.98;
              const sh = 0.84 + 0.16 * ratio; tc.setRGB(f.tint[k * 3] * sh, f.tint[k * 3 + 1] * sh, f.tint[k * 3 + 2] * sh);
            } else { dummy.position.set(0, -50, 0); dummy.scale.set(0.001, 0.001, 0.001); tc.setRGB(1, 1, 1); }
            dummy.updateMatrix(); blocks.setMatrixAt(idx, dummy.matrix); blocks.setColorAt(idx, tc);
          }
        }
      }
      function flushBlocks(dt) {
        if (growing) {
          growing = false;
          for (let fi = 0; fi < 2; fi++) { const f = forts[fi]; for (let k = 0; k < f.gp.length; k++) if (f.gp[k] < 1) { f.gp[k] = Math.min(1, f.gp[k] + dt * 3.6); growing = true; } }
          blocksDirty = true;
        }
        if (!blocksDirty) return;
        blocksDirty = false; writeFort(mine); writeFort(theirs);
        blocks.instanceMatrix.needsUpdate = true; if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
      }
      function addBlock(f, c, delay) { const col = f.cols[c]; if (col.length >= MAXH) return false; col.push(f.hp); f.gp[c * MAXH + col.length - 1] = -(delay || 0); growing = true; blocksDirty = true; return true; }
      const wallH = (f, x) => { const c = colAt(x); return c < 0 ? 0 : f.cols[c].length * BH * 0.95; };
      FOE_BASE.forEach((n, c) => { for (let r = 0; r < n; r++) addBlock(theirs, c, 0); });
      theirs.gp.fill(1);

      /* ---------- particles (one THREE.Points each) ---------- */
      const dotTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(250,253,255,.92)"); r.addColorStop(1, "rgba(235,245,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      const chunkTex = E.canvasTex(64, 64, (g) => { g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(120,150,200,.55)"; g.lineWidth = 4; g.beginPath(); g.moveTo(14, 20); g.lineTo(40, 10); g.lineTo(54, 30); g.lineTo(44, 52); g.lineTo(18, 48); g.closePath(); g.fill(); g.stroke(); });
      const starTex = E.canvasTex(64, 64, (g) => {
        g.translate(32, 32); g.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 27; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.closePath(); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 3; g.strokeStyle = "rgba(170,100,0,.6)"; g.stroke();
      });
      function makePts(n, tex, size, color, colors) {
        const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        let col = null; if (colors) { col = new Float32Array(n * 3).fill(1); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, color, transparent: true, depthWrite: false, vertexColors: !!colors, alphaTest: 0.03 }));
        pts.frustumCulled = false; pts.renderOrder = 3; ctx.add(pts);
        return { geo, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), n, i: 0, live: 0 };
      }
      const puff = makePts(240, dotTex, 0.42, 0xffffff), chunks = makePts(90, chunkTex, 0.3, 0xeaf3ff), stars = makePts(60, starTex, 0.5, 0xffffff, true);
      function emit(P, x, y, z, vx, vy, vz, life, r, g, b) {
        const i = P.i; P.i = (i + 1) % P.n; P.live = 2;
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz; P.life[i] = life;
        if (P.col) { P.col[i * 3] = r; P.col[i * 3 + 1] = g; P.col[i * 3 + 2] = b; P.geo.attributes.color.needsUpdate = true; }
      }
      function stepPts(P, dt, grav, drag) {
        if (!P.live) return;
        const p = P.pos, v = P.vel, L = P.life, dk = Math.exp(-dt * drag); let any = false;
        for (let i = 0; i < P.n; i++) {
          if (L[i] <= 0) continue;
          L[i] -= dt; any = true; const j = i * 3;
          v[j + 1] -= grav * dt; v[j] *= dk; v[j + 1] *= dk; v[j + 2] *= dk;
          p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
          if (p[j + 1] < 0.04 && v[j + 1] < 0) { p[j + 1] = 0.04; v[j] *= 0.5; v[j + 2] *= 0.5; v[j + 1] = 0; }
          if (L[i] <= 0) p[j + 1] = -9999;
        }
        P.geo.attributes.position.needsUpdate = true;
        if (!any) P.live--;
      }
      /** Snow burst: n puffs + chunks spraying out (dirZ pushes the spray back toward where the ball came from). */
      function burst(x, y, z, n, power, dirZ) {
        for (let i = 0; i < n; i++) emit(puff, x + U.rand(-0.1, 0.1), y + U.rand(-0.1, 0.1), z, U.rand(-1, 1) * power, U.rand(0.2, 1.4) * power, (U.rand(-0.6, 0.6) + dirZ * 0.7) * power, U.rand(0.35, 0.75));
        for (let i = 0; i < (n >> 1); i++) emit(chunks, x, y, z, U.rand(-1.2, 1.2) * power, U.rand(0.8, 2.2) * power, (U.rand(-0.5, 0.5) + dirZ) * power, U.rand(0.5, 0.9));
      }
      function starBurst(x, y, z) { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; emit(stars, x, y, z, Math.cos(a) * 2.4, Math.sin(a) * 2.4 + 1.2, U.rand(0.2, 1), 0.7, 1, U.rand(0.75, 0.95), U.rand(0.2, 0.5)); } }

      /* ---------- snowballs: one InstancedMesh + one for their shadows ---------- */
      const balls = new THREE.InstancedMesh(E.geo("sb.ball", () => new THREE.IcosahedronGeometry(0.17, 1)), E.mat(0xffffff, { sparkle: false, fill: 0.22 }), NB);
      balls.frustumCulled = false; ctx.add(balls);
      const shads = new THREE.InstancedMesh(E.geo("blob", () => new THREE.CircleGeometry(1.25, 20)), E.blobMat(), NB);
      shads.frustumCulled = false; shads.renderOrder = 1; ctx.add(shads);
      const bOn = new Uint8Array(NB), bOwn = new Uint8Array(NB), bF = new Float32Array(NB * 10);   // x0 y0 z0 vx vy vz t x y z
      const packBall = E.mesh(E.geo("sb.ball", null), E.mat(0xffffff, { sparkle: false, fill: 0.22 })); packBall.visible = false; ctx.add(packBall);
      function spawnBall(own, x0, y0, z0, tx, ty, tz, T) {
        let i = 0; for (; i < NB; i++) if (!bOn[i]) break;
        if (i === NB) i = U.randi(0, NB - 1);
        bOn[i] = 1; bOwn[i] = own; const o = i * 10;
        bF[o] = x0; bF[o + 1] = y0; bF[o + 2] = z0; bF[o + 3] = (tx - x0) / T; bF[o + 4] = (ty - y0 + 0.5 * GRAV * T * T) / T; bF[o + 5] = (tz - z0) / T;
        bF[o + 6] = 0; bF[o + 7] = x0; bF[o + 8] = y0; bF[o + 9] = z0;
      }
      const hideM = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);

      /* ---------- the other kids ---------- */
      const foes = FOE_X.map((x, i) => {
        const k = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: E.world });
        k.place(x, FOE_Z, 0); k.root.position.y = DOWN_Y;
        return { k, home: x, x, y: DOWN_Y, st: "down", t: 1.2 + i * 1.1, thrown: true, throwAt: 0, wind: 0 };
      });

      /* ---------- the player's kid: crouch / pack / side-step pose on top of the normal animation ---------- */
      const proto = SD.Kid.Kid.prototype;
      let px = 0, pxT = 0, duckAmt = 0, moveAmt = 0, buildCrouch = 0;
      function crouchPose(k) {
        const d = Math.max(duckAmt, buildCrouch);
        if (d > 0.01) {
          const pat = Math.sin(k.t * 11) * 0.28;
          k.body.position.y -= 0.88 * d;
          k.legs[0].rotation.x = k.legs[0].rotation.x * (1 - d) - 1.5 * d; k.legs[1].rotation.x = k.legs[1].rotation.x * (1 - d) - 1.5 * d;
          const lean = k.torso.rotation.x + 0.5 * d; k.torso.rotation.x = lean; k.torso.position.z = -Math.sin(lean) * 0.7;
          if (!k.act) for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; k.arms[i].rotation.set((-1.05 + (i ? pat : -pat)) * d, 0, s * 0.35 * d); }
          k.head.rotation.x += 0.15 * d;
        }
        if (moveAmt > 0.02) { const s = Math.sin(k.t * 15) * 0.55 * moveAmt * (1 - d * 0.6); k.legs[0].rotation.x += s; k.legs[1].rotation.x -= s; k.body.position.y += Math.abs(Math.cos(k.t * 15)) * 0.05 * moveAmt; }
      }
      kid.act = null; kid.place(0, BUILD_Z, 0);
      let walking = false;
      kid.update = function (dt) { proto.update.call(this, dt); crouchPose(this); };

      /* ---------- DOM: Duck button, splat overlay, floating +1 ---------- */
      const els = [];
      const el = (tag, css, parent) => { const d = document.createElement(tag); d.style.cssText = css; (parent || document.body).appendChild(d); if (!parent) els.push(d); return d; };
      const duckBox = el("div", "position:fixed;z-index:24;right:calc(env(safe-area-inset-right,0px) + 22px);bottom:calc(env(safe-area-inset-bottom,0px) + 22px);width:clamp(132px,12.5vw,184px);aspect-ratio:1;display:none;touch-action:none;user-select:none;-webkit-user-select:none;");
      const duckRing = el("div", "position:absolute;inset:0;border-radius:50%;background:rgba(255,255,255,.35);box-shadow:0 6px 18px rgba(22,40,92,.25);", duckBox);
      const duckBtn = el("button", "position:absolute;inset:11%;min-height:0;padding:0;border-radius:50%;display:flex;flex-direction:column;gap:2px;touch-action:none;color:#fff;text-shadow:0 2px 0 rgba(10,40,100,.55);background:linear-gradient(180deg,#7cc4ff 0%,#3a8ee6 55%,#2867b8 100%);box-shadow:0 6px 0 var(--ink), inset 0 3px 0 rgba(255,255,255,.45), inset 0 -5px 0 rgba(0,30,90,.25);", duckBox);
      duckBtn.className = "btn"; duckBtn.setAttribute("aria-label", "Duck (hold)");
      duckBtn.innerHTML = '<span aria-hidden="true" style="font-size:1.35em;line-height:1">⬇</span><span>Duck</span>';
      const splat = el("div", "position:fixed;inset:0;z-index:23;pointer-events:none;opacity:0;");
      const floatLayer = el("div", "position:fixed;inset:0;z-index:23;pointer-events:none;overflow:hidden;");
      const floats = []; for (let i = 0; i < 6; i++) floats.push(el("div", "position:absolute;left:0;top:0;opacity:0;font:800 clamp(30px,3vw,48px)/1 var(--display,sans-serif);color:#fff;text-shadow:0 3px 0 #1d6fd1,0 0 12px rgba(29,111,209,.5);white-space:nowrap;", floatLayer));
      let floatI = 0, splatT = 0;
      function floatText(text, x, y, z, color) {
        v3.set(x, y, z).project(E.camera); const d = floats[floatI]; floatI = (floatI + 1) % floats.length;
        d.textContent = text; d.style.color = color || "#fff";
        d.style.transition = "none"; d.style.opacity = "1"; d.style.transform = `translate(${(v3.x + 1) / 2 * W()}px,${(1 - v3.y) / 2 * H()}px) translate(-50%,-50%) scale(.6)`;
        void d.offsetWidth;
        d.style.transition = "transform .9s cubic-bezier(.2,1.4,.4,1), opacity .5s ease .55s"; d.style.opacity = "0";
        d.style.transform = `translate(${(v3.x + 1) / 2 * W()}px,${(1 - v3.y) / 2 * H() - 70}px) translate(-50%,-50%) scale(1.1)`;
      }
      function showSplat() {
        const side = U.randi(0, 2), along = U.rand(34, 80);        // left, right or bottom edge (the HUD and banner sit on top)
        const cx = side === 0 ? 5 : side === 1 ? 95 : U.rand(25, 70), cy = side === 2 ? 97 : along;
        const top = [], under = [], R = U.rand(30, 38);
        const blob = (x, y, r) => {
          const at = `circle at ${x.toFixed(1)}% ${y.toFixed(1)}%`;
          top.push(`radial-gradient(${at}, #ffffff 0, #f7fbff ${(r * 0.5).toFixed(1)}vmin, #e4eefc ${(r * 0.72).toFixed(1)}vmin, rgba(228,238,252,0) ${(r * 0.76).toFixed(1)}vmin)`);
          under.push(`radial-gradient(circle at ${(x + 0.4).toFixed(1)}% ${(y + 0.9).toFixed(1)}%, rgba(92,130,190,.55) ${(r * 0.66).toFixed(1)}vmin, rgba(92,130,190,0) ${(r * 0.86).toFixed(1)}vmin)`);
        };
        blob(cx, cy, R);
        for (let i = 0; i < 5; i++) { const a = U.rand(0, Math.PI * 2), d = R * U.rand(0.42, 0.62); blob(U.clamp(cx + Math.cos(a) * d * 0.6, -4, 104), U.clamp(cy + Math.sin(a) * d, -4, 104), R * U.rand(0.32, 0.46)); }
        for (let i = 0; i < 6; i++) { const a = U.rand(0, Math.PI * 2), d = R * U.rand(0.95, 1.5); blob(U.clamp(cx + Math.cos(a) * d * 0.6, -4, 104), U.clamp(cy + Math.sin(a) * d, -4, 104), U.rand(2.5, 6)); }
        splat.style.background = top.concat(under, [`radial-gradient(circle at ${cx}% ${cy}%, rgba(170,200,240,.35) 0, rgba(170,200,240,0) ${(R * 1.9).toFixed(1)}vmin)`]).join(",");
        splatT = 2.4;      // faded by the frame loop (game clock, so it also holds still while paused)
      }

      /* ---------- aim: reticle sprite + dotted arc ---------- */
      const retTex = E.canvasTex(128, 128, (g) => {
        g.translate(64, 64); g.lineCap = "round";
        const ring = (w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.stroke(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * 30, Math.sin(a) * 30); g.lineTo(Math.cos(a) * 54, Math.sin(a) * 54); g.stroke(); } };
        ring(15, "rgba(29,43,79,.85)"); ring(7, "#ffffff"); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
      });
      const ret = new THREE.Sprite(new THREE.SpriteMaterial({ map: retTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false }));
      ret.renderOrder = 10; ret.visible = false; ret.scale.setScalar(1.1); ctx.add(ret);
      const ARC_N = 16, arcPos = new Float32Array(ARC_N * 3), arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPos, 3));
      const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ size: 0.26, map: dotTex, color: 0x3d8bff, transparent: true, depthTest: false, depthWrite: false, opacity: 0.95 }));
      arc.frustumCulled = false; arc.renderOrder = 9; arc.visible = false; ctx.add(arc);
      const aim = { x: 0, y: 1.5, z: FOE_Z, foe: -1, show: 0 };
      const handX = () => px - 0.36, handY = 2.25, handZ = KID_Z - 0.35;
      const throwTime = (tx, tz) => U.clamp(0.38 + Math.hypot(tx - handX(), tz - handZ) * 0.03, 0.45, 0.85);
      function toScreenY(x, y, z) { v3.set(x, y, z).project(E.camera); return v3; }
      /** Where a pointer ray should send the snowball (with aim assist onto kids that are up). */
      function aimAt(e) {
        const R = (young ? 0.13 : 0.1) * H(); let best = -1, bd = R * R;
        for (let i = 0; i < foes.length; i++) {
          const f = foes[i]; if (f.y < -0.75 || f.st === "hit") continue;
          const p = toScreenY(f.x, f.y + 1.7, FOE_Z), sx = (p.x + 1) / 2 * W(), sy = (1 - p.y) / 2 * H(), d = (sx - e.x) * (sx - e.x) + (sy - e.y) * (sy - e.y) * 0.6;
          if (d < bd) { bd = d; best = i; }
        }
        aim.foe = best;
        if (best >= 0) { const f = foes[best]; aim.x = f.x; aim.y = f.y + 1.65; aim.z = FOE_Z; return; }
        const o = e.ray.origin, d = e.ray.direction;
        let x, y, z;
        if (d.z < -1e-4) { const t = (FW_Z - o.z) / d.z; x = o.x + d.x * t; y = o.y + d.y * t; z = FW_Z; } else { x = o.x + d.x * 30; y = 4.5; z = FW_Z; }
        if (y < 0 && d.y < -1e-4) { const t = -o.y / d.y; x = o.x + d.x * t; y = 0; z = o.z + d.z * t; }
        if (y > 4.5) y = 4.5;
        aim.x = U.clamp(x, -11, 11); aim.y = y; aim.z = Math.min(z, WALL_Z - 1.5);
      }
      function drawAim() {
        const T = throwTime(aim.x, aim.z), x0 = handX(), z0 = handZ, vx = (aim.x - x0) / T, vz = (aim.z - z0) / T, vy = (aim.y - handY + 0.5 * GRAV * T * T) / T;
        for (let j = 0; j < ARC_N; j++) { const t = T * (j + 1) / (ARC_N + 1); arcPos[j * 3] = x0 + vx * t; arcPos[j * 3 + 1] = handY + vy * t - 0.5 * GRAV * t * t; arcPos[j * 3 + 2] = z0 + vz * t; }
        arcGeo.attributes.position.needsUpdate = true;
        ret.position.set(aim.x, aim.y, aim.z);
        ret.material.color.setHex(aim.foe >= 0 ? 0xff5a6a : 0xffffff);
      }

      /* ---------- state ---------- */
      let phase = "build", T = 0, timeLeft = 0, buildLeft = BUILD_S, blocksLeft = BUILD_BLOCKS, bonus = false;
      let ammo = AMMO_MAX, packT = 0, cd = 0, queued = false, throwQ = -1, qx = 0, qy = 0, qz = 0;
      let hits = 0, taken = 0, blocked = 0, correct = 0, total = 0, bonusSecs = 0, regenT = 3, hintT = 0, lastClock = -1, ended = false;
      let roundDone = null, buildDone = null, ringStep = -1;
      const built = [0, 0, 0, 0, 0, 0, 0];
      const keys = { l: false, r: false, duck: false }; let btnDuck = false, ptr = null;
      const isDucking = () => (phase === "fight" || phase === "pre") && (HOOK && HOOK.duck != null ? !!HOOK.duck : keys.duck || btnDuck);
      const report = (extra) => { if (HOOK) HOOK.state = { phase, time: +timeLeft.toFixed(1), hits, taken, blocked, ammo, duck: isDucking(), blocksLeft, correct, total, bonusSecs, calm, extra: extra || "" }; };
      let chipMode = "";
      const ball = (on) => `<i style="display:inline-block;width:.78em;height:.78em;margin:0 .07em;border-radius:50%;vertical-align:-.08em;${on ? "background:radial-gradient(circle at 34% 30%,#fff 0 30%,#d3e3f8 62%,#8fb0de 100%);box-shadow:0 0 0 2.5px #1d2b4f,0 2px 0 2.5px #1d2b4f" : "transform:scale(.62);background:rgba(29,43,79,.16)"}"></i>`;
      function chips() {
        const mode = phase === "build" ? "b" : "f";
        if (mode !== chipMode) { chipMode = mode; ctx.chips(null); }
        if (phase === "build") ctx.chips([{ id: "time", icon: "⏱️", value: UI.clock(buildLeft), warn: buildLeft <= 5 }, { id: "blocks", icon: "🧊", value: blocksLeft, label: "blocks" }]);
        else ctx.chips([{ id: "time", icon: "⏱️", value: UI.clock(timeLeft), warn: phase === "fight" && timeLeft <= 10 }, { id: "hits", icon: "🎯", value: hits, label: "hits" }, { id: "ammo", icon: "", value: "", warn: ammo === 0 }]);
        const a = document.querySelector('#gameChips [data-id="ammo"]');
        if (a) { let h = ""; for (let i = 0; i < AMMO_MAX; i++) h += ball(i < ammo); a.innerHTML = h + (ammo ? "" : ' <span class="lbl">Duck!</span>'); a.setAttribute("aria-label", ammo + " snowballs"); }
      }
      function hint(text, speak) { if (T < hintT) return; hintT = T + 2.6; ctx.banner(text, 2200, speak ? text : undefined); }

      /* ---------- build phase ---------- */
      const plusTex = E.canvasTex(128, 128, (g) => {
        g.fillStyle = "rgba(29,43,79,.9)"; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#3fbf6f"; g.beginPath(); g.arc(64, 60, 50, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.moveTo(64, 34); g.lineTo(64, 86); g.moveTo(38, 60); g.lineTo(90, 60); g.stroke();
      });
      const plusMat = new THREE.SpriteMaterial({ map: plusTex, transparent: true, depthWrite: false });
      const plus = []; for (let c = 0; c < COLS; c++) { const s = new THREE.Sprite(plusMat); s.scale.setScalar(0.62); s.renderOrder = 8; ctx.add(s); plus.push(s); }
      function placePlus() { for (let c = 0; c < COLS; c++) { const s = plus[c], n = mine.cols[c].length; s.visible = phase === "build" && n < MAXH && blocksLeft > 0; s.position.set(spotX(c), n * BH + 0.55, WALL_Z); } }
      function packAt(c, quiet) {
        if (blocksLeft <= 0 || !addBlock(mine, c, 0)) return false;
        blocksLeft--; built[c]++;
        burst(spotX(c), mine.cols[c].length * BH, WALL_Z, 8, 1.4, 0.3);
        if (!quiet) { sfx("crunch"); pxT = U.clamp(spotX(c), -XMAX, XMAX); buildCrouch = 1; }
        placePlus(); chips(); report("pack");
        if (blocksLeft === 0 && phase === "build") ctx.banner("All 14 blocks packed! Tap Ready!", 2400, true);
        return true;
      }
      function tapBuild(x, y) {
        let best = -1, bd = Math.pow(0.11 * H(), 2);
        for (let c = 0; c < COLS; c++) {
          const n = mine.cols[c].length; if (n >= MAXH) continue;
          for (let j = 0; j < 2; j++) {        // the column itself, or its green + above it
            const p = toScreenY(spotX(c), j ? n * BH + 0.55 : n * BH * 0.5 + 0.2, WALL_Z), sx = (p.x + 1) / 2 * W(), sy = (1 - p.y) / 2 * H();
            const d = (sx - x) * (sx - x) + (sy - y) * (sy - y);
            if (d < bd) { bd = d; best = c; }
          }
        }
        if (best >= 0) packAt(best);
        else if (blocksLeft > 0) hint("Tap a green + to pack a block.");
      }
      function finishBuild() {
        if (phase !== "build") return;
        phase = "pre"; ctx.actions([]);
        let extra = 0;
        while (blocksLeft > 0) {      // leftover blocks go on the lowest spots, middle first
          let c = -1;
          for (const o of [3, 2, 4, 1, 5, 0, 6]) if (mine.cols[o].length < MAXH && (c < 0 || mine.cols[o].length < mine.cols[c].length)) c = o;
          if (c < 0) break;
          addBlock(mine, c, extra * 0.06); built[c]++; blocksLeft--; extra++;
        }
        placePlus();
        // the kid walks around the end of the wall to the inside of the fort
        walking = true;
        kid.walkTo(4.45, BUILD_Z).then(() => ctx.alive && kid.walkTo(4.45, KID_Z)).then(() => ctx.alive && kid.walkTo(0, KID_Z)).then(() => { walking = false; px = pxT = 0; kid.faceTo(Math.PI); });
        if (buildDone) buildDone(extra);
      }

      /* ---------- fighting ---------- */
      function requestThrow() {
        if (phase !== "fight") return;
        if (isDucking()) { hint("Let go of Duck to throw!"); return; }
        if (ammo <= 0) { hint("Out of snowballs! Hold Duck to make more.", true); wiggleDuck(); return; }
        if (cd > 0 || throwQ >= 0) { queued = true; return; }
        doThrow();
      }
      function doThrow() {
        queued = false; ammo--; cd = COOL; throwQ = 0.2; qx = aim.x; qy = aim.y; qz = aim.z;
        kid.react("throw"); kid.faceTo(Math.atan2(qx - px, qz - KID_Z));
        aim.show = Math.max(aim.show, 0.35); chips(); report("throw");
      }
      function autoAim() { let best = -1, bd = 1e9; for (let i = 0; i < foes.length; i++) { const f = foes[i]; if (f.y < -0.5 || f.st === "hit") continue; const d = Math.abs(f.x - px); if (d < bd) { bd = d; best = i; } } if (best < 0) { aim.x = px; aim.y = 1.2; aim.z = FW_Z; aim.foe = -1; } else { const f = foes[best]; aim.x = f.x; aim.y = f.y + 1.65; aim.z = FOE_Z; aim.foe = best; } }
      function wiggleDuck() { duckBox.animate && duckBox.animate([{ transform: "scale(1)" }, { transform: "scale(1.14) rotate(-6deg)" }, { transform: "scale(1.1) rotate(6deg)" }, { transform: "scale(1)" }], { duration: 480 }); }
      function hitFoe(f, x, y, z) {
        f.st = "hit"; f.t = 0.8; hits++;
        f.k.react(Math.random() < 0.72 ? "oops" : "cheer");
        burst(x, y, z, 18, 2.2, 0.8); starBurst(x, y + 0.3, z);
        sfx("splat"); sfx("ding");
        floatText("+1", x, y + 0.9, z, "#ffffff");
        if (hits > 0 && hits % 2 === 0) setTimeout(() => ctx.alive && sfx("coin"), 180);
        chips(); report("hitFoe");
      }
      function playerHit(x, y, z) {
        taken++; showSplat(); sfx("splat"); kid.react("oops");
        burst(x, y, z, 14, 1.8, -0.5); report("hitMe");
      }
      function chipBlock(f, c, x, y, z, dirZ) {
        const col = f.cols[c]; if (!col.length) return;
        const top = col.length - 1; col[top]--;
        if (col[top] <= 0) { col.pop(); burst(x, y, z, 16, 2.0, dirZ); for (let i = 0; i < 6; i++) emit(chunks, x, y, z, U.rand(-2, 2), U.rand(2, 4), dirZ * U.rand(1, 2.5), 0.9); sfx("crunch"); }
        else { f.gp[c * MAXH + top] = 0.72; growing = true; burst(x, y, z, 11, 1.6, dirZ); sfx("bump"); }
        blocksDirty = true;
      }
      function stepBalls(dt) {
        const ducking = duckAmt > 0.55, myCol = colAt(px), wallOK = myCol >= 0 && mine.cols[myCol].length >= 2;
        for (let i = 0; i < NB; i++) {
          if (!bOn[i]) { balls.setMatrixAt(i, hideM); shads.setMatrixAt(i, hideM); continue; }
          const o = i * 10, pz = bF[o + 9];
          const t = (bF[o + 6] += dt), x = bF[o] + bF[o + 3] * t, y = bF[o + 1] + bF[o + 4] * t - 0.5 * GRAV * t * t, z = bF[o + 2] + bF[o + 5] * t;
          bF[o + 7] = x; bF[o + 8] = y; bF[o + 9] = z;
          let kill = false;
          if (bOwn[i] === 0) {                                    // the player's ball, flying toward -z
            const front = FW_Z + 0.42;
            if (pz > front && z <= front && y < wallH(theirs, x)) { chipBlock(theirs, colAt(x), x, y, front, 1); kill = true; }
            else for (let j = 0; j < foes.length && !kill; j++) {
              const f = foes[j]; if (f.y < -0.9 || f.st === "hit") continue;
              if (Math.abs(z - FOE_Z) < 0.55 && Math.abs(x - f.x) < (young ? 0.72 : 0.62) && y > f.y + 0.85 && y < f.y + 2.75) { hitFoe(f, x, y, z + 0.3); kill = true; }
            }
            if (!kill && z < -18) kill = true;
          } else {                                                // a ball thrown at the player, flying toward +z
            const front = WALL_Z - 0.42;
            if (pz < front && z >= front) {
              const c = colAt(x), h = wallH(mine, x), shield = ducking && wallOK && Math.abs(x - px) < 0.95;
              if (y < h || shield) { chipBlock(mine, shield ? myCol : c, x, Math.min(y, h), front, -1); if (shield) { blocked++; report("blocked"); } kill = true; }
            }
            if (!kill && pz < KID_Z && z >= KID_Z && phase === "fight" && Math.abs(x - px) < 0.68 && y > 0.2 && y < (ducking ? 1.45 : 2.75)) { playerHit(x, y, z); kill = true; }
            if (!kill && z > 14) kill = true;
          }
          if (!kill && y < 0.05) { burst(x, 0.08, z, 7, 1.0, 0); kill = true; }
          if (kill) { bOn[i] = 0; balls.setMatrixAt(i, hideM); shads.setMatrixAt(i, hideM); continue; }
          dummy.position.set(x, y, z); dummy.rotation.set(t * 9, t * 5, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); balls.setMatrixAt(i, dummy.matrix);
          const s = U.clamp(0.2 - y * 0.012, 0.08, 0.2);
          dummy.position.set(x, 0.03, z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(s, s, 1); dummy.updateMatrix(); shads.setMatrixAt(i, dummy.matrix);
        }
        balls.instanceMatrix.needsUpdate = true; shads.instanceMatrix.needsUpdate = true;
      }
      function foeThrow(f) {
        const spread = young ? 1.5 : bonus ? 0.95 : 1.25, T = young ? 1.45 : bonus ? 1.05 : 1.25;
        const tx = px + U.rand(-spread, spread), ty = duckAmt > 0.5 ? U.rand(0.8, 1.1) : U.rand(1.5, 1.9);
        spawnBall(1, f.x + 0.38, f.y + 2.2, FOE_Z + 0.35, tx, ty, KID_Z, T);
        sfx("whoosh");
      }
      function stepFoes(dt) {
        const live = phase === "fight";
        for (let i = 0; i < foes.length; i++) {
          const f = foes[i], k = f.k;
          f.t -= dt;
          if (f.st === "down") {
            if (f.y < DOWN_Y + 0.15 && Math.random() < dt * 0.6) f.x = U.clamp(f.home + U.rand(-0.75, 0.75), -3.6, 3.6);
            if (f.t <= 0 && live) {
              f.st = "up"; f.t = (calm ? U.rand(2.6, 4.0) : bonus ? U.rand(1.8, 2.6) : U.rand(2.2, 3.2)) + (young ? 0.5 : 0);
              f.thrown = calm; f.throwAt = f.t - (bonus ? U.rand(0.45, 0.8) : U.rand(0.6, 1.1)); f.wind = -1;
              if (Math.random() < 0.3) sfx("pop");
            }
          } else if (f.st === "up") {
            if (!f.thrown && f.t <= f.throwAt && f.wind < 0) { k.react("throw"); f.wind = 0.24; }
            if (f.wind >= 0) { f.wind -= dt; if (f.wind < 0) { f.thrown = true; if (live) foeThrow(f); } }
            if (calm && !k.act && Math.random() < dt * 0.35) k.react(Math.random() < 0.5 ? "wave" : "hop");
            if (f.t <= 0) { f.st = "down"; f.t = calm ? U.rand(1.0, 2.2) : bonus ? U.rand(0.9, 1.9) : U.rand(1.4, 2.8); }
          } else if (f.st === "hit") {
            if (f.t <= 0) { f.st = "down"; f.t = 2.0; }
          }
          const goal = f.st === "up" || (f.st === "hit" && f.t > 0.15) ? UP_Y : DOWN_Y;
          f.y += (goal - f.y) * Math.min(1, dt * (goal > f.y ? 11 : 8));
          k.faceTo(Math.atan2(px - f.x, KID_Z - FOE_Z) * 0.8);
          k.update(dt);
          k.root.position.set(f.x, f.y, FOE_Z);
        }
      }
      function regenEnemyFort(dt) {
        regenT -= dt; if (regenT > 0) return;
        regenT = bonus ? 3.0 : 4.0;
        for (let c = 0; c < COLS; c++) {
          const col = theirs.cols[c];
          if (col.length && col[col.length - 1] < theirs.hp) { col[col.length - 1] = theirs.hp; theirs.gp[c * MAXH + col.length - 1] = 0.6; growing = true; return; }
        }
        let worst = -1, gap = 0; for (let c = 0; c < COLS; c++) { const g = FOE_BASE[c] - theirs.cols[c].length; if (g > gap) { gap = g; worst = c; } }
        if (worst >= 0) addBlock(theirs, worst, 0);
      }
      function repairFort() {
        let n = 0;
        for (let c = 0; c < COLS; c++) {
          const col = mine.cols[c];
          for (let r = 0; r < col.length; r++) if (col[r] < mine.hp) { col[r] = mine.hp; mine.gp[c * MAXH + r] = 0.6; n++; }
          while (col.length < built[c]) { addBlock(mine, c, n * 0.07); n++; }
        }
        growing = true; blocksDirty = true; return n;
      }

      /* ---------- input ---------- */
      const onKey = (e) => {
        const down = e.type === "keydown", k = e.key;
        if (k === "ArrowLeft" || k === "a" || k === "A") { keys.l = down; e.preventDefault(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { keys.r = down; e.preventDefault(); }
        else if (k === "ArrowDown" || k === "s" || k === "S") { keys.duck = down; e.preventDefault(); }
        else if ((k === " " || k === "ArrowUp" || k === "w" || k === "W") && down && !e.repeat) {
          e.preventDefault();
          if (phase === "fight") { autoAim(); requestThrow(); } else if (phase === "build" && k === " ") finishBuild();
        }
      };
      const onBlur = () => { keys.l = keys.r = keys.duck = false; btnDuck = false; };
      window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlur);
      const duckOn = (e) => { e.preventDefault(); A.unlock(); btnDuck = true; try { duckBtn.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } };
      const duckOff = () => { btnDuck = false; };
      duckBtn.addEventListener("pointerdown", duckOn); duckBtn.addEventListener("pointerup", duckOff); duckBtn.addEventListener("pointercancel", duckOff);
      duckBtn.addEventListener("lostpointercapture", duckOff); duckBtn.addEventListener("contextmenu", (e) => e.preventDefault());
      ctx.onPointer((e) => {
        if (phase === "build") { if (e.type === "down") tapBuild(e.x, e.y); return; }
        if (phase !== "fight" && phase !== "pre") { ptr = null; return; }
        if (e.type === "down") {
          if (e.y > H() * 0.76) ptr = { slide: true, x: e.x, px0: pxT };
          else { ptr = { slide: false }; aimAt(e); aim.show = 99; drawAim(); }
        } else if (e.type === "move" && ptr) {
          if (ptr.slide) pxT = U.clamp(ptr.px0 + (e.x - ptr.x) * (2 * XMAX) / (0.45 * W()), -XMAX, XMAX);
          else { aimAt(e); drawAim(); }
        } else if (e.type === "up" && ptr) {
          if (!ptr.slide) { aimAt(e); drawAim(); aim.show = 0.4; if (phase === "fight") requestThrow(); }
          ptr = null;
        }
      });

      /* ---------- camera ---------- */
      const camBuild = () => ctx.camera([0.6 + px * 0.15, 5.0, KID_Z + 5.2], [0.1 + px * 0.1, 0.9, WALL_Z - 1.6]);
      const camFight = (snap) => { const k = walking ? kid.root.position.x : px; const d = duckAmt; ctx.camera([k * 0.5 + 2.2, 5.3 - d * 1.0, KID_Z + 7.0 - d * 0.7], [k * 0.3 - 0.25, 0.95 - d * 0.1, FOE_Z + 1.2], snap); };   // dips a little while ducking

      /* ---------- the frame loop ---------- */
      let autoT = 0, autoDuck = false;
      function autoplay(dt) {
        autoT -= dt;
        if (phase === "build") { if (autoT <= 0) { autoT = 0.25; if (blocksLeft > 0) { const order = [3, 2, 4, 1, 5, 0, 6, 3, 2, 4, 1, 5, 3, 2]; packAt(order[BUILD_BLOCKS - blocksLeft]); } else finishBuild(); } return; }
        if (phase !== "fight") return;
        if (ammo === 0) autoDuck = true; else if (ammo >= AMMO_MAX) autoDuck = false;
        keys.duck = autoDuck;
        if (!autoDuck && autoT <= 0) { autoT = U.rand(0.55, 1.0); autoAim(); if (aim.foe >= 0 || Math.random() < 0.3) { aim.y += U.rand(-0.3, 0.3); aim.show = 0.5; drawAim(); requestThrow(); } }
      }
      if (HOOK) HOOK.api = { hitMe: () => playerHit(px, 1.7, KID_Z - 0.3), ready: () => finishBuild(), end: () => { timeLeft = Math.min(timeLeft, 0.05); buildLeft = Math.min(buildLeft, 0.05); } };

      ctx.every((rdt) => {
        if (ended) return;
        const dt = rdt * TS; T += dt;
        if (HOOK && HOOK.auto) autoplay(dt);
        // player: slide, duck, pack, throw timers
        const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        if (kx && phase !== "build") pxT = U.clamp(pxT + kx * 4.2 * dt, -XMAX, XMAX);
        const ox = px; px += (pxT - px) * Math.min(1, dt * 9); if (Math.abs(pxT - px) < 0.002) px = pxT;
        moveAmt += ((Math.abs(px - ox) > dt * 0.4 ? 1 : 0) - moveAmt) * Math.min(1, dt * 10);
        const ducking = isDucking();
        duckAmt += ((ducking ? 1 : 0) - duckAmt) * Math.min(1, dt * 14);
        buildCrouch = Math.max(0, buildCrouch - dt * 2.6);
        if (!walking) { kid.root.position.x = px; if (!kid.act && throwQ < 0) kid.faceTo(phase === "build" ? 0 : Math.PI); }
        if (ducking && duckAmt > 0.7 && phase === "fight" && ammo < AMMO_MAX) {
          packT += dt;
          if (packT >= PACK_S) { packT -= PACK_S; ammo++; sfx("crunch"); chips(); report("pack"); if (ammo === AMMO_MAX) { packT = 0; floatText("Full!", px, 2.2, KID_Z, "#ffe066"); } }
        } else if (!ducking) packT = 0;
        packBall.visible = duckAmt > 0.5 && ammo < AMMO_MAX && phase === "fight";
        if (packBall.visible) { packBall.position.set(px + Math.sin(T * 11) * 0.03, 0.62 + duckAmt * 0.05, KID_Z - 0.62); packBall.scale.setScalar(0.45 + 0.6 * packT / PACK_S); }
        const step = ammo >= AMMO_MAX ? 20 : Math.round(packT / PACK_S * 20);
        if (step !== ringStep) { ringStep = step; duckRing.style.background = `conic-gradient(#ffffff ${step * 5}%, rgba(255,255,255,.35) 0)`; }
        duckBtn.style.filter = ducking ? "brightness(.9)" : ""; duckBtn.style.transform = ducking ? "translateY(5px)" : "";
        if (cd > 0) cd -= dt;
        if (throwQ >= 0) { throwQ -= dt; if (throwQ < 0) { spawnBall(0, handX(), handY, handZ, qx, qy, qz, throwTime(qx, qz)); sfx("whoosh"); } }
        if (queued && cd <= 0 && throwQ < 0) { if (phase === "fight" && ammo > 0 && !isDucking()) doThrow(); else queued = false; }
        if (splatT > 0) {
          splatT = Math.max(0, splatT - rdt);
          splat.style.opacity = splatT > 1.3 ? "1" : (splatT / 1.3).toFixed(3);
          splat.style.transform = splatT > 2.25 ? `scale(${(1 + (splatT - 2.25) * 0.8).toFixed(3)})` : "";
        }
        // aim visuals
        if (aim.show > 0) { aim.show -= dt; ret.visible = arc.visible = true; const pulse = 1 + Math.sin(T * 10) * 0.06; ret.scale.setScalar((aim.foe >= 0 ? 1.25 : 1.0) * pulse); ret.material.opacity = arc.material.opacity = Math.min(1, aim.show * 4); }
        else if (ret.visible) { ret.visible = arc.visible = false; }
        // phases
        if (phase === "build") {
          buildLeft -= dt;
          for (let c = 0; c < COLS; c++) plus[c].scale.setScalar(0.62 + Math.sin(T * 5 + c) * 0.05);
          if (Math.floor(buildLeft) !== lastClock) { lastClock = Math.floor(buildLeft); chips(); if (buildLeft <= 5 && buildLeft > 0) sfx("tick"); }
          if (buildLeft <= 0) finishBuild();
        } else if (phase === "fight") {
          timeLeft -= dt;
          if (Math.ceil(timeLeft) !== lastClock) { lastClock = Math.ceil(timeLeft); chips(); if (timeLeft <= 5 && timeLeft > 0) sfx("tick"); }
          regenEnemyFort(dt);
          if (timeLeft <= 0) { timeLeft = 0; phase = "over"; chips(); if (roundDone) { const r = roundDone; roundDone = null; r(); } }
        }
        stepFoes(dt); stepBalls(dt);
        stepPts(puff, dt, 5, 2.2); stepPts(chunks, dt, 12, 0.6); stepPts(stars, dt, 3, 2.5);
        flushBlocks(dt);
        if (phase === "build") camBuild(); else camFight(false);
        if (HOOK && Math.floor(T * 4) !== Math.floor((T - dt) * 4)) report();
      });

      /* ---------- the flow ---------- */
      const wait = (s) => ctx.wait(s / TS);
      function fight(secs, isBonus) {
        bonus = isBonus; timeLeft = secs; lastClock = -1; phase = "fight"; cd = 0;
        for (let i = 0; i < foes.length; i++) { foes[i].st = "down"; foes[i].t = 0.4 + i * 0.7; }
        chips(); report("fight");
        return new Promise((r) => { roundDone = r; });
      }
      async function countdown() {
        for (const n of ["3", "2", "1"]) { ctx.banner(n, 650); sfx("tick"); await wait(0.75); }
        ctx.banner("Go!", 900); sfx("ding");
      }
      function endRound() {
        sfx("buzzer"); kid.react("cheer"); ptr = null; aim.show = 0; keys.duck = false; btnDuck = false;
        for (let i = 0; i < foes.length; i++) { const f = foes[i]; f.st = "up"; f.t = 1.6; f.thrown = true; f.wind = -1; f.k.react(i === 1 ? "wave" : "cheer"); }
      }
      async function flow() {
        mine.gp.fill(1); placePlus(); chips(); report("build");
        ctx.camera([0.6, 5.0, KID_Z + 5.2], [0.1, 0.9, WALL_Z - 1.6], true);
        ctx.banner("Build your snow fort! Tap a green + to pack a block.", 4200, true);
        ctx.actions([{ label: "Ready!", kind: "green", onClick: () => finishBuild() }]);
        const extra = await new Promise((r) => { buildDone = r; if (phase !== "build") r(0); });
        sfx("cheer"); kid.react("cheer");
        ctx.banner(extra ? "We packed your last blocks for you. Great fort!" : "Great fort!", 2000, true);
        await wait(1.8);
        duckBox.style.display = "block";
        ctx.banner(calm ? "Tap a kid to throw! The other kids won't throw back." : "Tap to throw! Hold Duck to hide and make snowballs.", 4000, true);
        await wait(3.8);
        await countdown();
        await fight(ROUND1, false);
        endRound();
        ctx.banner("Time’s up! Question break!", 2600, "Time's up! Question break! Every right answer adds 20 seconds to the bonus round.");
        await wait(2.8);
        duckBox.style.display = "none"; phase = "quiz"; report("quiz");
        const r = await ctx.ask({ count: QN, retry: false });
        correct = r.correct || 0; total = r.total || QN;
        bonusSecs = bonusSeconds(correct); ammo = AMMO_MAX; timeLeft = bonusSecs; phase = "pre"; chips(); report("bonus");
        const fixed = repairFort();
        ctx.banner(`${correct} right! Bonus round: ${bonusSecs} seconds!`, 3200, true);
        if (fixed) sfx("sparkle");
        await wait(3.3);
        duckBox.style.display = "block";
        ctx.banner(fixed ? (calm ? "Your fort is fixed! Get ready!" : "Your fort is fixed! They throw faster now!") : (calm ? "Get ready!" : "They throw faster now!"), 2400, true);
        await wait(2.4);
        await countdown();
        await fight(bonusSecs, true);
        endRound(); phase = "end"; duckBox.style.display = "none";
        ctx.banner(hits >= 10 ? "What a snowball champ!" : "Great snowball fight!", 2400, true);
        A.sfx.cheer && setTimeout(() => ctx.alive && sfx("cheer"), 400);
        await wait(2.6);
        ended = true; report("results");
        const coins = Math.floor(hits / 2) + correct;
        ctx.finish({
          title: hits >= 10 ? "Snowball champ!" : hits >= 4 ? "Great throwing!" : "Nice snowball fight!",
          lines: [`Hits: ${hits}`, `Questions right: ${correct} of ${total}`, `Bonus round: ${bonusSecs} seconds`, calm ? "Calm Mode was on" : `Snowballs blocked by your fort: ${blocked}`].filter(Boolean),
          coins, score: hits * 10 + correct * 20
        });
      }

      ctx.snowballCleanup = () => {
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur);
        els.forEach((d) => d.remove());
        delete kid.update; kid.act = null; kid.root.position.y = 0;
        E.snowAt(0, 0);
      };
      return flow();
    },
    exit(ctx) { if (ctx.snowballCleanup) { ctx.snowballCleanup(); ctx.snowballCleanup = null; } }
  });
})(window.SD);
