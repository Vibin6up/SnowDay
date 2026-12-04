/* Snow Day core: shared scenery pieces (SD.Scenery) and the hub: the yard outside the kid's house
   where signs lead to each mini-game. Games should build their worlds from SD.Scenery parts so
   everything matches and stays cheap to draw. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;
  if (!E.ok) return;
  const C = { snow: 0xf4f9ff, snowShade: 0xdde9f7, ice: 0xbfe3f7, pine: 0x2f7d5b, pineD: 0x24644a, bark: 0x7a4a2e, wood: 0xa8703f, woodD: 0x7d5230, red: 0xb9473b, roof: 0x5b3a3a, ink: 0x1d2b4f, glow: 0xffe7a3,
    snowLo: 0xcfe0f5, stone: 0x8f99ad, iron: 0x34405c, door: 0x2c6b58, trim: 0xf6f1e7, brick: 0x9a5546, berry: 0xd93a48, gold: 0xffcf4a };
  const S = { C };
  const G = (k, f) => E.geo("scn." + k, f);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6), dome = (r, a, b) => new THREE.SphereGeometry(r, a || 10, b || 5, 0, Math.PI * 2, 0, Math.PI / 2),
    cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8), cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 8);
  /* Everything static is merged into one vertex-colored mesh per prop (E.merge): one draw call each. */
  const VM = () => E.vmat({ sparkle: true }), VM2 = () => E.vmat({ sparkle: true, side: THREE.DoubleSide });
  const VMD = () => E.vmat({ sparkle: true, detail: true });   // open snow (drifts, banks): adds the snow surface relief
  const SNOW_HI = 0xeef4fc;   // snow tops a touch below pure white: no blown-out snow on the plain tier either
  const snowPart = (g, p, s, r) => ({ g, c: C.snowLo, c2: SNOW_HI, p, s, r });
  let glowTex = null;
  const halo = () => glowTex || (glowTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));
  const haloMat = () => { const k = "scn.haloMat"; if (!S[k]) { S[k] = new THREE.MeshBasicMaterial({ map: halo(), color: 0xffb45e, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true }); S[k].userData.shared = true; } return S[k]; };

  /* Fake sun shadows: flat quads on the ground, multiplied over what is under them (snow goes a soft grey-blue, like real
     shade; the tint is the environment's: E.shadowTint, see E.env).
     One small atlas: left half a soft round blob, right half a pine's long shadow (trunk at the bottom). Strength rides
     in the vertex color. Everything from one S.shadows / S.forest call is one draw call. */
  const SUN_SH = [0.88, 0.47];
  /** Ground direction [x, z] in which the fake sun shadows fall (the sun is low on the left, a little behind). */
  S.SHADOW_DIR = SUN_SH;
  const shadeMat = () => {
    const k = "scn.shadeMat"; if (S[k]) return S[k];
    const t = E.canvasTex(256, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 62); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.8)"); r.addColorStop(0.7, "rgba(255,255,255,.26)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      g.save(); g.beginPath(); g.rect(130, 0, 126, 128); g.clip(); g.shadowColor = "#fff"; g.shadowBlur = 13; g.fillStyle = "#fff";
      g.fillRect(187, 104, 10, 22);
      [[112, 62, 46], [78, 34, 39], [46, 8, 31]].forEach(([yb, yt, w]) => { g.beginPath(); g.moveTo(192 - w, yb); g.quadraticCurveTo(192, yb + 9, 192 + w, yb); g.lineTo(192, yt); g.closePath(); g.fill(); g.fill(); });
      g.shadowBlur = 0; g.globalCompositeOperation = "destination-in"; const fd = g.createLinearGradient(0, 128, 0, 0); fd.addColorStop(0, "rgba(0,0,0,1)"); fd.addColorStop(0.5, "rgba(0,0,0,.8)"); fd.addColorStop(1, "rgba(0,0,0,.38)"); g.fillStyle = fd; g.fillRect(128, 0, 128, 128);
      g.restore();
    });
    t.userData = { shared: true };
    S[k] = new THREE.ShaderMaterial({
      uniforms: { map: { value: t }, tint: E.shadowTint, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 100 } },
      fog: true, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, side: THREE.DoubleSide,
      vertexShader: "attribute vec3 color; uniform float fogNear; uniform float fogFar; varying vec2 vU; varying float vK;\nvoid main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vK = color.r * 0.85 * (1.0 - smoothstep(fogNear, fogFar, -mv.z)); }",
      fragmentShader: "uniform sampler2D map; uniform vec3 tint; varying vec2 vU; varying float vK;\nvoid main(){ gl_FragColor = vec4(mix(vec3(1.0), tint, texture2D(map, vU).a * vK), 1.0); }"
    });
    S[k].userData.shared = true; if (E.ultraHide) E.ultraHide(S[k]);   // ultra draws real sun shadows instead
    return S[k];
  };
  const shQuad = (k) => G("shq" + k, () => { const g = new THREE.PlaneGeometry(1, 1); if (k) g.translate(0, 0.5, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 0.004 + uv.getX(i) * 0.492 + k * 0.5); return g; });
  /* One shadow quad on the ground. k: 0 = blob centered on (x, z), 1 = pine shadow starting at (x, z). (dx, dz) = its long axis,
     len along it, wid across, str = darkness 0..1. */
  const shPart = (k, x, z, dx, dz, len, wid, str) => ({ g: shQuad(k), c: new THREE.Color(str, str, str),
    m: new THREE.Matrix4().set(dz * wid, dx * len, 0, x, 0, 0, 1, 0.02, -dx * wid, dz * len, 0, z, 0, 0, 0, 1) });
  const shMesh = (parts) => { const m = E.mesh(E.merge(parts), shadeMat()); m.renderOrder = 1; return m; };

  /* Snow ground colors: bright on the rises, a soft blue in the hollows (broad patches laid over world x/z). */
  const SNOW_A = new THREE.Color(0xf0f6fe), SNOW_B = new THREE.Color(0xcbdbf2);
  const snowTint = (c, x, z) => { const n = 0.5 + 0.3 * Math.sin(x * 0.23 + 1.3) * Math.sin(z * 0.19 + 0.5) + 0.2 * Math.sin(x * 0.09 - z * 0.13 + 2.0); return c.copy(SNOW_A).lerp(SNOW_B, U.clamp(n * 1.25 - 0.1, 0, 1)); };
  /** THE snow ground material (shared, one program): vertex-colored, sparkle, snow relief with blue-tinted hollows on the
      soft tier, plain Lambert on the "Fastest" tier. For any ground-like mesh a game builds itself (slopes, hills):
      the geometry needs a color attribute, see S.snowColors. opts.detail === false leaves out the relief. */
  S.snowMat = function (opts) { return E.vmat({ sparkle: true, rim: 0, detail: !(opts && opts.detail === false) }); };
  /** Paint the shared snow colors (bright rises, blue-tinted hollows) into geo's vertex colors, by its x/z positions
      (pass up = "z" for a geometry that lies in x/y, like an unrotated PlaneGeometry). Returns geo. Use with S.snowMat(). */
  S.snowColors = function (geo, up) {
    const ps = geo.attributes.position, cols = new Float32Array(ps.count * 3), c = new THREE.Color();
    for (let i = 0; i < ps.count; i++) { snowTint(c, ps.getX(i), up === "z" ? -ps.getY(i) : ps.getZ(i)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3)); return geo;
  };
  /** Snowy ground disc in the shared snow material (S.snowMat): flat (y = 0) out to 68% of r, then rising a little into far
      hills. Second argument: a number = hole (a round gap in the middle, for ponds), or options
      { hole, flat: true (no far hills: flat to the rim), detail: false (no snow relief) }. */
  S.ground = function (r, opts) {
    r = r || 80; opts = typeof opts === "number" ? { hole: opts } : opts || {};
    const hole = opts.hole || 0, geo = new THREE.RingGeometry(hole || 0.001, r, 72, 14), ps = geo.attributes.position, cols = [], c = new THREE.Color();
    for (let i = 0; i < ps.count; i++) {
      let x = ps.getX(i), y = ps.getY(i); const d = Math.hypot(x, y) || 1, t = (d - hole) / (r - hole), d2 = hole + (r - hole) * Math.pow(Math.max(0, t), 1.7);
      x *= d2 / d; y *= d2 / d;
      // flat where anything stands or walks (the inner 68% of the radius); beyond that the land rolls up gently toward the horizon
      const far = opts.flat ? 0 : U.clamp((d2 - r * 0.68) / (r * 0.3), 0, 1), up = far * far * (3 - 2 * far) * Math.max(0.3, 1.7 + 1.4 * Math.sin(x * 0.11 + 0.7) * Math.cos(y * 0.09 - 0.4) + 0.9 * Math.sin((x + y) * 0.05));
      ps.setXYZ(i, x, y, up);
      snowTint(c, x, y); cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals();
    const m = E.mesh(geo, S.snowMat(opts)); m.rotation.x = -Math.PI / 2; m.userData.noShadow = true;   // ultra: the ground receives real shadows, it casts none
    return m;
  };
  const bankGeo = () => G("bank", () => E.merge([{ g: new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc0d5f0, c2: SNOW_HI }]));
  /** Soft lump of snow (blue at the foot, bright on top). */
  S.snowbank = function (w, h, d) { const m = E.mesh(bankGeo(), VMD()); m.scale.set(w || 1.5, h || 0.6, d || 1); return m; };
  /** Many snow drifts as ONE mesh. list: [[x, z, w, h, d], ...] */
  S.drifts = function (list) { return E.mesh(E.merge(list.map(([x, z, w, h, d]) => ({ g: bankGeo(), p: [x, 0, z], s: [w || 1.5, h || 0.6, d || 1] }))), VMD()); };
  /* Pine boughs: a cone whose lower edge goes in and out and droops at the tips, so the outline is not a perfect cone. */
  const bough = (r, h, ph) => {
    const g = new THREE.ConeGeometry(r, h, 10, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > 0 || x * x + z * z < 1e-6) continue; const w = Math.cos(Math.atan2(z, x) * 5 + ph), k = 1 + 0.1 * w; p.setXYZ(i, x * k, y - 0.07 * h * w, z * k); }
    g.computeVertexNormals(); return g;
  };
  /* Three silhouettes: 0 = classic, 1 = tall and slim, 2 = short and wide with heavy snow. [radius, height, y] per tier. */
  const TREES = [{ t: [[1.55, 1.7, 1.35], [1.2, 1.45, 2.3], [0.85, 1.25, 3.15]], cap: 0.6, tr: 1 },
    { t: [[1.22, 1.5, 1.3], [1.02, 1.4, 2.15], [0.8, 1.3, 2.98], [0.56, 1.2, 3.8]], cap: 0.56, tr: 0.85 },
    { t: [[1.75, 1.85, 1.4], [1.22, 1.65, 2.5]], cap: 0.7, tr: 1.15 }];
  const treeGeo = (v) => G("tree" + (v = (v | 0) % 3), () => {
    const T = TREES[v], P = [{ g: cyl(0.18 * T.tr, 0.27 * T.tr, 1.0, 7), c: 0x5d3822, c2: C.bark, p: [0, 0.5, 0] }, snowPart(dome(1, 10, 4), [0, 0, 0], [1.0, 0.22, 1.0])];
    T.t.forEach(([r, h, y], i) => {
      P.push({ g: bough(r, h, i * 3.14), c: i % 2 ? 0x379068 : 0x3f9c70, c2: 0x1c5540, p: [0, y, 0], r: [0, i * 0.6, 0] });
      P.push({ g: cone(r * T.cap, h * (T.cap - 0.14), 10), c: 0xd6e6f8, c2: 0xffffff, p: [0, y + h * (0.52 - (T.cap - 0.14) / 2), 0], r: [0, i * 0.6, 0] });
      for (let k = 0; k < 3; k++) { const a = k * 2.094 + i * 1.1, t = 0.16 + (k % 2) * 0.12, rr = r * (1 - t) * 0.9; P.push(snowPart(ball(r * (0.25 + v * 0.02), 6, 4), [Math.sin(a) * rr, y - h / 2 + h * t + 0.02, Math.cos(a) * rr], [1.1, 0.62, 1.1], [0, a, 0])); }
    });
    const top = T.t[T.t.length - 1]; P.push(snowPart(ball(0.16, 7, 5), [0, top[2] + top[1] / 2 + 0.01, 0]));
    return E.merge(P);
  });
  const treeShade = (x, z, s) => [shPart(1, x, z, SUN_SH[0], SUN_SH[1], 6.2 * s, 3.9 * s, 0.72), shPart(0, x, z, 1, 0, 3.1 * s, 3.1 * s, 0.75)];
  /** Snowy pine tree, about 4 units tall at scale 1 (one draw call + its shadow). variant: 0 classic (default), 1 tall and slim, 2 short and wide. */
  S.tree = function (s, variant) {
    const g = new THREE.Group();
    g.add(E.mesh(treeGeo(variant), VM())); g.add(E.mesh(G("treeShade", () => E.merge(treeShade(0, 0, 1))), shadeMat())); g.children[1].renderOrder = 1;
    g.scale.setScalar(s || 1); return g;
  };
  /** Many trees as ONE mesh (plus one mesh for all their shadows). list: [[x, z, scale, variant?], ...]. Without a variant the
      three silhouettes are mixed; every tree leans a little. */
  S.forest = function (list) {
    const g = new THREE.Group(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), lean = new THREE.Matrix4(), SH = [];
    g.add(E.mesh(E.merge(list.map(([x, z, s, v], i) => {
      s = s || 1; const m = new THREE.Matrix4().compose(p.set(x, 0, z), q.setFromEuler(e.set(0, U.rand(0, 6), 0)), sc.set(s, s * U.rand(0.92, 1.12), s));
      lean.identity(); lean.elements[4] = U.rand(-0.045, 0.045); lean.elements[6] = U.rand(-0.045, 0.045); m.multiply(lean);
      treeShade(x, z, s).forEach((h) => SH.push(h));
      return { g: treeGeo(v == null ? [0, 1, 0, 2, 1][(i * 3 + (i >> 2)) % 5] : v), m };
    })), VM()));
    g.add(shMesh(SH));
    return g;
  };
  /** Many soft ground shadows as ONE mesh. list: [[x, z, radiusX, radiusZ?], ...]. Each gets a dark contact patch and a
      softer, larger patch pushed toward S.SHADOW_DIR (the side away from the sun). */
  S.shadows = function (list) {
    const P = [];
    list.forEach(([x, z, rx, rz]) => { rz = rz || rx; const o = 0.55 * Math.min(rx, rz);
      P.push(shPart(0, x + SUN_SH[0] * o, z + SUN_SH[1] * o, 1, 0, rx * 2.9, rz * 2.9, 0.55), shPart(0, x, z, 1, 0, rx * 2.3, rz * 2.3, 0.8)); });
    return shMesh(P);
  };
  /** Wooden post with a snow cap. */
  S.post = function (h) {
    h = h || 1;
    return E.mesh(G("post" + h.toFixed(2), () => E.merge([{ g: cyl(0.12, 0.15, h, 7), c: 0x5f3d24, c2: 0x8d5c36, p: [0, h / 2, 0] }, snowPart(dome(0.2, 8, 4), [0, h - 0.02, 0], [1, 0.8, 1]), snowPart(dome(0.34, 8, 3), [0, 0, 0], [1, 0.4, 1])])), VM());
  };
  /** Distant mountains, the ONE mountain style of the game (one mesh, one draw call): three layers of rounded, snow-capped
      mountains (a far range, a nearer range, soft snowy foothills), each layer hazier than the one in front. Light, shade
      and haze are baked into the vertex colors and the mesh ignores scene fog, so it looks the same on every tier and
      under any fog. They stand behind the scene (toward -z), from about 58 to 108 units out.
      opts: { arc: half-width of the range in radians (default 1.25), full: true (all the way around, for scenes whose
      camera turns), scale: distance and size factor (default 1; a scene with far fog and its own middle distance uses
      about 2.5 and moves the mesh down with position.y), foothills: false (only the two mountain ranges, for scenes
      with their own hills in front), haze: color the layers fade toward (default: the environment's fog color, read
      when the mesh is built) }. */
  S.mountains = function (opts) {
    opts = opts || {};
    const arc = opts.full ? Math.PI : opts.arc || 1.25, sc = opts.scale || 1, P = [], K = [], I = [], L = new THREE.Vector3(-0.66, 0.5, 0.56).normalize(),
      hazeC = new THREE.Color(opts.haze != null ? opts.haze : E.env().fog), snowL = new THREE.Color(0xfffaf0), snowS = new THREE.Color(0x9fb7e6), rockL = new THREE.Color(0x7f97d0), rockS = new THREE.Color(0x4f6aae),
      col = new THREE.Color(), c2 = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    /* One rounded mountain: rings of a soft bell profile (round top, flared foot), a few broad lobes so no two look alike.
       R foot radius, H height, haze 0..1, snowLine = height fraction above which it is snow (wavy, blended; < 0 = all snow). */
    const mound = (x, z, R, H, haze, snowLine, seg, rings) => {
      const v0 = P.length / 3, p1 = U.rand(0, 6.28), p2 = U.rand(0, 6.28), p3 = U.rand(0, 6.28), ox = U.rand(-0.14, 0.14) * R, oz = U.rand(-0.1, 0.1) * R, y0 = -1.5, nv = seg * rings + 1, N = new Float32Array(nv * 3), F = [];
      for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
        const rho = 1 - k / rings, th = j / seg * 6.2832, rr = R * rho * (1 + rho * (0.17 * Math.sin(2 * th + p1) + 0.1 * Math.sin(3 * th + p2)));
        const bell = 0.5 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * rho), 0.85) + 0.5 * (1 - rho);
        P.push(x + Math.cos(th) * rr + ox * (1 - rho), y0 + H * bell * (1 + 0.42 * Math.sin(3 * th + p3) * rho * (1 - rho)), z + Math.sin(th) * rr + oz * (1 - rho));
      }
      P.push(x + ox, y0 + H, z + oz);
      for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
        const i0 = k * seg + j, i1 = k * seg + (j + 1) % seg;
        if (k === rings - 1) F.push(i0, nv - 1, i1); else F.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
      }
      for (let i = 0; i < F.length; i += 3) {   // smooth normals: every face adds its normal to its three corners
        a.fromArray(P, (v0 + F[i]) * 3); b.fromArray(P, (v0 + F[i + 1]) * 3); c.fromArray(P, (v0 + F[i + 2]) * 3); n.copy(b).sub(a).cross(c.sub(a));
        for (let k = 0; k < 3; k++) { const o = F[i + k] * 3; N[o] += n.x; N[o + 1] += n.y; N[o + 2] += n.z; }
        I.push(v0 + F[i], v0 + F[i + 1], v0 + F[i + 2]);
      }
      for (let i = 0; i < nv; i++) {
        n.fromArray(N, i * 3).normalize(); const up = U.clamp((P[(v0 + i) * 3 + 1] - y0) / H, 0, 1), th = (i % seg) / seg * 6.2832;
        const lit = U.clamp(n.dot(L) * 0.78 + 0.4, 0, 1), sn = snowLine < 0 ? 1 : U.clamp((up + 0.11 * Math.sin(4 * th + p2) - snowLine) / 0.14 + 0.5, 0, 1);
        col.copy(rockS).lerp(rockL, lit).multiplyScalar(0.92 + 0.16 * up).lerp(c2.copy(snowS).lerp(snowL, lit), sn * sn * (3 - 2 * sn));
        col.lerp(hazeC, haze + (1 - haze) * 0.7 * Math.pow(1 - up, 2.6)); K.push(col.r, col.g, col.b);
      }
    };
    const at = (an, r) => [Math.sin(an) * r * sc, -Math.cos(an) * r * sc], row = (count, fn) => { const nn = Math.max(2, Math.round(count * arc / 1.25)); for (let i = 0; i < nn; i++) fn(-arc * 0.97 + i * arc * 1.94 / (opts.full ? nn : nn - 1) + U.rand(-0.06, 0.06), i); };
    row(10, (an, i) => { const h = U.rand(25, 38) * (i % 3 === 1 ? 0.8 : 1) * sc, q = at(an, U.rand(96, 106)); mound(q[0], q[1], h * U.rand(1.2, 1.45), h, 0.24, 0.46, 10, 5);
      const h2 = h * U.rand(0.52, 0.68), q2 = at(an + U.rand(0.07, 0.11) * (i % 2 ? 1 : -1), U.rand(89, 94)); mound(q2[0], q2[1], h2 * 1.5, h2, 0.2, 0.54, 8, 4); });
    row(8, (an) => { const h = U.rand(11, 17) * sc, q = at(an + 0.05, U.rand(74, 82)); mound(q[0], q[1], h * U.rand(1.7, 2.1), h, 0.13, 0.56, 9, 4); });
    if (opts.foothills !== false) row(9, (an) => { const h = U.rand(5.5, 9.5) * sc, q = at(an - 0.04, U.rand(58, 66)); mound(q[0], q[1] , h * U.rand(1.8, 2.3), h, 0.1, -1, 10, 4); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); geo.setIndex(I);
    return E.mesh(geo, E.basic(0xffffff, { vertexColors: true, fog: false }));
  };
  /** A label board drawn on a canvas: emoji + title. Returns a Mesh (plane, unlit). */
  S.sign = function (emoji, title, color, w, h) {
    w = w || 2.6; h = h || 1.6;
    // mipmaps + anisotropy: the board stays readable when it is small or seen at an angle (it used to shimmer into mush)
    const tex = E.canvasTex(768, 480, (g) => drawSign(g, emoji, title, color));
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy());
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
    m.userData.redraw = () => { drawSign(tex.sdCanvas.getContext("2d"), emoji, title, color); tex.needsUpdate = true; };
    return m;
  };
  function drawSign(g, emoji, title, color) {
    const W = 320, H = 200, sc = g.canvas.width / W; g.setTransform(sc, 0, 0, sc, 0, 0); g.clearRect(0, 0, W, H);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const col = new THREE.Color(color == null ? 0xffffff : color), hi = "#" + col.clone().lerp(new THREE.Color(0xffffff), 0.55).getHexString(), lo = "#" + col.clone().multiplyScalar(0.9).getHexString();
    rr(4, 4, W - 8, H - 8, 34); g.fillStyle = "#1d2b4f"; g.fill();
    rr(12, 11, W - 24, H - 25, 27); const gr = g.createLinearGradient(0, 11, 0, H - 14); gr.addColorStop(0, hi); gr.addColorStop(0.55, U.hex(col.getHex())); gr.addColorStop(1, lo); g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    // snow piled along the top edge, with a soft blue underside
    const snowTop = (dy, fill) => { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 30 + dy); for (let i = 0; i < 7; i++) { const x0 = 8 + i * 44; g.quadraticCurveTo(x0 + 22, 44 + dy + (i % 3) * 5, x0 + 44, 28 + dy + ((i + 1) % 2) * 5); } g.lineTo(W, 0); g.closePath(); g.fillStyle = fill; g.fill(); };
    snowTop(4, "rgba(120,160,215,.45)"); snowTop(0, "#ffffff");
    g.restore();
    rr(12, 11, W - 24, H - 25, 27); g.lineWidth = 2.5; g.strokeStyle = "rgba(255,255,255,.75)"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const text = (s, y, px, max) => { g.font = "800 " + px + "px SDDigits, Sniglet, 'Trebuchet MS', sans-serif"; g.lineWidth = px * 0.24; g.strokeStyle = "rgba(255,255,255,.92)"; g.strokeText(s, W / 2, y, max); g.fillStyle = "#1d2b4f"; g.fillText(s, W / 2, y, max); };
    if (!emoji) { text(title, 116, 78, W - 54); return; }
    const emo = (px, x, y) => { g.font = px + "px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif"; g.fillStyle = "#1d2b4f"; g.fillText(emoji, x, y); };
    const fits = (s, px, max) => { g.font = "800 " + px + "px SDDigits, Sniglet, 'Trebuchet MS', sans-serif"; return g.measureText(s).width <= max; };
    // short titles: big emoji over one big line. Long ones: smaller emoji over two big lines (never squeezed thin).
    if (fits(title, 42, W - 52) || title.indexOf(" ") < 0) { emo(88, W / 2, 92); text(title, 158, 42, W - 52); return; }
    const words = title.split(" "); let best = null;
    g.font = "800 40px SDDigits, Sniglet, 'Trebuchet MS', sans-serif";
    for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), w = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || w < best.w) best = { a, b, w }; }
    const px = Math.max(26, Math.min(44, Math.floor(40 * (W - 52) / Math.max(1, best.w))));
    const lp = Math.min(px, 42); emo(66, W / 2, 73); text(best.a, 124, lp, W - 52); text(best.b, 124 + lp * 1.0, lp, W - 52);
  }
  /** A sign on its post, with a wooden backing and snow on top. Returns a Group; userData.board is the S.sign plane. */
  S.signpost = function (emoji, title, color) {
    const g = new THREE.Group();
    g.add(E.mesh(G("signframe", () => {
      const P = [{ g: cyl(0.13, 0.17, 2.6, 8), c: 0x5f3d24, c2: 0x8d5c36, p: [0, 1.3, -0.02] }, { g: box(2.68, 1.68, 0.14), c: 0x84552f, c2: 0xb98350, p: [0, 2.5, 0.07] }, snowPart(dome(0.5, 9, 3), [0, 0, 0], [1, 0.34, 1])];
      [[-0.85, 0.3], [-0.2, 0.36], [0.5, 0.32], [1.0, 0.24]].forEach(([x, r]) => P.push(snowPart(ball(r, 7, 4), [x, 3.36, 0.07], [1.5, 0.42, 0.5])));
      return E.merge(P);
    }), VM()));
    const board = S.sign(emoji, title, color); board.position.set(0, 2.5, 0.155); g.add(board); g.userData.board = board;
    return g;
  };
  /** Snowy picket fence along x, centered. len in units. */
  S.fence = function (len) {
    len = len || 6; const n = Math.max(2, Math.round(len / 1.25) + 1), P = [];
    for (let i = 0; i < n; i++) { const x = -len / 2 + i * len / (n - 1);
      P.push({ g: box(0.2, 1.25, 0.2), c: 0x5f3d24, c2: 0x9a6a3e, p: [x, 0.62, 0] }, snowPart(dome(0.2, 8, 4), [x, 1.24, 0], [1, 0.75, 1]), snowPart(dome(0.34, 8, 3), [x, 0, 0], [1, 0.4, 1])); }
    [0.48, 0.95].forEach((y) => { P.push({ g: box(len, 0.15, 0.09), c: 0x8d5c36, p: [0, y, 0.02] }, snowPart(box(len - 0.3, 0.07, 0.13), [0, y + 0.1, 0.02])); });
    return E.mesh(E.merge(P), VM());
  };
  /** Rock with snow on top. */
  S.rock = function (s) {
    const m = E.mesh(G("rock", () => E.merge([{ g: new THREE.DodecahedronGeometry(0.6, 0), c: 0x6f7b93, c2: 0xa3aec2, p: [0, 0.3, 0], s: [1.2, 0.8, 1] }, { g: new THREE.DodecahedronGeometry(0.4, 0), c: 0x6f7b93, c2: 0x98a4ba, p: [0.55, 0.18, 0.2], r: [0.4, 1, 0] },
      snowPart(dome(0.56, 9, 4), [-0.02, 0.5, 0], [1.2, 0.55, 1]), snowPart(dome(0.3, 8, 3), [0.55, 0.36, 0.2], [1, 0.6, 1])])), VM());
    m.scale.setScalar(s || 1); return m;
  };
  /** Round evergreen bush with snow. */
  S.bush = function (s) {
    const m = E.mesh(G("bush", () => { const P = []; [[0, 0.42, 0, 0.62], [0.55, 0.3, 0.1, 0.45], [-0.5, 0.32, 0.05, 0.48]].forEach(([x, y, z, r]) => { P.push({ g: ball(r, 9, 7), c: 0x1f5c44, c2: 0x3f9c70, p: [x, y, z] }, snowPart(dome(r * 0.8, 9, 3), [x, y + r * 0.52, z], [1, 0.5, 1])); }); return E.merge(P); }), VM());
    m.scale.setScalar(s || 1); return m;
  };
  /** Frozen pond disc (unlit, soft streaks). */
  S.ice = function (r) {
    const k = "scn.iceMat"; if (!S[k]) { const t = E.canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, "#d8f1ff"); gr.addColorStop(0.8, "#a9d8f4"); gr.addColorStop(1, "#8fc6ea"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineCap = "round"; [[30, 40, 26, 3], [70, 30, 16, 2], [80, 84, 30, 3], [36, 92, 14, 2]].forEach(([x, y, l, w]) => { g.lineWidth = w; g.beginPath(); g.moveTo(x, y + l * 0.45); g.lineTo(x + l, y); g.stroke(); }); }); S[k] = new THREE.MeshBasicMaterial({ map: t }); S[k].userData.shared = true; }
    const m = E.mesh(G("ice", () => new THREE.CircleGeometry(1, 40)), S[k]); m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.scale.setScalar(r || 4); return m;
  };
  /** Trodden path with footprints (a flat strip along z, unlit, see-through edges). */
  S.path = function (w, len) {
    const k = "scn.pathMat"; if (!S[k]) { const t = E.canvasTex(128, 512, (g) => {
      for (let i = 0; i < 90; i++) { const y = 20 + i * 5.3, x = 64 + Math.sin(i * 0.7) * 5, r = 34 + Math.sin(i * 1.9) * 6, gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, "rgba(176,202,236,.16)"); gr.addColorStop(1, "rgba(176,202,236,0)"); g.fillStyle = gr; g.fillRect(0, y - r, 128, r * 2); }
      for (let i = 0; i < 15; i++) { const y = 34 + i * 31, x = 64 + (i % 2 ? 11 : -11); g.fillStyle = "rgba(120,155,205,.5)"; g.beginPath(); g.ellipse(x, y, 6.5, 10, 0, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.ellipse(x, y + 4, 5.5, 6.5, 0, 0, 7); g.fill(); }
    }); S[k] = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }); S[k].userData.shared = true; }
    const m = E.mesh(new THREE.PlaneGeometry(w || 2.8, len || 8), S[k]); m.rotation.x = -Math.PI / 2; m.position.y = 0.015; return m;
  };
  /** Drifting smoke puffs (GPU-animated points; put it on top of a chimney or a cocoa pot). size ~ puff size, rise ~ height. */
  S.smoke = function (size, rise) {
    const n = 10, seeds = new Float32Array(n), geo = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) seeds[i] = i / n + U.rand(0, 0.05);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
    const m = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: E.uTime, uScale: E.uPointScale, uSize: { value: size || 1 }, uRise: { value: rise || 4.5 } }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uTime; uniform float uScale; uniform float uSize; uniform float uRise; attribute float seed; varying float vA;\nvoid main(){ float k = fract(uTime * 0.09 + seed); vec3 p = vec3(sin(k * 5.0 + seed * 20.0) * 0.3 * k + k * k * 1.6, k * uRise, cos(seed * 30.0) * 0.25 * k) * uSize;\n vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(90.0, (0.55 + k * 1.5) * uSize * uScale / max(0.1, -mv.z)); vA = smoothstep(0.0, 0.1, k) * (1.0 - k) * (1.0 - k) * 0.8; }",
      fragmentShader: "varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; gl_FragColor = vec4(mix(vec3(0.8, 0.85, 0.94), vec3(1.0), smoothstep(0.3, -0.5, d.y)), smoothstep(1.0, 0.45, r) * vA); }"
    }));
    m.frustumCulled = false; m.renderOrder = 4; return m;
  };
  /** Lamp post with a warm glow. */
  S.lamp = function () {
    const g = new THREE.Group();
    g.add(E.mesh(G("lamp", () => E.merge([{ g: cyl(0.07, 0.1, 3.0, 7), c: 0x252e45, c2: C.iron, p: [0, 1.5, 0] }, { g: cyl(0.16, 0.2, 0.3, 8), c: C.iron, p: [0, 0.15, 0] }, { g: cyl(0.2, 0.12, 0.12, 6), c: C.iron, p: [0, 3.02, 0] }, { g: cone(0.36, 0.3, 6), c: C.iron, p: [0, 3.68, 0] },
      snowPart(dome(0.3, 8, 3), [0, 3.74, 0], [1, 0.6, 1]), snowPart(dome(0.4, 8, 3), [0, 0, 0], [1, 0.4, 1])])), VM()));
    g.add(E.mesh(G("lampglass", () => cyl(0.2, 0.15, 0.46, 6)), E.basic(0xfff0b8), 0, 3.3, 0));
    const sp = new THREE.Sprite(S["scn.lampSpr"] || (S["scn.lampSpr"] = Object.assign(new THREE.SpriteMaterial({ map: halo(), color: 0xffdf9a, transparent: true, opacity: 0.6, depthWrite: false }), { userData: { shared: true } })));
    sp.scale.setScalar(2.6); sp.position.y = 3.3; g.add(sp);
    return g;
  };
  /** Little wooden sled. */
  S.sled = function () {
    return E.mesh(G("sled", () => { const P = []; [-0.3, 0, 0.3].forEach((x) => P.push({ g: box(0.26, 0.06, 1.5), c: x ? 0xd93a48 : 0xe8554f, p: [x, 0.3, 0] })); [-0.36, 0.36].forEach((x) => { P.push({ g: box(0.06, 0.06, 1.7), c: 0x8d5c36, p: [x, 0.03, 0] }, { g: box(0.05, 0.26, 0.06), c: 0x8d5c36, p: [x, 0.16, 0.5] }, { g: box(0.05, 0.26, 0.06), c: 0x8d5c36, p: [x, 0.16, -0.5] }); }); P.push({ g: box(0.86, 0.05, 0.08), c: 0x8d5c36, p: [0, 0.26, 0.5] }, { g: box(0.86, 0.05, 0.08), c: 0x8d5c36, p: [0, 0.26, -0.5] }); return E.merge(P); }), VM());
  };
  /** Friendly snowman decoration, about 2.2 tall. */
  S.snowman = function () {
    const g = new THREE.Group();
    g.add(E.mesh(G("snowman", () => {
      const P = [{ g: ball(0.7, 14, 10), c: 0xc9dcf3, c2: 0xffffff, p: [0, 0.58, 0], s: [1, 0.92, 1] }, { g: ball(0.5, 14, 10), c: 0xd3e3f6, c2: 0xffffff, p: [0, 1.38, 0] }, { g: ball(0.37, 14, 10), c: 0xdce9f8, c2: 0xffffff, p: [0, 2.0, 0] },
        { g: cone(0.07, 0.34, 7), c: 0xff8a3d, p: [0, 2.0, 0.5], r: [Math.PI / 2, 0, 0] }, { g: new THREE.TorusGeometry(0.3, 0.1, 6, 14), c: C.berry, p: [0, 1.76, 0], r: [Math.PI / 2, 0, 0] }, { g: box(0.17, 0.5, 0.08), c: 0xc22f3e, p: [0.2, 1.52, 0.42], r: [0, 0, 0.15] },
        { g: cyl(0.3, 0.3, 0.06, 12), c: C.ink, p: [0, 2.3, 0] }, { g: cyl(0.2, 0.22, 0.3, 12), c: C.ink, p: [0, 2.46, 0] }, { g: cyl(0.225, 0.225, 0.07, 12), c: C.berry, p: [0, 2.36, 0] }];
      [-1, 1].forEach((s) => { P.push({ g: ball(0.045, 6, 5), c: C.ink, p: [s * 0.13, 2.1, 0.33] }, { g: cyl(0.025, 0.035, 0.75, 5), c: 0x5f3d24, p: [s * 0.78, 1.55, 0], r: [0, 0, -s * 1.0] }); });
      [1.5, 1.28, 1.06].forEach((y, i) => P.push({ g: ball(0.05, 6, 5), c: C.ink, p: [0, y, 0.49 - Math.abs(i - 1) * 0.04 + (i === 1 ? 0.01 : 0)] }));
      return E.merge(P);
    }), VM()));
    g.add(E.blobShadow(0.95));
    return g;
  };
  /** A few little birds circling in the distance. Returns a Group that animates itself. */
  S.birds = function (n) {
    const g = new THREE.Group(), geo = G("bird", () => { const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.2, 0, 0, -0.16, 0.62, 0.2, 0.02, 0, 0, 0.2, -0.62, 0.2, 0.02, 0, 0, -0.16], 3)); return b; }), list = [];
    for (let i = 0; i < (n || 3); i++) { const m = E.mesh(geo, E.basic(0x3b4a70, { side: THREE.DoubleSide })); g.add(m); list.push({ m, ph: i * 2.1 + U.rand(0, 1), r: 5 + i * 2.2, y: i * 0.8, sp: 0.32 + i * 0.05 }); }
    const place = (t) => list.forEach((b) => { const a = t * b.sp + b.ph; b.m.position.set(Math.cos(a) * b.r, b.y + Math.sin(a * 2.3) * 0.5, Math.sin(a) * b.r * 0.45); b.m.rotation.y = -a; b.m.scale.y = Math.sin(t * 8 + b.ph) * 1.4 + 0.3; });
    place(0); if (!E.reduceMotion) E.animate(g, (dt, t) => place(t));
    return g;
  };

  /** Cozy house front with porch, glowing windows, string lights and chimney smoke. About 10 wide, faces +z. */
  S.house = function () {
    const g = new THREE.Group(), W = 10, Hh = 4.6, D = 5, F = D / 2, RH = 3.2, P = [], L = [], HL = [];
    const wallLo = 0x93352f, wallHi = 0xc9554a, lightCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d];
    P.push({ g: box(W + 0.24, 0.5, D + 0.24), c: 0x6f7b93, c2: C.stone, p: [0, 0.25, 0] });
    P.push({ g: box(W, Hh, D), c: wallLo, c2: wallHi, p: [0, Hh / 2, 0] });
    const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: wallHi, c2: 0xb5483f, p: [0, Hh, -F] });
    for (let y = 1.0; y < Hh; y += 0.6) P.push({ g: box(W - 0.1, 0.045, 0.04), c: 0x8a302b, p: [0, y, F + 0.005] });
    [-1, 1].forEach((s) => P.push({ g: box(0.24, Hh, 0.24), c: 0xd9d2c4, c2: C.trim, p: [s * W / 2, Hh / 2, F] }));
    // roof: two slabs, thick snow on top, soft lumps and icicles along the front edge
    const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 1.0;
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [s * (d * ca + n * sa), Hh + RH - d * sa + n * ca, z];   // d = distance down the slope, n = lift off the roof
      P.push({ g: box(len, 0.22, D + 1.3), c: 0x4a2c2c, c2: 0x6a4038, p: at(len / 2 - 0.08, 0.12, 0), r: [0, 0, -s * ang] });
      P.push({ g: box(len + 0.1, 0.34, D + 1.5), c: C.snowLo, c2: 0xffffff, p: at(len / 2 - 0.1, 0.4, 0), r: [0, 0, -s * ang] });
      for (let i = 0; i < 6; i++) { const d = 0.6 + i * (len - 0.9) / 5; P.push(snowPart(ball(0.5, 8, 6), at(d, 0.42, F + 0.72), [1.0, 0.52, 0.5], [0, 0, -s * ang])); }
      P.push(snowPart(ball(0.42, 8, 6), at(len - 0.1, 0.36, 0), [0.7, 0.6, (D + 1.5) / 0.84], [0, 0, -s * ang]));
      for (let i = 0; i < 7; i++) { const d = 1.0 + i * (len - 1.3) / 6, h = 0.3 + ((i * 7) % 5) * 0.09, q = at(d, 0.0, F + 0.6); P.push({ g: cone(0.07, h, 5), c: 0xe9f6ff, c2: 0xa9d6f5, p: [q[0], q[1] - h / 2, q[2]], r: [Math.PI, 0, 0] }); }
      for (let i = 0; i < 8; i++) { const q = at(0.75 + i * (len - 1.5) / 7, -0.2, F + 0.12); L.push({ g: ball(0.1, 7, 5), c: lightCols[(i + (s > 0 ? 2 : 0)) % 5], p: [q[0], q[1] - 0.12 - (i % 2) * 0.05, q[2]] }); }
    });
    P.push(snowPart(cyl(0.36, 0.36, D + 1.5, 8), [0, Hh + RH + 0.42, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));
    // chimney
    P.push({ g: box(0.95, 2.3, 0.95), c: 0x7d4035, c2: C.brick, p: [2.7, Hh + 2.5, -0.6] }, { g: box(1.2, 0.22, 1.2), c: C.stone, p: [2.7, Hh + 3.72, -0.6] }, snowPart(dome(0.6, 9, 4), [2.7, Hh + 3.8, -0.6], [1, 0.55, 1]));
    // porch: deck, step, posts, little roof with snow
    P.push({ g: box(3.5, 0.3, 1.9), c: 0x6e4627, c2: 0x9a6a3e, p: [0, 0.15, F + 0.95] }, { g: box(2.5, 0.15, 0.55), c: 0x8d5c36, p: [0, 0.075, F + 2.15] }, snowPart(box(2.3, 0.07, 0.4), [0, 0.17, F + 2.15]));
    [-1, 1].forEach((s) => { P.push({ g: box(0.2, 3.2, 0.2), c: 0xd9d2c4, c2: C.trim, p: [s * 1.6, 1.9, F + 1.72] }, snowPart(dome(0.6, 9, 3), [s * 2.0, 0, F + 1.5], [1, 0.5, 1.3])); });
    P.push({ g: box(3.8, 0.16, 2.1), c: 0x4a2c2c, c2: 0x6a4038, p: [0, 3.62, F + 0.98], r: [0.2, 0, 0] }, { g: box(3.95, 0.3, 2.2), c: C.snowLo, c2: 0xffffff, p: [0, 3.84, F + 1.0], r: [0.2, 0, 0] });
    [-1.4, -0.5, 0.45, 1.35].forEach((x, i) => P.push(snowPart(ball(0.5, 8, 6), [x, 3.66, F + 2.05], [1.0, 0.5 + (i % 2) * 0.1, 0.45])));
    // door, wreath, lantern
    P.push({ g: box(1.9, 2.95, 0.1), c: C.trim, p: [0, 1.77, F + 0.03] }, { g: box(1.5, 2.65, 0.14), c: 0x1f5245, c2: 0x37806a, p: [0, 1.65, F + 0.06] }, { g: box(1.1, 0.9, 0.17), c: 0x2a6b59, p: [0, 0.95, F + 0.06] }, { g: ball(0.09, 7, 5), c: C.gold, p: [0.55, 1.5, F + 0.2] });
    L.push({ g: box(0.95, 0.5, 0.16), c: 0xffd27a, c2: 0xfff1c0, p: [0, 2.55, F + 0.07] });
    P.push({ g: new THREE.TorusGeometry(0.36, 0.13, 7, 14), c: 0x24644a, c2: 0x3f9c70, p: [0, 1.85, F + 0.2] }, { g: ball(0.1, 6, 5), c: C.berry, p: [-0.09, 1.5, F + 0.3], s: [1.3, 0.8, 0.7] }, { g: ball(0.1, 6, 5), c: C.berry, p: [0.09, 1.5, F + 0.3], s: [1.3, 0.8, 0.7] });
    [[0.3, 2.05], [-0.33, 1.95], [0.1, 2.2]].forEach(([x, y]) => P.push({ g: ball(0.055, 5, 4), c: 0xff5a5a, p: [x, y, F + 0.32] }));
    P.push({ g: box(0.06, 0.06, 0.3), c: C.iron, p: [1.3, 2.75, F + 0.15] }, { g: cone(0.17, 0.14, 4), c: C.iron, p: [1.3, 2.72, F + 0.3] });
    L.push({ g: box(0.2, 0.3, 0.2), c: 0xffc35e, c2: 0xfff1c0, p: [1.3, 2.5, F + 0.3] }); HL.push([1.3, 2.5, F + 0.45, 1.5, 0xffc880]);
    // windows: frame, warm panes, muntins, shutters, snowy sill
    [-1, 1].forEach((s) => {
      const x = s * 3.25, y = 2.75;
      P.push({ g: box(2.0, 1.72, 0.12), c: C.trim, p: [x, y, F + 0.03] }, { g: box(0.09, 1.4, 0.2), c: C.trim, p: [x, y, F + 0.03] }, { g: box(1.7, 0.09, 0.2), c: C.trim, p: [x, y + 0.1, F + 0.03] });
      L.push({ g: box(1.7, 1.4, 0.16), c: 0xffa94e, c2: 0xffefb0, p: [x, y, F + 0.03] });
      [-1, 1].forEach((k) => P.push({ g: box(0.42, 1.72, 0.1), c: 0x1f5245, c2: 0x37806a, p: [x + k * 1.23, y, F + 0.04] }));
      P.push({ g: box(2.3, 0.14, 0.4), c: C.trim, p: [x, y - 0.93, F + 0.18] }, snowPart(ball(0.5, 9, 5), [x, y - 0.84, F + 0.2], [2.2, 0.22, 0.42]), snowPart(ball(0.5, 9, 5), [x, y + 0.88, F + 0.06], [1.9, 0.12, 0.26]));
      P.push(snowPart(dome(1, 10, 4), [s * 3.4, 0, F + 0.2], [2.3, 0.55, 0.9]), snowPart(dome(1, 10, 4), [s * 5.3, 0, F - 0.4], [1.3, 0.8, 1.6]));
      HL.push([x, y, F + 0.3, 4.2, 0xffb45e], [x * 1.05, 0.07, F + 2.7, 6.5, 0xff9a4a, 1]);   // window glow + its warm pool on the snow
    });
    // attic window
    P.push({ g: cyl(0.6, 0.6, 0.12, 18), c: C.trim, p: [0, Hh + 1.2, F + 0.03], r: [Math.PI / 2, 0, 0] }, { g: box(0.08, 0.95, 0.2), c: C.trim, p: [0, Hh + 1.2, F + 0.03] }, { g: box(0.95, 0.08, 0.2), c: C.trim, p: [0, Hh + 1.2, F + 0.03] });
    L.push({ g: cyl(0.47, 0.47, 0.16, 18), c: 0xffc878, c2: 0xfff3c4, p: [0, Hh + 1.2, F + 0.03], r: [Math.PI / 2, 0, 0] }); HL.push([0, Hh + 1.2, F + 0.3, 2.4, 0xffb45e]);
    g.add(E.mesh(E.merge(P), VM()));
    g.add(E.mesh(E.merge(L), E.basic(0xffffff, { vertexColors: true })));
    const hm = E.mesh(E.merge(HL.map(([x, y, z, s, c, flat]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s, r: flat ? [-Math.PI / 2, 0, 0] : null }))), haloMat()); hm.renderOrder = 3; g.add(hm);
    const sm = S.smoke(1.1, 5); sm.position.set(2.7, Hh + 4.1, -0.6); g.add(sm);
    const sh = shMesh([shPart(0, 0, F + 0.6, 1, 0, W * 1.5, 5.2, 0.8), shPart(0, W / 2 + 2.2, 1.2, SUN_SH[0], SUN_SH[1], 9.5, D + 5, 0.62)]); g.add(sh);   // contact + the house's shadow on its far side
    return g;
  };
  SD.Scenery = S;

  /* =========================================================
     The hub
     ========================================================= */
  /* KID_HOME: dress-up spot by the porch (kept clear of the porch posts). KID_YARD: where the kid stands in the yard,
     between the Sled Hill and Ice Fishing signs so no post seems to grow out of the kid's head. */
  const Hub = { KID_HOME: [0.4, -2.6], KID_YARD: [1.75, 4.4] };
  const CAM = [[0, 7.2, 15.5], [0, 1.5, -0.6]];
  let state = null;

  /** Build the yard and wire up taps. onPick(gameId) when a sign is chosen. */
  Hub.enter = function (kid, onPick, opts) {
    opts = opts || {};
    E.clearWorld(); E.snowAt(0, -4); E.resetFog(); kid.poseHook = null;
    const W = E.world;
    W.add(S.ground(90)); W.add(S.mountains());
    const house = S.house(); house.position.set(0, 0, -8); W.add(house);
    // rolling hills behind, drifts around the yard (kept off the walking area)
    W.add(S.drifts([[-27, -24, 22, 5.5, 13], [25, -26, 24, 6.5, 13], [0, -34, 34, 4.5, 12], [-36, -6, 13, 3.6, 17], [36, -4, 13, 3.8, 17], [-13, -17, 9, 2.2, 6], [14, -18, 10, 2.4, 6],
      [-7.2, -3.9, 2.0, 0.6, 1.1], [7.6, -3.9, 2.2, 0.7, 1.2], [-19.5, 3, 3.4, 1.1, 2.6], [19.5, 2.5, 3.2, 1.0, 2.4], [-20, 10, 5, 1.2, 3], [20.5, 10, 5, 1.3, 3], [-23, -4, 5, 1.6, 4], [23, -5, 5, 1.7, 4]]));
    const trees = [[-11.5, -8, 1.25], [-15, -2.5, 1.0], [12, -7.5, 1.35], [15.5, -1.5, 0.95], [-8.5, -14, 1.5], [9, -14.5, 1.3], [-19, -9, 1.55], [19.5, -10, 1.45], [-18.5, 5.5, 1.1], [18.5, 5.5, 1.05],
      [-25, -16, 1.7], [25.5, -17, 1.8], [-15, -21, 1.6], [16, -22, 1.5], [-31, -8, 1.6], [31, -9, 1.5], [-3.5, -22, 1.3], [4.5, -23, 1.45], [-21.5, 1.5, 1.2], [24.5, 0.5, 1.25]];
    W.add(S.forest(trees));
    [-1, 1].forEach((s) => { const f = S.fence(7.5); f.position.set(s * 9.3, 0, -5.4); W.add(f); const b = S.bush(1.05); b.position.set(s * 3.3, 0, -4.7); b.rotation.y = s; W.add(b); });
    const lamp = S.lamp(); lamp.position.set(-6.2, 0, -4.2); W.add(lamp);
    const man = S.snowman(); man.position.set(6.2, 0, -2.6); man.rotation.y = -0.3; W.add(man);
    const sled = S.sled(); sled.position.set(11.6, 0.62, -5.05); sled.rotation.set(-1.2, 0.5, 0.1); W.add(sled);
    [[-13.2, 4.6, 1.2, 0.5], [13.6, 4.2, 1.0, 2.2], [-16.5, -5.4, 0.9, 4]].forEach(([x, z, s, r]) => { const k = S.rock(s); k.position.set(x, 0, z); k.rotation.y = r; W.add(k); });
    const path = S.path(3.0, 8.6); path.position.set(0, 0.015, -0.2); W.add(path);
    const birds = S.birds(3); birds.position.set(9.5, 3.5, -22); birds.scale.setScalar(0.7); W.add(birds);   // over the right hills, below the HUD band and clear of its pills
    // signs, one per game, in an arc
    const games = opts.noSigns ? [] : SD.Games.list(), n = games.length, signs = [], shadows = [[-6.2, -4.2, 0.6], [11.4, -4.9, 1.0, 0.5], [-13.2, 4.6, 1.2, 0.9], [13.6, 4.2, 1.0, 0.8], [-3.3, -4.6, 1.3, 0.8], [3.3, -4.6, 1.3, 0.8]];
    games.forEach((gm, i) => {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5, x = t * 14.4, z = -1.3 + 3.4 * Math.pow(t * 2, 2);
      const grp = S.signpost(gm.icon, gm.name, gm.color); grp.position.set(x, 0, z); grp.scale.setScalar(1.1); W.add(grp);   // a bit bigger: readable at 1366
      grp.rotation.y = Math.atan2(CAM[0][0] - x, CAM[0][2] - z) * 0.6;
      shadows.push([x, z + 0.1, 0.75, 0.5]);
      signs.push({ id: gm.id, grp, board: grp.userData.board, ph: i * 1.3 });
    });
    W.add(S.shadows(shadows));
    if (document.fonts) document.fonts.ready.then(() => signs.forEach((s) => s.board.userData.redraw && s.board.userData.redraw()));
    if (opts.noSigns) kid.place(0, Hub.KID_YARD[1], 0); else kid.place(Hub.KID_YARD[0], Hub.KID_YARD[1], 0);   // title screen keeps the kid centered
    E.setCamera(CAM[0], CAM[1], true);
    const upd = E.onUpdate((dt, t) => {
      // a sign standing between a close-up camera and the kid (the closet view) steps out of the way
      const c = E.camera.position, k = kid.root.position, dx = k.x - c.x, dz = k.z - c.z, len2 = dx * dx + dz * dz || 1, close = len2 < 90;
      signs.forEach((s) => {
        const p = s.grp.position, u = U.clamp(((p.x - c.x) * dx + (p.z - c.z) * dz) / len2, 0, 1);
        s.grp.visible = !(close && Math.hypot(p.x - c.x - dx * u, p.z - c.z - dz * u) < 2.3);
        if (!E.reduceMotion) s.grp.rotation.z = Math.sin(t * 1.4 + s.ph) * 0.014;
      });
    });
    let busy = false;
    E.pointerHandler = (e) => {
      if (e.type !== "down" || busy) return;
      const h = e.hit(signs.map((s) => s.grp));
      if (h) { let o = h.object; const s = signs.find((x) => { let p = o; while (p) { if (p === x.grp) return true; p = p.parent; } return false; }); if (s) Hub.go(s.id); return; }
      const p = e.ground(); if (p && Math.abs(p.x) < 16 && p.z > -5 && p.z < 9) kid.walkTo(p.x, p.z);
    };
    /** Walk to a sign, then start its game. */
    Hub.go = async function (id) {
      if (busy) return; busy = true; SD.A.unlock(); SD.A.sfx.tap();
      const s = signs.find((x) => x.id === id);
      if (s) { await kid.walkTo(s.grp.position.x * 0.92, s.grp.position.z + 1.3); kid.faceTo(Math.PI); kid.react("hop"); await U.sleep(350); }
      onPick(id);
    };
    state = { upd, signs };
  };
  Hub.exit = function () { if (!state) return; E.offUpdate(state.upd); E.pointerHandler = null; state = null; };

  SD.Hub = Hub;
})(window.SD);
