/* Snow Day core: SD.TownLife — cozy living-town ambience (Wave 4 #12).
   Classic script on window.SD, Three.js r128 / WebGL1-safe, strictly <= 2 draw calls, zero per-frame allocations.

   Draw call budget:
     1) InstancedMesh: cute winter snowbirds (robin/chickadee silhouettes, vertex-colored merged BufferGeometry)
        that hop on perches/rooftops and scatter in a soft parabolic arc when a player nears within 5u,
        then glide back once the cooldown expires and the perch is clear.
     2) InstancedMesh (optional, default on around Village Square): catenary festoon light bulbs swaying gently
        in the breeze and warming up along the storybook dusk cascade.

   Public API (window.SD.TownLife):
     mount(scene, opts)                       attach ambience group to scene (opts: THREE, perches, festoons, quality, reduceMotion, calm, dusk, maxBirds)
     addPerch(x, y, z)                        register an extra bird perch (updates perched distribution)
     setDusk(dusk01)                          set normalized dusk factor [0..1]
     setQuality(tier)                         "high"|"ultra"|"med"|"auto"|"low"|"lite"|"fastest" (respects SD.E.lite on "auto")
     setReduceMotion(yes)                     freeze sway, settle birds calmly on perches, suppress scatter/hops
     setCalm(yes)                             same calm-mode freeze for sensory-friendly play
     update(dt, playerX, playerY, playerZ)    zero-allocation simulation step + instance matrix/color upload
     stats()                                  snapshot of draw calls, counts, states, live geo/mat counts
     dispose()                                remove group from scene and dispose every geometry & material

   Pure ambience math helpers (usable by town.js for lamps, bunting, flags):
     lampWarmth(lampIdx, totalLamps, dusk01)  [0..1] staggered storybook dusk warm-up cascade
     festoonSway(timeSec, u01, phase, amp)    scalar sway offset, pinned to 0 at u=0 and u=1
     flagSway(timeSec, phase, amp)            gentle layered wind-flutter angle in radians
*/
(function (root) {
  "use strict";

  const SD = (root.SD = root.SD || {});
  const TWO_PI = Math.PI * 2;

  const MAX_BIRDS_DEFAULT = 24;
  const MAX_BULBS_DEFAULT = 48;
  const BULBS_PER_SPAN = 12;
  const SCATTER_RADIUS = 5.0;
  const RETURN_CLEAR_RADIUS = 5.5;
  const MAX_DT = 0.25;

  const STATE_PERCHED = 0;
  const STATE_SCATTERING = 1;
  const STATE_ROOSTING = 2;
  const STATE_RETURNING = 3;

  const TIER_BIRDS = { high: 24, med: 16, low: 6 };
  const TIER_BULBS = { high: 48, med: 32, low: 16 };

  /* Default perches grounded in js/core/town.js coordinates (Village Square lamps, firepit benches, bridge rails, Lodge eaves). */
  const DEFAULT_PERCHES = [
    [-10.5, 3.85, -6.8], [19.8, 3.85, -6.8], [-8.5, 3.85, 12.5], [17.0, 3.85, 12.5], [2.5, 3.85, 17.5],
    [-12.0, 3.85, -27.2], [12.0, 3.85, -27.2], [-28.5, 3.85, -26.8], [26.5, 3.85, -26.8],
    [16.5, 0.92, 3.6], [19.4, 0.92, 7.0], [14.0, 0.92, 8.9], [-6.5, 0.92, 10.5], [11.5, 0.92, 15.5],
    [32.6, 1.65, 31.8], [35.4, 1.65, 34.2], [-28.0, 5.6, -8.0], [-24.6, 5.2, -2.0],
    [37.0, 3.4, 4.5], [-46.2, 2.7, -3.8], [-51.8, 2.7, 37.4], [41.5, 2.7, 44.5],
    [83.2, 2.7, 30.2], [85.2, 2.7, 8.2]
  ];

  /* Default Village Square festoon spans connecting the four wrought-iron plaza lamps. */
  const DEFAULT_FESTOONS = [
    { a: [-10.5, 3.7, -6.8], b: [19.8, 3.7, -6.8], sag: 1.35 },
    { a: [19.8, 3.7, -6.8], b: [17.0, 3.7, 12.5], sag: 1.05 },
    { a: [17.0, 3.7, 12.5], b: [-8.5, 3.7, 12.5], sag: 1.25 },
    { a: [-8.5, 3.7, 12.5], b: [-10.5, 3.7, -6.8], sag: 1.05 }
  ];

  /* Per-bird soft instance tints: mixes rosy winter robins and crisp snowy chickadees in 1 draw call. */
  const BIRD_TINTS = [
    0xffe1cf, 0xf2f7ff, 0xffd6c2, 0xfaf7f0, 0xeef4fa, 0xffe8d8
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function normTier(tier) {
    const t = String(tier || "auto").toLowerCase();
    if (t === "high" || t === "ultra") return "high";
    if (t === "low" || t === "lite" || t === "fastest") return "low";
    if (t === "auto") return SD.E && SD.E.lite ? "low" : "med";
    return "med";
  }

  function writeTRS(el, px, py, pz, rx, ry, rz, sx, sy, sz) {
    const cx = Math.cos(rx), sinX = Math.sin(rx);
    const cy = Math.cos(ry), sinY = Math.sin(ry);
    const cz = Math.cos(rz), sinZ = Math.sin(rz);

    el[0] = (cy * cz + sinY * sinX * sinZ) * sx;
    el[1] = (cx * sinZ) * sx;
    el[2] = (-sinY * cz + cy * sinX * sinZ) * sx;
    el[3] = 0;

    el[4] = (-cy * sinZ + sinY * sinX * cz) * sy;
    el[5] = (cx * cz) * sy;
    el[6] = (sinY * sinZ + cy * sinX * cz) * sy;
    el[7] = 0;

    el[8] = (sinY * cx) * sz;
    el[9] = (-sinX) * sz;
    el[10] = (cy * cx) * sz;
    el[11] = 0;

    el[12] = px;
    el[13] = py;
    el[14] = pz;
    el[15] = 1;
  }

  /* ---------------- Merged vertex-colored winter snowbird BufferGeometry ---------------- */
  function buildSnowbirdGeometry(T3) {
    const pos = [];
    const nrm = [];
    const col = [];

    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b, nax, nay, naz, nbx, nby, nbz, ncx, ncy, ncz) {
      let lx0 = nax, ly0 = nay, lz0 = naz;
      let lx1 = nbx, ly1 = nby, lz1 = nbz;
      let lx2 = ncx, ly2 = ncy, lz2 = ncz;
      if (lx0 === undefined) {
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        lx0 = lx1 = lx2 = nx;
        ly0 = ly1 = ly2 = ny;
        lz0 = lz1 = lz2 = nz;
      }
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      nrm.push(lx0, ly0, lz0, lx1, ly1, lz1, lx2, ly2, lz2);
      col.push(r, g, b, r, g, b, r, g, b);
    }

    function addEllipsoid(cx, cy, cz, rx, ry, rz, seg, rings, colorFn) {
      for (let iy = 0; iy < rings; iy++) {
        const v0 = iy / rings;
        const v1 = (iy + 1) / rings;
        const phi0 = v0 * Math.PI;
        const phi1 = v1 * Math.PI;
        const sp0 = Math.sin(phi0), cp0 = Math.cos(phi0);
        const sp1 = Math.sin(phi1), cp1 = Math.cos(phi1);

        for (let ix = 0; ix < seg; ix++) {
          const t0 = (ix / seg) * TWO_PI;
          const t1 = ((ix + 1) / seg) * TWO_PI;
          const ct0 = Math.cos(t0), st0 = Math.sin(t0);
          const ct1 = Math.cos(t1), st1 = Math.sin(t1);

          const x00 = sp0 * st0, y00 = cp0, z00 = sp0 * ct0;
          const x10 = sp0 * st1, y10 = cp0, z10 = sp0 * ct1;
          const x01 = sp1 * st0, y01 = cp1, z01 = sp1 * ct0;
          const x11 = sp1 * st1, y11 = cp1, z11 = sp1 * ct1;

          const midY = (y00 + y11) * 0.5;
          const midZ = (z00 + z11) * 0.5;
          const c = colorFn(midY, midZ);

          if (iy > 0) {
            pushTri(
              cx + x00 * rx, cy + y00 * ry, cz + z00 * rz,
              cx + x01 * rx, cy + y01 * ry, cz + z01 * rz,
              cx + x11 * rx, cy + y11 * ry, cz + z11 * rz,
              c[0], c[1], c[2],
              x00, y00, z00, x01, y01, z01, x11, y11, z11
            );
          }
          if (iy < rings - 1) {
            pushTri(
              cx + x00 * rx, cy + y00 * ry, cz + z00 * rz,
              cx + x11 * rx, cy + y11 * ry, cz + z11 * rz,
              cx + x10 * rx, cy + y10 * ry, cz + z10 * rz,
              c[0], c[1], c[2],
              x00, y00, z00, x11, y11, z11, x10, y10, z10
            );
          }
        }
      }
    }

    function addCone(bx, by, bz, tx, ty, tz, rad, sides, r, g, b) {
      const dx = tx - bx, dy = ty - by, dz = tz - bz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const fx = dx / len, fy = dy / len, fz = dz / len;
      const refY = Math.abs(fy) > 0.9 ? 0 : 1;
      const refZ = Math.abs(fy) > 0.9 ? 1 : 0;
      let rx = refY * fz - refZ * fy;
      let ry = refZ * fx;
      let rz = -refY * fx;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      const ux = fy * rz - fz * ry;
      const uy = fz * rx - fx * rz;
      const uz = fx * ry - fy * rx;

      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * TWO_PI;
        const a1 = ((i + 1) / sides) * TWO_PI;
        const p0x = bx + (rx * Math.cos(a0) + ux * Math.sin(a0)) * rad;
        const p0y = by + (ry * Math.cos(a0) + uy * Math.sin(a0)) * rad;
        const p0z = bz + (rz * Math.cos(a0) + uz * Math.sin(a0)) * rad;
        const p1x = bx + (rx * Math.cos(a1) + ux * Math.sin(a1)) * rad;
        const p1y = by + (ry * Math.cos(a1) + uy * Math.sin(a1)) * rad;
        const p1z = bz + (rz * Math.cos(a1) + uz * Math.sin(a1)) * rad;
        pushTri(p0x, p0y, p0z, p1x, p1y, p1z, tx, ty, tz, r, g, b);
      }
    }

    function addBox(cx, cy, cz, hx, hy, hz, r, g, b) {
      const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
      pushTri(x0, y0, z1, x1, y0, z1, x1, y1, z1, r, g, b);
      pushTri(x0, y0, z1, x1, y1, z1, x0, y1, z1, r, g, b);
      pushTri(x1, y0, z0, x0, y0, z0, x0, y1, z0, r, g, b);
      pushTri(x1, y0, z0, x0, y1, z0, x1, y1, z0, r, g, b);
      pushTri(x1, y0, z1, x1, y0, z0, x1, y1, z0, r, g, b);
      pushTri(x1, y0, z1, x1, y1, z0, x1, y1, z1, r, g, b);
      pushTri(x0, y0, z0, x0, y0, z1, x0, y1, z1, r, g, b);
      pushTri(x0, y0, z0, x0, y1, z1, x0, y1, z0, r, g, b);
      pushTri(x0, y1, z1, x1, y1, z1, x1, y1, z0, r, g, b);
      pushTri(x0, y1, z1, x1, y1, z0, x0, y1, z0, r, g, b);
      pushTri(x0, y0, z0, x1, y0, z0, x1, y0, z1, r, g, b);
      pushTri(x0, y0, z0, x1, y0, z1, x0, y0, z1, r, g, b);
    }

    const IVORY = [0.98, 0.97, 0.95];
    const SLATE = [0.36, 0.42, 0.51];
    const CAP = [0.16, 0.19, 0.24];
    const WING = [0.27, 0.33, 0.42];
    const BEAK = [0.95, 0.65, 0.25];
    const FOOT = [0.25, 0.20, 0.17];

    /* Plump winter body, snowy belly below and slate-grey mantle above */
    addEllipsoid(0, 0.16, 0, 0.145, 0.125, 0.21, 8, 6, (y) => (y > 0.16 ? SLATE : IVORY));
    /* Cute round head with dark charcoal cap and snowy cheeks */
    addEllipsoid(0, 0.27, 0.135, 0.095, 0.092, 0.098, 7, 5, (y, z) => (y > 0.20 || z > 0.62 ? CAP : IVORY));
    /* Warm amber beak pointing +Z */
    addCone(0, 0.26, 0.215, 0, 0.252, 0.295, 0.032, 4, BEAK[0], BEAK[1], BEAK[2]);
    /* Raised perky tail wedge */
    addCone(0, 0.165, -0.15, 0, 0.235, -0.355, 0.06, 4, CAP[0], CAP[1], CAP[2]);
    /* Two tucked rounded wings */
    addEllipsoid(-0.125, 0.175, -0.025, 0.042, 0.072, 0.145, 6, 4, () => WING);
    addEllipsoid(0.125, 0.175, -0.025, 0.042, 0.072, 0.145, 6, 4, () => WING);
    /* Tiny perched legs resting cleanly at y = 0 */
    addBox(-0.046, 0.04, 0.01, 0.014, 0.04, 0.016, FOOT[0], FOOT[1], FOOT[2]);
    addBox(0.046, 0.04, 0.01, 0.014, 0.04, 0.016, FOOT[0], FOOT[1], FOOT[2]);

    const geo = new T3.BufferGeometry();
    const posArr = new Float32Array(pos);
    const nrmArr = new Float32Array(nrm);
    const colArr = new Float32Array(col);
    const Attr = T3.BufferAttribute || T3.Float32BufferAttribute;
    geo.setAttribute("position", new Attr(posArr, 3));
    geo.setAttribute("normal", new Attr(nrmArr, 3));
    geo.setAttribute("color", new Attr(colArr, 3));
    if (geo.computeBoundingSphere) geo.computeBoundingSphere();
    return geo;
  }

  /* ---------------- Tiny low-poly festoon bulb BufferGeometry (no extra deps) ---------------- */
  function buildBulbGeometry(T3) {
    const pos = [];
    const nrm = [];
    const seg = 6, rings = 4, r = 0.11;

    function pushV(x, y, z) {
      pos.push(x * r, y * r, z * r);
      nrm.push(x, y, z);
    }

    for (let iy = 0; iy < rings; iy++) {
      const p0 = (iy / rings) * Math.PI;
      const p1 = ((iy + 1) / rings) * Math.PI;
      const sp0 = Math.sin(p0), cp0 = Math.cos(p0);
      const sp1 = Math.sin(p1), cp1 = Math.cos(p1);
      for (let ix = 0; ix < seg; ix++) {
        const t0 = (ix / seg) * TWO_PI;
        const t1 = ((ix + 1) / seg) * TWO_PI;
        const x00 = sp0 * Math.sin(t0), y00 = cp0, z00 = sp0 * Math.cos(t0);
        const x10 = sp0 * Math.sin(t1), y10 = cp0, z10 = sp0 * Math.cos(t1);
        const x01 = sp1 * Math.sin(t0), y01 = cp1, z01 = sp1 * Math.cos(t0);
        const x11 = sp1 * Math.sin(t1), y11 = cp1, z11 = sp1 * Math.cos(t1);
        if (iy > 0) {
          pushV(x00, y00, z00); pushV(x01, y01, z01); pushV(x11, y11, z11);
        }
        if (iy < rings - 1) {
          pushV(x00, y00, z00); pushV(x11, y11, z11); pushV(x10, y10, z10);
        }
      }
    }
    const geo = new T3.BufferGeometry();
    const Attr = T3.BufferAttribute || T3.Float32BufferAttribute;
    geo.setAttribute("position", new Attr(new Float32Array(pos), 3));
    geo.setAttribute("normal", new Attr(new Float32Array(nrm), 3));
    if (geo.computeBoundingSphere) geo.computeBoundingSphere();
    return geo;
  }

  /* ---------------- Module state (single reusable pools, zero frame allocations) ---------------- */
  const st = {
    mounted: false,
    disposed: false,
    scene: null,
    group: null,
    birdMesh: null,
    birdGeo: null,
    birdMat: null,
    festoonMesh: null,
    festoonGeo: null,
    festoonMat: null,
    geoCount: 0,
    matCount: 0,

    perches: [],
    birds: [],
    maxBirds: MAX_BIRDS_DEFAULT,
    activeBirds: 0,

    bulbsCount: 0,
    bulbBaseX: null,
    bulbBaseY: null,
    bulbBaseZ: null,
    bulbNormX: null,
    bulbNormZ: null,
    bulbU: null,
    bulbPhase: null,
    bulbSpan: null,

    quality: "med",
    reduceMotion: false,
    calm: false,
    dusk: 0,
    time: 0,
    birdsDirty: true,
    bulbsDirty: true,
    lastDuskApplied: -1,

    mat: null,
    col: null
  };

  function makeBirdSlot(i) {
    return {
      idx: i,
      state: STATE_PERCHED,
      perchIdx: 0,
      hx: 0, hy: 0, hz: 0,
      offX: 0, offZ: 0,
      curX: 0, curY: 0, curZ: 0,
      sx: 0, sy: 0, sz: 0,
      cx: 0, cy: 0, cz: 0,
      tx: 0, ty: 0, tz: 0,
      yaw: 0, pitch: 0, roll: 0,
      baseYaw: ((i * 2.39996) % TWO_PI) - Math.PI,
      scale: 0.92 + (i % 4) * 0.08,
      stateT: 0,
      dur: 1.4,
      cooldown: 3.4 + (i % 5) * 0.4,
      hopWait: 1.2 + (i % 7) * 0.55,
      hopT: -1,
      hopDur: 0.36,
      hopDX: 0, hopDZ: 0,
      settleT: 0,
      flapPhase: i * 1.13,
      breathePhase: i * 0.87
    };
  }

  function assignBirdToPerch(b, perchIdx, resetPos) {
    const pLen = st.perches.length;
    if (pLen === 0) return;
    const pi = perchIdx % pLen;
    const p = st.perches[pi];
    const slotOnPerch = Math.floor(b.idx / pLen);
    let ox = 0, oz = 0;
    if (slotOnPerch > 0) {
      const ang = b.idx * 2.39996;
      const rad = 0.28 + Math.min(2, slotOnPerch - 1) * 0.18;
      ox = Math.cos(ang) * rad;
      oz = Math.sin(ang) * rad;
    }
    b.perchIdx = pi;
    b.offX = ox;
    b.offZ = oz;
    b.hx = p[0] + ox;
    b.hy = p[1];
    b.hz = p[2] + oz;
    if (resetPos) {
      b.state = STATE_PERCHED;
      b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
      b.yaw = b.baseYaw; b.pitch = 0; b.roll = 0;
      b.hopT = -1; b.settleT = 0; b.stateT = 0;
    }
  }

  function settleAllBirdsCalm() {
    for (let i = 0; i < st.birds.length; i++) {
      const b = st.birds[i];
      b.state = STATE_PERCHED;
      b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
      b.yaw = b.baseYaw; b.pitch = 0; b.roll = 0;
      b.hopT = -1; b.settleT = 0; b.stateT = 0;
    }
    st.birdsDirty = true;
    st.bulbsDirty = true;
  }

  function applyCounts() {
    const wantBirds = Math.min(st.maxBirds, TIER_BIRDS[st.quality] || TIER_BIRDS.med);
    st.activeBirds = st.perches.length > 0 ? wantBirds : 0;
    if (st.birdMesh) st.birdMesh.count = st.activeBirds;

    if (st.festoonMesh) {
      const wantBulbs = Math.min(st.bulbsCount, TIER_BULBS[st.quality] || TIER_BULBS.med);
      st.festoonMesh.count = wantBulbs;
    }
    st.birdsDirty = true;
    st.bulbsDirty = true;
  }

  function isFrozen() {
    return st.reduceMotion || st.calm;
  }

  function uploadBirdMatrix(b, sxMul, syMul, szMul) {
    const s = b.scale;
    writeTRS(st.mat.elements, b.curX, b.curY, b.curZ, b.pitch, b.yaw, b.roll, s * sxMul, s * syMul, s * szMul);
    st.birdMesh.setMatrixAt(b.idx, st.mat);
  }

  function updateBulbs(forceColor) {
    const mesh = st.festoonMesh;
    if (!mesh) return;
    const count = mesh.count;
    const frozen = isFrozen();
    const totalSpans = Math.max(1, Math.ceil(st.bulbsCount / BULBS_PER_SPAN));
    const dusk = st.dusk;
    const needColor = forceColor || dusk !== st.lastDuskApplied || !frozen;

    for (let i = 0; i < count; i++) {
      const u = st.bulbU[i];
      const sw = frozen ? 0 : festoonSway(st.time, u, st.bulbPhase[i], 0.22);
      const bx = st.bulbBaseX[i] + st.bulbNormX[i] * sw;
      const by = st.bulbBaseY[i] + (frozen ? 0 : Math.abs(sw) * 0.14);
      const bz = st.bulbBaseZ[i] + st.bulbNormZ[i] * sw;
      const warm = lampWarmth(st.bulbSpan[i], totalSpans, dusk);
      const bulbScale = 0.92 + warm * 0.28;
      writeTRS(st.mat.elements, bx, by, bz, 0, 0, 0, bulbScale, bulbScale, bulbScale);
      mesh.setMatrixAt(i, st.mat);

      if (needColor && mesh.setColorAt) {
        const pulse = frozen || warm <= 0.01 ? 1.0 : 0.96 + 0.04 * Math.sin(st.time * 2.1 + st.bulbPhase[i] * 3.0);
        const r = (0.82 + warm * 0.18) * pulse;
        const g = (0.85 + warm * 0.05) * pulse;
        const b = (0.91 - warm * 0.35) * pulse;
        if (st.col.setRGB) {
          st.col.setRGB(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
        } else {
          st.col.r = clamp(r, 0, 1);
          st.col.g = clamp(g, 0, 1);
          st.col.b = clamp(b, 0, 1);
        }
        mesh.setColorAt(i, st.col);
      }
    }

    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    if (needColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    st.lastDuskApplied = dusk;
    st.bulbsDirty = false;
  }

  function stepBirds(dt, px, py, pz, hasPlayer) {
    const mesh = st.birdMesh;
    if (!mesh || st.activeBirds === 0) return;
    const frozen = isFrozen();
    const active = st.activeBirds;

    for (let i = 0; i < active; i++) {
      const b = st.birds[i];
      let sxMul = 1, syMul = 1, szMul = 1;

      if (frozen) {
        b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
        b.yaw = b.baseYaw; b.pitch = 0; b.roll = 0;
        uploadBirdMatrix(b, 1, 1, 1);
        continue;
      }

      if (b.state === STATE_PERCHED) {
        if (hasPlayer) {
          const dx = b.curX - px, dy = b.curY - py, dz = b.curZ - pz;
          const dist = Math.hypot(dx, dy, dz);
          if (dist < SCATTER_RADIUS) {
            let dirX = dx, dirZ = dz;
            const hd = Math.hypot(dirX, dirZ);
            if (hd > 0.05) {
              dirX /= hd; dirZ /= hd;
            } else {
              dirX = Math.sin(b.baseYaw); dirZ = Math.cos(b.baseYaw);
            }
            const fan = ((i % 5) - 2) * 0.28;
            const cf = Math.cos(fan), sf = Math.sin(fan);
            const fx = dirX * cf - dirZ * sf;
            const fz = dirX * sf + dirZ * cf;
            const flyDist = 8.0 + (i % 4) * 1.4;

            b.state = STATE_SCATTERING;
            b.sx = b.curX; b.sy = b.curY; b.sz = b.curZ;
            b.tx = b.hx + fx * flyDist;
            b.tz = b.hz + fz * flyDist;
            b.ty = b.hy + 2.4 + (i % 3) * 0.7;
            b.cx = (b.sx + b.tx) * 0.5;
            b.cz = (b.sz + b.tz) * 0.5;
            b.cy = Math.max(b.sy, b.ty) + 2.8 + (i % 3) * 0.55;
            b.stateT = 0;
            b.dur = 1.25 + (i % 4) * 0.14;
            b.hopT = -1;
            b.settleT = 0;
          }
        }

        if (b.state === STATE_PERCHED) {
          const br = Math.sin(st.time * 2.1 + b.breathePhase) * 0.035;
          syMul = 1 + br;
          sxMul = 1 - br * 0.5;

          if (b.settleT > 0) {
            b.settleT -= dt;
            const sq = Math.max(0, b.settleT / 0.25) * 0.14;
            syMul -= sq;
            sxMul += sq * 0.6;
            szMul += sq * 0.6;
          }

          if (b.hopT >= 0) {
            b.hopT += dt;
            const u = b.hopT / b.hopDur;
            if (u >= 1) {
              b.hopT = -1;
              b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
              b.pitch = 0;
              b.hopWait = 2.0 + ((i * 3 + Math.floor(st.time)) % 5) * 0.7;
            } else {
              const arc = 4 * u * (1 - u);
              const shift = Math.sin(u * Math.PI);
              b.curX = b.hx + b.hopDX * shift;
              b.curZ = b.hz + b.hopDZ * shift;
              b.curY = b.hy + arc * 0.22;
              b.pitch = -Math.cos(u * Math.PI) * 0.18;
              syMul = 1 + (arc - 0.5) * 0.16;
            }
          } else {
            b.hopWait -= dt;
            b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
            b.pitch = Math.sin(st.time * 1.4 + b.breathePhase) * 0.04;
            b.yaw = b.baseYaw + Math.sin(st.time * 0.65 + b.breathePhase * 1.7) * 0.28;
            if (b.hopWait <= 0) {
              const ha = b.baseYaw + Math.sin(st.time + i) * 1.2;
              b.hopDX = Math.sin(ha) * 0.16;
              b.hopDZ = Math.cos(ha) * 0.16;
              b.yaw = ha;
              b.hopT = 0;
            }
          }
          b.roll = 0;
        }
      } else if (b.state === STATE_SCATTERING || b.state === STATE_RETURNING) {
        b.stateT += dt;
        const u = clamp(b.stateT / b.dur, 0, 1);
        const inv = 1 - u;
        const e = u < 0.5 ? 2 * u * u : 1 - 2 * inv * inv;
        const ie = 1 - e;

        b.curX = ie * ie * b.sx + 2 * ie * e * b.cx + e * e * b.tx;
        b.curY = ie * ie * b.sy + 2 * ie * e * b.cy + e * e * b.ty;
        b.curZ = ie * ie * b.sz + 2 * ie * e * b.cz + e * e * b.tz;

        const dBx = 2 * ie * (b.cx - b.sx) + 2 * e * (b.tx - b.cx);
        const dBy = 2 * ie * (b.cy - b.sy) + 2 * e * (b.ty - b.cy);
        const dBz = 2 * ie * (b.cz - b.sz) + 2 * e * (b.tz - b.cz);
        const horiz = Math.hypot(dBx, dBz) || 0.001;
        b.yaw = Math.atan2(dBx, dBz);
        b.pitch = -Math.atan2(dBy, horiz);
        b.roll = b.state === STATE_SCATTERING ? 0.18 * Math.sin(u * Math.PI) : -0.14 * Math.sin(u * Math.PI);

        const flapFreq = b.state === STATE_SCATTERING ? 22.0 : 12.0;
        b.flapPhase += dt * flapFreq;
        const flap = Math.sin(b.flapPhase);
        sxMul = 1 + flap * 0.34;
        syMul = 1 - flap * 0.14;

        if (u >= 1) {
          if (b.state === STATE_SCATTERING) {
            b.state = STATE_ROOSTING;
            b.stateT = 0;
            b.curX = b.tx; b.curY = b.ty; b.curZ = b.tz;
            b.pitch = 0; b.roll = 0;
          } else {
            b.state = STATE_PERCHED;
            b.stateT = 0;
            b.curX = b.hx; b.curY = b.hy; b.curZ = b.hz;
            b.yaw = b.baseYaw; b.pitch = 0; b.roll = 0;
            b.settleT = 0.25;
            b.hopWait = 2.4 + (i % 5) * 0.6;
          }
        }
      } else {
        /* STATE_ROOSTING: wait calmly away from player until cooldown elapses and home perch is clear */
        b.stateT += dt;
        const bob = Math.sin(st.time * 1.8 + b.breathePhase) * 0.05;
        b.curX = b.tx; b.curY = b.ty + bob; b.curZ = b.tz;
        b.pitch = 0; b.roll = 0;
        b.yaw = b.baseYaw + Math.sin(st.time * 0.55 + b.breathePhase) * 0.22;

        if (b.stateT >= b.cooldown) {
          const homeDist = hasPlayer ? Math.hypot(b.hx - px, b.hy - py, b.hz - pz) : 1e9;
          if (homeDist >= RETURN_CLEAR_RADIUS) {
            b.state = STATE_RETURNING;
            b.sx = b.curX; b.sy = b.curY; b.sz = b.curZ;
            b.tx = b.hx; b.ty = b.hy; b.tz = b.hz;
            b.cx = (b.sx + b.tx) * 0.5;
            b.cz = (b.sz + b.tz) * 0.5;
            b.cy = Math.max(b.sy, b.ty) + 1.8 + (i % 3) * 0.4;
            b.stateT = 0;
            b.dur = 1.45 + (i % 3) * 0.18;
          } else {
            b.stateT = b.cooldown - 0.5;
          }
        }
      }

      uploadBirdMatrix(b, sxMul, syMul, szMul);
    }

    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    st.birdsDirty = false;
  }

  /* ---------------- Pure ambience math helpers ---------------- */

  /** Staggered cozy storybook dusk warm-up cascade: returns [0..1] for lampIdx out of totalLamps at dusk01. */
  function lampWarmth(lampIdx, totalLamps, dusk01) {
    const n = Number(totalLamps);
    const d = Number(dusk01);
    if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(d) || d <= 0) return 0;
    if (d >= 1) return 1;
    const idx = clamp(Number(lampIdx) || 0, 0, n - 1);
    const frac = n <= 1 ? 0 : idx / (n - 1);
    const start = 0.08 + frac * 0.64;
    const u = clamp((d - start) / 0.22, 0, 1);
    return u * u * (3 - 2 * u);
  }

  /** Gentle catenary festoon sway offset; strictly pinned to 0 at u=0 and u=1 and 0 when motion is frozen. */
  function festoonSway(timeSec, u01, phase, amp, frozen) {
    const isStopped = frozen === undefined ? isFrozen() : !!frozen;
    if (isStopped) return 0;
    const u = clamp(Number(u01) || 0, 0, 1);
    const env = 4 * u * (1 - u);
    const a = amp == null ? 0.16 : amp;
    const ph = phase || 0;
    const t = Number(timeSec) || 0;
    return env * a * (0.72 * Math.sin(t * 1.15 + ph) + 0.28 * Math.sin(t * 2.47 + ph * 1.7 + 0.9));
  }

  /** Gentle layered flag / pennant wind-flutter angle in radians; 0 when motion is frozen. */
  function flagSway(timeSec, phase, amp, frozen) {
    const isStopped = frozen === undefined ? isFrozen() : !!frozen;
    if (isStopped) return 0;
    const a = amp == null ? 0.12 : amp;
    const ph = phase || 0;
    const t = Number(timeSec) || 0;
    return a * (0.70 * Math.sin(t * 1.35 + ph) + 0.30 * Math.sin(t * 2.85 + ph * 1.3 + 0.6));
  }

  /* ---------------- Public lifecycle API ---------------- */

  function mount(scene, opts) {
    const o = opts || {};
    if (st.mounted) dispose();

    const T3 = o.THREE || root.THREE || (typeof globalThis !== "undefined" ? globalThis.THREE : null);
    if (!T3 || !scene) return false;

    st.disposed = false;
    st.scene = scene;
    st.time = 0;
    st.lastDuskApplied = -1;
    st.maxBirds = clamp(Math.floor(o.maxBirds || MAX_BIRDS_DEFAULT), 1, 64);
    st.quality = normTier(o.quality != null ? o.quality : (SD.E && SD.E.quality) || "auto");
    st.reduceMotion = o.reduceMotion != null ? !!o.reduceMotion : !!(SD.E && SD.E.reduceMotion);
    st.calm = o.calm != null ? !!o.calm : !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
    st.dusk = clamp(Number(o.dusk) || 0, 0, 1);

    st.mat = T3.Matrix4 ? new T3.Matrix4() : { elements: new Float32Array(16) };
    st.col = T3.Color ? new T3.Color(0xffffff) : { r: 1, g: 1, b: 1 };

    st.perches = [];
    const srcPerches = Array.isArray(o.perches) ? o.perches : DEFAULT_PERCHES;
    for (let i = 0; i < srcPerches.length; i++) {
      const p = srcPerches[i];
      if (p && p.length >= 3) st.perches.push([Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]);
    }

    const group = new T3.Group();
    group.name = "townLife";
    st.group = group;

    /* Draw call 1: Instanced winter snowbirds */
    st.birdGeo = buildSnowbirdGeometry(T3);
    st.birdMat = new T3.MeshLambertMaterial({ vertexColors: true });
    st.geoCount = 1;
    st.matCount = 1;

    const birdMesh = new T3.InstancedMesh(st.birdGeo, st.birdMat, st.maxBirds);
    birdMesh.name = "townLifeBirds";
    birdMesh.frustumCulled = false;
    st.birdMesh = birdMesh;

    st.birds = [];
    for (let i = 0; i < st.maxBirds; i++) {
      const b = makeBirdSlot(i);
      st.birds.push(b);
      if (st.perches.length > 0) assignBirdToPerch(b, i, true);
      if (birdMesh.setColorAt) {
        const tint = BIRD_TINTS[i % BIRD_TINTS.length];
        if (st.col.setHex) st.col.setHex(tint);
        else {
          st.col.r = ((tint >> 16) & 255) / 255;
          st.col.g = ((tint >> 8) & 255) / 255;
          st.col.b = (tint & 255) / 255;
        }
        birdMesh.setColorAt(i, st.col);
      }
      uploadBirdMatrix(b, 1, 1, 1);
    }
    if (birdMesh.instanceColor) birdMesh.instanceColor.needsUpdate = true;
    group.add(birdMesh);

    /* Draw call 2 (optional, default on): Village Square catenary festoon light bulbs */
    if (o.festoons !== false) {
      const spans = Array.isArray(o.festoons) ? o.festoons : DEFAULT_FESTOONS;
      const total = Math.min(MAX_BULBS_DEFAULT, spans.length * BULBS_PER_SPAN);
      if (total > 0) {
        st.bulbsCount = total;
        st.bulbBaseX = new Float32Array(total);
        st.bulbBaseY = new Float32Array(total);
        st.bulbBaseZ = new Float32Array(total);
        st.bulbNormX = new Float32Array(total);
        st.bulbNormZ = new Float32Array(total);
        st.bulbU = new Float32Array(total);
        st.bulbPhase = new Float32Array(total);
        st.bulbSpan = new Uint8Array(total);

        let k = 0;
        for (let s = 0; s < spans.length && k < total; s++) {
          const sp = spans[s];
          const ax = sp.a[0], ay = sp.a[1], az = sp.a[2];
          const bx = sp.b[0], by = sp.b[1], bz = sp.b[2];
          const sag = sp.sag == null ? 1.15 : sp.sag;
          const dx = bx - ax, dz = bz - az;
          const len = Math.hypot(dx, dz) || 1;
          const nx = -dz / len, nz = dx / len;

          for (let j = 0; j < BULBS_PER_SPAN && k < total; j++, k++) {
            const u = (j + 0.5) / BULBS_PER_SPAN;
            st.bulbBaseX[k] = ax + dx * u;
            st.bulbBaseY[k] = ay + (by - ay) * u - sag * 4 * u * (1 - u);
            st.bulbBaseZ[k] = az + dz * u;
            st.bulbNormX[k] = nx;
            st.bulbNormZ[k] = nz;
            st.bulbU[k] = u;
            st.bulbPhase[k] = s * 1.37 + u * 2.2;
            st.bulbSpan[k] = s;
          }
        }

        st.festoonGeo = buildBulbGeometry(T3);
        st.festoonMat = new T3.MeshBasicMaterial({ color: 0xffffff });
        st.geoCount += 1;
        st.matCount += 1;

        const festoonMesh = new T3.InstancedMesh(st.festoonGeo, st.festoonMat, total);
        festoonMesh.name = "townLifeFestoons";
        festoonMesh.frustumCulled = false;
        st.festoonMesh = festoonMesh;
        updateBulbs(true);
        group.add(festoonMesh);
      }
    }

    scene.add(group);
    st.mounted = true;
    applyCounts();
    stepBirds(0, 1e9, 1e9, 1e9, false);
    if (st.festoonMesh) updateBulbs(true);
    return true;
  }

  function addPerch(x, y, z) {
    st.perches.push([Number(x) || 0, Number(y) || 0, Number(z) || 0]);
    if (!st.mounted) return st.perches.length;
    const prevActive = st.activeBirds;
    for (let i = 0; i < st.birds.length; i++) {
      const b = st.birds[i];
      if (b.state === STATE_PERCHED) {
        assignBirdToPerch(b, i, prevActive === 0);
      }
    }
    applyCounts();
    stepBirds(0, 1e9, 1e9, 1e9, false);
    return st.perches.length;
  }

  function setDusk(dusk01) {
    const next = clamp(Number(dusk01) || 0, 0, 1);
    if (next !== st.dusk) {
      st.dusk = next;
      st.bulbsDirty = true;
      if (st.mounted && st.festoonMesh) updateBulbs(true);
    }
    return st.dusk;
  }

  function setQuality(tier) {
    st.quality = normTier(tier);
    if (st.mounted) {
      applyCounts();
      stepBirds(0, 1e9, 1e9, 1e9, false);
      if (st.festoonMesh) updateBulbs(true);
    }
    return st.quality;
  }

  function setReduceMotion(yes) {
    st.reduceMotion = !!yes;
    if (st.mounted) {
      if (isFrozen()) settleAllBirdsCalm();
      else { st.birdsDirty = true; st.bulbsDirty = true; }
      stepBirds(0, 1e9, 1e9, 1e9, false);
      if (st.festoonMesh) updateBulbs(true);
    }
    return st.reduceMotion;
  }

  function setCalm(yes) {
    st.calm = !!yes;
    if (st.mounted) {
      if (isFrozen()) settleAllBirdsCalm();
      else { st.birdsDirty = true; st.bulbsDirty = true; }
      stepBirds(0, 1e9, 1e9, 1e9, false);
      if (st.festoonMesh) updateBulbs(true);
    }
    return st.calm;
  }

  function update(dt, playerX, playerY, playerZ) {
    if (!st.mounted) return;
    const rawDt = Number(dt) || 0;
    const step = rawDt <= 0 ? 0 : rawDt > MAX_DT ? MAX_DT : rawDt;
    const frozen = isFrozen();

    if (!frozen) st.time += step;

    const hasPlayer = Number.isFinite(playerX) && Number.isFinite(playerY) && Number.isFinite(playerZ);
    if (!frozen || st.birdsDirty) {
      stepBirds(frozen ? 0 : step, hasPlayer ? playerX : 1e9, hasPlayer ? playerY : 1e9, hasPlayer ? playerZ : 1e9, hasPlayer);
    }
    if (st.festoonMesh && (!frozen || st.bulbsDirty || st.dusk !== st.lastDuskApplied)) {
      updateBulbs(false);
    }
  }

  function stats() {
    let perched = 0, flying = 0, roosting = 0;
    for (let i = 0; i < st.activeBirds; i++) {
      const s = st.birds[i].state;
      if (s === STATE_PERCHED) perched++;
      else if (s === STATE_ROOSTING) roosting++;
      else flying++;
    }
    const drawCalls = (st.birdMesh ? 1 : 0) + (st.festoonMesh ? 1 : 0);
    return {
      mounted: st.mounted,
      drawCalls,
      birds: st.activeBirds,
      maxBirds: st.maxBirds,
      perched,
      flying,
      roosting,
      bulbs: st.festoonMesh ? st.festoonMesh.count : 0,
      perches: st.perches.length,
      quality: st.quality,
      reduceMotion: st.reduceMotion,
      calm: st.calm,
      motionFrozen: isFrozen(),
      dusk: st.dusk,
      time: st.time,
      geometries: st.geoCount,
      materials: st.matCount,
      disposed: st.disposed
    };
  }

  function dispose() {
    if (st.scene && st.group && st.scene.remove) st.scene.remove(st.group);
    if (st.birdGeo && st.birdGeo.dispose) st.birdGeo.dispose();
    if (st.birdMat && st.birdMat.dispose) st.birdMat.dispose();
    if (st.festoonGeo && st.festoonGeo.dispose) st.festoonGeo.dispose();
    if (st.festoonMat && st.festoonMat.dispose) st.festoonMat.dispose();

    st.mounted = false;
    st.disposed = true;
    st.scene = null;
    st.group = null;
    st.birdMesh = null;
    st.birdGeo = null;
    st.birdMat = null;
    st.festoonMesh = null;
    st.festoonGeo = null;
    st.festoonMat = null;
    st.geoCount = 0;
    st.matCount = 0;
    st.bulbsCount = 0;
    st.activeBirds = 0;
    st.birds.length = 0;
    st.perches.length = 0;
    st.bulbBaseX = null;
    st.bulbBaseY = null;
    st.bulbBaseZ = null;
    st.bulbNormX = null;
    st.bulbNormZ = null;
    st.bulbU = null;
    st.bulbPhase = null;
    st.bulbSpan = null;
    st.mat = null;
    st.col = null;
    st.lastDuskApplied = -1;
    st.birdsDirty = true;
    st.bulbsDirty = true;
  }

  SD.TownLife = {
    mount,
    addPerch,
    setDusk,
    setQuality,
    setReduceMotion,
    setCalm,
    update,
    stats,
    dispose,
    lampWarmth,
    festoonSway,
    flagSway
  };
})(typeof window !== "undefined" ? window : globalThis);
