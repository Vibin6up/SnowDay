/* Three.js + DOM view layer for Snowball Fight (SD.SnowView).
   Pure consumer of SD.SnowRules state + events via sync(state, events, rdt).
   Zero rule mutation: no scoring, no phase timers, no RNG decisions affecting gameplay. */
(function (SD) {
  "use strict";

  var C = (SD.SnowRules && SD.SnowRules.CONST) || {
    KID_Z: 4.9, WALL_Z: 3.55, FW_Z: -3.7, FOE_Z: -4.85,
    SPOT: 1.12, BH: 0.6, COLS: 7, MAXH: 3, XMAX: 3.4,
    GRAV: 14, NB: 30, DOWN_Y: -2.4, UP_Y: 0.12, PEEK_Y: -1.48,
    FOE_S: 1.15, FOV: 34, FOE_X: [-2.6, 0, 2.6], AMMO_MAX: 6,
    PACK_S: 0.6, FORT_PACK_S: 1.15, SHARP_HITS: 10, INK: "#1d2b4f", GOLD: "#ffd23f"
  };
  var RULES = (SD.SnowRules && SD.SnowRules.RULES) || { blocksPerMega: 5, shakeOff: 0.8 };
  var spotX = function (c) { return (c - 3) * C.SPOT; };
  var backOut = function (t) {
    if (t <= 0) return 0.001;
    if (t >= 1) return 1;
    var s = 1.9, u = t - 1;
    return 1 + (s + 1) * u * u * u + s * u * u;
  };
  var throwTime = function (tx, tz, hx, hz) {
    var v = 0.36 + Math.hypot(tx - hx, tz - hz) * 0.03;
    return v < 0.42 ? 0.42 : v > 0.75 ? 0.75 : v;
  };

  /** One chunky packed-snow block: sculpted hand-cut snow brick with crisp bevels, subtle organic chisel texture,
      deeper cool-blue recessed contact seam AO shading, and a bright snow cap so stacked blocks read as distinct bricks. */
  function blockGeo(E, THREE) {
    return E.geo("sb.block6", function () {
      var w = 1.02, h = 0.56, d = 0.82, r = 0.085, ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
      var g = new THREE.BoxGeometry(w, h, d, 6, 4, 4), p = g.attributes.position, n = g.attributes.normal, col = [];
      var cL = new THREE.Color(0x5e7cb2), cA = new THREE.Color(0x98b4e0), cS = new THREE.Color(0xd8e8fb), cB = new THREE.Color(0xffffff), c = new THREE.Color();
      var cl = function (v, a) { return v < -a ? -a : v > a ? a : v; };
      var snap = function (v, half, inner) { var a = Math.abs(v), q = a / half; return q > 0.99 ? v : q > 0.45 ? Math.sign(v) * inner : v * 0.55; };
      for (var i = 0; i < p.count; i++) {
        var x0 = snap(p.getX(i), w / 2, ix), y0 = snap(p.getY(i), h / 2, iy), z0 = snap(p.getZ(i), d / 2, iz);
        var cx = cl(x0, ix), cy = cl(y0, iy), cz = cl(z0, iz);
        var nx = x0 - cx, ny = y0 - cy, nz = z0 - cz;
        var L = Math.hypot(nx, ny, nz) || 1;
        nx /= L; ny /= L; nz /= L;
        var chisel = Math.sin(x0 * 11.3 + z0 * 7.1 + y0 * 5.3) * Math.cos(z0 * 9.7 - x0 * 4.3);
        var rr = r * (1 + 0.16 * chisel);
        var bump = 0.012 * Math.sin(x0 * 14.2 - y0 * 8.4 + z0 * 6.9);
        var px = cx + nx * rr + nx * bump;
        var py = cy + ny * rr + (ny > 0.25 ? Math.abs(bump) * 0.8 : bump * 0.4);
        var pz = cz + nz * rr + nz * bump;
        p.setXYZ(i, px, py, pz); n.setXYZ(i, nx, ny, nz);
        var t = Math.min(1, Math.max(0, (py + h / 2) / h));
        if (t < 0.18) c.copy(cL).lerp(cA, t / 0.18);
        else c.copy(cA).lerp(cS, Math.pow((t - 0.18) / 0.82, 0.78));
        c.lerp(cB, Math.min(1, Math.max(0, (ny - 0.35) / 0.55)));
        var texShade = 0.96 + 0.04 * chisel;
        col.push(c.r * texShade, c.g * texShade, c.b * texShade);
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingSphere();
      return g;
    });
  }

  function create(ctx, state, opts) {
    opts = opts || {};
    var E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, S = ctx.Scenery, kid = ctx.kid, UI = ctx.UI;
    var INK = C.INK, GOLD = C.GOLD;
    var calmFx = opts.calmFx != null ? !!opts.calmFx : !!E.reduceMotion;
    var selfAim = !!opts.selfAim;
    var grade = state.grade || ctx.grade || 3;
    var young = !!state.young;
    var sfx = function (n, arg) { var f = A && A.sfx && A.sfx[n]; if (f) try { f(arg); } catch (e) { /* audio optional */ } };
    var W = function () { return window.innerWidth; };
    var H = function () { return window.innerHeight; };
    var fov0 = E.camera.fov;
    E.camera.fov = C.FOV;
    E.camera.updateProjectionMatrix();

    var localSide = state.localSide || (state.sideOf ? state.sideOf(state.localSeat) : "A");
    var otherSide = localSide === "A" ? "B" : "A";
    var nearSideInfo = (state.sides && state.sides[localSide]) || { label: "Snow Pals", pennant: 0x3f8fe0 };
    var farSideInfo = (state.sides && state.sides[otherSide]) || { label: "Snow Buddies", pennant: 0xd93a48 };
    var nearPennant = nearSideInfo.pennant != null ? nearSideInfo.pennant : 0x3f8fe0;
    var farPennant = farSideInfo.pennant != null ? farSideInfo.pennant : 0xd93a48;

    /* ---------- scenery ---------- */
    var kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
    var kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
    var kitHandles = [];
    ctx.add(S.ground(80));
    var mtn = S.mountains(); mtn.position.z = -8; ctx.add(mtn);
    var sbTrees = [
      [-10.4, -2.2, 1.18], [-13.2, -7.4, 1.48], [-10.8, -12.6, 0.96], [-11.8, 3.2, 1.02], [-14.2, -16.5, 1.38],
      [10.8, -2.8, 1.26], [13.4, -8.6, 1.04], [10.6, -13.2, 1.52], [11.6, 2.6, 1.08], [14.0, -17.0, 1.32],
      [-8.4, -18.2, 1.36], [-6.2, -15.4, 0.92], [-3.8, -21.5, 1.58], [0.8, -23.0, 1.12], [4.4, -19.2, 1.46], [7.8, -15.8, 1.06]
    ];
    if (kitOn) {
      var kitPines = SD.KitGames.mountPineForest(kitRoot, sbTrees, { lod: 1, name: "sd_kit_snowball_pines" });
      if (kitPines) kitHandles.push(kitPines);
    } else {
      ctx.add(S.forest(sbTrees));
    }
    ctx.add(S.drifts([
      [-8, -6, 2.2, 0.7, 1.4], [8.5, -5, 2.6, 0.8, 1.5], [-7.5, 7, 2, 0.6, 1.3], [8.2, 7.5, 2.4, 0.7, 1.4],
      [0, C.FW_Z - 2.4, 4.2, 0.35, 1.2, 0], [-4.7, C.WALL_Z + 0.1, 1.0, 0.3, 0.9], [4.7, C.WALL_Z + 0.1, 1.0, 0.3, 0.9],
      [-4.7, C.FW_Z, 1.0, 0.3, 0.9], [4.7, C.FW_Z, 1.0, 0.3, 0.9], [0, C.WALL_Z, 3.8, 0.22, 0.85, 0], [0, C.FW_Z, 3.8, 0.22, 0.85, 0],
      [-3.4, 0.2, 1.2, 0.3, 0.8], [3.6, 1.2, 1.0, 0.26, 0.7]
    ]));
    (function decor() {
      var P = [], ball = function (r) { return new THREE.SphereGeometry(r, 8, 6); };
      var cyl = function (a, b, h) { return new THREE.CylinderGeometry(a, b, h, 6); };
      var m4 = new THREE.Matrix4(), ax = new THREE.Vector3(), ay = new THREE.Vector3(0, 0, 1), az = new THREE.Vector3(), sc = new THREE.Vector3();
      var bevelBrick = function (w, h, d, r) {
        var g = new THREE.BoxGeometry(w, h, d, 3, 2, 2), p = g.attributes.position, n = g.attributes.normal;
        var ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
        var cl = function (v, a) { return v < -a ? -a : v > a ? a : v; };
        for (var i = 0; i < p.count; i++) {
          var x0 = p.getX(i), y0 = p.getY(i), z0 = p.getZ(i);
          var cx = cl(x0, ix), cy = cl(y0, iy), cz = cl(z0, iz);
          var nx = x0 - cx, ny = y0 - cy, nz = z0 - cz;
          var L = Math.hypot(nx, ny, nz) || 1;
          nx /= L; ny /= L; nz /= L;
          p.setXYZ(i, cx + nx * r, cy + ny * r, cz + nz * r); n.setXYZ(i, nx, ny, nz);
        }
        g.computeBoundingSphere(); return g;
      };
      var pennant = function (x, y, z, col, dir, len, hgt) {
        m4.makeBasis(ax.set(0, dir, 0), ay, az.set(dir, 0, 0)).scale(sc.set(hgt / 1.732, 1, len / 1.5)).setPosition(x + dir * len / 3, y, z);
        P.push({ g: new THREE.CylinderGeometry(1, 1, 0.035, 3), c: col, m: m4.clone() });
      };
      var tower = function (x, z, col, dir, h) {
        P.push({ g: new THREE.CylinderGeometry(0.50, 0.62, h * 0.54, 10), c: 0x9fb6de, c2: 0xe9f1fc, p: [x, h * 0.27, z] });
        P.push({ g: new THREE.CylinderGeometry(0.47, 0.51, h * 0.44, 10), c: 0xc2d5ef, c2: 0xffffff, p: [x, h * 0.76, z], r: [0, 0.3, 0] });
        P.push({ g: new THREE.CylinderGeometry(0.51, 0.48, 0.12, 10), c: 0xb7cbe9, c2: 0xf7fbff, p: [x, h - 0.04, z] });
        P.push({ g: new THREE.CylinderGeometry(0.43, 0.43, 0.06, 10), c: 0xd8e6fa, c2: 0xffffff, p: [x, h + 0.02, z] });
        for (var i = 0; i < 6; i++) {
          var a = i / 6 * Math.PI * 2 + 0.26, mh = 0.20 + (i % 2 ? 0.03 : -0.01);
          P.push({ g: bevelBrick(0.24, mh, 0.17, 0.032), c: 0x9eb6df, c2: 0xffffff, p: [x + Math.cos(a) * 0.42, h + mh * 0.46, z + Math.sin(a) * 0.42], r: [0, -a + Math.PI / 2, 0] });
        }
        for (var j = 0; j < 3; j++) {
          var a2 = j * 2.1 + (dir > 0 ? 0.4 : 2.5);
          P.push({ g: bevelBrick(0.30, 0.20, 0.22, 0.036), c: 0x9ab2dc, c2: 0xf2f7ff, p: [x + Math.cos(a2) * 0.50, 0.11, z + Math.sin(a2) * 0.50], r: [0, -a2, 0] });
        }
        P.push({ g: cyl(0.035, 0.045, 1.5), c: 0x5f3d24, c2: 0x9a6a3e, p: [x, h + 0.75, z] });
        P.push({ g: ball(0.07), c: 0xffcf4a, p: [x, h + 1.52, z] });
        pennant(x + dir * 0.03, h + 1.22, z, col, dir, 0.68, 0.40);
        pennant(x + dir * 0.03, h + 1.22, z + 0.02, 0xffffff, dir, 0.28, 0.18);
      };
      // Side-colored friendly pennants (colored from state.sideOf(seat))
      tower(-4.70, C.WALL_Z, nearPennant, 1, 1.45);
      tower(4.70, C.WALL_Z, nearPennant, -1, 1.25);
      tower(-4.75, C.FW_Z, farPennant, 1, 1.3);
      tower(4.75, C.FW_Z, farPennant, -1, 1.55);

      P.push({ g: new THREE.CylinderGeometry(0.24, 0.18, 0.34, 10), c: 0xb92d3c, c2: 0xe8505d, p: [4.0, 0.17, C.WALL_Z - 1.0] });
      P.push({ g: ball(0.22), c: 0xdbe7f8, c2: 0xffffff, p: [4.0, 0.33, C.WALL_Z - 1.0], s: [1, 0.6, 1] });
      (function leanedShovel() {
        var base = new THREE.Vector3(-3.35, 0.025, C.FW_Z + 0.58);
        var up = new THREE.Vector3(-0.46, 1.0, -0.22).normalize();
        var right = new THREE.Vector3(1, 0, 0.25).normalize();
        var fwd = new THREE.Vector3().crossVectors(right, up).normalize();
        right.crossVectors(up, fwd).normalize();
        var sm = new THREE.Matrix4().makeBasis(right, up, fwd).setPosition(base);
        var addS = function (g, c, c2, lx, ly, lz, rx) {
          var lm = new THREE.Matrix4().makeRotationX(rx || 0).setPosition(lx, ly, lz);
          P.push({ g: g, c: c, c2: c2, m: sm.clone().multiply(lm) });
        };
        addS(new THREE.BoxGeometry(0.42, 0.42, 0.036), 0x3a6ec2, 0x72a0ea, 0, 0.21, 0, 0);
        [-0.20, 0.20].forEach(function (sx) { addS(new THREE.BoxGeometry(0.03, 0.40, 0.075), 0x3462b0, 0x6290dc, sx, 0.21, 0.025, 0); });
        addS(new THREE.BoxGeometry(0.06, 0.26, 0.06), 0x3462b0, 0x6290dc, 0, 0.34, 0.02, 0);
        addS(cyl(0.034, 0.034, 0.96), 0x8a5a34, 0xb98952, 0, 0.84, 0.015, 0);
        addS(cyl(0.028, 0.028, 0.16), 0x3a6ec2, 0x72a0ea, 0, 1.38, 0.015, Math.PI / 2);
        [-0.065, 0.065].forEach(function (sx) { addS(cyl(0.018, 0.018, 0.12), 0x3462b0, 0x6290dc, sx, 1.32, 0.015, 0); });
      })();
      [[-2.2, 0.6, 0.36], [1.5, -0.4, 0.44], [2.9, 1.9, 0.3], [-0.6, -1.7, 0.34], [0.4, 1.6, 0.26], [-3.9, -1.9, 0.4], [3.8, -1.5, 0.34]].forEach(function (a) {
        P.push({ g: new THREE.SphereGeometry(a[2], 12, 8), c: 0xbfd2ee, c2: 0xffffff, p: [a[0], a[2] * 0.1, a[1]], s: [1.3, 0.6, 1] });
      });
      for (var i = 0; i < 14; i++) {
        var t = i / 13, x = -5.4 + t * 3.6 + Math.sin(t * 5) * 0.25, z = 1.6 - t * 3.4, sd = i % 2 ? 0.13 : -0.13;
        P.push({ g: ball(0.1), c: 0x9db6dc, c2: 0xb9cdea, p: [x + sd, 0.012, z], s: [0.8, 0.12, 1.5], r: [0, 0.75, 0] });
      }
      var pile = function (px, pz) {
        [[0, 0], [0.3, 0.05], [-0.28, 0.1], [0.05, 0.3], [0.14, 0.12]].forEach(function (d, idx) {
          P.push({ g: ball(0.17), c: 0xd5e3f6, c2: 0xffffff, p: [px + d[0], idx === 4 ? 0.42 : 0.15, pz + d[1]] });
        });
      };
      pile(-4.55, C.WALL_Z + 0.88); pile(3.9, C.FW_Z - 0.9); pile(-2.2, C.FW_Z - 1.1);
      ctx.add(E.mesh(E.merge(P), E.vmat({ sparkle: false })));
    })();
    if (kitOn) {
      var kitArch = SD.KitGames.mountProp(kitRoot, "arch_snowball", {
        x: 0, y: 0, z: -12.4, ry: 0, scale: 1.24, lod: 0,
        pal: { accent: "#3F8FE0" },
        name: "sd_kit_snowball_arch"
      });
      if (kitArch) kitHandles.push(kitArch);
      var kitSnowman = SD.KitGames.mountProp(kitRoot, "prop_snowman", {
        x: -7.1, y: 0, z: -9.2, ry: 0.45, scale: 1.24, lod: 1,
        pal: { accent: "#C94C4C" },
        name: "sd_kit_snowball_snowman"
      });
      if (kitSnowman) kitHandles.push(kitSnowman);
    } else {
      var sm = S.snowman(); sm.position.set(-7.1, 0, -9.2); sm.rotation.y = 0.45; ctx.add(sm);
      var sl = S.sled(); sl.position.set(-6.4, 0.06, -7.2); sl.rotation.y = 0.78; ctx.add(sl);
    }
    var birds = S.birds(3); birds.position.set(2, 10, -22); ctx.add(birds);
    E.snowAt(0, -2);

    /* ---------- forts: one InstancedMesh for every block of both walls ---------- */
    var MAXB = 2 * C.COLS * C.MAXH;
    var blocks = new THREE.InstancedMesh(blockGeo(E, THREE), E.vmat({ sparkle: false }), MAXB);
    blocks.frustumCulled = false; ctx.add(blocks);
    var dummy = new THREE.Object3D(), tc = new THREE.Color(), v3 = new THREE.Vector3(), scr = { x: 0, y: 0, behind: false };
    for (var bi0 = 0; bi0 < MAXB; bi0++) blocks.setColorAt(bi0, tc.setRGB(1, 1, 1));
    function writeFort(fort, outIdx) {
      for (var c = 0; c < C.COLS; c++) {
        var col = fort.cols[c], y = 0;
        for (var r = 0; r < col.length; r++) {
          var k = c * C.MAXH + r, hp = col[r], isIce = hp > fort.hp;
          var ratio = Math.min(1, hp / fort.hp), g = backOut(fort.gp[k]);
          var sy = (0.7 + 0.3 * ratio) * (isIce ? 1.04 : 1) * g;
          var sxz = (0.8 + 0.2 * ratio) * Math.min(1.15, g) * fort.sz[k] * (isIce ? 1.03 : 1);
          dummy.position.set(spotX(c) + fort.jx[k], y + C.BH * sy * 0.5, fort.z + fort.jz[k]);
          dummy.rotation.set(0, fort.ry[k] * (2 - ratio), 0);
          dummy.scale.set(sxz, sy, sxz);
          y += C.BH * sy * 0.94;
          var sh = 0.84 + 0.16 * ratio;
          if (isIce) tc.setRGB(0.42, 0.84, 1.0);
          else tc.setRGB(fort.tint[k * 3] * sh, fort.tint[k * 3 + 1] * sh, fort.tint[k * 3 + 2] * sh);
          dummy.updateMatrix(); blocks.setMatrixAt(outIdx, dummy.matrix); blocks.setColorAt(outIdx, tc); outIdx++;
        }
      }
      return outIdx;
    }
    var lastBlockHash = true;
    function flushBlocks(st) {
      if (!st.mine.dirty && !st.theirs.dirty && !lastBlockHash) return;
      lastBlockHash = false;
      st.mine.dirty = false; st.theirs.dirty = false;
      var n = writeFort(st.mine, 0);
      n = writeFort(st.theirs, n);
      blocks.count = n;
      blocks.instanceMatrix.needsUpdate = true;
      if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
    }

    /* ---------- particles ---------- */
    var dotTex = E.canvasTex(64, 64, function (g) { var r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(250,253,255,.92)"); r.addColorStop(1, "rgba(235,245,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    var chunkTex = E.canvasTex(64, 64, function (g) { g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(60,90,150,.75)"; g.lineWidth = 5; g.beginPath(); g.moveTo(14, 20); g.lineTo(40, 10); g.lineTo(54, 30); g.lineTo(44, 52); g.lineTo(18, 48); g.closePath(); g.fill(); g.stroke(); });
    var starTex = E.canvasTex(64, 64, function (g) {
      g.translate(32, 32); g.beginPath();
      for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 11 : 27; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 4; g.strokeStyle = "rgba(29,43,79,.85)"; g.stroke();
    });
    var trailTex = E.canvasTex(64, 64, function (g) {
      var r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,0.92)"); r.addColorStop(0.42, "rgba(210,235,255,0.45)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    function makePts(n, tex, size, color, colors) {
      var geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      var col = null; if (colors) { col = new Float32Array(n * 3).fill(1); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
      var pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: size, map: tex, color: color, transparent: true, depthWrite: false, vertexColors: !!colors, alphaTest: 0.03 }));
      pts.frustumCulled = false; pts.renderOrder = 3; if (kitOn) pts.visible = false; ctx.add(pts);
      return { pts: pts, geo: geo, pos: pos, col: col, vel: new Float32Array(n * 3), life: new Float32Array(n), n: n, i: 0, live: 0 };
    }
    var puff = makePts(300, dotTex, 0.56, 0xffffff, true);
    var chunks = makePts(100, chunkTex, 0.3, 0xeaf3ff);
    var stars = makePts(72, starTex, 0.42, 0xffffff, true);
    var trail = makePts(160, trailTex, 0.85, 0xffffff, true);
    function emit(P, x, y, z, vx, vy, vz, life, r, g, b) {
      var i = P.i; P.i = (i + 1) % P.n; P.live = 2;
      if (kitOn && P.pts) P.pts.visible = true;
      P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
      P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
      P.life[i] = life;
      if (P.col) {
        P.col[i * 3] = r == null ? 1 : r;
        P.col[i * 3 + 1] = g == null ? 1 : g;
        P.col[i * 3 + 2] = b == null ? 1 : b;
        P.geo.attributes.color.needsUpdate = true;
      }
    }
    function stepPts(P, dt, grav, drag) {
      if (!P.live) return;
      var p = P.pos, v = P.vel, L = P.life, dk = Math.exp(-dt * drag), any = false;
      for (var i = 0; i < P.n; i++) {
        if (L[i] <= 0) continue;
        L[i] -= dt; any = true; var j = i * 3;
        v[j + 1] -= grav * dt; v[j] *= dk; v[j + 1] *= dk; v[j + 2] *= dk;
        p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
        if (p[j + 1] < 0.04 && v[j + 1] < 0) { p[j + 1] = 0.04; v[j] *= 0.5; v[j + 2] *= 0.5; v[j + 1] = 0; }
        if (L[i] <= 0) p[j + 1] = -9999;
      }
      P.geo.attributes.position.needsUpdate = true;
      if (!any) {
        P.live--;
        if (kitOn && P.pts && P.live <= 0) P.pts.visible = false;
      }
    }
    function burst(x, y, z, n, power, dirZ) {
      for (var i = 0; i < n; i++) {
        var icy = i % 3 === 0, soft = i % 3 === 1;
        emit(puff, x + U.rand(-0.1, 0.1), y + U.rand(-0.1, 0.1), z, U.rand(-1, 1) * power, U.rand(0.2, 1.4) * power, (U.rand(-0.6, 0.6) + dirZ * 0.7) * power, U.rand(0.38, 0.78), icy ? 0.55 : soft ? 0.72 : 0.96, icy ? 0.90 : soft ? 0.94 : 0.99, 1.0);
      }
      for (var j = 0; j < (n >> 1); j++) {
        emit(chunks, x, y, z, U.rand(-1.2, 1.2) * power, U.rand(0.8, 2.2) * power, (U.rand(-0.5, 0.5) + dirZ) * power, U.rand(0.5, 0.9));
      }
    }
    function ring(x, y, z, n, sp, flat) {
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2;
        emit(puff, x, y, z, Math.cos(a) * sp, flat ? 0.5 : Math.sin(a) * sp + 0.6, flat ? Math.sin(a) * sp : 0.3, 0.42);
      }
    }
    function starBurst(x, y, z, n, gold) {
      n = n || 12;
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2, rad = U.rand(0.42, 0.58);
        emit(stars, x + Math.cos(a) * rad, y + 0.32 + Math.sin(a) * rad * 0.78, z + U.rand(0.05, 0.28), Math.cos(a) * 2.8, Math.sin(a) * 2.4 + 1.5, U.rand(0.2, 0.9), 0.72, 1, gold ? U.rand(0.78, 0.9) : U.rand(0.75, 1), gold ? U.rand(0.15, 0.3) : U.rand(0.2, 1));
      }
    }

    /* ---------- snowballs, rims, shadows, mega aura/ring, decals ---------- */
    var balls = new THREE.InstancedMesh(E.geo("sb.ball", function () { return new THREE.IcosahedronGeometry(0.17, 1); }), E.soft(new THREE.MeshLambertMaterial({ color: 0xf7fbff, emissive: 0x3b5888, emissiveIntensity: 0.28 }), { sparkle: false, fill: 0.35, snow: true }), C.NB);
    balls.frustumCulled = false; balls.count = 0; ctx.add(balls);
    var ballRims = new THREE.InstancedMesh(E.geo("sb.ballRim", function () { return new THREE.IcosahedronGeometry(0.205, 1); }), E.basic(0x48a2f0, { side: THREE.BackSide, transparent: true, opacity: 0.68, depthWrite: false }), C.NB);
    ballRims.frustumCulled = false; ballRims.count = 0; ctx.add(ballRims);
    var shads = new THREE.InstancedMesh(E.geo("sb.blob12", function () { return new THREE.CircleGeometry(1.25, 12); }), E.blobMat(), C.NB);
    shads.frustumCulled = false; shads.renderOrder = 1; shads.count = 0; ctx.add(shads);
    var packBallMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xf7fbff, emissive: 0x45608c, emissiveIntensity: 0.30 }), { sparkle: false, fill: 0.35, snow: true });
    var packBall = E.mesh(E.geo("sb.ball", null), packBallMat); packBall.visible = false; ctx.add(packBall);

    var auraTex = E.canvasTex(64, 64, function (g) {
      var r = g.createRadialGradient(32, 32, 10, 32, 32, 32);
      r.addColorStop(0, "rgba(38,128,228,0.68)"); r.addColorStop(0.45, "rgba(86,178,255,0.46)");
      r.addColorStop(0.76, "rgba(155,218,255,0.18)"); r.addColorStop(1, "rgba(195,235,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    var megaAura = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTex, color: 0x9ee0ff, opacity: 0.85, transparent: true, depthWrite: false, depthTest: true }));
    megaAura.visible = false; megaAura.renderOrder = 3; ctx.add(megaAura);
    var glowTex = E.canvasTex(64, 64, function (g) {
      var r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,252,240,0.62)"); r.addColorStop(0.45, "rgba(180,232,255,0.22)"); r.addColorStop(1, "rgba(255,215,96,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    var megaGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6d8, opacity: 0.22, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    megaGlow.visible = false; megaGlow.renderOrder = 4; ctx.add(megaGlow);
    var megaRingGeo = E.geo("sb.megaRing5", function () {
      var parts = [
        { g: new THREE.TorusGeometry(0.295, 0.006, 6, 36), c: 0xf7cf48, c2: 0xfff4bd },
        { g: new THREE.TorusGeometry(0.258, 0.005, 6, 32), c: 0x8ad8ff, c2: 0xffffff, r: [0.74, 0.44, 0.28] },
        { g: new THREE.TorusGeometry(0.276, 0.0045, 6, 30), c: 0xffe47a, c2: 0xffffff, r: [-0.58, 0.64, -0.32] }
      ];
      var innerQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.74, 0.44, 0.28));
      var iv = new THREE.Vector3();
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI / 3;
        parts.push({ g: new THREE.OctahedronGeometry(0.022, 0), c: i % 2 ? 0xffe885 : 0xb2ecff, c2: 0xffffff, p: [Math.cos(a) * 0.295, Math.sin(a) * 0.295, 0], r: [0, 0, a], s: [0.72, 1.45, 0.72] });
        iv.set(Math.cos(a + 0.35) * 0.258, Math.sin(a + 0.35) * 0.258, 0).applyQuaternion(innerQ);
        parts.push({ g: new THREE.OctahedronGeometry(0.018, 0), c: 0xfff6c4, c2: 0xffffff, p: [iv.x, iv.y, iv.z], r: [0.74, 0.44, 0.28 + a], s: [0.72, 1.38, 0.72] });
      }
      return E.merge(parts);
    });
    var megaRing = new THREE.Mesh(megaRingGeo, E.soft(new THREE.MeshLambertMaterial({ color: 0xfff3cc, emissive: 0x996d18, emissiveIntensity: 0.4, vertexColors: true }), { sparkle: false, rim: 1.2, fill: 0.35, gloss: 1.2 }));
    megaRing.visible = false; megaRing.renderOrder = 5; ctx.add(megaRing);

    var ND = 14, DEC_S = 7;
    var decTex = E.canvasTex(128, 128, function (g) {
      var blob = function (grow, fill) { g.fillStyle = fill; g.beginPath(); for (var i = 0; i <= 48; i++) { var a = i / 48 * Math.PI * 2, r = 41 + 6 * Math.sin(a * 5 + 0.6) + 3 * Math.sin(a * 9) + grow; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r * 0.94); } g.closePath(); g.fill(); };
      g.lineJoin = "round"; blob(6, "rgba(120,152,208,.4)"); blob(2, "rgba(184,206,240,.95)"); blob(-4, "#ffffff");
      g.fillStyle = "rgba(170,196,236,.9)"; [[18, 22, 7], [108, 30, 6], [112, 100, 8], [22, 104, 6]].forEach(function (d) { g.beginPath(); g.arc(d[0], d[1], d[2], 0, Math.PI * 2); g.fill(); });
      g.fillStyle = "#fff"; [[18, 22, 4.5], [108, 30, 3.5], [112, 100, 5.5], [22, 104, 3.5]].forEach(function (d) { g.beginPath(); g.arc(d[0], d[1], d[2], 0, Math.PI * 2); g.fill(); });
      g.fillStyle = "rgba(150,180,228,.55)"; g.beginPath(); g.ellipse(72, 76, 20, 13, 0.5, 0, Math.PI * 2); g.fill();
    });
    var decals = new THREE.InstancedMesh(E.geo("sb.decal", function () { return new THREE.PlaneGeometry(1, 1); }), new THREE.MeshBasicMaterial({ map: decTex, transparent: true, depthWrite: false, alphaTest: 0.04, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ND);
    decals.frustumCulled = false; decals.renderOrder = 2; decals.count = 0; ctx.add(decals);
    var dF = new Float32Array(ND * 6), dK = new Int8Array(ND).fill(-1), dC = new Int8Array(ND), decI = 0, decLive = false;
    function addDecal(kind, x, y, z, size, col) {
      var i = decI; decI = (decI + 1) % ND; dK[i] = kind; dC[i] = col == null ? -1 : col; decLive = true;
      var o = i * 6; dF[o] = x; dF[o + 1] = y; dF[o + 2] = z; dF[o + 3] = size; dF[o + 4] = U.rand(0, 6.28); dF[o + 5] = 0;
    }
    function dropDecals(kind, col) {
      for (var i = 0; i < ND; i++) if (dK[i] === kind && dC[i] === col) dF[i * 6 + 5] = Math.max(dF[i * 6 + 5], DEC_S - 0.25);
    }
    function stepDecals(dt) {
      if (!decLive) return;
      var n = 0;
      for (var i = 0; i < ND; i++) {
        if (dK[i] < 0) continue;
        var o = i * 6, a = (dF[o + 5] += dt);
        if (a >= DEC_S) { dK[i] = -1; continue; }
        var s = dF[o + 3] * Math.min(backOut(a * 7), (DEC_S - a) * 4, 1.2);
        dummy.position.set(dF[o], dF[o + 1], dF[o + 2]);
        if (dK[i] === 2) dummy.rotation.set(-Math.PI / 2, 0, dF[o + 4]);
        else dummy.rotation.set(0, 0, dF[o + 4]);
        dummy.scale.set(s, s, 1); dummy.updateMatrix(); decals.setMatrixAt(n++, dummy.matrix);
      }
      decals.count = n; decals.instanceMatrix.needsUpdate = true; decLive = n > 0;
    }

    /* ---------- voices + opposite-fort kids (seats or snow buddies) ---------- */
    var FOE_VOICE_LINES = {
      hit: ["Whoa, got me!", "Brrr, direct hit!", "Poof! Snow everywhere!", "Whoa, what a shot!"],
      dodge: ["Missed me!", "Whoa, close one!", "Nice throw!"],
      throw: ["Incoming!", "Heads up, snow incoming!", "Here comes a snowball!", "Watch out, special delivery!"],
      win: ["Awesome snowball fight!", "Snowball champs! Woo!", "Best fort battle ever!", "High five! Good game!"]
    };
    var lastFoeVoiceT = -99;
    var NPC_HI_LINES = ["Ready for a friendly snowball toss?", "Let's build awesome snow forts!", "Have fun out there, snow pals!"];
    function playFoeHi() {
      var foe = foes[U.randi(0, foes.length - 1)];
      if (!foe || !A || typeof A.playVoiceClip !== "function" || (A.isSpeaking && A.isSpeaking())) return;
      var idx = U.randi(0, NPC_HI_LINES.length - 1);
      var gender = foe.gender || "girl";
      try { A.playVoiceClip("npc:snowball_hi_" + idx, gender, NPC_HI_LINES[idx]); } catch (e) {}
    }
    function playFoeVoice(foe, kind, force) {
      if (!foe || !A || typeof A.playVoiceClip !== "function") return;
      if (!force && (stateRef.T - lastFoeVoiceT < 2.6 || (A.isSpeaking && A.isSpeaking()))) return;
      var lines = FOE_VOICE_LINES[kind];
      if (!lines || !lines.length) return;
      var idx = U.randi(0, lines.length - 1);
      var gender = foe.gender || (foe.k && foe.k.look && foe.k.look.type === "girl" ? "girl" : "boy");
      lastFoeVoiceT = stateRef.T;
      try { A.playVoiceClip("snowball:" + kind + "_" + idx, gender, lines[idx]); } catch (e) {}
    }

    var stateRef = state;
    var farSeatLooks = [];
    if (Array.isArray(state.seats)) {
      for (var si = 0; si < state.seats.length; si++) {
        if (state.sideOf && state.sideOf(state.seats[si]) === otherSide && state.seats[si].look) {
          farSeatLooks.push(state.seats[si].look);
        }
      }
    }
    var foes = C.FOE_X.map(function (x, i) {
      var look = farSeatLooks[i] || SD.Kid.randomLook(grade);
      if (["shades", "goggles", "googly"].indexOf(look.faceItem) >= 0) look.faceItem = "none";
      if (i === 0) { look.eyeStyle = "almond"; look.brows = "ready"; }
      else if (i === 1) { look.eyeStyle = "wink"; look.brows = "raised"; }
      else { look.eyeStyle = "sparkle"; look.brows = "ready"; }
      var k = new SD.Kid.Kid(look, { parent: E.world, lod: E.lite ? 1 : 0 });
      var gender = look.type === "girl" ? "girl" : "boy";
      k.place(x, C.FOE_Z, 0); k.root.scale.setScalar(C.FOE_S); k.root.position.y = C.DOWN_Y; k.root.visible = false;
      var foe = { k: k, gender: gender, st: "down" };
      var idleExpr = i % 3 === 0 ? "teeth" : i % 3 === 1 ? "smirk" : "grin";
      k.poseHook = function () {
        if (stateRef.phase === "build" || stateRef.phase === "quiz") return;
        if (!k.act) {
          if (k.blink && k.redrawFace) { k.blink = false; k.redrawFace(); }
          if (k.expr !== idleExpr && k.setExpr) k.setExpr(idleExpr);
          var bob = Math.sin(k.t * 4.8 + i * 1.7), sway = Math.sin(k.t * 2.5 + i * 2.1);
          if (foe.st === "peek") {
            k.crouch = Math.max(k.crouch, 0.26);
            if (k.torso && k.torso.rotation) {
              k.torso.rotation.x = 0.20;
              k.torso.rotation.z = (i - 1) * 0.14 + sway * 0.06;
              if (k.torso.position) k.torso.position.set(Math.sin(k.torso.rotation.z) * (k._hip || 0.94), 0, -Math.sin(k.torso.rotation.x) * (k._hip || 0.94));
            }
            if (k.head && k.head.rotation) k.head.rotation.x -= 0.14;
            if (k.arms && k.arms[0] && k.arms[0].rotation) k.arms[0].rotation.set(-1.95 + bob * 0.08, 0, -0.44);
            if (k.arms && k.arms[1] && k.arms[1].rotation) k.arms[1].rotation.set(-2.15 + bob * 0.08, 0, 0.56);
          } else if (foe.st !== "down") {
            if (k.body && k.body.position) k.body.position.y += Math.abs(bob) * 0.04;
            k.crouch = Math.max(k.crouch, 0.36);
            if (k.legs && k.legs[0] && k.legs[1]) { k.legs[0].rotation.x -= 0.30; k.legs[1].rotation.x += 0.24; }
            if (k.torso && k.torso.rotation) {
              k.torso.rotation.x = 0.26;
              k.torso.rotation.y -= 0.22 - sway * 0.10;
              k.torso.rotation.z = (i === 0 ? -0.10 : i === 2 ? 0.10 : sway * 0.08);
              if (k.torso.position) k.torso.position.set(Math.sin(k.torso.rotation.z) * (k._hip || 0.94), 0, -Math.sin(k.torso.rotation.x) * (k._hip || 0.94));
            }
            if (k.head && k.head.rotation) {
              k.head.rotation.x -= 0.14;
              k.head.rotation.y += 0.20 - sway * 0.08;
            }
            if (k.arms && k.arms[0] && k.arms[0].rotation) k.arms[0].rotation.set(-1.22 + bob * 0.12, 0, -0.44);
            if (k.arms && k.arms[1] && k.arms[1].rotation) k.arms[1].rotation.set(-2.05 + Math.sin(k.t * 4.2 + i) * 0.10, 0, 0.62);
          }
        } else if (k.act.type === "throw" && k.expr !== "open" && k.setExpr) {
          k.setExpr("open");
        }
      };
      if (state.foes[i]) {
        state.foes[i].headH = k._headY || 1.98;
        state.foes[i].shY = k._shY || 1.55;
        state.foes[i].ua = k._ua || 0.36;
      }
      return foe;
    });
    state.playerHipY = kid._hip || 0.94;
    state.playerShY = kid._shY || 1.55;

    /* ---------- snowman decoy ---------- */
    function makeDecoy() {
      var P = [], ball = function (r) { return new THREE.SphereGeometry(r, 9, 7); };
      var cyl = function (a, b, h, n) { return new THREE.CylinderGeometry(a, b, h, n || 8); };
      P.push({ g: cyl(0.08, 0.11, 0.36, 7), c: 0x6b4528, c2: 0x9b6d42, p: [0, 0.18, 0] });
      P.push({ g: ball(0.45), c: 0xc2d8f2, c2: 0xf9fcff, ao: 0.16, p: [0, 0.62, 0], s: [1, 0.9, 1] });
      P.push({ g: ball(0.35), c: 0xcce0f5, c2: 0xffffff, ao: 0.12, p: [0, 1.14, 0] });
      P.push({ g: ball(0.28), c: 0xd6e6f8, c2: 0xffffff, ao: 0.08, p: [0, 1.58, 0] });
      P.push({ g: new THREE.SphereGeometry(0.29, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), c: 0x1e8fa6, c2: 0x3ec6d8, p: [0, 1.62, 0] });
      P.push({ g: new THREE.TorusGeometry(0.26, 0.055, 5, 12), c: 0xf5b81c, c2: 0xffdf59, p: [0, 1.68, 0], r: [Math.PI / 2, 0, 0] });
      P.push({ g: ball(0.095), c: 0xffcf3a, c2: 0xfff099, p: [0, 1.94, 0] });
      P.push({ g: new THREE.TorusGeometry(0.24, 0.075, 5, 10), c: 0x1e8fa6, c2: 0x3ec6d8, p: [0, 1.38, 0], r: [Math.PI / 2, 0, 0] });
      P.push({ g: new THREE.BoxGeometry(0.13, 0.42, 0.05), c: 0xf5b81c, c2: 0xffdf59, p: [0.16, 1.16, 0.31], r: [-0.15, 0.12, 0.18] });
      P.push({ g: new THREE.ConeGeometry(0.055, 0.28, 6), c: 0xe66e22, c2: 0xff9a44, p: [0, 1.58, 0.37], r: [Math.PI / 2, 0, 0] });
      [-1, 1].forEach(function (s) {
        P.push({ g: ball(0.036), c: 0x1d2b4f, p: [s * 0.1, 1.65, 0.24] });
        P.push({ g: ball(0.044), c: 0xff8ea0, p: [s * 0.16, 1.56, 0.22], s: [1.15, 0.8, 0.55] });
        P.push({ g: cyl(0.02, 0.03, 0.54, 5), c: 0x5f3d24, p: [s * 0.48, 1.24, 0.05], r: [0, 0, -s * 0.9] });
      });
      [-0.09, 0, 0.09].forEach(function (x) { P.push({ g: ball(0.023), c: 0x1d2b4f, p: [x, 1.48 - 0.02 * Math.cos(x * 12), 0.26] }); });
      P.push({ g: cyl(0.37, 0.37, 0.05, 14), c: 0x7d5230, c2: 0xa8703f, p: [0.68, 1.48, 0.12], r: [Math.PI / 2, 0, 0] });
      P.push({ g: cyl(0.32, 0.32, 0.06, 14), c: 0xffffff, p: [0.68, 1.48, 0.13], r: [Math.PI / 2, 0, 0] });
      P.push({ g: cyl(0.21, 0.21, 0.07, 14), c: 0xe63946, p: [0.68, 1.48, 0.14], r: [Math.PI / 2, 0, 0] });
      P.push({ g: cyl(0.1, 0.1, 0.08, 12), c: 0xffd23f, p: [0.68, 1.48, 0.15], r: [Math.PI / 2, 0, 0] });
      var m = E.mesh(E.merge(P), E.vmat({ sparkle: false }));
      m.scale.setScalar(1.08); m.visible = false; m.position.set(1.32, C.DOWN_Y, C.FOE_Z + 0.15);
      ctx.add(m); return m;
    }
    var decoyMesh = makeDecoy();

    /* ---------- face snow + impact flash ---------- */
    var faceTex = E.canvasTex(64, 64, function (g) {
      var lumps = function (grow, fill) { g.fillStyle = fill; for (var i = 0; i < 7; i++) { var a = i / 7 * Math.PI * 2 + 0.4, d = i % 2 ? 13 : 15; g.beginPath(); g.arc(32 + Math.cos(a) * d, 32 + Math.sin(a) * d * 0.92, 9.5 + grow, 0, Math.PI * 2); g.fill(); } g.beginPath(); g.arc(32, 32, 17 + grow, 0, Math.PI * 2); g.fill(); };
      lumps(3.2, "rgba(29,43,79,.9)"); lumps(0, "#ffffff");
      g.fillStyle = "#cfe0f6"; g.beginPath(); g.ellipse(37, 40, 11, 6.5, 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.arc(35, 37, 8, 0, Math.PI * 2); g.fill();
    });
    var facePos = new Float32Array(9).fill(-9999), faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute("position", new THREE.BufferAttribute(facePos, 3));
    var faceSnow = new THREE.Points(faceGeo, new THREE.PointsMaterial({ size: 1.15, map: faceTex, transparent: true, depthWrite: false, alphaTest: 0.05 }));
    faceSnow.frustumCulled = false; faceSnow.renderOrder = 4; ctx.add(faceSnow);
    var flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTex, transparent: true, depthWrite: false, depthTest: false }));
    flash.visible = false; flash.renderOrder = 6; ctx.add(flash);
    var flashT = 0;

    /* ---------- player crouch / pack / windup pose ---------- */
    var hv0 = new THREE.Vector3(), hv1 = new THREE.Vector3(), handPos = new THREE.Vector3(-3.49, 1.55, C.KID_Z - 0.12);
    function crouchPose(k) {
      var st = stateRef;
      if (k.act && k.act.type === "throw" && k.arms && k.arms[0] && k.arms[1]) {
        var a = k.arms[0].rotation, b = k.arms[1].rotation, ax = a.x, az = a.z;
        a.x = b.x; a.z = -b.z; b.x = ax; b.z = -az;
      }
      var sq = 0;
      if (st.throwA >= 0 && !calmFx) {
        sq = st.throwA < 0.2 ? Math.sin(st.throwA / 0.2 * Math.PI) : -0.7 * Math.sin(Math.min(1, (st.throwA - 0.2) / 0.25) * Math.PI);
      }
      if (k.root && k.root.scale) k.root.scale.set(1 + 0.07 * sq, 1 - 0.09 * sq, 1 + 0.07 * sq);
      var bc = Math.abs(st.pxT - st.px) < 0.4 ? st.buildCrouch : 0, d = Math.max(st.duckAmt, bc);
      if (d > 0.01) {
        var pat = Math.sin(k.t * 11) * 0.28, hipScale = (k._hip || 0.94) / 1.14;
        if (k.body && k.body.position) k.body.position.y -= 0.78 * hipScale * d;
        if (k.legs && k.legs[0] && k.legs[1]) {
          k.legs[0].rotation.x = k.legs[0].rotation.x * (1 - d) - 1.5 * d;
          k.legs[1].rotation.x = k.legs[1].rotation.x * (1 - d) - 1.5 * d;
        }
        var us = st.duckAmt > bc;
        if (k.torso && k.torso.rotation) {
          var lean = k.torso.rotation.x + (us ? 0.16 : 0.5) * d;
          k.torso.rotation.x = lean;
          if (k.torso.position) k.torso.position.z = -Math.sin(lean) * (k._hip || 0.94) * 0.62;
        }
        if (!k.act && k.arms) for (var i = 0; i < 2; i++) { var s = i ? 1 : -1; if (k.arms[i] && k.arms[i].rotation) k.arms[i].rotation.set(((us ? -1.3 : -1.05) + (i ? pat : -pat)) * d, 0, (us ? -s * 0.42 : s * 0.35) * d); }
        if (k.head && k.head.rotation) k.head.rotation.x += (us ? -0.08 : 0.15) * d;
      } else if (st.phase === "fight" && !k.act) {
        var hip = k._hip || 0.94;
        if (st.aimBlend > 0.01) {
          var ab = st.aimBlend;
          k.crouch = Math.max(k.crouch, 0.26 * ab);
          if (k.legs && k.legs[0] && k.legs[1]) { k.legs[0].rotation.x -= 0.26 * ab; k.legs[1].rotation.x += 0.28 * ab; }
          if (k.torso && k.torso.rotation) {
            k.torso.rotation.y -= 0.66 * ab; k.torso.rotation.x -= 0.14 * ab; k.torso.rotation.z += 0.12 * ab;
            if (k.torso.position) k.torso.position.set(Math.sin(k.torso.rotation.z) * hip, 0, -Math.sin(k.torso.rotation.x) * hip);
          }
          if (k.head && k.head.rotation) { k.head.rotation.y += 0.58 * ab; k.head.rotation.z -= 0.08 * ab; }
          if (k.arms && k.arms[0] && k.arms[1]) {
            k.arms[0].rotation.x = k.arms[0].rotation.x * (1 - ab) - 2.68 * ab;
            k.arms[0].rotation.z = k.arms[0].rotation.z * (1 - ab) - 0.84 * ab;
            k.arms[1].rotation.x = k.arms[1].rotation.x * (1 - ab) - 1.28 * ab;
            k.arms[1].rotation.z = k.arms[1].rotation.z * (1 - ab) + 0.50 * ab;
          }
        } else if (st.megaReady && st.throwQ < 0) {
          k.crouch = Math.max(k.crouch, 0.16);
          if (k.torso && k.torso.rotation) {
            k.torso.rotation.y -= 0.36; k.torso.rotation.z += 0.08;
            if (k.torso.position) k.torso.position.set(Math.sin(k.torso.rotation.z) * hip, 0, -Math.sin(k.torso.rotation.x) * hip);
          }
          if (k.head && k.head.rotation) k.head.rotation.y += 0.32;
          if (k.arms && k.arms[0] && k.arms[1]) {
            k.arms[0].rotation.set(-1.45, 0, -0.74);
            k.arms[1].rotation.set(-0.68, 0, 0.38);
          }
        }
      }
      if (st.moveAmt > 0.02) {
        var sw = Math.sin(k.t * 15) * 0.55 * st.moveAmt * (1 - d * 0.6);
        if (k.legs && k.legs[0] && k.legs[1]) { k.legs[0].rotation.x += sw; k.legs[1].rotation.x -= sw; }
        if (k.body && k.body.position) k.body.position.y += Math.abs(Math.cos(k.t * 15)) * 0.05 * st.moveAmt;
      }
      if (k.hands && k.hands[-1]) {
        if (k.solve) k.solve();
        if (k.root && k.root.updateMatrixWorld) k.root.updateMatrixWorld(true);
        if (d <= 0.5 && k.elbowP && k.elbowP[0]) {
          handPos.set(0.012, -(k._fa || 0.36) * 1.12, 0.118);
          k.elbowP[0].localToWorld(handPos);
        } else {
          k.hands[-1].getWorldPosition(handPos);
        }
        if (packBall.visible) {
          if (d > 0.5 && k.hands[1]) {
            k.hands[1].getWorldPosition(hv1);
            packBall.position.copy(handPos).add(hv1).multiplyScalar(0.5);
            packBall.position.y -= 0.04;
          } else {
            packBall.position.copy(handPos);
          }
        }
      }
    }
    kid.act = null; kid.place(state.px, state.kidZ, 0.3);
    kid.poseHook = crouchPose;

    /* ---------- DOM: Duck button, splat sticker, floats, bonus glow, styles ---------- */
    var els = [], timers = [];
    var el = function (tag, css, parent) { var d = document.createElement(tag); d.style.cssText = css; (parent || document.body).appendChild(d); if (!parent) els.push(d); return d; };
    var style = el("style", "");
    style.textContent = "@keyframes sbPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.1)}}" +
      "@keyframes sbGlow{0%,100%{box-shadow:0 0 0 0 rgba(255,210,63,0),0 6px 18px rgba(22,40,92,.25)}50%{box-shadow:0 0 0 16px rgba(255,210,63,.6),0 6px 18px rgba(22,40,92,.25)}}" +
      "@keyframes sbMegaPulse{0%,100%{box-shadow:0 0 0 2.5px #ffd23f,0 0 12px rgba(255,208,64,.75)}50%{box-shadow:0 0 0 4px #ffe885,0 0 20px rgba(255,210,63,1)}}" +
      ".sb-empty{animation:sbPulse .75s ease-in-out infinite}.sb-empty .sb-ring{animation:sbGlow .75s ease-in-out infinite}" +
      ".sb-ammo-mega{border-color:#d98a00!important;background:linear-gradient(180deg,#fffbe0 0%,#ffe98f 100%)!important;animation:sbMegaPulse 1.1s ease-in-out infinite}" +
      "@media (prefers-reduced-motion: reduce){.sb-empty,.sb-ammo-mega{animation:none}}" +
      ".sb-stk{position:absolute;left:0;top:0;opacity:0;white-space:nowrap;font:800 clamp(34px,3.4vw,58px)/1 var(--display,sans-serif);letter-spacing:.02em;" +
      "-webkit-text-stroke:.07em " + INK + ";paint-order:stroke fill;" +
      "text-shadow:-4px -4px 0 " + INK + ",4px -4px 0 " + INK + ",-4px 4px 0 " + INK + ",4px 4px 0 " + INK + ",0 -4px 0 " + INK + ",0 4px 0 " + INK + ",-4px 0 0 " + INK + ",4px 0 0 " + INK + ",0 8px 0 " + INK + ",0 10px 10px rgba(22,40,92,.35)}" +
      ".sb-ammo i{position:relative;display:inline-block;width:.92em;height:.92em;margin:0 .1em;border-radius:50%;vertical-align:-.12em;transition:transform .16s ease}" +
      ".sb-ammo i.on{background:radial-gradient(circle at 33% 28%,#ffffff 0 28%,#eff6ff 56%,#cbe0f8 82%,#9ec0ea 100%);box-shadow:inset -2px -3px 5px rgba(72,110,172,.45),inset 2px 2px 3px rgba(255,255,255,.95),0 1.5px 3px rgba(22,40,92,.35),0 0 0 1.5px rgba(29,43,79,.55)}" +
      ".sb-ammo i.mega{background:radial-gradient(circle at 35% 30%,#ffffff 0 38%,#fff2b8 70%,#ffd23f 100%);box-shadow:inset -1px -2px 4px rgba(190,128,16,.38),0 0 0 2.5px #ffbe1a,0 0 12px 2px rgba(255,210,63,.95);transform:scale(1.24)}" +
      ".sb-ammo i.mega::after{content:'★';position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:.58em;line-height:1;color:#d47a00;text-shadow:0 0 2px #fff}" +
      ".sb-mega-tag{display:inline-flex;align-items:center;gap:2px;margin-left:.32em;padding:1px 6px;border-radius:999px;background:linear-gradient(180deg,#ffdf59,#f5a614);border:1.5px solid " + INK + ";font:800 .66em/1.15 var(--display,sans-serif);color:" + INK + ";letter-spacing:.03em;box-shadow:0 1px 0 " + INK + "}" +
      ".sb-ammo i.off{transform:scale(.82);box-sizing:border-box;background:radial-gradient(circle at 40% 35%,rgba(255,255,255,.35),rgba(29,43,79,.10));box-shadow:inset 0 1px 3px rgba(29,43,79,.18);border:2px dashed rgba(29,43,79,.45)}";
    var duckBox = el("div", "position:fixed;z-index:24;right:calc(env(safe-area-inset-right,0px) + 22px);bottom:calc(env(safe-area-inset-bottom,0px) + 20px);padding:5px;border-radius:999px;display:none;touch-action:none;user-select:none;-webkit-user-select:none;");
    var duckRing = el("div", "position:absolute;inset:0;border-radius:999px;border:3px solid " + INK + ";background:rgba(255,255,255,.88);box-shadow:0 5px 0 " + INK + ",0 8px 18px rgba(22,40,92,.24);", duckBox);
    duckRing.className = "sb-ring";
    var duckBtn = el("button", "position:relative;min-height:0;height:clamp(46px,5.6vw,58px);padding:0 clamp(20px,2.4vw,28px);border-radius:999px;border:3px solid " + INK + ";display:inline-flex;flex-direction:row;align-items:center;justify-content:center;gap:8px;touch-action:none;font:800 clamp(17px,1.7vw,22px)/1 var(--display,sans-serif);letter-spacing:.01em;color:#fff;text-shadow:0 2px 0 rgba(15,35,85,.55);background:linear-gradient(180deg,#5eb2ff 0%,#2d7ee0 58%,#1e5cb3 100%);box-shadow:0 4px 0 " + INK + ",inset 0 2px 0 rgba(255,255,255,.45),inset 0 -3px 0 rgba(0,25,80,.28);", duckBox);
    duckBtn.className = "btn"; duckBtn.setAttribute("aria-label", "Duck (hold)");
    var duckKey = !selfAim && window.matchMedia && matchMedia("(hover: hover)").matches ? "S" : "↓";
    duckBtn.innerHTML = '<span aria-hidden="true" style="font-size:1.1em;line-height:1">' + duckKey + '</span><span>Duck</span>';
    var bonusGlow = el("div", "position:fixed;inset:0;z-index:2;pointer-events:none;display:none;box-shadow:inset 0 0 min(14vw,170px) rgba(255,196,40,.5);");
    var splat = el("div", "position:fixed;left:0;top:0;z-index:23;pointer-events:none;opacity:0;");
    var floatLayer = el("div", "position:fixed;inset:0;z-index:23;pointer-events:none;overflow:hidden;");
    var floats = []; for (var fi = 0; fi < 7; fi++) { var fd = el("div", "", floatLayer); fd.className = "sb-stk"; floats.push(fd); }
    var floatI = 0, splatAnim = null;

    function stickerAt(text, sx, sy, color, size, rot) {
      var d = floats[floatI]; floatI = (floatI + 1) % floats.length;
      d.textContent = text; d.style.color = color || "#fff";
      d.style.fontSize = size ? "clamp(" + Math.round(34 * size) + "px," + (3.4 * size).toFixed(2) + "vw," + Math.round(58 * size) + "px)" : "";
      var r = rot == null ? U.rand(-9, 9) : rot;
      var x = U.clamp(sx, 60, W() - 60), y = U.clamp(sy, 120, H() - 50), rise = calmFx ? 30 : 80;
      if (d.animate) {
        d.animate([
          { opacity: 1, transform: "translate(" + x + "px," + y + "px) translate(-50%,-50%) rotate(" + r + "deg) scale(.3)" },
          { opacity: 1, transform: "translate(" + x + "px," + (y - 14) + "px) translate(-50%,-50%) rotate(" + r + "deg) scale(1.25)", offset: 0.16 },
          { opacity: 1, transform: "translate(" + x + "px," + (y - 22) + "px) translate(-50%,-50%) rotate(" + r + "deg) scale(1)", offset: 0.3 },
          { opacity: 1, transform: "translate(" + x + "px," + (y - rise * 0.75) + "px) translate(-50%,-50%) rotate(" + r + "deg) scale(1)", offset: 0.8 },
          { opacity: 0, transform: "translate(" + x + "px," + (y - rise) + "px) translate(-50%,-50%) rotate(" + r + "deg) scale(.9)" }
        ], { duration: 1050, easing: "ease-out" });
      }
    }
    function floatText(text, x, y, z, color, size) { E.toScreen(v3.set(x, y, z), scr); if (!scr.behind) stickerAt(text, scr.x, scr.y, color, size); }
    function showSplat(sx, sy) {
      var N = 16, R = 84, pts = [];
      for (var i = 0; i < N; i++) { var a = i / N * Math.PI * 2 + U.rand(-0.12, 0.12), lobe = i % 3 === 0 ? U.rand(1.18, 1.38) : U.rand(0.8, 0.98); pts.push([Math.cos(a) * R * lobe, Math.sin(a) * R * lobe * 0.92]); }
      var mid = function (pa, pb) { return ((pa[0] + pb[0]) / 2).toFixed(1) + " " + ((pa[1] + pb[1]) / 2).toFixed(1); };
      var d = "M" + mid(pts[N - 1], pts[0]);
      for (var j = 0; j < N; j++) d += " Q" + pts[j][0].toFixed(1) + " " + pts[j][1].toFixed(1) + " " + mid(pts[j], pts[(j + 1) % N]);
      var drips = "", drops = "";
      [[-34, U.rand(40, 70)], [6, U.rand(60, 105)], [40, U.rand(34, 58)]].forEach(function (dr) { drips += '<path d="M' + (dr[0] - 9) + " 40 L" + (dr[0] - 9) + " " + (40 + dr[1]) + " A9 9 0 0 0 " + (dr[0] + 9) + " " + (40 + dr[1]) + " L" + (dr[0] + 9) + ' 40 Z"/>'; });
      for (var k = 0; k < 5; k++) { var ak = U.rand(0, Math.PI * 2), rr = U.rand(108, 122); drops += '<circle cx="' + (Math.cos(ak) * rr).toFixed(1) + '" cy="' + (Math.sin(ak) * rr * 0.9).toFixed(1) + '" r="' + U.rand(6, 11).toFixed(1) + '"/>'; }
      splat.innerHTML = '<svg viewBox="-130 -125 260 270" width="100%" height="100%" style="overflow:visible"><defs><radialGradient id="sbSplG" cx="40%" cy="34%" r="72%"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#f2f7ff"/><stop offset=".82" stop-color="#c3d7f2"/><stop offset="1" stop-color="#94b4e2"/></radialGradient></defs>' +
        '<g fill="#e9f1fd" stroke="' + INK + '" stroke-width="7" stroke-linejoin="round">' + drips + drops + "</g>" +
        '<path d="' + d + '" fill="url(#sbSplG)" stroke="' + INK + '" stroke-width="8" stroke-linejoin="round"/>' +
        '<g fill="#f6faff">' + drips + '</g><ellipse cx="-26" cy="-30" rx="20" ry="12" fill="#fff" transform="rotate(-24 -26 -30)"/><circle cx="2" cy="-44" r="5" fill="#fff"/></svg>';
      var size = Math.round(0.26 * H()), x = U.clamp(sx, size * 0.45, W() - size * 0.45), y = U.clamp(sy, H() * 0.3, H() * 0.74);
      splat.style.width = splat.style.height = size + "px"; splat.style.opacity = "1";
      var at = "translate(" + (x - size / 2).toFixed(0) + "px," + (y - size / 2).toFixed(0) + "px)";
      if (splatAnim) splatAnim.cancel();
      if (splat.animate) splatAnim = splat.animate([
        { transform: at + " scale(.3)", opacity: 1 }, { transform: at + " scale(1.12,1.06)", opacity: 1, offset: 0.08 },
        { transform: at + " scale(1)", opacity: 1, offset: 0.16 }, { transform: at + " translateY(0) scale(1)", opacity: 1, offset: 0.52 },
        { transform: at + " translateY(" + Math.round(size * 0.22) + "px) scale(.98,1.06)", opacity: 0 }
      ], { duration: 1300, easing: "ease-in", fill: "forwards" });
      stickerAt("Splat!", x + size * 0.42, y - size * 0.42, GOLD, 1.15, -10);
      shake(0.38, 0.16);
    }

    /* ---------- aim reticle + dotted arc + build plus markers ---------- */
    var retTex = E.canvasTex(128, 128, function (g) {
      g.translate(64, 64); g.lineCap = "round";
      var rr = function (w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.stroke(); for (var i = 0; i < 4; i++) { var a = i * Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); g.lineTo(Math.cos(a) * 56, Math.sin(a) * 56); g.stroke(); } };
      rr(17, INK); rr(8, "#ffffff"); g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
    });
    var ret = new THREE.Sprite(new THREE.SpriteMaterial({ map: retTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
    ret.renderOrder = 10; ret.visible = false; ctx.add(ret);
    var arcTex = E.canvasTex(64, 64, function (g) { g.fillStyle = INK; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(32, 32, 21, 0, Math.PI * 2); g.fill(); g.fillStyle = "#d9ebff"; g.beginPath(); g.arc(36, 37, 10, 0, Math.PI * 2); g.fill(); });
    var ARC_N = 18, arcPos = new Float32Array(ARC_N * 3), arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPos, 3));
    var arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ size: 20, sizeAttenuation: false, map: arcTex, color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.05 }));
    arc.frustumCulled = false; arc.renderOrder = 6; arc.visible = false; ctx.add(arc);

    var plusTex = E.canvasTex(128, 128, function (g) {
      g.fillStyle = INK; g.beginPath(); g.arc(64, 66, 58, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#3fbf6f"; g.beginPath(); g.arc(64, 60, 50, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,.28)"; g.beginPath(); g.ellipse(52, 40, 26, 14, -0.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.moveTo(64, 34); g.lineTo(64, 86); g.moveTo(38, 60); g.lineTo(90, 60); g.stroke();
    });
    var plusMat = new THREE.SpriteMaterial({ map: plusTex, transparent: true, depthWrite: false, depthTest: false });
    var plus = []; for (var pc = 0; pc < C.COLS; pc++) { var ps = new THREE.Sprite(plusMat); ps.scale.setScalar(0.62); ps.renderOrder = 8; ctx.add(ps); plus.push(ps); }

    var rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), rayEv = { x: 0, y: 0, ray: rc.ray };
    function rayAt(x, y) { ndc.set(x / W() * 2 - 1, -(y / H()) * 2 + 1); rc.setFromCamera(ndc, E.camera); rayEv.x = x; rayEv.y = y; return rayEv; }
    function toScreen(x, y, z) { return E.toScreen(v3.set(x, y, z), scr); }
    var headYOf = function (f) { return f.y + (f.headH || 1.98) * C.FOE_S; };
    var foeAimX = function (f) { return f.x + (f.x > 0 ? -0.16 : 0.16); };
    var foeAimY = function (f) { return Math.max(headYOf(f) - 0.62, f.y + 1.25); };

    function aimAt(e, st) {
      var R = (young ? 0.14 : 0.11) * H(), best = -1, bd = R * R, lockDecoy = false;
      for (var i = 0; i < st.foes.length; i++) {
        var f = st.foes[i]; if (f.y < -0.75 || f.st === "hit") continue;
        var p = toScreen(f.x, headYOf(f) - 0.3, C.FOE_Z), d = (p.x - e.x) * (p.x - e.x) + (p.y - e.y) * (p.y - e.y) * 0.6;
        if (d < bd) { bd = d; best = i; }
      }
      if (st.decoy.y >= -0.75 && st.decoy.st !== "hit") {
        var pd = toScreen(st.decoy.x, st.decoy.y + 1.38, C.FOE_Z + 0.15);
        var dd = (pd.x - e.x) * (pd.x - e.x) + (pd.y - e.y) * (pd.y - e.y) * 0.6;
        if (dd < bd) { bd = dd; best = 3; lockDecoy = true; }
      }
      if (lockDecoy) return { x: st.decoy.x, y: st.decoy.y + 1.38, z: C.FOE_Z + 0.15, foe: 3 };
      if (best >= 0) { var bf = st.foes[best]; return { x: foeAimX(bf), y: foeAimY(bf), z: C.FOE_Z + 0.08, foe: best }; }
      var o = e.ray.origin, dir = e.ray.direction, x, y, z;
      if (dir.z < -1e-4) { var t = (C.FW_Z - o.z) / dir.z; x = o.x + dir.x * t; y = o.y + dir.y * t; z = C.FW_Z; } else { x = o.x + dir.x * 30; y = 4.5; z = C.FW_Z; }
      if (y < 0 && dir.y < -1e-4) { var t2 = -o.y / dir.y; x = o.x + dir.x * t2; y = 0; z = o.z + dir.z * t2; }
      if (y > 4.5) y = 4.5;
      return { x: U.clamp(x, -11, 11), y: y, z: Math.min(z, C.WALL_Z - 1.5), foe: -1 };
    }

    var lockP = 0, lastFoeLock = -1;
    function drawAim(aim, megaReady, showAmt, rdt) {
      var x0 = handPos.x, y0 = handPos.y, z0 = handPos.z;
      var fT = throwTime(aim.x, aim.z, x0, z0), vx = (aim.x - x0) / fT, vz = (aim.z - z0) / fT, vy = (aim.y - y0 + 0.5 * C.GRAV * fT * fT) / fT;
      for (var j = 0; j < ARC_N; j++) {
        var f = (j + 0.75) / (ARC_N + 0.25), tt = fT * Math.pow(f, 1.28);
        arcPos[j * 3] = x0 + vx * tt; arcPos[j * 3 + 1] = y0 + vy * tt - 0.5 * C.GRAV * tt * tt; arcPos[j * 3 + 2] = z0 + vz * tt;
      }
      arcGeo.attributes.position.needsUpdate = true;
      ret.position.set(aim.x, aim.y, aim.z);
      if (aim.foe !== lastFoeLock) { if (aim.foe >= 0) { lockP = 1; if (showAmt > 1) sfx("tap"); } lastFoeLock = aim.foe; }
      lockP = Math.max(0, lockP - (rdt || 0) * 5);
      var locked = aim.foe >= 0, pulse = locked ? 1 + Math.sin(stateRef.T * 12) * 0.07 + lockP * 0.5 : 1;
      ret.scale.setScalar(pxScale(Math.max(68, H() * 0.092)) * pulse * (megaReady ? 1.12 : 1));
      ret.material.color.setHex(locked ? 0xffd23f : megaReady ? 0xffe680 : 0xffffff);
      ret.material.opacity = Math.min(1, showAmt * 4) * (locked || megaReady ? 1 : 0.8);
      arc.material.opacity = Math.min(1, showAmt * 4);
      arc.material.size = U.clamp(H() * 0.029, 18, 32);
      arc.material.color.setHex(megaReady ? 0xffd23f : 0xffffff);
      ret.visible = arc.visible = true;
    }
    function hideAim() { ret.visible = arc.visible = false; }

    function placePlus(st) {
      for (var c = 0; c < C.COLS; c++) {
        var s = plus[c], n = st.mine.cols[c].length;
        s.visible = st.phase === "build" && n < C.MAXH && st.blocksLeft > 0;
        s.position.set(spotX(c), n * C.BH + 0.5, C.WALL_Z);
      }
    }
    function tapBuildCol(x, y, st) {
      var best = -1, bd = Math.pow(0.11 * H(), 2);
      for (var c = 0; c < C.COLS; c++) {
        var n = st.mine.cols[c].length; if (n >= C.MAXH) continue;
        for (var j = 0; j < 2; j++) {
          var p = toScreen(spotX(c), j ? n * C.BH + 0.5 : n * C.BH * 0.5 + 0.2, C.WALL_Z);
          var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
          if (d < bd) { bd = d; best = c; }
        }
      }
      return best;
    }

    /* ---------- camera ---------- */
    var cP = new THREE.Vector3(0, 4.6, C.KID_Z + 5), cL = new THREE.Vector3(0, 0.8, C.FW_Z);
    var gP = new THREE.Vector3(), gL = new THREE.Vector3(), tP = new THREE.Vector3(), tL = new THREE.Vector3();
    var camA = [0, 0, 0], camB = [0, 0, 0];
    var camMode = "build", shakeT = 0, shakeD = 1, shakeA = 0, kick = 0, fovNow = C.FOV, hitStop = 0;
    function shake(secs, amp) { if (shakeT > 0 && shakeA > amp) return; shakeT = shakeD = secs; shakeA = calmFx ? amp * 0.3 : amp; }
    function pxScale(pxs) { return pxs * 2 * Math.tan(E.camera.fov * Math.PI / 360) / H(); }
    function stepCam(rdt, snap, st) {
      st = st || stateRef;
      if (camMode === "build") { gP.set(st.px * 0.05 + 0.18, 6.85, C.KID_Z + 9.25); gL.set(st.px * 0.04 + 0.15, 0.15, -0.2); }
      else if (camMode === "win") { gP.set(st.px + 3.4, 3.0, C.KID_Z + 6.4); gL.set(st.px + 1.3, 2.0, C.KID_Z - 1.6); }
      else {
        var d = st.duckAmt;
        gP.set(st.px + 1.72, 3.86, C.KID_Z + 6.30); gL.set(st.px * 0.45 + 0.36, 1.14, C.FOE_Z);
        if (d > 0.001) { tP.set(st.px + 1.85, 2.15, C.KID_Z + 4.4); tL.set(st.px + 0.2, 0.42, C.KID_Z - 0.4); gP.lerp(tP, d); gL.lerp(tL, d); }
      }
      var k = snap ? 1 : 1 - Math.exp(-rdt * (camMode === "fight" ? 7 : 3));
      cP.lerp(gP, k); cL.lerp(gL, k);
      var sx = 0, sy = 0;
      if (shakeT > 0) { shakeT = Math.max(0, shakeT - rdt); var a = shakeA * (shakeT / shakeD); sx = Math.sin(st.T * 71) * a; sy = Math.cos(st.T * 53) * a * 0.8; }
      if (kick > 0) kick = Math.max(0, kick - rdt * 5.5);
      var fv = C.FOV + (calmFx ? 0 : 1.5 * kick * kick);
      if (fv !== fovNow) { fovNow = fv; E.camera.fov = fv; E.camera.updateProjectionMatrix(); }
      camA[0] = cP.x + sx; camA[1] = cP.y + sy - 0.05 * kick; camA[2] = cP.z;
      camB[0] = cL.x + sx * 0.6; camB[1] = cL.y + sy * 0.6; camB[2] = cL.z;
      ctx.camera(camA, camB, true);
    }

    /* ---------- HUD chips + duck ring ---------- */
    var chipMode = "", lastAmmo = C.AMMO_MAX, ringStep = -1, emptyOn = false, goTimer = null, winT = 0, winN = 0;
    var chipEl = function (id) { return document.querySelector('#gameChips [data-id="' + id + '"]'); };
    function popChip(id) { var c = chipEl(id); if (c) { c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); } }
    function wiggleDuck() { duckBox.animate && duckBox.animate([{ transform: "scale(1)" }, { transform: "scale(1.14) rotate(-6deg)" }, { transform: "scale(1.1) rotate(6deg)" }, { transform: "scale(1)" }], { duration: 480 }); }
    function hint(text, speak) { ctx.banner(text, 2200, speak ? text : undefined); }
    function chips(st) {
      if (st.phase === "quiz" || st.phase === "end") return;
      var mode = st.phase === "build" ? "b" : "f";
      if (mode !== chipMode) { chipMode = mode; ctx.chips(null); }
      if (st.phase === "build") {
        var list = [{ id: "time", icon: "⏱️", value: UI.clock(st.buildLeft), warn: st.buildLeft <= 5 }, { id: "blocks", icon: "🧊", value: st.blocksLeft, label: st.blocksLeft === 1 ? "block" : "blocks" }];
        if (st.mode === "versus") list.push({ id: "side", icon: "🚩", value: nearSideInfo.label });
        ctx.chips(list);
        return;
      }
      var pts = st.hits + st.bonusPts;
      var lbl = (st.bonusPts > 0 ? "pts" : "hits") + (st.streak >= 2 ? " 🔥" + st.streak : "") + (st.hits >= C.SHARP_HITS ? " 🎀" : "");
      var arr = [
        { id: "time", icon: st.bonus ? "⭐" : "⏱️", value: UI.clock(st.timeLeft), label: st.bonus ? "BONUS" : "", warn: !st.bonus && st.phase === "fight" && st.timeLeft <= 10 },
        { id: "hits", icon: "🎯", value: pts, label: lbl }
      ];
      if (!st.calm) arr.push({ id: "guard", icon: "🛡️", value: st.guard + "/" + RULES.blocksPerMega, label: "blocks" });
      arr.push({ id: "ammo", icon: "", value: "", warn: false });
      ctx.chips(arr);
      var tEl = chipEl("time");
      if (tEl) {
        tEl.style.background = st.bonus ? "linear-gradient(180deg,#fff6c4 0%,#ffd84a 70%,#f5b81c 100%)" : "";
        var lEl = tEl.querySelector(".lbl");
        if (lEl) { lEl.style.fontFamily = "var(--display)"; lEl.style.fontWeight = "800"; lEl.style.color = "#8a4b00"; }
      }
      var aEl = chipEl("ammo");
      if (aEl) {
        var h = "";
        for (var i = 0; i < C.AMMO_MAX; i++) h += '<i class="' + (i < st.ammo ? (st.megaReady && i === st.ammo - 1 ? "mega" : "on") : "off") + '"></i>';
        aEl.classList.add("sb-ammo");
        aEl.classList.toggle("sb-ammo-mega", !!st.megaReady);
        var tag = st.ammo ? (st.megaReady ? '<span class="sb-mega-tag">⭐ MEGA</span>' : "") : st.megaReady ? ' <span class="lbl" style="font-family:var(--display);font-weight:800;color:#b86b00">⭐ Duck!</span>' : ' <span class="lbl" style="font-family:var(--display);font-weight:800;color:#c0283a">Duck!</span>';
        aEl.innerHTML = h + tag;
        aEl.setAttribute("aria-label", st.ammo + (st.megaReady ? " snowballs, Mega Power Snowball ready" : " snowballs"));
        if (st.ammo > lastAmmo && aEl.children[st.ammo - 1] && aEl.children[st.ammo - 1].animate) {
          aEl.children[st.ammo - 1].animate([{ transform: "scale(.2)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out" });
        }
      }
      lastAmmo = st.ammo;
    }

    function clearGoBanner() {
      if (goTimer) { clearTimeout(goTimer); goTimer = null; }
      var bn = document.getElementById("banner"), bt = document.getElementById("bannerText");
      if (bn) { bn.style.transition = "none"; bn.style.opacity = ""; bn.classList.remove("show"); }
      if (bt) bt.textContent = "";
      ctx.banner("");
    }
    function scheduleGoClear() {
      goTimer = setTimeout(function () { goTimer = null; if (ctx.alive && stateRef.phase !== "fight") clearGoBanner(); }, 360);
    }

    /* ---------- event consumer ---------- */
    function handleEvent(ev, st) {
      var f;
      switch (ev.t) {
        case "buildStart":
          st.mine.gp.fill(1); placePlus(st); chips(st); break;
        case "pack":
          if (ev.kind === "block") {
            burst(ev.x, ev.y, ev.z, 8, 1.4, 0.3);
            if (!ev.quiet) sfx("crunch");
            placePlus(st); chips(st);
          } else {
            if (A.sfx && A.sfx.snowPack) try { A.sfx.snowPack(); } catch (e) {} else sfx("crunch");
            chips(st);
            floatText(ev.full ? "Full!" : "+1", packBall.position.x, packBall.position.y + 0.55, packBall.position.z, GOLD, ev.full ? 1.1 : 0.95);
            burst(packBall.position.x, packBall.position.y, packBall.position.z, 5, 0.6, 0);
          }
          break;
        case "buildAllPacked":
          ctx.banner("All packed! Tap Ready!", 2400, "All 14 blocks packed! Tap Ready!"); break;
        case "buildDone":
          camMode = "fight"; placePlus(st); chips(st); kid.faceTo(Math.PI); break;
        case "fightStart":
          clearGoBanner(); decoyMesh.visible = false; chips(st); break;
        case "clock":
          chips(st); if (ev.tick) sfx("tick"); break;
        case "hint":
          hint(ev.text, ev.speak); if (ev.wiggleDuck) wiggleDuck(); break;
        case "throwStart":
          kid.react("throw"); kid.faceTo(Math.atan2(ev.x - st.px, ev.z - C.KID_Z)); hideAim(); chips(st); break;
        case "throw":
          if (ev.own === 0) {
            sfx("whoosh"); if (ev.mega) sfx("sparkle");
            kick = Math.max(kick, ev.mega ? 1.0 : 0.75);
            for (var p = 0; p < 5; p++) emit(puff, ev.x, ev.y, ev.z, U.rand(-0.8, 0.8), U.rand(0.2, 1.2), U.rand(0.3, 1.4), 0.3);
          } else {
            sfx("whoosh");
            if (Math.random() < 0.45) playFoeVoice(foes[ev.foe], "throw");
          }
          break;
        case "block":
          if (!ev.quiet) {
            floatText("Blocked! " + ev.guard + "/" + ev.of, ev.x, ev.y + 0.9, ev.z, "#88ebff", 0.95);
            chips(st); popChip("guard");
          }
          break;
        case "hitDecoy":
          if (ctx.pickup) ctx.pickup("decoy");
          hitStop = calmFx ? 0 : 0.08; shake(0.18, 0.05); kick = 0.9;
          ring(ev.x, ev.y, ev.z, 14, 3.2, false);
          flash.position.set(ev.x, ev.y, ev.z + 0.2); flashT = 0.22; flash.visible = true;
          burst(ev.x, ev.y, ev.z, 24, 2.4, 0.9); starBurst(ev.x, ev.y + 0.35, ev.z, 18, true);
          sfx("splat"); sfx("sparkle");
          floatText("+2 BONUS!", ev.x, ev.y + 1.05, ev.z, GOLD, 1.2);
          popChip("hits"); chips(st); break;
        case "hitFoe":
          f = foes[ev.foe];
          if (ctx.pickup) ctx.pickup("hit");
          if (f) {
            f.k.react("oops");
            if (!ev.splash) playFoeVoice(f, "hit");
          }
          for (var fi2 = 0; fi2 < foes.length; fi2++) {
            var o = foes[fi2];
            if (o !== f && st.foes[fi2] && st.foes[fi2].st === "up" && !o.k.act) o.k.react(fi2 % 2 ? "clap" : "thumbsup");
          }
          hitStop = calmFx ? 0 : 0.09; shake(0.2, 0.06); kick = 1;
          ring(ev.x, ev.y, ev.z, 14, 3.4, false);
          flash.position.set(ev.x, ev.y, ev.z + 0.2); flashT = 0.22; flash.visible = true;
          burst(ev.x, ev.y, ev.z, 26, 2.6, 0.9); starBurst(ev.x, ev.y + 0.3, ev.z, 12, false);
          sfx("splat"); sfx("ding");
          floatText("+1", ev.x, ev.y + 1.0, ev.z, GOLD, 1.25);
          popChip("hits"); chips(st);
          if (ev.milestone10) timers.push(setTimeout(function () { if (ctx.alive) sfx("sparkle"); }, 180));
          if (ev.milestone5 || ev.sharp) {
            var isSharp = !!ev.sharp;
            timers.push(setTimeout(function () { if (!ctx.alive) return; sfx("chime"); stickerAt(isSharp ? "🎀 Sharp Thrower!" : "5 hits!", W() / 2, H() * 0.36, GOLD, 1.1, -4); }, 260));
            if (isSharp) timers.push(setTimeout(function () { if (ctx.alive) sfx("cheer"); }, 500));
          }
          break;
        case "streak":
          if (ev.streak >= 2 && A.sfx && A.sfx.combo) try { A.sfx.combo(ev.streak); } catch (e) {}
          if (ev.streak % 3 === 0 && SD.Ach && SD.Ach.track) {
            try { SD.Ach.track("snowball_win", { hits: st.hits, bonusPts: st.bonusPts, streak: ev.streak, bestStreak: ev.bestStreak, won: false }); } catch (e) {}
          }
          chips(st); break;
        case "megaReady":
          sfx("sparkle"); stickerAt("⭐ MEGA SNOWBALL!", W() / 2, H() * 0.24, GOLD, 1.05, -4); chips(st); break;
        case "megaHit":
          shake(0.28, 0.09); starBurst(ev.x, ev.y + 0.4, ev.z, 20, true); ring(ev.x, ev.y, ev.z, 18, 4.4, false);
          floatText("+2 MEGA!", ev.x, ev.y + 1.65, ev.z, GOLD, 1.2); chips(st); break;
        case "megaSmash":
          starBurst(ev.x, ev.y + 0.3, ev.z, 16, true); floatText("+2 SMASH!", ev.x, ev.y + 0.9, ev.z, GOLD, 1.05); chips(st); break;
        case "hitPlayer":
          sfx("splat"); sfx("bump"); kid.react("oops");
          burst(ev.x, ev.y, ev.z, 16, 1.8, -0.5); ring(ev.x, ev.y, ev.z, 10, 2.4, false);
          for (var fw = 0; fw < foes.length; fw++) if (st.foes[fw] && st.foes[fw].st === "up" && !foes[fw].k.act) foes[fw].k.react("wave");
          var sp = toScreen(ev.x, ev.y, ev.z); showSplat(sp.x, sp.y);
          if (ev.startedShake) floatText("Brrr! Shake it off!", st.px, 2.9, C.KID_Z, "#ffffff", 0.95);
          chips(st); break;
        case "chipBlock":
          var kind = ev.fort === "theirs" ? 0 : 1;
          if (ev.broken) {
            dropDecals(kind, ev.col); burst(ev.x, ev.y, ev.z, 18, 2.1, ev.dirZ);
            for (var ch = 0; ch < 7; ch++) emit(chunks, ev.x, ev.y, ev.z, U.rand(-2, 2), U.rand(2, 4), ev.dirZ * U.rand(1, 2.5), 0.9);
            sfx("crunch"); if (ev.fort === "theirs") shake(0.12, 0.03);
          } else {
            burst(ev.x, ev.y, ev.z, 12, 1.6, ev.dirZ); sfx("bump");
            if (ev.wasIce) {
              for (var ic = 0; ic < 8; ic++) emit(stars, ev.x, ev.y + 0.1, ev.z + ev.dirZ * 0.1, U.rand(-1.8, 1.8), U.rand(0.8, 2.4), ev.dirZ * U.rand(0.4, 1.2), 0.55, 0.48, 0.92, 1.0);
              floatText("Ice Blocked!", ev.x, ev.y + 0.5, ev.z, "#88ebff", 0.85);
            } else {
              addDecal(kind, U.clamp(ev.x, spotX(ev.col) - 0.3, spotX(ev.col) + 0.3), U.clamp(ev.y, ev.row * C.BH + 0.22, ev.row * C.BH + 0.4), ev.z + ev.dirZ * 0.07, U.rand(0.5, 0.62), ev.col);
            }
          }
          break;
        case "iceUpgrade":
          for (var iu = 0; iu < 10; iu++) emit(stars, ev.x + U.rand(-0.3, 0.3), ev.y + U.rand(-0.1, 0.2), C.WALL_Z + 0.32, U.rand(-1.4, 1.4), U.rand(0.6, 1.8), U.rand(0.2, 0.9), 0.65, 0.45, 0.92, 1.0);
          burst(ev.x, ev.y, C.WALL_Z + 0.25, 8, 1.2, 0.4);
          if (!ev.quiet) { sfx("sparkle"); floatText("ICE +1!", ev.x, ev.y + 0.55, C.WALL_Z, "#88ebff", 0.92); }
          break;
        case "fortify":
          burst(ev.x, ev.y, C.WALL_Z + 0.2, 8, 1.2, 0.3);
          floatText(ev.kind === "fix" ? "Fixed!" : "Block +1!", ev.x, ev.y + 0.35, C.WALL_Z, "#ffffff", 0.85);
          break;
        case "groundHit":
          burst(ev.x, 0.08, ev.z, 9, 1.2, 0); ring(ev.x, 0.1, ev.z, 9, 1.7, true);
          addDecal(2, ev.x, 0.035, ev.z, U.rand(0.75, 0.95));
          if (ev.own === 0) sfx("bump");
          break;
        case "miss":
          if (ev.mega) starBurst(ev.x, 0.3, ev.z, 14, true);
          if (ev.reason === "far" || (ev.z < 0 && Math.random() < 0.5)) {
            var upIdx = -1;
            for (var ui = 0; ui < st.foes.length; ui++) if (st.foes[ui].st === "up") { upIdx = ui; break; }
            if (upIdx >= 0) playFoeVoice(foes[upIdx], "dodge");
          }
          break;
        case "streakBreak":
          chips(st); break;
        case "foePack":
          for (var jp = 0; jp < 4; jp++) emit(puff, ev.x + U.rand(-0.2, 0.2), ev.y, ev.z, U.rand(-0.5, 0.5), U.rand(1.6, 2.8), U.rand(-0.3, 0.3), 0.5);
          break;
        case "foeUp":
          if (Math.random() < 0.3) sfx("pop"); break;
        case "foeWind":
          if (foes[ev.foe]) foes[ev.foe].k.react("throw"); break;
        case "foeEmote":
          if (foes[ev.foe] && !foes[ev.foe].k.act) foes[ev.foe].k.react(ev.emote); break;
        case "foeShake":
          if (foes[ev.foe]) foes[ev.foe].k.react("hop");
          burst(ev.x, ev.y, ev.z, 10, 1.5, 0.4);
          if (Math.random() < 0.6) sfx("pop");
          break;
        case "decoyUp":
          sfx("jingle"); starBurst(ev.x, ev.y, ev.z, 8, true); break;
        case "decoySpark":
          emit(stars, ev.x + U.rand(-0.2, 0.2), ev.y, ev.z, U.rand(-0.3, 0.3), U.rand(0.5, 1.1), 0.2, 0.55, 1, 0.85, 0.25); break;
        case "bonusReady":
          bonusGlow.style.display = "block"; chips(st); if (ev.fixed) sfx("sparkle"); break;
        case "phaseEnd":
          chips(st); break;
        case "fightStart":
          if (!st.bonus) playFoeHi();
          break;
        default: break;
      }
    }

    function sync(st, events, rdt) {
      stateRef = st;
      if (events && events.length) {
        for (var e = 0; e < events.length; e++) handleEvent(events[e], st);
      }
      var dt = rdt;

      // Player visual transform
      if (st.snowyT > 0 && Math.random() < dt * (calmFx ? 6 : 24)) {
        emit(puff, st.px + U.rand(-0.35, 0.35), U.rand(0.9, 1.9), st.kidZ - 0.2, U.rand(-1.6, 1.6), U.rand(0.6, 2), U.rand(-0.6, 0.6), 0.45);
      }
      kid.root.rotation.z = st.snowyT > 0 && !calmFx ? Math.sin(st.snowyT * 34) * 0.09 : 0;
      kid.root.position.x = st.px; kid.root.position.z = st.kidZ;
      var near = Math.abs(st.pxT - st.px) < 0.4;
      if (!kid.act && st.throwQ < 0) {
        kid.faceTo(st.phase === "build" ? (!near ? (st.pxT > st.px ? 1.75 : -1.75) : st.buildCrouch > 0.15 ? Math.PI : 0.3) : st.phase === "end" || st.duckAmt > 0.25 ? Math.atan2(cP.x - st.px, cP.z - C.KID_Z) : Math.PI);
      }

      // Pack ball + duck ring UI
      var holdThrowBall = st.phase === "fight" && st.duckAmt <= 0.5 && st.ammo > 0 && !st.megaReady && (st.aimBlend > 0.1 || st.throwQ >= 0);
      packBall.visible = holdThrowBall || (st.duckAmt > 0.5 && st.phase === "fight" && (st.ammo < C.AMMO_MAX || st.fortPacking));
      if (packBall.visible) {
        if (holdThrowBall) {
          packBallMat.color.setHex(0xf7fbff);
          packBall.scale.setScalar(0.80);
          packBall.position.copy(handPos);
        } else {
          packBallMat.color.setHex(st.fortPacking ? 0xd8f3ff : 0xf7fbff);
          var pFrac = st.fortPacking ? st.fortPackT / C.FORT_PACK_S : st.packT / C.PACK_S;
          packBall.scale.setScalar(0.45 + 0.4 * Math.min(1, pFrac));
        }
      }
      var step = st.fortPacking ? Math.round(st.fortPackT / C.FORT_PACK_S * 20) : st.ammo >= C.AMMO_MAX ? 20 : Math.round(st.packT / C.PACK_S * 20);
      var ringMode = st.fortPacking ? 100 + step : step;
      if (ringMode !== ringStep) {
        ringStep = ringMode;
        duckRing.style.background = st.fortPacking
          ? "linear-gradient(90deg, #5ee3ff " + (step * 5) + "%, rgba(255,255,255,.88) 0)"
          : "linear-gradient(90deg, " + GOLD + " " + (step * 5) + "%, rgba(255,255,255,.88) 0)";
      }
      duckBtn.style.filter = st.ducking ? "brightness(.92)" : "";
      duckBtn.style.transform = st.ducking ? "translateY(3px)" : "";
      var empty = st.phase === "fight" && st.ammo === 0 && !st.ducking;
      if (empty !== emptyOn) { emptyOn = empty; duckBox.classList.toggle("sb-empty", empty); }

      // Ice block shimmer
      if (Math.random() < dt * 3.5) {
        for (var c = 0; c < C.COLS; c++) {
          var col = st.mine.cols[c];
          for (var r = 0; r < col.length; r++) {
            if (col[r] > st.mine.hp && Math.random() < 0.45) {
              emit(stars, spotX(c) + U.rand(-0.35, 0.35), (r + 0.5) * C.BH + U.rand(-0.1, 0.2), C.WALL_Z + 0.35, U.rand(-0.15, 0.15), U.rand(0.25, 0.7), U.rand(0.1, 0.3), 0.5, 0.48, 0.92, 1.0);
            }
          }
        }
      }

      // Build plus pulse
      if (st.phase === "build") {
        for (var cp = 0; cp < C.COLS; cp++) plus[cp].scale.setScalar(0.62 + Math.sin(st.T * 5 + cp) * 0.05);
      }

      // End celebration
      if (st.phase === "end") {
        winT -= rdt;
        if (winT <= 0) {
          winT = 0.7; winN++;
          if (winN % 2) kid.react(winN === 1 ? "cheer" : "dance");
          starBurst(st.px + U.rand(-0.8, 0.8), 3.3, C.KID_Z - 0.2, 14, true);
          var wf = st.foes[winN % 3], wk = foes[winN % 3];
          if (wf && wk) {
            starBurst(wf.x, headYOf(wf) + 0.7, C.FOE_Z, 10, winN % 2 === 0);
            if (!wk.k.act) wk.k.react(["clap", "cheer", "thumbsup", "wave"][winN % 4]);
          }
          for (var sp2 = 0; sp2 < 14; sp2++) emit(puff, U.rand(-4, 4), U.rand(4.2, 5.4), U.rand(C.FW_Z, C.KID_Z), U.rand(-0.3, 0.3), -0.4, 0, 1.4);
        }
      }

      // Impact flash
      if (flashT > 0) {
        flashT -= rdt;
        var fk = 1 - Math.max(0, flashT) / 0.22;
        flash.scale.setScalar(0.5 + 1.5 * fk);
        flash.material.opacity = 1 - fk * fk;
        if (flashT <= 0) flash.visible = false;
      }

      // Opposite-fort kids + face snow
      for (var i = 0; i < foes.length; i++) {
        var fs = st.foes[i], fv = foes[i]; fv.st = fs.st;
        var vis = fs.y > C.DOWN_Y + 0.2;
        fv.k.root.visible = vis;
        if (vis) {
          fv.k.faceTo(Math.atan2(st.px - fs.x, C.KID_Z - C.FOE_Z) * 0.8);
          fv.k.update(dt);
          var kb = fs.kb * fs.kb;
          fv.k.root.position.set(fs.x, fs.y, C.FOE_Z - 0.35 * kb);
          fv.k.root.rotation.x = -0.5 * kb;
          fv.k.root.rotation.z = calmFx ? 0 : Math.sin(fs.kb * 16) * 0.2 * fs.kb;
          fv.k.solve(); fv.k.root.updateMatrixWorld(true);
        }
        var onFace = fs.st === "hit" && !fs.shook && fv.k.root.visible;
        facePos[i * 3] = fs.x;
        facePos[i * 3 + 1] = onFace ? headYOf(fs) - 0.05 : -9999;
        facePos[i * 3 + 2] = C.FOE_Z - 0.35 * fs.kb * fs.kb + 0.72 * C.FOE_S;
      }
      faceGeo.attributes.position.needsUpdate = true;

      // Decoy mesh
      var dSt = st.decoy;
      decoyMesh.visible = dSt.y > C.DOWN_Y + 0.2;
      if (decoyMesh.visible) {
        var dkb = dSt.kb * dSt.kb, sway = dSt.st === "up" && !calmFx ? Math.sin(st.T * 5.2) * 0.1 : 0;
        decoyMesh.position.set(dSt.x, dSt.y + (dSt.st === "up" && !calmFx ? Math.abs(Math.sin(st.T * 5.2)) * 0.06 : 0), C.FOE_Z + 0.15 - 0.35 * dkb);
        decoyMesh.rotation.set(-0.55 * dkb, dSt.st === "hit" ? dSt.spin : sway * 0.4, sway);
      }

      // Snowballs, rims, shadows, trails, mega aura/ring
      var n = 0, hasMega = false, mx = 0, my = 0, mz = 0;
      for (var bi = 0; bi < C.NB; bi++) {
        var b = st.balls[bi];
        if (!b.on) continue;
        var bt = b.t;
        if (bt > 0.035) {
          var nBeads = calmFx ? 1 : 3;
          for (var kb2 = 0; kb2 < nBeads; kb2++) {
            var tl = bt - (0.035 + kb2 * 0.04);
            if (tl <= 0) continue;
            var bx = b.x0 + b.vx * tl, by = b.y0 + b.vy * tl - 0.5 * C.GRAV * tl * tl, bz = b.z0 + b.vz * tl;
            var cyan = kb2 > 0 ? 0.68 : 0.94;
            emit(trail, bx, by, bz, 0, 0, 0, b.mega ? 0.24 - kb2 * 0.04 : 0.18 - kb2 * 0.03, b.mega ? 1 : cyan, b.mega ? 0.90 : 0.96, b.mega ? 0.45 : 1);
          }
        }
        if (b.mega && bt > 0.03) {
          var mlt = Math.max(0, bt - 0.045);
          var tx = b.x0 + b.vx * mlt, ty = b.y0 + b.vy * mlt - 0.5 * C.GRAV * mlt * mlt, tz = b.z0 + b.vz * mlt;
          if (!calmFx || Math.random() < 0.45) {
            var ws = Math.random() < 0.38;
            emit(stars, tx + U.rand(-0.14, 0.14), ty + U.rand(-0.14, 0.14), tz + U.rand(-0.08, 0.08), U.rand(-0.22, 0.22), U.rand(0.08, 0.38), U.rand(-0.15, 0.15), 0.42, 1, ws ? 0.98 : U.rand(0.84, 0.92), ws ? 0.92 : U.rand(0.24, 0.38));
          }
          hasMega = true; mx = b.x; my = b.y; mz = b.z;
        } else if (!calmFx && Math.random() < 0.28) {
          emit(stars, b.x + U.rand(-0.08, 0.08), b.y + U.rand(-0.08, 0.08), b.z + U.rand(-0.08, 0.08), U.rand(-0.22, 0.22), U.rand(-0.1, 0.32), U.rand(-0.2, 0.2), 0.24, 0.88, 0.96, 1);
        }
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(bt * 9, bt * 5, 0);
        dummy.scale.setScalar(b.mega ? 1.65 : 1.15); dummy.updateMatrix();
        balls.setMatrixAt(n, dummy.matrix); ballRims.setMatrixAt(n, dummy.matrix);
        var ss = U.clamp((b.mega ? 0.28 : 0.2) - b.y * 0.012, 0.08, 0.3);
        dummy.position.set(b.x, 0.03, b.z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(ss, ss, 1); dummy.updateMatrix();
        shads.setMatrixAt(n, dummy.matrix);
        n++;
      }
      var showHeldMega = !hasMega && st.megaReady && st.phase === "fight" && !st.ducking && st.duckAmt < 0.3;
      var bCount = n;
      if (showHeldMega && bCount < C.NB) {
        dummy.position.copy(handPos); dummy.rotation.set(st.T * 1.4, st.T * 2.1, 0);
        dummy.scale.setScalar(0.82); dummy.updateMatrix(); balls.setMatrixAt(bCount++, dummy.matrix);
      }
      for (var hf = 0; hf < foes.length && bCount < C.NB; hf++) {
        var fvo = foes[hf], fso = st.foes[hf];
        if (!fvo.k.root.visible || fso.st === "hit" || fso.st === "down") continue;
        if (fvo.k.act && fvo.k.act.type === "throw" && fvo.k.act.p >= 0.45) continue;
        var hand = fvo.k.hands && fvo.k.hands[1];
        if (!hand) continue;
        hand.getWorldPosition(hv0);
        dummy.position.copy(hv0); dummy.rotation.set(st.T * 1.5 + hf, st.T * 2.1, 0);
        dummy.scale.setScalar(0.96); dummy.updateMatrix(); balls.setMatrixAt(bCount++, dummy.matrix);
      }
      if (bCount || balls.count) { balls.count = bCount; balls.instanceMatrix.needsUpdate = true; }
      if (n || ballRims.count) { ballRims.count = n; ballRims.instanceMatrix.needsUpdate = true; }
      if (n || shads.count) { shads.count = n; shads.instanceMatrix.needsUpdate = true; }

      if (hasMega) {
        v3.set(mx, my, mz).sub(cP).normalize().multiplyScalar(0.16);
        megaAura.visible = true; megaAura.position.set(mx + v3.x, my + v3.y, mz + v3.z); megaAura.scale.setScalar(1.06 + Math.sin(st.T * 12) * 0.05);
        megaGlow.visible = true; megaGlow.position.set(mx, my, mz); megaGlow.scale.setScalar(0.86 + Math.sin(st.T * 16) * 0.05);
        megaRing.visible = true; megaRing.position.set(mx, my, mz); megaRing.scale.setScalar(1.28 + 0.04 * Math.sin(st.T * 14));
        megaRing.rotation.set(0.58 + Math.sin(st.T * 2.4) * 0.14, st.T * 3.1, 0.36);
      } else if (showHeldMega) {
        var hx = handPos.x, hy = handPos.y, hz = handPos.z;
        v3.set(hx, hy, hz).sub(cP).normalize().multiplyScalar(0.12);
        megaAura.visible = true; megaAura.position.set(hx + v3.x, hy + v3.y, hz + v3.z); megaAura.scale.setScalar(0.64 + Math.sin(st.T * 7) * 0.03);
        megaGlow.visible = true; megaGlow.position.set(hx, hy, hz); megaGlow.scale.setScalar(0.50 + Math.sin(st.T * 8) * 0.03);
        megaRing.visible = true; megaRing.position.set(hx, hy, hz); megaRing.scale.setScalar(0.76 + 0.025 * Math.sin(st.T * 8));
        megaRing.rotation.set(0.58 + Math.sin(st.T * 2.4) * 0.14, st.T * 3.1, 0.36);
        if (Math.random() < dt * (calmFx ? 6 : 16)) {
          var ws2 = Math.random() < 0.42;
          emit(stars, hx + U.rand(-0.2, 0.2), hy + U.rand(-0.18, 0.18), hz + U.rand(-0.1, 0.1), U.rand(-0.18, 0.18), U.rand(0.15, 0.45), U.rand(-0.12, 0.12), 0.36, 1, ws2 ? 0.98 : 0.88, ws2 ? 0.92 : 0.32);
        }
      } else {
        megaAura.visible = false; megaGlow.visible = false; megaRing.visible = false;
      }

      stepPts(puff, dt, 5, 2.2);
      stepPts(chunks, dt, 12, 0.6);
      stepPts(stars, dt, 3, 2.5);
      stepPts(trail, dt, 0, 0);
      stepDecals(dt);
      flushBlocks(st);
      stepCam(rdt, false, st);
    }

    function endRoundVisuals(st) {
      var bn = document.getElementById("banner");
      if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
      sfx("buzzer"); kid.react("cheer"); hideAim();
      megaAura.visible = false; megaGlow.visible = false; megaRing.visible = false;
      for (var i = 0; i < foes.length; i++) {
        if (st.foes[i]) { st.foes[i].st = "up"; st.foes[i].t = 1.6; st.foes[i].thrown = true; st.foes[i].wind = -1; }
        foes[i].k.react(i === 1 ? "wave" : "cheer");
      }
    }

    function startWinCelebration() {
      camMode = "win"; winT = 0.5;
      kid.faceTo(Math.atan2(3.0, 6.6));
      duckBox.style.display = "none";
      bonusGlow.style.display = "none";
      chipMode = ""; ctx.chips(null);
      for (var i = 0; i < foes.length; i++) foes[i].k.react(["clap", "cheer", "wave"][i]);
      playFoeVoice(foes[U.randi(0, foes.length - 1)], "win", true);
      if (A && A.sfx && A.sfx.cheer) timers.push(setTimeout(function () { if (ctx.alive) sfx("cheer"); }, 400));
    }

    function destroy() {
      if (kitOn) SD.KitGames.disposeAll(kitHandles);
      if (goTimer) { clearTimeout(goTimer); goTimer = null; }
      for (var t = 0; t < timers.length; t++) clearTimeout(timers[t]);
      timers.length = 0;
      var bn = document.getElementById("banner");
      if (bn) { bn.style.transition = ""; bn.style.opacity = ""; }
      for (var i = 0; i < els.length; i++) els[i].remove();
      kid.poseHook = null; kid.act = null;
      kid.root.position.y = 0; kid.root.scale.set(1, 1, 1); kid.root.rotation.z = 0;
      E.camera.fov = fov0; E.camera.updateProjectionMatrix();
      E.snowAt(0, 0);
    }

    return {
      duckBtn: duckBtn,
      duckBox: duckBox,
      sync: sync,
      stepCam: stepCam,
      setCamMode: function (m) { camMode = m; },
      showDuck: function (on) { duckBox.style.display = on ? "block" : "none"; },
      showBonusGlow: function (on) { bonusGlow.style.display = on ? "block" : "none"; },
      clearChips: function () { chipMode = ""; ctx.chips(null); },
      chips: chips,
      hint: hint,
      wiggleDuck: wiggleDuck,
      placePlus: placePlus,
      tapBuildCol: tapBuildCol,
      aimAt: aimAt,
      rayAt: rayAt,
      toScreen: toScreen,
      drawAim: drawAim,
      hideAim: hideAim,
      clearGoBanner: clearGoBanner,
      scheduleGoClear: scheduleGoClear,
      endRoundVisuals: endRoundVisuals,
      startWinCelebration: startWinCelebration,
      foeAt: function (i, st) {
        var f = st.foes[i];
        if (!f || f.st !== "up" || f.y < -0.5) return null;
        var p = toScreen(f.x, headYOf(f) - 0.3, C.FOE_Z);
        return { x: p.x, y: p.y };
      },
      headPx: function (i, st) {
        var f = st.foes[i || 0];
        if (!f) return 0;
        var a = toScreen(f.x, headYOf(f) + 0.6 * C.FOE_S, C.FOE_Z).y;
        var b = toScreen(f.x, headYOf(f) - 0.6 * C.FOE_S, C.FOE_Z).y;
        return Math.round(b - a);
      },
      getHandPos: function () { return { x: handPos.x, y: handPos.y, z: handPos.z }; },
      consumeHitStop: function () { var h = hitStop; hitStop = 0; return h; },
      showHeldAimBall: function (st) {
        packBall.visible = st.ammo > 0 && !st.megaReady && st.duckAmt < 0.35;
        if (packBall.visible) { packBallMat.color.setHex(0xf7fbff); packBall.scale.setScalar(0.80); }
        kid.update(0);
      },
      destroy: destroy
    };
  }

  SD.SnowView = { create: create, blockGeo: blockGeo };
})(window.SD);
