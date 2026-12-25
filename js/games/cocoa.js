/* Mini-game: Hot Cocoa Stand.  Spec: DESIGN.md "Game 5: Hot Cocoa Stand" and DESIGN_v2 "Game 5".
   Question pattern: ORDERS. A shift of 8 customers (including 1-2 VIP customers wearing golden crown/scarf/star glasses).
   Each walks up with an order bubble (read aloud); the order is a question.
   - Pick the mug: answers hang on tags under mugs on the counter; tap the right one (every skill, always for ELA).
   - Build it: when the right answer is a whole number 1-20, tap marshmallows into the big cup, then "Serve".
   Right: the kid garnishes the mug with Whipped Cream + a Candy Cane (steam puff + pour), slides it over, the customer
   drinks, hops (hearts; the line claps) and drops the tip into the jar (the same for every right order).
   Wrong: "Hmm, I ordered ___", resets streak, the right mug glows, the customer still gets plain cocoa smiling (no tip).
   Performance: all static scenery is merged into ONE vertex-colored mesh; answer tags share one canvas atlas;
   marshmallows are one InstancedMesh per cup; Whipped Cream + Candy Cane toppers share cached merged geometry (0-2 calls);
   steam, hearts and string lights are Points; the warm light pools are one mesh; pines are S.forest.
   Busiest moment: <85 draw calls (well under 95 Chromebook budget). Customers come from a pool of 4 SD.Kid instances
   (HAIR_OK skips oversized styles like afro/puffs/fade; "bob" is safe). No allocations per frame.
   Test hook (harmless when unset): window.SD_COCOA_TEST = { time, vip, auto } -> writes .state, exposes .where/.answer. */
(function (SD) {
  "use strict";
  const SHIFT = 8, TIP = 2, MAX_BUILD = 20;
  const MUG_COLORS = [0xd93a48, 0x3f8fe0, 0xf2b21b, 0x3fa56b, 0x9b5fd0, 0xff7f3f];
  const NAMES = ["Maya", "Leo", "Ava", "Sam", "Zoe", "Max", "Lily", "Noah", "Ella", "Omar", "Ruby", "Finn", "Nia", "Jack", "Ivy", "Theo", "Rosa", "Ben", "Kai", "Mila"];
  const THANKS_LINES = [
    "Yum! This is the best cocoa ever!",
    "Mmm, so warm and chocolaty! Thank you!",
    "Woohoo! Marshmallows and whipped cream, my favorite!",
    "Delicious! You make amazing hot cocoa!",
    "Thank you so much! That hit the spot!",
    "So cozy and sweet! Best cocoa stand in town!",
    "Ooh, yummy! Thanks a bunch!",
    "Best winter treat ever! Thank you!",
    "Mmm! Warm, creamy, and perfect!",
    "Yay! Thank you for the awesome cocoa!",
    "Scrumptious! You’re a cocoa superstar!",
    "Ooh, this tastes like a snow day hug! Thanks!"
  ];
  // layout (world units; the counter runs along x, customers stand at its right end)
  const COUNTER_Y = 1.08, MUG_Z = 0.12, TAG_Z = 0.565, TAG_Y = 0.47, TAG_W = 1.12, TAG_H = 0.8;
  const SLOT_CX = -0.45, SLOT_GAP = 1.28, SERVE_X = 1.95, CUP_X = 1.2, BOWL_X = -1.45;   // cup right of the kid: its count bubble never covers the kid
  const KID_Z = -0.98, KID_Y = 0.36, KID_X = -0.2, KID_FACE = 0.12;   // the player stands in the middle behind the counter, facing the camera
  const SPOT = { counter: [3.55, 0.95], queue: [4.75, 1.3], queue2: [5.85, 1.95], spawn: [12, 7.5], exit1: [3.95, -1.6], exit2: [2.3, -3.2] };   // exit2 is hidden behind the back wall
  const FACE_COUNTER = -1.15, FACE_QUEUE = -0.75;
  const CAM_POS = [1.0, 4.3, 11.2], CAM_LOOK = [0.95, 2.62, 0];   // a little right of the stand: room for a line of two
  const JAR = [2.62, 0.34], LANTERN_Y = 2.95;   // tip jar on the counter [x, z]; lanterns hang on the front posts
  const MENU = [-4.05, 1.55, 0.38], SNOWMAN = [-5.6, -2.9];   // A-frame menu [x, z, turn], snowman [x, z] (left of the menu, not behind it)
  // build mode: a ten-frame tray hangs on the counter front (where the answer tags hang in pick mode), two ten-frames of
  // 2 rows x 5, so 18 reads as "a full ten + 8" (R5 #2: a heap of 16 in the cup looked like 5)
  const TRAY = { x: 0.05, y: 0.44, z: 0.585, w: 2.9, h: 0.725, m: 0.08, gap: 0.16 }, TRAY_CELL = (TRAY.w - 2 * TRAY.m - TRAY.gap) / 10;
  const LINGER = [[5.5, 2.75, -0.55], [4.1, 2.35, -0.35]];   // the last two customers stay in the yard and clap at closing [x, z, face]
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) * (2 - 2 * k) / 2);

  /* ---------- merged static geometry (one draw call for the whole stand + backdrop) ---------- */
  function merger(THREE) {
    const pos = [], nor = [], col = [];
    const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
    const M = (x, y, z, rx, ry, rz, sx, sy, sz) => {
      const s = sx == null ? 1 : sx;
      return new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
        new THREE.Vector3(s, sy == null ? s : sy, sz == null ? s : sz));
    };
    return {
      M,
      /** geo is consumed (disposed). ao=false skips the cheap "darker near the ground" vertex shading. */
      add(geo, color, m, base, ao) {
        const g = geo.index ? geo.toNonIndexed() : geo;
        const mm = base ? base.clone().multiply(m) : m;
        nm.getNormalMatrix(mm); c.setHex(color);
        const P = g.attributes.position, N = g.attributes.normal;
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(mm); pos.push(v.x, v.y, v.z);
          const f = ao === false ? 1 : 0.8 + 0.2 * Math.min(1, Math.max(0, v.y / 0.55));
          col.push(c.r * f, c.g * f, c.b * f);
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
        }
        if (g !== geo) g.dispose();
        geo.dispose();
      },
      build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.computeBoundingSphere(); return g;
      }
    };
  }

  function buildStatic(ctx, vmat, kitOn) {
    const THREE = ctx.THREE, U = ctx.U, C = ctx.Scenery.C;
    const B = merger(THREE), M = B.M;
    const SSEG = kitOn ? 7 : 12, SRNG = kitOn ? 5 : 8, CSEG = kitOn ? 8 : 16, DSEG = kitOn ? 10 : 20;
    const box = (w, h, d, col, x, y, z, rx, ry, rz, base) => B.add(new THREE.BoxGeometry(w, h, d), col, M(x, y, z, rx, ry, rz), base);
    const cyl = (rt, rb, h, seg, col, x, y, z, rx, ry, rz, base) => B.add(new THREE.CylinderGeometry(rt, rb, h, kitOn ? Math.min(seg, CSEG) : seg), col, M(x, y, z, rx, ry, rz), base);
    const blob = (r, col, x, y, z, sx, sy, sz, base) => B.add(new THREE.SphereGeometry(r, SSEG, SRNG), col, M(x, y, z, 0, 0, 0, sx, sy, sz), base);
    const disc = (r, col, x, z, sx, sz) => B.add(new THREE.CircleGeometry(r, DSEG), col, M(x, 0.012, z, -Math.PI / 2, 0, 0, sx, sz, 1), null, false);
    const W = { light: 0xe9b77f, mid: 0xc98a55, dark: 0x8a5a35, top: 0xf3dcb6, cream: 0xfff3e0, red: 0xd93a48, white: 0xfff8f0 };

    if (kitOn) {
      // Lean merged snowy floor + distant misty alpine mountains + flanking split-rail fences + light cord + jar rim
      // Keeps ?kit=1 Cocoa Stand well under <= 20 draw calls & < 40,000 tris with crisp Storybook Clay silhouettes
      B.add(new THREE.CircleGeometry(82, 24), C.snow, M(0, 0, 0, -Math.PI / 2, 0, 0), null, false);
      const peaks = [
        [-48, -56, 26, 22], [-22, -62, 30, 27], [6, -64, 32, 29], [34, -58, 28, 24], [58, -50, 24, 20],
        [-35, -52, 18, 15], [-8, -54, 20, 17], [20, -53, 22, 18], [46, -48, 18, 14]
      ];
      peaks.forEach(([px, pz, pr, ph], idx) => {
        B.add(new THREE.ConeGeometry(pr, ph, 7), idx < 5 ? 0x9ab4de : 0xb4c8e8, M(px, ph * 0.48 - 1.2, pz, 0, idx * 0.7, 0), null, false);
        B.add(new THREE.ConeGeometry(pr * 0.44, ph * 0.42, 7), 0xeef5ff, M(px, ph * 0.78 - 1.2, pz, 0, idx * 0.7, 0), null, false);
      });
      [[-8.4, -4.1, 6.2, 0.08], [8.7, -3.6, 7.5, -0.1]].forEach(([fx, fz, len, fry]) => {
        const fb = M(fx, 0, fz, 0, fry, 0), posts = Math.max(3, Math.round(len / 2.2) + 1);
        for (let i = 0; i < posts; i++) {
          const px = -len / 2 + (i / (posts - 1)) * len;
          box(0.14, 1.05, 0.14, W.dark, px, 0.52, 0, 0, 0, 0, fb);
        }
        box(len, 0.10, 0.08, W.mid, 0, 0.78, 0, 0, 0, 0, fb);
        box(len, 0.10, 0.08, W.mid, 0, 0.42, 0, 0, 0, 0, fb);
      });
      // String-light swag wire + tip jar rim folded into static mesh (saves 2 draw calls)
      const swagY0 = (x) => { const seg = (x + 3.1) / 2.07, f = seg - Math.floor(seg); return 3.68 - Math.sin(f * Math.PI) * 0.14; };
      for (let i = 0; i < 18; i++) {
        const xa = -3.1 + (i / 18) * 6.2, xb = -3.1 + ((i + 1) / 18) * 6.2;
        const ya = swagY0(xa), yb = swagY0(xb), dx = xb - xa, dy = yb - ya;
        box(Math.hypot(dx, dy) + 0.01, 0.025, 0.025, 0x2a3550, (xa + xb) / 2, (ya + yb) / 2, 1.33, 0, 0, Math.atan2(dy, dx));
      }
      B.add(new THREE.TorusGeometry(0.25, 0.028, 5, 12), 0xfffaf3, M(JAR[0], COUNTER_Y + 0.59, JAR[1], Math.PI / 2), null, false);
      B.add(new THREE.CylinderGeometry(0.245, 0.245, 0.55, 12), 0xb8dcf5, M(JAR[0], COUNTER_Y + 0.305, JAR[1]), null, false);
    }

    // shovelled path to the counter: packed blue-grey snow with banks thrown up on both sides (R5 #6: the stand floated on
    // white). The ground + mountains are the shared S.ground / S.mountains, added beside this mesh.
    const PATH = 0xb4c6e3, P0 = SPOT.counter, P1 = [SPOT.spawn[0] - 2, SPOT.spawn[1] - 1];
    const pdx = P1[0] - P0[0], pdz = P1[1] - P0[1], plen = Math.hypot(pdx, pdz), pux = pdx / plen, puz = pdz / plen, pry = -Math.atan2(pdz, pdx);
    const pathSteps = kitOn ? 5 : 8;
    for (let i = 0; i <= pathSteps; i++) { const k = i / pathSteps; disc(0.9, PATH, U.lerp(P0[0], P1[0], k), U.lerp(P0[1], P1[1], k), 1.2, 0.85); }
    for (let i = 0; i < (kitOn ? 5 : 7); i++) {
      const k = (i + 0.6) / (kitOn ? 5.2 : 7.2), cx = U.lerp(P0[0], P1[0], k), cz = U.lerp(P0[1], P1[1], k);
      [-1, 1].forEach((s) => B.add(new THREE.SphereGeometry(1, kitOn ? 6 : 10, kitOn ? 3 : 4, 0, Math.PI * 2, 0, Math.PI / 2), C.snow, M(cx - puz * s * 1.2, 0, cz + pux * s * 1.2, 0, pry + (i % 2) * 0.15, 0, 0.62, 0.2 + (i % 3) * 0.04, 0.3), null, false));
    }
    disc(1.4, PATH, 0.2, 1.75, 3.3, 0.75);
    // snowbanks (the pines are the shared S.forest, added beside this mesh)
    [[-6.5, -3.5, 2.2, 0.7, 1.3], [7.8, -5.5, 2.6, 0.8, 1.4], [-4.5, -6.5, 1.6, 0.5, 1], [9.5, 1.5, 1.8, 0.55, 1.1], [-8, 1.5, 1.4, 0.5, 1]].forEach(([x, z, w, h, d]) =>
      B.add(new THREE.SphereGeometry(1, kitOn ? 8 : 14, kitOn ? 4 : 6, 0, Math.PI * 2, 0, Math.PI / 2), C.snow, M(x, 0, z, 0, 0, 0, w, h, d), null, false));

    // platform the kid stands on, back wall with shelves
    box(5.9, KID_Y, 1.35, W.dark, -0.2, KID_Y / 2, -1.2);
    box(6.3, 3.95, 0.14, W.mid, -0.05, 1.97, -1.93);
    for (let y = 0.45; y < 3.9; y += 0.42) box(6.3, 0.035, 0.02, W.dark, -0.05, y, -1.85);
    box(2.3, 0.08, 0.36, W.dark, 1.35, 2.35, -1.72);
    [[0.45, 0xd93a48], [0.85, 0x3f8fe0], [1.25, 0xf2b21b], [1.65, 0x3fa56b]].forEach(([x, c]) => { cyl(0.13, 0.11, 0.24, 10, c, x, 2.51, -1.7); cyl(0.115, 0.115, 0.01, 10, 0x6b3a22, x, 2.635, -1.7); });
    [2.1, 2.45].forEach((x, i) => { cyl(0.16, 0.16, 0.36, 10, 0xe6f4ff, x, 2.57, -1.7); cyl(0.17, 0.17, 0.06, 10, i ? W.red : 0x3f8fe0, x, 2.78, -1.7); for (let k = 0; k < 3; k++) box(0.09, 0.08, 0.09, 0xffffff, x - 0.07 + k * 0.07, 2.45 + k * 0.08, -1.62, 0, k, 0); });
    box(1.4, 0.08, 0.36, W.dark, -0.6, 2.75, -1.72);
    cyl(0.18, 0.18, 0.42, 10, 0x8a4b2a, -0.95, 3.0, -1.7); cyl(0.19, 0.19, 0.06, 10, W.white, -0.95, 3.23, -1.7);
    box(0.5, 0.36, 0.04, 0xfff8e8, -0.35, 3.0, -1.82, 0, 0, 0.05);   // little framed "menu" note
    // stove + cocoa pot
    box(0.95, 1.12, 0.62, 0x3d4352, -2.5, 0.56, -1.5);
    box(1.02, 0.06, 0.68, 0x2b2f3a, -2.5, 1.15, -1.5);
    cyl(0.36, 0.32, 0.46, 16, 0xc8463d, -2.5, 1.41, -1.5);
    B.add(new THREE.TorusGeometry(0.36, 0.035, 6, 18), 0xf3dcd8, M(-2.5, 1.64, -1.5, Math.PI / 2));
    B.add(new THREE.CircleGeometry(0.34, 16), 0x6b3a22, M(-2.5, 1.62, -1.5, -Math.PI / 2));
    [-1, 1].forEach((s) => box(0.14, 0.06, 0.1, 0x2b2f3a, -2.5 + s * 0.42, 1.55, -1.5));
    cyl(0.025, 0.025, 0.8, 5, W.dark, -2.35, 1.85, -1.5, 0, 0, -0.45);
    // counter: cream body, plank front, red band, light wood top
    box(5.9, 0.96, 1.0, W.cream, -0.05, 0.48, 0);
    for (let i = 0; i < 14; i++) box(0.4, 0.74, 0.04, i % 2 ? W.light : 0xdba46d, -2.95 + 0.21 + i * 0.4214, 0.44, 0.52);
    box(5.98, 0.15, 0.07, W.red, -0.05, 0.88, 0.53);
    box(5.98, 0.12, 0.07, W.dark, -0.05, 0.06, 0.53);
    box(6.2, 0.12, 1.3, W.top, -0.05, COUNTER_Y - 0.06, 0.08);
    [[-2.9, 0.62], [-2.9, -0.45], [2.8, -0.45]].forEach(([x, z]) => blob(0.2, C.snow, x, COUNTER_Y + 0.02, z, 1.4, 0.45, 1));   // none at the front right: the tip jar stands there
    // candy-cane front posts, plain back posts
    [-3.1, 3.0].forEach((x) => {
      for (let k = 0; k < 9; k++) cyl(0.085, 0.085, 0.4, 10, k % 2 ? W.white : W.red, x, 0.2 + k * 0.4, 0.62);
      blob(0.12, 0xf2b21b, x, 3.65, 0.62, 1, 1, 1);
      cyl(0.085, 0.085, 4.25, 8, W.dark, x, 2.12, -1.9);
    });
    // lanterns on little arms on the front posts (their warm halos are in the glow mesh)
    [[-3.1, 1], [3.0, -1]].forEach(([x, d]) => {
      box(0.5, 0.05, 0.05, W.dark, x + d * 0.22, LANTERN_Y + 0.42, 0.66);
      const lx = x + d * 0.42;
      cyl(0.012, 0.012, 0.12, 4, 0x2b2f3a, lx, LANTERN_Y + 0.34, 0.66);
      B.add(new THREE.ConeGeometry(0.17, 0.12, 4), 0x2b2f3a, M(lx, LANTERN_Y + 0.24, 0.66, 0, Math.PI / 4, 0), null, false);
      B.add(new THREE.BoxGeometry(0.19, 0.3, 0.19), 0xffe9a8, M(lx, LANTERN_Y + 0.03, 0.66), null, false);
      box(0.25, 0.04, 0.25, 0x2b2f3a, lx, LANTERN_Y - 0.14, 0.66);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => B.add(new THREE.BoxGeometry(0.025, 0.32, 0.025), 0x2b2f3a, M(lx + a * 0.1, LANTERN_Y + 0.03, 0.66 + b * 0.1), null, false));
    });
    // green garland with red berries along the top of the red counter band (clear of the answer tags)
    for (let i = 0; i < 30; i++) { const k = i / 29, x = -2.9 + k * 5.7, y = 0.965 - Math.abs(Math.sin(k * Math.PI * 4)) * 0.07; B.add(new THREE.IcosahedronGeometry(0.075, 0), i % 2 ? 0x2f8a57 : 0x3fa56b, M(x, y, 0.58, i, i * 2, 0, 1.5, 0.85, 0.8), null, false); if (i % 4 === 2) B.add(new THREE.IcosahedronGeometry(0.04, 0), W.red, M(x, y - 0.02, 0.64), null, false); }
    // counter dressing: tip jar coaster + lid ring, a plate of cookies, a little bell
    cyl(0.3, 0.32, 0.03, 16, W.dark, JAR[0], COUNTER_Y + 0.015, JAR[1]);
    cyl(0.3, 0.32, 0.03, 16, 0xfff8f0, -2.62, COUNTER_Y + 0.015, 0.32);
    [[-2.7, 0.3, 0], [-2.54, 0.36, 1], [-2.62, 0.3, 2]].forEach(([x, z, k]) => { cyl(0.11, 0.11, 0.035, 10, 0xc98a55, x, COUNTER_Y + 0.05 + (k === 2 ? 0.035 : 0), z, 0, k, 0); [[0.04, 0.03], [-0.04, 0.02], [0, -0.05]].forEach(([a, b]) => blob(0.02, 0x5a3320, x + a, COUNTER_Y + 0.07 + (k === 2 ? 0.035 : 0), z + b, 1, 0.6, 1)); });
    // striped awning, scalloped valance, snow on the back ridge
    const tilt = 0.158;
    for (let i = 0; i < 8; i++) box(0.825, 0.07, 3.3, i % 2 ? W.white : W.red, -3.35 + 0.4125 + i * 0.825, 3.86, -0.4, tilt);
    box(6.7, 0.22, 0.07, W.red, -0.05, 3.58, 1.24);
    for (let i = 0; i < 16; i++) B.add(new THREE.CircleGeometry(0.206, 10, 0, Math.PI), i % 2 ? W.red : W.white, M(-3.35 + 0.206 + i * 0.4125, 3.48, 1.28, 0, 0, Math.PI));
    for (let i = 0; i < 6; i++) blob(0.4, C.snow, -2.9 + i * 1.15, 4.15, -1.75, 1.3, 0.35, 0.9);
    [-0.9, 0.8].forEach((x) => box(0.08, 0.6, 0.08, W.dark, x, 4.18, -0.74));        // sign stands (well behind the sign plane: no z-fighting)
    // A-frame chalkboard menu (the chalk face is its own textured mesh)
    const mb = M(MENU[0], 0, MENU[1], 0, MENU[2], 0);
    [-0.74, 0.74].forEach((x) => { box(0.09, 2.15, 0.09, W.dark, x, 1.02, 0.02, -0.17, 0, 0, mb); box(0.08, 2.0, 0.08, W.dark, x, 0.96, -0.42, 0.26, 0, 0, mb); });
    box(1.6, 1.86, 0.07, W.dark, 0, 1.28, 0.06, -0.17, 0, 0, mb);
    blob(0.18, C.snow, -0.45, 2.22, 0.2, 2.4, 0.5, 0.8, mb);
    // queue line: brass posts and a red rope
    const qp = [[4.55, 0.0], [6.1, 0.75], [7.6, 1.6]];   // behind the waiting kid on screen (no post through them)
    qp.forEach(([x, z]) => { cyl(0.05, 0.05, 0.95, 8, 0xd9a93a, x, 0.48, z); cyl(0.2, 0.22, 0.06, 12, 0x8a6a2a, x, 0.03, z); blob(0.08, 0xf2c94c, x, 0.98, z, 1, 1, 1); });
    for (let i = 0; i < qp.length - 1; i++) {
      const a = qp[i], b = qp[i + 1];
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(a[0], 0.9, a[1]), new THREE.Vector3((a[0] + b[0]) / 2, 0.62, (a[1] + b[1]) / 2), new THREE.Vector3(b[0], 0.9, b[1])]);
      B.add(new THREE.TubeGeometry(curve, 10, 0.035, 5), 0xc23040, M(0, 0, 0));
    }
    // a little snowman friend
    const sm = M(SNOWMAN[0], 0, SNOWMAN[1], 0, 0.5, 0);
    blob(0.6, C.snow, 0, 0.55, 0, 1, 0.95, 1, sm); blob(0.43, C.snow, 0, 1.38, 0, 1, 1, 1, sm); blob(0.3, C.snow, 0, 1.98, 0, 1, 1, 1, sm);
    B.add(new THREE.ConeGeometry(0.06, 0.32, 8), 0xff8a2a, M(0, 1.98, 0.42, Math.PI / 2), sm);
    [-0.11, 0.11].forEach((x) => blob(0.04, 0x1d2b4f, x, 2.07, 0.27, 1, 1, 1, sm));
    cyl(0.33, 0.33, 0.05, 12, 0x1d2b4f, 0, 2.22, 0, 0, 0, 0, sm); cyl(0.2, 0.22, 0.32, 12, 0x1d2b4f, 0, 2.4, 0, 0, 0, 0, sm);
    B.add(new THREE.TorusGeometry(0.3, 0.07, 6, 14), W.red, M(0, 1.72, 0, Math.PI / 2), sm);
    return new THREE.Mesh(B.build(), vmat);
  }

  /* ---------- mugs, cups, bowl (merged per object, geometry cached by color) ---------- */
  function mugGeo(ctx, color) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.mug3." + color, () => {
      const B = merger(THREE), M = B.M, light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
      B.add(new THREE.CylinderGeometry(0.26, 0.22, 0.48, 16), color, M(0, 0.24, 0), null, false);
      B.add(new THREE.CylinderGeometry(0.265, 0.255, 0.09, 16), 0xffffff, M(0, 0.28, 0), null, false);
      B.add(new THREE.TorusGeometry(0.245, 0.032, 6, 16), light, M(0, 0.48, 0, Math.PI / 2), null, false);
      B.add(new THREE.CircleGeometry(0.225, 16), 0x4d2514, M(0, 0.485, 0, -Math.PI / 2), null, false);
      B.add(new THREE.TorusGeometry(0.12, 0.042, 6, 12, Math.PI), color, M(0.24, 0.25, 0, 0, 0, -Math.PI / 2), null, false);
      return B.build();
    });
  }
  function cupGeo(ctx) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.bigcup", () => {
      const B = merger(THREE), M = B.M;
      B.add(new THREE.CylinderGeometry(0.44, 0.34, 0.66, 20), 0xfff6ea, M(0, 0.33, 0), null, false);
      B.add(new THREE.CylinderGeometry(0.4, 0.385, 0.13, 20), 0xd93a48, M(0, 0.3, 0), null, false);
      B.add(new THREE.CylinderGeometry(0.405, 0.4, 0.035, 20), 0xffffff, M(0, 0.39, 0), null, false);
      B.add(new THREE.TorusGeometry(0.425, 0.04, 6, 22), 0xffffff, M(0, 0.66, 0, Math.PI / 2), null, false);
      B.add(new THREE.CircleGeometry(0.405, 20), 0x6b3a22, M(0, 0.665, 0, -Math.PI / 2), null, false);
      B.add(new THREE.TorusGeometry(0.17, 0.055, 6, 12, Math.PI), 0xfff6ea, M(0.42, 0.36, 0, 0, 0, -Math.PI / 2), null, false);
      return B.build();
    });
  }
  function bowlGeo(ctx) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.bowl", () => {
      const B = merger(THREE), M = B.M;
      B.add(new THREE.SphereGeometry(0.42, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x3f8fe0, M(0, 0.36, 0, 0, 0, 0, 1, 0.85, 1), null, false);
      B.add(new THREE.TorusGeometry(0.42, 0.035, 6, 20), 0xffffff, M(0, 0.36, 0, Math.PI / 2), null, false);
      B.add(new THREE.SphereGeometry(0.4, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xfff4ee, M(0, 0.33, 0, 0, 0, 0, 1, 0.35, 1), null, false);
      for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.08 + (i % 3) * 0.1; B.add(new THREE.BoxGeometry(0.12, 0.1, 0.12), i % 4 ? 0xffffff : 0xffdbe6, M(Math.cos(a) * r, 0.44 + (2 - (i % 3)) * 0.03, Math.sin(a) * r, 0.3, a, 0.2), null, false); }
      return B.build();
    });
  }
  /** Add a striped red-and-white peppermint candy cane into a merger builder. */
  function addCandyCane(THREE, B, M, x, y, z, rx, ry, rz, scale) {
    const base = M(x, y, z, rx, ry, rz, scale, scale, scale);
    const pts = [];
    for (let i = 0; i <= 4; i++) pts.push(new THREE.Vector3(0, i * 0.06, 0));
    const R = 0.068;
    for (let i = 1; i <= 6; i++) {
      const a = Math.PI - (i / 6) * Math.PI;
      pts.push(new THREE.Vector3(R + Math.cos(a) * R, 0.24 + Math.sin(a) * R, 0));
    }
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), mid = new THREE.Vector3();
    const q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), segM = new THREE.Matrix4();
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], col = i % 2 ? 0xfff8f0 : 0xd93a48;
      dir.subVectors(b, a);
      const len = dir.length();
      dir.normalize();
      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(up, dir);
      segM.compose(mid, q, s1);
      B.add(new THREE.CylinderGeometry(0.025, 0.025, len * 1.06, 8), col, segM, base, false);
      if (i >= 4) B.add(new THREE.SphereGeometry(0.0255, 6, 5), col, M(b.x, b.y, b.z), base, false);
    }
  }
  /** Add a 3-tier whipped cream swirl with creamy highlight shading and festive sprinkles. */
  function addWhipSwirl(THREE, B, M, cx, cy, cz, scale) {
    const base = M(cx, cy, cz, 0, 0, 0, scale, scale, scale);
    B.add(new THREE.TorusGeometry(0.135, 0.066, 7, 14), 0xe9dac7, M(0, 0.032, 0, Math.PI / 2), base, false);
    B.add(new THREE.TorusGeometry(0.092, 0.054, 7, 14), 0xfff3e4, M(0.008, 0.092, 0.006, Math.PI / 2 + 0.08), base, false);
    B.add(new THREE.SphereGeometry(0.068, 10, 7), 0xfffcf6, M(0, 0.148, 0), base, false);
    B.add(new THREE.ConeGeometry(0.05, 0.105, 8), 0xffffff, M(0.008, 0.215, 0.008, 0, 0, -0.28), base, false);
    B.add(new THREE.SphereGeometry(0.024, 6, 5), 0xffffff, M(-0.038, 0.165, 0.042), base, false);   // creamy highlight dot
    const spCol = [0xd93a48, 0x3fa56b, 0xffcf4a];
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + 0.3, r = i % 2 ? 0.145 : 0.105, y = i % 2 ? 0.075 : 0.13;
      B.add(new THREE.BoxGeometry(0.022, 0.012, 0.044), spCol[i % 3], M(Math.cos(a) * r, y, Math.sin(a) * r, 0.35, a, 0.25), base, false);
    }
  }
  /** Merged whipped cream + candy cane topper for standard pick-mode mugs (1 draw call). */
  function pickTopGeo(ctx) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.picktop", () => {
      const B = merger(THREE), M = B.M;
      addWhipSwirl(THREE, B, M, 0, 0.485, 0, 1.05);
      addCandyCane(THREE, B, M, -0.14, 0.45, -0.05, -0.12, -0.35, 0.26, 0.92);
      return B.build();
    });
  }
  /** Merged whipped cream rosette + candy cane topper for big build-mode cups (clear of marshmallows, 1 draw call). */
  function cupTopGeo(ctx) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.cuptop", () => {
      const B = merger(THREE), M = B.M;
      addWhipSwirl(THREE, B, M, -0.23, 0.665, 0.21, 0.72);
      addCandyCane(THREE, B, M, -0.29, 0.61, -0.11, -0.1, -0.3, 0.28, 1.28);
      return B.build();
    });
  }
  /** Slender angled striped peppermint straw with a gentle top bend toward the customer's mouth (1 draw call). */
  function strawGeo(ctx) {
    const THREE = ctx.THREE;
    return ctx.E.geo("co.straw", () => {
      const B = merger(THREE), M = B.M;
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.012, 0.08, -0.012),
        new THREE.Vector3(0.024, 0.16, -0.024),
        new THREE.Vector3(0.036, 0.24, -0.036),
        new THREE.Vector3(0.044, 0.31, -0.05),
        new THREE.Vector3(0.04, 0.355, -0.085),
        new THREE.Vector3(0.032, 0.378, -0.13)
      ];
      const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), mid = new THREE.Vector3();
      const q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), segM = new THREE.Matrix4();
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], col = i % 2 ? 0xfff8f0 : 0xd93a48;
        dir.subVectors(b, a);
        const len = dir.length();
        dir.normalize();
        mid.addVectors(a, b).multiplyScalar(0.5);
        q.setFromUnitVectors(up, dir);
        segM.compose(mid, q, s1);
        B.add(new THREE.CylinderGeometry(0.017, 0.017, len * 1.08, 8), col, segM, null, false);
        if (i >= 3) B.add(new THREE.SphereGeometry(0.0175, 6, 5), col, M(b.x, b.y, b.z), null, false);
      }
      return B.build();
    });
  }
  /** 20 marshmallow spots heaped on top of the big cup, bottom layer first. */
  function mallowSpots() {
    const out = [], layers = [[0.24, 6, 0.7, 0], [0, 1, 0.7, 0], [0.16, 6, 0.8, 0.5], [0.09, 4, 0.89, 0.2], [0.05, 2, 0.97, 1.2], [0, 1, 1.04, 0]];
    layers.forEach(([r, n, y, off]) => { for (let i = 0; i < n; i++) { const a = off + i / n * Math.PI * 2; out.push([Math.cos(a) * r, y, Math.sin(a) * r, (i * 1.7) % 3]); } });
    return out.slice(0, MAX_BUILD);
  }

  /* ---------- canvas drawing ---------- */
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const FONT = "Sniglet, 'Comic Sans MS', 'Trebuchet MS', sans-serif";
  const READ = "SDDigits, Andika, 'Century Gothic', 'Trebuchet MS', Verdana, sans-serif";   // digits and answers: Sniglet's 5/S and I/0 look alike
  const GREEN = "#2f8a57";
  /** Round badge on a tag corner: a tick (right) or a cross (wrong). */
  function badge(g, x, y, ok) {
    g.beginPath(); g.arc(x, y, 32, 0, Math.PI * 2); g.fillStyle = "#ffffff"; g.fill();
    g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fillStyle = ok ? GREEN : "#d93a48"; g.fill();
    g.strokeStyle = "#ffffff"; g.lineWidth = 8; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath();
    if (ok) { g.moveTo(x - 12, y + 1); g.lineTo(x - 4, y + 10); g.lineTo(x + 13, y - 9); } else { g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); }
    g.stroke();
  }
  /** One answer tag in a 256x192 cell of the atlas. state: "" | "glow" (the right one: green glow + tick) | "dim" (wrong pick: cross) */
  function drawTag(g, x0, text, color, state, hex) {
    g.save(); g.translate(x0, 0);
    g.strokeStyle = "#5a3a22"; g.lineWidth = 5; g.beginPath(); g.moveTo(96, 0); g.lineTo(128, 26); g.lineTo(160, 0); g.stroke();
    const ok = state === "glow" || state === "right";
    if (ok) { g.shadowColor = GREEN; g.shadowBlur = 20; }
    rr(g, 12, 22, 232, 162, 30); g.fillStyle = ok ? GREEN : "#1d2b4f"; g.fill(); g.shadowBlur = 0;
    rr(g, 20, 30, 216, 146, 24); g.fillStyle = ok ? "#e4f8ec" : state === "dim" ? "#dfe5ee" : "#ffffff"; g.fill();
    g.save(); rr(g, 20, 30, 216, 146, 24); g.clip(); g.fillStyle = hex(color); g.fillRect(20, 30, 216, 22); g.restore();
    g.fillStyle = "#1d2b4f"; g.beginPath(); g.arc(128, 41, 6, 0, Math.PI * 2); g.fill();
    let fs = 100; const t = String(text);
    g.font = `700 ${fs}px ${READ}`;
    while (fs > 34 && g.measureText(t).width > 196) { fs -= 4; g.font = `700 ${fs}px ${READ}`; }
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = state === "dim" ? "#8794ad" : "#1d2b4f";
    g.fillText(t, 128, 116, 200);
    if (ok || state === "dim") badge(g, 220, 42, ok);
    g.restore();
  }
  function drawMenu(g, W, H, closed) {
    g.fillStyle = "#24392f"; g.fillRect(0, 0, W, H);
    if (closed) {
      g.textAlign = "center"; g.textBaseline = "middle";
      g.font = `800 50px ${FONT}`; g.fillStyle = "#fff3a0"; g.fillText("SOLD OUT!", W / 2, 70, W - 24);
      g.strokeStyle = "rgba(255,253,244,.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(50, 108); g.lineTo(W - 50, 108); g.stroke();
      g.font = `800 40px ${FONT}`; g.fillStyle = "#fffdf4"; g.fillText("Thank", W / 2, 158); g.fillText("you!", W / 2, 204);
      g.fillStyle = "#ff7f9a"; [[W / 2 - 62, 262, 20], [W / 2, 270, 26], [W / 2 + 62, 262, 20]].forEach(([x, y, r]) => heartPath(g, x, y, r));
      return;
    }
    const gr = g.createRadialGradient(W * 0.4, H * 0.3, 10, W / 2, H / 2, W); gr.addColorStop(0, "rgba(255,255,255,.08)"); gr.addColorStop(1, "rgba(0,0,0,.15)"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fffdf4";
    g.font = `800 58px ${FONT}`; g.fillText("MENU", W / 2, 50);
    g.strokeStyle = "rgba(255,253,244,.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(50, 86); g.lineTo(W - 50, 86); g.stroke();
    const rows = [["☕", "Cocoa", "#ffd7a8"], ["🍡", "Mallows", "#ffd0e0"], ["😊", "Smiles", "#c8f0d8"]];
    rows.forEach(([e, t, c], i) => {
      const y = 126 + i * 56;
      g.font = `40px 'Segoe UI Emoji','Noto Color Emoji','Apple Color Emoji',sans-serif`; g.fillText(e, 52, y);
      g.textAlign = "left"; g.fillStyle = c; g.font = `800 40px ${FONT}`; g.fillText(t, 84, y + 2, W - 100); g.textAlign = "center"; g.fillStyle = "#fffdf4";
    });
    g.font = `800 26px ${FONT}`; g.fillStyle = "#fff3a0"; g.fillText("Tips welcome!", W / 2, H - 34);
  }
  function heartPath(g, x, y, r) {
    g.beginPath(); g.moveTo(x, y + r * 0.9); g.bezierCurveTo(x - r * 1.9, y - r * 0.3, x - r * 0.8, y - r * 1.5, x, y - r * 0.5); g.bezierCurveTo(x + r * 0.8, y - r * 1.5, x + r * 1.9, y - r * 0.3, x, y + r * 0.9); g.closePath(); g.fill();
  }
  function softDot(E, w, inner, outer) {
    return E.canvasTex(w, w, (g) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, inner); r.addColorStop(0.35, inner); r.addColorStop(1, outer); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  }
  function wispTex(E) {
    return E.canvasTex(64, 64, (g) => {
      const r1 = g.createRadialGradient(32, 34, 2, 32, 32, 30);
      r1.addColorStop(0, "rgba(255,248,236,0.72)"); r1.addColorStop(0.42, "rgba(255,240,220,0.34)"); r1.addColorStop(1, "rgba(255,240,220,0)");
      g.fillStyle = r1; g.fillRect(0, 0, 64, 64);
      const r2 = g.createRadialGradient(23, 25, 1, 24, 26, 17);
      r2.addColorStop(0, "rgba(255,255,255,0.45)"); r2.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r2; g.fillRect(0, 0, 64, 64);
      const r3 = g.createRadialGradient(41, 22, 1, 40, 23, 15);
      r3.addColorStop(0, "rgba(255,246,232,0.38)"); r3.addColorStop(1, "rgba(255,246,232,0)");
      g.fillStyle = r3; g.fillRect(0, 0, 64, 64);
    });
  }
  function starHaloTex(E) {
    return E.canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 31);
      r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.28, "rgba(255,246,216,0.72)"); r.addColorStop(0.6, "rgba(255,232,175,0.22)"); r.addColorStop(1, "rgba(255,232,175,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      g.save(); g.translate(32, 32); g.fillStyle = "rgba(255,255,255,0.85)";
      for (let i = 0; i < 2; i++) {
        g.beginPath(); g.ellipse(0, 0, 24, 3.2, i * Math.PI / 2, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    });
  }
  // WebGL1 / Three.js r128 safe cocoa crema swirl + splash ripple shader (zero dFdx/dFdy/round/pow)
  const COCOA_SWIRL_VERT = [
    "attribute float aSplash;",
    "varying vec2 vUv;",
    "varying float vSplash;",
    "void main() {",
    "  vUv = uv;",
    "  vSplash = aSplash;",
    "  vec4 p = vec4(position, 1.0);",
    "  #ifdef USE_INSTANCING",
    "    p = instanceMatrix * p;",
    "  #endif",
    "  gl_Position = projectionMatrix * modelViewMatrix * p;",
    "}"
  ].join("\n");
  const COCOA_SWIRL_FRAG = [
    "uniform float uTime;",
    "uniform float uCalm;",
    "uniform float uLite;",
    "varying vec2 vUv;",
    "varying float vSplash;",
    "void main() {",
    "  vec2 q = vUv * 2.0 - 1.0;",
    "  float r = length(q);",
    "  float spd = mix(1.0, 0.14, uCalm);",
    "  float t = uTime * spd;",
    "  float ang = atan(q.y, q.x + 0.0001);",
    "  float sw1 = 0.5 + 0.5 * sin(r * 13.0 - ang * 2.0 - t * 1.15);",
    "  float sw2 = 0.5 + 0.5 * sin(r * 21.0 + ang * 3.0 + t * 0.7);",
    "  float swirl = mix(sw1 * 0.65 + sw2 * 0.35, sw1, uLite);",
    "  float edge = smoothstep(0.08, 0.92, r);",
    "  vec3 deep = vec3(0.24, 0.105, 0.048);",
    "  vec3 milk = vec3(0.49, 0.265, 0.14);",
    "  vec3 crema = vec3(0.76, 0.53, 0.35);",
    "  vec3 col = mix(deep, milk, swirl * (0.45 + 0.45 * (1.0 - edge * 0.5)));",
    "  float froth = smoothstep(0.74, 0.97, r) * (0.72 + 0.28 * sin(ang * 7.0 + t * 0.35));",
    "  col = mix(col, crema, froth * 0.52);",
    "  vec2 hPos = vec2(-0.24 + sin(t * 0.65) * 0.08, 0.22 + cos(t * 0.5) * 0.06);",
    "  float hd = length((q - hPos) * vec2(1.0, 1.35));",
    "  float sheen = (1.0 - smoothstep(0.0, 0.55, hd)) * 0.24;",
    "  float glint = (1.0 - smoothstep(0.0, 0.18, length(q - vec2(-0.28, 0.26)))) * 0.3;",
    "  col += vec3(1.0, 0.93, 0.82) * (sheen + glint * (0.85 + 0.15 * sin(t * 1.8)));",
    "  if (vSplash > 0.001 && vSplash < 1.0) {",
    "    float rp = vSplash * 0.98;",
    "    float d = r - rp;",
    "    float ring = exp(-d * d * 120.0) * (1.0 - vSplash);",
    "    float ring2 = exp(-(d + 0.14) * (d + 0.14) * 180.0) * (1.0 - vSplash) * 0.55;",
    "    float amp = mix(1.0, 0.35, uCalm);",
    "    col += vec3(0.98, 0.84, 0.66) * (ring + ring2) * 0.55 * amp;",
    "  }",
    "  gl_FragColor = vec4(col, 1.0);",
    "}"
  ].join("\n");

  /* ---------- HTML overlay (order bubble, marshmallow count, tap hint, flying coins) ---------- */
  const CSS = `
body.co-on #actions{width:max-content;max-width:calc(100vw - 24px)}
#coLayer{position:fixed;inset:0;z-index:20;pointer-events:none;overflow:hidden}
#coLayer .co-bub{position:absolute;left:0;top:0;width:max-content;max-width:min(470px,38vw);min-width:230px;padding:12px 18px 16px;background:#fff;border:4px solid var(--ink,#1d2b4f);border-radius:28px;box-shadow:0 6px 0 var(--ink,#1d2b4f);color:var(--ink,#1d2b4f);opacity:0;transition:opacity .2s;pointer-events:auto;will-change:transform}
#coLayer .co-bub.show{opacity:1}
#coLayer .co-bub::before,#coLayer .co-bub::after{content:"";position:absolute;left:34px;border-style:solid;border-color:transparent}
#coLayer .co-bub::before{bottom:-30px;border-width:30px 26px 0 0;border-top-color:var(--ink,#1d2b4f)}
#coLayer .co-bub::after{bottom:-21px;left:38px;border-width:23px 19px 0 0;border-top-color:#fff}
#coLayer .co-bub.tr::before{left:auto;right:34px;border-width:30px 0 0 26px}
#coLayer .co-bub.tr::after{left:auto;right:38px;border-width:23px 0 0 19px}
#coLayer .co-bub.oops,#coLayer .co-bub.oops::after{background:#fff6d6;border-top-color:#fff6d6}
#coLayer .co-bub.yum,#coLayer .co-bub.yum::after{background:#e4f8ec;border-top-color:#e4f8ec}
#coLayer .co-bub.oops{background:#fff6d6}#coLayer .co-bub.yum{background:#e4f8ec}
#coLayer .co-bub.vip{border-color:#c98a00;box-shadow:0 6px 0 #9a6600,0 0 24px rgba(255,207,74,.45);background:linear-gradient(180deg,#fffef4 0%,#fff4cf 100%)}
#coLayer .co-bub.vip::before{border-top-color:#c98a00}
#coLayer .co-bub.vip::after{border-top-color:#fff4cf}
#coLayer .co-bub.vip.yum{border-color:#2f8a57;box-shadow:0 6px 0 #2f8a57,0 0 22px rgba(255,207,74,.4);background:#e4f8ec}
#coLayer .co-bub.vip.yum::before{border-top-color:#2f8a57}
#coLayer .co-bub.vip.yum::after{border-top-color:#e4f8ec}
#coLayer .co-bub.vip.oops{background:#fff6d6;border-color:var(--ink,#1d2b4f);box-shadow:0 6px 0 var(--ink,#1d2b4f)}
#coLayer .co-bub.vip.oops::before{border-top-color:var(--ink,#1d2b4f)}
#coLayer .co-bub.vip.oops::after{border-top-color:#fff6d6}
#coLayer .co-vip-badge{display:inline-flex;align-items:center;gap:4px;margin-top:6px;padding:3px 11px;border-radius:999px;background:linear-gradient(180deg,#ffe46b,#ffbc2a);border:2.5px solid #8a5500;color:#4a2600;font-family:var(--display,sans-serif);font-weight:800;font-size:15px;line-height:1.2;box-shadow:0 2px 0 #8a5500}
#coLayer .co-streak-badge{display:inline-flex;align-items:center;gap:4px;margin-top:8px;padding:4px 12px;border-radius:999px;background:#fff1d6;border:2.5px solid #d96b1f;color:#8a3600;font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(15px,1.2vw,19px)}
#coLayer .co-who{display:flex;align-items:center;gap:10px;font-family:var(--read,sans-serif);font-weight:700;font-size:18px;color:var(--ink-2,#4a5b85)}
#coLayer .co-who b{font-family:var(--display,sans-serif);font-size:21px;color:var(--ink,#1d2b4f)}
#coLayer .co-spk{margin-left:auto;flex:none;width:50px;height:50px;border-radius:50%;border:3px solid var(--ink,#1d2b4f);background:var(--sun,#ffcf4a);box-shadow:0 3px 0 var(--ink,#1d2b4f);padding:0;display:grid;place-items:center;color:var(--ink,#1d2b4f);cursor:pointer}
#coLayer .co-spk svg{width:28px;height:28px;display:block}
#coLayer .co-spk:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#coLayer .co-say{margin-top:6px;font-family:var(--read,Andika,sans-serif);font-weight:700;font-size:clamp(26px,2.3vw,40px);line-height:1.15}
#coLayer .co-say b{color:var(--red,#d93a48)}
#coLayer .co-sub{margin-top:8px;font-family:var(--read,sans-serif);font-size:clamp(17px,1.25vw,21px);line-height:1.25;color:var(--ink-2,#4a5b85)}
#coLayer .co-body{margin-top:8px;font-family:var(--read,Andika,sans-serif);font-weight:700;font-size:clamp(22px,1.9vw,32px)}
#coLayer .co-body svg{max-height:150px;max-width:100%;height:auto}
#coLayer .co-body .big{font-size:1em}
#coLayer .co-mode{display:inline-block;margin-top:10px;padding:4px 14px;border-radius:999px;background:#ffe9f0;border:3px solid var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(17px,1.3vw,22px)}
#coLayer .co-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}
#coLayer .co-board-btn,#coLayer .co-tool-btn{pointer-events:auto;cursor:pointer;display:inline-flex;align-items:center;gap:5px;padding:6px 13px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:#eef6ff;color:var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(15px,1.15vw,18px);line-height:1.15;box-shadow:0 3px 0 var(--ink,#1d2b4f);transition:transform .1s}
#coLayer .co-board-btn{background:#fff4cc}
#coLayer .co-board-btn:active,#coLayer .co-tool-btn:active{transform:translateY(2px);box-shadow:0 1px 0 var(--ink,#1d2b4f)}
#coLayer .co-count{position:absolute;left:0;top:0;width:150px;height:112px;margin:-56px 0 0 -75px;border-radius:44px;background:#fff;border:5px solid var(--ink,#1d2b4f);box-shadow:0 6px 0 var(--ink,#1d2b4f);display:grid;place-items:center;align-content:center;font-family:var(--display,sans-serif);font-weight:800;color:var(--ink,#1d2b4f);opacity:0;transition:opacity .2s,background .2s}
#coLayer .co-count.show{opacity:1}
#coLayer .co-count .n{font-family:var(--read,Andika,sans-serif);font-weight:700;font-size:58px;line-height:.9;font-variant-numeric:tabular-nums}
#coLayer .co-count .l{font-size:16px;white-space:nowrap;font-family:var(--read,sans-serif);font-weight:700}
#coLayer .co-count.right{background:#e4f8ec;border-color:#2f8a57;box-shadow:0 6px 0 #2f8a57,0 0 22px rgba(47,138,87,.55)}
#coLayer .co-count.bump .n{animation:coBump .18s ease-out}
#coLayer .co-hint{position:absolute;left:0;top:0;padding:8px 18px;margin-left:-60px;border-radius:999px;background:var(--sun,#ffcf4a);border:4px solid var(--ink,#1d2b4f);box-shadow:0 4px 0 var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(20px,1.6vw,26px);opacity:0;transition:opacity .2s;white-space:nowrap}
#coLayer .co-hint.show{opacity:1;animation:coBob 1s ease-in-out infinite}
@keyframes coBump{0%{transform:scale(1.35)}100%{transform:scale(1)}}
@keyframes coBob{0%,100%{margin-top:0}50%{margin-top:-10px}}
.co-fly{position:fixed;left:0;top:0;z-index:26;font-size:46px;pointer-events:none;transition:transform .75s cubic-bezier(.45,-0.35,.6,1),opacity .2s .65s}
.co-pop{position:fixed;left:0;top:0;z-index:27;padding:5px 13px;border-radius:999px;background:#fff7d1;border:3px solid #9a6000;box-shadow:0 3px 0 #9a6000;font-family:var(--display,sans-serif);font-weight:800;font-size:21px;color:#5a3200;pointer-events:none;white-space:nowrap;transition:transform .9s ease-out,opacity .35s .55s}
.co-pop.vip{background:linear-gradient(180deg,#ffe87c,#ffc233);color:#4a2600}
@media (any-pointer:coarse){#coLayer .co-board-btn,#coLayer .co-tool-btn{min-height:44px}}
@media (max-height:480px),(max-width:520px){   /* a phone: a small bubble; on its side it stands to the right of the stand */
  #coLayer .co-bub{max-width:max(34vw,260px);min-width:0;padding:6px 12px 9px;border-radius:20px}
  #coLayer .co-who{font-size:14px;gap:6px}#coLayer .co-who b{font-size:17px}#coLayer .co-spk{width:44px;height:44px}
  #coLayer .co-say{margin-top:2px;font-size:19px}#coLayer .co-sub{margin-top:3px;font-size:15px}#coLayer .co-body{margin-top:3px;font-size:19px}#coLayer .co-body svg{max-height:56px}
  #coLayer .co-who span:not([aria-hidden]){display:none}#coLayer .co-board-btn{position:absolute;top:6px;right:64px}   /* the top bar counts the orders too */
  #coLayer .co-mode,#coLayer .co-tools{margin-top:4px}#coLayer .co-mode{font-size:14px;padding:2px 10px}
  #coLayer .co-count{width:104px;height:84px;margin:-42px 0 0 -52px;border-radius:30px}#coLayer .co-count .n{font-size:40px}#coLayer .co-count .l{font-size:13px}
}
@media (prefers-reduced-motion: reduce){.co-fly,.co-pop{transition:opacity .3s}#coLayer .co-hint.show{animation:none}#coLayer .co-count.bump .n{animation:none}}
`;
  function injectCss() {
    if (document.getElementById("coCss")) return;
    const s = document.createElement("style"); s.id = "coCss"; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ---------- the game ---------- */
  async function run(ctx) {
    const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid;
    const grade = ctx.grade || 3;
    const HOOK = window.SD_COCOA_TEST || null;
    const TS = HOOK && +HOOK.time > 0 ? +HOOK.time : 1;
    const kidSpeed0 = kid.speed;
    if (TS !== 1) kid.speed = kidSpeed0 * TS;
    const wait = (s) => ctx.wait(s / TS);
    const sfx = (n) => { try { (A.sfx[n] || A.sfx.tap)(); } catch (e) { /* audio is optional */ } };
    const say = (t, force) => { if (A.say && t) A.say(t, force); };
    const hang = () => new Promise(() => {});
    /** walkTo that never resolves after the game ends (the player's kid keeps updating in the hub). */
    const walk = (k, x, z) => k.walkTo(x, z).then(() => (ctx.alive ? undefined : hang()));

    const isCalm = () => !!(E.reduceMotion || (SD.save && SD.save.settings && SD.save.settings.calmMode));
    const isLite = () => !!E.lite;
    const kitOn = !!(SD.Kit && SD.Kit.enabled);
    const ownedRes = [], kitMats = [], timers = [];
    let customerPool = null;
    let kitTreesAlive = true;
    const kidShadow0 = kid && kid.shadow ? kid.shadow.visible : true;
    const own = (r) => { if (r) ownedRes.push(r); return r; };
    const later = (fn, ms) => { const id = setTimeout(() => { const k = timers.indexOf(id); if (k >= 0) timers.splice(k, 1); fn(); }, ms); timers.push(id); return id; };
    injectCss();
    const layer = document.createElement("div"); layer.id = "coLayer";
    layer.innerHTML = `<div class="co-bub"></div><div class="co-count"><span class="n">0</span><span class="l">🍡 mallows</span></div><div class="co-hint">👇 Tap!</div>`;
    document.body.appendChild(layer); document.body.classList.add("co-on");   // co-on: the 4 build buttons stay on one row
    const bubEl = layer.querySelector(".co-bub"), countEl = layer.querySelector(".co-count"), countN = countEl.querySelector(".n"), hintEl = layer.querySelector(".co-hint");
    const flyers = [];
    ctx.cocoa = {
      cleanup() {
        if (SD.CoopGames && typeof SD.CoopGames.unmount === "function") SD.CoopGames.unmount("cocoa");
        kitTreesAlive = false;
        layer.remove(); document.body.classList.remove("co-on");
        flyers.forEach((f) => f.remove()); flyers.length = 0;
        for (let i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers.length = 0;
        if (customerPool) for (let i = 0; i < customerPool.length; i++) {
          const c = customerPool[i];
          if (c.origMouth && c.kid && c.kid.look) { c.kid.look.mouth = c.origMouth; c.origMouth = null; }
          if (c.kid && c.kid.body) c.kid.body.scale.set(1, 1, 1);
          c.sipState = 0; c.sipT = 0;
        }
        for (let i = 0; i < ownedRes.length; i++) {
          const r = ownedRes[i];
          if (r && !(r.userData && r.userData.shared) && typeof r.dispose === "function") r.dispose();
        }
        ownedRes.length = 0;
        for (let i = 0; i < kitMats.length; i++) {
          if (SD.Kit && typeof SD.Kit.releaseMaterial === "function") SD.Kit.releaseMaterial(kitMats[i]);
        }
        kitMats.length = 0;
        if (A.hush) A.hush();
        if (SD.Whiteboard) { if (SD.Whiteboard.close) SD.Whiteboard.close(); if (SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null); }
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
        if (kid && kid.shadow) kid.shadow.visible = kidShadow0;
        kid.root.position.y = 0; kid.speed = kidSpeed0; if (kid.pose) kid.pose(null);
      }
    };
    if (SD.CoopGames && typeof SD.CoopGames.mount === "function") {
      SD.CoopGames.mount("cocoa", { reduceMotion: isCalm(), calm: !!(SD.save && SD.save.settings && SD.save.settings.calmMode) });
    }

    // materials: share E.mat when it is still plain Lambert (vertex colors / instancing), else our own Lambert
    let vmat = E.mat(0xffffff, { vertexColors: true });
    if (vmat.type !== "MeshLambertMaterial") vmat = own(new THREE.MeshLambertMaterial({ vertexColors: true }));
    let mallowMat = E.mat(0xfffaf3);
    if (mallowMat.type !== "MeshLambertMaterial") mallowMat = own(new THREE.MeshLambertMaterial({ color: 0xfffaf3 }));
    const ceramicMat = own(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 48, specular: 0xfff6ea }));
    const whipMat = own(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 56, specular: 0xfff8e8, emissive: 0x160f09 }));

    /* ----- world ----- */
    // the shared look (FX-LOOK); mountains hazed toward a cool blue so their shade reads against the pale sky (R5 #6)
    ctx.add(buildStatic(ctx, vmat, kitOn));
    if (!kitOn) {
      ctx.add(ctx.Scenery.ground(80));
      ctx.add(ctx.Scenery.mountains({ haze: 0xa8bfe6 }));
      // a dark tree line behind the stand and split-rail fences either side: the stand no longer floats on white (R5 #6)
      const row = [];
      for (let i = 0; i < 11; i++) { const x = -17 + i * 3.3 + Math.sin(i * 2.3) * 0.6; row.push([x, -8.2 - (i % 3) * 0.9 + Math.cos(i * 1.7) * 0.4, 1.65 + (i % 4) * 0.14]); }
      ctx.add(ctx.Scenery.forest(row));
      if (ctx.Scenery.fence) [[-8.4, -4.1, 6.2, 0.08], [8.7, -3.6, 7.5, -0.1]].forEach(([x, z, len, ry]) => { const f = ctx.Scenery.fence(len); f.position.set(x, 0, z); f.rotation.y = ry; ctx.add(f); });
      ctx.add(ctx.Scenery.forest([[-9, -6, 1.3, 0], [-12.5, -2, 1.1, 1], [-7.5, -11, 1.5, 2], [-15, -8, 1.3, 0], [9.5, -8.5, 1.4, 1], [14, -4.5, 1.2, 0], [6.5, -13, 1.6, 2], [17, -10, 1.3, 1], [-10, 4, 1.0, 2], [-18, 2, 1.4, 0]]));
      ctx.add(ctx.Scenery.shadows([[-0.05, -0.55, 3.5, 1.5], [MENU[0], MENU[1] - 0.2, 0.95, 0.5], [SNOWMAN[0], SNOWMAN[1], 0.7], [4.55, 0, 0.22], [6.1, 0.75, 0.22], [7.6, 1.6, 0.22]]));
    } else if (SD.Kit && typeof SD.Kit.asset === "function") {
      // ?kit=1: replace 21 high-poly procedural forest trees (72k tris / 4 draws) with ONE sculpted Pixar tree_pine InstancedMesh (LOD 1: ~7.7k tris / 1 draw!)
      const kitTreeSpots = [
        [-16.5, -8.2, 1.42], [-12.5, -9.2, 1.55], [-8.6, -8.6, 1.48], [-4.8, -9.4, 1.60], [-1.0, -8.8, 1.52],
        [2.8, -9.5, 1.58], [6.6, -8.6, 1.46], [10.4, -9.2, 1.55], [14.2, -8.4, 1.44],
        [-11.8, -3.2, 1.12], [-9.2, -5.8, 1.28], [13.5, -4.5, 1.22], [16.5, -9.6, 1.35], [-10.0, 3.8, 1.04]
      ];
      const readyP = (SD.KitBridge && SD.KitBridge.ensureReady) ? SD.KitBridge.ensureReady() : Promise.resolve(!!(SD.Kit.manifest && SD.Kit.palette));
      readyP.then((ok) => {
        if (!ok || !kitTreesAlive || !ctx.alive || !SD.Kit.manifest || !SD.Kit.manifest.assets || !SD.Kit.manifest.assets.tree_pine) return;
        return SD.Kit.asset("tree_pine").then((asset) => {
          if (!kitTreesAlive || !ctx.alive || !asset || !asset.lods || !asset.lods.length) return;
          const L = asset.lods[Math.min(1, asset.lods.length - 1)];
          const tMat = SD.Kit.material({}, false, false);
          if (!tMat) return;
          kitMats.push(tMat);
          const im = own(new THREE.InstancedMesh(L.geometry, tMat, kitTreeSpots.length));
          im.name = "sd_kit_cocoa_trees";
          const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), eu = new THREE.Euler(), v3 = new THREE.Vector3(), sc3 = new THREE.Vector3();
          const mLod = new THREE.Matrix4().compose(L.position, new THREE.Quaternion(), L.scale);
          for (let i = 0; i < kitTreeSpots.length; i++) {
            const tr = kitTreeSpots[i], sc = tr[2] * 1.05;
            m4.compose(v3.set(tr[0], 0, tr[1]), q4.setFromEuler(eu.set(0, (i * 2.4) % 6.283, 0)), sc3.set(sc, sc, sc));
            m4.multiply(mLod);
            im.setMatrixAt(i, m4);
          }
          im.instanceMatrix.needsUpdate = true;
          im.frustumCulled = false;
          ctx.add(im);
        });
      }).catch(() => {});
    }
    // warm light: soft pools on the back wall, the counter and the snow, halos round the lanterns (ONE mesh, one texture)
    // Under ?kit=1, ground shadows share this same soft-dot mesh (0 extra draw calls)
    let glowMat = null;
    {
      const P = [], UV = [], CL = [];
      const quad = (cx, cy, cz, w, h, flat, r, g, b) => {
        const a = flat ? [[-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1]] : [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
        [0, 1, 2, 0, 2, 3].forEach((i) => { P.push(cx + a[i][0] * w / 2, cy + a[i][1] * h / 2, cz + a[i][2] * h / 2); UV.push(uv[i][0], uv[i][1]); CL.push(r, g, b); });
      };
      if (kitOn) {
        [[-0.05, -0.55, 7.0, 3.0], [MENU[0], MENU[1] - 0.2, 1.9, 1.0], [SNOWMAN[0], SNOWMAN[1], 1.4, 1.4], [4.55, 0, 0.44, 0.44], [6.1, 0.75, 0.44, 0.44], [7.6, 1.6, 0.44, 0.44]].forEach(([sx, sz, sw, sh]) => {
          quad(sx, 0.022, sz, sw, sh, true, 0.36, 0.46, 0.66);
        });
      }
      quad(-0.3, 2.15, -1.84, 6.4, 4.2, false, 1, 0.86, 0.5);                // back wall, behind the kid
      quad(-0.05, COUNTER_Y + 0.006, 0.08, 6.6, 1.5, true, 1, 0.9, 0.6);       // counter top
      quad(0.4, 0.035, 2.5, 11, 5, true, 1, 0.8, 0.5);                         // snow in front of the stand
      [[-2.68, 1], [2.58, 1]].forEach(([x]) => quad(x, LANTERN_Y + 0.03, 0.8, 1.7, 1.7, false, 1, 0.88, 0.5));
      const gg = own(new THREE.BufferGeometry());
      gg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); gg.setAttribute("color", new THREE.Float32BufferAttribute(CL, 3));
      const glowTex = own(softDot(E, 128, "rgba(255,255,255,.5)", "rgba(255,255,255,0)"));
      glowMat = own(new THREE.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, fog: false }));
      const glow = new THREE.Mesh(gg, glowMat);
      glow.renderOrder = 1; ctx.add(glow);
    }
    let menu = null, menuTex = null;
    if (kitOn) {
      // Combine top "Hot Cocoa" sign + A-frame chalkboard menu into ONE atlas mesh (saves 1 draw call always)
      const signMenuDraw = (g, isClosed) => {
        g.clearRect(0, 0, 512, 512);
        // Top half (y 0..256): "Hot Cocoa" sign
        g.save();
        rr(g, 8, 8, 496, 240, 42); g.fillStyle = "#1d2b4f"; g.fill();
        rr(g, 18, 18, 476, 220, 34); g.fillStyle = "#ffe2b8"; g.fill();
        g.fillStyle = "#ffffff"; g.fillRect(18, 18, 476, 36);
        g.textAlign = "center"; g.textBaseline = "middle";
        g.font = "86px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif"; g.fillText("☕", 256, 108);
        g.font = `800 54px ${FONT}`; g.fillStyle = "#1d2b4f"; g.fillText("Hot Cocoa", 256, 188, 440);
        g.restore();
        // Bottom half (y 256..512): A-frame chalkboard menu (scaled 256x320 -> 256x256 in left half)
        g.save(); g.translate(0, 256); g.scale(1, 256 / 320);
        drawMenu(g, 256, 320, isClosed);
        g.restore();
        // Bottom-right (x 256..512, y 256..512): "TIPS" jar badge
        g.save(); g.translate(256, 256);
        rr(g, 16, 48, 224, 160, 28); g.fillStyle = "#1d2b4f"; g.fill();
        rr(g, 28, 60, 200, 136, 20); g.fillStyle = "#fff6d6"; g.fill();
        g.fillStyle = "#1d2b4f"; g.font = `800 68px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TIPS", 128, 132, 180);
        g.restore();
      };
      menuTex = own(E.canvasTex(512, 512, (g) => signMenuDraw(g, false)));
      menuTex.minFilter = THREE.LinearFilter;
      menuTex.sdDrawClosed = (c) => { signMenuDraw(menuTex.sdCanvas.getContext("2d"), c); menuTex.needsUpdate = true; };
      const smGeo = own(new THREE.BufferGeometry());
      const smPos = [], smUv = [];
      const pushQuad = (pts, u0, v0, u1, v1) => {
        const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
        [0, 1, 2, 0, 2, 3].forEach((k) => { smPos.push(pts[k][0], pts[k][1], pts[k][2]); smUv.push(uv[k][0], uv[k][1]); });
      };
      // Sign quad at (-0.05, 4.7, -0.58), size 2.4 x 1.5
      pushQuad([[-1.25, 3.95, -0.58], [1.15, 3.95, -0.58], [1.15, 5.45, -0.58], [-1.25, 5.45, -0.58]], 0, 0.5, 1, 1);
      // Menu quad transformed by MENU [x, z, ry] + local (0, 1.28, 0.1) rotX(-0.17), size 1.44 x 1.7
      const mqM = new THREE.Matrix4().compose(new THREE.Vector3(MENU[0], 0, MENU[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, MENU[2], 0)), new THREE.Vector3(1, 1, 1));
      const mqL = new THREE.Matrix4().compose(new THREE.Vector3(0, 1.28, 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.17, 0, 0)), new THREE.Vector3(1, 1, 1));
      mqM.multiply(mqL);
      const mv = [[-0.72, -0.85, 0], [0.72, -0.85, 0], [0.72, 0.85, 0], [-0.72, 0.85, 0]].map((p) => {
        const v3 = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(mqM);
        return [v3.x, v3.y, v3.z];
      });
      pushQuad(mv, 0, 0, 0.5, 0.5);
      // Tip jar "TIPS" front badge quad at (JAR[0], COUNTER_Y + 0.28, JAR[1] + 0.265)
      pushQuad([[JAR[0] - 0.22, COUNTER_Y + 0.15, JAR[1] + 0.265], [JAR[0] + 0.22, COUNTER_Y + 0.15, JAR[1] + 0.265], [JAR[0] + 0.22, COUNTER_Y + 0.41, JAR[1] + 0.265], [JAR[0] - 0.22, COUNTER_Y + 0.41, JAR[1] + 0.265]], 0.5, 0, 1, 0.5);
      smGeo.setAttribute("position", new THREE.Float32BufferAttribute(smPos, 3));
      smGeo.setAttribute("uv", new THREE.Float32BufferAttribute(smUv, 2));
      menu = new THREE.Mesh(smGeo, own(new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, alphaTest: 0.05 })));
      ctx.add(menu);
    } else {
      const sign = ctx.Scenery.sign("☕", "Hot Cocoa", 0xffe2b8, 2.4, 1.5); sign.position.set(-0.05, 4.7, -0.58); ctx.add(sign);
      menuTex = own(E.canvasTex(256, 320, drawMenu)); menuTex.minFilter = THREE.LinearFilter;
      menu = new THREE.Mesh(own(new THREE.PlaneGeometry(1.44, 1.7)), own(new THREE.MeshBasicMaterial({ map: menuTex })));
      { const g = new THREE.Group(); g.position.set(MENU[0], 0, MENU[1]); g.rotation.y = MENU[2]; menu.position.set(0, 1.28, 0.1); menu.rotation.x = -0.17; g.add(menu); ctx.add(g); }
    }

    // string lights along the valance band, above the player's head: one Line (merged into buildStatic under ?kit=1) + one Points (warm fairy-light star halo)
    const BULBS = 21, bulbPos = new Float32Array(BULBS * 3), bulbCol = new Float32Array(BULBS * 3), bulbBase = new Float32Array(BULBS * 3), bulbPh = new Float32Array(BULBS);
    const swagY = (x) => { const seg = (x + 3.1) / 2.07, f = seg - Math.floor(seg); return 3.68 - Math.sin(f * Math.PI) * 0.14; };
    if (!kitOn) {
      const linePts = [];
      for (let i = 0; i <= 60; i++) { const x = -3.1 + i / 60 * 6.2; linePts.push(x, swagY(x), 1.33); }
      const lineGeo = own(new THREE.BufferGeometry()); lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
      const lineMat = own(new THREE.LineBasicMaterial({ color: 0x2a3550 }));
      ctx.add(new THREE.Line(lineGeo, lineMat));
    }
    const bulbHex = [0xff6a52, 0xffd24a, 0x62d982, 0x68b4ff, 0xff9bd2];
    for (let i = 0; i < BULBS; i++) {
      const x = -3.0 + i / (BULBS - 1) * 6.0;
      bulbPos.set([x, swagY(x) - 0.04, 1.35], i * 3);
      const c = new THREE.Color(bulbHex[i % 5]).lerp(new THREE.Color(0xfff5d8), 0.28);
      bulbBase[i * 3] = c.r; bulbBase[i * 3 + 1] = c.g; bulbBase[i * 3 + 2] = c.b;
      bulbPh[i] = i * 1.73 + (i % 3) * 0.9;
    }
    const bulbGeo = own(new THREE.BufferGeometry()); bulbGeo.setAttribute("position", new THREE.BufferAttribute(bulbPos, 3)); bulbGeo.setAttribute("color", new THREE.BufferAttribute(bulbCol, 3));
    const bulbTex = own(starHaloTex(E));
    const bulbs = new THREE.Points(bulbGeo, own(new THREE.PointsMaterial({ size: 0.44, map: bulbTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    ctx.add(bulbs);

    // pooled steam: curling warm wisps from pot + 4 mugs + big cup + active held mug + burst puffs (zero per-frame alloc)
    const STEAM = 88, STEAM_BASE = 64;
    const stPos = new Float32Array(STEAM * 3), stCol = new Float32Array(STEAM * 3), stX = new Float32Array(STEAM), stZ0 = new Float32Array(STEAM), stPhase = new Float32Array(STEAM), stAmp = new Float32Array(STEAM), stVx = new Float32Array(STEAM), stVz = new Float32Array(STEAM), stLife = new Float32Array(STEAM), stEm = new Int8Array(STEAM);
    const stTmpV = new THREE.Vector3();
    const steamGeo = own(new THREE.BufferGeometry()); steamGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3)); steamGeo.setAttribute("color", new THREE.BufferAttribute(stCol, 3));
    const steamTex = own(wispTex(E));
    const steam = new THREE.Points(steamGeo, own(new THREE.PointsMaterial({ size: 0.62, map: steamTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    steam.frustumCulled = false; ctx.add(steam);
    for (let i = 0; i < STEAM; i++) {
      stPos[i * 3 + 1] = -50;
      stPhase[i] = Math.random() * 6.283;
      stAmp[i] = 0.14 + Math.random() * 0.14;
      if (i < STEAM_BASE) { stLife[i] = Math.random() * 1.7; stEm[i] = i < 20 ? -1 : (i - 20) % 6; }
      else { stLife[i] = -1; stEm[i] = 99; }
    }
    function steamPuff(x, y, z) {
      const cap = isLite() ? STEAM_BASE + 12 : STEAM;
      for (let i = STEAM_BASE; i < cap; i++) {
        const a = ((i - STEAM_BASE) / (cap - STEAM_BASE)) * Math.PI * 2 + Math.random() * 0.35;
        const sp = (isCalm() ? 0.1 : 0.18) + Math.random() * (isCalm() ? 0.12 : 0.24);
        stLife[i] = Math.random() * 0.08;
        stPos[i * 3] = x + Math.cos(a) * 0.08; stPos[i * 3 + 1] = y; stPos[i * 3 + 2] = z + Math.sin(a) * 0.08;
        stVx[i] = Math.cos(a) * sp; stVz[i] = Math.sin(a) * sp;
      }
    }

    // unified pooled micro-particles (0 splash droplets, 1 creamy whip glint, 2 VIP golden sparkles; reuses bulbTex = 0 extra tex)
    const SPARKS = 54;
    const spPos = new Float32Array(SPARKS * 3), spCol = new Float32Array(SPARKS * 3);
    const spVx = new Float32Array(SPARKS), spVy = new Float32Array(SPARKS), spVz = new Float32Array(SPARKS);
    const spLife = new Float32Array(SPARKS), spMax = new Float32Array(SPARKS), spGrav = new Float32Array(SPARKS);
    const spKind = new Uint8Array(SPARKS);
    for (let i = 0; i < SPARKS; i++) { spPos[i * 3 + 1] = -50; spLife[i] = -1; }
    const sparkGeo = own(new THREE.BufferGeometry());
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
    sparkGeo.setAttribute("color", new THREE.BufferAttribute(spCol, 3));
    const sparkMat = own(new THREE.PointsMaterial({ size: 0.34, map: bulbTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const sparkFx = new THREE.Points(sparkGeo, sparkMat);
    sparkFx.frustumCulled = false; sparkFx.visible = false; sparkFx.renderOrder = 3; ctx.add(sparkFx);
    let spCursor = 0;
    function spawnSparks(x, y, z, count, kind) {
      let n = count;
      if (isLite()) n = Math.max(1, Math.ceil(n * 0.5));
      if (isCalm()) n = Math.max(1, Math.ceil(n * 0.45));
      for (let j = 0; j < n; j++) {
        const i = spCursor; spCursor = (spCursor + 1) % SPARKS;
        const a = (j / n) * 6.283 + Math.random() * 0.65;
        spKind[i] = kind;
        spLife[i] = 0;
        if (kind === 0) {
          const sp = 0.42 + Math.random() * 0.48;
          spPos[i * 3] = x + Math.cos(a) * 0.06; spPos[i * 3 + 1] = y; spPos[i * 3 + 2] = z + Math.sin(a) * 0.06;
          spVx[i] = Math.cos(a) * sp; spVy[i] = 1.35 + Math.random() * 0.85; spVz[i] = Math.sin(a) * sp;
          spGrav[i] = 6.8; spMax[i] = 0.34 + Math.random() * 0.16;
        } else if (kind === 1) {
          const sp = 0.22 + Math.random() * 0.3;
          spPos[i * 3] = x + Math.cos(a) * 0.14; spPos[i * 3 + 1] = y + Math.random() * 0.08; spPos[i * 3 + 2] = z + Math.sin(a) * 0.14;
          spVx[i] = Math.cos(a) * sp; spVy[i] = 0.35 + Math.random() * 0.42; spVz[i] = Math.sin(a) * sp;
          spGrav[i] = 0.25; spMax[i] = 0.48 + Math.random() * 0.2;
        } else {
          const sp = 0.45 + Math.random() * 0.72;
          spPos[i * 3] = x + Math.cos(a) * 0.28; spPos[i * 3 + 1] = y + (Math.random() - 0.3) * 0.35; spPos[i * 3 + 2] = z + Math.sin(a) * 0.22;
          spVx[i] = Math.cos(a) * sp; spVy[i] = (isCalm() ? 0.5 : 0.9) + Math.random() * 1.05; spVz[i] = Math.sin(a) * sp * 0.5;
          spGrav[i] = 0.85; spMax[i] = 0.9 + Math.random() * 0.45;
        }
      }
      sparkFx.visible = true;
    }

    // answer tags: one plane per slot, all in one geometry + one canvas atlas
    const tagCv = document.createElement("canvas"); tagCv.width = 1024; tagCv.height = 256;
    const tagTex = own(new THREE.CanvasTexture(tagCv)); tagTex.anisotropy = 4;
    const tagGeo = own(new THREE.BufferGeometry()), tagP = new Float32Array(4 * 6 * 3), tagUV = new Float32Array(4 * 6 * 2);
    for (let i = 0; i < 4; i++) { const u0 = i / 4, u1 = (i + 1) / 4, v0 = 0.25, v1 = 1; tagUV.set([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], i * 12); }
    tagGeo.setAttribute("position", new THREE.BufferAttribute(tagP, 3)); tagGeo.setAttribute("uv", new THREE.BufferAttribute(tagUV, 2));
    tagGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TAG_Y, TAG_Z), 5);
    const tags = new THREE.Mesh(tagGeo, own(new THREE.MeshBasicMaterial({ map: tagTex, transparent: true })));
    tags.visible = false; ctx.add(tags);

    // invisible tap boxes (one per slot), big enough for small fingers: mug + tag
    const hitGeo = own(new THREE.BoxGeometry(1.22, 1.85, 1.3)), hitMat = own(new THREE.MeshBasicMaterial());
    const hits = [0, 1, 2, 3].map((i) => { const h = new THREE.Mesh(hitGeo, hitMat); h.visible = false; h.userData.slot = i; ctx.add(h); return h; });

    // mug pool (6: four on the counter while a leaving customer still holds one) + ceramic gloss
    // Under ?kit=1, mugs share ONE InstancedMesh (1 draw call instead of 4-6!) while Group proxies keep animations/hand-attach intact
    const mugs = [];
    const mugInstColor = new THREE.Color();
    const mugInst = kitOn ? own(new THREE.InstancedMesh(mugGeo(ctx, 0xffffff), ceramicMat, 6)) : null;
    if (mugInst) {
      for (let ci = 0; ci < 6; ci++) if (mugInst.setColorAt) mugInst.setColorAt(ci, mugInstColor.setHex(MUG_COLORS[ci]));
      if (mugInst.instanceColor) mugInst.instanceColor.needsUpdate = true;
      mugInst.frustumCulled = false; mugInst.count = 0; mugInst.visible = false; ctx.add(mugInst);
    }
    for (let i = 0; i < 6; i++) {
      const m = kitOn ? new THREE.Group() : new THREE.Mesh(mugGeo(ctx, MUG_COLORS[i]), ceramicMat);
      m.visible = false;
      m.userData = { free: true, handScale: 0.85, kind: "mug", idx: i, color: MUG_COLORS[i], top: null, straw: null, hasStraw: false };
      ctx.add(m);
      mugs.push(m);
    }
    // big cups with marshmallow heaps (2 for the same reason)
    const SPOTS = mallowSpots(), mallowGeo = E.geo("co.mallow2", () => new THREE.BoxGeometry(0.145, 0.12, 0.145));
    const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3(1, 1, 1);
    const tmpM1 = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4(), tmpV1 = new THREE.Vector3(), tmpQ1 = new THREE.Quaternion(), tmpS1 = new THREE.Vector3(1, 1, 1);
    const cups = [0, 1].map((i) => {
      const g = new THREE.Group(); g.add(new THREE.Mesh(cupGeo(ctx), ceramicMat));
      const inst = own(new THREE.InstancedMesh(mallowGeo, mallowMat, MAX_BUILD)); inst.frustumCulled = false; inst.count = 0; inst.visible = false;
      SPOTS.forEach((s, j) => { te.set(0.25 * (j % 3 - 1), s[3], 0.2); tq.setFromEuler(te); tv.set(s[0], s[1], s[2]); tm.compose(tv, tq, ts); inst.setMatrixAt(j, tm); });
      g.add(inst); g.visible = false; g.userData = { free: true, handScale: 0.55, kind: "cup", idx: i, inst, top: null, straw: null, hasStraw: false }; ctx.add(g); return g;
    });
    // ONE InstancedMesh for ALL cocoa swirls (0 = stove pot, 1..6 = mugs[0..5], 7..8 = cups[0..1]; 1 draw call, 0 textures!)
    const SWIRL_COUNT = 9, splashArr = new Float32Array(SWIRL_COUNT);
    const swirlSplashAttr = new THREE.InstancedBufferAttribute(splashArr, 1);
    const swirlGeo = own(new THREE.CircleGeometry(1, 20)); swirlGeo.rotateX(-Math.PI / 2); swirlGeo.setAttribute("aSplash", swirlSplashAttr);
    const cocoaSwirlMat = own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCalm: { value: 0 }, uLite: { value: 0 } },
      vertexShader: COCOA_SWIRL_VERT,
      fragmentShader: COCOA_SWIRL_FRAG
    }));
    const swirlInst = own(new THREE.InstancedMesh(swirlGeo, cocoaSwirlMat, SWIRL_COUNT));
    swirlInst.frustumCulled = false; ctx.add(swirlInst);
    function triggerSplash(slot) { splashArr[slot] = 0.002; }
    // ONE InstancedMesh for ALL pick-mode floating marshmallows (6 mugs x 3 = 18 max; reuses mallowGeo/mallowMat!)
    const MUG_MALLOW_OFF = [[-0.072, 0.515, 0.032, 0.4], [0.072, 0.515, -0.042, 1.15], [0.0, 0.515, 0.082, 2.05]];
    const mugMallows = own(new THREE.InstancedMesh(mallowGeo, mallowMat, 18));
    mugMallows.frustumCulled = false; mugMallows.count = 0; ctx.add(mugMallows);
    const mmY = new Float32Array(18), mmV = new Float32Array(18), mmSq = new Float32Array(18), mmSqV = new Float32Array(18), mmSplashed = new Uint8Array(18);
    // bouncy spring physics for cocoaBuild cup marshmallows (20 slots, zero alloc)
    const cupMY = new Float32Array(MAX_BUILD), cupMV = new Float32Array(MAX_BUILD), cupMSq = new Float32Array(MAX_BUILD), cupMSqV = new Float32Array(MAX_BUILD), cupMSplashed = new Uint8Array(MAX_BUILD);
    const trayPop = new Float32Array(MAX_BUILD);
    let cupDirty = false;
    function dropMugMallows(mi, high) {
      for (let k = 0; k < 3; k++) {
        const idx = mi * 3 + k;
        mmY[idx] = high ? (0.34 + k * 0.09) : 0.11;
        mmV[idx] = high ? -0.75 : 1.15;
        mmSq[idx] = high ? 0.24 : -0.18;
        mmSqV[idx] = 0;
        mmSplashed[idx] = high ? 0 : 1;
      }
    }
    // Whipped Cream + Candy Cane toppers (shared merged geometry + creamy glossy whipMat, pooled)
    const pickTops = [0, 1, 2].map(() => { const m = new THREE.Mesh(pickTopGeo(ctx), whipMat); m.visible = false; m.userData = { free: true }; ctx.add(m); return m; });
    const cupTops = [0, 1].map(() => { const m = new THREE.Mesh(cupTopGeo(ctx), whipMat); m.visible = false; m.userData = { free: true }; ctx.add(m); return m; });
    // Striped peppermint straws (pooled, attached to ~45% of mugs/cups; instanced under ?kit=1 for 0-1 draw call)
    const sGeo = strawGeo(ctx);
    const strawInst = null;
    const straws = kitOn ? [] : [0, 1, 2, 3, 4, 5].map(() => { const m = new THREE.Mesh(sGeo, vmat); m.visible = false; m.userData = { free: true }; ctx.add(m); return m; });
    function setStraw(o, has) {
      if (kitOn) {
        o.userData.hasStraw = !!has;
        return null;
      }
      if (o.userData.straw) {
        const old = o.userData.straw; E.world.add(old); old.visible = false; old.scale.setScalar(1); old.userData.free = true; o.userData.straw = null;
      }
      o.userData.hasStraw = !!has;
      if (!has) return null;
      const st = straws.find((x) => x.userData.free);
      if (!st) return null;
      st.userData.free = false;
      if (o.userData.kind === "cup") { st.position.set(0.14, 0.62, 0.06); st.scale.setScalar(1.35); }
      else { st.position.set(0.09, 0.44, 0.04); st.scale.setScalar(1.0); }
      st.rotation.set(0, 0, 0); st.visible = true;
      o.add(st); o.userData.straw = st;
      return st;
    }
    function addTopping(o) {
      if (!o || o.userData.top) return null;
      const poolTop = o.userData.kind === "cup" ? cupTops : pickTops;
      const tp = poolTop.find((x) => x.userData.free);
      if (!tp) return null;
      tp.userData.free = false; tp.position.set(0, 0, 0); tp.rotation.set(0, 0, 0); tp.scale.setScalar(0.01); tp.visible = true;
      o.add(tp); o.userData.top = tp;
      spawnSparks(o.position.x, o.position.y + (o.userData.kind === "cup" ? 0.92 : 0.72), o.position.z + 0.08, isCalm() ? 2 : 6, 1);
      thumpObj(o, isCalm() ? 0.02 : 0.065, 0.28);
      tween(0.32, (k) => {
        if (o.userData.top !== tp) return;
        applyPopSettle(tp, k, 1.24);
      });
      return tp;
    }
    const bowl = new THREE.Mesh(bowlGeo(ctx), ceramicMat); bowl.position.set(BOWL_X, COUNTER_Y, MUG_Z); bowl.visible = false; ctx.add(bowl);
    const bowlHit = new THREE.Mesh(own(new THREE.BoxGeometry(1.3, 1.4, 1.4)), hitMat); bowlHit.position.set(BOWL_X, COUNTER_Y + 0.4, 0.3); bowlHit.visible = false; ctx.add(bowlHit);
    const cupHit = new THREE.Mesh(own(new THREE.BoxGeometry(1.4, 1.9, 1.4)), hitMat); cupHit.position.set(CUP_X, COUNTER_Y + 0.5, 0.3); cupHit.visible = false; ctx.add(cupHit);
    const buildHits = [bowlHit, cupHit];
    // ten-frame tray on the counter front (build mode only): one textured plane + one InstancedMesh of 20 marshmallows
    const trayTex = own(E.canvasTex(1024, 256, (g) => {
      const ppu = 1024 / TRAY.w, m = TRAY.m * ppu, gp = TRAY.gap * ppu, cw = TRAY_CELL * ppu, fw = cw * 5, top = (256 - cw * 2) / 2;
      rr(g, 2, 2, 1020, 252, 34); g.fillStyle = "#5a3a22"; g.fill();
      rr(g, 9, 9, 1006, 238, 28); g.fillStyle = "#c98a55"; g.fill();
      for (let f = 0; f < 2; f++) {
        const x0 = m + f * (fw + gp);
        rr(g, x0 - 7, top - 7, fw + 14, cw * 2 + 14, 16); g.fillStyle = "#1d2b4f"; g.fill();
        for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) { rr(g, x0 + c * cw + 4, top + r * cw + 4, cw - 8, cw - 8, 10); g.fillStyle = f ? "#9fb3d6" : "#a9b8d4"; g.fill(); }
      }
    }));
    const tray = new THREE.Mesh(own(new THREE.PlaneGeometry(TRAY.w, TRAY.h)), own(new THREE.MeshBasicMaterial({ map: trayTex })));
    tray.position.set(TRAY.x, TRAY.y, TRAY.z); tray.visible = false; ctx.add(tray);
    const trayGeo = E.geo("co.traymallow", () => new THREE.BoxGeometry(0.19, 0.17, 0.12));
    const trayInst = own(new THREE.InstancedMesh(trayGeo, mallowMat, MAX_BUILD)); trayInst.frustumCulled = false; trayInst.count = 0; trayInst.visible = false; ctx.add(trayInst);
    /** World position of tray cell i (0-9 fill the left ten-frame row by row, 10-19 the right one). */
    const cellPos = (i, out) => {
      const f = i >= 10 ? 1 : 0, j = i % 10, r = j >= 5 ? 1 : 0, c = j % 5;
      return out.set(TRAY.x - TRAY.w / 2 + TRAY.m + f * (5 * TRAY_CELL + TRAY.gap) + (c + 0.5) * TRAY_CELL, TRAY.y + TRAY_CELL * (r ? -0.5 : 0.5), TRAY.z + 0.07);
    };
    const tsZero = new THREE.Vector3(0.001, 0.001, 0.001);
    const placeCell = (i, sc) => { cellPos(i, tv); te.set(0.1, 0.12 * ((i * 7) % 3 - 1), 0.08 * ((i * 5) % 3 - 1)); tq.setFromEuler(te); const s = sc == null ? 1 : sc; tmpS1.set(s, s, s); tm.compose(tv, tq, tmpS1); trayInst.setMatrixAt(i, tm); };
    for (let i = 0; i < MAX_BUILD; i++) placeCell(i);

    // green glow halo behind the right mug
    const haloTex = own(softDot(E, 128, "rgba(47,138,87,.8)", "rgba(47,138,87,0)"));
    const halo = new THREE.Mesh(own(new THREE.PlaneGeometry(1.7, 1.7)), own(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false })));
    halo.visible = false; ctx.add(halo);

    // hearts that float up from a happy customer (one Points, zero per-frame alloc; richer golden tint for VIPs)
    const HEARTS = 10, hPos = new Float32Array(HEARTS * 3), hCol = new Float32Array(HEARTS * 3);
    const hSeedA = new Float32Array(HEARTS), hSeedS = new Float32Array(HEARTS), hSeedD = new Float32Array(HEARTS);
    const heartGeo = own(new THREE.BufferGeometry());
    heartGeo.setAttribute("position", new THREE.BufferAttribute(hPos, 3));
    heartGeo.setAttribute("color", new THREE.BufferAttribute(hCol, 3));
    const heartTex = own(E.canvasTex(64, 64, (g) => {
      g.fillStyle = "#ffffff"; heartPath(g, 32, 33, 21);
      g.fillStyle = "#ff5a7a"; heartPath(g, 32, 33, 17);
      g.fillStyle = "#ff9bb5"; heartPath(g, 29, 29, 8);
      g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(23, 24, 4.2, 0, Math.PI * 2); g.fill();
    }));
    const hearts = new THREE.Points(heartGeo, own(new THREE.PointsMaterial({ size: 1.38, map: heartTex, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.02 })));
    hearts.frustumCulled = false; hearts.visible = false; hearts.renderOrder = 3; ctx.add(hearts);
    let heartT = -1, heartN = HEARTS, heartVip = false; const heartAt = [0, 0, 0];
    function heartBurst(x, y, z, isVip) {
      heartAt[0] = x; heartAt[1] = y; heartAt[2] = z; heartT = 0; heartVip = !!isVip;
      heartN = isCalm() ? 5 : (heartVip ? HEARTS : 8);
      for (let i = 0; i < HEARTS; i++) {
        hSeedA[i] = (i / heartN) * 6.283 + Math.random() * 0.6;
        hSeedS[i] = (isCalm() ? 0.36 : 0.58) + Math.random() * (heartVip ? 0.68 : 0.52);
        hSeedD[i] = Math.random() * 0.24;
        if (i >= heartN) { hPos[i * 3 + 1] = -50; hCol[i * 3] = hCol[i * 3 + 1] = hCol[i * 3 + 2] = 0; }
        else if (heartVip && i % 3 === 0) { hCol[i * 3] = 1.0; hCol[i * 3 + 1] = 0.88; hCol[i * 3 + 2] = 0.36; }
        else if (i % 2 === 1) { hCol[i * 3] = 1.0; hCol[i * 3 + 1] = 0.78; hCol[i * 3 + 2] = 0.86; }
        else { hCol[i * 3] = 1.0; hCol[i * 3 + 1] = 1.0; hCol[i * 3 + 2] = 1.0; }
      }
      heartGeo.attributes.color.needsUpdate = true;
      hearts.material.size = heartVip ? 1.56 : 1.38;
      hearts.visible = true;
    }

    // tip jar: glass, a stack of coins that grows with every tip, a "TIPS" tag; two coins that hop in
    const jar = new THREE.Group(); jar.position.set(JAR[0], COUNTER_Y + 0.03, JAR[1]); ctx.add(jar);
    const goldMat = own(new THREE.MeshLambertMaterial({ color: 0xf6b921, emissive: 0x5a3a00 }));
    const jarCoins = new THREE.Mesh(E.geo("co.jarcoins", () => { const g = new THREE.CylinderGeometry(0.215, 0.215, 1, 14); g.translate(0, 0.5, 0); return g; }), goldMat); jarCoins.visible = false; jar.add(jarCoins);
    if (!kitOn) {
      const jarTag = new THREE.Mesh(own(new THREE.PlaneGeometry(0.44, 0.26)), own(new THREE.MeshBasicMaterial({ map: own(E.canvasTex(128, 76, (g) => { rr(g, 3, 3, 122, 70, 16); g.fillStyle = "#1d2b4f"; g.fill(); rr(g, 9, 9, 110, 58, 11); g.fillStyle = "#fff6d6"; g.fill(); g.fillStyle = "#1d2b4f"; g.font = `800 40px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("TIPS", 64, 40, 100); })), transparent: true })));
      jarTag.position.set(0, 0.25, 0.275); jar.add(jarTag);
      const jarGlass = new THREE.Mesh(E.geo("co.jarglass", () => { const g = new THREE.CylinderGeometry(0.25, 0.25, 0.56, 16, 1, true); g.translate(0, 0.28, 0); return g; }), own(new THREE.MeshBasicMaterial({ color: 0xbfe2ff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide })));
      jarGlass.renderOrder = 2; jar.add(jarGlass);
      { const rim = new THREE.Mesh(E.geo("co.jarrim", () => { const g = new THREE.TorusGeometry(0.25, 0.028, 6, 18); g.rotateX(Math.PI / 2); g.translate(0, 0.56, 0); return g; }), mallowMat); jar.add(rim); }
    }
    const coinGeo = E.geo("co.coin", () => { const g = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12); g.rotateX(Math.PI / 2); return g; });
    const tipCoins = [0, 1, 2, 3, 4, 5, 6].map(() => { const m = new THREE.Mesh(coinGeo, goldMat); m.visible = false; ctx.add(m); return m; });
    const jarFill = () => { const k = Math.min(1, tips / (SHIFT * 4 + 6)); jarCoins.visible = tips > 0; jarCoins.scale.y = 0.07 + 0.42 * k; };
    const jarBounce = () => tween(0.22, (k) => { const s = Math.sin(k * Math.PI) * 0.14; jar.scale.set(1 + s, 1 - s, 1 + s); });
    /** Coins hop from the customer's mitten into the jar; resolves when the last one lands. */
    function tipToJar(c, count) {
      const n = Math.max(1, Math.min(tipCoins.length, count || TIP));
      const hand = c.kid && c.kid.hands && c.kid.hands[1];
      if (hand) hand.getWorldPosition(tv);
      else if (c.kid && c.kid.root) { c.kid.root.getWorldPosition(tv); tv.y += 1.2; }
      else tv.set(0, COUNTER_Y + 0.6, 0);
      const sx = tv.x, sy = tv.y + 0.1, sz = tv.z, ty = COUNTER_Y + 0.62;
      return Promise.all(tipCoins.slice(0, n).map((m, i) => wait(i * 0.12).then(() => {
        m.visible = true; m.scale.setScalar(1);
        return tween(0.48, (k) => { const e = ease(k); m.position.set(sx + (JAR[0] - sx) * e, sy + (ty - sy) * e + Math.sin(k * Math.PI) * (0.72 + (i % 2) * 0.14), sz + (JAR[1] - sz) * e); m.rotation.y = k * 9; m.rotation.x = k * 5; });
      }).then(() => { m.visible = false; if (i === 0 || i === n - 1 || i % 2 === 0) sfx("coin"); jarBounce(); })));
    }

    /* ----- customers (pool of 4 SD.Kid: one at the counter, two in line, one walking off) ----- */
    // oversized hair (afro, puffs, fade) is skipped so side-view silhouettes & VIP crowns stay clean ("bob" is safe)
    const HAIR_OK = { girl: ["long", "ponytail", "buns", "braids", "curly", "bob"], boy: ["short", "buzz", "spiky", "curly", "bob"] };
    const HAIR_VIP = { girl: ["long", "ponytail", "braids", "curly", "bob"], boy: ["short", "buzz", "curly", "bob"] };
    const VIP_JACKETS = [0, 1, 4, 5, 6, 7, 8];
    const customerLook = (isVip) => {
      const l = SD.Kid.randomLook();
      const ok = (isVip ? HAIR_VIP : HAIR_OK)[l.type] || HAIR_OK.boy;
      if (ok.indexOf(l.hairStyle) < 0) l.hairStyle = U.pick(ok);
      if (isVip) {
        l.hat = "crown";
        l.faceItem = "starglasses";
        l.scarf = "striped";
        l.shirt = 3;   // bright gold trim
        if (VIP_JACKETS.indexOf(l.jacket) < 0) l.jacket = U.pick(VIP_JACKETS);
      } else {
        l.faceItem = "none";
        if (l.hat === "crown") l.hat = "none";
      }
      return l;
    };
    const vipIndices = new Set();
    if (HOOK && HOOK.vip != null) {
      if (Array.isArray(HOOK.vip)) HOOK.vip.forEach((v) => vipIndices.add(+v));
      else if (typeof HOOK.vip === "number") vipIndices.add(HOOK.vip);
      else if (HOOK.vip === true) { for (let k = 0; k < SHIFT; k++) vipIndices.add(k); }
    } else {
      vipIndices.add(U.randi(1, 3));
      vipIndices.add(U.randi(5, 6));
    }
    // full-detail customers: {lod:1} was tried (Q1, 12-04) and looks faceted at this close camera (beanies, jackets) for
    // only ~2k fewer triangles per kid; the scene stays under budget (~72 calls / ~41k triangles with 4 customers)
    // G-56: on Fastest (E.lite) or ?kit=1 sculpted Pixar kids, customers use LOD 1 (~3.6k tris vs ~8.5k tris at LOD 0)
    // and hide redundant per-kid ground shadow quads under ?kit=1 (covered by the scene's combined shadow/glow mesh)
    const CUST_LOD = (E.lite || kitOn) ? 1 : 0;
    const pool = [0, 1, 2, 3].map(() => {
      const k = new SD.Kid.Kid(customerLook(false), { parent: E.world, lod: CUST_LOD });
      k.root.visible = false;
      if (kitOn && k.shadow) k.shadow.visible = false;
      k.speed = 2.8 * TS;
      return { kid: k, busy: false, held: null, drink: 0, reach: 0, name: "", vip: false, fid: 2, origMouth: null, sipState: 0, sipT: 0 };
    });
    if (kitOn && kid && kid.shadow) kid.shadow.visible = false;
    customerPool = pool;
    const line = [];
    let spawned = 0;
    function spawn() {
      const c = pool.find((p) => !p.busy); if (!c || spawned >= SHIFT) return null;
      const orderIdx = spawned;
      spawned++; c.busy = true; c.name = U.pick(NAMES); c.vip = vipIndices.has(orderIdx); c.origMouth = null; c.sipState = 0; c.sipT = 0; c.kid.setLook(customerLook(c.vip));
      c.kid.place(SPOT.spawn[0], SPOT.spawn[1], -2.4); c.kid.root.visible = true;
      line.push(c); c.fid = U.rand(2, 4);
      const q = line.length > 2 ? SPOT.queue2 : SPOT.queue;       // line[0] is at (or on the way to) the counter
      c.arrive = walk(c.kid, q[0], q[1]).then(() => c.kid.faceTo(FACE_QUEUE));
      return c;
    }
    /** Everyone in line steps one place forward (line[0] is walked to the counter by the shift loop). */
    function shuffleUp() {
      line.forEach((c, j) => { if (j === 1) c.arrive = c.arrive.then(() => walk(c.kid, SPOT.queue[0], SPOT.queue[1])).then(() => c.kid.faceTo(FACE_QUEUE)); });
    }
    /** The kids waiting in line react (clap for a right order). */
    function lineReact(type) { for (let j = 1; j < line.length; j++) if (!line[j].kid.goal) { line[j].kid.react(type); line[j].fid = U.rand(2.5, 4.5); } }
    async function leave(c) {
      await walk(c.kid, SPOT.exit1[0], SPOT.exit1[1]);
      await walk(c.kid, SPOT.exit2[0], SPOT.exit2[1]);
      c.kid.root.visible = false; if (c.held) { release(c.held); c.held = null; }
      if (c.origMouth && c.kid.look) { c.kid.look.mouth = c.origMouth; c.origMouth = null; }
      c.sipState = 0; c.sipT = 0;
      c.busy = false;
    }

    /* ----- tweens & cozy squash-stretch (game time) ----- */
    const tweens = [];
    const tween = (dur, fn) => new Promise((res) => tweens.push({ t: 0, dur: dur / TS, fn, res }));
    function applyPopSettle(o, k, peak) {
      if (isCalm()) { o.scale.setScalar(Math.max(0.01, ease(k))); return; }
      const pk = peak || 1.2;
      let sy, sxz;
      if (k < 0.45) { const p = k / 0.45; const e = p * p * (3 - 2 * p); sy = 0.01 + e * (pk - 0.01); sxz = 0.01 + e * (0.91 - 0.01); }
      else if (k < 0.72) { const p = (k - 0.45) / 0.27; sy = U.lerp(pk, 0.89, p); sxz = U.lerp(0.91, 1.09, p); }
      else { const p = (k - 0.72) / 0.28; const e = 1 - (1 - p) * (1 - p); sy = U.lerp(0.89, 1, e); sxz = U.lerp(1.09, 1, e); }
      o.scale.set(Math.max(0.01, sxz), Math.max(0.01, sy), Math.max(0.01, sxz));
    }
    function thumpObj(o, amp, dur) {
      if (!o || o.parent !== E.world) return;
      const a = isCalm() ? amp * 0.35 : amp;
      tween(dur || 0.24, (k) => {
        if (o.parent !== E.world || o.userData.moving) return;
        const w = Math.sin(k * Math.PI * 2.2) * (1 - k) * a;
        o.scale.set(1 + w * 0.65, 1 - w, 1 + w * 0.65);
      });
    }

    /* ----- per-frame ----- */
    const HOLD_DOWN = 0.19, HOLD_FWD = 0.2, holdV = new THREE.Vector3();   // held mug / cup: half its height, mitten to its middle
    const pv = new THREE.Vector3(), sp = { x: 0, y: 0, behind: false }, last = { tr: null, bx: -1, by: -1, cx: -1, cy: -1, hx: -1, hy: -1 };
    let bubTarget = null, bubH = 120, bubW = 300, haloOn = null, haloT = 0, lastBulbCalm = false, lastHeldCup = null;
    function toScr(x, y, z) { pv.set(x, y, z); return E.toScreen(pv, sp); }   // fills sp (no allocation)
    let shiftT = 0, lastMin = -1;
    ctx.every((dt, t) => {
      const gdt = dt * TS, calm = isCalm(), lite = isLite();
      const sDt = Math.min(0.05, dt);
      for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(k); if (k >= 1) { tweens.splice(i, 1); w.res(); } }
      lastHeldCup = null;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i]; if (!c.kid.root.visible) continue;
        c.kid.update(gdt);
        const arm = c.kid.arms && c.kid.arms[1];
        if (c.reach > 0) { c.reach -= gdt; if (arm) arm.rotation.x = -1.3 * Math.min(1, c.reach / 0.25, (0.8 - c.reach) / 0.25); }
        if (c.held) {
          if (c.drink > 0) lastHeldCup = c.held;
          let tilt = 0;
          if (c.drink > 0) {
            if (c.sipState === 0) {
              c.origMouth = c.kid.look ? c.kid.look.mouth : "smile";
              c.sipState = 1; c.sipT = 0;
              if (c.kid.look && c.kid.redrawFace) { c.kid.look.mouth = "small"; c.kid.redrawFace(); }
              if (typeof c.kid.setExpr === "function") c.kid.setExpr("open");
            }
            c.sipT += gdt;
            c.drink -= gdt;
            const env = Math.max(0, Math.min(1, (1.7 - c.drink) / 0.35, c.drink / 0.35));
            const nod = calm ? 0 : Math.sin(c.sipT * 9.5) * 0.032;
            if (arm) {
              arm.rotation.x = -0.55 - 1.48 * env;
              arm.rotation.z = -0.26 * env;
            }
            tilt = (c.held.userData.hasStraw ? -0.22 : -0.45) * env;
            if (c.kid.head && c.kid.head.rotation) c.kid.head.rotation.x = (-0.16 + nod) * env;
            if (c.kid.body && c.kid.body.scale && !calm) {
              c.kid.body.scale.x *= 1 + 0.032 * env;
              c.kid.body.scale.y *= 1 - 0.026 * env;
              c.kid.body.scale.z *= 1 + 0.032 * env;
            }
          } else {
            if (c.sipState === 1) {
              c.sipState = 2;
              if (c.kid.look && c.kid.redrawFace) { c.kid.look.mouth = "grin"; c.kid.redrawFace(); }
              if (typeof c.kid.setExpr === "function") c.kid.setExpr("grin");
            }
            if (arm) {
              if (!c.kid.goal) arm.rotation.x = -0.55;
              else arm.rotation.x = arm.rotation.x * 0.5 - 0.4;
            }
          }
          const ax = arm ? arm.rotation.x : -0.55, az = arm ? arm.rotation.z : 0;
          c.held.rotation.x = -ax + tilt; c.held.rotation.z = -az;
          // keep the mug's middle in the mitten (the new kid's hand sits at the mitten): offset in the mug's own upright frame
          c.held.position.copy(holdV.set(0, -HOLD_DOWN, HOLD_FWD).applyEuler(c.held.rotation));
          c.kid.root.updateMatrixWorld(true);
        }
      }
      // the line is alive: waiting kids look around, wave, bounce on their toes
      for (let j = 1; j < line.length; j++) {
        const c = line[j]; if (c.kid.goal || !c.kid.root.visible) continue;
        c.fid -= gdt; if (c.fid > 0) continue;
        c.fid = U.rand(2.6, 5.2); const r = Math.random();
        if (r < 0.3) c.kid.react("wave"); else if (r < 0.5) c.kid.react("hop"); else c.kid.faceTo(FACE_QUEUE + U.rand(-0.55, 0.45));
      }
      if (heartT >= 0) {
        heartT += dt; const k = heartT / (calm ? 2.1 : 1.9);
        if (k >= 1) { heartT = -1; hearts.visible = false; }
        else {
          const swayAmt = calm ? 0.02 : 0.085;
          for (let i = 0; i < heartN; i++) {
            const a = hSeedA[i], sp2 = hSeedS[i], d = Math.max(0, k * 1.25 - hSeedD[i]);
            hPos[i * 3] = heartAt[0] + Math.cos(a) * (heartVip ? 0.52 : 0.42) * Math.min(1, d * 2) + Math.sin(d * 6.5 + a) * swayAmt;
            hPos[i * 3 + 1] = d > 0 ? heartAt[1] + d * sp2 * 1.3 : -50;
            hPos[i * 3 + 2] = heartAt[2] + 0.5 + Math.sin(a) * 0.16;
          }
          heartGeo.attributes.position.needsUpdate = true; hearts.material.opacity = Math.min(1, (1 - k) * 2.2);
        }
      }
      // warm twinkling awning fairy-light pulse (reduceMotion / calmMode safe)
      if (!calm || !lastBulbCalm) {
        lastBulbCalm = calm;
        for (let i = 0; i < BULBS; i++) {
          const f = calm ? 0.92 : (0.72 + 0.28 * (0.65 * Math.sin(t * 2.1 + bulbPh[i]) + 0.35 * Math.sin(t * 4.3 + bulbPh[i] * 1.45)));
          const warmth = calm ? 1.0 : (0.94 + 0.08 * f);
          bulbCol[i * 3] = bulbBase[i * 3] * f * warmth;
          bulbCol[i * 3 + 1] = bulbBase[i * 3 + 1] * f * (0.96 + 0.04 * warmth);
          bulbCol[i * 3 + 2] = bulbBase[i * 3 + 2] * f * 0.94;
        }
        bulbGeo.attributes.color.needsUpdate = true;
      }
      if (glowMat) glowMat.opacity = calm ? 0.98 : (0.93 + 0.07 * Math.sin(t * 1.35));
      // curling warm steam wisps (pooled, zero per-frame alloc)
      const steamCap = lite ? 56 : STEAM;
      for (let i = 0; i < STEAM; i++) {
        if (i >= steamCap && stEm[i] !== 99) { stPos[i * 3 + 1] = -50; continue; }
        const em = stEm[i];
        if (em === 99) {
          if (stLife[i] < 0) continue;
          stLife[i] += dt;
          const life = calm ? 1.0 : 0.92;
          if (stLife[i] >= life) { stLife[i] = -1; stPos[i * 3 + 1] = -50; stCol[i * 3] = stCol[i * 3 + 1] = stCol[i * 3 + 2] = 0; }
          else {
            const k = stLife[i] / life, f = Math.min(1, k * 5) * (1 - k) * (calm ? 0.55 : 0.88);
            stPos[i * 3] += stVx[i] * dt + Math.sin(k * 6.0 + stPhase[i]) * (calm ? 0.03 : 0.14) * dt;
            stPos[i * 3 + 1] += dt * (1.12 - 0.5 * k);
            stPos[i * 3 + 2] += stVz[i] * dt;
            stCol[i * 3] = f; stCol[i * 3 + 1] = f * (0.94 + 0.03 * k); stCol[i * 3 + 2] = f * (0.84 + 0.12 * k);
          }
          continue;
        }
        stLife[i] += dt;
        let ex = 0, ey = 0, ez = 0, on = false, life = 1.7;
        if (em < 0) { ex = -2.5; ey = 1.72; ez = -1.5; on = true; life = 2.05; }
        else if (em === 5) {
          if (lastHeldCup && lastHeldCup.visible) {
            lastHeldCup.getWorldPosition(stTmpV);
            ex = stTmpV.x; ey = stTmpV.y + (lastHeldCup.userData.kind === "cup" ? 0.65 : 0.45); ez = stTmpV.z; on = true; life = 1.35;
          }
        } else {
          const o = em < 4 ? (cur && cur.list && cur.mugs[em]) : (em === 4 ? (cur && cur.cup) : null);
          on = !!(o && o.visible && o.parent === E.world && !o.userData.moving);
          if (on) { ex = o.position.x; ey = o.position.y + (o.userData.kind === "cup" ? 0.78 : 0.58); ez = o.position.z; }
        }
        if (stLife[i] > life) {
          stLife[i] = 0;
          if (on) {
            stX[i] = ex + (Math.random() - 0.5) * 0.14; stZ0[i] = ez + (Math.random() - 0.5) * 0.12;
            stPos[i * 3] = stX[i]; stPos[i * 3 + 1] = ey; stPos[i * 3 + 2] = stZ0[i];
          } else stPos[i * 3 + 1] = -50;
        } else if (stPos[i * 3 + 1] > -40) {
          const k = stLife[i] / life, f = Math.min(1, k * 5.2) * (1 - k * k) * (em < 0 ? 0.64 : 0.52) * (calm ? 0.72 : 1);
          const curl = calm ? 0.22 : 1.0;
          stPos[i * 3 + 1] += dt * ((calm ? 0.52 : 0.78) - 0.34 * k);
          stPos[i * 3] = stX[i] + Math.sin(k * 7.2 + stPhase[i] + t * 0.85) * stAmp[i] * (0.35 + k * 0.95) * curl;
          stPos[i * 3 + 2] = stZ0[i] + Math.cos(k * 5.6 + stPhase[i] * 1.3 + t * 0.6) * stAmp[i] * 0.45 * k * curl;
          stCol[i * 3] = f; stCol[i * 3 + 1] = f * (0.93 + 0.04 * k); stCol[i * 3 + 2] = f * (0.82 + 0.15 * k);
        }
      }
      steamGeo.attributes.position.needsUpdate = true; steamGeo.attributes.color.needsUpdate = true;
      // cocoa swirl shimmer + per-instance plop-splash ripple update (ONE InstancedMesh = 1 draw call!)
      cocoaSwirlMat.uniforms.uTime.value = t;
      cocoaSwirlMat.uniforms.uCalm.value = calm ? 1 : 0;
      cocoaSwirlMat.uniforms.uLite.value = lite ? 1 : 0;
      for (let s = 0; s < SWIRL_COUNT; s++) {
        if (splashArr[s] > 0) {
          splashArr[s] += sDt * (calm ? 1.15 : 1.75);
          if (splashArr[s] >= 1) splashArr[s] = 0;
        }
      }
      swirlSplashAttr.needsUpdate = true;
      // slot 0: stove pot
      tmpV1.set(-2.5, 1.628, -1.5); tmpQ1.identity(); tmpS1.set(0.335, 1, 0.335);
      tmpM1.compose(tmpV1, tmpQ1, tmpS1); swirlInst.setMatrixAt(0, tmpM1);
      // slots 1..6: mugs (+ instanced mugs & straws under ?kit=1)
      let mInstCount = 0, mugDrawCount = 0, strawDrawCount = 0;
      const sk = calm ? 95 : 145, sd = calm ? 18 : 10.5;
      for (let i = 0; i < 6; i++) {
        const m = mugs[i];
        if (!m.visible) {
          tmpV1.set(0, -50, 0); tmpQ1.identity(); tmpS1.set(0.0001, 0.0001, 0.0001);
          tmpM1.compose(tmpV1, tmpQ1, tmpS1); swirlInst.setMatrixAt(1 + i, tmpM1);
          continue;
        }
        m.updateWorldMatrix(true, false);
        if (mugInst) {
          mugInst.setMatrixAt(mugDrawCount, m.matrixWorld);
          if (mugInst.setColorAt) mugInst.setColorAt(mugDrawCount, mugInstColor.setHex(m.userData.color || MUG_COLORS[i]));
          mugDrawCount++;
        }
        if (strawInst && m.userData.hasStraw) {
          tmpV1.set(0.09, 0.44, 0.04); tmpQ1.identity(); tmpS1.set(1, 1, 1);
          tmpM2.compose(tmpV1, tmpQ1, tmpS1);
          tmpM1.multiplyMatrices(m.matrixWorld, tmpM2);
          strawInst.setMatrixAt(strawDrawCount++, tmpM1);
        }
        tmpV1.set(0, 0.493, 0); tmpQ1.identity(); tmpS1.set(0.222, 1, 0.222);
        tmpM2.compose(tmpV1, tmpQ1, tmpS1);
        tmpM1.multiplyMatrices(m.matrixWorld, tmpM2);
        swirlInst.setMatrixAt(1 + i, tmpM1);
        // 3 buoyant bouncing marshmallows per visible mug
        for (let k = 0; k < 3; k++) {
          const idx = i * 3 + k;
          const prevY = mmY[idx];
          if (Math.abs(prevY) > 0.001 || Math.abs(mmV[idx]) > 0.002) {
            const acc = mmSplashed[idx] ? (-sk * prevY - sd * mmV[idx]) : -10.5;
            mmV[idx] += acc * sDt;
            mmY[idx] += mmV[idx] * sDt;
            if (!mmSplashed[idx] && mmY[idx] <= 0) {
              mmSplashed[idx] = 1;
              mmSq[idx] = calm ? -0.14 : -0.3;
              mmSqV[idx] = 0;
              triggerSplash(1 + i);
              if (k === 0 || !lite) spawnSparks(m.position.x + MUG_MALLOW_OFF[k][0], m.position.y + 0.52, m.position.z + MUG_MALLOW_OFF[k][2], calm ? 1 : 3, 0);
            }
          } else { mmY[idx] = 0; mmV[idx] = 0; }
          if (Math.abs(mmSq[idx]) > 0.001 || Math.abs(mmSqV[idx]) > 0.002) {
            mmSqV[idx] += (-160 * mmSq[idx] - (calm ? 22 : 12) * mmSqV[idx]) * sDt;
            mmSq[idx] += mmSqV[idx] * sDt;
          } else { mmSq[idx] = 0; mmSqV[idx] = 0; }
          const bob = calm ? 0 : Math.sin(t * 2.1 + idx * 1.45) * 0.007;
          const tilt = calm ? 0 : Math.sin(t * 1.7 + idx * 1.9) * 0.055;
          const off = MUG_MALLOW_OFF[k];
          const sq = U.clamp(mmSq[idx], -0.38, 0.38);
          const xz = 1 - sq * 0.45, sy = 1 + sq * 0.72;
          tmpV1.set(off[0], off[1] + mmY[idx] + bob, off[2]);
          te.set(0.18 + tilt, off[3], 0.1 - tilt * 0.8); tmpQ1.setFromEuler(te);
          tmpS1.set(0.68 * xz, 0.66 * sy, 0.68 * xz);
          tmpM2.compose(tmpV1, tmpQ1, tmpS1);
          tmpM1.multiplyMatrices(m.matrixWorld, tmpM2);
          mugMallows.setMatrixAt(mInstCount++, tmpM1);
        }
      }
      mugMallows.count = mInstCount;
      mugMallows.visible = mInstCount > 0;
      if (mInstCount > 0) mugMallows.instanceMatrix.needsUpdate = true;
      // slots 7..8: big cups
      for (let i = 0; i < 2; i++) {
        const cup = cups[i];
        if (!cup.visible) {
          tmpV1.set(0, -50, 0); tmpQ1.identity(); tmpS1.set(0.0001, 0.0001, 0.0001);
          tmpM1.compose(tmpV1, tmpQ1, tmpS1); swirlInst.setMatrixAt(7 + i, tmpM1);
          continue;
        }
        cup.updateWorldMatrix(true, false);
        if (strawInst && cup.userData.hasStraw) {
          tmpV1.set(0.14, 0.62, 0.06); tmpQ1.identity(); tmpS1.set(1.35, 1.35, 1.35);
          tmpM2.compose(tmpV1, tmpQ1, tmpS1);
          tmpM1.multiplyMatrices(cup.matrixWorld, tmpM2);
          strawInst.setMatrixAt(strawDrawCount++, tmpM1);
        }
        tmpV1.set(0, 0.673, 0); tmpQ1.identity(); tmpS1.set(0.402, 1, 0.402);
        tmpM2.compose(tmpV1, tmpQ1, tmpS1);
        tmpM1.multiplyMatrices(cup.matrixWorld, tmpM2);
        swirlInst.setMatrixAt(7 + i, tmpM1);
      }
      if (mugInst) {
        mugInst.count = mugDrawCount;
        mugInst.visible = mugDrawCount > 0;
        if (mugDrawCount > 0) {
          mugInst.instanceMatrix.needsUpdate = true;
          if (mugInst.instanceColor) mugInst.instanceColor.needsUpdate = true;
        }
      }
      if (strawInst) {
        strawInst.count = strawDrawCount;
        strawInst.visible = strawDrawCount > 0;
        if (strawDrawCount > 0) strawInst.instanceMatrix.needsUpdate = true;
      }
      swirlInst.instanceMatrix.needsUpdate = true;
      // bouncy spring physics for cocoaBuild cup marshmallows (works seamlessly with ten-frame tray!)
      if (cur && cur.mode === "build" && cur.cup && cur.cup.visible && cur.count > 0) {
        const inst = cur.cup.userData.inst;
        let moving = cupDirty;
        cupDirty = false;
        for (let i = 0; i < cur.count; i++) {
          const s = SPOTS[i];
          const py = cupMY[i];
          if (Math.abs(py) > 0.001 || Math.abs(cupMV[i]) > 0.002) {
            moving = true;
            const acc = cupMSplashed[i] ? (-sk * py - sd * cupMV[i]) : -11.5;
            cupMV[i] += acc * sDt;
            cupMY[i] += cupMV[i] * sDt;
            if (!cupMSplashed[i] && cupMY[i] <= 0) {
              cupMSplashed[i] = 1;
              cupMSq[i] = calm ? -0.14 : -0.32;
              cupMSqV[i] = 0;
              triggerSplash(7 + cur.cup.userData.idx);
              spawnSparks(cur.cup.position.x + s[0], cur.cup.position.y + 0.69, cur.cup.position.z + s[2], calm ? 1 : 4, 0);
            }
          } else { cupMY[i] = 0; cupMV[i] = 0; }
          if (Math.abs(cupMSq[i]) > 0.001 || Math.abs(cupMSqV[i]) > 0.002) {
            moving = true;
            cupMSqV[i] += (-165 * cupMSq[i] - (calm ? 22 : 11.5) * cupMSqV[i]) * sDt;
            cupMSq[i] += cupMSqV[i] * sDt;
          } else { cupMSq[i] = 0; cupMSqV[i] = 0; }
          if (!calm && s[1] < 0.74) moving = true;
          const bob = (!calm && s[1] < 0.74) ? Math.sin(t * 2.0 + i * 1.2) * 0.006 : 0;
          const sq = U.clamp(cupMSq[i], -0.38, 0.38);
          const xz = 1 - sq * 0.45, sy = 1 + sq * 0.75;
          te.set(0.25 * (i % 3 - 1) + bob * 3, s[3], 0.2); tq.setFromEuler(te);
          tv.set(s[0], s[1] + cupMY[i] + bob, s[2]); tmpS1.set(xz, sy, xz);
          tm.compose(tv, tq, tmpS1); inst.setMatrixAt(i, tm);
        }
        if (moving) inst.instanceMatrix.needsUpdate = true;
      }
      // unified pooled micro-particles (splash droplets, whip shine glints, VIP golden sparkles)
      if (sparkFx.visible) {
        let alive = 0;
        for (let i = 0; i < SPARKS; i++) {
          if (spLife[i] < 0) continue;
          spLife[i] += dt;
          if (spLife[i] >= spMax[i]) { spLife[i] = -1; spPos[i * 3 + 1] = -50; spCol[i * 3] = spCol[i * 3 + 1] = spCol[i * 3 + 2] = 0; continue; }
          alive++;
          const k = spLife[i] / spMax[i], kind = spKind[i];
          spVy[i] -= spGrav[i] * dt;
          spPos[i * 3] += spVx[i] * dt;
          spPos[i * 3 + 1] += spVy[i] * dt;
          spPos[i * 3 + 2] += spVz[i] * dt;
          const tw = calm ? 1.0 : (0.72 + 0.28 * Math.sin(t * 18 + i * 2.1));
          const f = Math.min(1, k * 6) * (1 - k) * tw;
          if (kind === 0) { spCol[i * 3] = f; spCol[i * 3 + 1] = f * 0.85; spCol[i * 3 + 2] = f * 0.65; }
          else if (kind === 1) { spCol[i * 3] = f; spCol[i * 3 + 1] = f * 0.97; spCol[i * 3 + 2] = f * 0.86; }
          else { const gold = i % 2 === 0; spCol[i * 3] = f; spCol[i * 3 + 1] = f * (gold ? 0.86 : 0.96); spCol[i * 3 + 2] = f * (gold ? 0.32 : 0.72); }
        }
        sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.color.needsUpdate = true;
        if (!alive) sparkFx.visible = false;
      }
      // halo pulse, facing the camera
      if (haloOn) { haloT += dt; halo.position.set(haloOn.position.x, haloOn.position.y + 0.32, haloOn.position.z - 0.06); halo.scale.setScalar(1 + Math.sin(haloT * 6) * 0.1); halo.quaternion.copy(E.camera.quaternion); }
      // overlay positions (only touch the DOM when something moved a pixel)
      if (bubTarget) {
        // the bubble's tail tip sits just above the customer's head; a bubble too tall for the room above grows up and to the
        // left (over the awning) instead of down over the heads in the line (R5 #4)
        if (last.w !== window.innerWidth) { last.w = window.innerWidth; bubH = bubEl.offsetHeight; bubW = bubEl.offsetWidth; }   // the device was turned
        const p = bubTarget.root.position, s = toScr(p.x, BUB_HEAD, p.z);
        let x = s.x - 52, y = s.y - bubH - BUB_TAIL;
        if (y < bubTop()) { y = bubTop(); if (!isLow()) x = s.x - bubW + 52; }   // on a low window it stays right of the stand, so the mugs are in sight
        x = Math.max(12, Math.min(window.innerWidth - bubW - 12, x));
        x = Math.round(x); y = Math.round(y);
        if (x !== last.bx || y !== last.by) {
          last.bx = x; last.by = y; bubEl.style.transform = "translate(" + x + "px," + y + "px)";
          const tr = s.x - x > bubW / 2; if (tr !== last.tr) { last.tr = tr; bubEl.classList.toggle("tr", tr); }
        }
      }
      if (cur && cur.mode === "build" && cur.cup) {
        const o = cur.cup.position, s = toScr(o.x, o.y + 1.5, o.z); let y = Math.round(s.y), x = Math.round(s.x); if (bubTarget && x + 78 > last.bx && x - 78 < last.bx + bubW && y - 58 < last.by + bubH) { if (last.bx >= 164) x = last.bx - 84; else y = last.by + bubH + 60; }   // beside or under the order, not on it
        if (x !== last.cx || y !== last.cy) { last.cx = x; last.cy = y; countEl.style.transform = "translate(" + x + "px," + y + "px)"; }
        const h = toScr(BOWL_X, COUNTER_Y + 1.05, MUG_Z), hx = Math.round(h.x), hy = Math.round(h.y);
        if (hx !== last.hx || hy !== last.hy) { last.hx = hx; last.hy = hy; hintEl.style.transform = "translate(" + hx + "px," + hy + "px)"; }
      }
      // shift clock: 3:00 PM, one game minute every 1.5 s
      shiftT += dt; const min = Math.floor(shiftT / 1.5);
      if (min !== lastMin) { lastMin = min; chips(); }
    });

    /* ----- HUD ----- */
    let served = 0, right = 0, tips = 0, streak = 0, bestStreak = 0, vipServed = 0, lastHadStreak = false, lastThanksIdx = -1;
    function clockStr() { const m = 180 + lastMin, h = Math.floor(m / 60) % 12 || 12; return h + ":" + String(m % 60).padStart(2, "0") + " pm"; }
    function syncHook() {
      if (!HOOK) return;
      HOOK.state = {
        served, right, tips, streak, bestStreak, vipServed,
        mode: cur ? cur.mode : "idle",
        vip: !!(cur && cur.c && cur.c.vip),
        waiting: !!(cur && cur.waiting),
        count: cur && cur.mode === "build" ? cur.count : 0,
        target: cur && cur.mode === "build" ? cur.value : null
      };
    }
    function chips() {
      const hasStreak = streak >= 2;
      if (hasStreak !== lastHadStreak) { lastHadStreak = hasStreak; if (!hasStreak) ctx.chips(null); }
      const list = [{ id: "cust", icon: "🧑", value: served + "/" + SHIFT, label: "served" }, { id: "tips", icon: "🪙", value: SD.Currency ? SD.Currency.format(tips) : tips, label: "tips" }];
      if (hasStreak) list.push({ id: "streak", icon: streak >= 3 ? "🔥" : "⭐", value: streak + "x", label: "streak" });
      list.push({ id: "clock", icon: "🕒", value: clockStr() });
      ctx.chips(list);
      syncHook();
    }

    /* ----- bubble ----- */
    const BUB_HEAD = 2.85, BUB_TAIL = 36, BUB_TOP = 92, isLow = () => window.innerHeight <= 480, bubTop = () => (isLow() ? 70 : window.innerWidth <= 520 ? 130 : BUB_TOP);   // anchor height over the customer, tail height (px), HUD clearance (px)
    /** Make a tall bubble fit above the customer's head: widen it first, then shrink its picture. */
    function fitBubble(c) {
      const p = c.kid.root.position, s = toScr(p.x, BUB_HEAD, p.z), avail = s.y - BUB_TAIL - bubTop();
      if (avail <= 0 || bubEl.offsetHeight <= avail) return;
      if (!isLow()) bubEl.style.maxWidth = "min(620px,46vw)";
      const over = bubEl.offsetHeight - avail, pic = bubEl.querySelector(".co-body svg, .co-body img");
      if (over > 0 && pic) pic.style.maxHeight = Math.max(64, pic.getBoundingClientRect().height - over) + "px";
    }
    function bubble(c, html, cls) {
      if (!c) { bubEl.classList.remove("show"); bubTarget = null; return; }
      bubEl.className = "co-bub" + (cls ? " " + cls : ""); bubEl.innerHTML = html;
      const spk = bubEl.querySelector(".co-spk");
      if (spk) spk.onclick = (e) => { e.stopPropagation(); sfx("tap"); say(bubEl.dataset.say, true); };
      const brd = bubEl.querySelector(".co-board-btn");
      if (brd) brd.onclick = (e) => { e.stopPropagation(); sfx("tap"); if (SD.Whiteboard && SD.Whiteboard.toggle) SD.Whiteboard.toggle(); };
      bubEl.querySelectorAll(".co-tool-btn").forEach((btn) => {
        btn.onclick = (e) => { e.stopPropagation(); sfx("tap"); if (SD.MathTools && SD.MathTools.toggleTool) SD.MathTools.toggleTool(btn.dataset.tool); };
      });
      bubEl.style.maxWidth = ""; fitBubble(c); last.tr = null;
      bubH = bubEl.offsetHeight; bubW = bubEl.offsetWidth; bubTarget = c.kid; last.bx = -1;
      requestAnimationFrame(() => { if (ctx.alive) { bubH = bubEl.offsetHeight; bubW = bubEl.offsetWidth; last.bx = -1; bubEl.classList.add("show"); } });
    }
    /** Skill explains are HTML (e.g. "567 &gt; 562", core shows them with innerHTML): decode to plain text, then escape once. */
    const plain = (h) => { const d = document.createElement("div"); d.innerHTML = String(h == null ? "" : h); return d.textContent.replace(/\s+/g, " ").trim(); };
    const SPK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
    const who = (c, extra) => `<div class="co-who"><span aria-hidden="true">${c.vip ? "👑" : "🧒"}</span><b>${U.esc(c.name)}</b>${extra || ""}<button class="co-spk" aria-label="Hear it again">${SPK_SVG}</button></div>`;

    /* ----- questions ----- */
    /** The next order's question, or { card:true, q } when no allowed skill has answers short enough for a mug. */
    function nextQ() {
      let q = null;
      for (let t = 0; t < 5; t++) {
        q = ctx.nextQuestion({ grade });
        if (q.card) break;
        if (q && q.answers && q.answers.filter((a) => a.correct).length === 1 && q.answers.every((a) => String(a.text).length <= 10)) break;
      }
      return q;
    }
    function buildValue(q) {
      if (q.subject === "ela" || /^e\d/.test(q.skill || "") || q.build === false) return 0;
      if (ctx.settings && ctx.settings.cocoaBuild === false) return 0;   // teacher setting: "Pick the answer mug only"
      if (/^\s*which\b/i.test(q.title || "")) return 0;        // "Which ...?" needs the choices
      const a = q.answers.find((x) => x.correct); if (!a) return 0;
      const v = typeof a.value === "number" ? a.value : Number(String(a.text).trim());
      return Number.isInteger(v) && v >= 1 && v <= MAX_BUILD && String(a.text).trim() === String(v) ? v : 0;
    }
    function speakText(q, mode, list) {
      let s = q.speak || q.title;
      if (mode === "pick" && ctx.settings && ctx.settings.readChoices) {
        const sc = q.speakChoices;
        const ch = Array.isArray(sc) ? sc : typeof sc === "string" ? [sc] : list.map((a) => a.text);
        s += " Is it " + ch.slice(0, -1).join(", ") + (ch.length > 1 ? ", or " : "") + ch[ch.length - 1] + "?";
      }
      return s;
    }

    /* ----- mugs on the counter ----- */
    let cur = null;
    const slotX = (i, n) => SLOT_CX + (i - (n - 1) / 2) * SLOT_GAP;
    function setTags(n) {
      for (let i = 0; i < 4; i++) {
        const x = slotX(i, n), hw = i < n ? TAG_W / 2 : 0, hh = i < n ? TAG_H / 2 : 0, y = TAG_Y, z = TAG_Z;
        tagP.set([x - hw, y - hh, z, x + hw, y - hh, z, x + hw, y + hh, z, x - hw, y - hh, z, x + hw, y + hh, z, x - hw, y + hh, z], i * 18);
        hits[i].position.set(x, 0.95, 0.35);
      }
      tagGeo.attributes.position.needsUpdate = true;
    }
    function drawTags(glow, dim) {
      const g = tagCv.getContext("2d"); g.clearRect(0, 0, 1024, 256);
      cur.list.forEach((a, i) => drawTag(g, i * 256, a.text, cur.colors[i], i === glow ? "glow" : i === dim ? "dim" : "", U.hex));
      tagTex.needsUpdate = true;
    }
    function setupPick(q) {
      let list = q.answers.slice();
      if (list.length > 4) { const r = list.filter((a) => a.correct); list = U.shuffle(r.concat(U.shuffle(list.filter((a) => !a.correct)).slice(0, 3))); }
      const n = list.length, colors = U.shuffle(MUG_COLORS.slice()).slice(0, n);
      cur.list = list; cur.colors = colors; cur.n = n; cur.hits = hits.slice(0, n); cur.mugs = [];
      for (let i = 0; i < n; i++) {
        const m = mugs.find((x) => x.userData.free); m.userData.free = false; m.userData.moving = false;
        m.userData.color = colors[i];
        if (!kitOn) m.geometry = mugGeo(ctx, colors[i]);
        m.position.set(slotX(i, n), COUNTER_Y, MUG_Z); m.rotation.set(0, -0.3, 0); m.scale.setScalar(0.01); m.visible = true;
        setStraw(m, Math.random() < 0.45);
        dropMugMallows(m.userData.idx, true);
        cur.mugs.push(m);
        wait(i * 0.12).then(() => { sfx("pop"); return tween(0.36, (k) => applyPopSettle(m, k, 1.2)); });
      }
      setTags(n); drawTags(-1, -1); tags.visible = true;
    }
    /** One plain mug, for an order that was answered on the card. */
    function setupCardMug() {
      const m = mugs.find((x) => x.userData.free); m.userData.free = false; m.userData.moving = false;
      const col = U.pick(MUG_COLORS);
      m.userData.color = col;
      if (!kitOn) m.geometry = mugGeo(ctx, col);
      m.position.set(slotX(0, 1), COUNTER_Y, MUG_Z); m.rotation.set(0, -0.3, 0); m.scale.setScalar(0.01); m.visible = true;
      setStraw(m, Math.random() < 0.45);
      dropMugMallows(m.userData.idx, true);
      cur.cup = m; cur.mugs = [m]; sfx("pop");
      return tween(0.36, (k) => applyPopSettle(m, k, 1.2));
    }
    function release(o) {
      if (o.userData.top) {
        const tp = o.userData.top; E.world.add(tp); tp.visible = false; tp.scale.setScalar(1); tp.userData.free = true; o.userData.top = null;
      }
      if (o.userData.straw) setStraw(o, false);
      else o.userData.hasStraw = false;
      E.world.add(o); o.visible = false; o.userData.free = true; o.userData.moving = false;
      o.scale.setScalar(1); o.rotation.set(0, 0, 0);
      if (o.userData.kind === "mug" && o.userData.idx != null) {
        const base = o.userData.idx * 3;
        for (let k = 0; k < 3; k++) { mmY[base + k] = 0; mmV[base + k] = 0; mmSq[base + k] = 0; mmSqV[base + k] = 0; mmSplashed[base + k] = 1; }
        splashArr[1 + o.userData.idx] = 0;
      } else if (o.userData.kind === "cup" && o.userData.idx != null) {
        splashArr[7 + o.userData.idx] = 0;
      }
      if (o.userData.inst) { o.userData.inst.count = 0; o.userData.inst.visible = false; }
    }
    function clearCounter(keep) {
      (cur.mugs || []).forEach((m) => {
        if (m === keep || m.userData.free) return;
        m.userData.moving = true;
        tween(0.25, (k) => m.scale.setScalar(Math.max(0.01, 1 - k))).then(() => release(m));
      });
      tags.visible = false; haloOn = null; halo.visible = false;
    }

    /* ----- build it: marshmallows onto the ten-frame tray (and into the big cup) ----- */
    const flyQ = [];   // marshmallows on their way from the bowl to a tray cell: {i, t}
    function snapCupMallows(cup) {
      if (!cup || !cup.userData.inst) return;
      const inst = cup.userData.inst;
      for (let i = 0; i < MAX_BUILD; i++) {
        cupMY[i] = 0; cupMV[i] = 0; cupMSq[i] = 0; cupMSqV[i] = 0; cupMSplashed[i] = 1;
        const s = SPOTS[i]; te.set(0.25 * (i % 3 - 1), s[3], 0.2); tq.setFromEuler(te); tv.set(s[0], s[1], s[2]); tm.compose(tv, tq, ts); inst.setMatrixAt(i, tm);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
    function setupBuild() {
      const cup = cups.find((x) => x.userData.free); cup.userData.free = false; cup.userData.moving = false;
      cup.position.set(CUP_X, COUNTER_Y, MUG_Z); cup.rotation.set(0, -0.4, 0); cup.scale.setScalar(0.01); cup.visible = true;
      snapCupMallows(cup); cup.userData.inst.count = 0; cup.userData.inst.visible = false; setStraw(cup, Math.random() < 0.45); cur.cup = cup; cur.count = 0; cur.mugs = [];
      triggerSplash(7 + cup.userData.idx);
      tween(0.36, (k) => applyPopSettle(cup, k, 1.18)); sfx("pop");
      bowl.visible = true; bowl.scale.setScalar(1);
      flyQ.length = 0; for (let i = 0; i < MAX_BUILD; i++) { trayPop[i] = 0; placeCell(i); }
      trayInst.count = 0; trayInst.instanceMatrix.needsUpdate = true; trayInst.visible = false; tray.visible = true;
      tray.scale.set(1, 0.01, 1); tween(0.3, (k) => tray.scale.set(1, Math.max(0.01, ease(k)), 1));
      countN.textContent = "0"; countEl.className = "co-count show"; hintEl.classList.add("show"); last.cx = last.hx = -1;
      ctx.actions([
        { label: "↩️ Undo", kind: "white", onClick: () => { if (!cur || !cur.waiting || cur.count <= 0) return; setCount(cur.count - 1); } },
        { label: "🍡 Add 1", kind: "white", onClick: () => addMallow(1) },
        { label: "🍡 Add 5", kind: "white", onClick: () => addMallow(5) },
        { label: "Serve ☕", kind: "green", onClick: () => { if (!cur || !cur.waiting) return; if (!cur.count) { ctx.banner("Add some marshmallows first!", 2000); hintEl.classList.add("show"); return; } cur.resolve(cur.count); } }
      ]);
    }
    function snapFlies() { if (!flyQ.length) return; flyQ.forEach((f) => placeCell(f.i)); flyQ.length = 0; trayInst.instanceMatrix.needsUpdate = true; }
    function setCount(n) {
      snapFlies();
      const prev = cur.count;
      cur.count = n; cur.cup.userData.inst.count = n; cur.cup.userData.inst.visible = n > 0; trayInst.count = n; trayInst.visible = n > 0; countN.textContent = String(n);
      for (let i = n; i < MAX_BUILD; i++) { cupMY[i] = 0; cupMV[i] = 0; cupMSq[i] = 0; cupMSqV[i] = 0; cupMSplashed[i] = 1; }
      if (n > prev && n - prev === 1) {
        const idx = n - 1;
        cupMY[idx] = 0.28; cupMV[idx] = -0.6; cupMSq[idx] = 0.22; cupMSqV[idx] = 0; cupMSplashed[idx] = 0;
        thumpObj(cur.cup, 0.04, 0.2);
      }
      cupDirty = true;
      countEl.classList.remove("bump"); void countEl.offsetWidth; countEl.classList.add("bump");
      syncHook();
    }
    function addMallow(k) {
      if (!cur || !cur.waiting || cur.mode !== "build") return;
      const add = Math.min(k || 1, MAX_BUILD - cur.count);
      if (add <= 0) { sfx("wrong"); ctx.banner("The tray is full! " + MAX_BUILD + " is the most.", 1800); return; }
      if (SD.A && SD.A.sfx && SD.A.sfx.marshmallow) SD.A.sfx.marshmallow(); else sfx("pop");
      if (add >= 3) wait(0.07).then(() => { if (SD.A && SD.A.sfx && SD.A.sfx.marshmallow) SD.A.sfx.marshmallow(); });
      hintEl.classList.remove("show");
      const c0 = cur.count; setCount(c0 + add);
      for (let j = 0; j < add; j++) {
        const idx = c0 + j;
        cupMY[idx] = 0.42 + (j % 4) * 0.11; cupMV[idx] = -0.8; cupMSq[idx] = 0.26; cupMSqV[idx] = 0; cupMSplashed[idx] = 0;
        flyQ.push({ i: idx, t: -j * 0.3 }); tm.compose(tv.set(0, -50, 0), tq.identity(), tsZero); trayInst.setMatrixAt(idx, tm);
      }
      cupDirty = true;
      thumpObj(cur.cup, Math.min(0.095, 0.045 + add * 0.012), 0.26);
      trayInst.instanceMatrix.needsUpdate = true;
      bowl.scale.set(1.08, 0.92, 1.08); tween(0.15, (q) => bowl.scale.set(1.08 - 0.08 * q, 0.92 + 0.08 * q, 1.08 - 0.08 * q));
    }
    // each new marshmallow arcs from the bowl down to its tray cell (world coordinates) + landing pop-bounce
    const flyFrom = new THREE.Vector3(), flyTo = new THREE.Vector3();
    ctx.every((dt) => {
      let dirty = false;
      const calm = isCalm();
      for (let i = 0; i < MAX_BUILD; i++) {
        if (trayPop[i] > 0) {
          trayPop[i] = Math.max(0, trayPop[i] - dt * 5.2);
          const sc = calm ? 1 : (1 + Math.sin(trayPop[i] * Math.PI) * 0.24);
          placeCell(i, sc); dirty = true;
        }
      }
      if (flyQ.length) {
        dirty = true;
        flyFrom.set(BOWL_X, COUNTER_Y + 0.5, MUG_Z + 0.1);
        for (let n = flyQ.length - 1; n >= 0; n--) {
          const f = flyQ[n]; f.t += (dt * TS) / 0.32;
          if (f.t < 0) continue;
          if (f.t >= 1) { trayPop[f.i] = calm ? 0 : 1; placeCell(f.i, calm ? 1 : 1.18); flyQ.splice(n, 1); continue; }
          const k = f.t; cellPos(f.i, flyTo);
          te.set(k * 4, k * 3, 0); tq.setFromEuler(te);
          tv.set(flyFrom.x + (flyTo.x - flyFrom.x) * k, flyFrom.y + (flyTo.y - flyFrom.y) * k + Math.sin(k * Math.PI) * 0.6, flyFrom.z + (flyTo.z - flyFrom.z) * k);
          tm.compose(tv, tq, ts); trayInst.setMatrixAt(f.i, tm);
        }
      }
      if (dirty) trayInst.instanceMatrix.needsUpdate = true;
    });
    function endBuild() {
      countEl.classList.remove("show"); hintEl.classList.remove("show"); bowl.visible = false; snapFlies(); trayInst.visible = false;
      if (cur && cur.cup) snapCupMallows(cur.cup);
      tween(0.25, (k) => tray.scale.set(1, Math.max(0.01, 1 - k), 1)).then(() => { if (!cur || cur.mode !== "build" || cur.answered) { tray.visible = false; trayInst.visible = false; } });
    }

    /* ----- serving ----- */
    async function serve(o, c, topIt) {
      o.userData.moving = true;
      await walk(kid, o.position.x, KID_Z); kid.faceTo(0.2);
      if (topIt) {
        if (SD.A && SD.A.sfx && SD.A.sfx.pour) SD.A.sfx.pour();
        addTopping(o);
        steamPuff(o.position.x, o.position.y + (o.userData.kind === "cup" ? 0.72 : 0.54), o.position.z);
        await wait(0.28);
      }
      if (o.userData.kind === "cup") snapCupMallows(o);
      kid.react("hop"); sfx("whoosh");
      const x0 = o.position.x;
      walk(kid, KID_X, KID_Z).then(() => kid.faceTo(KID_FACE));
      await tween(0.6, (k) => { o.position.x = x0 + (SERVE_X - x0) * ease(k); o.rotation.y = -0.3 + k * 0.6; });
      if (!isCalm()) await tween(0.14, (k) => { const w = Math.sin(k * Math.PI) * 0.06; o.scale.set(1 + w, 1 - w * 1.15, 1 + w); });
      c.reach = 0.8;
      await wait(0.15);
      const hand = (c.kid && c.kid.hands && c.kid.hands[1]) || (c.kid && c.kid.root);
      if (hand) hand.getWorldPosition(tv); else tv.set(0, COUNTER_Y + 0.6, 0);
      const sx = o.position.x, sy = o.position.y, sz = o.position.z, tx = tv.x, ty = tv.y - HOLD_DOWN, tz = tv.z, s0 = o.scale.x, s1 = o.userData.handScale;
      await tween(0.3, (k) => { const e = ease(k); o.position.set(sx + (tx - sx) * e, sy + (ty - sy) * e + Math.sin(k * Math.PI) * 0.25, sz + (tz - sz) * e); o.scale.setScalar(s0 + (s1 - s0) * e); });
      if (hand) hand.add(o); o.position.set(0, -HOLD_DOWN, HOLD_FWD); o.rotation.set(0, 0, 0); o.scale.setScalar(s1);
      c.held = o; c.reach = 0;
    }
    /** Coins fly from the tip jar up to the coin counter in the HUD. */
    function flyCoin(count) {
      const s = toScr(JAR[0], COUNTER_Y + 0.6, JAR[1]), fx = s.x - 23, fy = s.y - 23;
      const chip = document.getElementById("coinChip"), r = chip ? chip.getBoundingClientRect() : { left: window.innerWidth - 120, top: 20, height: 60 };
      for (let i = 0; i < (count || TIP); i++) {
        const el = document.createElement("span"); el.className = "coin co-fly"; el.style.transform = `translate(${fx + (i % 2) * 22 - 11}px,${fy}px)`;
        document.body.appendChild(el); flyers.push(el);
        requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transitionDelay = i * 0.12 + "s"; el.style.transform = `translate(${r.left + 14}px,${r.top + r.height / 2 - 23}px) scale(.75)`; el.style.opacity = "0"; }));
        later(() => { el.remove(); const k = flyers.indexOf(el); if (k >= 0) flyers.splice(k, 1); }, 1300 + i * 120);
      }
    }
    function popTip(text, isGold) {
      const s = toScr(JAR[0], COUNTER_Y + 0.85, JAR[1]);
      const el = document.createElement("span"); el.className = "co-pop" + (isGold ? " vip" : ""); el.textContent = text;
      el.style.transform = `translate(${Math.round(s.x - 44)}px,${Math.round(s.y - 16)}px) scale(.85)`;
      document.body.appendChild(el); flyers.push(el);
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = `translate(${Math.round(s.x - 44)}px,${Math.round(s.y - 78)}px) scale(1.06)`; el.style.opacity = "0"; }));
      later(() => { el.remove(); const k = flyers.indexOf(el); if (k >= 0) flyers.splice(k, 1); }, 1100);
    }

    /* ----- one order ----- */
    const TOOL_META = {
      hundredsChart: { id: "hundredsChart", icon: "💯", label: "100s Chart" },
      multTable: { id: "multTable", icon: "✖️", label: "Times Table" }
    };
    function orderToolsHtml(q) {
      const canBoard = !!(SD.Whiteboard && SD.Whiteboard.canShow && SD.Whiteboard.canShow(q));
      const raw = SD.MathTools && SD.MathTools.toolsForQuestion ? (SD.MathTools.toolsForQuestion(q) || []) : [];
      const pills = [];
      for (let k = 0; k < raw.length; k++) {
        const item = raw[k];
        const id = typeof item === "string" ? item : item && (item.id || item.tool);
        if (!id) continue;
        const meta = TOOL_META[id] || {};
        const label = (item && (item.label || item.name)) || meta.label || id;
        const icon = (item && item.icon) || meta.icon || "🧮";
        pills.push(`<button type="button" class="co-tool-btn" data-tool="${U.esc(id)}"><span aria-hidden="true">${icon}</span>${U.esc(label)}</button>`);
      }
      if (!canBoard && !pills.length) return "";
      const boardBtn = canBoard ? `<button type="button" class="co-board-btn" aria-label="Work it out on the board">✏️ Board</button>` : "";
      return `<div class="co-tools">${boardBtn}${pills.join("")}</div>`;
    }
    async function takeOrder(c, i) {
      const nq = nextQ();
      if (nq.card) {
        // the question goes on the card (the stand pauses); then the mug is made and served by its result
        cur = { q: nq.q, c, mode: "card", value: 0, waiting: false, answered: true, mugs: [] };
        kid.faceTo(KID_FACE);
        bubble(c, who(c, `<span>· order ${i + 1} of ${SHIFT}</span>`) + (c.vip ? `<div class="co-vip-badge">⭐ VIP Order!</div>` : "") + `<div class="co-say">One cocoa, please!</div>`, c.vip ? "vip" : "");
        bubEl.dataset.say = "One cocoa, please!";
        if (SD.A && SD.A.playVoiceClip && !(SD.A.isSpeaking && SD.A.isSpeaking())) {
          if (c.vip) {
            const vi = U.randi(0, 1);
            SD.A.playVoiceClip("npc:cocoa_vip_" + vi, "npc_grownup", "");
          } else {
            const hi = U.randi(0, 5), hg = c.kid && c.kid.look && c.kid.look.type === "girl" ? "girl" : "boy";
            SD.A.playVoiceClip("npc:cocoa_hi_" + hi, hg, "");
          }
        }
        await wait(0.6);
        const ok = await ctx.askCard(nq.q);
        await setupCardMug();
        await finishOrder(c, nq.q, ok, -1, null);
        return;
      }
      const q = nq;
      if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(q, "world");
      if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(q);
      let bv = buildValue(q);
      if (bv && !cups.some((x) => x.userData.free)) bv = 0;   // both cups still in customers' hands: pick the mug instead
      cur = { q, c, mode: bv ? "build" : "pick", value: bv, waiting: false, mugs: [] };
      kid.faceTo(KID_FACE);
      if (cur.mode === "pick") setupPick(q); else setupBuild();
      // an answer picked in the workspace takes that mug. Marshmallows are put in by hand: there the workspace offers no answers either
      const mine = cur;
      if (SD.Whiteboard && cur.mode === "pick") SD.Whiteboard.setPick(q, cur.list, (k) => {
        if (cur !== mine || cur.answered) return;
        if (cur.waiting) { sfx("tap"); cur.resolve(k); } else cur.early = k;
      });
      else if (SD.Whiteboard) SD.Whiteboard.setPick(q, null, null, { back: "Back to the cocoa", note: "To answer, put the marshmallows in the mug." });
      const rightA = cur.mode === "pick" ? cur.list.find((a) => a.correct) : null;
      const n = `<span>· order ${i + 1} of ${SHIFT}</span>`;
      // only pictures (clocks, ten frames, coins...) from the body: plain-text bodies just repeat the title
      const body = q.body && /<svg|<img/i.test(q.body) ? `<div class="co-body">${q.body}</div>` : "";
      const vipBadge = c.vip ? `<div class="co-vip-badge">⭐ VIP Order!</div>` : "";
      const title = `<div class="co-say">${U.esc(q.title)}</div>`;
      const modeTag = cur.mode === "build" ? `<div class="co-mode">🍡 One marshmallow for each!</div>` : "";
      const toolsRow = orderToolsHtml(q);
      bubble(c, who(c, n) + vipBadge + title + body + modeTag + toolsRow, c.vip ? "vip" : "");
      const sText = speakText(q, cur.mode, cur.list || []);
      bubEl.dataset.say = sText; say(sText);
      if (cur.mode === "build" && i < 3) ctx.banner("Tap the bowl, then Serve!", 3200);
      await wait(0.35);
      const t0 = performance.now();
      const ans = await new Promise((res) => {
        cur.resolve = res; cur.waiting = true; syncHook();
        if (cur.early != null) { sfx("tap"); res(cur.early); return; }      // picked in the workspace before the mugs could be tapped
        if (HOOK && HOOK.auto) {
          wait(0.25).then(() => { if (cur && cur.waiting) HOOK.answer(HOOK.auto !== "wrong"); });
        }
      });
      cur.waiting = false; cur.answered = true; syncHook(); ctx.actions([]);
      if (SD.Whiteboard) {
        if (SD.Whiteboard.close) SD.Whiteboard.close();
        if (SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
      }
      if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
      const ms = Math.round(performance.now() - t0);
      const ok = cur.mode === "pick" ? !!cur.list[ans].correct : ans === cur.value;
      q.picked = cur.mode === "pick" ? cur.list[ans] : String(ans);
      ctx.Q.record(q, ok, ms);
      await finishOrder(c, q, ok, ans, rightA);
    }
    /** Serve the drink and show the tip. ans = the mug picked and rightA = the right answer, in "pick" mode only. */
    async function finishOrder(c, q, ok, ans, rightA) {
      served++;
      let give;
      if (cur.mode === "pick") {
        const m = cur.mugs[ans]; const y0 = m.position.y;
        dropMugMallows(m.userData.idx, false);
        triggerSplash(1 + m.userData.idx);
        tween(0.32, (k) => {
          if (m.parent !== E.world) return;
          m.position.y = y0 + Math.sin(k * Math.PI) * 0.3;
          if (!isCalm()) { const sq = Math.sin(k * Math.PI * 2) * 0.08 * (1 - k); m.scale.set(1 + sq * 0.7, 1 - sq, 1 + sq * 0.7); }
        });
        if (ok) { give = m; drawTags(ans, -1); }
        else {
          const ri = cur.list.indexOf(rightA); give = cur.mugs[ri];
          tween(0.45, (k) => { m.rotation.z = Math.sin(k * Math.PI * 5) * 0.2 * (1 - k); });
          drawTags(ri, ans);
        }
      } else { give = cur.cup; }
      if (ok) {
        right++; streak++; if (streak > bestStreak) bestStreak = streak;
        if (SD.CoopGames && typeof SD.CoopGames.tick === "function") SD.CoopGames.tick(1);
        if (c.vip) { vipServed++; ctx.pickup("vip"); }
        sfx("right");
        if (streak >= 2 && SD.A && SD.A.sfx && SD.A.sfx.combo) SD.A.sfx.combo(streak);
        const tip = ctx.gain(), tipText = ctx.money(tip);   // paid when the answer was given; here it drops into the jar
        const vipYum = c.vip ? `<div class="co-vip-badge">⭐ VIP served!</div>` : "";
        const streakBadge = streak >= 2 ? `<div class="co-streak-badge">${streak >= 3 ? "🔥" : "⭐"} ${streak}x Streak!</div>` : "";
        bubble(c, who(c) + vipYum + `<div class="co-say">Yes! That’s my order! 😋</div>` + streakBadge, (c.vip ? "vip " : "") + "yum");
        clearCounter(give); if (cur.mode === "build") endBuild();
        await serve(give, c, true);
        c.drink = 1.7; await wait(1.6);
        c.kid.react(c.vip || streak >= 3 ? "cheer" : "hop"); sfx("cheer"); if (c.vip) sfx("sparkle"); lineReact("clap");
        { const p = c.kid.root.position; heartBurst(p.x, 2.25, p.z, c.vip); if (c.vip) spawnSparks(p.x, 2.35, p.z + 0.25, isCalm() ? 4 : 18, 2); }
        let idx = U.randi(0, THANKS_LINES.length - 1);
        if (idx === lastThanksIdx) idx = (idx + 1 + U.randi(0, THANKS_LINES.length - 2)) % THANKS_LINES.length;
        lastThanksIdx = idx;
        const line = THANKS_LINES[idx];
        const gender = c.kid && c.kid.look && c.kid.look.type === "girl" ? "girl" : "boy";
        const tipLine = `${tipText} tip! 🪙`;
        bubble(c, who(c) + `<div class="co-say">${U.esc(line)}</div><div class="co-sub">${U.esc(tipLine)}</div>` + streakBadge, (c.vip ? "vip " : "") + "yum");
        bubEl.dataset.say = line;
        if (SD.A && SD.A.playVoiceClip) SD.A.playVoiceClip("cocoa:thanks_" + idx, gender, line); else say(line);
        await wait(0.3); c.reach = 0.8;
        await tipToJar(c, tip);
        tips += tip; jarFill(); chips(); flyCoin(tip);
        popTip(`${tipText} 🪙`, c.vip);
        await wait(1.15);
      } else {
        streak = 0; chips();
        sfx("wrong"); c.kid.react("oops");
        const want = cur.mode === "card" ? "" : cur.mode === "pick" ? rightA.text : cur.value + (cur.value === 1 ? " marshmallow" : " marshmallows");
        const exText = q.explain ? plain(q.explain) : "";
        const explain = exText && want ? `<div class="co-sub">${U.esc(exText)}</div>` : "";
        bubble(c, who(c) + `<div class="co-say">${want ? `Hmm, I ordered <b>${U.esc(want)}</b>.` : "Not quite, but it still smells good!"}</div>` + explain, (c.vip ? "vip " : "") + "oops");
        // after the card the reason was already shown and read
        bubEl.dataset.say = want ? "Hmm, I ordered " + want + ". " + (q.explainSay || exText) : "Not quite, but it still smells good!"; say(bubEl.dataset.say);
        if (cur.mode === "pick") { haloOn = give; haloT = 0; halo.visible = true; }
        else if (cur.mode === "build") {
          haloOn = cur.cup; haloT = 0; halo.visible = true;
          countEl.classList.add("right");
          while (ctx.alive && cur.count !== cur.value) { setCount(cur.count + (cur.count < cur.value ? 1 : -1)); sfx("tick"); await wait(0.09); }
        }
        await wait(want ? Math.min(6, 2.6 + exText.length * 0.035) : 1.6);
        haloOn = null; halo.visible = false;
        clearCounter(give); if (cur.mode === "build") { endBuild(); countEl.classList.remove("right"); }
        await serve(give, c, false);
        c.drink = 1.7; await wait(1.5);
        c.kid.react("wave");
        bubble(c, who(c) + `<div class="co-say">Thanks anyway! 🙂</div>`, c.vip ? "vip" : "");
        await wait(1.1);
      }
      chips();
      bubble(null);
    }

    if (HOOK) {
      HOOK.where = (correct) => {
        if (!cur || !cur.waiting) return null;
        if (cur.mode === "pick") {
          const i = cur.list.findIndex((a) => !!a.correct === !!correct);
          if (i < 0 || !cur.mugs[i]) return null;
          const p = cur.mugs[i].position, s = toScr(p.x, p.y + 0.1, p.z);
          return { x: Math.round(s.x), y: Math.round(s.y) };
        }
        const s = toScr(BOWL_X, COUNTER_Y + 0.4, MUG_Z);
        return { x: Math.round(s.x), y: Math.round(s.y) };
      };
      HOOK.answer = (okOrVal) => {
        if (!cur || !cur.waiting) return false;
        if (cur.mode === "pick") {
          const idx = typeof okOrVal === "number" ? okOrVal : cur.list.findIndex((a) => !!a.correct === (okOrVal !== false));
          if (idx < 0 || idx >= cur.list.length) return false;
          sfx("tap"); cur.resolve(idx); return true;
        }
        const v = typeof okOrVal === "number" ? okOrVal : (okOrVal !== false ? cur.value : (cur.value === 1 ? 2 : cur.value - 1));
        setCount(U.clamp(v, 1, MAX_BUILD));
        cur.resolve(cur.count);
        return true;
      };
      syncHook();
    }

    /* ----- the shift ----- */
    let closed = false;
    kid.place(KID_X, KID_Z, KID_FACE); kid.root.position.y = KID_Y;
    E.snowAt(0.5, 0);
    ctx.camera(CAM_POS, CAM_LOOK, true);
    chips();
    if (document.fonts && document.fonts.ready) {
      const redraw = () => { if (!ctx.alive) return; if (menuTex.sdDrawClosed) menuTex.sdDrawClosed(closed); else { const g = menuTex.sdCanvas.getContext("2d"); drawMenu(g, 256, 320, closed); menuTex.needsUpdate = true; } if (cur && cur.list && tags.visible && !cur.answered) drawTags(-1, -1); };
      document.fonts.ready.then(redraw);
      if (document.fonts.load) document.fonts.load("700 64px Andika").then(redraw, () => {});
    }

    ctx.onPointer((e) => {
      if (e.type !== "down" || !cur || !cur.waiting) return;
      if (cur.mode === "pick") { const h = e.hit(cur.hits); if (h) { sfx("tap"); cur.resolve(h.object.userData.slot); } }
      else if (e.hit(buildHits)) addMallow();
    });

    ctx.banner("Open for business! Serve each order.", 3000, "Open for business! Serve each order.");
    await wait(0.4); kid.react("wave");
    spawn();
    wait(1.4).then(() => spawn());
    if (!kitOn) wait(3.0).then(() => spawn());
    const lingerers = [];
    for (let i = 0; i < SHIFT; i++) {
      if (!line.length && !spawn()) { await wait(0.5); i--; continue; }
      const c = line[0];
      await c.arrive;
      await walk(c.kid, SPOT.counter[0], SPOT.counter[1]);
      c.kid.faceTo(FACE_COUNTER); sfx(c.vip ? "sparkle" : "jingle"); if (c.vip) { sfx("jingle"); spawnSparks(c.kid.root.position.x, 2.15, c.kid.root.position.z + 0.2, isCalm() ? 3 : 12, 2); } c.kid.react(c.vip ? "hop" : "wave");
      kid.faceTo(0.45); kid.react("wave");   // the player waves hello to every new customer (R5 #5)
      await wait(0.5);
      await takeOrder(c, i);
      line.shift(); shuffleUp();
      // the next customer joins the line once this one is off screen (keeps at most 4 kids drawn); the last two stay in
      // the yard with their cocoa and clap at closing time (R5 #5: the shift used to end on an empty yard)
      if (i >= SHIFT - 2) lingerers.push(c), walk(c.kid, LINGER[SHIFT - 1 - i][0], LINGER[SHIFT - 1 - i][1]).then(() => c.kid.faceTo(LINGER[SHIFT - 1 - i][2]));
      else leave(c).then(() => spawn());
      kid.faceTo(KID_FACE);
      await walk(kid, KID_X, KID_Z);
      kid.faceTo(KID_FACE);
    }
    bubble(null);
    // closing time: the board flips to "Sold out!", the kid cheers, the jar's tips fly up to the coin counter
    closed = true; if (menuTex.sdDrawClosed) menuTex.sdDrawClosed(true); else { drawMenu(menuTex.sdCanvas.getContext("2d"), 256, 320, true); menuTex.needsUpdate = true; }
    if (!kitOn) tween(0.4, (k) => { menu.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.12); });
    kid.faceTo(KID_FACE); kid.react("cheer", { hold: true }); sfx("cheer"); heartBurst(KID_X, KID_Y + 2.15, KID_Z, true);
    (async () => { for (let n = 0; n < 6 && ctx.alive; n++) { await wait(1.3); if (ctx.alive) kid.react("cheer", { hold: true }); } })();
    // the customers still in the yard finish their cocoa and clap
    lingerers.forEach((c, j) => (async () => {
      await wait(0.2 + j * 0.25);
      const o = c.held;
      if (o) { const s0 = o.scale.x; await tween(0.2, (k) => o.scale.setScalar(Math.max(0.01, s0 * (1 - k)))); if (c.held === o) { c.held = null; release(o); } }
      for (let n = 0; n < 5 && ctx.alive; n++) { if (!c.kid.goal) c.kid.react(n % 3 === 2 ? "hop" : "clap"); await wait(1.5); }
    })());
    ctx.banner(right === SHIFT ? "Perfect shift! Every order right!" : "Cozy shift done! Great job!", 2600);
    if (tips > 0) { await wait(0.5); jarBounce(); sfx("sparkle"); flyCoin(Math.min(8, Math.ceil(tips / TIP) * 2)); }
    await wait(tips > 0 ? 2.1 : 2.4);
    syncHook();
    if (right === SHIFT) ctx.pickup("perfect");
    const tipWord = SD.Currency ? SD.Currency.formatFull(tips) : `${tips} coins`;
    ctx.finish({
      title: right === SHIFT ? "Perfect shift!" : "Cozy shift done!",
      lines: [
        `You served ${SHIFT} customers.`,
        `Right orders: ${right} of ${SHIFT}`,
        bestStreak >= 2 ? `Tips earned: ${tipWord} · Best streak: ${bestStreak}x` : `Tips earned: ${tipWord}`
      ],
      score: right, right, total: SHIFT
    });
  }

  SD.Games.register({
    id: "cocoa", name: "Hot Cocoa Stand", icon: "☕", color: 0xffe2b8, status: "ready",
    blurb: "Serve the right order and earn tips!",
    enter(ctx) { return run(ctx); },
    exit(ctx) { if (ctx.cocoa) ctx.cocoa.cleanup(); }
  });
})(window.SD);
