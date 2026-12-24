/* Snow Day core: shared scenery pieces (SD.Scenery) and the hub: the yard outside the kid's house
   where signs lead to each mini-game. Games should build their worlds from SD.Scenery parts so
   everything matches and stays cheap to draw. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;
  if (!E.ok) return;
  const C = {
    snow: 0xf4f9ff, snowShade: 0xc8daf0, ice: 0xbfe3f7, pine: 0x2f7d5b, pineD: 0x24644a, bark: 0x7a4a2e,
    wood: 0xa8703f, woodD: 0x7d5230, red: 0xb9473b, roof: 0x5b3a3a, ink: 0x1d2b4f, glow: 0xffe7a3,
    snowLo: 0xb9cee8, stone: 0x8f99ad, iron: 0x34405c, door: 0x2c6b58, trim: 0xf6f1e7, brick: 0x9a5546,
    berry: 0xd93a48, gold: 0xffcf4a
  };
  const S = { C };
  const G = (k, f) => E.geo("scn." + k, f);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d),
    ball = (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6),
    dome = (r, a, b) => new THREE.SphereGeometry(r, a || 10, b || 5, 0, Math.PI * 2, 0, Math.PI / 2),
    cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8),
    cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 8);

  /* Everything static is merged into one vertex-colored mesh per prop (E.merge): one draw call each. */
  const VM = () => E.vmat({ sparkle: false }), VM2 = () => E.vmat({ sparkle: false, side: THREE.DoubleSide }), VMS = () => E.vmat({ sparkle: false, sway: true, foliage: true, rim: 1.1 });
  const VMF = () => E.vmat({ sparkle: false, foliage: true, rim: 1.1 });
  const VMW = () => E.vmat({ sparkle: false, wood: true });
  const VMSt = () => E.vmat({ sparkle: false, stone: true });
  const VMG = () => E.vmat({ sparkle: false, gloss: 1.5, spec: 1.4 });
  const VMIron = () => E.vmat({ sparkle: false, gloss: 1.2, spec: 0.9 });
  const VMD = () => E.vmat({ sparkle: true, detail: true });   // open snow (drifts, banks): adds the snow surface relief
  const SNOW_HI = 0xf1f6fd;   // snow tops a touch below pure white: no blown-out snow on the plain tier either
  const snowPart = (g, p, s, r) => ({ g, c: C.snowLo, c2: SNOW_HI, p, s, r });

  let glowTex = null, glowPoolTexture = null;
  const halo = () => glowTex || (glowTex = E.canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.24, "rgba(255,255,255,.68)");
    r.addColorStop(0.52, "rgba(255,255,255,.26)");
    r.addColorStop(0.78, "rgba(255,255,255,.06)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  }));
  const getGlowPoolTex = () => {
    if (!glowPoolTexture) {
      glowPoolTexture = E.canvasTex(128, 128, (g) => {
        const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        r.addColorStop(0, "rgba(255,232,168,1)");
        r.addColorStop(0.22, "rgba(255,204,116,.72)");
        r.addColorStop(0.48, "rgba(255,172,76,.30)");
        r.addColorStop(0.76, "rgba(255,146,54,.07)");
        r.addColorStop(1, "rgba(255,135,44,0)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      });
      glowPoolTexture.minFilter = THREE.LinearFilter;
      glowPoolTexture.generateMipmaps = false;
      glowPoolTexture.userData = { shared: true };
    }
    return glowPoolTexture;
  };
  Object.defineProperty(S, "glowPoolTex", { get: getGlowPoolTex, enumerable: true });

  /* Shared warm glow & halo materials: react smoothly to twilight (E.nightFactor) while keeping userData.shared = true
     so Town's Baker can still merge glowing windows and subtle window halos into single chunk meshes. */
  const GLOW_DAY = new THREE.Color(0xf6dfa8), GLOW_NIGHT = new THREE.Color(0xffea9e), HALO_DAY = new THREE.Color(0xffffff), HALO_NIGHT = new THREE.Color(0xffcf78);
  const POOL_DAY = new THREE.Color(0xffdca0), POOL_NIGHT = new THREE.Color(0xffc972);
  const MTN_DAY = new THREE.Color(0xffffff), MTN_NIGHT = new THREE.Color(0x5f78c0);
  const TREE_EM_DAY = new THREE.Color(0x142c1e), TREE_EM_NIGHT = new THREE.Color(0x286e48);
  const TREESNOW_EM_DAY = new THREE.Color(0x142038), TREESNOW_EM_NIGHT = new THREE.Color(0x2c5a5c);
  const LAMPGL_EM_DAY = new THREE.Color(0xffe19c), LAMPGL_EM_NIGHT = new THREE.Color(0xffcf6b);
  const holidayTreeFoliageMat = () => {
    const k = "scn.holidayTreeFoliageMat";
    if (!S[k]) {
      S[k] = E.soft(new THREE.MeshLambertMaterial({ color: 0x7fa890, vertexColors: true, emissive: 0x142c1e, emissiveIntensity: 0.16 }), { foliage: true, rim: 1.1, sparkle: false });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  const holidayTreeSnowMat = () => {
    const k = "scn.holidayTreeSnowMat";
    if (!S[k]) {
      S[k] = E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x142038, emissiveIntensity: 0.06 }), { sparkle: false, spec: 0.45 });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  const lampGlassMat = () => {
    const k = "scn.lampGlassMat";
    if (!S[k]) {
      S[k] = E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xffe19c, emissiveIntensity: 0.65 }), { gloss: 1.4, spec: 1.2, sparkle: false });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  const holidayStarMat = () => {
    const k = "scn.holidayStarMat";
    if (!S[k]) {
      S[k] = E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xffb830, emissiveIntensity: 0.45 }), { sparkle: false, gloss: 1.5, spec: 1.4 });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  function getNightFactor() {
    const nf = E.nightFactor;
    if (nf == null) return 0;
    if (typeof nf === "function") return U.clamp(+nf() || 0, 0, 1);
    if (typeof nf === "object" && "value" in nf) return U.clamp(+nf.value || 0, 0, 1);
    return U.clamp(+nf || 0, 0, 1);
  }
  const glowMat = () => {
    const k = "scn.glowMat";
    if (!S[k]) {
      S[k] = new THREE.MeshBasicMaterial({ color: 0xf6dfa8, vertexColors: true });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  const haloMat = () => {
    const k = "scn.haloMat";
    if (!S[k]) {
      S[k] = new THREE.MeshBasicMaterial({
        map: halo(), color: 0xffffff, transparent: true, opacity: 0.03,
        blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false, vertexColors: true
      });
      S[k].userData.shared = true;
      S[k].userData.chunk = 40;
    }
    return S[k];
  };
  const lightPoolMat = () => {
    const k = "scn.lightPoolMat";
    if (!S[k]) {
      S[k] = new THREE.MeshBasicMaterial({
        map: getGlowPoolTex(), color: 0xffdca0, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false, vertexColors: true
      });
      S[k].userData.shared = true;
      S[k].userData.chunk = 60;
    }
    return S[k];
  };
  const mountainMat = () => {
    const k = "scn.mountainMat";
    if (!S[k]) {
      S[k] = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: false });
      S[k].userData.shared = true;
    }
    return S[k];
  };
  const lampSprMat = () => {
    const k = "scn.lampSpr";
    if (!S[k]) {
      S[k] = new THREE.SpriteMaterial({ map: halo(), color: 0xffd78c, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
      S[k].userData.shared = true;
    }
    return S[k];
  };
  const billQuad = () => G("billQuad", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.01, -0.01, -0.01), new THREE.Vector3(0.01, 0.01, 0.01));
    return g;
  });
  const makeGlowBillMat = (key, size, op) => {
    if (!S[key]) {
      S[key] = new THREE.ShaderMaterial({
        uniforms: { map: { value: halo() }, color: { value: new THREE.Color(0xffffff) }, uSize: { value: size }, uOpacity: { value: op } },
        vertexShader: "uniform float uSize; attribute vec3 color; varying vec2 vU; varying vec3 vC; void main(){ vU = uv; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xy += (uv - 0.5) * uSize; gl_Position = projectionMatrix * mv; }",
        fragmentShader: "uniform sampler2D map; uniform vec3 color; uniform float uOpacity; varying vec2 vU; varying vec3 vC; void main(){ vec4 t = texture2D(map, vU); gl_FragColor = vec4(color * vC * t.rgb, t.a * uOpacity); }",
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      S[key].userData.shared = true;
      S[key].userData.chunk = 60;
    }
    return S[key];
  };
  const lampGlowMat = () => makeGlowBillMat("scn.lampGlowMat", 2.6, 0.08);
  const treeBulbGlowMat = () => makeGlowBillMat("scn.treeBulbGlowMat", 0.62, 0.04);
  S.glowMat = glowMat;
  S.haloMat = haloMat;
  S.lightPoolMat = lightPoolMat;

  /** Reusable warm-amber ground light pool: pass (radius, color?) for a single pool mesh, or an array of
      [x, z, radius?, color?, y?] (or { x, z, r, rx, rz, color, y }) to batch many pools into ONE draw call. */
  S.lightPool = function (spec, color) {
    ensureTwilightSync();
    if (Array.isArray(spec)) {
      const parts = [];
      for (let i = 0; i < spec.length; i++) {
        const it = spec[i];
        if (Array.isArray(it)) {
          const r = it[2] || 6;
          parts.push({ g: new THREE.PlaneGeometry(1, 1), c: it[3] != null ? it[3] : 0xffc66e, p: [it[0], it[4] != null ? it[4] : 0.045, it[1]], s: [r, r, 1], r: [-Math.PI / 2, 0, 0] });
        } else if (it) {
          const rx = it.rx != null ? it.rx : (it.r || 6), rz = it.rz != null ? it.rz : (it.r || 6);
          parts.push({ g: new THREE.PlaneGeometry(1, 1), c: it.color != null ? it.color : 0xffc66e, p: [it.x || 0, it.y != null ? it.y : 0.045, it.z || 0], s: [rx, rz, 1], r: [-Math.PI / 2, 0, 0] });
        }
      }
      const m = E.mesh(E.merge(parts), lightPoolMat());
      m.renderOrder = 3; m.userData.noShadow = true;
      return m;
    }
    const r = spec || 6;
    const m = E.mesh(G("lightPool" + r.toFixed(1), () => E.merge([{ g: new THREE.PlaneGeometry(r, r), c: color != null ? color : 0xffc66e, p: [0, 0, 0], r: [-Math.PI / 2, 0, 0] }])), lightPoolMat());
    m.position.y = 0.045; m.renderOrder = 3; m.userData.noShadow = true;
    return m;
  };

  /** Beveled alpine flagstone plaza canvas texture (512x512) with slate-blue-grey tonal variation, dark mortar AO, and frost. */
  S.plazaTex = function () {
    const k = "scn.plazaTex";
    if (S[k]) return S[k];
    if (SD.Assets && SD.Assets.loadTexture) {
      const wt = SD.Assets.loadTexture("assets/textures/plaza_cobble.webp", { repeat: false, flipY: true });
      if (wt) { S[k] = wt; return wt; }
    }
    const N = 512, cx = N / 2, cy = N / 2;
    const t = E.canvasTex(N, N, (g) => {
      g.clearRect(0, 0, N, N);
      const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
      const stones = ["#8294b0", "#7386a4", "#92a4bf", "#697c99", "#9fb0ca", "#7c8eac"];
      // dark mortar bed base
      g.beginPath(); g.arc(cx, cy, 240, 0, Math.PI * 2); g.fillStyle = "#465570"; g.fill();
      for (let ring = 0; ring < 7; ring++) {
        const r0 = 36 + ring * 29, r1 = r0 + 25.5, cnt = 12 + ring * 6;
        for (let i = 0; i < cnt; i++) {
          const a0 = (i / cnt) * Math.PI * 2 + (ring % 2 ? 0.08 : 0), a1 = ((i + 1) / cnt) * Math.PI * 2 - 0.018;
          const idx = ring * 64 + i, col = stones[Math.floor(hash(idx) * stones.length)];
          g.beginPath(); g.arc(cx, cy, r1, a0 + 0.01, a1); g.arc(cx, cy, r0, a1, a0 + 0.01, true); g.closePath();
          g.fillStyle = col; g.fill();
          // upper bevel highlight + lower AO lip
          g.strokeStyle = "rgba(225,238,255,0.28)"; g.lineWidth = 1.6; g.stroke();
          g.beginPath(); g.arc(cx, cy, r1 - 1.5, a0 + 0.015, a1 - 0.01);
          g.strokeStyle = "rgba(28,38,62,0.34)"; g.lineWidth = 2; g.stroke();
          // frosty edge dusting in joints
          if (hash(idx + 91) > 0.52) {
            const am = (a0 + a1) * 0.5, rm = r0 - 1.5;
            g.fillStyle = "rgba(235,245,255,0.28)";
            g.beginPath(); g.ellipse(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, 6, 3, am + 1.57, 0, Math.PI * 2); g.fill();
          }
        }
      }
      const rim = g.createRadialGradient(cx, cy, 212, cx, cy, 254);
      rim.addColorStop(0, "rgba(240,248,255,0)"); rim.addColorStop(0.65, "rgba(240,248,255,0.7)"); rim.addColorStop(1, "rgba(240,248,255,0)");
      g.fillStyle = rim; g.fillRect(0, 0, N, N);
    });
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy());
    t.userData = { shared: true };
    S[k] = t;
    return t;
  };

  let twilightInit = false, lastNf = -1;
  function ensureTwilightSync() {
    if (twilightInit) return;
    twilightInit = true;
    E.onUpdate(() => {
      const nf = getNightFactor();
      if (Math.abs(nf - lastNf) < 0.005) return;
      lastNf = nf;
      if (S["scn.glowMat"]) S["scn.glowMat"].color.copy(GLOW_DAY).lerp(GLOW_NIGHT, nf).multiplyScalar(1 + 0.25 * nf);
      if (S["scn.haloMat"]) {
        S["scn.haloMat"].color.copy(HALO_DAY).lerp(HALO_NIGHT, nf);
        S["scn.haloMat"].opacity = 0.03 + 0.55 * nf;   // by day a halo only bleaches the snow
      }
      if (S["scn.lightPoolMat"]) {
        S["scn.lightPoolMat"].color.copy(POOL_DAY).lerp(POOL_NIGHT, nf);
        S["scn.lightPoolMat"].opacity = 0.22 + 0.50 * nf;
      }
      if (S["scn.mountainMat"]) S["scn.mountainMat"].color.copy(MTN_DAY).lerp(MTN_NIGHT, nf);
      if (S["scn.holidayTreeFoliageMat"]) {
        S["scn.holidayTreeFoliageMat"].emissive.copy(TREE_EM_DAY).lerp(TREE_EM_NIGHT, nf);
        S["scn.holidayTreeFoliageMat"].emissiveIntensity = 0.16 + 0.48 * nf;
      }
      if (S["scn.holidayTreeSnowMat"]) {
        S["scn.holidayTreeSnowMat"].emissive.copy(TREESNOW_EM_DAY).lerp(TREESNOW_EM_NIGHT, nf);
        S["scn.holidayTreeSnowMat"].emissiveIntensity = 0.06 + 0.28 * nf;
      }
      if (S["scn.lampGlassMat"]) {
        S["scn.lampGlassMat"].emissive.copy(LAMPGL_EM_DAY).lerp(LAMPGL_EM_NIGHT, nf);
        S["scn.lampGlassMat"].emissiveIntensity = 0.65 + 0.45 * nf;
      }
      if (S["scn.holidayStarMat"]) S["scn.holidayStarMat"].emissiveIntensity = 0.42 + 0.46 * nf;
      if (S["scn.lampSpr"]) S["scn.lampSpr"].opacity = 0.1 + 0.72 * nf;
      if (S["scn.lampGlowMat"]) S["scn.lampGlowMat"].uniforms.uOpacity.value = 0.08 + 0.8 * nf;
      if (S["scn.treeBulbGlowMat"]) S["scn.treeBulbGlowMat"].uniforms.uOpacity.value = 0.04 + 0.84 * nf;
    });
  }

  /* Fake sun shadows: flat quads on the ground, multiplied over what is under them (snow goes a soft grey-blue, like real
     shade; the tint is the environment's: E.shadowTint, see E.env). */
  const SUN_SH = [0.88, 0.47];
  /** Ground direction [x, z] in which the fake sun shadows fall (the sun is low on the left, a little behind). */
  S.SHADOW_DIR = SUN_SH;
  const shadeMat = () => {
    const k = "scn.shadeMat"; if (S[k]) return S[k];
    const t = E.canvasTex(256, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 62);
      r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.8)");
      r.addColorStop(0.7, "rgba(255,255,255,.26)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      g.save(); g.beginPath(); g.rect(130, 0, 126, 128); g.clip(); g.shadowColor = "#fff"; g.shadowBlur = 13; g.fillStyle = "#fff";
      g.fillRect(187, 104, 10, 22);
      [[112, 62, 46], [78, 34, 39], [46, 8, 31]].forEach(([yb, yt, w]) => {
        g.beginPath(); g.moveTo(192 - w, yb); g.quadraticCurveTo(192, yb + 9, 192 + w, yb); g.lineTo(192, yt); g.closePath(); g.fill(); g.fill();
      });
      g.shadowBlur = 0; g.globalCompositeOperation = "destination-in";
      const fd = g.createLinearGradient(0, 128, 0, 0);
      fd.addColorStop(0, "rgba(0,0,0,1)"); fd.addColorStop(0.5, "rgba(0,0,0,.8)"); fd.addColorStop(1, "rgba(0,0,0,.38)");
      g.fillStyle = fd; g.fillRect(128, 0, 128, 128);
      g.restore();
    });
    t.userData = { shared: true };
    S[k] = new THREE.ShaderMaterial({
      uniforms: { map: { value: t }, tint: E.shadowTint, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 100 } },
      fog: true, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, side: THREE.DoubleSide,
      vertexShader: "attribute vec3 color; uniform float fogNear; uniform float fogFar; varying vec2 vU; varying float vK;\nvoid main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vK = color.r * 0.85 * (1.0 - smoothstep(fogNear, fogFar, -mv.z)); }",
      fragmentShader: "uniform sampler2D map; uniform vec3 tint; varying vec2 vU; varying float vK;\nvoid main(){ gl_FragColor = vec4(mix(vec3(1.0), tint, texture2D(map, vU).a * vK), 1.0); }"
    });
    S[k].userData.shared = true; if (E.ultraHide) E.ultraHide(S[k]);
    return S[k];
  };
  const shQuad = (k) => G("shq" + k, () => {
    const g = new THREE.PlaneGeometry(1, 1);
    if (k) g.translate(0, 0.5, 0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.004 + uv.getX(i) * 0.492 + k * 0.5);
    return g;
  });
  const shPart = (k, x, z, dx, dz, len, wid, str) => ({
    g: shQuad(k), c: new THREE.Color(str, str, str),
    m: new THREE.Matrix4().set(dz * wid, dx * len, 0, x, 0, 0, 1, 0.02, -dx * wid, dz * len, 0, z, 0, 0, 0, 1)
  });
  const shMesh = (parts) => { const m = E.mesh(E.merge(parts), shadeMat()); m.renderOrder = 1; return m; };

  /* Snow ground colors: bright on the rises, a soft cool glacier-blue in the hollows (broad patches laid over world x/z). */
  const SNOW_A = new THREE.Color(0xf3f7fe), SNOW_B = new THREE.Color(0xb6cce8);
  const snowTint = (c, x, z) => {
    const n = 0.5 + 0.3 * Math.sin(x * 0.23 + 1.3) * Math.sin(z * 0.19 + 0.5) + 0.2 * Math.sin(x * 0.09 - z * 0.13 + 2.0);
    return c.copy(SNOW_A).lerp(SNOW_B, U.clamp(n * 1.25 - 0.1, 0, 1));
  };
  S.snowMat = function (opts) { return E.vmat({ sparkle: true, rim: 0, detail: !(opts && opts.detail === false) }); };
  S.snowColors = function (geo, up) {
    const ps = geo.attributes.position, cols = new Float32Array(ps.count * 3), c = new THREE.Color();
    for (let i = 0; i < ps.count; i++) { snowTint(c, ps.getX(i), up === "z" ? -ps.getY(i) : ps.getZ(i)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3)); return geo;
  };
  S.ground = function (r, opts) {
    r = r || 80; opts = typeof opts === "number" ? { hole: opts } : opts || {};
    const hole = opts.hole || 0, geo = new THREE.RingGeometry(hole || 0.001, r, 72, 14), ps = geo.attributes.position, cols = [], c = new THREE.Color();
    for (let i = 0; i < ps.count; i++) {
      let x = ps.getX(i), y = ps.getY(i); const d = Math.hypot(x, y) || 1, t = (d - hole) / (r - hole), d2 = hole + (r - hole) * Math.pow(Math.max(0, t), 1.7);
      x *= d2 / d; y *= d2 / d;
      const far = opts.flat ? 0 : U.clamp((d2 - r * 0.68) / (r * 0.3), 0, 1), up = far * far * (3 - 2 * far) * Math.max(0.3, 1.7 + 1.4 * Math.sin(x * 0.11 + 0.7) * Math.cos(y * 0.09 - 0.4) + 0.9 * Math.sin((x + y) * 0.05));
      ps.setXYZ(i, x, y, up);
      snowTint(c, x, y); cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals();
    const m = E.mesh(geo, S.snowMat(opts)); m.rotation.x = -Math.PI / 2; m.userData.noShadow = true;
    return m;
  };

  /* Sculpted, multi-lobe tapered snowbanks with soft blue base AO (replaces flat oval pancakes). */
  function buildBankGeo(variant) {
    const seg = 16, rings = 5, ph = variant * 2.1;
    const P = [], I = [], C = [];
    const colA = new THREE.Color(0xc8dcf3), colB = new THREE.Color(SNOW_HI), cc = new THREE.Color();
    for (let k = 0; k <= rings; k++) {
      const rho = 1 - k / rings;
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        const lobe = 1 + 0.22 * Math.sin(2 * th + ph) + 0.14 * Math.cos(3 * th - ph * 0.7) + 0.07 * Math.sin(5 * th);
        const taper = 1 + 0.28 * Math.cos(th + ph * 0.4) * (1 - 0.5 * rho);
        const rx = rho * lobe * taper * 0.92;
        const rz = rho * (1 + 0.18 * Math.cos(2 * th - ph)) * 0.85;
        const x = Math.cos(th) * rx + 0.18 * (1 - rho) * Math.cos(ph);
        const z = Math.sin(th) * rz + 0.12 * (1 - rho) * Math.sin(ph);
        // smooth wind-carved profile: gently tapered skirt dipping to y=-0.06 so edges melt into snowfield
        const profile = Math.pow(Math.cos(rho * Math.PI * 0.5), 0.95);
        const ridge = 1 + 0.18 * Math.sin(th + ph) * (1 - rho * 0.5);
        const y = rho > 0.99 ? -0.06 : Math.max(-0.06, profile * ridge - 0.06 * Math.pow(rho, 3));
        P.push(x, y, z);
        const ao = U.clamp(Math.max(0, y) * 1.15, 0, 1);
        cc.copy(colA).lerp(colB, Math.pow(ao, 0.72)).multiplyScalar(U.lerp(0.95, 1.0, Math.pow(ao, 0.72)));
        C.push(cc.r, cc.g, cc.b);
      }
    }
    const apex = P.length / 3;
    P.push(0.16 * Math.cos(ph), 1.02, 0.1 * Math.sin(ph));
    C.push(colB.r, colB.g, colB.b);
    for (let k = 0; k < rings; k++) {
      for (let j = 0; j < seg; j++) {
        const i0 = k * seg + j, i1 = k * seg + ((j + 1) % seg);
        if (k === rings - 1) I.push(i0, apex, i1);
        else I.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }
  const bankGeo = (v) => G("bank" + ((v | 0) % 3), () => buildBankGeo((v | 0) % 3));
  /** Sculpted multi-lobe snowbank (soft blue contact AO at the foot, bright crest on top). */
  S.snowbank = function (w, h, d) {
    const m = E.mesh(bankGeo(0), VMD());
    m.scale.set(w || 1.5, h || 0.6, d || 1);
    return m;
  };
  /** Many sculpted snow drifts as ONE mesh. list: [[x, z, w, h, d, ry?], ...] */
  S.drifts = function (list) {
    return E.mesh(E.merge(list.map(([x, z, w, h, d, ry], i) => ({
      g: bankGeo(i % 3), p: [x, 0, z], s: [w || 1.5, h || 0.6, d || 1], r: [0, ry != null ? ry : (i * 1.37) % 6.28, 0]
    }))), VMD());
  };

  /* Multi-tier scalloped evergreen boughs with smooth rounded silhouettes, gentle cushion curve, and sculpted puffy snow blankets. */
  function buildBough(r, h, lobes, ph, isCap, asymScale, lite) {
    const asy = asymScale == null ? 1 : asymScale;
    // lite (E.lite, the Fastest level): four points to a lobe and three rings keep the outline, with a quarter of the triangles
    const seg = lite ? lobes * 4 : Math.max(24, lobes * 6), rings = lite ? 3 : 7, P = [], I = [], C = [];
    const pineLo = new THREE.Color(0x0c3224), pineMid = new THREE.Color(0x226e4c), pineHi = new THREE.Color(0x45ad78);
    const snowSh = new THREE.Color(0xa6c1e4), snowTop = new THREE.Color(0xf8fbff);
    const cc = new THREE.Color();
    for (let k = 0; k <= rings; k++) {
      const t = k / rings;   // 0 = outer rim, 1 = top tuck
      // smooth rounded bell curve instead of rigid straight cone
      const radialEnv = Math.pow(1 - t * 0.88, 0.82);
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        const wRaw = Math.cos(th * lobes + ph);   // +1 at branch tip, -1 in notch
        const w = Math.sign(wRaw) * Math.pow(Math.abs(wRaw), 0.78);
        const sub = Math.cos(th * lobes * 2 + ph * 1.3);
        const sub2 = Math.sin(th * lobes * 3 + ph * 0.7);
        const asym = 1 + asy * (0.13 * Math.sin(th * 2 + ph * 1.1) + 0.08 * Math.cos(th * 3 - ph * 0.7)) * (1 - t * 0.55);
        const scallop = (1 + (0.14 * w + 0.045 * sub + 0.022 * sub2) * (1 - t * 0.65)) * asym;
        const rad = r * radialEnv * scallop;
        const droopVar = 0.85 + asy * 0.24 * Math.sin(th * 2 + ph);
        const droop = Math.pow(1 - t, 1.44) * h * 0.185 * Math.max(-0.2, w + 0.2 * sub) * droopVar;
        const cushion = Math.sin(t * Math.PI * 0.85) * h * 0.055;
        let y = -h * 0.5 + t * h - droop + cushion;
        if (isCap) {
          // plush sculpted snow cushion blanket over upper bough with soft rounded rim & cool glacier-blue underside AO
          const capEdge = 0.36 - 0.08 * w - 0.02 * sub;
          const capT = capEdge + t * (1 - capEdge);
          const capSc = (1 + (0.12 * w + 0.035 * sub) * (1 - capT * 0.6)) * asym;
          const capEnv = Math.pow(1 - capT * 0.88, 0.80);
          const capR = r * capEnv * capSc * (1.01 + 0.055 * Math.sin(t * Math.PI * 0.6));
          const capDroop = Math.pow(1 - capT, 1.55) * h * 0.15 * Math.max(-0.16, w + 0.18 * sub) * droopVar;
          const puff = (0.095 * Math.sin(t * Math.PI * 0.8) + 0.016 * Math.max(0, w) * Math.sin(t * Math.PI)) * (0.4 + 0.6 * Math.sin(t * Math.PI * 0.5));
          y = -h * 0.5 + capT * h - capDroop + puff + Math.sin(capT * Math.PI * 0.85) * h * 0.05;
          P.push(Math.cos(th) * capR, y, Math.sin(th) * capR);
          const lit = U.clamp(t * 0.80 + 0.20 + 0.08 * w, 0, 1);
          cc.copy(snowSh).lerp(snowTop, lit * lit * (3 - 2 * lit));
        } else {
          P.push(Math.cos(th) * rad, y, Math.sin(th) * rad);
          const ao = U.clamp(0.45 + t * 0.55 + 0.18 * w, 0.28, 1);
          cc.copy(pineLo).lerp(pineMid, U.clamp(t + 0.40, 0, 1)).lerp(pineHi, U.clamp((w + 0.35 + 0.2 * sub) * 0.50 * (1 - t * 0.40), 0, 1)).multiplyScalar(ao);
        }
        C.push(cc.r, cc.g, cc.b);
      }
    }
    const apex = P.length / 3;
    P.push(0, h * 0.5 + (isCap ? 0.10 : 0.03), 0);
    cc.copy(isCap ? snowTop : pineHi);
    C.push(cc.r, cc.g, cc.b);
    for (let k = 0; k < rings; k++) {
      for (let j = 0; j < seg; j++) {
        const i0 = k * seg + j, i1 = k * seg + ((j + 1) % seg);
        if (k === rings - 1) I.push(i0, apex, i1);
        else I.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
      }
    }
    if (!isCap) {
      const under = P.length / 3;
      P.push(0, -h * 0.28, 0);
      cc.copy(pineLo).multiplyScalar(0.58);
      C.push(cc.r, cc.g, cc.b);
      for (let j = 0; j < seg; j++) I.push(j, (j + 1) % seg, under);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }

  /* Distinct evergreen silhouettes (classic balanced spruce, tall narrow alpine spire, broad windswept mountain pine) + variant 3: branching deciduous snow crown. */
  const TREES = [
    { t: [[1.64, 1.76, 1.32, 6, 0.06, 0.03], [1.26, 1.52, 2.28, 6, -0.05, 0.05], [0.88, 1.32, 3.16, 5, 0.04, -0.04]], tr: 1.0 },
    { t: [[1.20, 1.56, 1.24, 6, -0.05, 0.04], [0.96, 1.48, 2.22, 5, 0.06, -0.03], [0.74, 1.38, 3.18, 5, -0.04, 0.05], [0.48, 1.26, 4.10, 5, 0.03, -0.02]], tr: 0.85 },
    { t: [[1.98, 1.74, 1.22, 7, 0.11, -0.08], [1.50, 1.54, 2.18, 6, -0.12, 0.09], [1.04, 1.38, 3.08, 6, 0.09, 0.06], [0.58, 1.18, 3.88, 5, -0.05, -0.04]], tr: 1.18 }
  ];
  function birchGeo(lite) {
    const P = [], ball = lite ? (r) => new THREE.SphereGeometry(r, 5, 3) : (r, a, b) => new THREE.SphereGeometry(r, a || 8, b || 6);
    // warm dark-bark segmented trunk with root flare, organic S-curve, and base AO
    const barkLo = 0x3b2214, barkMid = 0x5c3621, barkHi = 0x74472d;
    const segs = [[0, 1.12, 0.25, 0.19, 0.04], [1.12, 2.24, 0.19, 0.145, -0.05], [2.24, 3.18, 0.145, 0.09, 0.03]];
    segs.forEach(([y0, y1, rb, rt, lean], si) => {
      const len = y1 - y0;
      P.push({
        g: cyl(rt, rb, len, 7), c: si === 0 ? barkLo : barkMid, c2: si === 2 ? barkHi : barkMid, ao: si === 0 ? 0.35 : 0.15,
        p: [lean * (si + 0.5), (y0 + y1) * 0.5, 0], r: [0, 0, -lean * 0.9]
      });
    });
    // root flares & base snow pillow
    [0.4, 2.5, 4.6].forEach((a) => P.push({ g: cyl(0.05, 0.13, 0.48, 5), c: barkLo, c2: barkMid, p: [Math.cos(a) * 0.17, 0.2, Math.sin(a) * 0.17], r: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45] }));
    P.push(snowPart(dome(0.78, 9, 3), [0, 0, 0], [1.05, 0.25, 0.96]));
    // graceful forked dark-bark branches + secondary twigs + separated branching deciduous snow crowns
    const forks = [
      [0.05, 1.66, 0, 1.42, 0.84, 0.25, 0.48],
      [-0.04, 1.98, 0, 1.46, -0.86, 1.38, 0.50],
      [0.04, 2.30, 0, 1.32, 0.78, 2.55, 0.46],
      [-0.03, 2.58, 0, 1.22, -0.72, 3.74, 0.44],
      [0.03, 2.86, 0, 1.08, 0.64, 4.86, 0.42],
      [-0.02, 3.04, 0, 0.94, -0.54, 5.82, 0.39]
    ];
    const snowCloud = (cx, cy, cz, r, ry, idx) => {
      const ca = Math.cos(ry), sa = Math.sin(ry), j = idx || 0;
      const tiltX = ((j % 3) - 1) * 0.15, tiltZ = (((j + 1) % 3) - 1) * 0.13;
      P.push(
        { g: ball(r, 8, 5), c: 0xa4bfe4, c2: 0xf8fbff, ao: 0.16, p: [cx, cy, cz], s: [1.32 + (j % 2) * 0.14, 0.66, 1.04], r: [tiltX, ry, tiltZ] },
        { g: ball(r * 0.82, 7, 4), c: 0xafc8e8, c2: 0xf9fcff, ao: 0.12, p: [cx + ca * r * 0.72, cy - r * 0.06, cz + sa * r * 0.72], s: [1.14, 0.62, 0.94], r: [0, ry + 0.4, -0.15] },
        { g: ball(r * 0.72, 7, 4), c: 0xb4cce9, c2: 0xffffff, ao: 0.10, p: [cx - ca * r * 0.60, cy + r * 0.15, cz - sa * r * 0.60], s: [1.00, 0.68, 1.10], r: [0.12, ry - 0.3, 0] }
      );
      if (lite) return;   // three puffs to a crown instead of five
      P.push(
        { g: ball(r * 0.64, 6, 4), c: 0xbad1ee, c2: 0xffffff, ao: 0.08, p: [cx - sa * r * 0.56, cy + r * 0.22, cz + ca * r * 0.56], s: [0.94, 0.66, 1.16] },
        { g: ball(r * 0.56, 6, 4), c: 0xb2cae8, c2: 0xf8fbff, ao: 0.12, p: [cx + sa * r * 0.50, cy - r * 0.08, cz - ca * r * 0.50], s: [1.10, 0.60, 0.92] }
      );
    };
    forks.forEach(([x, y, z, len, tilt, ry, cr], i) => {
      const dx = Math.sin(ry) * Math.sin(tilt) * len * 0.46, dz = Math.cos(ry) * Math.sin(tilt) * len * 0.46;
      const dy = Math.cos(tilt) * len * 0.48;
      // subtle dark-bark collar trim at branch fork junction
      P.push({ g: cyl(0.088, 0.105, 0.09, 7), c: barkLo, c2: barkMid, p: [x + dx * 0.14, y + dy * 0.14, z + dz * 0.14], r: [tilt * Math.cos(ry), 0, -tilt * Math.sin(ry)] });
      P.push({
        g: cyl(0.036, 0.076, len, 6), c: barkMid, c2: barkHi,
        p: [x + dx, y + dy, z + dz], r: [tilt * Math.cos(ry), 0, -tilt * Math.sin(ry)]
      });
      // secondary forked sub-twig splitting off mid-branch + sub-twig collar & drooping snow tuft
      const sy = y + dy * 1.08, sx = x + dx * 1.08, sz = z + dz * 1.08, sry = ry + (i % 2 ? 0.88 : -0.88), sl = len * 0.58;
      P.push({ g: cyl(0.052, 0.062, 0.06, 6), c: barkLo, p: [sx, sy, sz], r: [0.58 * Math.cos(sry), 0, -0.58 * Math.sin(sry)] });
      P.push({
        g: cyl(0.022, 0.042, sl, 5), c: barkMid, c2: barkHi,
        p: [sx + Math.sin(sry) * 0.19, sy + 0.20, sz + Math.cos(sry) * 0.19], r: [0.58 * Math.cos(sry), 0, -0.58 * Math.sin(sry)]
      });
      // snow pillow resting along branch fork + separated asymmetric snow crowns at tip & sub-twig
      P.push(snowPart(ball(0.15, 6, 4), [x + dx * 1.15, y + dy * 1.15 + 0.06, z + dz * 1.15], [1.45, 0.45, 1.04], [0, ry, 0]));
      P.push(snowPart(ball(cr * 0.58, 6, 4), [sx + Math.sin(sry) * 0.34, sy + 0.38, sz + Math.cos(sry) * 0.34], [1.22, 0.65, 0.96], [0.1, sry, -0.08]));
      snowCloud(x + dx * 2.02, y + dy * 2.02 + 0.12, z + dz * 2.02, cr, ry, i);
    });
    // twin asymmetric upper crown leaders instead of one merged central dome
    P.push({ g: cyl(0.032, 0.062, 0.58, 6), c: barkMid, c2: barkHi, p: [0.14, 3.38, 0.06], r: [0.16, 0, -0.36] });
    P.push({ g: cyl(0.028, 0.055, 0.52, 6), c: barkMid, c2: barkHi, p: [-0.15, 3.34, -0.08], r: [-0.18, 0, 0.38] });
    snowCloud(0.28, 3.74, 0.12, 0.48, 0.65, 1);
    snowCloud(-0.26, 3.62, -0.14, 0.44, 2.45, 2);
    return E.merge(P);
  }
  /* Two cuts of every tree: the full one, and a light one for the Fastest level (E.lite), where the trees were more than
     half of all triangles in most scenes. A scene takes the cut of the moment it is built. */
  const treeGeo = (v) => {
    v = ((v | 0) % 4 + 4) % 4; const lite = !!E.lite;
    if (v === 3) return G("tree3" + (lite ? "L" : ""), () => birchGeo(lite));
    return G("tree" + v + (lite ? "L" : ""), () => {
      const T = TREES[v], asy = v === 2 ? 1.45 : v === 1 ? 1.15 : 1.0, P = [
        { g: cyl(0.18 * T.tr, 0.30 * T.tr, 1.18, 7), c: 0x3b2012, c2: C.bark, ao: 0.45, p: [0, 0.58, 0] },
        snowPart(dome(1.0, 10, 4), [0, 0, 0], [1.04, 0.24, 0.96])
      ];
      // exposed dark-bark under-bough limbs supporting the lower evergreen skirt
      for (let b = 0; b < 4; b++) {
        const a = b * Math.PI * 0.5 + v * 0.7;
        P.push({ g: cyl(0.045, 0.085, 0.75, 5), c: 0x452616, c2: C.bark, p: [Math.cos(a) * 0.34, 0.92, Math.sin(a) * 0.34], r: [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75] });
      }
      T.t.forEach(([r, h, y, lobes, ox, oz], i) => {
        const ph = i * 1.7 + v * 0.8, tx = (ox || 0) * 0.35, tz = (oz || 0) * 0.35;
        P.push({ g: buildBough(r, h, lobes, ph, false, asy, lite), p: [ox || 0, y, oz || 0], r: [tz, i * 0.65, -tx] });
        P.push({ g: buildBough(r, h, lobes, ph, true, asy, lite), p: [ox || 0, y, oz || 0], r: [tz, i * 0.65, -tx] });
      });
      const top = T.t[T.t.length - 1];
      P.push(snowPart(dome(0.22, 8, 4), [top[4] || 0, top[2] + top[1] * 0.5, top[5] || 0], [1.0, 0.9, 1.0]));
      return E.merge(P);
    });
  };
  const treeShade = (x, z, s, v) => v === 3
    ? [shPart(1, x, z, SUN_SH[0], SUN_SH[1], 5.4 * s, 2.7 * s, 0.55), shPart(0, x, z, 1, 0, 2.4 * s, 2.4 * s, 0.6)]
    : [shPart(1, x, z, SUN_SH[0], SUN_SH[1], 6.2 * s, 3.9 * s, 0.72), shPart(0, x, z, 1, 0, 3.1 * s, 3.1 * s, 0.75)];
  /** Snowy pine tree (variants 0-2) or snowy winter birch (variant 3), about 4 units tall at scale 1. */
  S.tree = function (s, variant, opts) {
    const g = new THREE.Group(), v = ((variant | 0) % 4 + 4) % 4, sway = !(opts && opts.sway === false);
    g.add(E.mesh(treeGeo(v), sway ? VMS() : VM()));
    g.add(E.mesh(G("treeShade" + (v === 3 ? "b" : ""), () => E.merge(treeShade(0, 0, 1, v))), shadeMat()));
    g.children[1].renderOrder = 1;
    g.scale.setScalar(s || 1);
    return g;
  };
  /** Many trees as ONE mesh (plus one mesh for all their shadows). list: [[x, z, scale, variant?], ...].
      Without a variant, evergreens and winter birches are mixed naturally; every tree leans a little. */
  S.forest = function (list) {
    const g = new THREE.Group(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), lean = new THREE.Matrix4(), SH = [];
    const mix = [0, 1, 0, 2, 3, 1, 0, 2];
    g.add(E.mesh(E.merge(list.map(([x, z, s, v], i) => {
      s = s || 1;
      const vr = v == null ? mix[(i * 3 + (i >> 2)) % mix.length] : ((v | 0) % 4 + 4) % 4;
      const m = new THREE.Matrix4().compose(p.set(x, 0, z), q.setFromEuler(e.set(0, U.rand(0, 6), 0)), sc.set(s, s * U.rand(0.92, 1.12), s));
      lean.identity(); lean.elements[4] = U.rand(-0.045, 0.045); lean.elements[6] = U.rand(-0.045, 0.045); m.multiply(lean);
      treeShade(x, z, s, vr).forEach((h) => SH.push(h));
      return { g: treeGeo(vr), m };
    })), VMS()));
    g.add(shMesh(SH));
    return g;
  };
  /** Many soft ground shadows as ONE mesh. list: [[x, z, radiusX, radiusZ?], ...]. */
  S.shadows = function (list) {
    const P = [];
    list.forEach(([x, z, rx, rz]) => {
      rz = rz || rx; const o = 0.55 * Math.min(rx, rz);
      P.push(shPart(0, x + SUN_SH[0] * o, z + SUN_SH[1] * o, 1, 0, rx * 2.9, rz * 2.9, 0.55), shPart(0, x, z, 1, 0, rx * 2.3, rz * 2.3, 0.8));
    });
    return shMesh(P);
  };
  /** Wooden post with a snow cap. */
  S.post = function (h) {
    h = h || 1;
    return E.mesh(G("post" + h.toFixed(2), () => E.merge([
      { g: cyl(0.12, 0.15, h, 7), c: 0x5f3d24, c2: 0x8d5c36, ao: 0.3, p: [0, h / 2, 0] },
      snowPart(dome(0.2, 8, 4), [0, h - 0.02, 0], [1, 0.8, 1]),
      snowPart(dome(0.34, 8, 3), [0, 0, 0], [1, 0.4, 1])
    ])), VM());
  };

  /** Distant mountains (one mesh, one draw call) with layered atmospheric ridge bands (alpine pine-slate valleys -> snow-lit upper peaks). */
  S.mountains = function (opts) {
    ensureTwilightSync();
    opts = opts || {};
    const arc = opts.full ? Math.PI : opts.arc || 1.25, sc = opts.scale || 1, P = [], K = [], I = [], L = new THREE.Vector3(-0.66, 0.5, 0.56).normalize(),
      hazeC = new THREE.Color(opts.haze != null ? opts.haze : E.ENVS.day.fog),
      farMistC = new THREE.Color(0x9cb4dd),
      snowL = new THREE.Color(0xfffcf6), snowS = new THREE.Color(0x7698d4),
      rockL = new THREE.Color(0x788cae), rockS = new THREE.Color(0x3c4d6e),
      pineL = new THREE.Color(0x3d6268), pineS = new THREE.Color(0x223a42),
      col = new THREE.Color(), c2 = new THREE.Color(), cPine = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const lite = !!E.lite;   // the Fastest level: the same ridges from half the triangles
    const mound = (x, z, R, H, haze, snowLine, seg, rings, bandTint) => {
      if (lite) { seg = Math.round(seg * 0.7); rings = Math.round(rings * 0.7); }
      const v0 = P.length / 3, p1 = U.rand(0, 6.28), p2 = U.rand(0, 6.28), p3 = U.rand(0, 6.28), ox = U.rand(-0.14, 0.14) * R, oz = U.rand(-0.1, 0.1) * R, y0 = -1.8 * sc, nv = seg * rings + 1, N = new Float32Array(nv * 3), F = [];
      for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
        const rho = 1 - k / rings, th = j / seg * 6.2832;
        const r1 = 0.5 + 0.5 * Math.cos(3 * th + p1 + rho * 1.1), r2 = 0.5 + 0.5 * Math.cos(4 * th + p3 - rho * 0.8);
        const ridge1 = r1 * r1 * (3 - 2 * r1), ridge2 = r2 * r2 * (3 - 2 * r2);
        const rr = R * rho * (1 + rho * (0.14 * Math.sin(2 * th + p1) + 0.09 * Math.sin(3 * th + p2) + 0.06 * (ridge1 - 0.5)));
        const bell = 0.36 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * rho), 0.92) + 0.64 * Math.pow(1 - rho, 1.25);
        const ridgeFade = Math.max(0, 1 - Math.max(0, rho - 0.65) / 0.35);
        const crestMod = 1 + (0.22 * ridge1 + 0.09 * ridge2 - 0.10) * rho * (1 - rho * 0.65) * ridgeFade;
        P.push(x + Math.cos(th) * rr + ox * (1 - rho), y0 + H * bell * crestMod, z + Math.sin(th) * rr + oz * (1 - rho));
      }
      P.push(x + ox, y0 + H, z + oz);
      for (let k = 0; k < rings; k++) for (let j = 0; j < seg; j++) {
        const i0 = k * seg + j, i1 = k * seg + (j + 1) % seg;
        if (k === rings - 1) F.push(i0, nv - 1, i1); else F.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
      }
      for (let i = 0; i < F.length; i += 3) {
        a.fromArray(P, (v0 + F[i]) * 3); b.fromArray(P, (v0 + F[i + 1]) * 3); c.fromArray(P, (v0 + F[i + 2]) * 3); n.copy(b).sub(a).cross(c.sub(a));
        for (let k = 0; k < 3; k++) { const o = F[i + k] * 3; N[o] += n.x; N[o + 1] += n.y; N[o + 2] += n.z; }
        I.push(v0 + F[i], v0 + F[i + 1], v0 + F[i + 2]);
      }
      for (let i = 0; i < nv; i++) {
        n.fromArray(N, i * 3).normalize(); const up = U.clamp((P[(v0 + i) * 3 + 1] - y0) / H, 0, 1), th = (i % seg) / seg * 6.2832;
        const lit = U.clamp(n.dot(L) * 0.88 + 0.35, 0, 1);
        const slopeSnow = (n.y - 0.54) * 0.28;
        const sn = snowLine < 0 ? U.clamp((up - 0.24 + slopeSnow * 0.5) * 2.0, 0, 1) : U.clamp((up + 0.10 * Math.sin(4 * th + p2) + slopeSnow - snowLine) / 0.14 + 0.5, 0, 1);
        // lower alpine pine-slate valley band blending into mid granite ridges and crisp snow-lit upper peaks
        const valleyK = 1 - U.clamp((up - 0.08) / 0.36, 0, 1);
        cPine.copy(pineS).lerp(pineL, lit);
        col.copy(rockS).lerp(rockL, lit).multiplyScalar(0.92 + 0.16 * up).lerp(cPine, valleyK * (0.72 - 0.25 * bandTint));
        col.lerp(c2.copy(snowS).lerp(snowL, lit), sn * sn * (3 - 2 * sn));
        // layered atmospheric ridge perspective + clean apron fade into horizon fog color
        const apron = Math.pow(1 - U.clamp(up / 0.24, 0, 1), 1.6);
        const valleyMist = (1 - haze) * 0.62 * Math.pow(1 - up, 2.2);
        const mistK = U.clamp(Math.max(haze + valleyMist, apron * 0.92), 0, 0.96);
        col.lerp(c2.copy(hazeC).lerp(farMistC, bandTint * 0.45 * (1 - apron)), mistK);
        K.push(col.r, col.g, col.b);
      }
    };
    const at = (an, r) => [Math.sin(an) * r * sc, -Math.cos(an) * r * sc], row = (count, fn) => { const nn = Math.max(2, Math.round(count * arc / 1.25)); for (let i = 0; i < nn; i++) fn(-arc * 0.97 + i * arc * 1.94 / (opts.full ? nn : nn - 1) + U.rand(-0.06, 0.06), i); };
    row(10, (an, i) => {
      const h = U.rand(25, 38) * (i % 3 === 1 ? 0.8 : 1) * sc, q = at(an, U.rand(96, 106)); mound(q[0], q[1], h * U.rand(1.25, 1.5), h, 0.44, 0.44, 20, 8, 1.0);
      const h2 = h * U.rand(0.52, 0.68), q2 = at(an + U.rand(0.07, 0.11) * (i % 2 ? 1 : -1), U.rand(89, 94)); mound(q2[0], q2[1], h2 * 1.55, h2, 0.34, 0.52, 18, 7, 0.72);
    });
    row(8, (an) => { const h = U.rand(11, 17) * sc, q = at(an + 0.05, U.rand(74, 82)); mound(q[0], q[1], h * U.rand(1.75, 2.15), h, 0.2, 0.5, 18, 7, 0.42); });
    if (opts.foothills !== false) row(9, (an) => { const h = U.rand(4.5, 8.0) * sc, q = at(an - 0.04, U.rand(58, 66)); mound(q[0], q[1], h * U.rand(1.9, 2.4), h, 0.14, 0.58, 16, 6, 0.12); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); geo.setIndex(I);
    return E.mesh(geo, mountainMat());
  };

  /** A label board drawn on a canvas: emoji + title. Returns a Mesh (plane, unlit). */
  S.sign = function (emoji, title, color, w, h) {
    w = w || 2.6; h = h || 1.6;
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
    const snowTop = (dy, fill) => { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 30 + dy); for (let i = 0; i < 7; i++) { const x0 = 8 + i * 44; g.quadraticCurveTo(x0 + 22, 44 + dy + (i % 3) * 5, x0 + 44, 28 + dy + ((i + 1) % 2) * 5); } g.lineTo(W, 0); g.closePath(); g.fillStyle = fill; g.fill(); };
    snowTop(4, "rgba(120,160,215,.45)"); snowTop(0, "#ffffff");
    g.restore();
    rr(12, 11, W - 24, H - 25, 27); g.lineWidth = 2.5; g.strokeStyle = "rgba(255,255,255,.75)"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const text = (s, y, px, max) => { g.font = '700 ' + px + 'px SDDigits, "Fredoka", "Andika", sans-serif'; g.lineWidth = px * 0.24; g.strokeStyle = "rgba(255,255,255,.92)"; g.strokeText(s, W / 2, y, max); g.fillStyle = "#1d2b4f"; g.fillText(s, W / 2, y, max); };
    if (!emoji) { text(title, 116, 78, W - 54); return; }
    const emo = (px, x, y) => { g.font = px + "px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif"; g.fillStyle = "#1d2b4f"; g.fillText(emoji, x, y); };
    const fits = (s, px, max) => { g.font = '700 ' + px + 'px SDDigits, "Fredoka", "Andika", sans-serif'; return g.measureText(s).width <= max; };
    if (fits(title, 42, W - 52) || title.indexOf(" ") < 0) { emo(88, W / 2, 92); text(title, 158, 42, W - 52); return; }
    const words = title.split(" "); let best = null;
    g.font = '700 40px SDDigits, "Fredoka", "Andika", sans-serif';
    for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), w = Math.max(g.measureText(a).width, g.measureText(b).width); if (!best || w < best.w) best = { a, b, w }; }
    const px = Math.max(26, Math.min(44, Math.floor(40 * (W - 52) / Math.max(1, best.w))));
    const lp = Math.min(px, 42); emo(66, W / 2, 73); text(best.a, 124, lp, W - 52); text(best.b, 124 + lp * 1.0, lp, W - 52);
  }
  S.signpost = function (emoji, title, color) {
    const g = new THREE.Group();
    g.add(E.mesh(G("signframe", () => {
      const P = [{ g: cyl(0.13, 0.17, 2.6, 8), c: 0x5f3d24, c2: 0x8d5c36, p: [0, 1.3, -0.02] }, { g: box(2.68, 1.68, 0.14), c: 0x84552f, c2: 0xb98350, p: [0, 2.5, 0.07] }, snowPart(dome(0.5, 9, 3), [0, 0, 0], [1, 0.34, 1])];
      [[-0.85, 0.3], [-0.2, 0.36], [0.5, 0.32], [1.0, 0.24]].forEach(([x, r]) => P.push(snowPart(ball(r, 7, 4), [x, 3.36, 0.07], [1.5, 0.42, 0.5])));
      return E.merge(P);
    }), VMW()));
    const board = S.sign(emoji, title, color); board.position.set(0, 2.5, 0.155); g.add(board); g.userData.board = board;
    return g;
  };
  /** Snowy picket fence along x, centered. len in units. */
  S.fence = function (len) {
    len = len || 6; const n = Math.max(2, Math.round(len / 1.25) + 1), P = [];
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + i * len / (n - 1);
      P.push({ g: box(0.2, 1.25, 0.2), c: 0x5f3d24, c2: 0x9a6a3e, ao: 0.25, p: [x, 0.62, 0] }, snowPart(dome(0.2, 8, 4), [x, 1.24, 0], [1, 0.75, 1]), snowPart(dome(0.34, 8, 3), [x, 0, 0], [1, 0.4, 1]));
    }
    [0.48, 0.95].forEach((y) => { P.push({ g: box(len, 0.15, 0.09), c: 0x8d5c36, p: [0, y, 0.02] }, snowPart(box(len - 0.3, 0.07, 0.13), [0, y + 0.1, 0.02])); });
    return E.mesh(E.merge(P), VMW());
  };
  /** Rock with snow on top. */
  S.rock = function (s) {
    const m = E.mesh(G("rock", () => E.merge([
      { g: new THREE.DodecahedronGeometry(0.6, 0), c: 0x626f86, c2: 0xa3aec2, ao: 0.3, p: [0, 0.3, 0], s: [1.2, 0.8, 1] },
      { g: new THREE.DodecahedronGeometry(0.4, 0), c: 0x68748c, c2: 0x98a4ba, ao: 0.3, p: [0.55, 0.18, 0.2], r: [0.4, 1, 0] },
      snowPart(dome(0.56, 9, 4), [-0.02, 0.5, 0], [1.2, 0.55, 1]), snowPart(dome(0.3, 8, 3), [0.55, 0.36, 0.2], [1, 0.6, 1])
    ])), VMSt());
    m.scale.setScalar(s || 1); return m;
  };
  /** Layered evergreen bush with leafy tufts, winter berries, and snow cap. */
  S.bush = function (s) {
    const m = E.mesh(G("bush", () => {
      const P = [snowPart(dome(0.95, 9, 3), [0, 0, 0], [1.05, 0.22, 0.92])];
      [
        [0, 0.44, 0, 0.54, 0.95], [0.48, 0.32, 0.14, 0.42, 0.9], [-0.46, 0.34, 0.08, 0.44, 0.9],
        [0.2, 0.52, -0.26, 0.36, 1.0], [-0.22, 0.48, 0.28, 0.35, 1.0], [0.14, 0.24, 0.4, 0.28, 0.85]
      ].forEach(([x, y, z, r, sy], i) => {
        P.push({ g: new THREE.DodecahedronGeometry(r, 0), c: 0x164a38, c2: i % 2 ? 0x3b966a : 0x45a474, ao: 0.35, p: [x, y, z], s: [1.05, sy, 1.0], r: [i * 0.4, i * 1.1, 0] });
        if (i < 4) P.push(snowPart(dome(r * 0.88, 7, 3), [x, y + r * 0.44 * sy, z], [1.05, 0.52, 0.96], [0, i * 0.8, 0]));
      });
      [[0.18, 0.38, 0.48], [-0.28, 0.42, 0.44], [0.42, 0.34, 0.36]].forEach(([x, y, z]) => P.push({ g: ball(0.055, 5, 4), c: C.berry, p: [x, y, z] }));
      return E.merge(P);
    }), VMF());
    m.scale.setScalar(s || 1); return m;
  };
  /** Frosted holly shrub with ruby berries & snow tuft (chunk-mergeable via Baker). */
  S.shrub = function (s) {
    const m = E.mesh(G("shrub", () => {
      const P = [snowPart(dome(0.68, 8, 3), [0, 0, 0], [1.08, 0.22, 0.96])];
      [[0, 0.34, 0, 0.42, 0.92], [0.34, 0.26, 0.14, 0.31, 0.88], [-0.32, 0.28, -0.10, 0.32, 0.9], [0.06, 0.38, -0.24, 0.26, 0.95]].forEach(([x, y, z, r, sy], i) => {
        P.push({ g: new THREE.DodecahedronGeometry(r, 0), c: 0x144534, c2: 0x368c62, ao: 0.32, p: [x, y, z], s: [1.08, sy, 1.02], r: [i * 0.5, i * 1.2, 0] });
        if (i < 3) P.push(snowPart(dome(r * 0.86, 6, 3), [x, y + r * 0.42 * sy, z], [1.04, 0.48, 0.95], [0, i * 0.9, 0]));
      });
      [[0.16, 0.32, 0.36], [-0.20, 0.36, 0.28], [0.30, 0.24, 0.22], [-0.08, 0.42, -0.16]].forEach(([x, y, z]) => {
        P.push({ g: ball(0.048, 5, 4), c: 0xd92838, c2: 0xff5a66, p: [x, y, z] });
      });
      return E.merge(P);
    }), VMF());
    m.scale.setScalar(s || 1); return m;
  };
  /** Cozy stacked split firewood logs with bark sides, cut ends & snow cap (chunk-mergeable via Baker). */
  S.woodStack = function (s) {
    const m = E.mesh(G("woodStack", () => {
      const P = [
        { g: box(1.22, 0.08, 0.72), c: 0x54321c, c2: 0x7a4a2a, p: [0, 0.04, 0] },
        snowPart(dome(0.75, 8, 3), [0, 0, 0], [1.1, 0.2, 0.78])
      ];
      const rows = [[4, 0.19, 0], [3, 0.39, 0.02], [2, 0.58, -0.02]];
      rows.forEach(([cnt, y, ox], ri) => {
        for (let i = 0; i < cnt; i++) {
          const x = (i - (cnt - 1) * 0.5) * 0.24 + ox;
          P.push({ g: cyl(0.105, 0.11, 0.68, 7), c: 0x4d2c19, c2: 0x7b4c2d, ao: 0.22, p: [x, y, 0], r: [Math.PI / 2, (i + ri) * 0.06, 0] });
          P.push({ g: cyl(0.082, 0.082, 0.70, 7), c: 0xc99c68, c2: 0xe8c494, p: [x, y, 0], r: [Math.PI / 2, 0, 0] });
        }
      });
      P.push(snowPart(ball(0.42, 7, 4), [0, 0.70, 0], [1.45, 0.24, 0.88]));
      return E.merge(P);
    }), VMW());
    m.scale.setScalar(s || 1); return m;
  };
  /** Festive scalloped bunting garland & warm string-light beads draped between [x0, z0] and [x1, z1]. */
  S.bunting = function (x0, z0, x1, z1, opts) {
    ensureTwilightSync();
    opts = opts || {};
    const g = new THREE.Group(), dx = x1 - x0, dz = z1 - z0, span = Math.hypot(dx, dz) || 1;
    const h = opts.height || 2.85, sag = opts.sag || Math.min(0.68, span * 0.11);
    const ry = Math.atan2(dx, dz), nSeg = Math.max(5, Math.min(12, Math.round(span / 0.85)));
    const P = [], L = [], penCols = [0xd93a48, 0xffcf4a, 0x2f8a57, 0x3f8fe0];
    if (!opts.noPosts) {
      [0, span].forEach((z) => {
        P.push({ g: cyl(0.08, 0.11, h + 0.18, 7), c: 0x5c361e, c2: 0x8d5c36, ao: 0.3, p: [0, (h + 0.18) * 0.5, z] });
        P.push({ g: ball(0.11, 6, 4), c: C.gold, p: [0, h + 0.22, z] });
        P.push(snowPart(dome(0.28, 7, 3), [0, 0, z], [1, 0.36, 1]));
      });
    }
    for (let i = 0; i < nSeg; i++) {
      const u0 = i / nSeg, u1 = (i + 1) / nSeg, um = (u0 + u1) * 0.5;
      const y0 = h - Math.sin(u0 * Math.PI) * sag, y1 = h - Math.sin(u1 * Math.PI) * sag;
      const ym = (y0 + y1) * 0.5, segL = Math.hypot(span / nSeg, y1 - y0) + 0.03, pitch = Math.atan2(y1 - y0, span / nSeg);
      P.push({ g: box(0.035, 0.035, segL), c: 0x5c361e, p: [0, ym, um * span], r: [-pitch, 0, 0] });
      P.push({ g: cone(0.18, 0.34, 3), c: penCols[i % 4], p: [0, ym - 0.19, um * span], r: [Math.PI, Math.PI * 0.5, 0], s: [0.22, 1, 1] });
      if (i % 2 === 0 || opts.allLights) L.push({ g: new THREE.OctahedronGeometry(0.068, 0), c: [0xffd34d, 0xff6b72, 0x6ce892, 0x68d4ff][i % 4], p: [0, ym - 0.04, um * span] });
    }
    g.add(E.mesh(E.merge(P), VMW()));
    if (L.length) g.add(E.mesh(E.merge(L), glowMat()));
    g.position.set(x0, 0, z0); g.rotation.y = ry;
    return g;
  };
  /** Reflective translucent glacial ice pond disc with curved skate-blade arcs, Fresnel sky bounce, and organic snow-covered shore bank rim. */
  S.ice = function (r, opts) {
    ensureTwilightSync();
    const k = "scn.iceMat", kl = "scn.iceMatLocked";
    if (!S[k]) {
      const N = 512, c = N / 2;
      const paintIce = (locked) => {
        const tex = E.canvasTex(N, N, (g) => {
          // layered translucent glacial slate-blue (or frosted winter-slate when locked) radial gradient with seamless snow shore
          const gr = g.createRadialGradient(c - 18, c - 22, 16, c, c, c);
          if (locked) {
            gr.addColorStop(0, "#b8cadf");
            gr.addColorStop(0.32, "#9bb3cf");
            gr.addColorStop(0.62, "#809bb9");
            gr.addColorStop(0.80, "#9ab1cc");
            gr.addColorStop(0.90, "#cfe0f3");
            gr.addColorStop(1, "#eef5fc");
          } else {
            gr.addColorStop(0, "#cde7f6");
            gr.addColorStop(0.28, "#9ac6e2");
            gr.addColorStop(0.58, "#6f9ec6");
            gr.addColorStop(0.80, "#5c8ab4");
            gr.addColorStop(0.90, "#bdd7ee");
            gr.addColorStop(1, "#ecf4fd");
          }
          g.fillStyle = gr;
          g.fillRect(0, 0, N, N);

          g.save();
          g.beginPath(); g.arc(c, c, 224, 0, Math.PI * 2); g.clip();
          const gleam = g.createLinearGradient(56, 42, 446, 456);
          gleam.addColorStop(0, locked ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.12)");
          gleam.addColorStop(0.28, locked ? "rgba(225,238,250,0.14)" : "rgba(232,246,255,0.22)");
          gleam.addColorStop(0.50, "rgba(168,208,236,0.06)");
          gleam.addColorStop(0.74, locked ? "rgba(210,228,245,0.10)" : "rgba(220,242,255,0.16)");
          gleam.addColorStop(1, "rgba(120,168,210,0.05)");
          g.fillStyle = gleam;
          g.fillRect(0, 0, N, N);

          g.strokeStyle = locked ? "rgba(225,238,250,0.20)" : "rgba(218,240,255,0.26)";
          g.lineWidth = 1.25;
          [[110, 145, 220, 210, 315, 250], [380, 150, 305, 245, 235, 345], [135, 355, 240, 320, 365, 370]].forEach(([x0, y0, cx1, cy1, x1, y1]) => {
            g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx1, cy1, x1, y1); g.stroke();
          });

          g.lineCap = "round";
          for (let i = 0; i < 20; i++) {
            const ang = (i * 1.17) % (Math.PI * 2);
            const ox = c + Math.cos(ang) * (34 + (i % 5) * 30);
            const oy = c + Math.sin(ang) * (34 + ((i * 3) % 5) * 28);
            const rad = 52 + (i % 4) * 34;
            const a0 = ang + 0.5 + (i % 3) * 0.25;
            const span = 0.55 + (i % 4) * 0.22;
            const w = 1.0 + (i % 3) * 0.5;
            g.strokeStyle = locked ? "rgba(96,126,162,0.20)" : "rgba(74,122,170,0.28)";
            g.lineWidth = w + 1.0;
            g.beginPath(); g.arc(ox + 1.1, oy + 1.1, rad, a0, a0 + span); g.stroke();
            g.strokeStyle = i % 3 === 0 ? "rgba(248,253,255,0.65)" : "rgba(228,245,255,0.42)";
            g.lineWidth = w;
            g.beginPath(); g.arc(ox, oy, rad, a0, a0 + span); g.stroke();
          }
          g.restore();

          // soft wide snow-covered shore bank rim + wide outer feather so pond melts invisibly into snowfield
          const rim = g.createRadialGradient(c, c, 186, c, c, 252);
          rim.addColorStop(0, "rgba(235,245,255,0)");
          rim.addColorStop(0.35, "rgba(222,238,253,0.34)");
          rim.addColorStop(0.68, "rgba(240,248,255,0.88)");
          rim.addColorStop(1, "rgba(246,251,255,0.98)");
          g.fillStyle = rim;
          g.fillRect(0, 0, N, N);
          for (let i = 0; i < 64; i++) {
            const a = (i / 64) * Math.PI * 2 + (i % 3) * 0.04;
            const pr = 216 + Math.sin(i * 2.7) * 11 + Math.cos(i * 4.3) * 6;
            const px = c + Math.cos(a) * pr, py = c + Math.sin(a) * pr, sr = 18 + (i % 5) * 6;
            const sg = g.createRadialGradient(px, py, 2, px, py, sr);
            sg.addColorStop(0, "rgba(245,250,255,0.88)");
            sg.addColorStop(0.55, "rgba(224,238,253,0.44)");
            sg.addColorStop(1, "rgba(224,238,253,0)");
            g.fillStyle = sg; g.beginPath(); g.arc(px, py, sr, 0, Math.PI * 2); g.fill();
          }
          g.globalCompositeOperation = "destination-in";
          const edge = g.createRadialGradient(c, c, 196, c, c, 256);
          edge.addColorStop(0, "rgba(255,255,255,1)");
          edge.addColorStop(0.55, "rgba(255,255,255,0.90)");
          edge.addColorStop(0.82, "rgba(255,255,255,0.42)");
          edge.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = edge; g.fillRect(0, 0, N, N);
          g.globalCompositeOperation = "source-over";
        });
        tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy());
        tex.userData = { shared: true };
        return tex;
      };
      const t = paintIce(false), tLocked = paintIce(true);
      S[k] = E.soft(new THREE.MeshLambertMaterial({ map: t, color: 0xffffff, transparent: true }), { ice: true, spec: 1.4, rim: 1.2, sparkle: false, snow: false });
      S[k].userData.shared = true;
      S[kl] = E.soft(new THREE.MeshLambertMaterial({ map: tLocked, color: 0xffffff, transparent: true }), { spec: 0.32, rim: 0.45, sparkle: false, snow: false });
      S[kl].userData.shared = true;
    }
    const mat = (opts && opts.locked) ? S[kl] : S[k];
    const m = E.mesh(G("ice", () => new THREE.CircleGeometry(1, 40)), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.scale.setScalar(r || 4);
    m.receiveShadow = true; m.userData.noShadow = true;
    m.userData.iceMat = S[k]; m.userData.iceMatLocked = S[kl];
    return m;
  };
  /** Trodden path with footprints (a flat strip along z, unlit, see-through edges). */
  S.path = function (w, len) {
    const k = "scn.pathMat";
    if (!S[k]) {
      const t = E.canvasTex(128, 512, (g) => {
        for (let i = 0; i < 90; i++) { const y = 20 + i * 5.3, x = 64 + Math.sin(i * 0.7) * 5, r = 34 + Math.sin(i * 1.9) * 6, gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, "rgba(176,202,236,.16)"); gr.addColorStop(1, "rgba(176,202,236,0)"); g.fillStyle = gr; g.fillRect(0, y - r, 128, r * 2); }
        for (let i = 0; i < 15; i++) { const y = 34 + i * 31, x = 64 + (i % 2 ? 11 : -11); g.fillStyle = "rgba(120,155,205,.5)"; g.beginPath(); g.ellipse(x, y, 6.5, 10, 0, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.ellipse(x, y + 4, 5.5, 6.5, 0, 0, 7); g.fill(); }
      });
      S[k] = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }); S[k].userData.shared = true;
    }
    const m = E.mesh(new THREE.PlaneGeometry(w || 2.8, len || 8), S[k]); m.rotation.x = -Math.PI / 2; m.position.y = 0.015; return m;
  };
  /** Drifting smoke puffs (GPU-animated points). size ~ puff size, rise ~ height. */
  S.smoke = function (size, rise) {
    const n = 10, seeds = new Float32Array(n), geo = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) seeds[i] = i / n + U.rand(0, 0.05);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
    const m = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: E.uTime, uScale: E.uPointScale, uSize: { value: size || 1 }, uRise: { value: rise || 4.5 } }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uTime; uniform float uScale; uniform float uSize; uniform float uRise; attribute float seed; varying float vA;\nvoid main(){ float k = fract(" + (E.reduceMotion ? "0.0" : "uTime * 0.09") + " + seed); vec3 p = vec3(sin(k * 5.0 + seed * 20.0) * 0.3 * k + k * k * 1.6, k * uRise, cos(seed * 30.0) * 0.25 * k) * uSize;\n vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(90.0, (0.55 + k * 1.5) * uSize * uScale / max(0.1, -mv.z)); vA = smoothstep(0.0, 0.1, k) * (1.0 - k) * (1.0 - k) * 0.8; }",
      fragmentShader: "varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; gl_FragColor = vec4(mix(vec3(0.8, 0.85, 0.94), vec3(1.0), smoothstep(0.3, -0.5, d.y)), smoothstep(1.0, 0.45, r) * vA); }"
    }));
    m.frustumCulled = false; m.renderOrder = 4; return m;
  };
  /** Wrought-iron lamp post with decorative scroll bracket, holiday ribbon bow & holly, lantern, and warm halo. */
  S.lamp = function () {
    ensureTwilightSync();
    const g = new THREE.Group(), lx = 0.42, ly = 3.12;
    g.add(E.mesh(G("lamp", () => {
      const P = [
        { g: cyl(0.17, 0.24, 0.34, 8), c: 0x222b40, c2: C.iron, ao: 0.3, p: [0, 0.17, 0] },
        { g: cyl(0.12, 0.16, 0.22, 8), c: 0x28334a, p: [0, 0.42, 0] },
        { g: cyl(0.065, 0.095, 2.95, 8), c: 0x242e45, c2: C.iron, p: [0, 1.95, 0] },
        { g: cyl(0.11, 0.11, 0.12, 8), c: C.iron, p: [0, 2.95, 0] },
        { g: cyl(0.105, 0.105, 0.08, 8), c: 0x2d3852, p: [0, 2.55, 0] },
        // stepped post cap, finial pedestal collar & seated brass ball finial
        { g: cyl(0.105, 0.095, 0.07, 8), c: 0x222b40, c2: C.iron, p: [0, 3.46, 0] },
        { g: cyl(0.055, 0.095, 0.16, 8), c: 0x242e45, c2: C.iron, p: [0, 3.57, 0] },
        { g: cyl(0.068, 0.078, 0.045, 8), c: C.iron, c2: 0x3f4d6d, p: [0, 3.665, 0] },
        { g: cyl(0.042, 0.056, 0.04, 8), c: 0xc98b1e, c2: C.gold, p: [0, 3.70, 0] },
        { g: ball(0.055, 7, 5), c: 0xd99e26, c2: C.gold, p: [0, 3.755, 0] },
        // decorative wrought-iron S-scroll bracket arm + lower filigree curl
        { g: box(0.48, 0.055, 0.055), c: C.iron, p: [0.23, 3.46, 0], r: [0, 0, 0.18] },
        { g: box(0.3, 0.045, 0.045), c: C.iron, p: [0.15, 3.24, 0], r: [0, 0, 0.72] },
        { g: new THREE.TorusGeometry(0.13, 0.022, 5, 10, Math.PI * 1.45), c: C.iron, p: [0.16, 3.36, 0], r: [0, 0, 0.35] },
        { g: new THREE.TorusGeometry(0.095, 0.018, 5, 10, Math.PI * 1.35), c: C.iron, p: [0.09, 3.13, 0], r: [0, 0, -2.1] },
        { g: new THREE.TorusGeometry(0.075, 0.016, 5, 8, Math.PI * 1.25), c: C.iron, p: [0.32, 3.48, 0], r: [0, 0, 0.9] },
        // holiday red ribbon bow & holly sprigs at bracket collar
        { g: new THREE.TorusGeometry(0.09, 0.032, 5, 8), c: 0xb81f30, c2: 0xe64555, p: [0.09, 2.98, 0.09], r: [0.35, 0.2, 0.45], s: [1.1, 0.75, 0.65] },
        { g: new THREE.TorusGeometry(0.09, 0.032, 5, 8), c: 0xb81f30, c2: 0xe64555, p: [-0.08, 2.98, 0.09], r: [0.35, -0.2, -0.45], s: [1.1, 0.75, 0.65] },
        { g: box(0.055, 0.24, 0.022), c: 0xc82434, c2: 0xe84252, p: [0.05, 2.81, 0.1], r: [-0.15, 0.08, 0.22] },
        { g: box(0.055, 0.22, 0.022), c: 0xa81d2c, c2: 0xd93848, p: [-0.04, 2.82, 0.1], r: [-0.15, -0.08, -0.22] },
        { g: ball(0.045, 5, 4), c: 0xd92838, c2: 0xff6270, p: [0.005, 2.96, 0.115] },
        // holly leaves & berries
        { g: ball(0.06, 5, 4), c: 0x1e5c3e, c2: 0x389668, p: [-0.11, 3.04, 0.06], s: [1.45, 0.65, 0.45], r: [0, 0.2, 0.45] },
        { g: ball(0.06, 5, 4), c: 0x1e5c3e, c2: 0x389668, p: [0.12, 3.04, 0.06], s: [1.45, 0.65, 0.45], r: [0, -0.2, -0.45] },
        { g: ball(0.03, 5, 4), c: C.berry, p: [-0.05, 3.03, 0.11] },
        { g: ball(0.03, 5, 4), c: C.berry, p: [0.06, 3.03, 0.11] },
        // hanging lantern housing, cap & stepped finial ring
        { g: cyl(0.025, 0.025, 0.18, 5), c: C.iron, p: [lx, 3.42, 0] },
        { g: cone(0.28, 0.24, 4), c: 0x242e45, c2: C.iron, p: [lx, ly + 0.24, 0], r: [0, Math.PI / 4, 0] },
        { g: cyl(0.055, 0.075, 0.05, 6), c: 0x222b40, c2: C.iron, p: [lx, ly + 0.36, 0] },
        { g: cyl(0.12, 0.04, 0.12, 4), c: C.iron, p: [lx, ly - 0.26, 0], r: [0, Math.PI / 4, 0] },
        snowPart(dome(0.24, 8, 3), [lx, ly + 0.28, 0], [1.05, 0.55, 1.05]),
        snowPart(dome(0.38, 8, 3), [0, 0, 0], [1, 0.38, 1])
      ];
      return E.merge(P);
    }), VMIron()));
    g.add(E.mesh(G("lampglass", () => E.merge([
      { g: cyl(0.17, 0.12, 0.38, 4), c: 0xffd788, c2: 0xfff8de, p: [lx, ly, 0], r: [0, Math.PI / 4, 0] },
      { g: cyl(0.10, 0.08, 0.24, 6), c: 0xffe8a6, c2: 0xffffff, p: [lx, ly + 0.02, 0] }
    ])), lampGlassMat()));
    const pool = E.mesh(G("lamphalo", () => E.merge([{ g: new THREE.PlaneGeometry(4.6, 4.6), c: 0xffb858, p: [lx, 0.055, 0], r: [-Math.PI / 2, 0, 0] }])), haloMat());
    pool.renderOrder = 3; g.add(pool);
    const sp = E.mesh(G("lampBill", () => E.merge([{ g: billQuad(), c: 0xffd78c, p: [lx, ly, 0] }])), lampGlowMat());
    sp.renderOrder = 4; sp.userData.noShadow = true; g.add(sp);
    return g;
  };
  /** Little wooden sled. */
  S.sled = function () {
    return E.mesh(G("sled", () => {
      const P = [];
      [-0.3, 0, 0.3].forEach((x) => P.push({ g: box(0.26, 0.06, 1.5), c: x ? 0xd93a48 : 0xe8554f, p: [x, 0.3, 0] }));
      [-0.36, 0.36].forEach((x) => { P.push({ g: box(0.06, 0.06, 1.7), c: 0x8d5c36, p: [x, 0.03, 0] }, { g: box(0.05, 0.26, 0.06), c: 0x8d5c36, p: [x, 0.16, 0.5] }, { g: box(0.05, 0.26, 0.06), c: 0x8d5c36, p: [x, 0.16, -0.5] }); });
      P.push({ g: box(0.86, 0.05, 0.08), c: 0x8d5c36, p: [0, 0.26, 0.5] }, { g: box(0.86, 0.05, 0.08), c: 0x8d5c36, p: [0, 0.26, -0.5] });
      return E.merge(P);
    }), VMW());
  };
  /** Friendly detailed snowman decoration (scarf tail, carrot nose, rosy cheeks, ribboned hat & buttons), ~2.3 tall. */
  S.snowman = function () {
    const g = new THREE.Group();
    g.add(E.mesh(G("snowman", () => {
      const P = [
        snowPart(dome(0.95, 8, 3), [0, 0, 0], [1, 0.2, 1]),
        { g: ball(0.7, 10, 7), c: 0xc2d8f2, c2: 0xf9fcff, ao: 0.18, p: [0, 0.58, 0], s: [1, 0.92, 1] },
        { g: ball(0.5, 10, 7), c: 0xcce0f5, c2: 0xffffff, ao: 0.14, p: [0, 1.38, 0] },
        { g: ball(0.37, 10, 7), c: 0xd6e6f8, c2: 0xffffff, ao: 0.1, p: [0, 2.0, 0] },
        // carrot nose with rings
        { g: cone(0.072, 0.36, 6), c: 0xe66e22, c2: 0xff9a44, p: [0, 2.0, 0.51], r: [Math.PI / 2, 0, 0] },
        // knit scarf + dual fluttering tails
        { g: new THREE.TorusGeometry(0.31, 0.095, 5, 10), c: 0xb62838, c2: C.berry, p: [0, 1.74, 0], r: [Math.PI / 2, 0, 0] },
        { g: box(0.16, 0.54, 0.06), c: 0xc82c3c, c2: 0xe84a58, p: [0.19, 1.48, 0.43], r: [-0.14, 0.12, 0.16] },
        { g: box(0.14, 0.42, 0.05), c: 0xa82230, c2: 0xd93a48, p: [0.08, 1.52, 0.41], r: [-0.1, -0.1, -0.18] },
        // top hat + red ribbon + holly accent + snow dusting
        { g: cyl(0.34, 0.34, 0.05, 10), c: 0x1a2442, c2: C.ink, p: [0, 2.31, 0] },
        { g: cyl(0.21, 0.24, 0.34, 10), c: 0x1a2442, c2: 0x2b3b66, p: [0, 2.49, 0] },
        { g: cyl(0.244, 0.244, 0.075, 10), c: C.berry, p: [0, 2.37, 0] },
        { g: ball(0.05, 5, 4), c: 0x379068, p: [0.22, 2.4, 0.14], s: [1.3, 0.7, 0.6] },
        { g: ball(0.04, 5, 4), c: 0xff5a5a, p: [0.24, 2.39, 0.18] },
        snowPart(dome(0.21, 8, 3), [0, 2.65, 0], [1, 0.45, 1])
      ];
      [-1, 1].forEach((s) => {
        P.push({ g: ball(0.045, 6, 5), c: C.ink, p: [s * 0.13, 2.1, 0.33] });
        P.push({ g: ball(0.055, 6, 4), c: 0xff8ea0, p: [s * 0.21, 1.98, 0.29], s: [1.15, 0.85, 0.55] });   // rosy cheeks
        P.push({ g: cyl(0.025, 0.036, 0.76, 5), c: 0x5f3d24, p: [s * 0.78, 1.54, 0], r: [0, 0, -s * 1.02] });
        P.push({ g: cyl(0.015, 0.02, 0.22, 4), c: 0x5f3d24, p: [s * 1.05, 1.78, 0], r: [0, 0, -s * 0.55] });
      });
      [-0.14, -0.07, 0, 0.07, 0.14].forEach((x) => P.push({ g: ball(0.028, 5, 4), c: C.ink, p: [x, 1.88 - 0.03 * Math.cos(x * 9), 0.35] }));
      [1.5, 1.28, 1.06].forEach((y, i) => P.push({ g: ball(0.052, 6, 5), c: C.ink, p: [0, y, 0.49 - Math.abs(i - 1) * 0.04 + (i === 1 ? 0.01 : 0)] }));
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

  /** Cozy winter cottage with stone masonry foundation, roof rafters, porch railings, recessed shuttered windows,
      twilight-reactive glow, and chimney smoke. About 10 wide, faces +z. opts = { noDoor? }. */
  S.house = function (opts) {
    ensureTwilightSync();
    const noDoor = !!(opts && opts.noDoor);
    const g = new THREE.Group(), W = 10, Hh = 4.6, D = 5, F = D / 2, RH = 3.2, P = [], L = [], HL = [];
    const cg = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_cottage.glb");
    if (cg && cg.walls_body && cg.roof_snow && cg.stone_base && cg.door_default && cg.glow_panes) {
      // Merge walls + roof + stone base into ONE shared VM() base (keeping Baker draw calls identical to procedural)
      // and clone per house so town.js tintHouse() never mutates shared cached vertex colors.
      const baseKey = "house.glb.base:" + (noDoor ? "1" : "0");
      const baseMerged = G(baseKey, () => {
        const parts = [{ g: cg.walls_body }, { g: cg.roof_snow }, { g: cg.stone_base }];
        if (!noDoor) parts.push({ g: cg.door_default });
        return E.merge(parts);
      });
      const houseGeo = baseMerged.clone();
      houseGeo.userData.shared = false;
      g.add(E.mesh(houseGeo, VM()));
      g.add(E.mesh(cg.glow_panes, glowMat()));
      const hList = [
        [1.3, 2.5, F + 0.48, 1.15, 0xffd282],
        [-3.25, 2.75, F + 0.22, 2.5, 0xffc66e],
        [-3.25, 0.055, F + 1.35, [3.6, 2.8, 1], 0xffb34d, [-Math.PI / 2, 0, 0]],
        [3.25, 2.75, F + 0.22, 2.5, 0xffc66e],
        [3.25, 0.055, F + 1.35, [3.6, 2.8, 1], 0xffb34d, [-Math.PI / 2, 0, 0]],
        [0, 0.31, F + 1.55, [5.8, 2.8, 1], 0xffc468, [-Math.PI / 2, 0, 0]],
        [0, 0.055, F + 4.35, [6.4, 3.6, 1], 0xffc05e, [-Math.PI / 2, 0, 0]],
        [0, Hh + 1.2, F + 0.22, 1.25, 0xffc66e]
      ];
      const hm = E.mesh(E.merge(hList.map(([x, y, z, s, c, r]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s, r }))), haloMat());
      hm.renderOrder = 3; g.add(hm);
      const sm = S.smoke(1.1, 5); sm.position.set(2.7, Hh + 4.15, -0.6); g.add(sm);
      const sh = shMesh([shPart(0, 0, F + 0.6, 1, 0, W * 1.5, 5.2, 0.8), shPart(0, W / 2 + 2.2, 1.2, SUN_SH[0], SUN_SH[1], 9.5, D + 5, 0.62)]);
      g.add(sh);
      return g;
    }
    const wallLo = 0x93352f, wallHi = 0xc9554a, lightCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d];

    // stone foundation plinth + chamfered cap ledge + staggered stone masonry blocks
    P.push({ g: box(W + 0.3, 0.52, D + 0.3), c: 0x5c687e, c2: 0x8995ab, ao: 0.3, p: [0, 0.26, 0] });
    P.push({ g: box(W + 0.38, 0.1, D + 0.38), c: 0x8693a9, c2: 0xaab6cb, p: [0, 0.54, 0] });
    for (let i = -3; i <= 3; i++) {
      const bw = 1.24 + ((i * 3) % 3) * 0.08, bh = 0.24 + (i % 2) * 0.05;
      P.push({ g: box(bw, bh, 0.14), c: i % 2 ? 0x738096 : 0x8a97ad, c2: 0xa4b1c6, p: [i * 1.38, 0.18 + (i % 2) * 0.14, F + 0.16] });
      P.push({ g: box(bw, bh, 0.14), c: i % 2 ? 0x6c788e : 0x828ea4, c2: 0x9ba8bd, p: [i * 1.38, 0.18 + ((i + 1) % 2) * 0.14, -F - 0.16] });
    }
    [-1, 1].forEach((s) => {
      for (let i = -1; i <= 1; i++) P.push({ g: box(0.14, 0.25, 1.35), c: i % 2 ? 0x727f95 : 0x8996ac, p: [s * (W / 2 + 0.16), 0.2 + (i % 2) * 0.12, i * 1.55] });
    });

    // clapboard siding walls + gable triangle + corner trim boards
    P.push({ g: box(W, Hh, D), c: wallLo, c2: wallHi, ao: 0.12, p: [0, Hh / 2, 0] });
    const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: wallHi, c2: 0xb5483f, p: [0, Hh, -F] });
    for (let y = 1.0; y < Hh; y += 0.6) P.push({ g: box(W - 0.1, 0.045, 0.04), c: 0x8a302b, p: [0, y, F + 0.005] });
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.26, Hh, 0.26), c: 0xd9d2c4, c2: C.trim, p: [s * W / 2, Hh / 2, F] });
      P.push({ g: box(0.24, Hh, 0.24), c: 0xd9d2c4, c2: C.trim, p: [s * W / 2, Hh / 2, -F] });
    });

    // roof slabs, overhanging timber rafters, gable bargeboard & truss, snow blanket, icicles, string lights
    const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 1.15;
    P.push({ g: box(0.22, 1.5, 0.2), c: 0x5f3c22, c2: 0x8d5c36, p: [0, Hh + RH - 0.8, F + 0.42] });
    P.push({ g: box(5.2, 0.18, 0.2), c: 0x5f3c22, c2: 0x8d5c36, p: [0, Hh + 0.1, F + 0.18] });
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [s * (d * ca + n * sa), Hh + RH - d * sa + n * ca, z];
      P.push({ g: box(len, 0.22, D + 1.5), c: 0x4a2c2c, c2: 0x6a4038, p: at(len / 2 - 0.08, 0.12, 0), r: [0, 0, -s * ang] });
      P.push({ g: box(len, 0.14, 0.18), c: 0x684228, c2: 0x92623c, p: at(len / 2 - 0.08, -0.05, F + 0.65), r: [0, 0, -s * ang] });
      // exposed roof rafters along eaves & front gable
      for (let z = -F - 0.5; z <= F + 0.51; z += 1.1) P.push({ g: box(0.65, 0.14, 0.14), c: 0x5e3b22, c2: 0x895a36, p: at(len - 0.18, -0.02, z), r: [0, 0, -s * ang] });
      P.push({ g: box(len + 0.12, 0.34, D + 1.7), c: C.snowLo, c2: 0xffffff, p: at(len / 2 - 0.1, 0.4, 0), r: [0, 0, -s * ang] });
      for (let i = 0; i < 4; i++) { const d = 0.75 + i * (len - 1.1) / 3; P.push(snowPart(ball(0.48, 5, 3), at(d, 0.42, F + 0.8), [1.15, 0.5, 0.46], [0, 0, -s * ang])); }
      P.push(snowPart(ball(0.42, 5, 3), at(len - 0.1, 0.36, 0), [0.7, 0.6, (D + 1.7) / 0.84], [0, 0, -s * ang]));
      for (let i = 0; i < 5; i++) { const d = 1.0 + i * (len - 1.3) / 4, h = 0.3 + ((i * 7) % 5) * 0.09, q = at(d, 0.0, F + 0.68); P.push({ g: cone(0.065, h, 4), c: 0xe9f6ff, c2: 0xa9d6f5, p: [q[0], q[1] - h / 2, q[2]], r: [Math.PI, 0, 0] }); }
      for (let i = 0; i < 7; i++) { const q = at(0.75 + i * (len - 1.5) / 6, -0.18, F + 0.45); L.push({ g: new THREE.OctahedronGeometry(0.11, 0), c: lightCols[(i + (s > 0 ? 2 : 0)) % 5], p: [q[0], q[1] - 0.12 - (i % 2) * 0.04, q[2]] }); }
    });
    P.push(snowPart(cyl(0.36, 0.36, D + 1.7, 8), [0, Hh + RH + 0.42, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));

    // brick & stone chimney with terracotta flue pot & snow puff (hue kept outside tintHouse red range)
    P.push(
      { g: box(0.98, 2.35, 0.98), c: 0x7d4c3e, c2: 0x9c604e, p: [2.7, Hh + 2.5, -0.6] },
      { g: box(1.22, 0.24, 1.22), c: 0x738096, c2: C.stone, p: [2.7, Hh + 3.74, -0.6] },
      { g: cyl(0.24, 0.28, 0.26, 7), c: 0x7a4a3c, c2: 0x995e4c, p: [2.7, Hh + 3.96, -0.6] },
      snowPart(dome(0.56, 9, 4), [2.7, Hh + 3.82, -0.6], [1, 0.45, 1])
    );

    // porch: wide cozy deck (6.4 x 3.1), stepped front stairs, timber posts, side & corner railings leaving spacious wings (x=±1.95, z=F+1.55)
    P.push(
      { g: box(6.4, 0.3, 3.1), c: 0x6e4627, c2: 0x9a6a3e, ao: 0.25, p: [0, 0.15, F + 1.55] },
      { g: box(2.6, 0.15, 0.62), c: 0x8d5c36, p: [0, 0.075, F + 3.4] },
      snowPart(box(2.4, 0.06, 0.44), [0, 0.17, F + 3.4])
    );
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.24, 3.24, 0.24), c: 0x6e4627, c2: 0x9a6a3e, p: [s * 2.95, 1.92, F + 2.86] });
      P.push({ g: box(0.34, 0.34, 0.34), c: C.stone, p: [s * 2.95, 0.35, F + 2.86] });
      // wide side porch railings + front wing railings (leaving wide 2.9 center opening & spacious ±1.95 wings!)
      P.push({ g: box(0.11, 0.11, 2.76), c: 0xd9d2c4, c2: C.trim, p: [s * 2.95, 1.05, F + 1.48] }, { g: box(0.09, 0.09, 2.76), c: 0xd9d2c4, p: [s * 2.95, 0.45, F + 1.48] });
      for (let z = 0.36; z <= 2.58; z += 0.44) P.push({ g: box(0.07, 0.62, 0.07), c: C.trim, p: [s * 2.95, 0.75, F + z] });
      P.push({ g: box(1.5, 0.11, 0.11), c: C.trim, p: [s * 2.2, 1.05, F + 2.86] }, { g: box(1.5, 0.09, 0.09), c: 0xd9d2c4, p: [s * 2.2, 0.45, F + 2.86] });
      [1.54, 1.98, 2.42].forEach((bx) => P.push({ g: box(0.07, 0.65, 0.07), c: C.trim, p: [s * bx, 0.72, F + 2.86] }));
      P.push(snowPart(dome(0.62, 9, 3), [s * 3.55, 0, F + 2.2], [1, 0.45, 1.45]));
    });
    P.push(
      { g: box(6.8, 0.18, 3.35), c: 0x4a2c2c, c2: 0x6a4038, p: [0, 3.74, F + 1.62], r: [0.14, 0, 0] },
      { g: box(6.96, 0.28, 3.48), c: C.snowLo, c2: 0xffffff, p: [0, 3.96, F + 1.64], r: [0.14, 0, 0] }
    );
    [-2.8, -1.7, -0.6, 0.6, 1.7, 2.8].forEach((x, i) => P.push(snowPart(ball(0.46, 6, 4), [x, 3.72, F + 3.28], [1.0, 0.48 + (i % 2) * 0.08, 0.42])));

    // door, wreath, hanging porch lantern
    P.push({ g: box(1.9, 2.95, 0.12), c: C.trim, p: [0, 1.77, F + 0.03] });
    if (!noDoor) {
      P.push({ g: box(1.5, 2.65, 0.14), c: 0x1f5245, c2: 0x37806a, p: [0, 1.65, F + 0.06] }, { g: box(1.1, 0.9, 0.17), c: 0x2a6b59, p: [0, 0.95, F + 0.06] }, { g: ball(0.09, 5, 4), c: C.gold, p: [0.55, 1.5, F + 0.2] });
      L.push({ g: box(0.95, 0.5, 0.16), c: 0xffd27a, c2: 0xfff1c0, p: [0, 2.55, F + 0.07] });
      P.push({ g: new THREE.TorusGeometry(0.36, 0.13, 5, 10), c: 0x24644a, c2: 0x3f9c70, p: [0, 1.85, F + 0.2] }, { g: ball(0.1, 5, 4), c: 0xe64555, p: [-0.09, 1.5, F + 0.3], s: [1.3, 0.8, 0.7] }, { g: ball(0.1, 5, 4), c: 0xe64555, p: [0.09, 1.5, F + 0.3], s: [1.3, 0.8, 0.7] });
      [[0.3, 2.05], [-0.33, 1.95], [0.1, 2.2]].forEach(([x, y]) => P.push({ g: ball(0.055, 5, 4), c: 0xff5a5a, p: [x, y, F + 0.32] }));
    }
    P.push({ g: box(0.06, 0.06, 0.32), c: C.iron, p: [1.3, 2.75, F + 0.16] }, { g: cone(0.17, 0.14, 4), c: C.iron, p: [1.3, 2.72, F + 0.32], r: [0, Math.PI / 4, 0] });
    L.push({ g: box(0.19, 0.28, 0.19), c: 0xffc35e, c2: 0xfff1c0, p: [1.3, 2.5, F + 0.32] });
    HL.push([1.3, 2.5, F + 0.48, 1.15, 0xffd282]);

    // deeper recessed windows: deep trim frame, interior reveal, warm glowing panes, crisp muntins, louvered shutters, snowy sill
    [-1, 1].forEach((s) => {
      const x = s * 3.25, y = 2.75;
      P.push(
        { g: box(2.12, 1.84, 0.10), c: 0xd9d2c4, c2: C.trim, p: [x, y, F + 0.05] },
        { g: box(1.86, 1.56, 0.06), c: 0x454d62, p: [x, y, F + 0.095] },   // recessed interior well frame
        { g: box(0.09, 1.48, 0.08), c: C.trim, p: [x, y, F + 0.16] },
        { g: box(1.76, 0.09, 0.08), c: C.trim, p: [x, y + 0.1, F + 0.16] }
      );
      L.push({ g: box(1.72, 1.42, 0.06), c: 0xffaf54, c2: 0xfff0b8, p: [x, y, F + 0.125] });
      [-1, 1].forEach((k) => {
        P.push({ g: box(0.44, 1.76, 0.12), c: 0x1a473b, c2: 0x357d67, p: [x + k * 1.28, y, F + 0.08] });
        P.push({ g: box(0.32, 0.62, 0.04), c: 0x235b4c, p: [x + k * 1.28, y + 0.42, F + 0.14] }, { g: box(0.32, 0.62, 0.04), c: 0x235b4c, p: [x + k * 1.28, y - 0.42, F + 0.14] });
      });
      P.push({ g: box(2.38, 0.16, 0.44), c: C.trim, p: [x, y - 0.95, F + 0.2] }, snowPart(ball(0.48, 6, 4), [x, y - 0.84, F + 0.22], [2.25, 0.22, 0.44]), snowPart(ball(0.46, 6, 4), [x, y + 0.94, F + 0.08], [1.95, 0.12, 0.26]));
      P.push(snowPart(dome(1, 8, 3), [s * 4.25, 0, F + 0.25], [1.45, 0.48, 0.85]), snowPart(dome(1, 8, 3), [s * 5.25, 0, F - 0.4], [1.25, 0.75, 1.55]));
      // tight warm window halo right on the glass plus a gentle warm snow pool below each window
      HL.push([x, y, F + 0.22, 2.5, 0xffc66e]);
      HL.push([x, 0.055, F + 1.35, [3.6, 2.8, 1], 0xffb34d, [-Math.PI / 2, 0, 0]]);
    });
    HL.push([0, 0.31, F + 1.55, [5.8, 2.8, 1], 0xffc468, [-Math.PI / 2, 0, 0]]);
    HL.push([0, 0.055, F + 4.35, [6.4, 3.6, 1], 0xffc05e, [-Math.PI / 2, 0, 0]]);

    // attic window
    P.push({ g: cyl(0.64, 0.64, 0.10, 12), c: C.trim, p: [0, Hh + 1.2, F + 0.05], r: [Math.PI / 2, 0, 0] }, { g: box(0.08, 0.98, 0.08), c: C.trim, p: [0, Hh + 1.2, F + 0.16] }, { g: box(0.98, 0.08, 0.08), c: C.trim, p: [0, Hh + 1.2, F + 0.16] });
    L.push({ g: cyl(0.47, 0.47, 0.08, 12), c: 0xffc878, c2: 0xfff3c4, p: [0, Hh + 1.2, F + 0.11], r: [Math.PI / 2, 0, 0] });
    HL.push([0, Hh + 1.2, F + 0.22, 1.25, 0xffc66e]);

    g.add(E.mesh(E.merge(P), VM()));
    g.add(E.mesh(E.merge(L), glowMat()));
    const hm = E.mesh(E.merge(HL.map(([x, y, z, s, c, r]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s, r }))), haloMat());
    hm.renderOrder = 3; g.add(hm);
    const sm = S.smoke(1.1, 5); sm.position.set(2.7, Hh + 4.15, -0.6); g.add(sm);
    const sh = shMesh([shPart(0, 0, F + 0.6, 1, 0, W * 1.5, 5.2, 0.8), shPart(0, W / 2 + 2.2, 1.2, SUN_SH[0], SUN_SH[1], 9.5, D + 5, 0.62)]);
    g.add(sh);
    return g;
  };

  /** Cozy storybook snowy cottage with 3 distinct chalet variants (0: Nordic cross-braced gable, 1: Swiss A-frame with attic balcony, 2: Hipped/gambrel stone-chimney cottage with bay window & dormer). */
  S.cabin = function (o) {
    o = o || {};
    ensureTwilightSync();
    const g = new THREE.Group(), W = o.w || 6, Hh = o.h || 3.2, D = o.d || 4, F = D / 2;
    const variant = o.variant != null ? (((o.variant | 0) % 3) + 3) % 3 : (Math.abs(((o.lo || 0) + Math.round(W * 7)) | 0) % 3);
    const RH = o.rise || (variant === 1 ? W * 0.48 : variant === 2 ? W * 0.34 : W * 0.32);
    const P = [], L = [], HL = [], lo = o.lo != null ? o.lo : 0x93352f, hi = o.hi != null ? o.hi : 0xc9554a, roof = o.roof || C.roof;
    const trimWood = 0x5c381f, trimWoodHi = 0x865430, pilasterLo = 0xd6cebf, pilasterHi = C.trim, shutCol = o.shutter || C.door;
    const lightCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d];
    // stone foundation plinth + chamfer cap + masonry accents
    P.push({ g: box(W + 0.28, 0.42, D + 0.28), c: 0x5c687e, c2: C.stone, ao: 0.3, p: [0, 0.21, 0] });
    P.push({ g: box(W + 0.34, 0.08, D + 0.34), c: 0x8895ab, c2: 0xaab6cb, p: [0, 0.43, 0] });
    for (let i = -2; i <= 2; i++) {
      P.push({ g: box(W * 0.16, 0.2, 0.1), c: i % 2 ? 0x6f7c92 : 0x8794aa, p: [i * W * 0.18, 0.18 + (i % 2) * 0.1, F + 0.14] });
    }
    const wallH = variant === 1 ? Hh * 0.82 : Hh;
    P.push({ g: box(W, wallH, D), c: lo, c2: hi, ao: 0.14, p: [0, wallH / 2 + 0.1, 0] });
    if (variant === 2) {
      // Variant 2: cozy gambrel / mansard-hipped upper profile with projecting bay window & snowy dormer
      const gLo = RH * 0.56, gMidW = W * 0.32;
      const gTri = new THREE.Shape();
      gTri.moveTo(-W / 2, 0); gTri.lineTo(W / 2, 0); gTri.lineTo(gMidW, gLo); gTri.lineTo(0, RH); gTri.lineTo(-gMidW, gLo); gTri.closePath();
      P.push({ g: new THREE.ExtrudeGeometry(gTri, { depth: D, bevelEnabled: false }), c: hi, c2: lo, p: [0, wallH + 0.1, -F] });
      [-1, 1].forEach((s) => {
        const lAng = Math.atan2(gLo, W / 2 - gMidW), lLen = Math.hypot(gLo, W / 2 - gMidW) + 0.45;
        const uAng = Math.atan2(RH - gLo, gMidW), uLen = Math.hypot(RH - gLo, gMidW) + 0.25;
        const lx = s * (W / 2 + gMidW) * 0.5 + s * 0.14, ly = wallH + 0.1 + gLo * 0.5;
        const ux = s * gMidW * 0.5, uy = wallH + 0.1 + (gLo + RH) * 0.5;
        P.push({ g: box(lLen, 0.18, D + 0.82), c: roof, p: [lx, ly + 0.06, 0], r: [0, 0, -s * lAng] });
        P.push({ g: box(lLen + 0.06, 0.26, D + 0.94), c: C.snowLo, c2: SNOW_HI, p: [lx + s * 0.08, ly + 0.24, 0], r: [0, 0, -s * lAng] });
        P.push({ g: box(uLen, 0.18, D + 0.82), c: roof, p: [ux, uy + 0.06, 0], r: [0, 0, -s * uAng] });
        P.push({ g: box(uLen + 0.06, 0.26, D + 0.94), c: C.snowLo, c2: SNOW_HI, p: [ux, uy + 0.24, 0], r: [0, 0, -s * uAng] });
        for (let i = 0; i < 4; i++) {
          const d = 0.2 + i * 0.26;
          P.push(snowPart(ball(0.32, 6, 4), [s * (W / 2 - d * (W / 2 - gMidW) + 0.25), wallH + 0.28 + d * gLo, F + 0.44], [1.0, 0.46, 0.42]));
        }
      });
      P.push(snowPart(cyl(0.28, 0.28, D + 0.94, 7), [0, wallH + 0.1 + RH + 0.30, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));
      // snowy front roof dormer
      const dmW = Math.min(2.2, W * 0.28), dmH = 1.05, dmZ = F * 0.42;
      P.push({ g: box(dmW, dmH, 1.5), c: hi, c2: lo, p: [0, wallH + RH * 0.52, dmZ] });
      const dTri = new THREE.Shape(); dTri.moveTo(-dmW * 0.55, 0); dTri.lineTo(dmW * 0.55, 0); dTri.lineTo(0, 0.72); dTri.closePath();
      P.push({ g: new THREE.ExtrudeGeometry(dTri, { depth: 1.7, bevelEnabled: false }), c: roof, p: [0, wallH + RH * 0.52 + dmH * 0.5, dmZ - 0.85] });
      P.push(snowPart(ball(0.45, 7, 5), [0, wallH + RH * 0.52 + dmH * 0.5 + 0.52, dmZ + 0.05], [dmW * 0.72, 0.32, 1.15]));
      P.push({ g: box(dmW * 0.58, dmH * 0.58, 0.08), c: C.trim, p: [0, wallH + RH * 0.52, dmZ + 0.76] });
      L.push({ g: new THREE.PlaneGeometry(dmW * 0.42, dmH * 0.42), c: 0xffc668, c2: 0xfff2c0, p: [0, wallH + RH * 0.52, dmZ + 0.81] });
    } else {
      const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
      P.push({ g: new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: hi, c2: lo, p: [0, wallH + 0.1, -F] });
    }
    // cream/cedar vertical timber corner pilasters + horizontal under-eave timber beams
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
      P.push({ g: box(0.26, wallH + 0.08, 0.26), c: pilasterLo, c2: pilasterHi, ao: 0.18, p: [sx * (W / 2 - 0.01), wallH / 2 + 0.12, sz * (F - 0.01)] });
    }));
    P.push({ g: box(W + 0.24, 0.16, D + 0.22), c: trimWood, c2: trimWoodHi, p: [0, wallH + 0.08, 0] });
    if (variant !== 2) {
      // pitched roof + eaves overhang rafters + icicles + snow + festive string lights (variants 0 and 1)
      const overH = variant === 1 ? 1.18 : 0.72;
      const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + overH;
      [-1, 1].forEach((s) => {
        const at = (d, n, z) => [s * (d * ca + n * sa), wallH + 0.1 + RH - d * sa + n * ca, z];
        P.push({ g: box(len, 0.18, D + (variant === 1 ? 1.25 : 0.88)), c: roof, p: at(len / 2 - 0.06, 0.1, 0), r: [0, 0, -s * ang] });
        // subtle overlapping shingle ridge courses along slope
        for (let si = 1; si <= 3; si++) {
          P.push({ g: box(0.10, 0.04, D + (variant === 1 ? 1.22 : 0.86)), c: 0x2e1f1f, p: at(si * (len * 0.24), 0.20, 0), r: [0, 0, -s * ang] });
        }
        [-F - 0.41, F + 0.41].forEach((fz) => P.push({ g: box(len, 0.16, 0.09), c: trimWood, c2: trimWoodHi, p: at(len / 2 - 0.06, -0.02, fz), r: [0, 0, -s * ang] }));
        const rStep = Math.max(0.85, (D + 0.5) / 5);
        for (let rz = -F - 0.25; rz <= F + 0.26; rz += rStep) {
          P.push({ g: box(0.56, 0.11, 0.11), c: trimWood, c2: trimWoodHi, p: at(len - 0.24, -0.03, rz), r: [0, 0, -s * ang] });
        }
        P.push({ g: box(len + 0.08, 0.28, D + (variant === 1 ? 1.38 : 1.02)), c: C.snowLo, c2: SNOW_HI, p: at(len / 2 - 0.08, 0.31, 0), r: [0, 0, -s * ang] });
        for (let i = 0; i < 4; i++) P.push(snowPart(ball(0.34, 6, 4), at(0.45 + i * (len - 0.75) / 3, 0.32, F + 0.47), [1.05, 0.48, 0.44], [0, 0, -s * ang]));
        for (let i = 0; i < 4; i++) {
          const q = at(0.6 + i * (len - 0.9) / 3, -0.04, F + 0.44), ih = 0.24 + ((i * 3) % 4) * 0.06;
          P.push({ g: cone(0.052, ih, 4), c: 0xeaf7ff, c2: 0x9ed2f5, p: [q[0], q[1] - ih * 0.5, q[2]], r: [Math.PI, 0, 0] });
        }
        for (let i = 0; i < 4; i++) {
          const q = at(len - 0.14, -0.02, -F * 0.75 + i * (D * 0.5)), ih = 0.26 + ((i + 1) % 3) * 0.07;
          P.push({ g: cone(0.055, ih, 4), c: 0xeaf7ff, c2: 0x9ed2f5, p: [q[0], q[1] - ih * 0.5, q[2]], r: [Math.PI, 0, 0] });
        }
        for (let i = 0; i < 5; i++) {
          const q = at(0.45 + i * (len - 0.8) / 4, -0.14, F + 0.42);
          L.push({ g: new THREE.OctahedronGeometry(0.09, 0), c: lightCols[(i + (s > 0 ? 2 : 0)) % 5], p: [q[0], q[1] - 0.09 - (i % 2) * 0.035, q[2]] });
        }
      });
      P.push(snowPart(cyl(0.26, 0.26, D + (variant === 1 ? 1.38 : 1.02), 7), [0, wallH + 0.1 + RH + 0.32, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));
    }
    // Variant-specific architectural details & exposed gable timber collar trim
    P.push({ g: box(W * 0.46, 0.11, 0.12), c: trimWood, c2: trimWoodHi, p: [0, wallH + RH * 0.62, F + 0.06] });
    if (variant === 0) {
      // Variant 0: Classic Nordic timber gable cottage with cross-braced gable & dormer window
      P.push({ g: box(W * 0.58, 0.14, 0.14), c: trimWood, c2: trimWoodHi, p: [0, wallH + RH * 0.34, F + 0.09] });
      P.push({ g: box(0.16, RH * 0.62, 0.14), c: trimWood, c2: trimWoodHi, p: [0, wallH + RH * 0.66, F + 0.09] });
      [-1, 1].forEach((s) => P.push({ g: box(0.12, RH * 0.44, 0.12), c: trimWood, c2: trimWoodHi, p: [s * W * 0.16, wallH + RH * 0.2, F + 0.09], r: [0, 0, s * 0.56] }));
      P.push({ g: cyl(0.46, 0.46, 0.09, 10), c: C.trim, p: [0, wallH + RH * 0.62, F + 0.06], r: [Math.PI / 2, 0, 0] });
      L.push({ g: cyl(0.32, 0.32, 0.07, 10), c: 0xffc878, c2: 0xfff3c4, p: [0, wallH + RH * 0.62, F + 0.11], r: [Math.PI / 2, 0, 0] });
    } else if (variant === 1) {
      // Variant 1: Swiss chalet projecting attic balcony + timber brackets + French balcony window
      const bW = W * 0.56, bY = wallH + 0.18, bD = 1.05, bZ = F + bD * 0.5;
      P.push({ g: box(bW, 0.16, bD), c: trimWood, c2: trimWoodHi, p: [0, bY, bZ] });
      P.push({ g: box(bW + 0.08, 0.09, 0.10), c: trimWoodHi, p: [0, bY + 0.68, F + bD - 0.06] });
      P.push(snowPart(box(bW + 0.04, 0.07, 0.14), [0, bY + 0.76, F + bD - 0.06]));
      [-1, 1].forEach((s) => {
        P.push({ g: box(0.11, 0.7, 0.11), c: trimWood, p: [s * (bW * 0.46), bY + 0.36, F + bD - 0.06] });
        P.push({ g: box(0.13, 0.85, 0.13), c: trimWood, c2: trimWoodHi, p: [s * (bW * 0.38), bY - 0.36, F + 0.38], r: [-0.62, 0, 0] });
        P.push({ g: box(0.12, 0.72, 0.12), c: trimWood, c2: trimWoodHi, p: [s * (W * 0.44), wallH - 0.25, F + 0.25], r: [-0.55, 0, 0] });
      });
      for (let bx = -bW * 0.35; bx <= bW * 0.36; bx += Math.max(0.45, bW * 0.18)) {
        P.push({ g: box(0.08, 0.58, 0.06), c: pilasterHi, p: [bx, bY + 0.34, F + bD - 0.06] });
      }
      P.push({ g: box(1.36, 1.48, 0.09), c: C.trim, p: [0, bY + 0.82, F + 0.03] });
      L.push({ g: new THREE.PlaneGeometry(1.06, 1.24), c: 0xffc668, c2: 0xfff3c4, p: [0, bY + 0.82, F + 0.09] });
    }
    // brick / stone chimney (variant 2 gets a bold exterior stone chimney on the side!)
    let smX, smY, smZ;
    if (variant === 2) {
      const chX = W * 0.5 + 0.24, chZ = -D * 0.08;
      P.push(
        { g: box(0.95, wallH + RH * 0.92, 1.15), c: 0x5c687e, c2: 0x8f9cb2, ao: 0.25, p: [chX, (wallH + RH * 0.92) * 0.5, chZ] },
        { g: box(1.12, 0.22, 1.32), c: 0x738096, c2: 0xaab6cb, p: [chX, wallH + RH * 0.92 + 0.1, chZ] },
        snowPart(dome(0.55, 7, 3), [chX, wallH + RH * 0.92 + 0.2, chZ], [1, 0.42, 1.15])
      );
      smX = chX; smY = wallH + RH * 0.92 + 0.36; smZ = chZ;
    } else {
      const chX = W * 0.27, chZ = -D * 0.12;
      P.push(
        { g: box(0.68, 1.5, 0.68), c: 0x7d4c3e, c2: 0x9c604e, p: [chX, wallH + RH * 0.72, chZ] },
        { g: box(0.84, 0.18, 0.84), c: C.stone, p: [chX, wallH + RH * 0.72 + 0.8, chZ] },
        { g: cyl(0.18, 0.22, 0.22, 7), c: 0x7a4a3c, c2: 0x995e4c, p: [chX, wallH + RH * 0.72 + 0.98, chZ] },
        snowPart(dome(0.4, 7, 3), [chX, wallH + RH * 0.72 + 0.88, chZ], [1, 0.45, 1])
      );
      smX = chX; smY = wallH + RH * 0.72 + 1.18; smZ = chZ;
    }
    // porch beam, posts, steps, delicate porch eave icicles
    const dx = o.doorX || 0;
    P.push({ g: box(W * 0.42, 0.2, 1.25), c: C.woodD, c2: C.wood, ao: 0.2, p: [dx, 0.1, F + 0.62] });
    P.push({ g: box(W * 0.44, 0.16, 1.35), c: roof, p: [dx, wallH * 0.68, F + 0.68], r: [0.18, 0, 0] });
    P.push({ g: box(W * 0.46, 0.22, 1.42), c: C.snowLo, c2: SNOW_HI, p: [dx, wallH * 0.68 + 0.16, F + 0.7], r: [0.18, 0, 0] });
    for (let i = -1; i <= 1; i++) P.push({ g: cone(0.045, 0.2 + Math.abs(i) * 0.04, 4), c: 0xeaf7ff, c2: 0x9ed2f5, p: [dx + i * W * 0.14, wallH * 0.68 - 0.14, F + 1.33], r: [Math.PI, 0, 0] });
    [-1, 1].forEach((s) => P.push({ g: box(0.14, wallH * 0.64, 0.14), c: C.woodD, c2: C.wood, p: [dx + s * (W * 0.18), wallH * 0.32, F + 1.15] }));
    if (o.door !== false) {
      P.push(
        { g: box(1.15, 1.85, 0.1), c: C.trim, p: [dx, 1.02, F + 0.02] },
        { g: box(0.9, 1.68, 0.14), c: o.door || C.door, p: [dx, 0.96, F + 0.04] },
        { g: ball(0.052, 5, 4), c: C.gold, p: [dx + 0.28, 0.94, F + 0.13] },
        { g: new THREE.TorusGeometry(0.24, 0.075, 5, 10), c: 0x1e5c42, c2: 0x3b966a, p: [dx, 1.28, F + 0.14] },
        { g: ball(0.068, 5, 4), c: C.berry, p: [dx, 1.04, F + 0.21], s: [1.4, 0.85, 0.7] },
        { g: ball(0.042, 4, 4), c: C.berry, p: [dx - 0.2, 1.38, F + 0.22] },
        { g: ball(0.042, 4, 4), c: C.berry, p: [dx + 0.2, 1.38, F + 0.22] },
        { g: box(0.05, 0.05, 0.24), c: C.iron, p: [dx + 0.8, 1.72, F + 0.12] },
        { g: cone(0.13, 0.11, 4), c: C.iron, p: [dx + 0.8, 1.7, F + 0.24], r: [0, Math.PI / 4, 0] }
      );
      L.push({ g: box(0.14, 0.22, 0.14), c: 0xffc660, c2: 0xfff2c2, p: [dx + 0.8, 1.54, F + 0.24] });
      HL.push([dx + 0.8, 1.54, F + 0.36, 1.0, 0xffd282]);
      HL.push([dx, 0.055, F + 1.45, [3.2, 2.3, 1], 0xffbd5c, [-Math.PI / 2, 0, 0]]);
    }
    const wins = o.wins || [[-W * 0.31, wallH * 0.54, 1.05, 0.95], [W * 0.31, wallH * 0.54, 1.05, 0.95]];
    wins.forEach(([wx, wy, ww, wh], wi) => {
      const cy = Math.min(wy, wallH * 0.58);
      if (variant === 2 && wi === 1 && !o.noBay) {
        // Variant 2: welcoming projecting bay window on right side
        P.push(
          { g: box(ww + 0.5, wh + 0.45, 0.62), c: hi, c2: lo, p: [wx, cy - 0.06, F + 0.28] },
          { g: box(ww + 0.72, 0.14, 0.78), c: roof, p: [wx, cy + wh * 0.5 + 0.22, F + 0.32], r: [0.2, 0, 0] },
          snowPart(ball(0.45, 6, 4), [wx, cy + wh * 0.5 + 0.32, F + 0.34], [ww + 0.65, 0.22, 0.75]),
          { g: box(ww + 0.22, wh + 0.22, 0.08), c: C.trim, p: [wx, cy, F + 0.60] },
          { g: box(0.055, wh + 0.02, 0.07), c: C.trim, p: [wx, cy, F + 0.65] },
          { g: box(ww + 0.02, 0.055, 0.07), c: C.trim, p: [wx, cy, F + 0.65] },
          { g: box(ww + 0.16, 0.18, 0.22), c: trimWood, c2: trimWoodHi, p: [wx, cy - wh / 2 - 0.14, F + 0.72] },
          { g: box(ww + 0.06, 0.10, 0.16), c: 0x1e5c42, c2: 0x3b966a, p: [wx, cy - wh / 2 - 0.02, F + 0.74] },
          snowPart(ball(0.35, 6, 4), [wx, cy - wh / 2 - 0.04, F + 0.76], [ww + 0.35, 0.18, 0.32])
        );
        L.push({ g: new THREE.PlaneGeometry(ww, wh), c: 0xffb357, c2: 0xfff0b8, p: [wx, cy, F + 0.645] });
        HL.push([wx, cy, F + 0.74, [1.65, 1.55, 1], 0xffc66e, [0, 0, 0]]);
        HL.push([wx, 0.055, F + 1.45, [2.7, 2.0, 1], 0xffb452, [-Math.PI / 2, 0, 0]]);
      } else {
        P.push(
          { g: box(ww + 0.22, wh + 0.22, 0.08), c: C.trim, p: [wx, cy, F + 0.02] },
          { g: box(0.055, wh + 0.02, 0.07), c: C.trim, p: [wx, cy, F + 0.08] },
          { g: box(ww + 0.02, 0.055, 0.07), c: C.trim, p: [wx, cy, F + 0.08] },
          { g: box(0.26, wh + 0.08, 0.07), c: shutCol, c2: 0x3d8b72, p: [wx - ww * 0.5 - 0.24, cy, F + 0.045] },
          { g: box(0.26, wh + 0.08, 0.07), c: shutCol, c2: 0x3d8b72, p: [wx + ww * 0.5 + 0.24, cy, F + 0.045] },
          { g: box(ww + 0.32, 0.11, 0.22), c: C.trim, p: [wx, cy - wh / 2 - 0.08, F + 0.09] },
          { g: box(ww + 0.14, 0.18, 0.20), c: trimWood, c2: trimWoodHi, p: [wx, cy - wh / 2 - 0.20, F + 0.14] },
          { g: box(ww + 0.04, 0.10, 0.14), c: 0x1e5c42, c2: 0x3b966a, p: [wx, cy - wh / 2 - 0.08, F + 0.16] },
          { g: ball(0.04, 4, 4), c: C.berry, p: [wx - ww * 0.22, cy - wh / 2 - 0.04, F + 0.22] },
          { g: ball(0.04, 4, 4), c: C.berry, p: [wx + ww * 0.22, cy - wh / 2 - 0.04, F + 0.22] },
          snowPart(ball(0.35, 6, 4), [wx, cy - wh / 2 - 0.01, F + 0.16], [ww + 0.35, 0.18, 0.32])
        );
        L.push({ g: new THREE.PlaneGeometry(ww, wh), c: 0xffb357, c2: 0xfff0b8, p: [wx, cy, F + 0.065] });
        HL.push([wx, cy, F + 0.16, [1.65, 1.55, 1], 0xffc66e, [0, 0, 0]]);
        HL.push([wx, 0.055, F + 1.1, [2.7, 2.0, 1], 0xffb452, [-Math.PI / 2, 0, 0]]);
      }
    });
    g.add(E.mesh(E.merge(P), VMW()));
    if (L.length) g.add(E.mesh(E.merge(L), glowMat()));
    if (HL.length) {
      const hm = E.mesh(E.merge(HL.map(([x, y, z, s, c, r]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s, r }))), haloMat());
      hm.renderOrder = 3; g.add(hm);
    }
    if (!o.noSmoke && !E.reduceMotion) {
      const sm = S.smoke(0.76, 3.2); sm.position.set(smX, smY, smZ); g.add(sm);
    }
    return g;
  };

  /* ---------------- New AAA Reusable Props ---------------- */

  /** Cozy snow-dusted wooden park bench (~2.0 wide, faces +z). */
  S.bench = function () {
    return E.mesh(G("bench", () => {
      const P = [
        // wooden seat & backrest planks
        { g: box(2.05, 0.09, 0.24), c: 0x7d4c2a, c2: 0xb47b47, p: [0, 0.56, 0.14] },
        { g: box(2.05, 0.09, 0.24), c: 0x764726, c2: 0xac7341, p: [0, 0.56, -0.14] },
        { g: box(2.05, 0.18, 0.09), c: 0x84522d, c2: 0xba804c, p: [0, 0.86, -0.3], r: [-0.14, 0, 0] },
        { g: box(2.05, 0.2, 0.09), c: 0x7a4a28, c2: 0xb27946, p: [0, 1.12, -0.34], r: [-0.14, 0, 0] },
        // snow dusting on seat corners & backrest rail
        snowPart(box(1.94, 0.08, 0.15), [0, 1.25, -0.35], [1, 1, 1], [-0.14, 0, 0]),
        snowPart(ball(0.32, 7, 4), [-0.62, 0.62, 0.04], [1.6, 0.22, 0.85]),
        snowPart(ball(0.28, 7, 4), [0.68, 0.62, -0.05], [1.3, 0.2, 0.75])
      ];
      [-0.82, 0.82].forEach((x) => {
        P.push(
          { g: box(0.1, 0.56, 0.1), c: 0x222b40, c2: C.iron, ao: 0.3, p: [x, 0.28, 0.22] },
          { g: box(0.1, 0.56, 0.1), c: 0x222b40, c2: C.iron, ao: 0.3, p: [x, 0.28, -0.22] },
          { g: box(0.1, 0.08, 0.56), c: C.iron, p: [x, 0.5, 0] },
          { g: box(0.09, 0.7, 0.09), c: C.iron, p: [x, 0.88, -0.32], r: [-0.14, 0, 0] },
          { g: box(0.08, 0.07, 0.52), c: 0x28334c, p: [x, 0.74, -0.02] },
          { g: box(0.07, 0.22, 0.07), c: C.iron, p: [x, 0.64, 0.2] },
          snowPart(dome(0.26, 7, 3), [x, 0, 0], [1.1, 0.35, 1.6])
        );
      });
      return E.merge(P);
    }), VMW());
  };

  /** Stone-ring village firepit with crossed logs, warm glowing embers, flickering flames, and animated sparks/smoke. */
  S.firepit = function () {
    ensureTwilightSync();
    const g = new THREE.Group();
    g.add(E.mesh(G("firepit", () => {
      const P = [
        { g: cyl(1.02, 1.1, 0.2, 10), c: 0x2e2a2c, c2: 0x4b4244, p: [0, 0.1, 0] },
        snowPart(new THREE.TorusGeometry(1.32, 0.28, 4, 10), [0, 0.06, 0], [1, 1, 0.55], [Math.PI / 2, 0, 0])
      ];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, rx = Math.cos(a) * 1.08, rz = Math.sin(a) * 1.08;
        P.push({
          g: new THREE.DodecahedronGeometry(0.31 + (i % 3) * 0.04, 0),
          c: i % 2 ? 0x626e84 : 0x78849a, c2: 0x9aa6bc, ao: 0.35,
          p: [rx, 0.24, rz], s: [1.15, 0.8, 1.0], r: [i * 0.4, a + 0.3, 0]
        });
        if (i % 2 === 0) P.push(snowPart(dome(0.22, 6, 3), [rx * 1.08, 0.38, rz * 1.08], [1.1, 0.42, 0.9]));
      }
      // crossed charred split logs
      [[0.35, 0.45, 0], [-0.4, -0.5, 0.1], [0.25, 1.55, -0.1]].forEach(([tilt, ry, off], i) => {
        P.push({ g: cyl(0.11, 0.13, 1.15, 6), c: 0x3a2419, c2: 0x7b4c2d, p: [off, 0.26 + i * 0.06, 0], r: [Math.PI / 2 - tilt, ry, 0] });
      });
      return E.merge(P);
    }), VM()));

    // glowing ember bed
    g.add(E.mesh(G("fireembers", () => E.merge([
      { g: dome(0.72, 10, 4), c: 0xff4514, c2: 0xffc64a, p: [0, 0.16, 0], s: [1, 0.24, 1] },
      { g: ball(0.15, 6, 4), c: 0xff6e20, c2: 0xffe67a, p: [-0.22, 0.22, 0.16] },
      { g: ball(0.13, 6, 4), c: 0xff5a18, c2: 0xffcf5a, p: [0.24, 0.2, -0.14] },
      { g: ball(0.11, 6, 4), c: 0xff8028, c2: 0xfff099, p: [0.06, 0.22, 0.24] },
      { g: ball(0.11, 6, 4), c: 0xff5216, c2: 0xffc44a, p: [-0.14, 0.2, -0.22] }
    ])), glowMat()));

    // 3 sculpted curved organic S-curve flame tongues (ember-red -> warm amber -> pale-gold tips)
    const buildFlameTongue = (r, h, swayX, swayZ) => {
      const rings = 7, seg = 8, P = [], I = [], C = [];
      const cBot = new THREE.Color(0xff3e10), cMid = new THREE.Color(0xff9424), cTip = new THREE.Color(0xfff4a8), cc = new THREE.Color();
      for (let k = 0; k <= rings; k++) {
        const t = k / rings;
        const rad = r * Math.sin(Math.pow(1 - t, 0.72) * Math.PI * 0.78) * (1 - 0.18 * t);
        const cx = Math.sin(t * Math.PI * 1.45) * swayX + t * swayX * 0.35;
        const cz = Math.cos(t * Math.PI * 1.25 - 0.6) * swayZ * t;
        const y = t * h;
        cc.copy(t < 0.45 ? cBot.clone().lerp(cMid, t / 0.45) : cMid.clone().lerp(cTip, (t - 0.45) / 0.55));
        for (let j = 0; j < seg; j++) {
          const th = (j / seg) * Math.PI * 2;
          const pinch = 1 + 0.14 * Math.sin(th * 2 + t * 2.5);
          P.push(cx + Math.cos(th) * rad * pinch, y, cz + Math.sin(th) * rad * (0.85 + 0.15 * Math.cos(th)));
          C.push(cc.r, cc.g, cc.b);
        }
      }
      const tip = P.length / 3;
      P.push(Math.sin(Math.PI * 1.45) * swayX + swayX * 0.45, h * 1.03, Math.cos(Math.PI * 1.25 - 0.6) * swayZ);
      C.push(cTip.r, cTip.g, cTip.b);
      for (let k = 0; k < rings; k++) {
        for (let j = 0; j < seg; j++) {
          const i0 = k * seg + j, i1 = k * seg + ((j + 1) % seg);
          if (k === rings - 1) I.push(i0, tip, i1);
          else I.push(i0, i0 + seg, i1, i1, i0 + seg, i1 + seg);
        }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      fg.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      fg.setIndex(I);
      fg.computeVertexNormals();
      return fg;
    };
    const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const flame = new THREE.Mesh(G("fireflamesS", () => E.merge([
      { g: buildFlameTongue(0.24, 0.96, 0.11, 0.06), p: [0, 0.16, 0] },
      { g: buildFlameTongue(0.18, 0.74, -0.10, 0.07), p: [-0.14, 0.14, 0.08], r: [0.06, 0.8, 0.12] },
      { g: buildFlameTongue(0.17, 0.68, 0.09, -0.07), p: [0.14, 0.14, -0.07], r: [-0.06, -0.9, -0.10] }
    ])), flameMat);
    g.add(flame);

    // rising warm sparks & wispy smoke (1 GPU points draw call)
    const NP = 18, seeds = new Float32Array(NP), pos = new Float32Array(NP * 3), geo = new THREE.BufferGeometry();
    for (let i = 0; i < NP; i++) seeds[i] = i / NP + U.rand(0, 0.04);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
    const sparks = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: E.uTime, uScale: E.uPointScale }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uTime; uniform float uScale; attribute float seed; varying float vA; varying float vKind;\nvoid main(){ float sp = seed < 0.55 ? 0.35 : 0.14; float k = fract(uTime * sp + seed * 3.7); vKind = seed < 0.55 ? 1.0 : 0.0;\nvec3 p = vec3(sin(k * 7.0 + seed * 24.0) * 0.28 * (0.4 + k), 0.3 + k * (vKind > 0.5 ? 2.1 : 3.4), cos(k * 6.0 + seed * 19.0) * 0.24 * (0.4 + k));\nvec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;\nfloat sz = vKind > 0.5 ? (0.12 * (1.0 - k * 0.5)) : (0.38 + k * 0.75);\ngl_PointSize = min(64.0, sz * uScale / max(0.1, -mv.z));\nvA = smoothstep(0.0, 0.12, k) * (1.0 - k) * (vKind > 0.5 ? 0.95 : 0.38); }",
      fragmentShader: "varying float vA; varying float vKind; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, r) * vA; vec3 c = vKind > 0.5 ? mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.92, 0.45), 1.0 - r) : vec3(0.86, 0.9, 0.96); gl_FragColor = vec4(c, a); }"
    }));
    sparks.frustumCulled = false; sparks.renderOrder = 4;
    g.add(sparks);

    // warm radial amber snow glow pool around the stones
    const haloQuad = E.mesh(G("firehalo", () => E.merge([
      { g: new THREE.PlaneGeometry(3.6, 3.6), c: 0xffb84a, p: [0, 0.06, 0], r: [-Math.PI / 2, 0, 0] },
      { g: new THREE.PlaneGeometry(6.4, 6.4), c: 0xe6882c, p: [0, 0.05, 0], r: [-Math.PI / 2, 0, 0] }
    ])), haloMat());
    haloQuad.renderOrder = 3;
    g.add(haloQuad);

    if (!E.reduceMotion) {
      E.animate(g, (dt, t) => {
        flame.scale.set(0.95 + 0.08 * Math.sin(t * 9.5), 0.92 + 0.14 * Math.sin(t * 12.7 + 1.2), 0.95 + 0.08 * Math.cos(t * 8.3));
        flame.rotation.y = Math.sin(t * 4.2) * 0.18;
      });
    }
    return g;
  };

  /** Arched wooden footbridge with snow-capped posts (spans along local z, len defaults to 7.0). */
  S.bridge = function (len) {
    len = len || 7.0;
    const W = 3.1, archH = 0.58, key = "bridge" + len.toFixed(1);
    const m = E.mesh(G(key, () => {
      const P = [];
      const archY = (z) => { const u = U.clamp(z / (len * 0.5), -1, 1); return archH * 0.5 * (1 + Math.cos(Math.PI * u)); };
      const archSlope = (z) => { const u = U.clamp(z / (len * 0.5), -1, 1); return -archH * 0.5 * (Math.PI / (len * 0.5)) * Math.sin(Math.PI * u); };
      const planks = Math.max(8, Math.round(len * 1.6));
      for (let i = 0; i < planks; i++) {
        const z = -len * 0.5 + (i + 0.5) * (len / planks), y = archY(z), sl = Math.atan(archSlope(z));
        P.push({
          g: box(W, 0.12, len / planks - 0.045),
          c: i % 2 ? 0x764726 : 0x88542e, c2: i % 2 ? 0xa67042 : 0xb8814e,
          p: [0, y + 0.04, z], r: [-sl, 0, 0]
        });
        if (i === 0 || i === planks - 1 || i % 3 === 0) {
          [-1, 1].forEach((s) => P.push(snowPart(ball(0.24, 5, 3), [s * (W * 0.48), y + 0.12, z], [0.9, 0.42, 1.3], [-sl, 0, 0])));
        }
      }
      // twin arched timber stringers + stone abutments at both ends
      const segs = 6;
      for (let i = 0; i < segs; i++) {
        const z0 = -len * 0.5 + (i / segs) * len, z1 = -len * 0.5 + ((i + 1) / segs) * len;
        const ym = (archY(z0) + archY(z1)) * 0.5, dz = z1 - z0, dy = archY(z1) - archY(z0), segLen = Math.hypot(dz, dy) + 0.04, ang = Math.atan2(dy, dz);
        [-1, 1].forEach((s) => {
          P.push({ g: box(0.22, 0.24, segLen), c: 0x5c361e, c2: 0x82512e, p: [s * (W * 0.45), ym - 0.06, (z0 + z1) * 0.5], r: [-ang, 0, 0] });
          // arched top & mid handrails
          P.push({ g: box(0.14, 0.1, segLen), c: 0x704425, c2: 0x9c673a, p: [s * (W * 0.48), ym + 1.04, (z0 + z1) * 0.5], r: [-ang, 0, 0] });
          P.push({ g: box(0.09, 0.07, segLen), c: 0x7d4c2a, p: [s * (W * 0.48), ym + 0.56, (z0 + z1) * 0.5], r: [-ang, 0, 0] });
          P.push(snowPart(box(0.15, 0.08, segLen), [s * (W * 0.48), ym + 1.12, (z0 + z1) * 0.5], [1, 1, 1], [-ang, 0, 0]));
        });
      }
      // 4 end posts + 2 center posts with snow caps + stone abutments
      [-1, 1].forEach((s) => {
        P.push({ g: box(W + 0.5, 0.34, 0.65), c: 0x626e84, c2: 0x8f9cb2, ao: 0.3, p: [0, 0.1, s * (len * 0.5 + 0.1)] });
        P.push(snowPart(dome(0.6, 8, 3), [0, 0, s * (len * 0.5 + 0.3)], [W * 0.52, 0.35, 0.7]));
      });
      [-len * 0.48, 0, len * 0.48].forEach((z) => {
        const y = archY(z);
        [-1, 1].forEach((s) => {
          P.push(
            { g: box(0.22, 1.24, 0.22), c: 0x5c361e, c2: 0x8f5b34, ao: 0.25, p: [s * (W * 0.48), y + 0.56, z] },
            { g: box(0.28, 0.1, 0.28), c: 0x6e4427, p: [s * (W * 0.48), y + 1.18, z] },
            snowPart(dome(0.22, 6, 3), [s * (W * 0.48), y + 1.22, z], [1, 0.75, 1])
          );
        });
      });
      return E.merge(P);
    }), VMW());
    m.userData.bridge = { len, w: W, archH };
    return m;
  };

  /* Canvas sign for the Timber Resort Lodge ("Winter Lodge"). */
  function drawLodgeSign(g) {
    const W = 512, H = 144;
    g.clearRect(0, 0, W, H);
    const rr = (a, b, w, h, r) => { g.beginPath(); g.moveTo(a + r, b); g.arcTo(a + w, b, a + w, b + h, r); g.arcTo(a + w, b + h, a, b + h, r); g.arcTo(a, b + h, a, b, r); g.arcTo(a, b, a + w, b, r); g.closePath(); };
    rr(4, 4, W - 8, H - 8, 28); g.fillStyle = "#3a2216"; g.fill();
    rr(12, 12, W - 24, H - 24, 22);
    const gr = g.createLinearGradient(0, 12, 0, H - 12); gr.addColorStop(0, "#357863"); gr.addColorStop(0.55, "#225a4b"); gr.addColorStop(1, "#184237");
    g.fillStyle = gr; g.fill();
    g.lineWidth = 3; g.strokeStyle = "#ffd98c"; g.stroke();
    g.font = '56px "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("🏔️", 66, 76);
    g.font = '700 60px SDDigits, "Fredoka", "Andika", sans-serif';
    g.lineWidth = 9; g.strokeStyle = "#1a243e"; g.lineJoin = "round";
    g.strokeText("Winter Lodge", 292, 76, 360);
    g.fillStyle = "#fff5d6";
    g.fillText("Winter Lodge", 292, 76, 360);
  }

  /** Grand Timber Resort Lodge exterior: alpine chalet with timber log/beam framing, stone chimney + curling smoke,
      glowing panoramic mullioned windows, covered wooden porch with ski & snowboard racks, warm string lights,
      cozy lantern, and "Winter Lodge" sign. About 16 wide, faces +z. */
  S.lodge = function () {
    ensureTwilightSync();
    const g = new THREE.Group();
    const W = 15.2, Hh = 5.2, D = 8.8, F = D / 2, RH = 4.6, P = [], L = [], HL = [];
    const lightCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d];

    // stone masonry foundation plinth + corner stone piers
    P.push({ g: box(W + 0.5, 0.72, D + 0.5), c: 0x5d6980, c2: 0x8995ab, ao: 0.35, p: [0, 0.36, 0] });
    for (let i = -6; i <= 6; i++) {
      P.push({ g: box(1.06, 0.34, 0.18), c: i % 2 ? 0x6f7c92 : 0x8692a8, c2: 0xa2afc4, p: [i * 1.15, 0.24 + (i % 2) * 0.16, F + 0.26] });
      P.push({ g: box(1.06, 0.34, 0.18), c: i % 2 ? 0x6b778d : 0x808ca2, p: [i * 1.15, 0.24 + ((i + 1) % 2) * 0.16, -F - 0.26] });
    }
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.95, 1.35, 0.95), c: 0x68758b, c2: 0x9aa6bc, ao: 0.3, p: [s * (W / 2 - 0.1), 0.68, F - 0.1] });
      P.push({ g: box(0.95, 1.35, 0.95), c: 0x68758b, c2: 0x9aa6bc, ao: 0.3, p: [s * (W / 2 - 0.1), 0.68, -F + 0.1] });
    });

    // log cabin walls + horizontal timber log courses
    P.push({ g: box(W, Hh, D), c: 0x7b4c2a, c2: 0xaa7040, ao: 0.18, p: [0, Hh / 2 + 0.3, 0] });
    const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RH); tri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), c: 0x925c34, c2: 0xb47946, p: [0, Hh + 0.3, -F] });
    for (let y = 1.05; y < Hh + 0.1; y += 0.56) {
      P.push({ g: box(W + 0.12, 0.08, D + 0.1), c: 0x61391e, p: [0, y, 0] });
    }
    // heavy alpine corner timber posts + cross-beam collar truss on gable
    [-1, 1].forEach((s) => {
      P.push({ g: box(0.42, Hh, 0.42), c: 0x54311b, c2: 0x7f502d, p: [s * (W / 2), Hh / 2 + 0.3, F] });
      P.push({ g: box(0.42, Hh, 0.42), c: 0x54311b, c2: 0x7f502d, p: [s * (W / 2), Hh / 2 + 0.3, -F] });
      P.push({ g: box(0.24, 2.2, 0.24), c: 0x5a351d, c2: 0x865430, p: [s * 2.1, Hh + 1.5, F + 0.12], r: [0, 0, s * 0.48] });
    });
    P.push({ g: box(W + 0.5, 0.26, 0.26), c: 0x54311b, c2: 0x865430, p: [0, Hh + 0.36, F + 0.12] });
    P.push({ g: box(7.2, 0.24, 0.24), c: 0x54311b, c2: 0x865430, p: [0, Hh + 2.45, F + 0.12] });
    P.push({ g: box(0.26, 2.3, 0.26), c: 0x54311b, c2: 0x865430, p: [0, Hh + 3.55, F + 0.14] });

    // steep pitched alpine roof + exposed rafters + snow cap + icicles + string lights
    const ang = Math.atan2(RH, W / 2), ca = Math.cos(ang), sa = Math.sin(ang), len = Math.hypot(RH, W / 2) + 1.45;
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [s * (d * ca + n * sa), Hh + 0.3 + RH - d * sa + n * ca, z];
      P.push({ g: box(len, 0.26, D + 1.7), c: 0x3b2424, c2: 0x5a3833, p: at(len / 2 - 0.1, 0.14, 0), r: [0, 0, -s * ang] });
      P.push({ g: box(len, 0.18, 0.22), c: 0x54311b, c2: 0x82512e, p: at(len / 2 - 0.1, -0.06, F + 0.78), r: [0, 0, -s * ang] });
      for (let z = -F - 0.6; z <= F + 0.65; z += 1.25) {
        P.push({ g: box(0.75, 0.16, 0.16), c: 0x54311b, c2: 0x82512e, p: at(len - 0.22, -0.02, z), r: [0, 0, -s * ang] });
      }
      P.push({ g: box(len + 0.14, 0.38, D + 1.9), c: C.snowLo, c2: 0xffffff, p: at(len / 2 - 0.12, 0.44, 0), r: [0, 0, -s * ang] });
      for (let i = 0; i < 6; i++) {
        const d = 0.65 + i * (len - 1.0) / 5;
        P.push(snowPart(ball(0.52, 5, 3), at(d, 0.45, F + 0.9), [1.05, 0.48, 0.45], [0, 0, -s * ang]));
      }
      P.push(snowPart(ball(0.45, 5, 3), at(len - 0.12, 0.38, 0), [0.7, 0.6, (D + 1.9) / 0.9], [0, 0, -s * ang]));
      for (let i = 0; i < 6; i++) {
        const d = 1.0 + i * (len - 1.4) / 5, h = 0.32 + ((i * 5) % 4) * 0.09, q = at(d, 0, F + 0.8);
        P.push({ g: cone(0.07, h, 4), c: 0xe9f6ff, c2: 0xa9d6f5, p: [q[0], q[1] - h / 2, q[2]], r: [Math.PI, 0, 0] });
      }
      for (let i = 0; i < 8; i++) {
        const q = at(0.7 + i * (len - 1.4) / 7, -0.2, F + 0.6);
        L.push({ g: new THREE.OctahedronGeometry(0.115, 0), c: lightCols[(i + (s > 0 ? 2 : 0)) % 5], p: [q[0], q[1] - 0.12 - (i % 2) * 0.05, q[2]] });
      }
    });
    P.push(snowPart(cyl(0.42, 0.42, D + 1.9, 8), [0, Hh + 0.3 + RH + 0.44, 0], [1, 0.8, 1], [Math.PI / 2, 0, 0]));

    // grand river-stone chimney with shoulder taper, stone crown, and curling smoke
    const cx = -5.6, cz = -1.2;
    P.push(
      { g: box(1.7, 4.4, 1.7), c: 0x5c687f, c2: 0x8793a8, ao: 0.3, p: [cx, 2.2, cz] },
      { g: box(1.36, 4.5, 1.36), c: 0x6b778e, c2: 0x9aa6bc, p: [cx, 6.4, cz] },
      { g: box(1.2, 2.2, 1.2), c: 0x727f95, c2: 0xa4b1c6, p: [cx, 9.6, cz] },
      { g: box(1.52, 0.28, 1.52), c: 0x5d6980, c2: 0x93a0b6, p: [cx, 10.8, cz] },
      snowPart(dome(0.74, 9, 4), [cx, 10.9, cz], [1, 0.48, 1])
    );

    // panoramic upper chalet mullioned window
    const gwY = Hh + 1.45;
    P.push({ g: box(4.6, 2.1, 0.12), c: 0x4b2c18, c2: 0x744728, p: [0, gwY, F + 0.06] }, { g: box(4.2, 1.75, 0.06), c: 0x3a241a, p: [0, gwY, F + 0.11] });
    L.push({ g: box(4.0, 1.65, 0.06), c: 0xffb65a, c2: 0xfff1ba, p: [0, gwY, F + 0.14] });
    [-1.0, 0, 1.0].forEach((mx) => P.push({ g: box(0.11, 1.7, 0.08), c: 0x54311b, p: [mx, gwY, F + 0.175] }));
    P.push({ g: box(4.1, 0.11, 0.08), c: 0x54311b, p: [0, gwY + 0.08, F + 0.175] });
    P.push({ g: box(4.9, 0.18, 0.42), c: 0x54311b, p: [0, gwY - 1.06, F + 0.22] }, snowPart(ball(0.45, 6, 4), [0, gwY - 0.94, F + 0.22], [5.1, 0.2, 0.42]));
    HL.push([0, gwY, F + 0.25, 3.2, 0xffc66e]);

    // ground-floor flanking panoramic bay windows (front + sides)
    [-5.0, 5.0].forEach((wx) => {
      const wy = 2.75;
      P.push(
        { g: box(3.0, 2.15, 0.12), c: 0x4b2c18, c2: 0x7a4b2b, p: [wx, wy, F + 0.06] },
        { g: box(2.68, 1.84, 0.06), c: 0x3b261c, p: [wx, wy, F + 0.11] },
        { g: box(0.1, 1.8, 0.08), c: 0x5a351d, p: [wx - 0.45, wy, F + 0.175] },
        { g: box(0.1, 1.8, 0.08), c: 0x5a351d, p: [wx + 0.45, wy, F + 0.175] },
        { g: box(2.6, 0.1, 0.08), c: 0x5a351d, p: [wx, wy + 0.1, F + 0.175] },
        { g: box(3.25, 0.18, 0.46), c: 0x54311b, p: [wx, wy - 1.12, F + 0.24] },
        snowPart(ball(0.45, 6, 4), [wx, wy - 1.0, F + 0.24], [3.3, 0.2, 0.44])
      );
      L.push({ g: box(2.56, 1.72, 0.06), c: 0xffb255, c2: 0xfff0b6, p: [wx, wy, F + 0.14] });
      HL.push([wx, wy, F + 0.25, 3.0, 0xffc66e]);
    });
    [-1, 1].forEach((sx) => {
      [-1.8, 1.8].forEach((wz) => {
        P.push({ g: box(0.12, 1.9, 2.2), c: 0x4b2c18, p: [sx * (W / 2 + 0.06), 2.8, wz] }, { g: box(0.08, 1.7, 0.1), c: 0x5a351d, p: [sx * (W / 2 + 0.165), 2.8, wz] }, { g: box(0.32, 0.16, 2.4), c: 0x54311b, p: [sx * (W / 2 + 0.17), 1.78, wz] }, snowPart(ball(0.36, 5, 3), [sx * (W / 2 + 0.19), 1.88, wz], [0.42, 0.2, 2.8]));
        L.push({ g: box(0.06, 1.66, 1.92), c: 0xffb255, c2: 0xfff0b6, p: [sx * (W / 2 + 0.135), 2.8, wz] });
      });
    });

    // covered wooden porch: wide deck, double timber steps, 4 heavy log posts on stone piers, timber railings
    const PW = 10.8, PD = 2.9, PZ = F + PD * 0.5;
    P.push(
      { g: box(PW, 0.44, PD), c: 0x684023, c2: 0x9b683b, ao: 0.28, p: [0, 0.22, PZ] },
      { g: box(4.6, 0.22, 0.7), c: 0x7d4e2a, c2: 0xa67042, p: [0, 0.11, F + PD + 0.34] },
      snowPart(box(4.4, 0.08, 0.5), [0, 0.23, F + PD + 0.38])
    );
    [-4.8, -2.0, 2.0, 4.8].forEach((px) => {
      P.push(
        { g: box(0.46, 0.58, 0.46), c: 0x626e84, c2: 0x929eb4, p: [px, 0.52, F + PD - 0.28] },
        { g: cyl(0.17, 0.19, 3.6, 8), c: 0x5f3a20, c2: 0x8f5b34, p: [px, 2.55, F + PD - 0.28] }
      );
    });
    // porch railings on left & right wings (center 4.0 units open for entrance)
    [-1, 1].forEach((s) => {
      P.push({ g: box(2.8, 0.12, 0.12), c: 0x684023, c2: 0x96643a, p: [s * 3.4, 1.24, F + PD - 0.28] }, { g: box(2.8, 0.09, 0.1), c: 0x684023, p: [s * 3.4, 0.56, F + PD - 0.28] });
      for (let rx = 2.35; rx <= 4.45; rx += 0.52) P.push({ g: box(0.08, 0.68, 0.08), c: 0x7d4c2a, p: [s * rx, 0.9, F + PD - 0.28] });
      P.push({ g: box(0.12, 0.12, PD - 0.3), c: 0x684023, c2: 0x96643a, p: [s * 4.8, 1.24, F + PD * 0.5 - 0.1] });
      for (let rz = 0.5; rz <= PD - 0.8; rz += 0.55) P.push({ g: box(0.08, 0.68, 0.08), c: 0x7d4c2a, p: [s * 4.8, 0.9, F + rz] });
      P.push(snowPart(dome(0.75, 9, 3), [s * 5.6, 0, F + 1.5], [1.1, 0.45, 1.4]));
    });
    // porch pitched roof + entrance gable dormer + string lights
    P.push({ g: box(PW + 0.7, 0.22, PD + 0.65), c: 0x3b2424, c2: 0x5a3833, p: [0, 4.35, PZ + 0.1], r: [0.16, 0, 0] });
    P.push({ g: box(PW + 0.86, 0.3, PD + 0.75), c: C.snowLo, c2: 0xffffff, p: [0, 4.58, PZ + 0.12], r: [0.16, 0, 0] });
    const gTri = new THREE.Shape(); gTri.moveTo(-2.7, 0); gTri.lineTo(2.7, 0); gTri.lineTo(0, 1.85); gTri.closePath();
    P.push({ g: new THREE.ExtrudeGeometry(gTri, { depth: PD + 0.4, bevelEnabled: false }), c: 0x86532e, p: [0, 4.4, F - 0.1] });
    const gAng = Math.atan2(1.85, 2.7), gLen = Math.hypot(1.85, 2.7) + 0.5;
    [-1, 1].forEach((s) => {
      const gx = s * (gLen * 0.5 * Math.cos(gAng)), gy = 4.4 + 1.85 - gLen * 0.5 * Math.sin(gAng);
      P.push({ g: box(gLen, 0.16, PD + 0.8), c: 0x3b2424, p: [gx, gy + 0.05, PZ + 0.1], r: [0, 0, -s * gAng] });
      P.push({ g: box(gLen + 0.06, 0.24, PD + 0.9), c: C.snowLo, c2: 0xffffff, p: [gx, gy + 0.24, PZ + 0.1], r: [0, 0, -s * gAng] });
    });
    for (let i = 0; i < 9; i++) {
      const lx = -5.0 + i * 1.25, ly = 4.02 - Math.sin((i / 8) * Math.PI) * 0.14;
      L.push({ g: new THREE.OctahedronGeometry(0.1, 0), c: lightCols[i % 5], p: [lx, ly, F + PD + 0.26] });
    }

    // welcoming double oak doors + transom light + wreath + cozy porch lantern
    P.push({ g: box(2.6, 3.15, 0.16), c: 0x4b2c18, p: [0, 1.98, F + 0.04] }, { g: box(2.24, 2.82, 0.14), c: 0x734424, c2: 0x9c673a, p: [0, 1.85, F + 0.08] }, { g: box(0.08, 2.8, 0.18), c: 0x4b2c18, p: [0, 1.85, F + 0.1] });
    [-0.52, 0.52].forEach((dx) => {
      L.push({ g: box(0.68, 0.86, 0.14), c: 0xffcc70, c2: 0xfff3c8, p: [dx, 2.32, F + 0.1] });
      P.push({ g: ball(0.08, 5, 4), c: C.gold, p: [dx * 0.28, 1.48, F + 0.22] });
    });
    P.push({ g: new THREE.TorusGeometry(0.42, 0.14, 5, 10), c: 0x24644a, c2: 0x3f9c70, p: [0, 2.68, F + 0.24] }, { g: ball(0.11, 5, 4), c: 0xe64555, p: [0, 2.26, F + 0.34], s: [1.5, 0.8, 0.7] });
    // hanging lantern by right porch column
    P.push({ g: box(0.06, 0.32, 0.06), c: C.iron, p: [1.85, 3.65, F + PD - 0.28] }, { g: cone(0.22, 0.18, 4), c: C.iron, p: [1.85, 3.45, F + PD - 0.28], r: [0, Math.PI / 4, 0] });
    L.push({ g: cyl(0.14, 0.11, 0.32, 4), c: 0xffd175, c2: 0xfff3c4, p: [1.85, 3.24, F + PD - 0.28], r: [0, Math.PI / 4, 0] });
    HL.push([1.85, 3.24, F + PD - 0.15, 1.6, 0xffd282]);

    // ski & snowboard racks flanking the covered porch (left & right wings!)
    const addRack = (rx, kind) => {
      [-0.85, 0.85].forEach((dx) => P.push({ g: box(0.13, 1.5, 0.13), c: 0x5c361e, c2: 0x8d5c36, p: [rx + dx, 1.15, F + 0.72] }));
      P.push({ g: box(1.9, 0.11, 0.13), c: 0x8d5c36, p: [rx, 1.85, F + 0.72] }, { g: box(1.9, 0.09, 0.11), c: 0x6e4427, p: [rx, 0.62, F + 1.25] }, snowPart(box(1.9, 0.08, 0.16), [rx, 1.94, F + 0.72]));
      if (kind === "skis") {
        [[-0.6, 0xd93a48], [-0.15, 0x3f8fe0], [0.3, 0xffcf4a]].forEach(([dx, c]) => [-0.06, 0.06].forEach((k) => {
          P.push({ g: box(0.09, 1.78, 0.03), c, p: [rx + dx + k, 1.32, F + 0.98], r: [-0.28, 0, 0] }, { g: box(0.09, 0.2, 0.03), c, p: [rx + dx + k, 2.22, F + 0.64], r: [-0.92, 0, 0] });
        }));
      } else {
        [[-0.5, 0x8a5cf0, 0xffcf4a], [0.1, 0x1fa2a8, 0xffffff], [0.65, 0xff7a42, 0x1d2b4f]].forEach(([dx, c, stripe]) => {
          P.push(
            { g: box(0.36, 1.48, 0.045), c, p: [rx + dx, 1.25, F + 0.96], r: [-0.28, 0, 0] },
            { g: cyl(0.18, 0.18, 0.045, 10), c, p: [rx + dx, 1.96, F + 0.76], r: [Math.PI / 2 - 0.28, 0, 0] },
            { g: box(0.37, 0.16, 0.055), c: stripe, p: [rx + dx, 1.3, F + 0.95], r: [-0.28, 0, 0] }
          );
        });
      }
    };
    addRack(-3.45, "skis");
    addRack(3.45, "boards");

    // wooden sign backing above the porch gable + warm golden entrance snow light pool
    P.push({ g: box(5.1, 1.45, 0.16), c: 0x54311b, c2: 0x88542e, p: [0, 5.18, F + PD + 0.56] }, snowPart(box(5.16, 0.14, 0.22), [0, 5.95, F + PD + 0.56]));
    HL.push([0, 0.455, F + 1.5, [6.2, 2.8, 1], 0xffb852, [-Math.PI / 2, 0, 0]]);
    HL.push([0, 0.055, F + PD + 1.55, [7.6, 4.4, 1], 0xffbd59, [-Math.PI / 2, 0, 0]]);

    g.add(E.mesh(E.merge(P), VMW()));
    g.add(E.mesh(E.merge(L), glowMat()));
    const hm = E.mesh(E.merge(HL.map(([x, y, z, s, c, r]) => ({ g: new THREE.PlaneGeometry(1, 1), c, p: [x, y, z], s, r }))), haloMat());
    hm.renderOrder = 3; g.add(hm);

    // "Winter Lodge" sign plane
    const tex = E.canvasTex(512, 144, drawLodgeSign);
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy());
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.85, 1.36), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
    sign.position.set(0, 5.18, F + PD + 0.655);
    sign.userData.redraw = () => { drawLodgeSign(tex.sdCanvas.getContext("2d")); tex.needsUpdate = true; };
    g.add(sign);
    g.userData.board = sign;
    g.userData.sign = sign;

    const sm = S.smoke(1.3, 6.2); sm.position.set(cx, 11.2, cz); g.add(sm);
    const sh = shMesh([shPart(0, 0, 1.0, 1, 0, W * 1.35, D + 5.2, 0.8), shPart(0, W / 2 + 3.2, 1.5, SUN_SH[0], SUN_SH[1], 13.0, D + 6, 0.62)]);
    g.add(sh);
    return g;
  };

  /* ---------------- Holiday Centerpiece & Festive Models ---------------- */

  const GIFT_PALETTES = [
    [0xb81f30, 0xe03244, 0xffcf4a],
    [0x1b6e49, 0x2a9664, 0xe03545],
    [0x2255a8, 0x3878d8, 0xffe49a],
    [0x762d8e, 0xa048bd, 0xffcf4a],
    [0xdde5f2, 0xffffff, 0xd92838],
    [0xc87818, 0xf2a434, 0x228458]
  ];
  function giftGeo(colorIdx) {
    const idx = ((colorIdx | 0) % GIFT_PALETTES.length + GIFT_PALETTES.length) % GIFT_PALETTES.length;
    return G("giftBox" + idx, () => {
      const [cLo, cHi, cRib] = GIFT_PALETTES[idx];
      const ribHi = new THREE.Color(cRib).lerp(new THREE.Color(0xffffff), 0.35).getHex();
      const P = [
        // 0.95 wrapped box body + slightly overhanging lid
        { g: box(0.95, 0.82, 0.95), c: cLo, c2: cHi, ao: 0.2, p: [0, 0.41, 0] },
        { g: box(1.01, 0.14, 1.01), c: cLo, c2: cHi, p: [0, 0.88, 0] },
        // bold cross-ribbons on body & lid
        { g: box(0.18, 0.84, 0.98), c: cRib, c2: ribHi, p: [0, 0.42, 0] },
        { g: box(0.98, 0.84, 0.18), c: cRib, c2: ribHi, p: [0, 0.42, 0] },
        { g: box(0.19, 0.16, 1.04), c: cRib, c2: ribHi, p: [0, 0.88, 0] },
        { g: box(1.04, 0.16, 0.19), c: cRib, c2: ribHi, p: [0, 0.88, 0] },
        // top bow knot + 4 crisp loops + 2 ribbon tails
        { g: ball(0.085, 6, 4), c: cRib, c2: ribHi, p: [0, 0.99, 0] },
        { g: new THREE.TorusGeometry(0.13, 0.036, 5, 9), c: cRib, c2: ribHi, p: [0.14, 1.03, 0], r: [0.3, 0, -0.55], s: [1.15, 0.72, 0.8] },
        { g: new THREE.TorusGeometry(0.13, 0.036, 5, 9), c: cRib, c2: ribHi, p: [-0.14, 1.03, 0], r: [0.3, 0, 0.55], s: [1.15, 0.72, 0.8] },
        { g: new THREE.TorusGeometry(0.12, 0.034, 5, 9), c: cRib, c2: ribHi, p: [0, 1.02, 0.13], r: [0.55, Math.PI / 2, 0.25], s: [1.1, 0.72, 0.8] },
        { g: new THREE.TorusGeometry(0.12, 0.034, 5, 9), c: cRib, c2: ribHi, p: [0, 1.02, -0.13], r: [-0.55, Math.PI / 2, -0.25], s: [1.1, 0.72, 0.8] },
        { g: box(0.09, 0.02, 0.24), c: cRib, p: [0.14, 0.96, 0.12], r: [0.1, 0.55, 0] },
        { g: box(0.09, 0.02, 0.24), c: cRib, p: [-0.14, 0.96, -0.12], r: [-0.1, 0.55, 0] }
      ];
      return E.merge(P);
    });
  }

  /** Festive wrapped gift box (0.95 size) with bold cross-ribbons, bow loops, gold trim, halo sprite, and detachable parachute chute. */
  S.giftBox = function (colorIdx) {
    ensureTwilightSync();
    const g = new THREE.Group();
    g.add(E.mesh(giftGeo(colorIdx), VM()));
    g.add(E.mesh(G("giftBoxGlow", () => E.merge([
      { g: box(1.03, 0.03, 1.03), c: 0xffd25a, c2: 0xfff3ba, p: [0, 0.81, 0] },
      { g: new THREE.OctahedronGeometry(0.065, 0), c: 0xffe074, p: [0, 1.07, 0] }
    ])), glowMat()));
    const sp = new THREE.Sprite(lampSprMat());
    sp.scale.setScalar(1.8); sp.position.set(0, 0.5, 0); g.add(sp);

    // detachable red/white/green striped parachute canopy + 4 suspension cords
    const chute = new THREE.Group();
    chute.add(E.mesh(G("giftChute", () => {
      const segs = 15, rings = 5, R = 1.45, yBase = 2.25, H = 1.02;
      const P = [], I = [], C = [], stripes = [new THREE.Color(0xd92838), new THREE.Color(0xf8fbff), new THREE.Color(0x248452)];
      const cc = new THREE.Color();
      for (let k = 0; k <= rings; k++) {
        const t = k / rings, ang = t * Math.PI * 0.5;
        const rad = Math.cos(ang) * R, y = yBase + Math.sin(ang) * H;
        for (let j = 0; j < segs; j++) {
          const th = (j / segs) * Math.PI * 2;
          const puff = 1 + 0.045 * Math.abs(Math.sin(th * segs * 0.5)) * (1 - t * 0.7);
          const sc = t === 0 ? -0.05 * Math.abs(Math.sin(th * segs * 0.5)) : 0;
          P.push(Math.cos(th) * rad * puff, y + sc, Math.sin(th) * rad * puff);
          const sCol = stripes[j % 3];
          cc.copy(sCol).multiplyScalar(0.84 + 0.16 * t);
          C.push(cc.r, cc.g, cc.b);
        }
      }
      const apex = P.length / 3;
      P.push(0, yBase + H + 0.03, 0);
      C.push(0.98, 0.99, 1.0);
      for (let k = 0; k < rings; k++) {
        for (let j = 0; j < segs; j++) {
          const i0 = k * segs + j, i1 = k * segs + ((j + 1) % segs);
          if (k === rings - 1) I.push(i0, apex, i1);
          else I.push(i0, i0 + segs, i1, i1, i0 + segs, i1 + segs);
        }
      }
      const canopy = new THREE.BufferGeometry();
      canopy.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      canopy.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      canopy.setIndex(I);
      canopy.computeVertexNormals();
      const parts = [{ g: canopy }];
      // 4 suspension cords connecting canopy skirt corners to box top
      const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), scl = new THREE.Vector3(1, 1, 1);
      [0, 1, 2, 3].forEach((ci) => {
        const a = Math.PI * 0.25 + ci * Math.PI * 0.5;
        p0.set(Math.cos(a) * 0.34, 0.94, Math.sin(a) * 0.34);
        p1.set(Math.cos(a) * (R * 0.96), yBase + 0.02, Math.sin(a) * (R * 0.96));
        const len = p0.distanceTo(p1);
        dir.copy(p1).sub(p0).normalize();
        q.setFromUnitVectors(up, dir);
        m4.compose(p0.clone().lerp(p1, 0.5), q, scl);
        parts.push({ g: cyl(0.018, 0.018, len, 4), c: 0xf4f0e4, m: m4.clone() });
      });
      return E.merge(parts);
    }), VM2()));
    g.add(chute);
    g.userData.chute = chute;
    return g;
  };

  /* 3D faceted 5-pointed star geometry for the holiday tree topper. */
  function buildStarTopperGeo() {
    const P = [], I = [], C = [], R = 0.48, r = 0.20, d = 0.16;
    const goldTop = new THREE.Color(0xfff6c2), goldMid = new THREE.Color(0xffd24d), goldEdge = new THREE.Color(0xf5a824);
    P.push(0, 0, d); C.push(goldTop.r, goldTop.g, goldTop.b);   // 0: front center peak
    P.push(0, 0, -d); C.push(goldTop.r, goldTop.g, goldTop.b);  // 1: back center peak
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 0.5 + (i / 10) * Math.PI * 2, rad = i % 2 === 0 ? R : r;
      P.push(Math.cos(a) * rad, Math.sin(a) * rad, 0);
      const col = i % 2 === 0 ? goldMid : goldEdge;
      C.push(col.r, col.g, col.b);
    }
    for (let i = 0; i < 10; i++) {
      const i0 = 2 + i, i1 = 2 + ((i + 1) % 10);
      I.push(0, i0, i1);
      I.push(1, i1, i0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    geo.setIndex(I);
    geo.computeVertexNormals();
    return geo;
  }

  /* The village tree wore a full coat of snow and vanished into the white town. Recolor the baked parts once (no new
     geometry): boughs a deep green, snow left only as patches on the outer lobes (about a third), baubles larger and in four colors. */
  const treeSnowPatches = (src, tiers) => {
    const g = src.clone(), p = g.attributes.position, c = g.attributes.color, out = new Float32Array(p.count * 3), cc = new THREE.Color();
    const lo = new THREE.Color(0x0f4732), hi = new THREE.Color(0x26754c), snow = new THREE.Color(0xe6f0fc);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rad = Math.hypot(x, z);
      cc.setRGB(c.getX(i), c.getY(i), c.getZ(i));
      const white = Math.min(cc.r, cc.g, cc.b);
      if (y > 0.95 && white > 0.5) {
        /* the tier this point sits on = the one whose cone passes closest */
        let ti = 0, best = 9, tt = 0;
        tiers.forEach(([r, h, ty], k) => { const t = (y - ty) / h + 0.5, e = Math.abs(rad - r * Math.pow(Math.max(0, 1 - t * 0.88), 0.8)); if (t > -0.1 && t < 1.1 && e < best) { best = e; ti = k; tt = t; } });
        const a = Math.atan2(z, x), n = 0.5 + 0.5 * Math.sin(a * (5 - (ti >> 1)) + ti * 2.1) * Math.cos(a * 2 + ti * 1.3);
        const k = U.clamp((n - 0.62) * 6, 0, 1) * U.clamp((tt - 0.05) * 5, 0.25, 1);
        cc.copy(lo).lerp(hi, U.clamp(tt * 0.9 + 0.1, 0, 1)).lerp(snow, y > 7.25 ? 0.8 : k);
      }
      out[i * 3] = cc.r; out[i * 3 + 1] = cc.g; out[i * 3 + 2] = cc.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(out, 3)); return g;
  };
  const treeBigBaubles = (src) => {
    const g = src.clone(), p = g.attributes.position, c = g.attributes.color, n = p.count, ix = g.index, up = new Int32Array(n), at = new Map();
    const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let i = 0; i < n; i++) {   // weld by position, so a ball with split normals still counts as one piece
      up[i] = i; const k = p.getX(i).toFixed(3) + "," + p.getY(i).toFixed(3) + "," + p.getZ(i).toFixed(3);
      if (at.has(k)) up[i] = find(at.get(k)); else at.set(k, i);
    }
    if (ix) for (let i = 0; i < ix.count; i += 3) { const a = find(ix.getX(i)); up[find(ix.getX(i + 1))] = a; up[find(ix.getX(i + 2))] = a; }
    const parts = new Map(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const k = find(i); if (!parts.has(k)) parts.set(k, { box: new THREE.Box3(), ids: [] }); const q = parts.get(k); q.ids.push(i); q.box.expandByPoint(v.fromBufferAttribute(p, i)); }
    const cols = [0xe02b3c, 0xf7b92e, 0x2f7fe0, 0xf4f0ff], out = new Float32Array(c.count * 3), col = new THREE.Color(), mid = new THREE.Vector3(), size = new THREE.Vector3(); let bi = 0;
    for (let i = 0; i < n; i++) { out[i * 3] = c.getX(i); out[i * 3 + 1] = c.getY(i); out[i * 3 + 2] = c.getZ(i); }
    parts.forEach((q) => {
      q.box.getSize(size); q.box.getCenter(mid); const d = Math.max(size.x, size.y, size.z), e = Math.min(size.x, size.y, size.z);
      if (mid.y < 0.9 || e < d * 0.7) return;
      const ball = d > 0.15 && d < 0.4, grow = ball ? 1.75 : d < 0.15 ? 1.5 : 1;   // baubles, then the garland beads
      if (ball) col.set(cols[bi++ % 4]);
      const push = ball ? 1 + 0.05 / Math.max(0.3, Math.hypot(mid.x, mid.z)) : 1;
      q.ids.forEach((i) => {
        p.setXYZ(i, mid.x * push + (p.getX(i) - mid.x) * grow, mid.y + (p.getY(i) - mid.y) * grow, mid.z * push + (p.getZ(i) - mid.z) * grow);
        if (ball) { const sh = 0.72 + 0.4 * U.clamp((p.getY(i) - mid.y) / (d * grow) + 0.5, 0, 1); out[i * 3] = Math.min(1, col.r * sh); out[i * 3 + 1] = Math.min(1, col.g * sh); out[i * 3 + 2] = Math.min(1, col.b * sh); }
      });
    });
    g.setAttribute("color", new THREE.BufferAttribute(out, 3)); return g;
  };

  /** Grand holiday centerpiece tree (~8.2 tall): circular stone curb, crimson/gold skirt, 5 snowy spruce tiers,
      golden garlands, 36 ornaments, 74 fairy bulbs, 3D glowing Star Topper, 8 gift boxes, and 10x10 warm snow pool. */
  S.holidayTree = function () {
    ensureTwilightSync();
    const g = new THREE.Group();
    const tiers = [
      [2.42, 2.02, 1.78, 8],
      [1.98, 1.76, 3.04, 7],
      [1.55, 1.54, 4.22, 7],
      [1.14, 1.32, 5.30, 6],
      [0.74, 1.15, 6.26, 5]
    ];
    const tg = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_holiday_tree.glb");
    if (tg && tg.foliage && tg.snow_base && tg.trim_gloss && tg.star_gold) {
      g.add(E.mesh(tg.foliage, holidayTreeFoliageMat()));
      g.add(E.mesh(G("holidayTreeSnowGlb", () => treeSnowPatches(tg.snow_base, tiers)), holidayTreeSnowMat()));
      g.add(E.mesh(G("holidayTreeTrimGlb", () => treeBigBaubles(tg.trim_gloss)), VMG()));
      g.add(E.mesh(tg.star_gold, holidayStarMat()));
    } else {
    g.add(E.mesh(G("holidayTreeBody", () => {
      const P = [
        { g: cyl(0.30, 0.44, 1.85, 8), c: 0x3b2012, c2: C.bark, ao: 0.4, p: [0, 0.92, 0] }
      ];
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2 + 0.3;
        P.push({ g: cyl(0.06, 0.11, 1.05, 5), c: 0x452616, c2: C.bark, p: [Math.cos(a) * 0.48, 1.28, Math.sin(a) * 0.48], r: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8] });
      }
      // 5 lush scalloped spruce tiers with warm internal fairy-light illumination gradient
      tiers.forEach(([r, h, y, lobes], i) => {
        const ph = i * 1.45, ry = i * 0.42;
        const warmBough = (col, lx, ly) => {
          const u = U.clamp(1 - (y + ly) / 7.8, 0, 1);
          const under = U.clamp(0.60 - ly / Math.max(0.5, h), 0, 1);
          const inner = U.clamp(1 - Math.hypot(lx, 0) / Math.max(0.5, r), 0, 1);
          const k = 0.14 + 0.16 * u + 0.16 * under + 0.14 * inner;
          col.r = Math.min(1, col.r * 1.16 + k * 0.62);
          col.g = Math.min(1, col.g * 1.32 + k * 0.94);
          col.b = Math.min(1, col.b * 1.08 + k * 0.40);
        };
        P.push({ g: buildBough(r, h, lobes, ph, false, 0.2), p: [0, y, 0], r: [0, ry, 0], f: warmBough });
      });
      const tipWarmBough = (col) => {
        col.r = Math.min(1, col.r * 0.96 + 0.22);
        col.g = Math.min(1, col.g * 0.90 + 0.16);
        col.b = Math.min(1, col.b * 0.86 + 0.07);
      };
      P.push({ g: buildBough(0.42, 0.88, 5, 2.25, false, 0.14), p: [0, 7.02, 0], r: [0, 2.1, 0], f: tipWarmBough });
      return E.merge(P);
    }), holidayTreeFoliageMat()));

    // Crisp moonlit snow caps, stone curb, tree skirt & wrapped gift boxes (never dull taupe at twilight!)
    g.add(E.mesh(G("holidayTreeSnow", () => {
      const S0 = [
        { g: cyl(2.64, 2.74, 0.16, 16), c: 0x6f7e99, c2: 0x9aa9c4, ao: 0.25, p: [0, 0.08, 0] },
        { g: cyl(0.45, 2.12, 0.28, 16), c: 0xa61d2e, c2: 0xe03648, p: [0, 0.22, 0] }
      ];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, rx = Math.cos(a) * 2.54, rz = Math.sin(a) * 2.54;
        S0.push({
          g: box(0.46, 0.34, 0.94),
          c: i % 2 ? 0x72819c : 0x8291ac, c2: 0xb0bdd4, ao: 0.25,
          p: [rx, 0.24, rz], r: [0, -a, 0]
        });
        if (i % 2 === 0) S0.push(snowPart(dome(0.32, 6, 3), [rx * 1.03, 0.39, rz * 1.03], [0.8, 0.36, 1.25], [0, -a, 0]));
      }
      const liftSnow = (col) => {
        col.r = Math.min(1, col.r * 1.04 + 0.08);
        col.g = Math.min(1, col.g * 1.06 + 0.09);
        col.b = Math.min(1, col.b * 1.08 + 0.11);
      };
      tiers.forEach(([r, h, y, lobes], i) => {
        S0.push({ g: buildBough(r, h, lobes, i * 1.45, true, 0.2), p: [0, y, 0], r: [0, i * 0.42, 0], f: liftSnow });
      });
      const tipSnowWhite = new THREE.Color(0xf8fbff);
      const tipSnowCap = (col, lx, ly) => {
        const u = U.clamp((ly + 0.15) / 0.65, 0, 1);
        col.lerp(tipSnowWhite, 0.48 + 0.48 * u);
      };
      S0.push({ g: buildBough(0.42, 0.88, 5, 2.25, true, 0.14), p: [0, 7.02, 0], r: [0, 2.1, 0], f: tipSnowCap });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.25, rad = 1.48 + (i % 2) * 0.42, sc = 0.62 + (i % 3) * 0.11;
        S0.push({ g: giftGeo(i), p: [Math.cos(a) * rad, 0.16, Math.sin(a) * rad], r: [0, a + 0.65, 0], s: sc });
      }
      return treeSnowPatches(E.merge(S0), tiers);
    }), holidayTreeSnowMat()));

    // Glossy metallic ornaments, gold garlands, skirt trim & spire collar
    g.add(E.mesh(G("holidayTreeTrim", () => {
      const M = [
        { g: new THREE.TorusGeometry(2.1, 0.055, 5, 18), c: 0xd99e26, c2: 0xffdf6b, p: [0, 0.11, 0], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.05, 0.08, 0.35, 6), c: 0xd99e26, c2: 0xffdf6b, p: [0, 7.46, 0] }
      ];
      tiers.forEach(([r, h, y, lobes], ti) => {
        const swags = lobes, steps = 5;
        for (let s = 0; s < swags; s++) {
          const a0 = (s / swags) * Math.PI * 2 + ti * 0.42;
          const a1 = ((s + 1) / swags) * Math.PI * 2 + ti * 0.42;
          for (let k = 1; k < steps; k++) {
            const u = k / steps, a = a0 + (a1 - a0) * u;
            const dip = Math.sin(u * Math.PI) * (0.28 - ti * 0.03);
            const rr = r * (0.94 + Math.sin(u * Math.PI) * 0.04);
            const gx = Math.cos(a) * rr, gz = Math.sin(a) * rr, gy = y - h * 0.34 - dip;
            M.push({ g: ball(0.056 - ti * 0.004, 5, 4), c: 0xc98b1e, c2: 0xffe478, p: [gx, gy, gz] });
          }
        }
      });
      const ornCounts = [11, 9, 7, 5, 4];
      const ornColors = [
        [0xa81628, 0xff5a6e], [0xc48618, 0xffe47a], [0x1a56b0, 0x68afff],
        [0x157d5a, 0x52e0a8], [0x962472, 0xf270c8], [0x9db4d4, 0xffffff]
      ];
      const warmOrn = (col) => {
        col.r = Math.min(1, col.r * 1.14 + 0.12);
        col.g = Math.min(1, col.g * 1.12 + 0.09);
        col.b = Math.min(1, col.b * 1.08 + 0.04);
      };
      let ornIdx = 0;
      tiers.forEach(([r, h, y], ti) => {
        const count = ornCounts[ti];
        for (let j = 0; j < count; j++) {
          const u = (j + 0.5) / count, a = u * Math.PI * 2 + ti * 1.15;
          const rowT = 0.25 + ((j % 3) * 0.22);
          const rr = r * (1 - rowT * 0.72) * 0.98;
          const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr, oy = y - h * 0.38 + rowT * h * 0.68;
          const [oc, oc2] = ornColors[ornIdx % ornColors.length];
          const rad = 0.135 - ti * 0.011;
          M.push({ g: ball(rad, 7, 5), c: oc, c2: oc2, p: [ox, oy, oz], f: warmOrn });
          M.push({ g: cyl(0.026, 0.026, 0.04, 5), c: C.gold, p: [ox, oy + rad, oz] });
          ornIdx++;
        }
      });
      return E.merge(M);
    }), VMG()));
    }

    // 74 warm glowing fairy bulbs + 1 batched additive glow billboard mesh
    g.add(E.mesh(G("holidayTreeGlow", () => {
      const L = [], bulbCounts = [22, 18, 15, 11, 8];
      const bulbCols = [
        [0xffcf60, 0xfff8dc], [0xffcf60, 0xfff8dc], [0xffb84d, 0xfff4c4],
        [0xff6670, 0xffd2d6], [0x68d4ff, 0xe0f8ff], [0x6ce892, 0xe2ffea]
      ];
      let bi = 0;
      tiers.forEach(([r, h, y], ti) => {
        const count = bulbCounts[ti];
        for (let j = 0; j < count; j++) {
          const u = j / count, a = u * Math.PI * 2 + ti * 0.85;
          const rowT = 0.16 + ((j * 0.618) % 1) * 0.62;
          const rr = r * (1 - rowT * 0.78) * 1.02;
          const [bc, bc2] = bulbCols[bi % bulbCols.length];
          L.push({ g: new THREE.OctahedronGeometry(0.072 - ti * 0.004, 0), c: bc, c2: bc2, p: [Math.cos(a) * rr, y - h * 0.4 + rowT * h * 0.76, Math.sin(a) * rr] });
          bi++;
        }
      });
      // warm golden fairy-light beads encircling the sculpted top tip below the star
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2 + 0.4;
        const rowT = 0.22 + (j % 2) * 0.26;
        const rr = 0.40 * (1 - rowT * 0.75) * 1.04;
        L.push({ g: new THREE.OctahedronGeometry(0.048, 0), c: 0xffcf60, c2: 0xfff8dc, p: [Math.cos(a) * rr, 6.72 + rowT * 0.66, Math.sin(a) * rr] });
      }
      return E.merge(L);
    }), glowMat()));
    const bulbHalos = E.mesh(G("holidayTreeBulbHalos", () => {
      const H = [], bulbCounts = [22, 18, 15, 11, 8];
      const haloCols = [0xffcf60, 0xffcf60, 0xffb84d, 0xff7c88, 0x70dcff, 0x7ceca0];
      let bi = 0;
      tiers.forEach(([r, h, y], ti) => {
        const count = bulbCounts[ti];
        for (let j = 0; j < count; j++) {
          const u = j / count, a = u * Math.PI * 2 + ti * 0.85;
          const rowT = 0.16 + ((j * 0.618) % 1) * 0.62;
          const rr = r * (1 - rowT * 0.78) * 1.04;
          H.push({ g: billQuad(), c: haloCols[bi % haloCols.length], p: [Math.cos(a) * rr, y - h * 0.4 + rowT * h * 0.76, Math.sin(a) * rr] });
          bi++;
        }
      });
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2 + 0.4, rowT = 0.22 + (j % 2) * 0.26, rr = 0.40 * (1 - rowT * 0.75) * 1.05;
        H.push({ g: billQuad(), c: 0xffcf60, p: [Math.cos(a) * rr, 6.72 + rowT * 0.66, Math.sin(a) * rr] });
      }
      return E.merge(H);
    }), treeBulbGlowMat());
    bulbHalos.renderOrder = 4; bulbHalos.userData.noShadow = true; g.add(bulbHalos);

    // Glossy glowing 3D 5-pointed golden Star Topper (procedural only when .glb unavailable)
    if (!tg || !tg.star_gold) {
      g.add(E.mesh(G("holidayTreeStar", () => E.merge([{ g: buildStarTopperGeo(), p: [0, 7.72, 0] }])), holidayStarMat()));
    }

    // 8.2x8.2 warm snow light pool under the tree
    const pool = E.mesh(G("holidayTreeHalo", () => E.merge([{ g: new THREE.PlaneGeometry(8.2, 8.2), c: 0xffbd5c, p: [0, 0.055, 0], r: [-Math.PI / 2, 0, 0] }])), haloMat());
    pool.renderOrder = 3; g.add(pool);

    // additive halo sprite on Star Topper
    const sp = new THREE.Sprite(lampSprMat());
    sp.scale.setScalar(2.7); sp.position.set(0, 7.72, 0); g.add(sp);

    // soft ground shadow
    g.add(shMesh([
      shPart(0, 0, 0, 1, 0, 6.6, 6.6, 0.72),
      shPart(0, 1.35, 0.72, SUN_SH[0], SUN_SH[1], 8.6, 4.8, 0.52)
    ]));
    return g;
  };

  function rudolphSprMat() {
    const k = "scn.rudolphSpr";
    if (!S[k]) {
      S[k] = new THREE.SpriteMaterial({ map: halo(), color: 0xff1a2b, transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false });
      S[k].userData.shared = true;
    }
    return S[k];
  }
  function rudolphNoseMat() {
    const k = "scn.rudolphNoseMat";
    if (!S[k]) {
      S[k] = new THREE.MeshLambertMaterial({ color: 0xff1a2b, emissive: 0xff1a2b, emissiveIntensity: 1.0 });
      S[k].userData.shared = true;
    }
    return S[k];
  }

  function buildReindeer(isRudolph) {
    const rg = new THREE.Group();
    rg.add(E.mesh(G("reindeerBody", () => {
      const coatLo = 0x6b3d20, coatHi = 0x9e6238, belly = 0xd6b89a, ant = 0x4b2e19, antHi = 0x805532;
      const P = [
        // torso + chest ruff + tail
        { g: ball(0.36, 9, 7), c: coatLo, c2: coatHi, p: [0, 0.58, 0], s: [0.85, 0.88, 1.55] },
        { g: ball(0.28, 8, 6), c: 0xd8c3aa, c2: 0xf4eadc, p: [0, 0.62, 0.44], s: [0.86, 0.9, 0.82] },
        { g: ball(0.11, 6, 4), c: 0xe8dfd2, p: [0, 0.72, -0.58], s: [0.7, 0.85, 1.2], r: [-0.5, 0, 0] },
        // neck + head + muzzle + ears
        { g: cyl(0.16, 0.24, 0.58, 8), c: coatLo, c2: coatHi, p: [0, 0.9, 0.56], r: [0.46, 0, 0] },
        { g: ball(0.21, 8, 6), c: coatLo, c2: coatHi, p: [0, 1.16, 0.76], s: [0.9, 0.88, 1.28] },
        { g: ball(0.13, 7, 5), c: belly, c2: 0xebd7c2, p: [0, 1.1, 0.98], s: [0.88, 0.78, 1.15] },
        { g: ball(0.032, 5, 4), c: 0x161c2a, p: [0.13, 1.21, 0.86] },
        { g: ball(0.032, 5, 4), c: 0x161c2a, p: [-0.13, 1.21, 0.86] },
        // festive crimson & gold collar + jingle bell
        { g: new THREE.TorusGeometry(0.23, 0.052, 5, 10), c: 0xb81d2c, c2: 0xe64252, p: [0, 0.74, 0.48], r: [1.05, 0, 0] },
        { g: ball(0.068, 6, 4), c: 0xd99e26, c2: 0xffe478, p: [0, 0.56, 0.68] }
      ];
      [-1, 1].forEach((s) => {
        // ears + branching antlers
        P.push({ g: ball(0.065, 5, 4), c: coatHi, p: [s * 0.18, 1.27, 0.67], s: [1.6, 0.55, 0.65], r: [0, 0, s * 0.45] });
        P.push({ g: cyl(0.022, 0.032, 0.52, 5), c: ant, c2: antHi, p: [s * 0.14, 1.5, 0.68], r: [-0.22, 0, -s * 0.35] });
        P.push({ g: cyl(0.016, 0.022, 0.24, 5), c: antHi, p: [s * 0.24, 1.62, 0.74], r: [0.42, 0, -s * 0.25] });
        P.push({ g: cyl(0.016, 0.022, 0.24, 5), c: antHi, p: [s * 0.26, 1.64, 0.61], r: [-0.55, 0, -s * 0.62] });
      });
      return E.merge(P);
    }), VM()));

    const legGeo = G("reindeerLeg", () => E.merge([
      { g: cyl(0.068, 0.048, 0.32, 6), c: 0x6b3d20, c2: 0x9e6238, p: [0, -0.15, 0] },
      { g: cyl(0.045, 0.038, 0.26, 6), c: 0x5c341a, c2: 0x85522e, p: [0, -0.4, 0] },
      { g: cyl(0.048, 0.056, 0.08, 6), c: 0x1e2433, p: [0, -0.54, 0.01] }
    ]));
    const legs = [];
    [[0.18, 0.48, 0.38], [-0.18, 0.48, 0.38], [0.18, 0.48, -0.4], [-0.18, 0.48, -0.4]].forEach(([lx, ly, lz]) => {
      const lg = new THREE.Group();
      lg.position.set(lx, ly, lz);
      lg.add(E.mesh(legGeo, VM()));
      rg.add(lg);
      legs.push(lg);
    });
    if (isRudolph) {
      const nose = E.mesh(G("rudolphNose", () => ball(0.115, 7, 5)), rudolphNoseMat());
      nose.position.set(0, 1.11, 1.15);
      rg.add(nose);
      const sp = new THREE.Sprite(rudolphSprMat());
      sp.scale.setScalar(1.05); sp.position.set(0, 1.11, 1.18); rg.add(sp);
      rg.userData.rudolphGlow = sp;
    } else {
      rg.add(E.mesh(G("reindeerNose", () => E.merge([{ g: ball(0.058, 5, 4), c: 0x262020, p: [0, 1.11, 1.12] }])), VM()));
    }
    return { group: rg, legs };
  }

  /** Ornate Santa's sleigh with brass runners, waving Santa + gift sack, golden reins, and canonical 9 galloping reindeer (2x4 team + Rudolph leading in front). */
  S.santaSleigh = function () {
    ensureTwilightSync();
    const g = new THREE.Group();
    const sleighGroup = new THREE.Group();
    const teamRows = [
      [2.85, 0.18],
      [4.95, 0.24],
      [7.05, 0.30],
      [9.15, 0.36]
    ];
    const rudolphPos = [0, 0.44, 11.35];

    sleighGroup.add(E.mesh(G("santaSleighBody2", () => {
      const crimsonLo = 0x9a1524, crimsonHi = 0xd92a3c, brass = 0xc48e24, brassHi = 0xffe47c;
      const P = [
        // sleigh floor, seat & cushioned bench
        { g: box(1.38, 0.14, 2.45), c: 0x5c2e1c, c2: 0x86482a, p: [0, 0.5, -0.05] },
        { g: box(1.26, 0.24, 0.72), c: 0x1e5c42, c2: 0x2d8660, p: [0, 0.69, -0.2] },
        // curved front dash + tall ornate rear backrest
        { g: box(1.38, 0.68, 0.14), c: crimsonLo, c2: crimsonHi, p: [0, 0.88, 1.18], r: [0.35, 0, 0] },
        { g: box(1.44, 0.1, 0.18), c: brass, c2: brassHi, p: [0, 1.2, 1.3], r: [0.35, 0, 0] },
        { g: box(1.38, 0.96, 0.16), c: crimsonLo, c2: crimsonHi, p: [0, 0.98, -1.25], r: [-0.26, 0, 0] },
        { g: cyl(0.11, 0.11, 1.44, 8), c: brass, c2: brassHi, p: [0, 1.44, -1.38], r: [0, 0, Math.PI / 2] },
        // Santa seated at (0, 0.8, -0.18): crimson suit, white fur trim, belt + buckle
        { g: ball(0.38, 9, 7), c: 0xa81624, c2: 0xdc2c3e, p: [0, 1.12, -0.18], s: [1.08, 1.05, 0.95] },
        { g: cyl(0.39, 0.39, 0.1, 10), c: 0x1a202c, p: [0, 1.06, -0.18] },
        { g: box(0.14, 0.13, 0.08), c: brassHi, p: [0, 1.06, 0.19] },
        { g: cyl(0.32, 0.38, 0.11, 10), c: 0xe6effc, c2: 0xffffff, p: [0, 0.84, -0.18] },
        { g: cyl(0.24, 0.28, 0.09, 10), c: 0xe6effc, c2: 0xffffff, p: [0, 1.44, -0.18] },
        // Santa head, beard, mustache, rosy nose & Santa hat with pom-pom
        { g: ball(0.23, 9, 7), c: 0xf4bfa4, c2: 0xffdcc8, p: [0, 1.66, -0.16] },
        { g: ball(0.23, 8, 6), c: 0xeaf2fc, c2: 0xffffff, p: [0, 1.54, -0.02], s: [0.95, 1.05, 0.72] },
        { g: ball(0.055, 5, 4), c: 0xf08c84, p: [0, 1.66, 0.07] },
        { g: ball(0.025, 4, 4), c: 0x1a2030, p: [0.08, 1.72, 0.04] },
        { g: ball(0.025, 4, 4), c: 0x1a2030, p: [-0.08, 1.72, 0.04] },
        { g: cyl(0.25, 0.25, 0.1, 10), c: 0xeaf2fc, c2: 0xffffff, p: [0, 1.82, -0.16], r: [-0.15, 0, 0] },
        { g: cone(0.23, 0.44, 9), c: crimsonLo, c2: crimsonHi, p: [0, 2.02, -0.22], r: [-0.36, 0, 0.12] },
        { g: ball(0.075, 6, 5), c: 0xffffff, p: [-0.04, 2.2, -0.36] },
        // left arm holding reins (right arm is articulated in santaWaveArm for live waving!)
        { g: cyl(0.09, 0.08, 0.48, 7), c: crimsonHi, p: [0.36, 1.24, 0.04], r: [0.95, 0, -0.28] },
        { g: ball(0.085, 6, 4), c: 0x1a202c, p: [0.42, 1.14, 0.26] },
        // overflowing gift sack in back + colorful presents peeking out
        { g: ball(0.54, 9, 7), c: 0x7c4a26, c2: 0xb07240, p: [0, 1.04, -0.82], s: [1.08, 0.92, 0.92] },
        { g: cyl(0.32, 0.24, 0.24, 8), c: 0x9c6234, p: [0, 1.46, -0.82] },
        { g: giftGeo(0), p: [-0.18, 1.48, -0.86], r: [0.22, 0.4, 0.2], s: 0.34 },
        { g: giftGeo(1), p: [0.16, 1.5, -0.8], r: [-0.18, 0.9, -0.25], s: 0.32 },
        { g: giftGeo(2), p: [0.02, 1.56, -0.94], r: [0.3, 0.1, -0.15], s: 0.28 },
        // sleigh bow lantern housing
        { g: box(0.07, 0.18, 0.07), c: 0x242e45, p: [0.78, 1.18, 1.22] },
        { g: cone(0.13, 0.12, 4), c: 0x242e45, p: [0.78, 1.32, 1.22], r: [0, Math.PI / 4, 0] }
      ];
      [-1, 1].forEach((s) => {
        // curved side walls & golden top rail
        P.push({ g: box(0.11, 0.56, 2.38), c: crimsonLo, c2: crimsonHi, p: [s * 0.72, 0.78, -0.05] });
        P.push({ g: box(0.14, 0.08, 2.48), c: brass, c2: brassHi, p: [s * 0.74, 1.08, -0.05] });
        // brass runners + front curl + vertical struts
        P.push({ g: box(0.08, 0.08, 3.15), c: brass, c2: brassHi, p: [s * 0.72, 0.05, 0.08] });
        P.push({ g: new THREE.TorusGeometry(0.28, 0.045, 5, 10, Math.PI * 1.2), c: brass, c2: brassHi, p: [s * 0.72, 0.33, 1.62], r: [0, Math.PI / 2, -0.35] });
        [-0.95, 0, 0.95].forEach((sz) => P.push({ g: box(0.06, 0.44, 0.08), c: brass, c2: brassHi, p: [s * 0.72, 0.26, sz] }));
      });
      return E.merge(P);
    }), VM()));

    // bow lantern glow + golden harness reins (sleigh -> 2x4 team rows -> Rudolph)
    sleighGroup.add(E.mesh(G("santaSleighGlow9", () => {
      const L = [{ g: cyl(0.09, 0.07, 0.18, 4), c: 0xffd578, c2: 0xfff5cb, p: [0.78, 1.18, 1.22], r: [0, Math.PI / 4, 0] }];
      const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), scl = new THREE.Vector3(1, 1, 1);
      const addRein = (a, b, r) => {
        p0.set(a[0], a[1], a[2]); p1.set(b[0], b[1], b[2]);
        const len = p0.distanceTo(p1); if (len < 1e-4) return;
        dir.copy(p1).sub(p0).normalize();
        q.setFromUnitVectors(up, dir);
        m4.compose(p0.clone().lerp(p1, 0.5), q, scl);
        L.push({ g: cyl(r || 0.017, r || 0.017, len, 4), c: 0xffcf4a, c2: 0xfff2a8, m: m4.clone() });
      };
      [-1, 1].forEach((s) => {
        const pts = [[s * 0.34, 1.12, 0.72], [s * 0.52, 1.22, 1.30]];
        teamRows.forEach(([rz, ry]) => pts.push([s * 0.85, ry + 0.76, rz + 0.48]));
        pts.push([s * 0.14, rudolphPos[1] + 0.76, rudolphPos[2] + 0.48]);
        for (let i = 0; i < pts.length - 1; i++) addRein(pts[i], pts[i + 1], 0.017);
      });
      teamRows.forEach(([rz, ry]) => addRein([-0.85, ry + 0.74, rz + 0.48], [0.85, ry + 0.74, rz + 0.48], 0.013));
      return E.merge(L);
    }), glowMat()));

    const santaWaveArm = new THREE.Group();
    santaWaveArm.position.set(-0.28, 1.35, -0.14);
    santaWaveArm.rotation.set(0.12, 0, 0.52);
    santaWaveArm.add(E.mesh(G("santaWaveArmGeo", () => E.merge([
      { g: cyl(0.085, 0.095, 0.50, 7), c: 0xa81624, c2: 0xdc2c3e, p: [0, 0.24, 0] },
      { g: cyl(0.105, 0.105, 0.08, 8), c: 0xe6effc, c2: 0xffffff, p: [0, 0.45, 0] },
      { g: ball(0.095, 7, 5), c: 0x1a202c, c2: 0x2f384a, p: [0, 0.54, 0], s: [1.05, 1.15, 0.85] },
      { g: ball(0.048, 5, 4), c: 0x1a202c, p: [0.075, 0.51, 0.03] }
    ])), VM()));
    sleighGroup.add(santaWaveArm);

    g.add(sleighGroup);

    // Canonical 9 reindeer: 2 side-by-side columns of 4 (x = ±0.85) + Rudolph solo in front (x = 0)
    let allLegs = [];
    teamRows.forEach(([rz, ry]) => {
      [-0.85, 0.85].forEach((rx) => {
        const r = buildReindeer(false);
        r.group.position.set(rx, ry, rz);
        g.add(r.group);
        allLegs = allLegs.concat(r.legs);
      });
    });

    const rLead = buildReindeer(true);
    rLead.group.position.set(rudolphPos[0], rudolphPos[1], rudolphPos[2]);
    g.add(rLead.group);
    allLegs = allLegs.concat(rLead.legs);

    g.userData.reindeerLegs = allLegs;
    g.userData.reindeerCount = 9;
    g.userData.rudolphGlow = rLead.group.userData.rudolphGlow;
    g.userData.bob = sleighGroup;
    g.userData.santaWaveArm = santaWaveArm;
    return g;
  };

  SD.Scenery = S;

  /* =========================================================
     The hub
     ========================================================= */
  const Hub = { KID_HOME: [-0.55, -1.05], KID_YARD: [1.75, 4.4] };
  const CAM = [[0, 7.2, 15.5], [0, 1.5, -0.6]];
  let state = null;

  /** Build the yard and wire up taps. onPick(gameId) when a sign is chosen. */
  Hub.enter = function (kid, onPick, opts) {
    opts = opts || {};
    E.clearWorld(); E.snowAt(0, -4); E.resetFog(); kid.poseHook = null;
    const W = E.world;
    W.add(S.ground(90)); W.add(S.mountains());
    /* the child's own front door and porch, as they are in town: what was just bought must not be missing here */
    const mine = opts.noSigns && SD.save.player && SD.Town && SD.Town.homeFront ? SD.Town.homeFront(SD.save.player) : null;
    const house = S.house({ noDoor: !!mine }); house.position.set(0, 0, -8); if (mine) house.add(mine); W.add(house);
    W.add(S.drifts([[-27, -24, 22, 5.5, 13], [25, -26, 24, 6.5, 13], [0, -34, 34, 4.5, 12], [-36, -6, 13, 3.6, 17], [36, -4, 13, 3.8, 17], [-13, -17, 9, 2.2, 6], [14, -18, 10, 2.4, 6],
      [-7.2, -3.9, 2.0, 0.6, 1.1], [7.6, -3.9, 2.2, 0.7, 1.2], [-19.5, 3, 3.4, 1.1, 2.6], [19.5, 2.5, 3.2, 1.0, 2.4], [-20, 10, 5, 1.2, 3], [20.5, 10, 5, 1.3, 3], [-23, -4, 5, 1.6, 4], [23, -5, 5, 1.7, 4]]));
    const trees = [[-11.5, -8, 1.25], [-15, -2.5, 1.0], [12, -7.5, 1.35], [15.5, -1.5, 0.95], [-8.5, -14, 1.5], [9, -14.5, 1.3], [-19, -9, 1.55], [19.5, -10, 1.45], [-18.5, 5.5, 1.1], [18.5, 5.5, 1.05],
      [-25, -16, 1.7], [25.5, -17, 1.8], [-15, -21, 1.6], [16, -22, 1.5], [-31, -8, 1.6], [31, -9, 1.5], [-3.5, -22, 1.3], [4.5, -23, 1.45], [-21.5, 1.5, 1.2], [24.5, 0.5, 1.25]];
    W.add(S.forest(trees));
    [-1, 1].forEach((s) => { const f = S.fence(7.5); f.position.set(s * 9.3, 0, -5.4); W.add(f); const b = S.bush(1.05); b.position.set(s * 4.2, 0, -4.7); b.rotation.y = s; W.add(b); });
    const lamp = S.lamp(); lamp.position.set(-6.2, 0, -4.2); lamp.rotation.y = 0.5; W.add(lamp);
    const man = S.snowman(); man.position.set(6.2, 0, -2.6); man.rotation.y = -0.3; W.add(man);
    const sled = S.sled(); sled.position.set(11.6, 0.62, -5.05); sled.rotation.set(-1.2, 0.5, 0.1); W.add(sled);
    [[-13.2, 4.6, 1.2, 0.5], [13.6, 4.2, 1.0, 2.2], [-16.5, -5.4, 0.9, 4]].forEach(([x, z, s, r]) => { const k = S.rock(s); k.position.set(x, 0, z); k.rotation.y = r; W.add(k); });
    const path = S.path(3.0, 8.6); path.position.set(0, 0.015, -0.2); W.add(path);
    const birds = S.birds(3); birds.position.set(9.5, 3.5, -22); birds.scale.setScalar(0.7); W.add(birds);
    const games = opts.noSigns ? [] : SD.Games.list(), n = games.length, signs = [], shadows = [[-6.2, -4.2, 0.6], [11.4, -4.9, 1.0, 0.5], [-13.2, 4.6, 1.2, 0.9], [13.6, 4.2, 1.0, 0.8], [-3.3, -4.6, 1.3, 0.8], [3.3, -4.6, 1.3, 0.8]];
    games.forEach((gm, i) => {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5, x = t * 14.4, z = -1.3 + 3.4 * Math.pow(t * 2, 2);
      const grp = S.signpost(gm.icon, gm.name, gm.color); grp.position.set(x, 0, z); grp.scale.setScalar(1.1); W.add(grp);
      grp.rotation.y = Math.atan2(CAM[0][0] - x, CAM[0][2] - z) * 0.6;
      shadows.push([x, z + 0.1, 0.75, 0.5]);
      signs.push({ id: gm.id, grp, board: grp.userData.board, ph: i * 1.3 });
    });
    W.add(S.shadows(shadows));
    if (document.fonts) document.fonts.ready.then(() => signs.forEach((s) => s.board.userData.redraw && s.board.userData.redraw()));
    if (opts.noSigns) kid.place(0, Hub.KID_YARD[1], 0); else kid.place(Hub.KID_YARD[0], Hub.KID_YARD[1], 0);
    E.setCamera(CAM[0], CAM[1], true);
    const upd = E.onUpdate((dt, t) => {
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
  Hub.exit = function () { if (!state) return; if (SD.Town && SD.Town.homeFront) SD.Town.homeFront(null); E.offUpdate(state.upd); E.pointerHandler = null; state = null; };

  SD.Hub = Hub;
})(window.SD);
