/* Mini-game: Snowball Fight.  Spec: DESIGN.md "Game 1: Snowball Fight" + DESIGN_v2 "Game 1".
   Question pattern: TIME BANK. Build the fort (~30 s) -> round 1 (teacher setting 60/90/120 s) -> question break
   (ctx.settings.qCount questions, one try each) -> bonus round of 2 minutes x share right, 20 s at least -> results.

   Controls: tap the field to throw in an arc (0.5 s cooldown; press-and-drag shows the aim and the arc first).
   Hold the big Duck button (or S) to hide behind the wall: while ducking the kid packs a snowball every 0.6 s
   (up to 6). Drag along the bottom of the screen (or A/D) to slide along the fort. The arrow keys move the aim and
   Space / W throws there, with the same aim assist as a tap (a mouse sets the aim, too). In Calm Mode, with switch
   scanning and in grades 1-2 Space finds the nearest kid by itself, once per 0.9 s; there the arrows slide and duck.
   Ducking blocks hits when the wall in front has 2 or more blocks. 5 blocked snowballs earn a Mega Power Snowball.
   A hit on the player: 0.8 s of shaking off snow (no throwing, no packing) and the hit streak ends.
   Calm Mode (ctx.settings.calmMode): the other kids pop up as targets but never throw.
   Coins and stars come from the questions; hits and decoys are pickups (SD.Games.REWARDS). 10 hits = the "Sharp Thrower" ribbon.

   Look (visual review R2a + R6/AAA upgrades): over-the-shoulder fight camera (the game narrows the camera to 34 degrees and puts it
   back on exit), sticker readouts (+1, Splat!, hit milestones), hit-stop + shake + snow burst on every hit,
   a side camera while ducking that shows the hands packing the ball, hit-streak Mega Power Snowballs (every 3 hits),
   Ice-Reinforced fort blocks, a Snowman Decoy bonus target, a gold BONUS chip in the bonus round and a victory pose.

   Drawing: both forts are ONE InstancedMesh (only built blocks are drawn), all snowballs ONE InstancedMesh (only the
   ones in the air), their ground shadows one more, puffs / chunks / stars are THREE.Points. Kids that are down
   behind their wall are hidden. No allocations in the frame loop.

   Test hook (harmless when unset): window.SD_SNOW_TEST = { time: 4, auto: true, duck: true|false|undefined }
     time = game-clock multiplier, auto = autoplay (packs the fort, throws, ducks for snowballs),
     duck = force ducking on/off. The game writes progress to SD_SNOW_TEST.state and puts helpers on
     SD_SNOW_TEST.api: hitMe() (a hit on the player), hitFoe(i) (a hit on kid i), aim(x, y) (show the aim at a
     screen point), throwAt(x, y), ready() (end the build phase), end() (end the current round). */
(function (SD) {
  "use strict";
  const KID_Z = 4.9, WALL_Z = 3.55, FW_Z = -3.7, FOE_Z = -4.85;     // player kid, player wall, enemy wall, enemy kids
  const SPOT = 1.12, BH = 0.6, COLS = 7, MAXH = 3, XMAX = 3.4;
  const GRAV = 14, NB = 30, DOWN_Y = -2.4, UP_Y = 0.12, PEEK_Y = -1.48, FOE_S = 1.15, FOV = 34;
  const FOE_X = [-2.6, 0, 2.6], FOE_BASE = [2, 3, 2, 2, 2, 3, 2];
  const PACK_S = 0.6, AMMO_MAX = 6, COOL = 0.5, BUILD_S = 30, BUILD_BLOCKS = 14;
  const INK = "#1d2b4f", GOLD = "#ffd23f";
  const spotX = (c) => (c - 3) * SPOT;
  const colAt = (x) => { const c = Math.round(x / SPOT + 3); return c >= 0 && c < COLS && Math.abs(x - spotX(c)) <= 0.62 ? c : -1; };
  const backOut = (t) => { if (t <= 0) return 0.001; if (t >= 1) return 1; const s = 1.9, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; };

  // The rules of the match, in one place.
  const RULES = {
    round1: 60,                        // seconds of the first round (a teacher may choose 90 or 120)
    bonusFull: 120, bonusLeast: 20,    // seconds of the bonus round with everything right, and at least
    autoCool: 0.9,                     // seconds between throws that aim by themselves
    blocksPerMega: 5,                  // snowballs blocked by the fort for one Mega Power Snowball
    shakeOff: 0.8                      // seconds of shaking off snow after a hit
  };
  /** Bonus seconds for a share of right answers, 0 to 1 (one child's, or later a group's average). Exported so tests can check it. */
  function bonusSeconds(share) { return Math.max(RULES.bonusLeast, Math.round(RULES.bonusFull * Math.min(1, share || 0))); }
  const SHARP_HITS = 10;   // hits for the "Sharp Thrower" ribbon (throwing has its own prize; stars are for answers)

  /** One chunky packed-snow block: sculpted hand-cut snow brick with crisp bevels, subtle organic chisel texture,
      deeper cool-blue recessed contact seam AO shading, and a bright snow cap so stacked blocks read as distinct bricks. */
  function blockGeo(E, THREE) {
    return E.geo("sb.block6", () => {
      const w = 1.02, h = 0.56, d = 0.82, r = 0.085, ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
      const g = new THREE.BoxGeometry(w, h, d, 6, 4, 4), p = g.attributes.position, n = g.attributes.normal, col = [];
      const cL = new THREE.Color(0x5e7cb2), cA = new THREE.Color(0x98b4e0), cS = new THREE.Color(0xd8e8fb), cB = new THREE.Color(0xffffff), c = new THREE.Color();
      const cl = (v, a) => (v < -a ? -a : v > a ? a : v);
      // grid snaps near face edges so every edge gets a crisp two-step chiseled bevel
      const snap = (v, half, inner) => { const a = Math.abs(v), q = a / half; return q > 0.99 ? v : q > 0.45 ? Math.sign(v) * inner : v * 0.55; };
      for (let i = 0; i < p.count; i++) {
        const x0 = snap(p.getX(i), w / 2, ix), y0 = snap(p.getY(i), h / 2, iy), z0 = snap(p.getZ(i), d / 2, iz);
        const cx = cl(x0, ix), cy = cl(y0, iy), cz = cl(z0, iz);
        let nx = x0 - cx, ny = y0 - cy, nz = z0 - cz; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
        const chisel = Math.sin(x0 * 11.3 + z0 * 7.1 + y0 * 5.3) * Math.cos(z0 * 9.7 - x0 * 4.3);
        const rr = r * (1 + 0.16 * chisel);
        const bump = 0.012 * Math.sin(x0 * 14.2 - y0 * 8.4 + z0 * 6.9);
        const px = cx + nx * rr + nx * bump, py = cy + ny * rr + (ny > 0.25 ? Math.abs(bump) * 0.8 : bump * 0.4), pz = cz + nz * rr + nz * bump;
        p.setXYZ(i, px, py, pz); n.setXYZ(i, nx, ny, nz);
        const t = Math.min(1, Math.max(0, (py + h / 2) / h));
        if (t < 0.18) c.copy(cL).lerp(cA, t / 0.18); else c.copy(cA).lerp(cS, Math.pow((t - 0.18) / 0.82, 0.78));
        c.lerp(cB, Math.min(1, Math.max(0, (ny - 0.35) / 0.55)));          // bright snow cap on top face & bevel
        const texShade = 0.96 + 0.04 * chisel;
        col.push(c.r * texShade, c.g * texShade, c.b * texShade);
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere(); return g;
    });
  }

  SD.Games.register({
    id: "snowball", name: "Snowball Fight", icon: "❄️", color: 0xbfe0f7, status: "ready",
    blurb: "Build a fort, then win the snowball fight!",
    bonusSeconds, RULES,
    enter(ctx) {
      const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, S = ctx.Scenery, kid = ctx.kid, UI = ctx.UI;
      const HOOK = window.SD_SNOW_TEST || null, TS = (HOOK && +HOOK.time) || 1;
      const set = ctx.settings || {}, grade = ctx.grade || 3, young = grade <= 2, calm = !!set.calmMode, maxStars = young ? 3 : 5;
      const ROUND1 = [60, 90, 120].indexOf(+set.fightRound) >= 0 ? +set.fightRound : RULES.round1;
      const QN = U.clamp(+set.qCount || 5, 3, 5);
      const calmFx = !!E.reduceMotion;
      const selfAim = calm || young || !!(SD.Access && SD.Access.is && SD.Access.is("switchScan"));   // Space finds the nearest kid
      const sfx = (n, arg) => { const f = A.sfx[n]; if (f) try { f(arg); } catch (e) { /* audio is optional */ } };
      const W = () => window.innerWidth, H = () => window.innerHeight;
      const fov0 = E.camera.fov; E.camera.fov = FOV; E.camera.updateProjectionMatrix();

      /* ---------- scenery (static, a handful of draw calls) ---------- */
      ctx.add(S.ground(80));
      const mtn = S.mountains(); mtn.position.z = -8; ctx.add(mtn);
      ctx.add(S.forest([
        [-10.4, -2.2, 1.18], [-13.2, -7.4, 1.48], [-10.8, -12.6, 0.96], [-11.8, 3.2, 1.02], [-14.2, -16.5, 1.38],
        [10.8, -2.8, 1.26], [13.4, -8.6, 1.04], [10.6, -13.2, 1.52], [11.6, 2.6, 1.08], [14.0, -17.0, 1.32],
        [-8.4, -18.2, 1.36], [-6.2, -15.4, 0.92], [-3.8, -21.5, 1.58], [0.8, -23.0, 1.12], [4.4, -19.2, 1.46], [7.8, -15.8, 1.06]
      ]));
      ctx.add(S.drifts([[-8, -6, 2.2, 0.7, 1.4], [8.5, -5, 2.6, 0.8, 1.5], [-7.5, 7, 2, 0.6, 1.3], [8.2, 7.5, 2.4, 0.7, 1.4],
        [0, FW_Z - 2.4, 4.2, 0.35, 1.2, 0], [-4.7, WALL_Z + 0.1, 1.0, 0.3, 0.9], [4.7, WALL_Z + 0.1, 1.0, 0.3, 0.9],
        [-4.7, FW_Z, 1.0, 0.3, 0.9], [4.7, FW_Z, 1.0, 0.3, 0.9], [0, WALL_Z, 3.8, 0.22, 0.85, 0], [0, FW_Z, 3.8, 0.22, 0.85, 0],
        [-3.4, 0.2, 1.2, 0.3, 0.8], [3.6, 1.2, 1.0, 0.26, 0.7]]));
      (function decor() {
        const P = [], ball = (r) => new THREE.SphereGeometry(r, 8, 6), cyl = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 6);
        const m4 = new THREE.Matrix4(), ax = new THREE.Vector3(), ay = new THREE.Vector3(0, 0, 1), az = new THREE.Vector3(), sc = new THREE.Vector3();
        /** Sculpted beveled snow brick for turret battlements & skirt blocks. */
        const bevelBrick = (w, h, d, r) => {
          const g = new THREE.BoxGeometry(w, h, d, 3, 2, 2), p = g.attributes.position, n = g.attributes.normal;
          const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, cl = (v, a) => (v < -a ? -a : v > a ? a : v);
          for (let i = 0; i < p.count; i++) {
            const x0 = p.getX(i), y0 = p.getY(i), z0 = p.getZ(i), cx = cl(x0, ix), cy = cl(y0, iy), cz = cl(z0, iz);
            let nx = x0 - cx, ny = y0 - cy, nz = z0 - cz; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
            p.setXYZ(i, cx + nx * r, cy + ny * r, cz + nz * r); n.setXYZ(i, nx, ny, nz);
          }
          g.computeBoundingSphere(); return g;
        };
        /* a pennant: a thin triangle plate pointing along dir (a 3-sided prism, so it is solid from both sides) */
        const pennant = (x, y, z, col, dir, len, hgt) => {
          m4.makeBasis(ax.set(0, dir, 0), ay, az.set(dir, 0, 0)).scale(sc.set(hgt / 1.732, 1, len / 1.5)).setPosition(x + dir * len / 3, y, z);
          P.push({ g: new THREE.CylinderGeometry(1, 1, 0.035, 3), c: col, m: m4.clone() });
        };
        /* a hand-built corner tower: stepped packed-snow drums, sculpted crenellated snow-block battlements and a pennant */
        const tower = (x, z, col, dir, h) => {
          P.push({ g: new THREE.CylinderGeometry(0.50, 0.62, h * 0.54, 10), c: 0x9fb6de, c2: 0xe9f1fc, p: [x, h * 0.27, z] });
          P.push({ g: new THREE.CylinderGeometry(0.47, 0.51, h * 0.44, 10), c: 0xc2d5ef, c2: 0xffffff, p: [x, h * 0.76, z], r: [0, 0.3, 0] });
          P.push({ g: new THREE.CylinderGeometry(0.51, 0.48, 0.12, 10), c: 0xb7cbe9, c2: 0xf7fbff, p: [x, h - 0.04, z] });
          P.push({ g: new THREE.CylinderGeometry(0.43, 0.43, 0.06, 10), c: 0xd8e6fa, c2: 0xffffff, p: [x, h + 0.02, z] });
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2 + 0.26, mh = 0.20 + (i % 2 ? 0.03 : -0.01);
            P.push({ g: bevelBrick(0.24, mh, 0.17, 0.032), c: 0x9eb6df, c2: 0xffffff, p: [x + Math.cos(a) * 0.42, h + mh * 0.46, z + Math.sin(a) * 0.42], r: [0, -a + Math.PI / 2, 0] });
          }
          for (let i = 0; i < 3; i++) {
            const a = i * 2.1 + (dir > 0 ? 0.4 : 2.5);
            P.push({ g: bevelBrick(0.30, 0.20, 0.22, 0.036), c: 0x9ab2dc, c2: 0xf2f7ff, p: [x + Math.cos(a) * 0.50, 0.11, z + Math.sin(a) * 0.50], r: [0, -a, 0] });
          }
          P.push({ g: cyl(0.035, 0.045, 1.5), c: 0x5f3d24, c2: 0x9a6a3e, p: [x, h + 0.75, z] });
          P.push({ g: ball(0.07), c: 0xffcf4a, p: [x, h + 1.52, z] });
          pennant(x + dir * 0.03, h + 1.22, z, col, dir, 0.68, 0.40);
          pennant(x + dir * 0.03, h + 1.22, z + 0.02, 0xffffff, dir, 0.28, 0.18);
        };
        tower(-4.70, WALL_Z, 0x3f8fe0, 1, 1.45); tower(4.70, WALL_Z, 0x3f8fe0, -1, 1.25);
        tower(-4.75, FW_Z, 0xd93a48, 1, 1.3); tower(4.75, FW_Z, 0xd93a48, -1, 1.55);
        /* things kids leave around: a bucket of snow, a blue snow shovel leaning against the fort corner, lumps and boot prints */
        P.push({ g: new THREE.CylinderGeometry(0.24, 0.18, 0.34, 10), c: 0xb92d3c, c2: 0xe8505d, p: [4.0, 0.17, WALL_Z - 1.0] });
        P.push({ g: ball(0.22), c: 0xdbe7f8, c2: 0xffffff, p: [4.0, 0.33, WALL_Z - 1.0], s: [1, 0.6, 1] });
        (function leanedShovel() {
          const base = new THREE.Vector3(-3.35, 0.025, FW_Z + 0.58);
          const up = new THREE.Vector3(-0.46, 1.0, -0.22).normalize();
          const right = new THREE.Vector3(1, 0, 0.25).normalize();
          const fwd = new THREE.Vector3().crossVectors(right, up).normalize();
          right.crossVectors(up, fwd).normalize();
          const sm = new THREE.Matrix4().makeBasis(right, up, fwd).setPosition(base);
          const addS = (g, c, c2, lx, ly, lz, rx) => {
            const lm = new THREE.Matrix4().makeRotationX(rx || 0).setPosition(lx, ly, lz);
            P.push({ g, c, c2, m: sm.clone().multiply(lm) });
          };
          addS(new THREE.BoxGeometry(0.42, 0.42, 0.036), 0x3a6ec2, 0x72a0ea, 0, 0.21, 0, 0);
          [-0.20, 0.20].forEach((sx) => addS(new THREE.BoxGeometry(0.03, 0.40, 0.075), 0x3462b0, 0x6290dc, sx, 0.21, 0.025, 0));
          addS(new THREE.BoxGeometry(0.06, 0.26, 0.06), 0x3462b0, 0x6290dc, 0, 0.34, 0.02, 0);
          addS(cyl(0.034, 0.034, 0.96), 0x8a5a34, 0xb98952, 0, 0.84, 0.015, 0);
          addS(cyl(0.028, 0.028, 0.16), 0x3a6ec2, 0x72a0ea, 0, 1.38, 0.015, Math.PI / 2);
          [-0.065, 0.065].forEach((sx) => addS(cyl(0.018, 0.018, 0.12), 0x3462b0, 0x6290dc, sx, 1.32, 0.015, 0));
        })();
        [[-2.2, 0.6, 0.36], [1.5, -0.4, 0.44], [2.9, 1.9, 0.3], [-0.6, -1.7, 0.34], [0.4, 1.6, 0.26], [-3.9, -1.9, 0.4], [3.8, -1.5, 0.34]].forEach(([x, z, r]) => P.push({ g: new THREE.SphereGeometry(r, 12, 8), c: 0xbfd2ee, c2: 0xffffff, p: [x, r * 0.1, z], s: [1.3, 0.6, 1] }));
        for (let i = 0; i < 14; i++) { const t = i / 13, x = -5.4 + t * 3.6 + Math.sin(t * 5) * 0.25, z = 1.6 - t * 3.4, sd = i % 2 ? 0.13 : -0.13; P.push({ g: ball(0.1), c: 0x9db6dc, c2: 0xb9cdea, p: [x + sd, 0.012, z], s: [0.8, 0.12, 1.5], r: [0, 0.75, 0] }); }
        const pile = (x, z) => { [[0, 0], [0.3, 0.05], [-0.28, 0.1], [0.05, 0.3], [0.14, 0.12]].forEach(([dx, dz], i) => P.push({ g: ball(0.17), c: 0xd5e3f6, c2: 0xffffff, p: [x + dx, i === 4 ? 0.42 : 0.15, z + dz] })); };
        pile(-4.55, WALL_Z + 0.88); pile(3.9, FW_Z - 0.9); pile(-2.2, FW_Z - 1.1);
        ctx.add(E.mesh(E.merge(P), E.vmat({ sparkle: false })));
      })();
      const sm = S.snowman(); sm.position.set(-7.1, 0, -9.2); sm.rotation.y = 0.45; ctx.add(sm);
      const sl = S.sled(); sl.position.set(-6.4, 0.06, -7.2); sl.rotation.y = 0.78; ctx.add(sl);
      const birds = S.birds(3); birds.position.set(2, 10, -22); ctx.add(birds);
      E.snowAt(0, -2);

      /* ---------- forts: one InstancedMesh for every block of both walls ---------- */
      const MAXB = 2 * COLS * MAXH;
      const blocks = new THREE.InstancedMesh(blockGeo(E, THREE), E.vmat({ sparkle: false }), MAXB);
      blocks.frustumCulled = false; ctx.add(blocks);
      const dummy = new THREE.Object3D(), tc = new THREE.Color(), v3 = new THREE.Vector3(), scr = { x: 0, y: 0, behind: false };
      for (let i = 0; i < MAXB; i++) blocks.setColorAt(i, tc.setRGB(1, 1, 1));
      function mkFort(i, z, hp, cr, cg, cb) {
        const n = COLS * MAXH, f = { i, z, hp, cols: [], gp: new Float32Array(n).fill(1), jx: new Float32Array(n), jz: new Float32Array(n), ry: new Float32Array(n), sz: new Float32Array(n), tint: new Float32Array(n * 3) };
        for (let c = 0; c < COLS; c++) f.cols.push([]);
        for (let k = 0; k < n; k++) { const row = k % MAXH; f.jx[k] = U.rand(-0.04, 0.04) + (row === 1 ? 0.07 : row === 2 ? -0.05 : 0); f.jz[k] = U.rand(-0.06, 0.06); f.ry[k] = U.rand(-0.09, 0.09); f.sz[k] = U.rand(0.95, 1.06); const t = U.rand(0.93, 1.02); f.tint[k * 3] = cr * t; f.tint[k * 3 + 1] = cg * t; f.tint[k * 3 + 2] = cb * t; }
        return f;
      }
      const mine = mkFort(0, WALL_Z, 3, 0.88, 0.94, 1.04), theirs = mkFort(1, FW_Z, 2, 0.9, 0.95, 1.04), forts = [mine, theirs];
      let blocksDirty = true, growing = false, bi = 0;
      function writeFort(f) {            // only built blocks get an instance; blocks.count = how many
        for (let c = 0; c < COLS; c++) {
          const col = f.cols[c]; let y = 0;
          for (let r = 0; r < col.length; r++) {
            const k = c * MAXH + r, hp = col[r], isIce = hp > f.hp;
            const ratio = Math.min(1, hp / f.hp), g = backOut(f.gp[k]), sy = (0.7 + 0.3 * ratio) * (isIce ? 1.04 : 1) * g, sxz = (0.8 + 0.2 * ratio) * Math.min(1.15, g) * f.sz[k] * (isIce ? 1.03 : 1);
            dummy.position.set(spotX(c) + f.jx[k], y + BH * sy * 0.5, f.z + f.jz[k]); dummy.rotation.set(0, f.ry[k] * (2 - ratio), 0); dummy.scale.set(sxz, sy, sxz);
            y += BH * sy * 0.94;
            const sh = 0.84 + 0.16 * ratio;
            if (isIce) tc.setRGB(0.42, 0.84, 1.0);
            else tc.setRGB(f.tint[k * 3] * sh, f.tint[k * 3 + 1] * sh, f.tint[k * 3 + 2] * sh);
            dummy.updateMatrix(); blocks.setMatrixAt(bi, dummy.matrix); blocks.setColorAt(bi, tc); bi++;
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
        blocksDirty = false; bi = 0; writeFort(mine); writeFort(theirs); blocks.count = bi;
        blocks.instanceMatrix.needsUpdate = true; if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
      }
      function addBlock(f, c, delay) { const col = f.cols[c]; if (col.length >= MAXH) return false; col.push(f.hp); f.gp[c * MAXH + col.length - 1] = -(delay || 0); growing = true; blocksDirty = true; return true; }
      const wallH = (f, x) => { const c = colAt(x); return c < 0 ? 0 : f.cols[c].length * BH * 0.94; };
      FOE_BASE.forEach((n, c) => { for (let r = 0; r < n; r++) addBlock(theirs, c, 0); });
      theirs.gp.fill(1);

      /* ---------- particles (one THREE.Points each) ---------- */
      const dotTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(250,253,255,.92)"); r.addColorStop(1, "rgba(235,245,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      const chunkTex = E.canvasTex(64, 64, (g) => { g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(60,90,150,.75)"; g.lineWidth = 5; g.beginPath(); g.moveTo(14, 20); g.lineTo(40, 10); g.lineTo(54, 30); g.lineTo(44, 52); g.lineTo(18, 48); g.closePath(); g.fill(); g.stroke(); });
      const starTex = E.canvasTex(64, 64, (g) => {
        g.translate(32, 32); g.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 27; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.closePath(); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 4; g.strokeStyle = "rgba(29,43,79,.85)"; g.stroke();
      });
      const trailTex = E.canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,255,255,0.92)");
        r.addColorStop(0.42, "rgba(210,235,255,0.45)");
        r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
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
      const puff = makePts(300, dotTex, 0.56, 0xffffff, true), chunks = makePts(100, chunkTex, 0.3, 0xeaf3ff), stars = makePts(72, starTex, 0.42, 0xffffff, true), trail = makePts(160, trailTex, 0.85, 0xffffff, true);   // point sizes ignore the narrow field of view: 0.7 is about 0.2 units here
      function emit(P, x, y, z, vx, vy, vz, life, r, g, b) {
        const i = P.i; P.i = (i + 1) % P.n; P.live = 2;
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz; P.life[i] = life;
        if (P.col) { P.col[i * 3] = r == null ? 1 : r; P.col[i * 3 + 1] = g == null ? 1 : g; P.col[i * 3 + 2] = b == null ? 1 : b; P.geo.attributes.color.needsUpdate = true; }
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
        for (let i = 0; i < n; i++) {
          const icy = i % 3 === 0, soft = i % 3 === 1;
          emit(puff, x + U.rand(-0.1, 0.1), y + U.rand(-0.1, 0.1), z, U.rand(-1, 1) * power, U.rand(0.2, 1.4) * power, (U.rand(-0.6, 0.6) + dirZ * 0.7) * power, U.rand(0.38, 0.78), icy ? 0.55 : soft ? 0.72 : 0.96, icy ? 0.90 : soft ? 0.94 : 0.99, 1.0);
        }
        for (let i = 0; i < (n >> 1); i++) emit(chunks, x, y, z, U.rand(-1.2, 1.2) * power, U.rand(0.8, 2.2) * power, (U.rand(-0.5, 0.5) + dirZ) * power, U.rand(0.5, 0.9));
      }
      /** A flat ring of snow that opens around an impact (in the screen plane for a kid, on the ground for a miss). */
      function ring(x, y, z, n, sp, flat) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; emit(puff, x, y, z, Math.cos(a) * sp, flat ? 0.5 : Math.sin(a) * sp + 0.6, flat ? Math.sin(a) * sp : 0.3, 0.42); } }
      function starBurst(x, y, z, n, gold) {
        n = n || 12;
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2, rad = U.rand(0.42, 0.58);
          emit(stars, x + Math.cos(a) * rad, y + 0.32 + Math.sin(a) * rad * 0.78, z + U.rand(0.05, 0.28), Math.cos(a) * 2.8, Math.sin(a) * 2.4 + 1.5, U.rand(0.2, 0.9), 0.72, 1, gold ? U.rand(0.78, 0.9) : U.rand(0.75, 1), gold ? U.rand(0.15, 0.3) : U.rand(0.2, 1));
        }
      }

      /* ---------- snowballs: one InstancedMesh + one for their shadows (only the balls in the air are drawn) ---------- */
      const balls = new THREE.InstancedMesh(E.geo("sb.ball", () => new THREE.IcosahedronGeometry(0.17, 1)), E.soft(new THREE.MeshLambertMaterial({ color: 0xf7fbff, emissive: 0x3b5888, emissiveIntensity: 0.28 }), { sparkle: false, fill: 0.35, snow: true }), NB);
      balls.frustumCulled = false; balls.count = 0; ctx.add(balls);
      const ballRims = new THREE.InstancedMesh(E.geo("sb.ballRim", () => new THREE.IcosahedronGeometry(0.205, 1)), E.basic(0x48a2f0, { side: THREE.BackSide, transparent: true, opacity: 0.68, depthWrite: false }), NB);
      ballRims.frustumCulled = false; ballRims.count = 0; ctx.add(ballRims);
      const shads = new THREE.InstancedMesh(E.geo("sb.blob12", () => new THREE.CircleGeometry(1.25, 12)), E.blobMat(), NB);
      shads.frustumCulled = false; shads.renderOrder = 1; shads.count = 0; ctx.add(shads);
      const bOn = new Uint8Array(NB), bOwn = new Uint8Array(NB), bMega = new Uint8Array(NB), bF = new Float32Array(NB * 10);   // x0 y0 z0 vx vy vz t x y z
      const packBallMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xf7fbff, emissive: 0x45608c, emissiveIntensity: 0.30 }), { sparkle: false, fill: 0.35, snow: true });
      const packBall = E.mesh(E.geo("sb.ball", null), packBallMat); packBall.visible = false; ctx.add(packBall);
      const auraTex = E.canvasTex(64, 64, (g) => {
        const r = g.createRadialGradient(32, 32, 10, 32, 32, 32);
        r.addColorStop(0, "rgba(38,128,228,0.68)");
        r.addColorStop(0.45, "rgba(86,178,255,0.46)");
        r.addColorStop(0.76, "rgba(155,218,255,0.18)");
        r.addColorStop(1, "rgba(195,235,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      });
      const megaAura = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTex, color: 0x9ee0ff, opacity: 0.85, transparent: true, depthWrite: false, depthTest: true }));
      megaAura.visible = false; megaAura.renderOrder = 3; ctx.add(megaAura);
      const glowTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,252,240,0.62)"); r.addColorStop(0.45, "rgba(180,232,255,0.22)"); r.addColorStop(1, "rgba(255,215,96,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      const megaGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6d8, opacity: 0.22, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      megaGlow.visible = false; megaGlow.renderOrder = 4; ctx.add(megaGlow);
      const megaRingGeo = E.geo("sb.megaRing5", () => {
        const parts = [
          { g: new THREE.TorusGeometry(0.295, 0.006, 6, 36), c: 0xf7cf48, c2: 0xfff4bd },
          { g: new THREE.TorusGeometry(0.258, 0.005, 6, 32), c: 0x8ad8ff, c2: 0xffffff, r: [0.74, 0.44, 0.28] },
          { g: new THREE.TorusGeometry(0.276, 0.0045, 6, 30), c: 0xffe47a, c2: 0xffffff, r: [-0.58, 0.64, -0.32] }
        ];
        const innerQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.74, 0.44, 0.28));
        const iv = new THREE.Vector3();
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3;
          parts.push({ g: new THREE.OctahedronGeometry(0.022, 0), c: i % 2 ? 0xffe885 : 0xb2ecff, c2: 0xffffff, p: [Math.cos(a) * 0.295, Math.sin(a) * 0.295, 0], r: [0, 0, a], s: [0.72, 1.45, 0.72] });
          iv.set(Math.cos(a + 0.35) * 0.258, Math.sin(a + 0.35) * 0.258, 0).applyQuaternion(innerQ);
          parts.push({ g: new THREE.OctahedronGeometry(0.018, 0), c: 0xfff6c4, c2: 0xffffff, p: [iv.x, iv.y, iv.z], r: [0.74, 0.44, 0.28 + a], s: [0.72, 1.38, 0.72] });
        }
        return E.merge(parts);
      });
      const megaRingMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xfff3cc, emissive: 0x996d18, emissiveIntensity: 0.4, vertexColors: true }), { sparkle: false, rim: 1.2, fill: 0.35, gloss: 1.2 });
      const megaRing = new THREE.Mesh(megaRingGeo, megaRingMat);
      megaRing.visible = false; megaRing.renderOrder = 5; ctx.add(megaRing);
      /* splat decals: ONE InstancedMesh of flat snow splats left on walls and on the ground (they shrink away after a while) */
      const ND = 14, DEC_S = 7;
      const decTex = E.canvasTex(128, 128, (g) => {
        const blob = (grow, fill) => { g.fillStyle = fill; g.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, r = 41 + 6 * Math.sin(a * 5 + 0.6) + 3 * Math.sin(a * 9) + grow; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r * 0.94); } g.closePath(); g.fill(); };
        g.lineJoin = "round"; blob(6, "rgba(120,152,208,.4)"); blob(2, "rgba(184,206,240,.95)"); blob(-4, "#ffffff");
        g.fillStyle = "rgba(170,196,236,.9)"; [[18, 22, 7], [108, 30, 6], [112, 100, 8], [22, 104, 6]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
        g.fillStyle = "#fff"; [[18, 22, 4.5], [108, 30, 3.5], [112, 100, 5.5], [22, 104, 3.5]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
        g.fillStyle = "rgba(150,180,228,.55)"; g.beginPath(); g.ellipse(72, 76, 20, 13, 0.5, 0, Math.PI * 2); g.fill();
      });
      const decals = new THREE.InstancedMesh(E.geo("sb.decal", () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ map: decTex, transparent: true, depthWrite: false, alphaTest: 0.04, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ND);
      decals.frustumCulled = false; decals.renderOrder = 2; decals.count = 0; ctx.add(decals);
      const dF = new Float32Array(ND * 6), dK = new Int8Array(ND).fill(-1), dC = new Int8Array(ND);   // x y z size spin age | kind (-1 off, 0 their wall, 1 my wall, 2 ground) | column
      let decI = 0, decLive = false;
      function addDecal(kind, x, y, z, size, col) {
        const i = decI; decI = (decI + 1) % ND; dK[i] = kind; dC[i] = col == null ? -1 : col; decLive = true;
        const o = i * 6; dF[o] = x; dF[o + 1] = y; dF[o + 2] = z; dF[o + 3] = size; dF[o + 4] = U.rand(0, 6.28); dF[o + 5] = 0;
      }
      function dropDecals(kind, col) { for (let i = 0; i < ND; i++) if (dK[i] === kind && dC[i] === col) dF[i * 6 + 5] = Math.max(dF[i * 6 + 5], DEC_S - 0.25); }
      function stepDecals(dt) {
        if (!decLive) return;
        let n = 0;
        for (let i = 0; i < ND; i++) {
          if (dK[i] < 0) continue;
          const o = i * 6, a = (dF[o + 5] += dt);
          if (a >= DEC_S) { dK[i] = -1; continue; }
          const s = dF[o + 3] * Math.min(backOut(a * 7), (DEC_S - a) * 4, 1.2);
          dummy.position.set(dF[o], dF[o + 1], dF[o + 2]);
          if (dK[i] === 2) dummy.rotation.set(-Math.PI / 2, 0, dF[o + 4]); else dummy.rotation.set(0, 0, dF[o + 4]);
          dummy.scale.set(s, s, 1); dummy.updateMatrix(); decals.setMatrixAt(n++, dummy.matrix);
        }
        decals.count = n; decals.instanceMatrix.needsUpdate = true; decLive = n > 0;
      }
      function spawnBall(own, x0, y0, z0, tx, ty, tz, T, mega) {
        let i = 0; for (; i < NB; i++) if (!bOn[i]) break;
        if (i === NB) i = U.randi(0, NB - 1);
        bOn[i] = 1; bOwn[i] = own; bMega[i] = mega ? 1 : 0; const o = i * 10;
        bF[o] = x0; bF[o + 1] = y0; bF[o + 2] = z0; bF[o + 3] = (tx - x0) / T; bF[o + 4] = (ty - y0 + 0.5 * GRAV * T * T) / T; bF[o + 5] = (tz - z0) / T;
        bF[o + 6] = 0; bF[o + 7] = x0; bF[o + 8] = y0; bF[o + 9] = z0;
      }

      /* ---------- the other kids (a bit bigger than life so they read from across the field) ---------- */
      const FOE_VOICE_LINES = {
        hit: ["Whoa, got me!", "Brrr, direct hit!"],
        dodge: ["Missed me!", "Too slow, ha ha!"],
        throw: ["Incoming!", "Heads up, snow incoming!"],
        win: ["Awesome snowball fight!", "Snowball champs! Woo!"]
      };
      let lastFoeVoiceT = -99;
      function playFoeVoice(foe, kind, force) {
        if (!foe || !A || typeof A.playVoiceClip !== "function") return;
        if (!force && (T - lastFoeVoiceT < 2.6 || (A.isSpeaking && A.isSpeaking()))) return;
        const lines = FOE_VOICE_LINES[kind];
        if (!lines || !lines.length) return;
        const idx = U.randi(0, lines.length - 1);
        const gender = foe.gender || (foe.k && foe.k.look && foe.k.look.type === "girl" ? "girl" : "boy");
        lastFoeVoiceT = T;
        try { A.playVoiceClip("snowball:" + kind + "_" + idx, gender, lines[idx]); } catch (e) {}
      }
      const foes = FOE_X.map((x, i) => {
        const look = SD.Kid.randomLook(grade);
        if (["shades", "goggles", "googly"].indexOf(look.faceItem) >= 0) look.faceItem = "none";
        if (i === 0) { look.eyeStyle = "almond"; look.brows = "ready"; }
        else if (i === 1) { look.eyeStyle = "wink"; look.brows = "raised"; }
        else { look.eyeStyle = "sparkle"; look.brows = "ready"; }
        const k = new SD.Kid.Kid(look, { parent: E.world, lod: E.lite ? 1 : 0 });   // G-56: the lighter cut on the Fastest level; they stand far off
        const gender = look.type === "girl" ? "girl" : "boy";
        k.place(x, FOE_Z, 0); k.root.scale.setScalar(FOE_S); k.root.position.y = DOWN_Y; k.root.visible = false;
        const foe = { k, gender, home: x, x, y: DOWN_Y, st: "down", t: 1.2 + i * 1.1, thrown: true, throwAt: 0, wind: -1, kb: 0, shook: true };
        const idleExpr = i % 3 === 0 ? "teeth" : i % 3 === 1 ? "smirk" : "grin";
        k.poseHook = () => {
          if (phase === "build" || phase === "quiz") return;
          if (!k.act) {
            if (k.blink) { k.blink = false; k.redrawFace(); }
            if (k.expr !== idleExpr) k.setExpr(idleExpr);
            const bob = Math.sin(k.t * 4.8 + i * 1.7), sway = Math.sin(k.t * 2.5 + i * 2.1);
            if (foe.st === "peek") {
              k.crouch = Math.max(k.crouch, 0.26);
              k.torso.rotation.x = 0.20;
              k.torso.rotation.z = (i - 1) * 0.14 + sway * 0.06;
              k.torso.position.set(Math.sin(k.torso.rotation.z) * (k._hip || 0.94), 0, -Math.sin(k.torso.rotation.x) * (k._hip || 0.94));
              k.head.rotation.x -= 0.14;
              k.arms[0].rotation.set(-1.95 + bob * 0.08, 0, -0.44);
              k.arms[1].rotation.set(-2.15 + bob * 0.08, 0, 0.56);
            } else if (foe.st !== "down") {
              k.body.position.y += Math.abs(bob) * 0.04;
              k.crouch = Math.max(k.crouch, 0.36);
              k.legs[0].rotation.x -= 0.30; k.legs[1].rotation.x += 0.24;
              k.torso.rotation.x = 0.26;
              k.torso.rotation.y -= 0.22 - sway * 0.10;
              k.torso.rotation.z = (i === 0 ? -0.10 : i === 2 ? 0.10 : sway * 0.08);
              k.torso.position.set(Math.sin(k.torso.rotation.z) * (k._hip || 0.94), 0, -Math.sin(k.torso.rotation.x) * (k._hip || 0.94));
              k.head.rotation.x -= 0.14;
              k.head.rotation.y += 0.20 - sway * 0.08;
              k.arms[0].rotation.set(-1.22 + bob * 0.12, 0, -0.44);
              k.arms[1].rotation.set(-2.05 + Math.sin(k.t * 4.2 + i) * 0.10, 0, 0.62);
            }
          } else if (k.act.type === "throw" && k.expr !== "open") {
            k.setExpr("open");
          }
        };
        return foe;
      });
      /* cute mini Snowman Decoy / Bonus Target (1 merged mesh = 1 draw call when visible) */
      function makeDecoy() {
        const P = [], ball = (r) => new THREE.SphereGeometry(r, 9, 7), cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 8);
        P.push({ g: cyl(0.08, 0.11, 0.36, 7), c: 0x6b4528, c2: 0x9b6d42, p: [0, 0.18, 0] });
        P.push({ g: ball(0.45), c: 0xc2d8f2, c2: 0xf9fcff, ao: 0.16, p: [0, 0.62, 0], s: [1, 0.9, 1] });
        P.push({ g: ball(0.35), c: 0xcce0f5, c2: 0xffffff, ao: 0.12, p: [0, 1.14, 0] });
        P.push({ g: ball(0.28), c: 0xd6e6f8, c2: 0xffffff, ao: 0.08, p: [0, 1.58, 0] });
        P.push({ g: new THREE.SphereGeometry(0.29, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), c: 0x1e8fa6, c2: 0x3ec6d8, p: [0, 1.62, 0] });   // teal beanie
        P.push({ g: new THREE.TorusGeometry(0.26, 0.055, 5, 12), c: 0xf5b81c, c2: 0xffdf59, p: [0, 1.68, 0], r: [Math.PI / 2, 0, 0] });
        P.push({ g: ball(0.095), c: 0xffcf3a, c2: 0xfff099, p: [0, 1.94, 0] });                                                                 // gold pom-pom
        P.push({ g: new THREE.TorusGeometry(0.24, 0.075, 5, 10), c: 0x1e8fa6, c2: 0x3ec6d8, p: [0, 1.38, 0], r: [Math.PI / 2, 0, 0] });            // scarf
        P.push({ g: new THREE.BoxGeometry(0.13, 0.42, 0.05), c: 0xf5b81c, c2: 0xffdf59, p: [0.16, 1.16, 0.31], r: [-0.15, 0.12, 0.18] });
        P.push({ g: new THREE.ConeGeometry(0.055, 0.28, 6), c: 0xe66e22, c2: 0xff9a44, p: [0, 1.58, 0.37], r: [Math.PI / 2, 0, 0] });            // carrot nose
        [-1, 1].forEach((s) => {
          P.push({ g: ball(0.036), c: 0x1d2b4f, p: [s * 0.1, 1.65, 0.24] });
          P.push({ g: ball(0.044), c: 0xff8ea0, p: [s * 0.16, 1.56, 0.22], s: [1.15, 0.8, 0.55] });
          P.push({ g: cyl(0.02, 0.03, 0.54, 5), c: 0x5f3d24, p: [s * 0.48, 1.24, 0.05], r: [0, 0, -s * 0.9] });
        });
        [-0.09, 0, 0.09].forEach((x) => P.push({ g: ball(0.023), c: 0x1d2b4f, p: [x, 1.48 - 0.02 * Math.cos(x * 12), 0.26] }));
        // bullseye target paddle held up on its right side
        P.push({ g: cyl(0.37, 0.37, 0.05, 14), c: 0x7d5230, c2: 0xa8703f, p: [0.68, 1.48, 0.12], r: [Math.PI / 2, 0, 0] });
        P.push({ g: cyl(0.32, 0.32, 0.06, 14), c: 0xffffff, p: [0.68, 1.48, 0.13], r: [Math.PI / 2, 0, 0] });
        P.push({ g: cyl(0.21, 0.21, 0.07, 14), c: 0xe63946, p: [0.68, 1.48, 0.14], r: [Math.PI / 2, 0, 0] });
        P.push({ g: cyl(0.1, 0.1, 0.08, 12), c: 0xffd23f, p: [0.68, 1.48, 0.15], r: [Math.PI / 2, 0, 0] });
        const m = E.mesh(E.merge(P), E.vmat({ sparkle: false }));
        m.scale.setScalar(1.08); m.visible = false; m.position.set(1.32, DOWN_Y, FOE_Z + 0.15);
        ctx.add(m); return m;
      }
      const decoy = { mesh: makeDecoy(), x: 1.32, y: DOWN_Y, st: "down", t: 7.5, kb: 0, spin: 0, sparkT: 0 };

      /* snow on the face of a kid who was just hit: one THREE.Points, one point per kid */
      const faceTex = E.canvasTex(64, 64, (g) => {
        const lumps = (grow, fill) => { g.fillStyle = fill; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.4, d = i % 2 ? 13 : 15; g.beginPath(); g.arc(32 + Math.cos(a) * d, 32 + Math.sin(a) * d * 0.92, 9.5 + grow, 0, Math.PI * 2); g.fill(); } g.beginPath(); g.arc(32, 32, 17 + grow, 0, Math.PI * 2); g.fill(); };
        lumps(3.2, "rgba(29,43,79,.9)"); lumps(0, "#ffffff");
        g.fillStyle = "#cfe0f6"; g.beginPath(); g.ellipse(37, 40, 11, 6.5, 0.3, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(35, 37, 8, 0, Math.PI * 2); g.fill();
      });
      const facePos = new Float32Array(9).fill(-9999), faceGeo = new THREE.BufferGeometry();
      faceGeo.setAttribute("position", new THREE.BufferAttribute(facePos, 3));
      const faceSnow = new THREE.Points(faceGeo, new THREE.PointsMaterial({ size: 1.15, map: faceTex, transparent: true, depthWrite: false, alphaTest: 0.05 }));
      faceSnow.frustumCulled = false; faceSnow.renderOrder = 4; ctx.add(faceSnow);
      /* impact flash: one sprite that pops and fades where a snowball lands on a kid */
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTex, transparent: true, depthWrite: false, depthTest: false }));
      flash.visible = false; flash.renderOrder = 6; ctx.add(flash);
      let flashT = 0;

      /* ---------- the player's kid: crouch / pack / aiming windup / side-step pose (kid.poseHook) ---------- */
      let px = 0, pxT = 0, duckAmt = 0, moveAmt = 0, buildCrouch = 0, throwA = -1, aimBlend = 0;
      const hv0 = new THREE.Vector3(), hv1 = new THREE.Vector3(), handPos = new THREE.Vector3(-3.49, 1.55, KID_Z - 0.12);
      function crouchPose(k) {
        if (k.act && k.act.type === "throw") {          // throw with the arm on the camera side (mirror the built-in throw)
          const a = k.arms[0].rotation, b = k.arms[1].rotation, x = a.x, z = a.z; a.x = b.x; a.z = -b.z; b.x = x; b.z = -z;
        }
        let sq = 0;                                     // squash on the wind-up, stretch on the release
        if (throwA >= 0 && !calmFx) sq = throwA < 0.2 ? Math.sin(throwA / 0.2 * Math.PI) : -0.7 * Math.sin(Math.min(1, (throwA - 0.2) / 0.25) * Math.PI);
        k.root.scale.set(1 + 0.07 * sq, 1 - 0.09 * sq, 1 + 0.07 * sq);
        const bc = Math.abs(pxT - px) < 0.4 ? buildCrouch : 0, d = Math.max(duckAmt, bc);   // build: crouch once the kid reaches the spot
        if (d > 0.01) {
          const pat = Math.sin(k.t * 11) * 0.28, hipScale = (k._hip || 0.94) / 1.14;
          k.body.position.y -= 0.78 * hipScale * d;
          k.legs[0].rotation.x = k.legs[0].rotation.x * (1 - d) - 1.5 * d; k.legs[1].rotation.x = k.legs[1].rotation.x * (1 - d) - 1.5 * d;
          const us = duckAmt > bc;           // ducking: back to the wall, facing the camera, packing a ball at the chest
          const lean = k.torso.rotation.x + (us ? 0.16 : 0.5) * d; k.torso.rotation.x = lean; k.torso.position.z = -Math.sin(lean) * (k._hip || 0.94) * 0.62;
          if (!k.act) for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; k.arms[i].rotation.set(((us ? -1.3 : -1.05) + (i ? pat : -pat)) * d, 0, (us ? -s * 0.42 : s * 0.35) * d); }
          k.head.rotation.x += (us ? -0.08 : 0.15) * d;
        } else if (phase === "fight" && !k.act) {
          const hip = k._hip || 0.94;
          if (aimBlend > 0.01) {
            const ab = aimBlend;
            k.crouch = Math.max(k.crouch, 0.26 * ab);
            k.legs[0].rotation.x -= 0.26 * ab; k.legs[1].rotation.x += 0.28 * ab;
            k.torso.rotation.y -= 0.66 * ab;
            k.torso.rotation.x -= 0.14 * ab;
            k.torso.rotation.z += 0.12 * ab;
            k.torso.position.set(Math.sin(k.torso.rotation.z) * hip, 0, -Math.sin(k.torso.rotation.x) * hip);
            k.head.rotation.y += 0.58 * ab;
            k.head.rotation.z -= 0.08 * ab;
            k.arms[0].rotation.x = k.arms[0].rotation.x * (1 - ab) - 2.68 * ab;
            k.arms[0].rotation.z = k.arms[0].rotation.z * (1 - ab) - 0.84 * ab;
            k.arms[1].rotation.x = k.arms[1].rotation.x * (1 - ab) - 1.28 * ab;
            k.arms[1].rotation.z = k.arms[1].rotation.z * (1 - ab) + 0.50 * ab;
          } else if (megaReady && throwQ < 0) {
            k.crouch = Math.max(k.crouch, 0.16);
            k.torso.rotation.y -= 0.36;
            k.torso.rotation.z += 0.08;
            k.torso.position.set(Math.sin(k.torso.rotation.z) * hip, 0, -Math.sin(k.torso.rotation.x) * hip);
            k.head.rotation.y += 0.32;
            k.arms[0].rotation.set(-1.45, 0, -0.74);
            k.arms[1].rotation.set(-0.68, 0, 0.38);
          }
        }
        if (moveAmt > 0.02) { const s = Math.sin(k.t * 15) * 0.55 * moveAmt * (1 - d * 0.6); k.legs[0].rotation.x += s; k.legs[1].rotation.x -= s; k.body.position.y += Math.abs(Math.cos(k.t * 15)) * 0.05 * moveAmt; }
        if (k.hands[-1]) {
          k.solve(); k.root.updateMatrixWorld(true);
          if (d <= 0.5 && k.elbowP && k.elbowP[0]) {
            handPos.set(0.012, -(k._fa || 0.36) * 1.12, 0.118);
            k.elbowP[0].localToWorld(handPos);
          } else {
            k.hands[-1].getWorldPosition(handPos);
          }
          if (packBall.visible) {
            if (d > 0.5 && k.hands[1]) {
              k.hands[1].getWorldPosition(hv1);
              packBall.position.copy(handPos).add(hv1).multiplyScalar(0.5); packBall.position.y -= 0.04;
            } else {
              packBall.position.copy(handPos);
            }
          }
        }
      }
      px = pxT = -3.85; let kidZ = 4.65; kid.act = null; kid.place(px, kidZ, 0.3);
      kid.poseHook = crouchPose;

      /* ---------- DOM: Duck button, splat sticker, floating stickers, bonus glow ---------- */
      const els = [];
      const el = (tag, css, parent) => { const d = document.createElement(tag); d.style.cssText = css; (parent || document.body).appendChild(d); if (!parent) els.push(d); return d; };
      const style = el("style", "");
      style.textContent = "@keyframes sbPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.1)}}" +
        "@keyframes sbGlow{0%,100%{box-shadow:0 0 0 0 rgba(255,210,63,0),0 6px 18px rgba(22,40,92,.25)}50%{box-shadow:0 0 0 16px rgba(255,210,63,.6),0 6px 18px rgba(22,40,92,.25)}}" +
        "@keyframes sbMegaPulse{0%,100%{box-shadow:0 0 0 2.5px #ffd23f,0 0 12px rgba(255,208,64,.75)}50%{box-shadow:0 0 0 4px #ffe885,0 0 20px rgba(255,210,63,1)}}" +
        ".sb-empty{animation:sbPulse .75s ease-in-out infinite}.sb-empty .sb-ring{animation:sbGlow .75s ease-in-out infinite}" +
        ".sb-ammo-mega{border-color:#d98a00!important;background:linear-gradient(180deg,#fffbe0 0%,#ffe98f 100%)!important;animation:sbMegaPulse 1.1s ease-in-out infinite}" +
        "@media (prefers-reduced-motion: reduce){.sb-empty,.sb-ammo-mega{animation:none}}" +
        ".sb-stk{position:absolute;left:0;top:0;opacity:0;white-space:nowrap;font:800 clamp(34px,3.4vw,58px)/1 var(--display,sans-serif);letter-spacing:.02em;" +
        "-webkit-text-stroke:.07em " + INK + ";paint-order:stroke fill;" +   // yellow sticker with a navy outline: reads on white snow
        "text-shadow:-4px -4px 0 " + INK + ",4px -4px 0 " + INK + ",-4px 4px 0 " + INK + ",4px 4px 0 " + INK + ",0 -4px 0 " + INK + ",0 4px 0 " + INK + ",-4px 0 0 " + INK + ",4px 0 0 " + INK + ",0 8px 0 " + INK + ",0 10px 10px rgba(22,40,92,.35)}" +
        ".sb-ammo i{position:relative;display:inline-block;width:.92em;height:.92em;margin:0 .1em;border-radius:50%;vertical-align:-.12em;transition:transform .16s ease}" +
        ".sb-ammo i.on{background:radial-gradient(circle at 33% 28%,#ffffff 0 28%,#eff6ff 56%,#cbe0f8 82%,#9ec0ea 100%);box-shadow:inset -2px -3px 5px rgba(72,110,172,.45),inset 2px 2px 3px rgba(255,255,255,.95),0 1.5px 3px rgba(22,40,92,.35),0 0 0 1.5px rgba(29,43,79,.55)}" +   // soft 3D spherical snowball
        ".sb-ammo i.mega{background:radial-gradient(circle at 35% 30%,#ffffff 0 38%,#fff2b8 70%,#ffd23f 100%);box-shadow:inset -1px -2px 4px rgba(190,128,16,.38),0 0 0 2.5px #ffbe1a,0 0 12px 2px rgba(255,210,63,.95);transform:scale(1.24)}" +
        ".sb-ammo i.mega::after{content:'★';position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:.58em;line-height:1;color:#d47a00;text-shadow:0 0 2px #fff}" +
        ".sb-mega-tag{display:inline-flex;align-items:center;gap:2px;margin-left:.32em;padding:1px 6px;border-radius:999px;background:linear-gradient(180deg,#ffdf59,#f5a614);border:1.5px solid " + INK + ";font:800 .66em/1.15 var(--display,sans-serif);color:" + INK + ";letter-spacing:.03em;box-shadow:0 1px 0 " + INK + "}" +
        ".sb-ammo i.off{transform:scale(.82);box-sizing:border-box;background:radial-gradient(circle at 40% 35%,rgba(255,255,255,.35),rgba(29,43,79,.10));box-shadow:inset 0 1px 3px rgba(29,43,79,.18);border:2px dashed rgba(29,43,79,.45)}";   // empty slot: hollow, dashed
      const duckBox = el("div", "position:fixed;z-index:24;right:calc(env(safe-area-inset-right,0px) + 22px);bottom:calc(env(safe-area-inset-bottom,0px) + 20px);padding:5px;border-radius:999px;display:none;touch-action:none;user-select:none;-webkit-user-select:none;");
      const duckRing = el("div", "position:absolute;inset:0;border-radius:999px;border:3px solid " + INK + ";background:rgba(255,255,255,.88);box-shadow:0 5px 0 " + INK + ",0 8px 18px rgba(22,40,92,.24);", duckBox);
      duckRing.className = "sb-ring";
      const duckBtn = el("button", "position:relative;min-height:0;height:clamp(46px,5.6vw,58px);padding:0 clamp(20px,2.4vw,28px);border-radius:999px;border:3px solid " + INK + ";display:inline-flex;flex-direction:row;align-items:center;justify-content:center;gap:8px;touch-action:none;font:800 clamp(17px,1.7vw,22px)/1 var(--display,sans-serif);letter-spacing:.01em;color:#fff;text-shadow:0 2px 0 rgba(15,35,85,.55);background:linear-gradient(180deg,#5eb2ff 0%,#2d7ee0 58%,#1e5cb3 100%);box-shadow:0 4px 0 " + INK + ",inset 0 2px 0 rgba(255,255,255,.45),inset 0 -3px 0 rgba(0,25,80,.28);", duckBox);
      duckBtn.className = "btn"; duckBtn.setAttribute("aria-label", "Duck (hold)");
      const duckKey = !selfAim && window.matchMedia && matchMedia("(hover: hover)").matches ? "S" : "↓";      // where the arrows aim, the S key ducks
      duckBtn.innerHTML = '<span aria-hidden="true" style="font-size:1.1em;line-height:1">' + duckKey + '</span><span>Duck</span>';
      const bonusGlow = el("div", "position:fixed;inset:0;z-index:2;pointer-events:none;display:none;box-shadow:inset 0 0 min(14vw,170px) rgba(255,196,40,.5);");
      const splat = el("div", "position:fixed;left:0;top:0;z-index:23;pointer-events:none;opacity:0;");
      const floatLayer = el("div", "position:fixed;inset:0;z-index:23;pointer-events:none;overflow:hidden;");
      const floats = []; for (let i = 0; i < 7; i++) { const d = el("div", "", floatLayer); d.className = "sb-stk"; floats.push(d); }
      let floatI = 0, splatAnim = null;
      /** A sticker word that pops at a screen point and floats up (+1, Splat!, Full!, star milestones). */
      function stickerAt(text, sx, sy, color, size, rot) {
        const d = floats[floatI]; floatI = (floatI + 1) % floats.length;
        d.textContent = text; d.style.color = color || "#fff"; d.style.fontSize = size ? `clamp(${Math.round(34 * size)}px,${(3.4 * size).toFixed(2)}vw,${Math.round(58 * size)}px)` : "";
        const r = rot == null ? U.rand(-9, 9) : rot, x = U.clamp(sx, 60, W() - 60), y = U.clamp(sy, 120, H() - 50), rise = calmFx ? 30 : 80;
        if (d.animate) {
          d.animate([
            { opacity: 1, transform: `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg) scale(.3)` },
            { opacity: 1, transform: `translate(${x}px,${y - 14}px) translate(-50%,-50%) rotate(${r}deg) scale(1.25)`, offset: 0.16 },
            { opacity: 1, transform: `translate(${x}px,${y - 22}px) translate(-50%,-50%) rotate(${r}deg) scale(1)`, offset: 0.3 },
            { opacity: 1, transform: `translate(${x}px,${y - rise * 0.75}px) translate(-50%,-50%) rotate(${r}deg) scale(1)`, offset: 0.8 },
            { opacity: 0, transform: `translate(${x}px,${y - rise}px) translate(-50%,-50%) rotate(${r}deg) scale(.9)` }
          ], { duration: 1050, easing: "ease-out" });
        }
      }
      function floatText(text, x, y, z, color, size) { E.toScreen(v3.set(x, y, z), scr); if (!scr.behind) stickerAt(text, scr.x, scr.y, color, size); }
      /** The snowball that hit the player: a sticker-style splat on the impact point (navy outline, blue shading,
          drips), a "Splat!" word and a camera shake. Slides down and fades after ~0.6 s. */
      function showSplat(sx, sy) {
        const N = 16, R = 84, pts = [];
        for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + U.rand(-0.12, 0.12), lobe = i % 3 === 0 ? U.rand(1.18, 1.38) : U.rand(0.8, 0.98); pts.push([Math.cos(a) * R * lobe, Math.sin(a) * R * lobe * 0.92]); }
        const mid = (a, b) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
        let d = `M${mid(pts[N - 1], pts[0])}`;
        for (let i = 0; i < N; i++) d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mid(pts[i], pts[(i + 1) % N])}`;
        let drips = "", drops = "";
        [[-34, U.rand(40, 70)], [6, U.rand(60, 105)], [40, U.rand(34, 58)]].forEach(([x, len]) => { drips += `<path d="M${x - 9} 40 L${x - 9} ${40 + len} A9 9 0 0 0 ${x + 9} ${40 + len} L${x + 9} 40 Z"/>`; });
        for (let i = 0; i < 5; i++) { const a = U.rand(0, Math.PI * 2), rr = U.rand(108, 122); drops += `<circle cx="${(Math.cos(a) * rr).toFixed(1)}" cy="${(Math.sin(a) * rr * 0.9).toFixed(1)}" r="${U.rand(6, 11).toFixed(1)}"/>`; }
        splat.innerHTML = `<svg viewBox="-130 -125 260 270" width="100%" height="100%" style="overflow:visible"><defs><radialGradient id="sbSplG" cx="40%" cy="34%" r="72%"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#f2f7ff"/><stop offset=".82" stop-color="#c3d7f2"/><stop offset="1" stop-color="#94b4e2"/></radialGradient></defs>` +
          `<g fill="#e9f1fd" stroke="${INK}" stroke-width="7" stroke-linejoin="round">${drips}${drops}</g>` +
          `<path d="${d}" fill="url(#sbSplG)" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>` +
          `<g fill="#f6faff">${drips}</g><ellipse cx="-26" cy="-30" rx="20" ry="12" fill="#fff" transform="rotate(-24 -26 -30)"/><circle cx="2" cy="-44" r="5" fill="#fff"/></svg>`;
        const size = Math.round(0.26 * H()), x = U.clamp(sx, size * 0.45, W() - size * 0.45), y = U.clamp(sy, H() * 0.3, H() * 0.74);
        splat.style.width = splat.style.height = size + "px"; splat.style.opacity = "1";
        const at = `translate(${(x - size / 2).toFixed(0)}px,${(y - size / 2).toFixed(0)}px)`;
        if (splatAnim) splatAnim.cancel();
        if (splat.animate) splatAnim = splat.animate([
          { transform: `${at} scale(.3)`, opacity: 1 }, { transform: `${at} scale(1.12,1.06)`, opacity: 1, offset: 0.08 },
          { transform: `${at} scale(1)`, opacity: 1, offset: 0.16 }, { transform: `${at} translateY(0) scale(1)`, opacity: 1, offset: 0.52 },
          { transform: `${at} translateY(${Math.round(size * 0.22)}px) scale(.98,1.06)`, opacity: 0 }
        ], { duration: 1300, easing: "ease-in", fill: "forwards" });
        stickerAt("Splat!", x + size * 0.42, y - size * 0.42, GOLD, 1.15, -10);
        shake(0.38, 0.16);
      }

      /* ---------- aim: reticle sprite (72 px on screen) + bold dotted arc ---------- */
      const retTex = E.canvasTex(128, 128, (g) => {
        g.translate(64, 64); g.lineCap = "round";
        const ring = (w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.stroke(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); g.lineTo(Math.cos(a) * 56, Math.sin(a) * 56); g.stroke(); } };
        ring(17, INK); ring(8, "#ffffff"); g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
      });
      const ret = new THREE.Sprite(new THREE.SpriteMaterial({ map: retTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
      ret.renderOrder = 10; ret.visible = false; ctx.add(ret);
      const arcTex = E.canvasTex(64, 64, (g) => { g.fillStyle = INK; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(32, 32, 21, 0, Math.PI * 2); g.fill(); g.fillStyle = "#d9ebff"; g.beginPath(); g.arc(36, 37, 10, 0, Math.PI * 2); g.fill(); });
      const ARC_N = 18, arcPos = new Float32Array(ARC_N * 3), arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPos, 3));
      const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ size: 20, sizeAttenuation: false, map: arcTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.05 }));
      arc.frustumCulled = false; arc.renderOrder = 6; arc.visible = false; ctx.add(arc);
      const aim = { x: 0, y: 1.5, z: FOE_Z, foe: -1, show: 0, lockP: 0, last: -1 };
      const handX = () => handPos.x, handY = () => handPos.y, handZ = () => handPos.z;
      const throwTime = (tx, tz) => U.clamp(0.36 + Math.hypot(tx - handX(), tz - handZ()) * 0.03, 0.42, 0.75);
      const headY = (f) => f.y + (f.k._headY || 1.98) * FOE_S;
      const foeAimX = (f) => f.x + (f.x > 0 ? -0.16 : 0.16);
      const foeAimY = (f) => Math.max(headY(f) - 0.62, f.y + 1.25);      // the kids of grades 1-2 are short: never aim under the part that counts as a hit
      function toScreen(x, y, z) { return E.toScreen(v3.set(x, y, z), scr); }
      /** Where a pointer ray should send the snowball (with aim assist onto kids that are up). */
      function aimAt(e) {
        const R = (young ? 0.14 : 0.11) * H(); let best = -1, bd = R * R, lockDecoy = false;
        for (let i = 0; i < foes.length; i++) {
          const f = foes[i]; if (f.y < -0.75 || f.st === "hit") continue;
          const p = toScreen(f.x, headY(f) - 0.3, FOE_Z), d = (p.x - e.x) * (p.x - e.x) + (p.y - e.y) * (p.y - e.y) * 0.6;
          if (d < bd) { bd = d; best = i; }
        }
        if (decoy.y >= -0.75 && decoy.st !== "hit") {
          const p = toScreen(decoy.x, decoy.y + 1.38, FOE_Z + 0.15), d = (p.x - e.x) * (p.x - e.x) + (p.y - e.y) * (p.y - e.y) * 0.6;
          if (d < bd) { bd = d; best = 3; lockDecoy = true; }
        }
        aim.foe = best;
        if (lockDecoy) { aim.x = decoy.x; aim.y = decoy.y + 1.38; aim.z = FOE_Z + 0.15; return; }
        if (best >= 0) { const f = foes[best]; aim.x = foeAimX(f); aim.y = foeAimY(f); aim.z = FOE_Z + 0.08; return; }
        const o = e.ray.origin, d = e.ray.direction;
        let x, y, z;
        if (d.z < -1e-4) { const t = (FW_Z - o.z) / d.z; x = o.x + d.x * t; y = o.y + d.y * t; z = FW_Z; } else { x = o.x + d.x * 30; y = 4.5; z = FW_Z; }
        if (y < 0 && d.y < -1e-4) { const t = -o.y / d.y; x = o.x + d.x * t; y = 0; z = o.z + d.z * t; }
        if (y > 4.5) y = 4.5;
        aim.x = U.clamp(x, -11, 11); aim.y = y; aim.z = Math.min(z, WALL_Z - 1.5);
      }
      // The aim of the keyboard: a point on the screen, moved by the arrows, or left where the pointer was last.
      const rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), rayEv = { x: 0, y: 0, ray: rc.ray };
      const rayAt = (x, y) => { ndc.set(x / W() * 2 - 1, -(y / H()) * 2 + 1); rc.setFromCamera(ndc, E.camera); rayEv.x = x; rayEv.y = y; return rayEv; };
      const spot = { x: -1, y: -1, on: false, held: 0 };        // shares of the screen; on = the arrows are in use, so show it
      function setSpot(x, y) { spot.x = U.clamp(x / W(), 0.04, 0.96); spot.y = U.clamp(y / H(), 0.1, 0.8); }
      function aimAtSpot() {
        if (spot.x < 0) { const p = toScreen(1.3, 1.7, FOE_Z); setSpot(p.x, p.y); }      // starts between two kids: the first throw needs aiming, too
        aimAt(rayAt(spot.x * W(), spot.y * H()));
      }
      function stepSpot(dt) {
        const kx = (keys.ar ? 1 : 0) - (keys.al ? 1 : 0), ky = (keys.ad ? 1 : 0) - (keys.au ? 1 : 0);
        if (kx || ky) {
          if (spot.x < 0) aimAtSpot();
          spot.held += dt; const v = Math.min(0.95, 0.3 + spot.held * 1.3) * H() * dt;     // slow at first, for small steps
          setSpot(spot.x * W() + kx * v, spot.y * H() + ky * v);
        } else spot.held = 0;
        if (spot.on && !ptr && throwQ < 0 && !isDucking()) { aimAtSpot(); aim.show = 1.2; }
      }
      function drawAim() {
        const x0 = handPos.x, y0 = handPos.y, z0 = handPos.z, T = throwTime(aim.x, aim.z), vx = (aim.x - x0) / T, vz = (aim.z - z0) / T, vy = (aim.y - y0 + 0.5 * GRAV * T * T) / T;
        for (let j = 0; j < ARC_N; j++) {
          const f = (j + 0.75) / (ARC_N + 0.25), t = T * Math.pow(f, 1.28);
          arcPos[j * 3] = x0 + vx * t; arcPos[j * 3 + 1] = y0 + vy * t - 0.5 * GRAV * t * t; arcPos[j * 3 + 2] = z0 + vz * t;
        }
        arcGeo.attributes.position.needsUpdate = true;
        ret.position.set(aim.x, aim.y, aim.z);
        if (aim.foe !== aim.last) { if (aim.foe >= 0) { aim.lockP = 1; if (aim.show > 1) sfx("tap"); } aim.last = aim.foe; }
        ret.material.color.setHex(aim.foe >= 0 ? 0xffd23f : megaReady ? 0xffe680 : 0xffffff);
        arc.material.color.setHex(megaReady ? 0xffd23f : 0xffffff);
      }

      /* ---------- camera: our own smoothing + shake, snapped into the engine each frame ---------- */
      const cP = new THREE.Vector3(0, 4.6, KID_Z + 5), cL = new THREE.Vector3(0, 0.8, FW_Z), gP = new THREE.Vector3(), gL = new THREE.Vector3(), tP = new THREE.Vector3(), tL = new THREE.Vector3();
      const camA = [0, 0, 0], camB = [0, 0, 0];
      let camMode = "build", shakeT = 0, shakeD = 1, shakeA = 0, kick = 0, fovNow = FOV;
      function shake(secs, amp) { if (shakeT > 0 && shakeA > amp) return; shakeT = shakeD = secs; shakeA = calmFx ? amp * 0.3 : amp; }
      function camGoal() {
        if (camMode === "build") { gP.set(px * 0.05 + 0.18, 6.85, KID_Z + 9.25); gL.set(px * 0.04 + 0.15, 0.15, -0.2); return; }
        if (camMode === "win") { gP.set(px + 3.4, 3.0, KID_Z + 6.4); gL.set(px + 1.3, 2.0, KID_Z - 1.6); return; }
        const d = duckAmt;
        gP.set(px + 1.72, 3.86, KID_Z + 6.30); gL.set(px * 0.45 + 0.36, 1.14, FOE_Z);                 // over the right shoulder, framing cocked throwing arm + fort cleanly
        if (d > 0.001) { tP.set(px + 1.85, 2.15, KID_Z + 4.4); tL.set(px + 0.2, 0.42, KID_Z - 0.4); gP.lerp(tP, d); gL.lerp(tL, d); }   // ducking: the kid sits with its back to the wall, facing us, packing (tilted down ~7 degrees so the far kids stay above the HUD chips)
      }
      function stepCam(rdt, snap) {
        camGoal();
        const k = snap ? 1 : 1 - Math.exp(-rdt * (camMode === "fight" ? 7 : 3));
        cP.lerp(gP, k); cL.lerp(gL, k);
        let sx = 0, sy = 0;
        if (shakeT > 0) { shakeT = Math.max(0, shakeT - rdt); const a = shakeA * (shakeT / shakeD); sx = Math.sin(T * 71) * a; sy = Math.cos(T * 53) * a * 0.8; }
        if (kick > 0) kick = Math.max(0, kick - rdt * 5.5);
        const fv = FOV + (calmFx ? 0 : 1.5 * kick * kick);                     // a little zoom punch on a throw or a hit
        if (fv !== fovNow) { fovNow = fv; E.camera.fov = fv; E.camera.updateProjectionMatrix(); }
        camA[0] = cP.x + sx; camA[1] = cP.y + sy - 0.05 * kick; camA[2] = cP.z; camB[0] = cL.x + sx * 0.6; camB[1] = cL.y + sy * 0.6; camB[2] = cL.z;
        ctx.camera(camA, camB, true);
      }
      /** Screen size of the reticle (sizeAttenuation off: scale = pixels * 2 tan(fov/2) / height). */
      const pxScale = (pxs) => pxs * 2 * Math.tan(E.camera.fov * Math.PI / 360) / H();

      /* ---------- state ---------- */
      let phase = "build", T = 0, timeLeft = 0, buildLeft = BUILD_S, blocksLeft = BUILD_BLOCKS, bonus = false;
      let ammo = AMMO_MAX, packT = 0, fortPackT = 0, cd = 0, queued = false, throwQ = -1, qx = 0, qy = 0, qz = 0, qMega = 0, hitStop = 0, winT = 0, winN = 0;
      let hits = 0, taken = 0, blocked = 0, correct = 0, total = 0, bonusSecs = 0, regenT = 3, hintT = 0, lastClock = -1, ended = false;
      let streak = 0, bestStreak = 0, megaReady = false, bonusPts = 0, targetsHit = 0, iceTick = 0;
      let guard = 0, snowyT = 0, selfQ = false, toldAim = false;      // blocked snowballs toward a Mega; shaking off snow; the waiting throw aims itself
      let roundDone = null, buildDone = null, ringStep = -1, lastAmmo = AMMO_MAX, emptyOn = false;
      const built = [0, 0, 0, 0, 0, 0, 0];
      const keys = { l: false, r: false, duck: false, al: false, ar: false, au: false, ad: false }; let btnDuck = false, ptr = null;
      const isDucking = () => (phase === "fight" || phase === "pre") && (HOOK && HOOK.duck != null ? !!HOOK.duck : keys.duck || btnDuck);
      function countIceBlocks() { let n = 0; for (let c = 0; c < COLS; c++) for (let r = 0; r < mine.cols[c].length; r++) if (mine.cols[c][r] > mine.hp) n++; return n; }
      const report = (extra) => { if (HOOK) HOOK.state = { phase, time: +timeLeft.toFixed(1), hits, taken, blocked, ammo, duck: isDucking(), blocksLeft, correct, total, bonusSecs, calm, streak, bestStreak, megaReady, guard, snowy: snowyT > 0, bonusPts, targetsHit, iceBlocks: countIceBlocks(), extra: extra || "" }; };
      let chipMode = "";
      const chipEl = (id) => document.querySelector(`#gameChips [data-id="${id}"]`);
      function chips() {
        if (phase === "quiz" || phase === "end") return;
        const mode = phase === "build" ? "b" : "f";
        if (mode !== chipMode) { chipMode = mode; ctx.chips(null); }
        if (phase === "build") ctx.chips([{ id: "time", icon: "⏱️", value: UI.clock(buildLeft), warn: buildLeft <= 5 }, { id: "blocks", icon: "🧊", value: blocksLeft, label: blocksLeft === 1 ? "block" : "blocks" }]);
        else {
          const pts = hits + bonusPts;
          const lbl = (bonusPts > 0 ? "pts" : "hits") + (streak >= 2 ? " 🔥" + streak : "") + (hits >= SHARP_HITS ? " 🎀" : "");
          ctx.chips([{ id: "time", icon: bonus ? "⭐" : "⏱️", value: UI.clock(timeLeft), label: bonus ? "BONUS" : "", warn: !bonus && phase === "fight" && timeLeft <= 10 },
            { id: "hits", icon: "🎯", value: pts, label: lbl }].concat(calm ? [] : { id: "guard", icon: "🛡️", value: `${guard}/${RULES.blocksPerMega}`, label: "blocks" }, { id: "ammo", icon: "", value: "", warn: false }));
          const t = chipEl("time");
          if (t) { t.style.background = bonus ? "linear-gradient(180deg,#fff6c4 0%,#ffd84a 70%,#f5b81c 100%)" : ""; const l = t.querySelector(".lbl"); if (l) { l.style.fontFamily = "var(--display)"; l.style.fontWeight = "800"; l.style.color = "#8a4b00"; } }
          const a = chipEl("ammo");
          if (a) {
            let h = ""; for (let i = 0; i < AMMO_MAX; i++) h += `<i class="${i < ammo ? (megaReady && i === ammo - 1 ? "mega" : "on") : "off"}"></i>`;
            a.classList.add("sb-ammo");
            a.classList.toggle("sb-ammo-mega", !!megaReady);
            const tag = ammo ? (megaReady ? '<span class="sb-mega-tag">⭐ MEGA</span>' : "") : megaReady ? ' <span class="lbl" style="font-family:var(--display);font-weight:800;color:#b86b00">⭐ Duck!</span>' : ' <span class="lbl" style="font-family:var(--display);font-weight:800;color:#c0283a">Duck!</span>';
            a.innerHTML = h + tag;
            a.setAttribute("aria-label", ammo + (megaReady ? " snowballs, Mega Power Snowball ready" : " snowballs"));
            if (ammo > lastAmmo && a.children[ammo - 1] && a.children[ammo - 1].animate) a.children[ammo - 1].animate([{ transform: "scale(.2)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out" });
          }
          lastAmmo = ammo;
        }
      }
      function popChip(id) { const c = chipEl(id); if (c) { c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); } }
      function hint(text, speak) { if (T < hintT) return; hintT = T + 2.6; ctx.banner(text, 2200, speak ? text : undefined); }

      /* ---------- build phase: the kid packs the wall from inside the fort ---------- */
      const plusTex = E.canvasTex(128, 128, (g) => {
        g.fillStyle = INK; g.beginPath(); g.arc(64, 66, 58, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#3fbf6f"; g.beginPath(); g.arc(64, 60, 50, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(255,255,255,.28)"; g.beginPath(); g.ellipse(52, 40, 26, 14, -0.4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#fff"; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.moveTo(64, 34); g.lineTo(64, 86); g.moveTo(38, 60); g.lineTo(90, 60); g.stroke();
      });
      const plusMat = new THREE.SpriteMaterial({ map: plusTex, transparent: true, depthWrite: false, depthTest: false });
      const plus = []; for (let c = 0; c < COLS; c++) { const s = new THREE.Sprite(plusMat); s.scale.setScalar(0.62); s.renderOrder = 8; ctx.add(s); plus.push(s); }
      function placePlus() { for (let c = 0; c < COLS; c++) { const s = plus[c], n = mine.cols[c].length; s.visible = phase === "build" && n < MAXH && blocksLeft > 0; s.position.set(spotX(c), n * BH + 0.5, WALL_Z); } }
      function packAt(c, quiet) {
        if (blocksLeft <= 0 || !addBlock(mine, c, 0)) return false;
        blocksLeft--; built[c]++;
        burst(spotX(c), mine.cols[c].length * BH, WALL_Z, 8, 1.4, 0.3);
        if (!quiet) { sfx("crunch"); pxT = U.clamp(spotX(c), -XMAX, XMAX); buildCrouch = 1; }
        placePlus(); chips(); report("pack");
        if (blocksLeft === 0 && phase === "build") ctx.banner("All packed! Tap Ready!", 2400, "All 14 blocks packed! Tap Ready!");
        return true;
      }
      function tapBuild(x, y) {
        let best = -1, bd = Math.pow(0.11 * H(), 2);
        for (let c = 0; c < COLS; c++) {
          const n = mine.cols[c].length; if (n >= MAXH) continue;
          for (let j = 0; j < 2; j++) {        // the column itself, or its green + above it
            const p = toScreen(spotX(c), j ? n * BH + 0.5 : n * BH * 0.5 + 0.2, WALL_Z);
            const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
            if (d < bd) { bd = d; best = c; }
          }
        }
        if (best >= 0) packAt(best);
        else if (blocksLeft > 0) hint("Tap a green + to pack a block.");
      }
      function finishBuild() {
        if (phase !== "build") return;
        phase = "pre"; camMode = "fight"; ctx.actions([]);
        let extra = 0;
        while (blocksLeft > 0) {      // leftover blocks go on the lowest spots, middle first
          let c = -1;
          for (const o of [3, 2, 4, 1, 5, 0, 6]) if (mine.cols[o].length < MAXH && (c < 0 || mine.cols[o].length < mine.cols[c].length)) c = o;
          if (c < 0) break;
          addBlock(mine, c, extra * 0.06); built[c]++; blocksLeft--; extra++;
        }
        if (extra === 0) {
          for (const o of [3, 2, 4, 1, 5, 0, 6]) {
            if (mine.cols[o].length > 0) { upgradeBlockAt(o, mine.cols[o].length - 1, true); break; }
          }
        }
        placePlus(); pxT = U.clamp(Math.round(px / SPOT) * SPOT, -XMAX, XMAX);
        timeLeft = ROUND1; chips();      // fight chips (time, hits, snowballs) right away
        kid.faceTo(Math.PI);           // the kid is already inside the fort: just turn to face the other team
        if (buildDone) buildDone(extra);
      }

      /* ---------- fighting ---------- */
      function requestThrow(self) {      // self = this throw aims by itself
        if (phase !== "fight") return;
        if (isDucking()) { hint("Let go of Duck to throw!"); return; }
        if (ammo <= 0) { hint("Out of snowballs! Hold Duck to make more.", true); wiggleDuck(); return; }
        selfQ = !!self;
        if (cd > 0 || throwQ >= 0 || snowyT > 0) { queued = true; return; }
        doThrow();
      }
      function doThrow() {
        if (selfQ) autoAim();
        queued = false; ammo--; cd = selfQ ? RULES.autoCool : COOL; throwQ = 0.2; qx = aim.x; qy = aim.y; qz = aim.z;
        qMega = megaReady ? 1 : 0; megaReady = false; if (guard >= RULES.blocksPerMega) giveMega();      // one was waiting for its turn
        kid.react("throw"); kid.faceTo(Math.atan2(qx - px, qz - KID_Z)); throwA = 0;
        aim.show = 0; ret.visible = false; arc.visible = false; chips(); report("throw");
      }
      function autoAim() {
        let best = -1, bd = 1e9, lockDecoy = false;
        for (let i = 0; i < foes.length; i++) { const f = foes[i]; if (f.y < -0.5 || f.st !== "up") continue; const d = Math.abs(f.x - px); if (d < bd) { bd = d; best = i; } }
        if (decoy.y >= -0.5 && decoy.st !== "hit") { const d = Math.abs(decoy.x - px) - 0.35; if (d < bd) { bd = d; best = 3; lockDecoy = true; } }
        if (best < 0) { aim.x = px; aim.y = 1.2; aim.z = FW_Z; aim.foe = -1; }
        else if (lockDecoy) { aim.x = decoy.x; aim.y = decoy.y + 1.38; aim.z = FOE_Z + 0.15; aim.foe = 3; }
        else { const f = foes[best]; aim.x = foeAimX(f); aim.y = foeAimY(f) + Math.max(0, UP_Y - f.y); aim.z = FOE_Z + 0.08; aim.foe = best; }      // where the kid will be when the ball gets there
      }
      function wiggleDuck() { duckBox.animate && duckBox.animate([{ transform: "scale(1)" }, { transform: "scale(1.14) rotate(-6deg)" }, { transform: "scale(1.1) rotate(6deg)" }, { transform: "scale(1)" }], { duration: 480 }); }
      function upgradeBlockAt(c, r, quiet) {
        const col = mine.cols[c]; if (!col || r < 0 || r >= col.length) return false;
        col[r] = mine.hp + 1; mine.gp[c * MAXH + r] = 0.65; growing = true; blocksDirty = true;
        const bx = spotX(c), by = (r + 0.55) * BH;
        for (let i = 0; i < 10; i++) emit(stars, bx + U.rand(-0.3, 0.3), by + U.rand(-0.1, 0.2), WALL_Z + 0.32, U.rand(-1.4, 1.4), U.rand(0.6, 1.8), U.rand(0.2, 0.9), 0.65, 0.45, 0.92, 1.0);
        burst(bx, by, WALL_Z + 0.25, 8, 1.2, 0.4);
        if (!quiet) { sfx("sparkle"); floatText("ICE +1!", bx, by + 0.55, WALL_Z, "#88ebff", 0.92); }
        return true;
      }
      function fortifyColumn(c) {
        if (c < 0 || c >= COLS) return false;
        const col = mine.cols[c];
        for (let r = col.length - 1; r >= 0; r--) {
          if (col[r] < mine.hp) {
            col[r] = mine.hp; mine.gp[c * MAXH + r] = 0.68; growing = true; blocksDirty = true;
            burst(spotX(c), (r + 0.5) * BH, WALL_Z + 0.2, 8, 1.2, 0.3);
            floatText("Fixed!", spotX(c), (r + 1) * BH + 0.3, WALL_Z, "#ffffff", 0.85);
            return true;
          }
        }
        if (col.length < built[c] && addBlock(mine, c, 0)) {
          burst(spotX(c), col.length * BH, WALL_Z + 0.2, 8, 1.2, 0.3);
          floatText("Block +1!", spotX(c), col.length * BH + 0.35, WALL_Z, "#ffffff", 0.85);
          return true;
        }
        for (let r = col.length - 1; r >= 0; r--) if (col[r] === mine.hp) return upgradeBlockAt(c, r, false);
        return false;
      }
      function fortifyOneBlock() {
        const order = [3, 2, 4, 1, 5, 0, 6];
        for (const c of order) { const col = mine.cols[c]; for (let r = col.length - 1; r >= 0; r--) if (col[r] < mine.hp) return upgradeBlockAt(c, r, false); }
        for (const c of order) { const col = mine.cols[c]; if (col.length < built[c] && addBlock(mine, c, 0)) return upgradeBlockAt(c, col.length - 1, false); }
        for (const c of order) { const col = mine.cols[c]; for (let r = col.length - 1; r >= 0; r--) if (col[r] === mine.hp) return upgradeBlockAt(c, r, false); }
        return false;
      }
      function giveMega() {
        if (guard >= RULES.blocksPerMega) guard = 0;
        megaReady = true; sfx("sparkle");
        stickerAt("⭐ MEGA SNOWBALL!", W() / 2, H() * 0.24, GOLD, 1.05, -4);
      }
      function onBlocked(x, y, z) {
        blocked++;
        if (!calm && guard < RULES.blocksPerMega) {
          guard++; floatText(`Blocked! ${guard}/${RULES.blocksPerMega}`, x, y + 0.9, z, "#88ebff", 0.95);
          if (guard >= RULES.blocksPerMega && !megaReady) giveMega();      // with a Mega in hand the full meter waits
          chips(); popChip("guard");
        }
        report("blocked");
      }
      function hitDecoy(x, y, z) {
        decoy.st = "hit"; decoy.t = 1.05; decoy.kb = 1; decoy.spin = 0;
        targetsHit++; bonusPts += 2; ctx.pickup("decoy");
        hitStop = 0.08; shake(0.18, 0.05); kick = 0.9;
        ring(x, y, z, 14, 3.2, false); flash.position.set(x, y, z + 0.2); flashT = 0.22; flash.visible = true;
        burst(x, y, z, 24, 2.4, 0.9); starBurst(x, y + 0.35, z, 18, true);
        sfx("splat"); sfx("sparkle");
        floatText("+2 BONUS!", x, y + 1.05, z, GOLD, 1.2);
        popChip("hits");
      }
      function onPlayerHitSuccess(isMega, x, y, z, directFoe, directDecoy, tag) {
        streak++; if (streak > bestStreak) bestStreak = streak;
        if (streak >= 2 && A.sfx && A.sfx.combo) try { A.sfx.combo(streak); } catch (e) { /* audio optional */ }
        if (streak > 0 && streak % 3 === 0) {
          if (!megaReady) giveMega();
          if (SD.Ach && SD.Ach.track) try { SD.Ach.track("snowball_win", { hits, bonusPts, streak, bestStreak, won: false }); } catch (e) {}
        }
        if (isMega) {
          bonusPts += 2; shake(0.28, 0.09);
          starBurst(x, y + 0.4, z, 20, true); ring(x, y, z, 18, 4.4, false);
          floatText("+2 MEGA!", x, y + 1.65, z, GOLD, 1.2);
          fortifyOneBlock();
          for (let j = 0; j < foes.length; j++) {
            const o = foes[j];
            if (o === directFoe || o.y < -0.9 || o.st === "hit") continue;
            if (Math.hypot(o.x - x, FOE_Z - z) < 2.35) hitFoe(o, o.x, headY(o) - 0.3, FOE_Z + 0.3, true);
          }
          if (directDecoy !== decoy && decoy.y >= -0.75 && decoy.st !== "hit" && Math.hypot(decoy.x - x, FOE_Z + 0.15 - z) < 2.35) {
            hitDecoy(decoy.x, decoy.y + 1.38, FOE_Z + 0.2);
          }
        }
        chips(); report(tag || (isMega ? "megaHit" : "hit"));
      }
      function hitFoe(f, x, y, z, isSplash) {
        f.st = "hit"; f.t = 1.25; f.kb = 1; f.shook = false; hits++; ctx.pickup("hit");
        f.k.react("oops");
        if (!isSplash) playFoeVoice(f, "hit");
        for (let i = 0; i < foes.length; i++) { const o = foes[i]; if (o !== f && o.st === "up" && !o.k.act) o.k.react(i % 2 ? "clap" : "thumbsup"); }   // good sports: "nice shot!"
        hitStop = 0.09; shake(0.2, 0.06); kick = 1; ring(x, y, z, 14, 3.4, false); flash.position.set(x, y, z + 0.2); flashT = 0.22; flash.visible = true;
        burst(x, y, z, 26, 2.6, 0.9); starBurst(x, y + 0.3, z, 12, false);
        sfx("splat"); sfx("ding");
        floatText("+1", x, y + 1.0, z, GOLD, 1.25);
        popChip("hits");
        if (hits % 10 === 0) setTimeout(() => ctx.alive && sfx("sparkle"), 180);
        if (hits === 5 || hits === SHARP_HITS) {
          setTimeout(() => { if (!ctx.alive) return; sfx("chime"); stickerAt(hits >= SHARP_HITS ? "🎀 Sharp Thrower!" : "5 hits!", W() / 2, H() * 0.36, GOLD, 1.1, -4); }, 260);
          if (hits === SHARP_HITS) setTimeout(() => ctx.alive && sfx("cheer"), 500);
        }
        if (isSplash) { chips(); report("hitFoe"); }
      }
      function playerHit(x, y, z) {
        taken++; sfx("splat"); sfx("bump"); kid.react("oops");
        burst(x, y, z, 16, 1.8, -0.5); ring(x, y, z, 10, 2.4, false);
        for (let i = 0; i < foes.length; i++) { const o = foes[i]; if (o.st === "up" && !o.k.act) o.k.react("wave"); }   // friendly: they laugh and wave
        const p = toScreen(x, y, z); showSplat(p.x, p.y);
        if (!calm) {
          if (snowyT <= 0) { snowyT = RULES.shakeOff; floatText("Brrr! Shake it off!", px, 2.9, KID_Z, "#ffffff", 0.95); }   // a second hit does not make it longer
          streak = 0; chips();
        }
        report("hitMe");
      }
      function chipBlock(f, c, x, y, z, dirZ, dmg) {
        if (c < 0 || c >= COLS) return;
        const col = f.cols[c]; if (!col.length) return;
        const top = col.length - 1, wasIce = col[top] > f.hp; col[top] -= (dmg || 1);
        const kind = f === theirs ? 0 : 1;
        if (col[top] <= 0) { col.pop(); dropDecals(kind, c); burst(x, y, z, 18, 2.1, dirZ); for (let i = 0; i < 7; i++) emit(chunks, x, y, z, U.rand(-2, 2), U.rand(2, 4), dirZ * U.rand(1, 2.5), 0.9); sfx("crunch"); if (f === theirs) shake(0.12, 0.03); }
        else {
          f.gp[c * MAXH + top] = 0.72; growing = true; burst(x, y, z, 12, 1.6, dirZ); sfx("bump");
          if (wasIce) {
            for (let i = 0; i < 8; i++) emit(stars, x, y + 0.1, z + dirZ * 0.1, U.rand(-1.8, 1.8), U.rand(0.8, 2.4), dirZ * U.rand(0.4, 1.2), 0.55, 0.48, 0.92, 1.0);
            floatText("Ice Blocked!", x, y + 0.5, z, "#88ebff", 0.85);
          } else addDecal(kind, U.clamp(x, spotX(c) - 0.3, spotX(c) + 0.3), U.clamp(y, top * BH + 0.22, top * BH + 0.4), z + dirZ * 0.07, U.rand(0.5, 0.62), c);
        }
        blocksDirty = true;
      }
      function megaSplashAt(x, y, z, r, tag) {
        for (let j = 0; j < foes.length; j++) {
          const f = foes[j]; if (f.y < -0.9 || f.st === "hit") continue;
          if (Math.hypot(f.x - x, FOE_Z - z) < r) {
            hitFoe(f, f.x, headY(f) - 0.3, FOE_Z + 0.3, false);
            onPlayerHitSuccess(true, x, y, z, f, null, tag);
            return true;
          }
        }
        if (decoy.y >= -0.75 && decoy.st !== "hit" && Math.hypot(decoy.x - x, FOE_Z + 0.15 - z) < r) {
          hitDecoy(decoy.x, decoy.y + 1.38, FOE_Z + 0.2);
          onPlayerHitSuccess(true, x, y, z, null, decoy, "hitTarget");
          return true;
        }
        return false;
      }
      let playerBallInAir = false;
      function stepBalls(dt) {
        const ducking = duckAmt > 0.55, myCol = colAt(px), wallOK = myCol >= 0 && mine.cols[myCol].length >= 2;
        let n = 0, hasMega = false, mx = 0, my = 0, mz = 0;
        playerBallInAir = false;
        for (let i = 0; i < NB; i++) {
          if (!bOn[i]) continue;
          const o = i * 10, pz = bF[o + 9], isMega = !!bMega[i];
          const t = (bF[o + 6] += dt), x = bF[o] + bF[o + 3] * t, y = bF[o + 1] + bF[o + 4] * t - 0.5 * GRAV * t * t, z = bF[o + 2] + bF[o + 5] * t;
          bF[o + 7] = x; bF[o + 8] = y; bF[o + 9] = z;
          let kill = false;
          if (bOwn[i] === 0) {                                    // the player's ball, flying toward -z
            const front = FW_Z + 0.42;
            if (pz > front && z <= front && y < wallH(theirs, x)) {
              const wc = colAt(x);
              chipBlock(theirs, wc, x, y, front, 1, isMega ? 2 : 1);
              if (isMega) {
                if (wc > 0) chipBlock(theirs, wc - 1, x - SPOT, y, front, 1, 1);
                if (wc >= 0 && wc < COLS - 1) chipBlock(theirs, wc + 1, x + SPOT, y, front, 1, 1);
                if (!megaSplashAt(x, y, front, 2.25, "megaHit")) {
                  bonusPts += 2; fortifyOneBlock(); starBurst(x, y + 0.3, front, 16, true);
                  floatText("+2 SMASH!", x, y + 0.9, front, GOLD, 1.05); streak = 0; chips();
                }
              } else if (streak > 0) { streak = 0; chips(); report("miss"); }
              kill = true;
            }
            if (!kill && decoy.y >= -0.75 && decoy.st !== "hit") {
              const rx = isMega ? 1.6 : (young ? 0.92 : 0.8), ymin = isMega ? decoy.y + 0.3 : decoy.y + 0.55, ymax = isMega ? decoy.y + 3.0 : decoy.y + 2.55;
              if (Math.abs(z - (FOE_Z + 0.15)) < (isMega ? 0.85 : 0.65) && Math.abs(x - decoy.x) < rx && y > ymin && y < ymax) {
                hitDecoy(x, y, z + 0.2); onPlayerHitSuccess(isMega, x, y, z + 0.2, null, decoy, "hitTarget"); kill = true;
              }
            }
            for (let j = 0; j < foes.length && !kill; j++) {
              const f = foes[j]; if (f.y < -0.9 || f.st === "hit") continue;
              const rx = isMega ? (young ? 1.65 : 1.55) : (young ? 0.82 : 0.72), ymin = isMega ? f.y + 0.5 : f.y + 0.95, ymax = isMega ? f.y + 3.5 : f.y + 3.1;
              if (Math.abs(z - FOE_Z) < (isMega ? 0.85 : 0.6) && Math.abs(x - f.x) < rx && y > ymin && y < ymax) {
                hitFoe(f, x, y, z + 0.3, false); onPlayerHitSuccess(isMega, x, y, z + 0.3, f, null, "hitFoe"); kill = true;
              }
            }
            if (!kill && z < -18) {
              if (streak > 0) { streak = 0; chips(); report("miss"); }
              const upFoe = foes.find((f) => f.st === "up");
              if (upFoe) playFoeVoice(upFoe, "dodge");
              kill = true;
            }
          } else {                                                // a ball thrown at the player, flying toward +z
            const front = WALL_Z - 0.42;
            if (pz < front && z >= front) {
              const c = colAt(x), h = wallH(mine, x), shield = ducking && wallOK && Math.abs(x - px) < 0.95;
              if (y < h || shield) { chipBlock(mine, shield ? myCol : c, x, Math.min(y, h), front, -1, 1); if (shield) onBlocked(x, y, front); kill = true; }
            }
            if (!kill && pz < KID_Z && z >= KID_Z && phase === "fight" && Math.abs(x - px) < 0.68 && y > 0.2 && y < (ducking ? 1.45 : 2.75)) { playerHit(x, y, z); kill = true; }
            if (!kill && z > 14) kill = true;
          }
          if (!kill && y < 0.05) {
            if (bOwn[i] === 0 && isMega && z < -1.5 && z > -8.5) {
              if (!megaSplashAt(x, 0.6, z, 2.2, "megaHit")) { starBurst(x, 0.3, z, 14, true); if (streak > 0) { streak = 0; chips(); report("miss"); } }
            } else if (bOwn[i] === 0 && streak > 0) { streak = 0; chips(); report("miss"); }
            if (bOwn[i] === 0 && z < 0) {
              const upFoe = foes.find((f) => f.st === "up");
              if (upFoe && Math.random() < 0.5) playFoeVoice(upFoe, "dodge");
            }
            burst(x, 0.08, z, 9, 1.2, 0); ring(x, 0.1, z, 9, 1.7, true); addDecal(2, x, 0.035, z, U.rand(0.75, 0.95)); if (bOwn[i] === 0) sfx("bump"); kill = true;
          }
          if (kill) { bOn[i] = 0; bMega[i] = 0; continue; }
          if (bOwn[i] === 0) playerBallInAir = true;
          if (t > 0.035) {
            const nBeads = calmFx ? 1 : 3;
            for (let k = 0; k < nBeads; k++) {
              const tl = t - (0.035 + k * 0.04);
              if (tl <= 0) continue;
              const bx = bF[o] + bF[o + 3] * tl, by = bF[o + 1] + bF[o + 4] * tl - 0.5 * GRAV * tl * tl, bz = bF[o + 2] + bF[o + 5] * tl;
              const cyan = k > 0 ? 0.68 : 0.94;
              emit(trail, bx, by, bz, 0, 0, 0, isMega ? 0.24 - k * 0.04 : 0.18 - k * 0.03, isMega ? 1 : cyan, isMega ? 0.90 : 0.96, isMega ? 0.45 : 1);
            }
          }
          if (isMega && t > 0.03) {
            const tl = Math.max(0, t - 0.045);
            const tx = bF[o] + bF[o + 3] * tl, ty = bF[o + 1] + bF[o + 4] * tl - 0.5 * GRAV * tl * tl, tz = bF[o + 2] + bF[o + 5] * tl;
            if (!calmFx || Math.random() < 0.45) {
              const whiteSp = Math.random() < 0.38;
              emit(stars, tx + U.rand(-0.14, 0.14), ty + U.rand(-0.14, 0.14), tz + U.rand(-0.08, 0.08), U.rand(-0.22, 0.22), U.rand(0.08, 0.38), U.rand(-0.15, 0.15), 0.42, 1, whiteSp ? 0.98 : U.rand(0.84, 0.92), whiteSp ? 0.92 : U.rand(0.24, 0.38));
            }
          } else if (!calmFx && Math.random() < 0.28) {
            emit(stars, x + U.rand(-0.08, 0.08), y + U.rand(-0.08, 0.08), z + U.rand(-0.08, 0.08), U.rand(-0.22, 0.22), U.rand(-0.1, 0.32), U.rand(-0.2, 0.2), 0.24, 0.88, 0.96, 1);
          }
          if (isMega) { hasMega = true; mx = x; my = y; mz = z; }
          dummy.position.set(x, y, z); dummy.rotation.set(t * 9, t * 5, 0);
          dummy.scale.setScalar(isMega ? 1.65 : 1.15); dummy.updateMatrix(); balls.setMatrixAt(n, dummy.matrix); ballRims.setMatrixAt(n, dummy.matrix);
          const s = U.clamp((isMega ? 0.28 : 0.2) - y * 0.012, 0.08, 0.3);
          dummy.position.set(x, 0.03, z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(s, s, 1); dummy.updateMatrix(); shads.setMatrixAt(n, dummy.matrix);
          n++;
        }
        const showHeldMega = !hasMega && megaReady && phase === "fight" && !isDucking() && duckAmt < 0.3;
        let bCount = n;
        if (showHeldMega && bCount < NB) {
          dummy.position.copy(handPos); dummy.rotation.set(T * 1.4, T * 2.1, 0);
          dummy.scale.setScalar(0.82); dummy.updateMatrix(); balls.setMatrixAt(bCount++, dummy.matrix);
        }
        for (let i = 0; i < foes.length && bCount < NB; i++) {
          const f = foes[i];
          if (!f.k.root.visible || f.st === "hit" || f.st === "down") continue;
          if (f.k.act && f.k.act.type === "throw" && f.k.act.p >= 0.45) continue;
          const h = f.k.hands && f.k.hands[1];
          if (!h) continue;
          h.getWorldPosition(hv0);
          dummy.position.copy(hv0); dummy.rotation.set(T * 1.5 + i, T * 2.1, 0);
          dummy.scale.setScalar(0.96); dummy.updateMatrix(); balls.setMatrixAt(bCount++, dummy.matrix);
        }
        if (bCount || balls.count) { balls.count = bCount; balls.instanceMatrix.needsUpdate = true; }
        if (n || ballRims.count) { ballRims.count = n; ballRims.instanceMatrix.needsUpdate = true; }
        if (n || shads.count) { shads.count = n; shads.instanceMatrix.needsUpdate = true; }
        if (hasMega) {
          v3.set(mx, my, mz).sub(cP).normalize().multiplyScalar(0.16);
          megaAura.visible = true; megaAura.position.set(mx + v3.x, my + v3.y, mz + v3.z); megaAura.scale.setScalar(1.06 + Math.sin(T * 12) * 0.05);
          megaGlow.visible = true; megaGlow.position.set(mx, my, mz); megaGlow.scale.setScalar(0.86 + Math.sin(T * 16) * 0.05);
          megaRing.visible = true; megaRing.position.set(mx, my, mz); megaRing.scale.setScalar(1.28 + 0.04 * Math.sin(T * 14));
          megaRing.rotation.set(0.58 + Math.sin(T * 2.4) * 0.14, T * 3.1, 0.36);
        } else if (showHeldMega) {
          const hx = handPos.x, hy = handPos.y, hz = handPos.z;
          v3.set(hx, hy, hz).sub(cP).normalize().multiplyScalar(0.12);
          megaAura.visible = true; megaAura.position.set(hx + v3.x, hy + v3.y, hz + v3.z); megaAura.scale.setScalar(0.64 + Math.sin(T * 7) * 0.03);
          megaGlow.visible = true; megaGlow.position.set(hx, hy, hz); megaGlow.scale.setScalar(0.50 + Math.sin(T * 8) * 0.03);
          megaRing.visible = true; megaRing.position.set(hx, hy, hz); megaRing.scale.setScalar(0.76 + 0.025 * Math.sin(T * 8));
          megaRing.rotation.set(0.58 + Math.sin(T * 2.4) * 0.14, T * 3.1, 0.36);
          if (Math.random() < dt * (calmFx ? 6 : 16)) {
            const whiteSp = Math.random() < 0.42;
            emit(stars, hx + U.rand(-0.2, 0.2), hy + U.rand(-0.18, 0.18), hz + U.rand(-0.1, 0.1), U.rand(-0.18, 0.18), U.rand(0.15, 0.45), U.rand(-0.12, 0.12), 0.36, 1, whiteSp ? 0.98 : 0.88, whiteSp ? 0.92 : 0.32);
          }
        } else {
          megaAura.visible = false; megaGlow.visible = false; megaRing.visible = false;
        }
      }
      function foeThrow(f) {
        const spread = young ? 1.5 : bonus ? 0.9 : 1.2, T = young ? 1.2 : bonus ? 0.85 : 1.0;
        const playerTy = duckAmt > 0.5 ? (kid._hip || 0.94) * 0.88 : (kid._shY || 1.55) + 0.15;
        const tx = px + U.rand(-spread, spread), ty = U.rand(playerTy - 0.18, playerTy + 0.22);
        const fHandY = f.y + ((f.k._shY || 1.55) + (f.k._ua || 0.36) * 0.7) * FOE_S;
        spawnBall(1, f.x + 0.42, fHandY, FOE_Z + 0.4, tx, ty, KID_Z, T);
        sfx("whoosh");
        if (Math.random() < 0.45) playFoeVoice(f, "throw");
      }
      function stepFoes(dt) {
        const live = phase === "fight";
        for (let i = 0; i < foes.length; i++) {
          const f = foes[i], k = f.k;
          f.t -= dt;
          if (f.st === "down") {
            if (f.y < DOWN_Y + 0.15 && Math.random() < dt * 0.6) f.x = U.clamp(f.home + U.rand(-0.7, 0.7), -3.3, 3.3);
            if (live && f.y < DOWN_Y + 0.15 && Math.random() < dt * 0.45) { const wy = wallH(theirs, f.x) + 0.15; for (let j = 0; j < 4; j++) emit(puff, f.x + U.rand(-0.2, 0.2), wy, FW_Z - 0.55, U.rand(-0.5, 0.5), U.rand(1.6, 2.8), U.rand(-0.3, 0.3), 0.5); }   // packing snow down there
            if (f.t <= 0 && live) { f.st = "peek"; f.t = U.rand(0.4, 0.65); }                 // a peek over the wall first: the tell before they pop up
          } else if (f.st === "peek") {
            if (f.t <= 0) {
              f.st = "up"; f.t = (calm ? U.rand(2.6, 4.0) : bonus ? U.rand(1.6, 2.3) : U.rand(2.2, 3.2)) + (young ? 0.5 : 0);
              f.thrown = calm; f.throwAt = f.t - (bonus ? U.rand(0.35, 0.65) : U.rand(0.6, 1.1)); f.wind = -1;
              if (Math.random() < 0.3) sfx("pop");
            }
          } else if (f.st === "up") {
            if (!calm) {
              if (!f.thrown && f.t <= f.throwAt && f.wind < 0) { k.react("throw"); f.wind = 0.24; }
              if (f.wind >= 0) { f.wind -= dt; if (f.wind < 0) { f.thrown = true; if (live) foeThrow(f); } }
            }
            if (!k.act && f.thrown && Math.random() < dt * (calm ? 0.35 : 0.5)) k.react(Math.random() < 0.5 ? "wave" : "hop");   // taunts
            if (f.t <= 0) { f.st = "down"; f.t = calm ? U.rand(1.0, 2.2) : bonus ? U.rand(0.8, 1.6) : U.rand(1.4, 2.8); }
          } else if (f.st === "hit") {
            if (!f.shook && f.t <= 0.62) { f.shook = true; k.react("hop"); burst(f.x, headY(f), FOE_Z + 0.5, 10, 1.5, 0.4); if (Math.random() < 0.6) sfx("pop"); }   // shakes the snow off and laughs
            if (f.t <= 0) { f.st = "down"; f.t = 2.0; }
          }
          const goal = f.st === "up" || (f.st === "hit" && f.t > 0.15) ? UP_Y : f.st === "peek" ? PEEK_Y + wallH(theirs, f.x) : DOWN_Y;
          f.y += (goal - f.y) * Math.min(1, dt * (goal > f.y ? (bonus ? 13 : 11) : 8));
          const vis = f.y > DOWN_Y + 0.2;
          k.root.visible = vis;
          if (!vis) continue;
          f.kb = Math.max(0, f.kb - dt * 2.2);
          k.faceTo(Math.atan2(px - f.x, KID_Z - FOE_Z) * 0.8);
          k.update(dt);
          const kb = f.kb * f.kb;
          k.root.position.set(f.x, f.y, FOE_Z - 0.35 * kb);
          k.root.rotation.x = -0.5 * kb;               // knocked back by the hit
          k.root.rotation.z = calmFx ? 0 : Math.sin(f.kb * 16) * 0.2 * f.kb;   // and a wobble
          k.solve(); k.root.updateMatrixWorld(true);
        }
        for (let i = 0; i < foes.length; i++) {          // snow on the faces of kids who were just hit
          const f = foes[i], on = f.st === "hit" && !f.shook && f.k.root.visible;
          facePos[i * 3] = f.x; facePos[i * 3 + 1] = on ? headY(f) - 0.05 : -9999; facePos[i * 3 + 2] = FOE_Z - 0.35 * f.kb * f.kb + 0.72 * FOE_S;
        }
        faceGeo.attributes.position.needsUpdate = true;
        // Bonus Snowman Decoy
        decoy.t -= dt;
        if (decoy.st === "down") {
          if (decoy.t <= 0 && live) {
            const leftDist = foes.reduce((m, f) => (f.y > -1.2 ? Math.min(m, Math.abs(f.x + 1.32)) : m), 9);
            const rightDist = foes.reduce((m, f) => (f.y > -1.2 ? Math.min(m, Math.abs(f.x - 1.32)) : m), 9);
            decoy.x = rightDist >= leftDist ? 1.32 : -1.32;
            decoy.st = "peek"; decoy.t = 0.35;
          }
        } else if (decoy.st === "peek") {
          if (decoy.t <= 0) {
            decoy.st = "up"; decoy.t = (calm || young ? 5.2 : bonus ? 3.6 : 4.2); decoy.spin = 0;
            sfx("jingle"); starBurst(decoy.x, UP_Y + 1.6, FOE_Z + 0.2, 8, true);
          }
        } else if (decoy.st === "up") {
          decoy.sparkT -= dt;
          if (decoy.sparkT <= 0) {
            decoy.sparkT = 0.42;
            emit(stars, decoy.x + U.rand(-0.2, 0.2), decoy.y + 2.05, FOE_Z + 0.25, U.rand(-0.3, 0.3), U.rand(0.5, 1.1), 0.2, 0.55, 1, 0.85, 0.25);
          }
          if (decoy.t <= 0 || !live) { decoy.st = "down"; decoy.t = bonus ? U.rand(7.5, 10.5) : U.rand(10.5, 14.5); }
        } else if (decoy.st === "hit") {
          decoy.kb = Math.max(0, decoy.kb - dt * 1.9); decoy.spin += dt * 13;
          if (decoy.t <= 0) { decoy.st = "down"; decoy.t = bonus ? U.rand(8, 11) : U.rand(11, 15); }
        }
        const dGoal = decoy.st === "up" || (decoy.st === "hit" && decoy.t > 0.2) ? UP_Y + 0.14 : decoy.st === "peek" ? PEEK_Y + 1.1 : DOWN_Y;
        decoy.y += (dGoal - decoy.y) * Math.min(1, dt * (dGoal > decoy.y ? 12 : 8));
        decoy.mesh.visible = decoy.y > DOWN_Y + 0.2;
        if (decoy.mesh.visible) {
          const kb = decoy.kb * decoy.kb, sway = decoy.st === "up" && !calmFx ? Math.sin(T * 5.2) * 0.1 : 0;
          decoy.mesh.position.set(decoy.x, decoy.y + (decoy.st === "up" && !calmFx ? Math.abs(Math.sin(T * 5.2)) * 0.06 : 0), FOE_Z + 0.15 - 0.35 * kb);
          decoy.mesh.rotation.set(-0.55 * kb, decoy.st === "hit" ? decoy.spin : sway * 0.4, sway);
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
      function repairFort(iceCount) {
        let n = 0, iced = 0;
        for (let c = 0; c < COLS; c++) {
          const col = mine.cols[c];
          for (let r = 0; r < col.length; r++) if (col[r] < mine.hp) { col[r] = mine.hp; mine.gp[c * MAXH + r] = 0.6; n++; }
          while (col.length < built[c]) { addBlock(mine, c, n * 0.07); n++; }
        }
        const order = [3, 2, 4, 1, 5, 0, 6];
        for (let pass = 0; pass < MAXH && iced < (iceCount || 0); pass++) {
          for (const c of order) {
            if (iced >= iceCount) break;
            const col = mine.cols[c], r = col.length - 1 - pass;
            if (r >= 0 && col[r] <= mine.hp) { upgradeBlockAt(c, r, true); iced++; }
          }
        }
        growing = true; blocksDirty = true; return n + iced;
      }

      /* ---------- input ---------- */
      const onKey = (e) => {
        const down = e.type === "keydown", k = e.key;
        const arrow = { ArrowLeft: "al", ArrowRight: "ar", ArrowUp: "au", ArrowDown: "ad" }[k];
        if (arrow && !selfAim) { keys[arrow] = down; if (down && phase === "fight") spot.on = true; e.preventDefault(); }
        else if (k === "ArrowLeft" || k === "a" || k === "A") { keys.l = down; e.preventDefault(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { keys.r = down; e.preventDefault(); }
        else if (k === "ArrowDown" || k === "s" || k === "S") { keys.duck = down; e.preventDefault(); }
        else if ((k === " " || k === "ArrowUp" || k === "w" || k === "W") && down && !e.repeat) {
          e.preventDefault();
          if (phase === "fight" && selfAim) requestThrow(true);
          else if (phase === "fight") {
            if (spot.x < 0 && !toldAim) { toldAim = true; hint("Aim with the arrow keys!", true); }
            aimAtSpot(); requestThrow();
          } else if (phase === "build" && k === " ") finishBuild();
        }
      };
      const letGo = () => { for (const k in keys) keys[k] = false; btnDuck = false; };
      const onBlur = letGo;
      window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlur);
      const duckOn = (e) => { e.preventDefault(); A.unlock(); btnDuck = true; try { duckBtn.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } };
      const duckOff = () => { btnDuck = false; };
      duckBtn.addEventListener("pointerdown", duckOn); duckBtn.addEventListener("pointerup", duckOff); duckBtn.addEventListener("pointercancel", duckOff);
      duckBtn.addEventListener("lostpointercapture", duckOff); duckBtn.addEventListener("contextmenu", (e) => e.preventDefault());
      ctx.onPointer((e) => {
        if (phase === "build") { if (e.type === "down") tapBuild(e.x, e.y); return; }
        if (phase !== "fight" && phase !== "pre") { ptr = null; return; }
        if (e.y <= H() * 0.8 && !(ptr && ptr.slide)) { setSpot(e.x, e.y); if (!selfAim) spot.on = false; }      // Space throws where the pointer was last
        if (e.type === "down") {
          if (e.y > H() * 0.8) ptr = { slide: true, x: e.x, px0: pxT };
          else { ptr = { slide: false }; aimAt(e); aim.show = 99; drawAim(); }
        } else if (e.type === "move" && ptr) {
          if (ptr.slide) pxT = U.clamp(ptr.px0 + (e.x - ptr.x) * (2 * XMAX) / (0.45 * W()), -XMAX, XMAX);
          else { aimAt(e); drawAim(); }
        } else if (e.type === "up" && ptr) {
          if (!ptr.slide) { aimAt(e); drawAim(); aim.show = 0; if (phase === "fight") requestThrow(); }
          ptr = null;
        }
      });

      /* ---------- the frame loop ---------- */
      let autoT = 0, autoDuck = false;
      function autoplay(dt) {
        autoT -= dt;
        if (phase === "build") { if (autoT <= 0) { autoT = 0.25; if (blocksLeft > 0) { const order = [3, 2, 4, 1, 5, 0, 6, 3, 2, 4, 1, 5, 3, 2]; packAt(order[BUILD_BLOCKS - blocksLeft]); } else finishBuild(); } return; }
        if (phase !== "fight") return;
        if (ammo === 0) autoDuck = true; else if (ammo >= AMMO_MAX) autoDuck = false;
        keys.duck = autoDuck;
        if (!autoDuck && autoT <= 0) { autoT = U.rand(0.55, 1.0); autoAim(); if (aim.foe >= 0 || Math.random() < 0.3) { aim.y += U.rand(-0.3, 0.3); drawAim(); aim.show = 0; requestThrow(); } }
      }
      if (HOOK) {
        HOOK.api = {
          hitMe: () => playerHit(px, 1.9, KID_Z - 0.3),
          hitFoe: (i) => { aim.show = 0; const f = foes[i || 0]; f.st = "up"; f.y = UP_Y; f.k.root.visible = true; hitFoe(f, f.x, headY(f) - 0.3, FOE_Z + 0.3, false); onPlayerHitSuccess(false, f.x, headY(f) - 0.3, FOE_Z + 0.3, f, null, "hitFoe"); },
          decoyUp: () => { decoy.st = "up"; decoy.t = 6; decoy.y = UP_Y + 0.14; decoy.mesh.visible = true; },
          mega: (on) => { megaReady = on !== false; chips(); },
          aim: (x, y) => {
            aimAt(rayAt(x, y)); aim.show = 99; aimBlend = 1;
            packBall.visible = ammo > 0 && !megaReady && duckAmt < 0.35;
            if (packBall.visible) { packBallMat.color.setHex(0xf7fbff); packBall.scale.setScalar(0.80); }
            kid.update(0); drawAim(); return aim.foe;
          },
          throwAt: (x, y) => { aimAt(rayAt(x, y)); drawAim(); aim.show = 0; requestThrow(); },
          foeAt: (i) => { const f = foes[i]; if (f.st !== "up" || f.y < -0.5) return null; const p = toScreen(f.x, headY(f) - 0.3, FOE_Z); return { x: p.x, y: p.y }; },
          spot: () => ({ x: spot.x * W(), y: spot.y * H(), foe: aim.foe, on: spot.on }),
          foeUp: (i) => { const f = foes[i || 0]; f.st = "up"; f.t = 6; f.thrown = true; f.wind = -1; },
          headPx: (i) => { const f = foes[i || 0], a = toScreen(f.x, headY(f) + 0.6 * FOE_S, FOE_Z).y, b = toScreen(f.x, headY(f) - 0.6 * FOE_S, FOE_Z).y; return Math.round(b - a); },
          ammo: (n) => { ammo = n; chips(); },
          ready: () => finishBuild(), end: () => { timeLeft = Math.min(timeLeft, 0.05); buildLeft = Math.min(buildLeft, 0.05); }
        };
      }

      ctx.every((rdt) => {
        if (ended) return;
        let dt = rdt * TS;
        if (hitStop > 0) { hitStop -= rdt; dt *= 0.06; }           // a tiny freeze on impact
        T += dt;
        if (HOOK && HOOK.auto) autoplay(dt);
        // player: slide, duck, pack, throw timers
        const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        if (kx && phase !== "build") pxT = U.clamp(pxT + kx * 4.2 * dt, -XMAX, XMAX);
        const ox = px; px += (pxT - px) * Math.min(1, dt * (phase === "build" ? 6 : 9)); if (Math.abs(pxT - px) < 0.002) px = pxT;
        moveAmt += ((Math.abs(px - ox) > dt * 0.4 ? 1 : 0) - moveAmt) * Math.min(1, dt * 10);
        const ducking = isDucking();
        if (phase === "fight") stepSpot(dt);
        if (snowyT > 0) { snowyT -= dt; if (Math.random() < dt * (calmFx ? 6 : 24)) emit(puff, px + U.rand(-0.35, 0.35), U.rand(0.9, 1.9), kidZ - 0.2, U.rand(-1.6, 1.6), U.rand(0.6, 2), U.rand(-0.6, 0.6), 0.45); }
        kid.root.rotation.z = snowyT > 0 && !calmFx ? Math.sin(snowyT * 34) * 0.09 : 0;
        duckAmt += ((ducking ? 1 : 0) - duckAmt) * Math.min(1, dt * 14);
        const aimingNow = aim.show > 0 && phase === "fight" && !ducking && duckAmt < 0.3 && throwQ < 0;
        aimBlend += ((aimingNow ? 1 : 0) - aimBlend) * Math.min(1, dt * 18);
        const near = Math.abs(pxT - px) < 0.4;
        if (near) buildCrouch = Math.max(0, buildCrouch - dt * 2.2);
        const targetZ = (phase === "build" ? 4.65 : KID_Z) - 0.38 * duckAmt;
        kidZ += (targetZ - kidZ) * Math.min(1, dt * 9);
        kid.root.position.x = px; kid.root.position.z = kidZ;
        if (!kid.act && throwQ < 0) kid.faceTo(phase === "build" ? (!near ? (pxT > px ? 1.75 : -1.75) : buildCrouch > 0.15 ? Math.PI : 0.3) : phase === "end" || duckAmt > 0.25 ? Math.atan2(cP.x - px, cP.z - KID_Z) : Math.PI);
        let fortPacking = false;
        if (ducking && duckAmt > 0.7 && phase === "fight" && snowyT <= 0) {
          if (ammo < AMMO_MAX) {
            fortPackT = 0; packT += dt;
            if (packT >= PACK_S) {
              packT -= PACK_S; ammo++;
              if (A.sfx && A.sfx.snowPack) try { A.sfx.snowPack(); } catch (e) { /* audio optional */ } else sfx("crunch");
              chips(); report("pack");
              floatText(ammo === AMMO_MAX ? "Full!" : "+1", packBall.position.x, packBall.position.y + 0.55, packBall.position.z, GOLD, ammo === AMMO_MAX ? 1.1 : 0.95);
              burst(packBall.position.x, packBall.position.y, packBall.position.z, 5, 0.6, 0);
              if (ammo === AMMO_MAX) packT = 0;
            }
          } else {
            const fc = U.clamp(Math.round(px / SPOT + 3), 0, COLS - 1), col = mine.cols[fc];
            const canFort = col.length < built[fc] || col.some((hp) => hp <= mine.hp);
            if (canFort) {
              fortPacking = true; fortPackT += dt;
              if (fortPackT >= 1.15) {
                fortPackT -= 1.15;
                if (A.sfx && A.sfx.snowPack) try { A.sfx.snowPack(); } catch (e) { /* audio optional */ } else sfx("crunch");
                fortifyColumn(fc); report("fortify");
              }
            } else fortPackT = 0;
          }
        } else if (!ducking) { packT = 0; fortPackT = 0; }
        const holdThrowBall = phase === "fight" && duckAmt <= 0.5 && ammo > 0 && !megaReady && (aim.show > 0 || throwQ >= 0);
        packBall.visible = holdThrowBall || (duckAmt > 0.5 && phase === "fight" && (ammo < AMMO_MAX || fortPacking));
        if (packBall.visible) {
          if (holdThrowBall) {
            packBallMat.color.setHex(0xf7fbff);
            packBall.scale.setScalar(0.80);
            packBall.position.copy(handPos);
          } else {
            packBallMat.color.setHex(fortPacking ? 0xd8f3ff : 0xf7fbff);
            const pFrac = fortPacking ? fortPackT / 1.15 : packT / PACK_S;
            packBall.scale.setScalar(0.45 + 0.4 * Math.min(1, pFrac));   // grows to mitten size (r ~0.15), never past the chest
          }
        }
        const step = fortPacking ? Math.round(fortPackT / 1.15 * 20) : ammo >= AMMO_MAX ? 20 : Math.round(packT / PACK_S * 20);
        const ringMode = fortPacking ? 100 + step : step;
        if (ringMode !== ringStep) {
          ringStep = ringMode;
          duckRing.style.background = fortPacking ? `linear-gradient(90deg, #5ee3ff ${step * 5}%, rgba(255,255,255,.88) 0)` : `linear-gradient(90deg, ${GOLD} ${step * 5}%, rgba(255,255,255,.88) 0)`;
        }
        duckBtn.style.filter = ducking ? "brightness(.92)" : ""; duckBtn.style.transform = ducking ? "translateY(3px)" : "";
        const empty = phase === "fight" && ammo === 0 && !ducking;
        if (empty !== emptyOn) { emptyOn = empty; duckBox.classList.toggle("sb-empty", empty); }
        if (cd > 0) cd -= dt;
        if (throwQ >= 0) {
          throwQ -= dt;
          if (throwQ < 0) {
            const hx = handPos.x, hy = handPos.y, hz = handPos.z;
            spawnBall(0, hx, hy, hz, qx, qy, qz, throwTime(qx, qz), qMega);
            sfx("whoosh"); if (qMega) sfx("sparkle");
            kick = Math.max(kick, qMega ? 1.0 : 0.75);
            for (let i = 0; i < 5; i++) emit(puff, hx, hy, hz, U.rand(-0.8, 0.8), U.rand(0.2, 1.2), U.rand(0.3, 1.4), 0.3);
          }
        }
        if (throwA >= 0) { throwA += dt; if (throwA > 0.45) throwA = -1; }
        if (queued && cd <= 0 && throwQ < 0 && snowyT <= 0) { if (phase === "fight" && ammo > 0 && !isDucking()) doThrow(); else queued = false; }
        // aim visuals: reticle (gold + pulse when locked on a kid, white ghost otherwise), bold arc dots anchored at handPos
        if (aim.show > 0 && throwQ < 0 && (!playerBallInAir || spot.on)) {
          aim.show -= dt; ret.visible = arc.visible = true;
          drawAim();
          aim.lockP = Math.max(0, aim.lockP - rdt * 5);
          const locked = aim.foe >= 0, pulse = locked ? 1 + Math.sin(T * 12) * 0.07 + aim.lockP * 0.5 : 1;
          ret.scale.setScalar(pxScale(Math.max(68, H() * 0.092)) * pulse * (megaReady ? 1.12 : 1));
          ret.material.opacity = Math.min(1, aim.show * 4) * (locked || megaReady ? 1 : 0.8);
          arc.material.opacity = Math.min(1, aim.show * 4); arc.material.size = U.clamp(H() * 0.029, 18, 32);
          arc.material.color.setHex(megaReady ? 0xffd23f : 0xffffff);
        } else {
          if (aim.show > 0) aim.show = 0;
          if (ret.visible || arc.visible) { ret.visible = arc.visible = false; }
        }
        iceTick -= dt;
        if (iceTick <= 0) {
          iceTick = 0.28;
          for (let c = 0; c < COLS; c++) {
            const col = mine.cols[c];
            for (let r = 0; r < col.length; r++) if (col[r] > mine.hp && Math.random() < 0.45) emit(stars, spotX(c) + U.rand(-0.35, 0.35), (r + 0.5) * BH + U.rand(-0.1, 0.2), WALL_Z + 0.35, U.rand(-0.15, 0.15), U.rand(0.25, 0.7), U.rand(0.1, 0.3), 0.5, 0.48, 0.92, 1.0);
          }
        }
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
        } else if (phase === "end") {
          winT -= rdt;
          if (winT <= 0) {
            winT = 0.7; winN++;
            if (winN % 2) kid.react(winN === 1 ? "cheer" : "dance");
            starBurst(px + U.rand(-0.8, 0.8), 3.3, KID_Z - 0.2, 14, true);
            const f = foes[winN % 3]; starBurst(f.x, headY(f) + 0.7, FOE_Z, 10, winN % 2 === 0);
            if (!f.k.act) f.k.react(["clap", "cheer", "thumbsup", "wave"][winN % 4]);
            for (let i = 0; i < 14; i++) emit(puff, U.rand(-4, 4), U.rand(4.2, 5.4), U.rand(FW_Z, KID_Z), U.rand(-0.3, 0.3), -0.4, 0, 1.4);   // a soft snow shower
          }
        }
        if (flashT > 0) { flashT -= rdt; const k = 1 - Math.max(0, flashT) / 0.22; flash.scale.setScalar(0.5 + 1.5 * k); flash.material.opacity = 1 - k * k; if (flashT <= 0) flash.visible = false; }
        stepFoes(dt); stepBalls(dt);
        stepPts(puff, dt, 5, 2.2); stepPts(chunks, dt, 12, 0.6); stepPts(stars, dt, 3, 2.5); stepPts(trail, dt, 0, 0); stepDecals(dt);
        flushBlocks(dt);
        stepCam(rdt, false);
        if (HOOK && Math.floor(T * 4) !== Math.floor((T - dt) * 4)) report();
      });

      /* ---------- the flow ---------- */
      const wait = (s) => ctx.wait(s / TS);
      let goTimer = null;
      function clearGoBanner() {
        if (goTimer) { clearTimeout(goTimer); goTimer = null; }
        const bn = document.getElementById("banner"), bt = document.getElementById("bannerText");
        if (bn) { bn.style.transition = "none"; bn.style.opacity = ""; bn.classList.remove("show"); }
        if (bt) bt.textContent = "";
        ctx.banner("");
      }
      function fight(secs, isBonus) {
        clearGoBanner();
        bonus = isBonus; timeLeft = secs; lastClock = -1; phase = "fight"; cd = 0;
        for (let i = 0; i < foes.length; i++) { foes[i].st = "down"; foes[i].t = 0.4 + i * 0.7; foes[i].thrown = true; foes[i].wind = -1; }
        decoy.st = "down"; decoy.t = isBonus ? 5.5 : 7.5; decoy.y = DOWN_Y; decoy.mesh.visible = false;
        chips(); report("fight");
        return new Promise((r) => { roundDone = r; });
      }
      async function countdown() {
        const bn = document.getElementById("banner");
        if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
        for (const n of ["3", "2", "1"]) { ctx.banner(n, 650); sfx("tick"); await wait(0.75); }
        if (bn) { bn.style.transition = "none"; bn.style.opacity = ""; }
        ctx.banner("Go!", 360); sfx("ding");
        goTimer = setTimeout(() => { goTimer = null; if (ctx.alive && phase !== "fight") clearGoBanner(); }, 360);
      }
      function endRound() {
        const bn = document.getElementById("banner");
        if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
        sfx("buzzer"); kid.react("cheer"); ptr = null; aim.show = 0; spot.on = false; snowyT = 0; letGo();
        megaAura.visible = false; megaGlow.visible = false; megaRing.visible = false; decoy.st = "down"; decoy.t = 99;
        for (let i = 0; i < foes.length; i++) { const f = foes[i]; f.st = "up"; f.t = 1.6; f.thrown = true; f.wind = -1; f.k.react(i === 1 ? "wave" : "cheer"); }
      }
      async function flow() {
        mine.gp.fill(1); placePlus(); chips(); report("build");
        stepCam(0, true);
        ctx.banner("Tap the green + to build!", 4200, "Build your snow fort! Tap a green plus to pack a block.");
        ctx.actions([{ label: "Ready!", kind: "green", onClick: () => finishBuild() }]);
        const extra = await new Promise((r) => { buildDone = r; if (phase !== "build") r(0); });
        sfx("cheer"); kid.react("cheer");
        ctx.banner("Great fort!", 2000, extra ? "We packed your last blocks for you. Great fort!" : true);
        await wait(1.8);
        duckBox.style.display = "block";
        ctx.banner(calm ? "Tap a kid to throw!" : "Tap to throw! Duck to hide.", 4000, calm ? "Tap a kid to throw! The other kids won't throw back." : `Tap to throw! Hold Duck to hide and make snowballs. Block ${RULES.blocksPerMega} snowballs for a Mega Snowball!`);
        await wait(3.8);
        await countdown();
        await fight(ROUND1, false);
        endRound();
        ctx.banner("Time’s up! Question break!", 2600, "Time's up! Question break! The more you get right, the longer the bonus round.");
        await wait(2.8);
        duckBox.style.display = "none"; phase = "quiz"; chipMode = ""; ctx.chips(null); report("quiz");
        const r = await ctx.ask({ count: QN, retry: false });
        correct = r.correct || 0; total = r.total || 0;
        bonusSecs = bonusSeconds(total ? correct / total : 0); ammo = AMMO_MAX; lastAmmo = AMMO_MAX; timeLeft = bonusSecs; bonus = true; phase = "pre"; chips(); report("bonus");
        bonusGlow.style.display = "block";
        const fixed = repairFort(correct);
        ctx.banner(`${correct} right! ${bonusSecs} bonus seconds!`, 3200, `${correct} right! Bonus round: ${bonusSecs} seconds!`);
        if (fixed) sfx("sparkle");
        await wait(3.3);
        duckBox.style.display = "block";
        ctx.banner(fixed ? "Fort fortified! Get ready!" : "Get ready!", 2400, fixed ? (calm ? "Your fort is fixed with ice blocks! Get ready!" : "Your fort is fixed with ice blocks! They throw faster now!") : (calm ? "Get ready!" : "They throw faster now!"));
        await wait(2.4);
        await countdown();
        await fight(bonusSecs, true);
        endRound(); phase = "end"; camMode = "win"; winT = 0.5; kid.faceTo(Math.atan2(3.0, 6.6)); duckBox.style.display = "none"; bonusGlow.style.display = "none"; chipMode = ""; ctx.chips(null);
        for (let i = 0; i < foes.length; i++) { foes[i].t = 3.6; foes[i].k.react(["clap", "cheer", "wave"][i]); }   // everybody had fun: they clap, cheer and wave
        ctx.banner(hits >= 10 ? "What a snowball champ!" : "Great snowball fight!", 2400);
        playFoeVoice(foes[U.randi(0, foes.length - 1)], "win", true);
        A.sfx.cheer && setTimeout(() => ctx.alive && sfx("cheer"), 400);
        await wait(2.8);
        ended = true; report("results");
        const finalStars = SD.Games.starsFor(correct, total, maxStars);
        if (SD.Ach && SD.Ach.track) {
          try { SD.Ach.track("snowball_win", { hits, bonusPts, bestStreak, stars: finalStars, maxStars, correct, total, won: hits >= 5 }); } catch (e) {}
        }
        ctx.finish({
          title: hits >= 10 ? "Snowball champ!" : hits >= 5 ? "Great throwing!" : "Nice snowball fight!",
          lines: [
            total ? `Questions right: ${correct} of ${total}` : "",
            hits >= SHARP_HITS ? `🎀 Sharp Thrower ribbon: ${hits} hits!` : `Hits: ${hits} (${SHARP_HITS} hits = Sharp Thrower ribbon)`,
            bonusPts > 0 ? `Bonus points: +${bonusPts}` + (targetsHit > 0 ? ` (${targetsHit} bonus target${targetsHit === 1 ? "" : "s"})` : "") : "",
            bestStreak >= 2 ? `Best hit streak: ${bestStreak} in a row` : "",
            `Bonus round: ${bonusSecs} seconds`,
            calm ? "Calm Mode was on" : `Snowballs blocked by your fort: ${blocked}`
          ].filter(Boolean),
          score: (hits + bonusPts) * 10 + correct * 20, right: correct, total
        });
      }

      ctx.snowballCleanup = () => {
        if (goTimer) { clearTimeout(goTimer); goTimer = null; }
        const bn = document.getElementById("banner");
        if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur);
        els.forEach((d) => d.remove());
        kid.poseHook = null; kid.act = null; kid.root.position.y = 0; kid.root.scale.set(1, 1, 1);
        E.camera.fov = fov0; E.camera.updateProjectionMatrix();
        kid.root.rotation.z = 0; E.snowAt(0, 0);
      };
      return flow();
    },
    exit(ctx) { if (ctx.snowballCleanup) { ctx.snowballCleanup(); ctx.snowballCleanup = null; } }
  });
})(window.SD);
