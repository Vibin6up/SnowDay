/* Snow Day core: the one renderer, scene, camera and main loop every screen shares.
   Games never create their own renderer. They add things to E.world (cleared between games). */
(function (SD) {
  "use strict";
  const U = SD.U, E = { ok: !!window.THREE };
  SD.E = E;
  if (!E.ok) return;

  /* ---------- Renderer ---------- */
  /* Edge smoothing (4x) can only be chosen when the picture is made, so it is decided here, once for a visit. It is left out
     where it costs the most and shows the least (G-56): on the Fastest level, and when the browser draws in software
     (there it was 40% of all drawing time). E.smooth says how it went. A teacher who picks Fastest gets it at the next visit. */
  const SOFT_GL = /swiftshader|llvmpipe|softpipe|basic render|software/i;
  const renderer = (function () {
    const make = (smooth) => new THREE.WebGLRenderer({ antialias: smooth, powerPreference: "high-performance" });
    /* The save is not read yet. The level is this computer's own choice (save.js keeps those apart, a short text); a save
       from before that had it among the settings. */
    const level = () => { try { const d = localStorage.getItem("snowDay.device.v1"); return d ? JSON.parse(d).quality : /"quality":\s*"low"/.test(localStorage.getItem("snowDay.v1") || "") ? "low" : ""; } catch (e) { return ""; } };
    let smooth = level() !== "low", r = make(smooth);
    if (smooth) try {
      const gl = r.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
      if (x && SOFT_GL.test(String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)))) { r.dispose(); r.forceContextLoss(); smooth = false; r = make(false); }
    } catch (e) { /* a browser that will not say: smoothing stays */ }
    E.smooth = smooth;
    return r;
  })();
  renderer.setSize(window.innerWidth, window.innerHeight);
  U.$("stage").appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);
  E.renderer = renderer; E.scene = scene; E.camera = camera; E.UP = new THREE.Vector3(0, 1, 0);

  /* Quality: "auto" starts at pixel ratio 1 and steps down if frames are slow. "low" (Fastest) is for the slowest
     Chromebooks: plain Lambert materials, no sparkle, fewer snowflakes. "auto" and "high" get the soft look (E.fx).
     "ultra" is for strong PCs only (see "Ultra" below): real sun shadows, bloom, 4x MSAA, sharper pixels, more snow.
     "auto" climbs into it by itself on a strong graphics card and leaves it at the first lasting dip (E.ultra says if it is on). */
  const Q = { auto: { pr: 1.15, snow: 650, fx: true }, low: { pr: 0.8, snow: 220, fx: false }, high: { pr: 1.5, snow: 950, fx: true, shadows: true }, ultra: { pr: 2, snow: 1700, fx: true, ultra: true, shadows: true } };
  let pr = 1, shOn = false, shRes = 2048;
  E.fx = true; E.quality = "auto"; E.ultra = false; E.shadows = false;
  /* E.lite: true on the Fastest level, and on "auto" once it had to give up the soft look. A scene built while it is on
     takes the light cut of what it has two cuts of (the shared trees, hub.js). Nothing changes in a scene already on show. */
  E.lite = false;
  const reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  E.reduceMotion = reduceMotion;
  function setFx(on) { if (E.fx !== on) { E.fx = on; fxMats.forEach((m) => { m.needsUpdate = true; }); applyEnv(); } extras(on); E.lite = !on; }
  /* Extras of the soft look (off on the plain tier): sun glow, ground wisps, screen vignette. */
  function extras(on) { sunGlow.visible = on; wisps.visible = on && !reduceMotion && uSnowBack.value > 1e3; vignette.style.display = on ? "block" : "none"; snowU.uFx.value = on ? 1 : 0; }
  E.applyQuality = function (name) {
    const q = Q[name] || Q.auto; E.quality = Q[name] ? name : "auto";
    ultraMode(false); ultraRuns = ultraSlow = 0;
    pr = basePr = Math.min(window.devicePixelRatio || 1, q.pr); slowRuns = fastRuns = 0; climbedAt = -1e9; climbHold = 0; bounces = 0;
    renderer.setPixelRatio(pr); resize();
    updateSnowRange();
    setFx(q.fx);
    if (q.ultra) ultraMode(true);
    else setShadows(!!q.shadows, false);
  };
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    if (E.ultra) sizePost();
    uSnowPx.value = E.ultra ? ultraPr() : pr;
    uSnowScale.value = window.innerHeight * (E.ultra ? ultraPr() : pr) / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
  window.addEventListener("resize", resize);

  /* ---------- Sky, fog, light: a cozy winter morning (warm low sun, cool blue shade) ---------- */
  E.SKY_TOP = 0x4f9be6; E.SKY_LOW = 0xe4effb;
  const uTime = { value: 0 }, uSnowScale = { value: 1000 };
  const uSnowPx = { value: 1 }, uSnowBack = { value: 1e4 };   // drawing pixels per CSS pixel; flakes only fall behind this world z (roofed sets)
  E.uTime = uTime; E.uPointScale = uSnowScale;
  E.SUN_DIR = new THREE.Vector3(-0.56, 0.36, -0.75).normalize();   // where the sun disc sits in the sky
  const sceneTex = new Set();   // canvas textures made since the last scene change (see E.canvasTex)
  /* Clouds are painted once on a canvas and scrolled sideways: one texture read per sky pixel. */
  const cloudTex = E_canvas(1024, 256, (g, w, h) => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const puff = (x, y, r, col, sy) => {
      for (const dx of [0, -w, w]) {
        g.save();
        g.translate(x + dx, y);
        if (sy && sy !== 1) g.scale(1, sy);
        const gr = g.createRadialGradient(0, 0, r * 0.28, 0, 0, r);
        gr.addColorStop(0, col + "1)"); gr.addColorStop(0.68, col + ".82)"); gr.addColorStop(1, col + "0)");
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
        g.restore();
      }
    };
    // high-altitude subtle winter wisps
    g.globalAlpha = 0.28;
    for (let i = 0; i < 12; i++) {
      const wx = rnd() * w, wy = h * (0.22 + rnd() * 0.42), wr = 24 + rnd() * 34;
      puff(wx, wy, wr, "rgba(226,236,252,", 0.34);
    }
    g.globalAlpha = 1;
    // multi-layered painterly billowing winter clouds
    for (let i = 0; i < 9; i++) {
      const cx = (i + 0.15 + rnd() * 0.7) * w / 9, cy = h * (0.34 + rnd() * 0.44), sz = 11 + rnd() * 11, n = 4 + Math.floor(rnd() * 3), ps = [];
      for (let j = 0; j < n; j++) { const t = n > 1 ? j / (n - 1) - 0.5 : 0; ps.push([cx + t * sz * n * 0.78, cy - (0.28 - t * t) * sz * 1.45 * (0.65 + rnd() * 0.7), sz * (0.72 + rnd() * 0.5)]); }
      g.globalAlpha = 0.85; ps.forEach(([x, y, r]) => puff(x + r * 0.08, y + r * 0.36, r * 1.04, "rgba(162,180,218,", 0.88));   // slate-periwinkle/lavender-blue underside
      g.globalAlpha = 0.78; ps.forEach(([x, y, r]) => puff(x, y + r * 0.14, r * 0.96, "rgba(214,226,246,", 0.94));               // soft mid body
      g.globalAlpha = 0.96; ps.forEach(([x, y, r]) => puff(x - r * 0.04, y, r * 0.92, "rgba(255,255,255,", 1));                  // billowing white core
      g.globalAlpha = 0.62; ps.forEach(([x, y, r]) => puff(x - r * 0.18, y - r * 0.34, r * 0.62, "rgba(255,244,214,", 0.92));   // warm sunlit cream-gold tops
      g.globalAlpha = 1;
    }
    // soft vertical feathering
    g.globalCompositeOperation = "destination-in"; const fd = g.createLinearGradient(0, 0, 0, h); fd.addColorStop(0, "rgba(0,0,0,0)"); fd.addColorStop(0.12, "rgba(0,0,0,1)"); fd.addColorStop(0.86, "rgba(0,0,0,1)"); fd.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = fd; g.fillRect(0, 0, w, h);
  });
  cloudTex.wrapS = THREE.RepeatWrapping; cloudTex.minFilter = THREE.LinearFilter; cloudTex.generateMipmaps = false; cloudTex.flipY = false;
  E.nightFactor = { value: 0 };
  const skyU = { top: { value: new THREE.Color(E.SKY_TOP) }, mid: { value: new THREE.Color(0xa9d4f7) }, low: { value: new THREE.Color(E.SKY_LOW) }, sunDir: { value: E.SUN_DIR }, clouds: { value: cloudTex }, shift: { value: 0 }, night: E.nightFactor, time: uTime };
  /* F-14: where there is no graphics card the sky was a sixth of a town frame. The same picture is computed more cheaply for
     the plain look: the powers of the sun's angle by multiplying (SKY_MUL), and the stars compiled in only after dark
     (SKY_STARS: a branch not taken still costs there). The levels with the soft look keep the shader exactly as it was. */
  const skyMat = (defines) => new THREE.ShaderMaterial({
    /* The sky is drawn after everything solid, pushed to the far end of the depth range (.xyww), so its long shader runs
       only for the dots that nothing lies over. Before G-56 it ran for the whole screen first, in every scene, the roofed ones too.
       Whatever is solid and stands against the sky must write depth, or the sky paints over it (see-through things are
       drawn later anyway). */
    defines, uniforms: skyU, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: true,
    vertexShader: "varying vec3 vD; varying vec2 vU; void main(){ vD = position; vU = uv; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }",
    fragmentShader: [
      "uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; uniform sampler2D clouds; uniform float shift; uniform float night; uniform float time;",
      "varying vec3 vD; varying vec2 vU;",
      "float sdStarH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }",
      "void main(){",
      "  vec3 d = normalize(vD); float h = d.y;",
      "  vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h)); c = mix(c, top, smoothstep(0.14, 0.72, h));",
      "  float s = max(dot(d, sunDir), 0.0); float dayFade = max(0.0, 1.0 - night * 1.1);",
      "#ifdef SKY_MUL",
      "  float s3 = s * s * s; float s6 = s3 * s3; float s10 = s6 * s3 * s; float s40 = s10 * s10; s40 *= s40; float s400 = s40 * s40; s400 *= s400 * s40; s400 *= s400;",
      "  #define S6 s6",
      "  #define S7 (s6 * s)",
      "  #define S40 s40",
      "  #define S400 s400",
      "#else",
      "  #define S6 pow(s, 6.0)",
      "  #define S7 pow(s, 7.0)",
      "  #define S40 pow(s, 40.0)",
      "  #define S400 pow(s, 400.0)",
      "#endif",
      "  c += vec3(1.0, 0.8, 0.52) * (S6 * 0.13 + S40 * 0.3) * dayFade;",
      "  float horiz = 1.0 - smoothstep(-0.02, 0.34, h);",
      "  c += vec3(1.0, 0.72, 0.46) * (s * s * s * (0.2 * dayFade) * horiz);",
      "  float cv = (vU.y - 0.515) / 0.17;",
      "  vec4 cl = texture2D(clouds, vec2(vU.x * 3.0 + shift, 1.0 - cv)) * step(0.0, cv) * step(cv, 1.0);",
      "  vec3 clCol = cl.rgb * mix(vec3(1.0), vec3(0.36, 0.44, 0.72), night * 0.85);",
      "  c = mix(c, clCol, cl.a * 0.92);",
      "#ifdef SKY_STARS",
      "  if (night > 0.2 && h > 0.08) {",
      "    vec2 sp = d.xz / (h + 0.45) * 96.0; vec2 si = floor(sp); vec2 sf = fract(sp) - 0.5;",
      "    float sh1 = sdStarH(si); float sh2 = sdStarH(si + 19.37);",
      "    vec2 soff = vec2(sh1, sh2) * 0.48 - 0.24;",
      "    float st = smoothstep(0.14, 0.012, length(sf - soff)) * step(0.83, sh1);",
      "    float tw = 0.65 + 0.35 * sin(time * (1.6 + sh2 * 3.2) + sh1 * 62.83);",
      "    vec2 sp2 = d.xz / (h + 0.45) * 52.0; vec2 si2 = floor(sp2); vec2 sf2 = fract(sp2) - 0.5;",
      "    float sh3 = sdStarH(si2 + 71.13); float sh4 = sdStarH(si2 + 37.91);",
      "    float st2 = smoothstep(0.11, 0.015, length(sf2 - (vec2(sh3, sh4) * 0.42 - 0.21))) * step(0.935, sh3);",
      "    float smask = smoothstep(0.2, 0.55, night) * smoothstep(0.08, 0.34, h) * (1.0 - cl.a * 0.90) * (1.0 - S7 * 0.75);",
      "    vec3 scol = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 0.92, 0.78), sh2);",
      "    c += scol * (st * tw * (0.72 + 0.52 * sh2) + st2 * 1.15) * smask;",
      "  }",
      "#endif",
      "  c += (vec3(1.0, 0.95, 0.8) * smoothstep(0.9984, 0.9992, s) + vec3(1.0, 0.9, 0.7) * S400 * 0.6) * max(0.0, 1.0 - night * 1.15);",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"].join("\n")
  });
  const skyFull = skyMat({ SKY_STARS: 1 }), skyDay = skyMat({ SKY_MUL: 1 }), skyDark = skyMat({ SKY_MUL: 1, SKY_STARS: 1 });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), skyFull);
  sky.renderOrder = 99; sky.frustumCulled = false; scene.add(sky);
  E.sky = sky;
  const auroraU = { uTime, uAlpha: { value: 0 } };
  const aurora = new THREE.Mesh(
    new THREE.SphereGeometry(285, 56, 18, 0, Math.PI * 2, Math.PI * 0.08, Math.PI * 0.44),
    new THREE.ShaderMaterial({
      uniforms: auroraU, side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "uniform float uTime; uniform float uAlpha;",
        "varying vec3 vP;",
        "void main(){",
        "  float h = clamp((vP.y + 0.04) / 0.96, 0.0, 1.0);",
        "  float phi = atan(vP.x, -vP.z);",
        "  float edgeFade = smoothstep(0.08, 0.16, h) * smoothstep(0.92, 0.48, h);",
        "  float diag1 = vP.x * 0.11 - vP.z * 0.04;",
        "  float w1 = sin(phi * 3.0 + uTime * 0.16 + sin(phi * 2.0 - uTime * 0.11) * 1.15);",
        "  float f1 = cos(phi * 6.0 - uTime * 0.13 + w1 * 0.65);",
        "  float b1y = 0.145 + diag1 * 0.22 + 0.030 * w1 + 0.012 * f1;",
        "  float d1 = h - b1y;",
        "  float body1 = smoothstep(-0.015, 0.022, d1) * exp(-max(0.0, d1) * 4.5);",
        "  float rim1 = smoothstep(-0.012, 0.018, d1) * exp(-max(0.0, d1) * 16.0);",
        "  float rayA1 = pow(0.5 + 0.5 * sin(phi * 38.0 + w1 * 2.2 + uTime * 0.46), 2.3);",
        "  float rayB1 = pow(0.5 + 0.5 * cos(phi * 78.0 - f1 * 1.8 - uTime * 0.70), 2.1);",
        "  float rays1 = 0.26 + 0.56 * rayA1 + 0.44 * rayA1 * rayB1 + 0.20 * rayB1;",
        "  float c1 = (body1 * rays1 + rim1 * (0.50 + 0.50 * rayA1)) * edgeFade;",
        "  float diag2 = -vP.x * 0.09 - vP.z * 0.04;",
        "  float w2 = cos(phi * 4.0 - uTime * 0.14 + sin(phi * 3.0 + uTime * 0.09) * 1.05);",
        "  float f2 = sin(phi * 7.0 + uTime * 0.17 - w2 * 0.55);",
        "  float b2y = 0.215 + diag2 * 0.22 + 0.032 * w2 - 0.010 * f2;",
        "  float d2 = h - b2y;",
        "  float body2 = smoothstep(-0.016, 0.024, d2) * exp(-max(0.0, d2) * 4.0);",
        "  float rim2 = smoothstep(-0.012, 0.018, d2) * exp(-max(0.0, d2) * 18.0);",
        "  float rayA2 = pow(0.5 + 0.5 * sin(phi * 44.0 - w2 * 2.0 - uTime * 0.38), 2.2);",
        "  float rayB2 = pow(0.5 + 0.5 * cos(phi * 90.0 + f2 * 1.6 + uTime * 0.60), 2.0);",
        "  float rays2 = 0.24 + 0.58 * rayA2 + 0.42 * rayA2 * rayB2 + 0.18 * rayB2;",
        "  float c2 = (body2 * rays2 + rim2 * (0.48 + 0.52 * rayA2)) * edgeFade;",
        "  float az = 0.76 + 0.24 * smoothstep(0.65, -0.55, vP.z);",
        "  vec3 colEm = vec3(0.243, 1.0, 0.706);",
        "  vec3 colCy = vec3(0.306, 0.902, 1.0);",
        "  vec3 colVi = vec3(0.710, 0.431, 1.0);",
        "  vec3 col1 = mix(colEm, colCy, smoothstep(0.01, 0.085, d1));",
        "  col1 = mix(col1, colVi, smoothstep(0.08, 0.22, d1));",
        "  vec3 col2 = mix(colCy, colVi, smoothstep(0.015, 0.16, d2));",
        "  float lum = clamp((c1 * 0.85 + c2 * 0.62) * az * uAlpha, 0.0, 0.68);",
        "  if (lum < 0.004) discard;",
        "  vec3 col = (col1 * c1 * 0.85 + col2 * (c2 * 0.62)) / max(c1 * 0.85 + c2 * 0.62, 0.001);",
        "  gl_FragColor = vec4(col, lum);",
        "}"].join("\n")
    })
  );
  aurora.renderOrder = -1; aurora.frustumCulled = false; aurora.visible = false; scene.add(aurora);
  E.aurora = aurora;
  E.indoor = false;
  /* Fog: a light sky-blue haze that starts far out, so the sky and the mountains show over roofs and slopes. The values
     come from the environment preset (E.env, below). */
  const FOG = [0xd2e5f9, 50, 190], fog = new THREE.Fog(FOG[0], FOG[1], FOG[2]);
  const fogSceneOverride = { color: false, near: false, far: false };
  scene.fog = fog;
  /** Change the fog for a game: color (hex or null to keep), near, far (null keeps). Games may also set E.scene.fog directly. */
  E.setFog = function (color, near, far) {
    if (scene.fog !== fog) scene.fog = fog;
    if (color != null) { fog.color.set(color); fogSceneOverride.color = true; }
    if (near != null) { fog.near = near; fogSceneOverride.near = true; }
    if (far != null) { fog.far = far; fogSceneOverride.far = true; }
    return fog;
  };
  /** Back to the current environment's haze (see E.env). */
  E.resetFog = function () {
    scene.fog = fog;
    fogSceneOverride.color = fogSceneOverride.near = fogSceneOverride.far = false;
    applyWeatherFog();
    return fog;
  };
  const hemi = new THREE.HemisphereLight(0xdcebff, 0x89a3d2, 0.66); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4b5, 0.62); sun.position.set(-7, 11, 8); scene.add(sun);
  E.hemi = hemi; E.sun = sun;

  /* ---------- Environment presets: ONE look for the title, the town and every game ----------
     A preset holds the sky gradient, the sun, the fog, both lights, the snow shade tint and the fake-shadow tint.
     E.clearWorld() applies "day", so every scene starts with the same sunny winter look; a scene that wants something
     else calls E.env(...) after E.clearWorld().
       skyTop / skyMid / skyLow  sky gradient (zenith, middle, horizon)
       sunDir [x, y, z]          where the sun disc sits in the sky
       fog, fogNear, fogFar      haze color and distances (keep fog close to skyLow so far ground melts into the horizon)
       hemiSky, hemiGround, hemi sky light: color from above, color from below, strength
       sunColor, sun, sunPos     sun light: color, strength, position [x, y, z]
       snowShade                 the color shaded snow is lifted toward (soft tier)
       shadow                    tint of the fake ground shadows (S.shadows, S.forest, blob shadows)
       glow                      sun glow strength (soft tier)
       nightFactor               0 = morning/midday, 0.35 = afternoon, 1 = twilight (for glowing lamps/windows)
       plain {..}                overrides for the plain-Lambert tier ("Fastest"), preserving warm-vs-cool contrast */
  const dayPreset = { skyTop: 0x4b97e4, skyMid: 0xa4d0f6, skyLow: 0xd8eafb, sunDir: [-0.56, 0.36, -0.75], fog: 0xcbe2fa, fogNear: 52, fogFar: 195,
    hemiSky: 0xd6e8ff, hemiGround: 0x6f8ec8, hemi: 0.56, sunColor: 0xffe4b2, sun: 0.72, sunPos: [-7, 11, 8],
    snowShade: 0xa2bfe6, shadow: 0x6884bc, glow: 0.55, nightFactor: 0,
    plain: { hemiSky: 0xe2effe, hemiGround: 0x7695cc, hemi: 0.62, sunColor: 0xffddab, sun: 0.76 } };
  /* Twilight is moonlight: a cool key light, so snow reads blue (about #5F7FC4 lit, #2E3F7A shaded). All warmth comes from
     windows, lamps and fires; an orange key turned the snow brown. */
  const twilightPreset = { skyTop: 0x081030, skyMid: 0x1b2c62, skyLow: 0x26397a, sunDir: [-0.67, 0.13, -0.73], fog: 0x22336e, fogNear: 38, fogFar: 170,
    hemiSky: 0x7a9cf4, hemiGround: 0x2c3c78, hemi: 0.54, sunColor: 0xa4bcf8, sun: 0.29, sunPos: [-11, 5.2, 6.5],
    snowShade: 0x3f57a0, shadow: 0x4a5fa8, glow: 0, nightFactor: 1,
    plain: { hemiSky: 0x7c98e6, hemiGround: 0x33458a, hemi: 0.54, sunColor: 0xa9bdf2, sun: 0.30 } };
  const clonePreset = (p) => Object.assign({}, p, { sunDir: p.sunDir.slice(), sunPos: p.sunPos.slice(), plain: p.plain ? Object.assign({}, p.plain) : undefined });
  const ENVS = {
    morning: Object.assign(clonePreset(dayPreset), { hemiSky: 0xd8e6ff, sunColor: 0xffead0 }),
    day: clonePreset(dayPreset),
    midday: { skyTop: 0x398ae2, skyMid: 0x99cef9, skyLow: 0xdeeffe, sunDir: [-0.36, 0.58, -0.73], fog: 0xd2e7fc, fogNear: 56, fogFar: 205,
      hemiSky: 0xdcecff, hemiGround: 0x7494ce, hemi: 0.54, sunColor: 0xfff5e6, sun: 0.86, sunPos: [-4.5, 15, 7.5],
      snowShade: 0xa8c5eb, shadow: 0x6884bc, glow: 0.45, nightFactor: 0,
      plain: { hemiSky: 0xe8f3ff, hemiGround: 0x7b9ad2, hemi: 0.57, sunColor: 0xffedd0, sun: 0.58 } },
    afternoon: { skyTop: 0x3d72c8, skyMid: 0xf1bd9c, skyLow: 0xffe0c0, sunDir: [-0.63, 0.22, -0.74], fog: 0xf0d9ce, fogNear: 48, fogFar: 180,
      hemiSky: 0xd2deff, hemiGround: 0x7f93d6, hemi: 0.62, sunColor: 0xffd8a8, sun: 0.66, sunPos: [-9, 7.5, 7.5],
      snowShade: 0xaec2ee, shadow: 0x6c7ab8, glow: 0.72, nightFactor: 0.35,
      plain: { hemiSky: 0xe2e4fc, hemiGround: 0x8792ce, hemi: 0.68, sunColor: 0xffc378, sun: 0.74 } },
    twilight: clonePreset(twilightPreset),
    dusk: clonePreset(twilightPreset)
  };
  E.ENVS = ENVS;
  /** Shared uniforms the preset drives: shaded-snow color (soft materials) and fake-shadow tint (SD.Scenery shadows). */
  /** Slides the snow relief and sparkle over the ground (world x, z), for a game that fakes travel by scrolling its ground
      texture under a still camera: add the distance moved each frame. E.clearWorld() sets it back to 0, 0. */
  E.snowScroll = { value: new THREE.Vector2() };
  E.snowShade = { value: new THREE.Color(ENVS.day.snowShade) }; E.shadowTint = { value: new THREE.Color(ENVS.day.shadow) };
  /** Ultra: what a real sun shadow multiplies the lit color with (the shadow tint, lightened). */
  E.shadowCol = { value: new THREE.Color(0xffffff) };
  const weather = { mode: "normal", strength: 0, squall: 0, density: 1 };
  E.weather = weather;
  E.uSquall = { value: 0 };
  let wMode = "normal", wTargetSquall = 0, wTargetDensity = 1, curSquall = 0, curDensity = 1;
  let snowPhase = 0, wispPhase = 0;
  const windPhase = new THREE.Vector2();
  function applyWeatherFog() {
    if (scene.fog !== fog) return;
    const sq = curSquall;
    if (!fogSceneOverride.color) fog.color.set(FOG[0]).multiplyScalar(1 - 0.14 * sq);   // a flurry is grey air: at full brightness far trees turned into white cut-outs
    if (!fogSceneOverride.near) fog.near = sq > 0 ? U.lerp(FOG[1], Math.min(FOG[1], 14), sq) : FOG[1];
    if (!fogSceneOverride.far) fog.far = sq > 0 ? U.lerp(FOG[2], Math.min(FOG[2], 78), sq) : FOG[2];
  }
  const TOD_STAGES = ["morning", "midday", "afternoon", "twilight"];
  const TOD_POS = { morning: 0, day: 0, midday: 0.25, afternoon: 0.5, twilight: 0.75, dusk: 0.75 };
  const todC0 = new THREE.Color(), todC1 = new THREE.Color();
  const plainCur = Object.assign({}, ENVS.day.plain);
  let todOn = false, todT = 0, envOverrides = {}, hasEnvOverrides = false;
  let envName = "day", envCur = clonePreset(ENVS.day);
  const sdSunDirU = { value: new THREE.Vector3(-7, 11, 8).normalize() };
  function applyEnv() {
    const v = E.fx || !envCur.plain ? envCur : Object.assign({}, envCur, envCur.plain);
    skyU.top.value.set(v.skyTop); skyU.mid.value.set(v.skyMid); skyU.low.value.set(v.skyLow); E.SKY_TOP = v.skyTop; E.SKY_LOW = v.skyLow;
    E.SUN_DIR.set(v.sunDir[0], v.sunDir[1], v.sunDir[2]).normalize();
    FOG[0] = v.fog; FOG[1] = v.fogNear; FOG[2] = v.fogFar; applyWeatherFog();
    hemi.color.set(v.hemiSky); hemi.groundColor.set(v.hemiGround); hemi.intensity = v.hemi;
    sun.color.set(v.sunColor); sun.intensity = v.sun; sun.position.set(v.sunPos[0], v.sunPos[1], v.sunPos[2]);
    sdSunDirU.value.copy(sun.position).normalize();
    E.snowShade.value.set(v.snowShade); E.shadowTint.value.set(v.shadow);
    E.shadowCol.value.set(0xffffff).lerp(E.shadowTint.value, 0.46);
    const nf = v.nightFactor != null ? v.nightFactor : 0;
    E.nightFactor.value = nf;
    if (blobMat) blobMat.color.copy(E.shadowTint.value).multiplyScalar(0.54);
    if (E.sunGlow) {
      const nfGlow = Math.max(0, 1 - Math.max(0, nf - 0.35) / 0.65) * (1 - 0.5 * Math.min(nf, 0.35));
      E.sunGlow.material.opacity = v.glow * (1 - 0.55 * curSquall) * nfGlow;
      E.sunGlow.material.color.setHex(0xffffff).lerp(todC0.setHex(0xff9a64), nf * 0.65);
    }
  }
  function applyTimeOfDay(t01) {
    const t = ((t01 % 1) + 1) % 1 || 0;
    const f = t * 4, i0 = Math.floor(f) % 4, i1 = (i0 + 1) % 4, a = f - Math.floor(f);
    const p0 = ENVS[TOD_STAGES[i0]], p1 = ENVS[TOD_STAGES[i1]];
    envName = TOD_STAGES[Math.round(f) % 4];
    const lc = (k) => todC0.set(p0[k]).lerp(todC1.set(p1[k]), a).getHex();
    envCur.skyTop = lc("skyTop"); envCur.skyMid = lc("skyMid"); envCur.skyLow = lc("skyLow");
    envCur.fog = lc("fog"); envCur.fogNear = U.lerp(p0.fogNear, p1.fogNear, a); envCur.fogFar = U.lerp(p0.fogFar, p1.fogFar, a);
    envCur.hemiSky = lc("hemiSky"); envCur.hemiGround = lc("hemiGround"); envCur.hemi = U.lerp(p0.hemi, p1.hemi, a);
    envCur.sunColor = lc("sunColor"); envCur.sun = U.lerp(p0.sun, p1.sun, a);
    envCur.snowShade = lc("snowShade"); envCur.shadow = lc("shadow");
    envCur.glow = U.lerp(p0.glow, p1.glow, a);
    envCur.nightFactor = U.lerp(p0.nightFactor, p1.nightFactor, a);
    for (let i = 0; i < 3; i++) {
      envCur.sunDir[i] = U.lerp(p0.sunDir[i], p1.sunDir[i], a);
      envCur.sunPos[i] = U.lerp(p0.sunPos[i], p1.sunPos[i], a);
    }
    const dl = Math.hypot(envCur.sunDir[0], envCur.sunDir[1], envCur.sunDir[2]) || 1;
    envCur.sunDir[0] /= dl; envCur.sunDir[1] /= dl; envCur.sunDir[2] /= dl;
    const q0 = p0.plain || p0, q1 = p1.plain || p1;
    plainCur.hemiSky = todC0.set(q0.hemiSky).lerp(todC1.set(q1.hemiSky), a).getHex();
    plainCur.hemiGround = todC0.set(q0.hemiGround).lerp(todC1.set(q1.hemiGround), a).getHex();
    plainCur.hemi = U.lerp(q0.hemi, q1.hemi, a);
    plainCur.sunColor = todC0.set(q0.sunColor).lerp(todC1.set(q1.sunColor), a).getHex();
    plainCur.sun = U.lerp(q0.sun, q1.sun, a);
    envCur.plain = plainCur;
    if (hasEnvOverrides) Object.assign(envCur, envOverrides);
    applyEnv();
  }
  /** The shared look. E.env() returns the current values (a copy, with .name). E.env("day") applies a preset ("day" is
      the default; "morning", "midday", "afternoon", "twilight", "dusk" also exist). E.env("day", { fogFar: 300 }) applies
      a preset with some values changed; E.env({ fogFar: 300 }) changes values of the current one. E.clearWorld() puts "day"
      back, so a scene never has to restore anything. Unknown preset names fall back to "day". */
  E.env = function (name, overrides) {
    if (name && typeof name === "object") { overrides = name; name = null; }
    if (name || overrides) {
      if (name) {
        todOn = false;
        envName = ENVS[name] ? name : "day";
        todT = TOD_POS[envName] || 0;
        envOverrides = overrides ? Object.assign({}, overrides) : {};
        hasEnvOverrides = !!overrides;
        fogSceneOverride.color = fogSceneOverride.near = fogSceneOverride.far = false;
        envCur = clonePreset(ENVS[envName]);
        if (overrides) Object.assign(envCur, overrides);
      } else {
        Object.assign(envOverrides, overrides);
        hasEnvOverrides = true;
        if (overrides.fog != null) fogSceneOverride.color = false;
        if (overrides.fogNear != null) fogSceneOverride.near = false;
        if (overrides.fogFar != null) fogSceneOverride.far = false;
        Object.assign(envCur, overrides);
      }
      applyEnv();
    }
    const out = Object.assign({ name: envName }, envCur); out.sunDir = out.sunDir.slice(); out.sunPos = out.sunPos.slice();
    if (out.plain) out.plain = Object.assign({}, out.plain);
    return out;
  };
  /* The world clock lives outside the scene, so E.clearWorld() cannot send the town back to morning. main.js swaps in
     the player's saved clock at sign-in (SD.save.clockOf) and ticks it in every mode; the town reads it.
     Morning at sign-in, twilight after 15 minutes of play, then it stays evening. */
  const SKY_TWILIGHT = 0.75, SKY_SECS_TO_TWILIGHT = 900;
  E.worldClock = { sky: 0, play: 0, townT: 0, flurryAt: 0, flurries: 0, santaAt: 0 };
  /** Count dt seconds of play on the world clock and move its sky towards twilight. */
  E.tickWorldClock = function (dt) {
    const c = E.worldClock; c.play += dt;
    if (c.sky < SKY_TWILIGHT) c.sky = Math.min(SKY_TWILIGHT, c.sky + dt * SKY_TWILIGHT / SKY_SECS_TO_TWILIGHT);
  };
  /** On: this scene's sky follows the world clock (Morning -> Midday -> Afternoon -> Twilight). Off: it holds still. */
  E.cycleTimeOfDay = function (on) {
    if (on === undefined) return todOn;
    todOn = !!on;
    if (todOn) { todT = E.worldClock.sky; applyTimeOfDay(todT); }
    return todOn;
  };
  /** Jump to a normalized time of day (0 = morning, 0.25 = midday, 0.5 = afternoon, 0.75 = twilight). Moves the world
      clock too when the scene follows it; otherwise (the lodge's own evening light) only the look changes. */
  E.setTimeOfDay = function (t01) {
    todT = ((+t01 % 1) + 1) % 1 || 0;
    if (todOn) E.worldClock.sky = todT;
    applyTimeOfDay(todT);
  };
  /** Current normalized time of day in [0, 1). */
  E.getTimeOfDay = function () { return todT; };

  /* ---------- Materials (cached: share them, never dispose them) ---------- */
  const cache = {}, fxMats = new Set();
  const SNOWY = { 0xf4f9ff: 1, 0xdde9f7: 1 };
  /* The soft look: MeshLambertMaterial (per-vertex light, the cheapest lit material) patched with
     wrap lighting (soft shadow edge), a cool sky rim on silhouettes, and optional sparkle for snow.
     All extra light math runs per vertex; only sparkle adds a few fragment instructions. */
  const VTX = [
    "#ifdef SD_SPARKLE",
    "  sdSunLit = 1.0;",
    "#endif",
    "#include <lights_lambert_vertex>",
    "#if NUM_DIR_LIGHTS > 0",
    "{ vec3 sdL = directionalLights[0].direction; vec3 sdC = directionalLights[0].color * PI;",
    "  #ifdef SD_SHADOW",   // real shadows land only on faces turned toward the sun in the sky; faces turned away keep the soft look
    "  sdSF = smoothstep(0.1, 0.42, dot(geometry.normal, normalize((viewMatrix * vec4(sdSun, 0.0)).xyz)));",
    "  #endif",
    "  float sdN = dot(geometry.normal, sdL);",
    "  #ifdef SD_SPARKLE",
    "  sdSunLit = smoothstep(-0.15, 0.55, sdN);",
    "  #endif",
    "  float sdW = saturate((sdN + 0.45) / 1.45); sdW = sdW * sdW * (3.0 - 2.0 * sdW);",
    "  vLightFront += (sdW - saturate(sdN)) * sdC;",
    "  float sdF = 1.0 - saturate(abs(dot(geometry.normal, geometry.viewDir)));",
    "  vec3 sdR = SD_RIMC * (SD_RIM * pow(sdF, 2.6) * saturate(1.7 + mvPosition.z * 0.035) * (0.45 + 0.55 * saturate(sdN * 0.5 + 0.5)) * PI);",
    "  float sdV = dot(geometry.normal, geometry.viewDir);",
    "  vLightFront += sdR + vec3(1.0, 0.96, 0.9) * (SD_FILL * saturate(sdV) * PI);",
    "  #ifdef SD_SKIN",
    /* skin: the cool sky light is mostly desaturated (blue light on skin reads as mud), the ground bounce is warm,
       and a soft key light rides with the camera (fixed in view space), so a face reads bright from any angle. */
    "  vLightFront -= 0.4 * sdW * sdC;",   // less of the sun's one-sided modeling, more of the even camera key
    "  vec3 sdUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);",
    "  vIndirectFront = mix(vIndirectFront, vec3(dot(vIndirectFront, vec3(0.3, 0.59, 0.11))), 0.65);",
    "  vLightFront += vec3(1.0, 0.914, 0.839) * (0.32 * saturate(0.55 - 0.55 * dot(geometry.normal, sdUp)) * PI);",
    "  float sdKw = saturate((dot(geometry.normal, normalize(vec3(-0.12, 0.4, 0.91))) + 0.5) / 1.5);",
    "  vLightFront += vec3(1.0, 0.97, 0.92) * (sdKey * sdKw * PI);",
    "  { vec3 sdT = (vLightFront + vIndirectFront) / PI; vLightFront = sdTone(sdT, 1.0, 0.95, 0.98, vec3(0.0)) * PI; vIndirectFront = vec3(0.0); }",
    "  #else",
    "  #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )",
    "  float sdS = smoothstep(0.8, 0.95, min(vColor.r, min(vColor.g, vColor.b)));",
    "  #else",
    "  float sdS = SD_SNOW;",
    "  #endif",
    /* snow: a soft shoulder on bright light (no blown-out white) and cool, light shadows (E.snowShade) instead of grey */
    "  { vec3 sdT = (vLightFront + vIndirectFront) / PI; vLightFront = sdTone(sdT, sdS, 0.88, 0.98, sdShade) * PI; vIndirectFront = vec3(0.0); }",
    "  #endif",
    "  #ifdef DOUBLE_SIDED",
    "  float sdB = saturate((0.45 - sdN) / 1.45); sdB = sdB * sdB * (3.0 - 2.0 * sdB);",
    "  vLightBack += (sdB - saturate(-sdN)) * sdC + sdR + vec3(1.0, 0.96, 0.9) * (SD_FILL * saturate(-sdV) * PI);",
    "  #endif",
    "}",
    "#endif",
    "#ifdef SD_SPARKLE",
    "  #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )",
    "  sdSnowM = smoothstep(0.82, 0.94, min(vColor.r, min(vColor.g, vColor.b)));",
    "  #else",
    "  sdSnowM = SD_SNOW > 0.5 ? 1.0 : 0.0;",
    "  #endif",
    "#endif",
    "#ifdef SD_WPOS",
    "  vec4 sdWp = vec4(transformed, 1.0);",
    "  #ifdef USE_INSTANCING",
    "  sdWp = instanceMatrix * sdWp;",
    "  #endif",
    "  sdWPos = (modelMatrix * sdWp).xyz;",
    "  vec3 sdWn = objectNormal;",
    "  #ifdef USE_INSTANCING",
    "  mat3 sdIm = mat3(instanceMatrix);",
    "  sdWn /= max(vec3(1e-5), vec3(dot(sdIm[0], sdIm[0]), dot(sdIm[1], sdIm[1]), dot(sdIm[2], sdIm[2])));",
    "  sdWn = sdIm * sdWn;",
    "  #endif",
    "  mat3 sdMm = mat3(modelMatrix);",
    "  sdWn /= max(vec3(1e-5), vec3(dot(sdMm[0], sdMm[0]), dot(sdMm[1], sdMm[1]), dot(sdMm[2], sdMm[2])));",
    "  sdWNorm = normalize(sdMm * sdWn);",
    "#endif"].join("\n");
  /* Soft shoulder on the lit color: bright snow, stone and wood ease off instead of clipping to flat white. Hue is kept. */
  const SHOULDER = "{ float sdPk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight /= 1.0 + max(0.0, sdPk - 0.87) * 0.7; }";
  const FRAG = [
    "#ifdef SD_WPOS",
    "{ float sdDist = length(cameraPosition - sdWPos); vec2 sdG = sdWPos.xz + sdScroll;",
    "  vec3 sdN = normalize(sdWNorm);",
    "  #ifdef DOUBLE_SIDED",
    "  if (!gl_FrontFacing) sdN = -sdN;",
    "  #endif",
    "  vec3 sdV = normalize(cameraPosition - sdWPos);",
    "  vec3 sdL = normalize(sdSunDir);",
    "  vec3 sdHalf = normalize(sdL + sdV);",
    "  float sdNdotV = clamp(dot(sdN, sdV), 0.0, 1.0);",
    "  float sdNdotL = dot(sdN, sdL);",
    "  float sdNdotH = max(0.0, dot(sdN, sdHalf));",
    "  vec3 sdSkyC = mix(vec3(0.68, 0.85, 1.0), vec3(0.28, 0.42, 0.72), sdNight);",
    "  vec3 sdSunC = mix(vec3(1.0, 0.96, 0.86), vec3(0.66, 0.76, 1.0), sdNight);",
    "#ifdef SD_DETAIL",
    /* snow surface: broad dunes (R, one tile per 32 units) and fine wind ripples (G, fading with distance), plus crisp sunlit snow micro-sparkle. */
    "  float sdA = texture2D(sdSnowTex, sdG * 0.031).r - 0.5;",
    "  float sdB = (texture2D(sdSnowTex, sdG * 0.19).g - 0.5) * (1.0 - smoothstep(12.0, 46.0, sdDist));",
    "  outgoingLight *= 1.0 + max(sdA, 0.0) * 0.16 + min(sdA, 0.0) * vec3(0.28, 0.20, 0.12) + sdB * vec3(0.12, 0.09, 0.06);",
    "  float sdSnowMicro = smoothstep(0.05, 0.28, sdB) * max(0.0, sdNdotL) * (1.0 - smoothstep(10.0, 34.0, sdDist));",
    "  outgoingLight += sdSunC * (sdSnowMicro * 0.11 * (1.0 - sdNight * 0.5));",
    "#endif",
    "#if defined(SD_WOOD) || defined(SD_FABRIC) || defined(SD_STONE) || defined(SD_FOLIAGE)",
    "  vec3 sdAN = abs(sdN);",
    "  bool sdFlatY = sdAN.y > 0.58;",
    "  bool sdSideX = !sdFlatY && sdAN.x > sdAN.z;",
    "  vec2 sdTriUv = sdFlatY ? sdWPos.xz : (sdSideX ? sdWPos.zy : sdWPos.xy);",
    "  vec3 sdTanU = sdFlatY ? vec3(1.0, 0.0, 0.0) : (sdSideX ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));",
    "  vec3 sdTanV = sdFlatY ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);",
    "  vec3 sdMicroB = vec3(0.0, 0.0, 0.5);",
    "  float sdMicroR = 0.5;",
    "#ifdef SD_WOOD",
    "  vec3 sdWTx = texture2D(sdWoodTex, sdTriUv * vec2(0.55, 0.42)).rgb;",
    "  float sdWFade = 1.0 - smoothstep(14.0, 48.0, sdDist);",
    "  sdMicroB = vec3((sdWTx.rg - 0.5) * 0.42 * sdWFade, sdWTx.b);",
    "  sdN = normalize(sdN + (sdTanU * sdMicroB.x + sdTanV * sdMicroB.y));",
    "  sdHalf = normalize(sdL + sdV); sdNdotV = clamp(dot(sdN, sdV), 0.0, 1.0); sdNdotL = dot(sdN, sdL); sdNdotH = max(0.0, dot(sdN, sdHalf));",
    "  outgoingLight *= 1.0 + (sdWTx.b - 0.5) * 0.16 * sdWFade;",
    "  float sdWoodSpec = pow(sdNdotH, mix(14.0, 26.0, sdWTx.b)) * (0.25 + 0.75 * max(0.0, sdNdotL));",
    "  outgoingLight += vec3(1.0, 0.84, 0.60) * (sdWoodSpec * (0.14 + 0.12 * sdWTx.b));",
    "#endif",
    "#ifdef SD_FABRIC",
    "  vec3 sdFTx = texture2D(sdFabricTex, sdTriUv * 2.4).rgb;",
    "  float sdFFade = 1.0 - smoothstep(8.0, 28.0, sdDist);",
    "  sdN = normalize(sdN + (sdTanU * (sdFTx.r - 0.5) + sdTanV * (sdFTx.g - 0.5)) * (0.38 * sdFFade));",
    "  sdHalf = normalize(sdL + sdV); sdNdotV = clamp(dot(sdN, sdV), 0.0, 1.0); sdNdotL = dot(sdN, sdL); sdNdotH = max(0.0, dot(sdN, sdHalf));",
    "  outgoingLight *= 1.0 + (sdFTx.b - 0.5) * 0.09 * sdFFade;",
    "  float sdSheen = pow(1.0 - sdNdotV, 2.2) * (0.38 + 0.62 * clamp(sdNdotL * 0.5 + 0.5, 0.0, 1.0));",
    "  outgoingLight += mix(diffuseColor.rgb, sdSkyC, 0.48) * (sdSheen * (0.23 + 0.12 * sdFTx.b));",
    "#endif",
    "#ifdef SD_STONE",
    "  vec3 sdSTx = texture2D(sdStoneTex, sdTriUv * 0.48).rgb;",
    "  float sdSFade = 1.0 - smoothstep(14.0, 52.0, sdDist);",
    "  sdN = normalize(sdN + (sdTanU * (sdSTx.r - 0.5) + sdTanV * (sdSTx.g - 0.5)) * (0.48 * sdSFade));",
    "  sdHalf = normalize(sdL + sdV); sdNdotV = clamp(dot(sdN, sdV), 0.0, 1.0); sdNdotL = dot(sdN, sdL); sdNdotH = max(0.0, dot(sdN, sdHalf));",
    "  outgoingLight *= 1.0 + (sdSTx.b - 0.5) * 0.18 * sdSFade;",
    "  float sdMica = pow(sdNdotH, mix(18.0, 42.0, sdSTx.b)) * max(0.0, sdNdotL) * smoothstep(0.45, 0.88, sdSTx.b);",
    "  outgoingLight += mix(sdSunC, sdSkyC, 0.35) * (sdMica * 0.22);",
    "#endif",
    "#ifdef SD_FOLIAGE",
    "  vec3 sdFlTx = texture2D(sdFoliageTex, sdTriUv * 1.15).rgb;",
    "  float sdFlFade = 1.0 - smoothstep(14.0, 48.0, sdDist);",
    "  sdN = normalize(sdN + (sdTanU * (sdFlTx.r - 0.5) + sdTanV * (sdFlTx.g - 0.5)) * (0.45 * sdFlFade));",
    "  sdHalf = normalize(sdL + sdV); sdNdotV = clamp(dot(sdN, sdV), 0.0, 1.0); sdNdotL = dot(sdN, sdL); sdNdotH = max(0.0, dot(sdN, sdHalf));",
    "  outgoingLight *= 1.0 + (sdFlTx.b - 0.5) * 0.14 * sdFlFade;",
    "  float sdBack = smoothstep(-0.35, 0.75, dot(-sdL, sdV));",
    "  float sdFoliageRim = pow(1.0 - sdNdotV, 1.85) * (0.35 + 0.65 * sdBack);",
    "  outgoingLight += mix(vec3(0.16, 0.58, 0.34), vec3(0.28, 0.76, 0.44), sdFlTx.b) * (sdFoliageRim * (0.28 - 0.10 * sdNight));",
    "#endif",
    "#endif",
    "#ifdef SD_HAIR",
    "  vec3 sdHT = normalize(vec3(0.0, 1.0, 0.0) - sdN * sdN.y + vec3(0.0001, 0.0, 0.0001));",
    "  vec3 sdH1 = normalize(sdHalf + sdN * 0.16);",
    "  float sdTH = dot(sdHT, sdH1);",
    "  float sdAniso = pow(max(0.0, sqrt(max(0.0, 1.0 - sdTH * sdTH))), 22.0);",
    "  vec3 sdH2 = normalize(sdHalf - sdN * 0.12);",
    "  float sdTH2 = dot(sdHT, sdH2);",
    "  float sdAniso2 = pow(max(0.0, sqrt(max(0.0, 1.0 - sdTH2 * sdTH2))), 9.0);",
    "  float sdHVis = smoothstep(-0.2, 0.4, sdNdotL) * (0.3 + 0.7 * sdNdotV);",
    "  outgoingLight += mix(diffuseColor.rgb * 1.4 + vec3(0.25), sdSunC, 0.65) * (sdAniso * 0.42 + sdAniso2 * 0.14) * sdHVis;",
    "#endif",
    "#ifdef SD_SKIN",
    "  float sdTerm = smoothstep(-0.32, 0.28, sdNdotL) * (1.0 - smoothstep(0.08, 0.62, sdNdotL));",
    "  outgoingLight += vec3(1.0, 0.52, 0.38) * (sdTerm * 0.15 * (1.0 - sdNight * 0.45));",
    "  float sdSkinSpec = pow(sdNdotH, 34.0) * max(0.0, sdNdotL) * smoothstep(0.25, 0.85, sdNdotV);",
    "  outgoingLight += vec3(1.0, 0.92, 0.86) * (sdSkinSpec * 0.055);",
    "#endif",
    "#if defined(SD_ICE) || defined(SD_SPEC) || defined(SD_GLOSS)",
    "  vec3 sdRefl = reflect(-sdV, sdN);",
    "  vec3 sdSnowBnc = mix(vec3(0.76, 0.87, 0.98), vec3(0.15, 0.22, 0.42), sdNight);",
    "  vec3 sdSkyZen = mix(vec3(0.42, 0.72, 0.98), vec3(0.12, 0.22, 0.48), sdNight);",
    "  vec3 sdSkyHor = mix(vec3(0.88, 0.94, 1.0), vec3(0.17, 0.25, 0.48), sdNight);",
    "  vec3 sdEnvRefl = mix(sdSnowBnc, mix(sdSkyHor, sdSkyZen, smoothstep(0.0, 0.75, max(0.0, sdRefl.y))), smoothstep(-0.15, 0.35, sdRefl.y));",
    "#endif",
    "#ifdef SD_ICE",
    "  float sdIceFr = pow(1.0 - sdNdotV, 2.2);",
    "  float sdIceWave = sin(sdWPos.x * 1.7 + sin(sdWPos.z * 1.3) * 1.8) * cos(sdWPos.z * 1.5 - sdWPos.x * 0.7);",
    "  float sdIceShim = smoothstep(0.45, 0.95, 0.5 + 0.5 * sin(sdWPos.x * 5.2 + sdWPos.z * 4.6 + sdTime * 0.8));",
    "  vec3 sdIceRefl = mix(mix(vec3(0.46, 0.74, 0.96), vec3(0.18, 0.32, 0.60), sdNight), sdEnvRefl, 0.62);",
    "  outgoingLight = mix(outgoingLight, sdIceRefl * (0.85 + 0.25 * sdIceWave), clamp(0.14 + sdIceFr * 0.58, 0.0, 0.74));",
    "  float sdIceGlint = pow(sdNdotH, 68.0) * max(0.0, sdNdotL);",
    "  outgoingLight += sdSunC * (sdIceGlint * 0.82 + sdIceShim * 0.06 * (1.0 - sdNight * 0.5));",
    "#endif",
    "#ifdef SD_SPEC",
    "  float sdSpLobe = pow(sdNdotH, 34.0) * (0.25 + 0.75 * max(0.0, sdNdotL));",
    "  float sdSpFr = pow(1.0 - sdNdotV, 2.8);",
    "  outgoingLight += (sdSunC * sdSpLobe * 0.36 + sdEnvRefl * sdSpFr * 0.32) * SD_SPEC_V;",
    "#endif",
    "#ifdef SD_GLOSS",
    "  float sdGlLobe = pow(sdNdotH, 92.0) * (0.2 + 0.8 * max(0.0, sdNdotL));",
    "  float sdGlFr = pow(1.0 - sdNdotV, 3.4);",
    "  outgoingLight += (sdSunC * sdGlLobe * 0.78 + sdEnvRefl * sdGlFr * 0.52) * SD_GLOSS_V;",
    "#endif",
    SHOULDER,   // before the sparkles: only they may reach pure white
    "#ifdef SD_SPARKLE",
    "  vec2 sdP = sdG * 6.8 + sdWPos.y * vec2(4.6, 2.9); vec2 sdI = floor(sdP);",
    "  float sdH = fract(sin(dot(sdI, vec2(12.9898, 78.233))) * 43758.5453);",
    "  float sdH2 = fract(sdH * 17.31);",
    "  vec2 sdD = abs(fract(sdP) - 0.5 - (vec2(sdH, sdH2) * 0.42 - 0.21));",
    "  float sdS = max(0.0, 1.0 - (sdD.x + sdD.y) * 6.4 - min(sdD.x, sdD.y) * 36.0);",
    "  vec3 sdFN = normalize(vec3(sdH - 0.5, 0.55 + 0.45 * sdH2, fract(sdH * 43.1) - 0.5));",
    "  float sdFlSpec = pow(max(0.0, dot(sdV, sdFN)), 14.0);",
    "  float sdT = 0.5 + 0.5 * sin(sdTime * (1.2 + sdH * 2.4) + sdH * 62.8 + dot(sdV, vec3(7.0, 5.0, 6.0)));",
    "  float sdGl = sdS * sdT * sdT * (0.28 + 1.85 * sdFlSpec) * sdSnowM * (0.18 + 0.82 * sdSunLit);",
    "  vec3 sdGlCol = mix(vec3(0.88, 0.96, 1.0), vec3(1.0, 0.98, 0.90), sdH2);",
    "#ifdef SD_ULTRA",   // more glints, bright enough to bloom
    "  outgoingLight += sdGlCol * (step(0.885, sdH) * sdGl * (1.0 - smoothstep(18.0, 52.0, sdDist)) * 1.5);",
    "#else",
    "  outgoingLight += sdGlCol * (step(0.92, sdH) * sdGl * (1.0 - smoothstep(16.0, 46.0, sdDist)) * 1.05);",
    "#endif",
    "#endif",
    "}",
    "#endif",
    "#include <envmap_fragment>"].join("\n");
  /* Per-vertex tone: soft shoulder above `knee`, overall exposure `expo`, periwinkle SSS wrap in shadowed curves toward `shade`; s = how much (0..1). */
  const TONE = "vec3 sdTone(vec3 T, float s, float knee, float expo, vec3 shade){ float y = dot(T, vec3(0.3, 0.59, 0.11));" +
    " float q = y > knee ? (knee + (y - knee) * 0.34) / y : 1.0; vec3 o = T * (q * expo);" +
    " float sss = (1.0 - clamp(y, 0.0, 1.0)); o += shade * (0.17 * sss * sss);" +
    " o = max(o, shade * (0.76 - 0.14 * sss)); return mix(T, o, s); }\n";
  /* Ultra: the shadow-map result as a tint (cool shade, not black: the soft look folds sky light into the lit color),
     faded out toward the edge of the shadow map and on faces turned away from the sun. */
  const SHFN = ["vec3 sdShadow(){",
    "  float m = getShadowMask();",
    "  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0",
    "  vec3 sc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;",
    "  m = mix(m, 1.0, smoothstep(0.8, 1.0, max(abs(sc.x - 0.5), abs(sc.y - 0.5)) * 2.0));",
    "  #endif",
    "  return mix(sdShCol, vec3(1.0), mix(1.0, m, sdSF * SD_SHK));",
    "}"].join("\n");
  /** Strength of the soft camera-following key light on skin (kid head and face). Shared uniform: set E.skinKey.value. */
  E.skinKey = { value: 0.3 };
  /* Tileable organic snow relief, baked as shading (0.5 = flat): R = wind-sculpted drifts, G = soft granular breakup. */
  let snowTex = null;
  function snowDetail() {
    if (snowTex) return snowTex;
    if (SD.Assets && SD.Assets.loadTexture) {
      snowTex = SD.Assets.loadTexture("assets/textures/snow_detail.webp", { repeat: true, flipY: false });
      if (snowTex) return snowTex;
    }
    const N = 256, hA = new Float32Array(N * N), hB = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
    const hash2 = (ix, iy, px, py, s) => {
      const x = ((ix % px) + px) % px, y = ((iy % py) + py) % py;
      let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const pnoise = (u, v, px, py, s) => {
      const fx = u * px, fy = v * py, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10), sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const a = hash2(x0, y0, px, py, s), b = hash2(x0 + 1, y0, px, py, s);
      const c = hash2(x0, y0 + 1, px, py, s), dd = hash2(x0 + 1, y0 + 1, px, py, s);
      return ((a + (b - a) * sx) + ((c + (dd - c) * sx) - (a + (b - a) * sx)) * sy) * 2 - 1;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = y * N + x;
      const wx = pnoise(u, v, 2, 2, 11), wy = pnoise(u, v, 2, 2, 23);
      const du = u + wx * 0.065 + wy * 0.025, dv = v + wy * 0.055 - wx * 0.025;
      // silky anisotropic wind-carved sastrugi (no muddy high-frequency blotches)
      const wave = Math.sin((du * 2 + dv * 3) * Math.PI * 2) * 0.14;
      hA[i] = 0.64 * pnoise(du, dv, 2, 5, 31) + 0.26 * pnoise(du, dv, 4, 9, 47) + wave;
      hB[i] = 0.48 * pnoise(u, v, 16, 16, 73) + 0.34 * pnoise(u, v, 32, 32, 89) + 0.18 * pnoise(u, v, 64, 64, 103) + (hash2(x, y, N, N, 131) - 0.5) * 0.14;
    }
    const sh = (h, x, y, k, hol) => { const X = (x + 1) % N, X0 = (x + N - 1) % N, Y = (y + 1) % N, Y0 = (y + N - 1) % N; return ((h[y * N + X] - h[y * N + X0]) * 0.85 + (h[Y * N + x] - h[Y0 * N + x]) * 0.45) * k + h[y * N + x] * hol; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = U.clamp(128 + sh(hA, x, y, 3.2, 0.18) * 127, 24, 240); d[i + 1] = U.clamp(128 + sh(hB, x, y, 0.72, 0.42) * 127, 0, 255); d[i + 2] = 128; d[i + 3] = 255; }
    snowTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping; snowTex.magFilter = THREE.LinearFilter; snowTex.minFilter = THREE.LinearMipmapLinearFilter; snowTex.generateMipmaps = true; snowTex.needsUpdate = true;
    return snowTex;
  }
  /* Tileable 256x256 procedural micro-bump (R/G = slope XY) + roughness (B) maps, lazily built ONLY when E.fx === true. */
  const microTexCache = {};
  function makeMicroTex(key, hFn) {
    if (microTexCache[key]) return microTexCache[key];
    const N = 256, H = new Float32Array(N * N), R = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
    const hash2 = (ix, iy, px, py, s) => {
      const x = ((ix % px) + px) % px, y = ((iy % py) + py) % py;
      let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const pnoise = (u, v, px, py, s) => {
      const fx = u * px, fy = v * py, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = hash2(x0, y0, px, py, s), b = hash2(x0 + 1, y0, px, py, s);
      const c = hash2(x0, y0 + 1, px, py, s), dd = hash2(x0 + 1, y0 + 1, px, py, s);
      return ((a + (b - a) * sx) + ((c + (dd - c) * sx) - (a + (b - a) * sx)) * sy) * 2 - 1;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      hFn(x / N, y / N, x, y, i, H, R, pnoise, hash2, N);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, X = (x + 1) % N, X0 = (x + N - 1) % N, Y = (y + 1) % N, Y0 = (y + N - 1) % N, p = i * 4;
      d[p] = U.clamp(128 + (H[y * N + X] - H[y * N + X0]) * 180, 0, 255);
      d[p + 1] = U.clamp(128 + (H[Y * N + x] - H[Y0 * N + x]) * 180, 0, 255);
      d[p + 2] = U.clamp(128 + R[i] * 110, 0, 255);
      d[p + 3] = 255;
    }
    const tx = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.needsUpdate = true;
    return (microTexCache[key] = tx);
  }
  const woodMicroTex = () => microTexCache.wood || (microTexCache.wood = (SD.Assets && SD.Assets.loadTexture ? SD.Assets.loadTexture("assets/textures/wood_micro.webp", { repeat: true, flipY: false }) : null) || makeMicroTex("wood", (u, v, x, y, i, H, R, pnoise) => {
    const warp = pnoise(u, v, 4, 8, 17) * 0.08;
    const grain = Math.sin((u * 14 + warp * 8) * Math.PI * 2) * 0.45 + pnoise(u, v, 32, 8, 29) * 0.35 + pnoise(u, v, 64, 16, 41) * 0.2;
    const plank = Math.abs(Math.sin(u * Math.PI * 4)) < 0.04 ? -0.45 : 0;
    H[i] = grain * 0.55 + plank; R[i] = grain * 0.5 + pnoise(u, v, 8, 4, 53) * 0.4;
  }));
  const fabricMicroTex = () => microTexCache.fabric || (microTexCache.fabric = (SD.Assets && SD.Assets.loadTexture ? SD.Assets.loadTexture("assets/textures/fabric_micro.webp", { repeat: true, flipY: false }) : null) || makeMicroTex("fabric", (u, v, x, y, i, H, R, pnoise) => {
    const wx = Math.sin(u * Math.PI * 32), wy = Math.sin(v * Math.PI * 32);
    const weave = wx * wy * 0.55 + pnoise(u, v, 32, 32, 71) * 0.35;
    H[i] = weave * 0.65; R[i] = Math.abs(wx) * 0.4 - Math.abs(wy) * 0.2 + pnoise(u, v, 16, 16, 83) * 0.35;
  }));
  const stoneMicroTex = () => microTexCache.stone || (microTexCache.stone = (SD.Assets && SD.Assets.loadTexture ? SD.Assets.loadTexture("assets/textures/stone_micro.webp", { repeat: true, flipY: false }) : null) || makeMicroTex("stone", (u, v, x, y, i, H, R, pnoise, hash2, N) => {
    const base = pnoise(u, v, 8, 8, 101) * 0.5 + pnoise(u, v, 16, 16, 113) * 0.32 + pnoise(u, v, 40, 40, 127) * 0.18;
    const speck = (hash2(x, y, N, N, 149) - 0.5) * 0.3;
    H[i] = base * 0.72 + speck * 0.35; R[i] = pnoise(u, v, 12, 12, 163) * 0.65 + speck;
  }));
  const foliageMicroTex = () => microTexCache.foliage || (microTexCache.foliage = (SD.Assets && SD.Assets.loadTexture ? SD.Assets.loadTexture("assets/textures/foliage_micro.webp", { repeat: true, flipY: false }) : null) || makeMicroTex("foliage", (u, v, x, y, i, H, R, pnoise) => {
    const needle = Math.sin((u * 18 + v * 10) * Math.PI * 2) * 0.32 + Math.sin((u * 10 - v * 20) * Math.PI * 2) * 0.28;
    const tuft = pnoise(u, v, 16, 16, 191) * 0.45 + pnoise(u, v, 48, 48, 211) * 0.3;
    H[i] = (needle + tuft) * 0.6; R[i] = tuft * 0.75;
  }));
  /** Give any MeshLambertMaterial the soft look. fx: { rim: 0..2 (default 1), fill: 0..0.6 soft light from the camera side (default 0.08), sparkle: bool,
      skin: bool (warm rim, warm ground bounce, camera key light E.skinKey), snow: bool (tone curve for white snow; vertex-colored materials detect white by themselves),
      detail: bool (snow surface relief: dunes, hollows and wind ripples laid over world x/z; for ground and drifts),
      wood, fabric, stone, foliage, hair, ice, spec, gloss }. Returns the material. */
  E.soft = function (m, fx) {
    fx = fx || {};
    const rim = Math.round((fx.rim == null ? 1 : +fx.rim) * 2) * 0.5;
    const fill = +(Math.round((fx.fill == null ? 0.08 : +fx.fill) / 0.08) * 0.08).toFixed(2);
    const sp = !!fx.sparkle, skin = !!fx.skin, sn = fx.snow ? 1 : 0, det = !!fx.detail, sw = !!fx.sway && !reduceMotion;
    const spec = +(Math.round(U.clamp(fx.spec == null ? 0 : +fx.spec, 0, 2) * 4) / 4).toFixed(2);
    const gloss = +(Math.round(U.clamp(fx.gloss == null ? 0 : +fx.gloss, 0, 2) * 4) / 4).toFixed(2);
    const ice = !!fx.ice, hair = !!fx.hair, fabric = !!fx.fabric, wood = !!fx.wood, stone = !!fx.stone, foliage = !!fx.foliage;
    const wp = sp || det || spec > 0 || gloss > 0 || ice || hair || fabric || wood || stone || foliage || skin;
    m.onBeforeCompile = function (sh) {
      if (!E.fx) return;
      sh.uniforms.sdTime = uTime; sh.uniforms.sdShade = E.snowShade; sh.uniforms.sdScroll = E.snowScroll;
      sh.uniforms.sdSunDir = sdSunDirU; sh.uniforms.sdNight = E.nightFactor;
      if (sw) sh.uniforms.sdSquall = E.uSquall;
      if (skin) sh.uniforms.sdKey = E.skinKey;
      if (det) sh.uniforms.sdSnowTex = { value: snowDetail() };
      if (wood) sh.uniforms.sdWoodTex = { value: woodMicroTex() };
      if (fabric) sh.uniforms.sdFabricTex = { value: fabricMicroTex() };
      if (stone) sh.uniforms.sdStoneTex = { value: stoneMicroTex() };
      if (foliage) sh.uniforms.sdFoliageTex = { value: foliageMicroTex() };
      let vs = (wp ? "#define SD_WPOS\nvarying vec3 sdWPos;\nvarying vec3 sdWNorm;\n" : "") + (sp ? "#define SD_SPARKLE\nvarying float sdSnowM;\nvarying float sdSunLit;\n" : "") +
        (sw ? "#define SD_SWAY\nuniform float sdTime;\nuniform float sdSquall;\n" : "") +
        (skin ? "#define SD_SKIN\nuniform float sdKey;\n#define SD_RIMC vec3(1.0, 0.84, 0.7)\n" : "#define SD_RIMC vec3(0.68, 0.84, 1.0)\n") +
        "uniform vec3 sdShade;\n#define SD_SNOW " + sn.toFixed(1) + "\n#define SD_RIM " + (rim * 0.3).toFixed(3) + "\n#define SD_FILL " + fill.toFixed(3) + "\n" + TONE + sh.vertexShader.replace("#include <lights_lambert_vertex>", VTX);
      if (sw) {
        vs = vs.replace("#include <begin_vertex>", [
          "#include <begin_vertex>",
          "#ifdef SD_SWAY",
          "  float sdH = max(0.0, transformed.y - 0.85);",
          "  float sdBend = sdH * min(sdH, 3.4);",
          "  float sdPhase = sdTime * (1.2 + sdSquall * 2.1) + modelMatrix[3][0] * 0.73 + transformed.x * 0.19 + transformed.z * 0.17;",
          "  float sdW = 0.012 + 0.028 * sdSquall;",
          "  transformed.x += (sin(sdPhase) + 0.45 * sdSquall) * sdBend * sdW;",
          "  transformed.z += cos(sdPhase * 0.77 + 1.3) * sdBend * sdW * 0.55;",
          "#endif"].join("\n"));
      }
      sh.vertexShader = vs;
      if (shOn) {
        sh.uniforms.sdSun = sdSun; sh.uniforms.sdShCol = E.shadowCol;
        sh.vertexShader = "#define SD_SHADOW\nuniform vec3 sdSun;\nvarying float sdSF;\n" + sh.vertexShader;
        sh.fragmentShader = "#define SD_SHADOW\n#define SD_SHK " + (skin ? "0.5" : "1.0") + "\nuniform vec3 sdShCol;\nvarying float sdSF;\n" +
          sh.fragmentShader.replace("* getShadowMask();", "* sdShadow();").replace("#include <shadowmask_pars_fragment>", "#include <shadowmask_pars_fragment>\n" + SHFN);
      }
      if (E.ultra) {
        sh.vertexShader = "#define SD_ULTRA\n" + sh.vertexShader;
        sh.fragmentShader = "#define SD_ULTRA\n" + sh.fragmentShader;
      }
      if (wp) {
        const defs = "#define SD_WPOS\n" +
          (sp ? "#define SD_SPARKLE\nvarying float sdSnowM;\nvarying float sdSunLit;\n" : "") +
          (det ? "#define SD_DETAIL\nuniform sampler2D sdSnowTex;\n" : "") +
          (skin ? "#define SD_SKIN\n" : "") +
          (ice ? "#define SD_ICE\n" : "") +
          (hair ? "#define SD_HAIR\n" : "") +
          (fabric ? "#define SD_FABRIC\nuniform sampler2D sdFabricTex;\n" : "") +
          (wood ? "#define SD_WOOD\nuniform sampler2D sdWoodTex;\n" : "") +
          (stone ? "#define SD_STONE\nuniform sampler2D sdStoneTex;\n" : "") +
          (foliage ? "#define SD_FOLIAGE\nuniform sampler2D sdFoliageTex;\n" : "") +
          (spec > 0 ? "#define SD_SPEC\n#define SD_SPEC_V " + spec.toFixed(2) + "\n" : "") +
          (gloss > 0 ? "#define SD_GLOSS\n#define SD_GLOSS_V " + gloss.toFixed(2) + "\n" : "") +
          "varying vec3 sdWPos;\nvarying vec3 sdWNorm;\nuniform float sdTime;\nuniform vec2 sdScroll;\nuniform vec3 sdSunDir;\nuniform float sdNight;\n";
        sh.fragmentShader = defs + sh.fragmentShader.replace("#include <envmap_fragment>", FRAG);
      } else sh.fragmentShader = sh.fragmentShader.replace("#include <envmap_fragment>", SHOULDER + "\n#include <envmap_fragment>");
    };
    m.customProgramCacheKey = function () {
      return E.fx ? (E.ultra ? "U" : shOn ? "S" : "") + "sd" + rim.toFixed(1) + "/" + fill.toFixed(2) +
        (sp ? 1 : 0) + (skin ? "k" : "") + sn + (det ? "d" : "") + (sw ? "w" : "") +
        (m.skinning ? "sk" : "") +
        (spec > 0 ? "p" + spec.toFixed(2) : "") + (gloss > 0 ? "g" + gloss.toFixed(2) : "") +
        (ice ? "i" : "") + (hair ? "h" : "") + (fabric ? "f" : "") + (wood ? "o" : "") + (stone ? "st" : "") + (foliage ? "fl" : "") : "plain";
    };
    fxMats.add(m); m.addEventListener("dispose", () => fxMats.delete(m));
    if (det) m.userData.sdGround = true;   // snow relief = ground, slopes, drifts: receives real shadows (ultra), casts none
    return m;
  };
  /** Matte lit material: the entry point for the shared look. Normal three.js options, plus
      rim (0..2, sky glow on edges; 0 for big flat ground), fill (0..0.5, soft light from the camera side),
      sparkle (true/false; snow colors sparkle by default), skin (true: the kid's skin lighting), snow (tone curve; default for snow colors),
      detail (true: snow surface relief for ground and drifts, see E.soft), sway (true: gentle GPU wind sway for pines),
      spec (0..2), gloss (0..2), ice (bool), hair (bool), fabric (bool), wood (bool), stone (bool), foliage (bool). */
  E.mat = function (color, opts) {
    const k = "l" + color + (opts ? JSON.stringify(opts) : "");
    if (!cache[k]) {
      const o = Object.assign({ color }, opts || {}), fx = {
        rim: o.rim, fill: o.fill, sparkle: o.sparkle == null ? !!SNOWY[color] && !o.transparent : o.sparkle,
        skin: o.skin, snow: o.snow == null ? !!SNOWY[color] : o.snow, detail: o.detail, sway: o.sway,
        spec: o.spec, gloss: o.gloss, ice: o.ice, hair: o.hair, fabric: o.fabric, wood: o.wood, stone: o.stone, foliage: o.foliage
      };
      delete o.rim; delete o.sparkle; delete o.fill; delete o.skin; delete o.snow; delete o.detail; delete o.sway;
      delete o.spec; delete o.gloss; delete o.ice; delete o.hair; delete o.fabric; delete o.wood; delete o.stone; delete o.foliage;
      cache[k] = E.soft(new THREE.MeshLambertMaterial(o), fx); cache[k].userData.shared = true;
    }
    return cache[k];
  };
  /** Unlit material: signs, glowing windows, UI-ish things in the world. */
  E.basic = function (color, opts) {
    const k = "b" + color + (opts ? JSON.stringify(opts) : "");
    if (!cache[k]) { cache[k] = new THREE.MeshBasicMaterial(Object.assign({ color }, opts || {})); cache[k].userData.shared = true; }
    return cache[k];
  };
  const geoCache = {};
  /** Shared geometry by key, e.g. E.geo("ball", () => new THREE.SphereGeometry(1, 16, 12)). */
  E.geo = function (key, make) { if (!geoCache[key]) { geoCache[key] = make(); geoCache[key].userData.shared = true; } return geoCache[key]; };
  E.stores = { geo: geoCache, mat: cache };   // read only: the leak check (tools/leakwatch.py) must know what is kept on purpose
  E.mesh = function (geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; };
  /** Canvas texture for signs, faces, labels. draw(ctx, w, h). It is freed when the scene changes: one that is kept for
      longer needs userData.shared = true (without it, it still works, but is sent to the graphics card once more). */
  function E_canvas(w, h, draw) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); const t = new THREE.CanvasTexture(cv); t.sdCanvas = cv;
    sceneTex.add(t); t.addEventListener("dispose", () => sceneTex.delete(t)); return t;
  }
  E.canvasTex = E_canvas;
  /** Soft dark blob under characters and objects (no real shadows: too slow on Chromebooks). */
  let blobMat = null; const BLOB_ULTRA = 0.15;   // ultra: only a faint contact shadow, the real one does the rest
  E.blobMat = function () {
    if (!blobMat) {
      const t = E_canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      /* a soft grey-blue (62% of the shadow tint): the old saturated blue read as paint on the snow */
      blobMat = new THREE.MeshBasicMaterial({ color: E.shadowTint.value.clone().multiplyScalar(0.62), map: t, transparent: true, opacity: (E.ultra || shOn) ? BLOB_ULTRA : 0.4, depthWrite: false }); blobMat.userData.shared = true; t.userData = { shared: true };
    }
    return blobMat;
  };
  E.blobShadow = function (r) {
    const m = new THREE.Mesh(E.geo("blob", () => new THREE.CircleGeometry(1.25, 20)), E.blobMat());
    m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.scale.setScalar(r || 0.6); m.renderOrder = 1; return m;
  };

  /** Merge many small static parts into ONE geometry (one draw call) with baked vertex colors.
      parts: [{ g: geometry, c: 0xcolor, c2: 0xcolorAtTop (optional gradient), ao: 0..1 (darken toward the part's bottom),
                groundAo: bool | number | { h, s } (optional contact AO near y=0),
                p: [x,y,z], r: [rx,ry,rz], s: number | [sx,sy,sz], m: Matrix4 (instead of p/r/s), f(color, x, y, z): tweak a vertex color }]
      opts: { groundAo?: bool | number | { h, s }, groundAoH?: number }
      Draw it with E.mat(0xffffff, { vertexColors: true }). */
  E.merge = function (parts, opts) {
    let totalVerts = 0, totalIdx = 0;
    for (let p = 0; p < parts.length; p++) {
      const g = parts[p].g, vc = g.attributes.position.count;
      totalVerts += vc;
      totalIdx += g.index ? g.index.count : vc;
    }
    const P = new Float32Array(totalVerts * 3), N = new Float32Array(totalVerts * 3), C = new Float32Array(totalVerts * 3), UV = new Float32Array(totalVerts * 2);
    const I = totalVerts <= 65535 ? new Uint16Array(totalIdx) : new Uint32Array(totalIdx);
    const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), q = new THREE.Quaternion(), eu = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), v = new THREE.Vector3(), ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color();
    const defGAo = opts && opts.groundAo;
    let base = 0, vOff = 0, uvOff = 0, iOff = 0;
    for (let p = 0; p < parts.length; p++) {
      const pt = parts[p], g = pt.g, gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv, gc = g.attributes.color;
      if (pt.p) pos.set(pt.p[0], pt.p[1], pt.p[2]); else pos.set(0, 0, 0);
      if (pt.r) eu.set(pt.r[0], pt.r[1], pt.r[2]); else eu.set(0, 0, 0);
      q.setFromEuler(eu);
      const s = pt.s == null ? 1 : pt.s;
      if (typeof s === "number") scl.set(s, s, s); else scl.set(s[0], s[1], s[2]);
      if (pt.m) m4.copy(pt.m); else m4.compose(pos, q, scl);
      n3.getNormalMatrix(m4);
      if (!g.boundingBox) g.computeBoundingBox();
      const y0 = g.boundingBox.min.y, yr = Math.max(1e-6, g.boundingBox.max.y - y0), ao = pt.ao || 0;
      const gAoSpec = pt.groundAo !== undefined ? pt.groundAo : defGAo;
      let gAoH = 0, gAoS = 1;
      if (gAoSpec) {
        if (typeof gAoSpec === "number") gAoH = gAoSpec;
        else if (typeof gAoSpec === "object") { gAoH = gAoSpec.h != null ? gAoSpec.h : (gAoSpec.height != null ? gAoSpec.height : 0.65); gAoS = gAoSpec.s != null ? gAoSpec.s : (gAoSpec.strength != null ? gAoSpec.strength : 1); }
        else gAoH = (opts && opts.groundAoH) || 0.65;
      }
      const aoR = U.lerp(1, 0.84, gAoS), aoG = U.lerp(1, 0.88, gAoS), aoB = U.lerp(1, 0.96, gAoS);
      ca.set(pt.c == null ? 0xffffff : pt.c); cb.set(pt.c2 == null ? ca : pt.c2);
      const vc = gp.count;
      for (let i = 0; i < vc; i++) {
        const t = (gp.getY(i) - y0) / yr;
        v.fromBufferAttribute(gp, i).applyMatrix4(m4);
        P[vOff] = v.x; P[vOff + 1] = v.y; P[vOff + 2] = v.z;
        const vy = v.y;
        if (gn) { v.fromBufferAttribute(gn, i).applyMatrix3(n3).normalize(); N[vOff] = v.x; N[vOff + 1] = v.y; N[vOff + 2] = v.z; }
        else { N[vOff] = 0; N[vOff + 1] = 1; N[vOff + 2] = 0; }
        cc.copy(ca).lerp(cb, t).multiplyScalar(1 - ao * (1 - t) * (1 - t));
        if (pt.f) pt.f(cc, gp.getX(i), gp.getY(i), gp.getZ(i));
        if (gc) { cc.r *= gc.getX(i); cc.g *= gc.getY(i); cc.b *= gc.getZ(i); }
        if (gAoH > 0 && vy < gAoH) {
          const u = vy <= 0 ? 0 : vy / gAoH, k = u * u * (3 - 2 * u);
          cc.r *= U.lerp(aoR, 1, k); cc.g *= U.lerp(aoG, 1, k); cc.b *= U.lerp(aoB, 1, k);
        }
        C[vOff] = cc.r; C[vOff + 1] = cc.g; C[vOff + 2] = cc.b;
        vOff += 3;
        if (gu) { UV[uvOff] = gu.getX(i); UV[uvOff + 1] = gu.getY(i); }
        uvOff += 2;
      }
      if (g.index) { const ix = g.index, ic = ix.count; for (let i = 0; i < ic; i++) I[iOff++] = base + ix.getX(i); }
      else for (let i = 0; i < vc; i++) I[iOff++] = base + i;
      base += vc;
      if (!g.userData.shared) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(P, 3)); out.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    out.setAttribute("color", new THREE.BufferAttribute(C, 3)); out.setAttribute("uv", new THREE.BufferAttribute(UV, 2));
    out.setIndex(new THREE.BufferAttribute(I, 1)); out.computeBoundingSphere(); return out;
  };
  /** Build a THREE.InstancedMesh from a geometry, material, array of Matrix4 (or {p,r,s}), and optional colors array.
      Properly tagged so E.dispose and tagShadows work seamlessly. */
  E.instanced = function (geo, mat, matrices, colors) {
    const n = matrices ? matrices.length : 0;
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.userData.sdInstanced = true;
    if (geo && !geo.boundingSphere) geo.computeBoundingSphere();
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const m = matrices[i];
      if (m && m.isMatrix4) im.setMatrixAt(i, m);
      else if (Array.isArray(m)) { m4.fromArray(m); im.setMatrixAt(i, m4); }
      else if (m) {
        const p = m.p || [0, 0, 0], r = m.r || [0, 0, 0], s = m.s == null ? 1 : m.s;
        pos.set(p[0], p[1], p[2]); q.setFromEuler(eu.set(r[0], r[1], r[2]));
        if (typeof s === "number") scl.set(s, s, s); else scl.set(s[0], s[1], s[2]);
        m4.compose(pos, q, scl); im.setMatrixAt(i, m4);
      }
      if (colors && colors[i] != null) {
        const c = colors[i];
        if (c.isColor) col.copy(c);
        else if (Array.isArray(c)) col.setRGB(c[0], c[1], c[2]);
        else col.set(c);
        im.setColorAt(i, col);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.visible = n > 0;
    return im;
  };
  /** The shared material for E.merge geometry (vertex colors carry the color). */
  E.vmat = function (opts) { return E.mat(0xffffff, Object.assign({ vertexColors: true }, opts || {})); };
  /** Run fn(dt, time) every frame for as long as obj is in the scene (stops by itself when the world is cleared). */
  E.animate = function (obj, fn) {
    let seen = false;
    E.onUpdate((dt, t) => { let o = obj; while (o.parent) o = o.parent; if (o !== scene) return seen ? "done" : undefined; seen = true; fn(dt, t); });
  };

  /* All sprites draw one geometry that three.js keeps for itself: freeing it with one sprite would only upload it again. */
  new THREE.Sprite().geometry.userData.shared = true;
  const freeTex = (t) => { if (t && t.isTexture && !(t.userData && t.userData.shared)) t.dispose(); };
  /** Free a material and every texture it uses, in any slot (map, alphaMap, emissiveMap, shader uniforms), unless marked
      userData.shared. Freeing something twice is harmless: three.js forgets it the first time. */
  E.disposeMat = function (m) {
    if (!m || (m.userData && m.userData.shared)) return;
    for (const k in m) freeTex(m[k]);
    if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (Array.isArray(v)) v.forEach(freeTex); else freeTex(v); }
    m.dispose();
  };
  /** Free everything inside obj that isn't shared. o.sdMats = more materials that belong to o, on show or not (see Kid). */
  E.dispose = function (obj) {
    obj.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material) { if (Array.isArray(o.material)) o.material.forEach(E.disposeMat); else E.disposeMat(o.material); }
      if (o.sdMats) for (const k in o.sdMats) E.disposeMat(o.sdMats[k]);
      if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();   // its bone texture; three.js makes a new one if the mesh is drawn again
      if (o.isInstancedMesh && o.dispose) o.dispose();
    });
    if (obj.parent) obj.parent.remove(obj);
  };

  /* ---------- The world group: hub or one game at a time ---------- */
  E.world = new THREE.Group(); scene.add(E.world);
  /** Empty the world for the next scene and put the default look back (E.env("day")): sky, sun, fog, lights.
      The world clock is not touched: the town picks its sky time up again with E.cycleTimeOfDay(true). */
  E.clearWorld = function () {
    E.dispose(E.world); E.world = new THREE.Group(); scene.add(E.world);
    /* canvas pictures the last scene made but no longer showed (a sign that swaps between pictures): nothing in the world led to them */
    sceneTex.forEach(freeTex); sceneTex.clear();
    E.snowScroll.value.set(0, 0);
    E.indoor = false; E.snowBehind(null);
    todOn = false; todT = 0; envOverrides = {}; hasEnvOverrides = false;
    fogSceneOverride.color = fogSceneOverride.near = fogSceneOverride.far = false;
    E.setWeather("normal", 0, true);
    E.env("day");
    ultraSlow = 0; ultraGrace = uTime.value + 5;
    if (shOn) frameN = 0;
  };

  /* ---------- Falling snow: moved on the GPU (no per-frame buffer upload), sized by depth ---------- */
  const SNOW_MAX = 1700, sp = new Float32Array(SNOW_MAX * 3), sd = new Float32Array(SNOW_MAX * 4);
  for (let i = 0; i < SNOW_MAX; i++) {
    sp[i * 3] = U.rand(-30, 30); sp[i * 3 + 1] = U.rand(0, 20); sp[i * 3 + 2] = U.rand(-30, 20);
    sd[i * 4] = U.rand(0.6, 1.4); sd[i * 4 + 1] = Math.random() < 0.12 ? U.rand(0.3, 0.5) : U.rand(0.1, 0.24); sd[i * 4 + 2] = U.rand(0, 6.28); sd[i * 4 + 3] = Math.random();
  }
  const snowU = { uTime: uTime, uPhase: { value: 0 }, uScale: uSnowScale, uFx: { value: 1 }, uUltra: { value: 0 }, uSquall: { value: 0 }, uWind: { value: new THREE.Vector2() }, uWindPhase: { value: new THREE.Vector2() }, uPx: uSnowPx, uBack: uSnowBack };
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3)); snowGeo.setAttribute("seed", new THREE.BufferAttribute(sd, 4));
  const snow = new THREE.Points(snowGeo, new THREE.ShaderMaterial({
    uniforms: snowU, transparent: true, depthWrite: false,
    vertexShader: [
      "uniform float uTime; uniform float uPhase; uniform float uScale; uniform float uFx; uniform float uUltra; uniform float uSquall; uniform vec2 uWind; uniform vec2 uWindPhase; uniform float uPx; uniform float uBack;",
      "attribute vec4 seed; varying float vA; varying float vS; varying float vG; varying vec2 vR;",
      "void main(){",
      "  vec3 p = position;",
      "  p.y = mod(p.y - uPhase * seed.x * 1.3, 20.0);",
      "  float gust = 1.0 + 0.35 * sin(uTime * 1.4 + p.y * 0.25 + seed.z);",
      "  p.x = mod(p.x + 30.0 + uWindPhase.x * seed.x + uWind.x * 0.007 * (20.0 - p.y), 60.0) - 30.0;",
      "  p.z = mod(p.z + 30.0 + uWindPhase.y * seed.x + uWind.y * 0.007 * (20.0 - p.y), 60.0) - 30.0;",
      "  p.x += (sin(uTime * (0.8 + uSquall * 1.1) + seed.z) * 0.5 + sin(uTime * 0.23 + seed.z * 2.0) * 0.9) * (1.0 + uSquall * 0.4 * gust);",
      "  p.z += cos(uTime * (0.6 + uSquall * 0.9) + seed.z * 1.7) * (0.4 + uSquall * 0.3);",
      "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
      /* three layers by size on screen: tiny far dots, soft medium flakes, and a few near ones drawn as real six-armed
         flakes. Nothing gets larger than 14 CSS pixels: a flake on the lens read as a grey bubble. */
      "  float d = max(0.1, -mv.z), px = seed.y * uScale / d;",
      "  float cap = 14.0 * uPx;",
      "  vS = smoothstep(6.5 * uPx, 9.0 * uPx, px) * uFx;",
      "  vA = smoothstep(0.0, 1.2, p.y) * smoothstep(20.0, 18.0, p.y) * (0.6 + 0.4 * seed.w) * smoothstep(1.6, 4.5, d);",
      "  vA *= 1.0 + uSquall * 0.18;",
      /* a few flakes catch the sun for a moment */
      "  float g = step(0.9 - 0.14 * uUltra, seed.w) * pow(max(0.0, sin(uTime * 2.6 + seed.z * 9.0)), 12.0) * uFx;",
      "  vA *= 1.0 + g * 1.2; gl_PointSize = clamp(px * (1.0 + g * 0.5), 1.5, cap); vG = g * uUltra * 1.6 * (1.0 - vS);",   // ultra: glinting flakes go brighter than white, so they bloom
      "  float ra = seed.z + uTime * (seed.w - 0.5) * 1.2; vR = vec2(cos(ra), sin(ra));",
      "  if ((modelMatrix * vec4(p, 1.0)).z > uBack) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }",
      "}"].join("\n"),
    /* near flakes (vS -> 1): the point is folded into one twelfth of a circle, so one arm and one side branch draw all six.
       During a squall the soft flakes tilt into diagonal gust streaks. */
    fragmentShader: ["uniform float uSquall; varying float vA; varying float vS; varying float vG; varying vec2 vR;",
      "void main(){",
      "  vec2 q = gl_PointCoord - 0.5; vec2 pc = q; float st = uSquall * (1.0 - vS * 0.65); vec2 wd = vec2(0.91, -0.41); float al = dot(pc, wd);",
      "  vec2 pp = pc - wd * al; pc = pp * (1.0 + st * 0.55) + wd * (al / (1.0 + st * 0.45)); float r = length(pc) * 2.0;",
      "  float a = smoothstep(1.0, 0.3, r);",
      "  if (vS > 0.01) {",
      "    vec2 f = vec2(q.x * vR.x - q.y * vR.y, q.x * vR.y + q.y * vR.x) * 2.0; float l = length(f);",
      "    float an = abs(mod(atan(f.y, f.x), 1.0472) - 0.5236); vec2 k = l * vec2(cos(an), sin(an));",
      "    float arm = smoothstep(0.17, 0.05, k.y) * step(k.x, 0.95);",
      "    vec2 b = k - vec2(0.42, 0.0); float t = clamp(dot(b, vec2(0.5, 0.866)), 0.0, 0.34);",
      "    float br = smoothstep(0.15, 0.04, length(b - vec2(0.5, 0.866) * t));",
      "    float fl = max(max(arm, br), smoothstep(0.32, 0.14, l)) * smoothstep(1.0, 0.9, l);",
      "    a = mix(a, max(fl, 0.22 * smoothstep(1.0, 0.2, l)), vS);",
      "  }",
      "  gl_FragColor = vec4(vec3(1.0 + vG), a * vA);",
      "}"].join("\n")
  }));
  snow.frustumCulled = false; snow.renderOrder = 5; scene.add(snow);
  E.snow = snow;
  /** Center the snowfall box (call when a game's play area is somewhere else). */
  E.snowAt = function (x, z) {
    snow.position.set(x, 0, z);
    const g = SD.Games && SD.Games.current && SD.Games.current(); E.snowBehind(ROOFED[g] != null ? ROOFED[g] : null);
  };
  /** Roofed sets: snow only falls behind this world z (outside the back windows). null = everywhere. E.clearWorld() resets it. */
  E.snowBehind = function (z) { uSnowBack.value = z == null ? 1e4 : z; wisps.visible = z == null && E.fx && !reduceMotion; };
  /* The two games played inside a room whose back wall has windows: they do not call E.snowBehind themselves yet. */
  const ROOFED = { bakery: -2.6, studio: -2.6 };

  /* ---------- Cheap atmosphere (soft tier only): sun glow, wind-blown snow wisps, screen vignette ---------- */
  /* Sun glow: one additive sprite at the sun, drawn over the scene, so hills, trees and roofs near the sun bloom a little. */
  const glowTex = E_canvas(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,244,214,1)"); r.addColorStop(0.12, "rgba(255,226,170,.62)"); r.addColorStop(0.4, "rgba(255,205,140,.2)"); r.addColorStop(1, "rgba(255,190,120,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = "lighter"; g.translate(64, 64);
    for (let i = 0; i < 9; i++) { g.rotate(0.6 + i * 0.37); const l = 40 + (i * 37) % 24, s = g.createLinearGradient(0, 0, l, 0); s.addColorStop(0, "rgba(255,236,190,.2)"); s.addColorStop(1, "rgba(255,236,190,0)"); g.fillStyle = s; g.beginPath(); g.moveTo(0, -3.5); g.lineTo(l, -0.4); g.lineTo(l, 0.4); g.lineTo(0, 3.5); g.fill(); }
  });
  cloudTex.userData = glowTex.userData = { shared: true };
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, opacity: 0.55 }));
  sunGlow.scale.setScalar(175); sunGlow.renderOrder = 6; scene.add(sunGlow);
  E.sunGlow = sunGlow; applyEnv();
  /* Wisps: a few long, faint streaks of blown snow sliding over the ground (GPU-moved points). They ride with the snowfall box. */
  const WN_BASE = 10, WN_MAX = 24, wsd = new Float32Array(WN_MAX * 4);
  for (let i = 0; i < WN_MAX; i++) { wsd[i * 4] = Math.random(); wsd[i * 4 + 1] = U.rand(-16, 12); wsd[i * 4 + 2] = U.rand(0.7, 1.3); wsd[i * 4 + 3] = U.rand(0, 6.28); }
  const wispGeo = new THREE.BufferGeometry(); wispGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WN_MAX * 3), 3)); wispGeo.setAttribute("seed", new THREE.BufferAttribute(wsd, 4));
  wispGeo.setDrawRange(0, WN_BASE);
  const wispU = { uTime: uTime, uPhase: { value: 0 }, uScale: uSnowScale, uSquall: { value: 0 }, uWind: { value: new THREE.Vector2() }, uNight: E.nightFactor };
  const wisps = new THREE.Points(wispGeo, new THREE.ShaderMaterial({
    uniforms: wispU, transparent: true, depthWrite: false,
    vertexShader: [
      "uniform float uTime; uniform float uPhase; uniform float uScale; uniform float uSquall; uniform vec2 uWind; attribute vec4 seed; varying float vA; varying float vP;",
      "void main(){",
      "  float k = fract(uPhase * 0.045 * seed.z + seed.x);",
      "  vec2 wn = length(uWind) > 0.01 ? normalize(uWind) : vec2(1.0, 0.0);",
      "  float tr = -24.0 + k * 48.0, lat = seed.y + sin(k * 6.0 + seed.w) * 1.5;",
      "  vec3 p = vec3(tr * wn.x - lat * wn.y * 0.35, 0.28 + 0.12 * sin(seed.w + k * 9.0), lat + tr * wn.y * 0.35);",
      "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
      "  float d = max(0.1, -mv.z); gl_PointSize = min(160.0, 5.0 * seed.z * (1.0 + 0.3 * uSquall) * uScale / d);",
      "  vA = smoothstep(0.0, 0.2, k) * smoothstep(1.0, 0.8, k) * smoothstep(3.0, 9.0, d) * (0.3 + 0.28 * uSquall); vP = seed.w + uTime * (0.7 + 1.1 * uSquall);",
      "}"].join("\n"),
    fragmentShader: "uniform float uNight; varying float vA; varying float vP; void main(){ vec2 d = gl_PointCoord - 0.5; float y = d.y + 0.035 * sin(d.x * 9.0 + vP); float a = (1.0 - smoothstep(0.1, 0.5, abs(d.x))) * exp(-y * y * 420.0); if (a < 0.01) discard; gl_FragColor = vec4(mix(vec3(1.0), vec3(0.55, 0.68, 0.98), uNight), a * vA * (1.0 - 0.45 * uNight)); }"
  }));
  wisps.frustumCulled = false; wisps.renderOrder = 4; snow.add(wisps);
  function updateSnowRange() {
    const base = E.ultra ? Q.ultra.snow : (Q[E.quality] || Q.auto).snow;
    snowGeo.setDrawRange(0, Math.min(SNOW_MAX, Math.max(0, Math.round(base * curDensity))));
    wispGeo.setDrawRange(0, curDensity <= 0.01 ? 0 : Math.min(WN_MAX, Math.round(U.lerp(WN_BASE, WN_MAX, curSquall) * Math.min(1, curDensity))));
  }
  function applyWeatherVisuals() {
    const effSq = reduceMotion ? curSquall * 0.25 : curSquall;
    E.uSquall.value = curSquall;
    snowU.uSquall.value = effSq;
    snowU.uWind.value.set(10.5 * effSq, 3.6 * effSq);
    wispU.uSquall.value = effSq;
    wispU.uWind.value.copy(snowU.uWind.value);
    weather.squall = curSquall;
    weather.density = curDensity;
    updateSnowRange();
    applyWeatherFog();
    const v = E.fx || !envCur.plain ? envCur : Object.assign({}, envCur, envCur.plain);
    const nf = v.nightFactor != null ? v.nightFactor : 0;
    const nfGlow = Math.max(0, 1 - Math.max(0, nf - 0.35) / 0.65) * (1 - 0.5 * Math.min(nf, 0.35));
    E.sunGlow.material.opacity = v.glow * (1 - 0.55 * curSquall) * nfGlow;
  }
  /** Set snowfall weather: mode = "clear" | "normal" | "squall", optional strength (0..1, default 1 for squall), optional instant snap. */
  E.setWeather = function (mode, strength, instant) {
    if (mode !== "clear" && mode !== "normal" && mode !== "squall") mode = "normal";
    wMode = mode;
    const s = mode === "squall" ? (strength == null ? 1 : U.clamp(+strength, 0, 1)) : 0;
    wTargetSquall = s;
    wTargetDensity = mode === "clear" ? 0 : (1 + 0.85 * s);
    weather.mode = mode;
    weather.strength = s;
    if (instant) {
      curSquall = wTargetSquall;
      curDensity = wTargetDensity;
      applyWeatherVisuals();
    }
    return weather;
  };
  function updateWeather(dt) {
    if (curSquall !== wTargetSquall || curDensity !== wTargetDensity) {
      const step = dt / 2.5;
      curSquall = curSquall < wTargetSquall ? Math.min(wTargetSquall, curSquall + step) : Math.max(wTargetSquall, curSquall - step);
      curDensity = curDensity < wTargetDensity ? Math.min(wTargetDensity, curDensity + step) : Math.max(wTargetDensity, curDensity - step);
      applyWeatherVisuals();
    }
    const effSq = snowU.uSquall.value;
    snowPhase += dt * (1 + effSq * 1.15);
    wispPhase += dt * (1 + effSq * 2.4);
    snowU.uPhase.value = snowPhase;
    wispU.uPhase.value = wispPhase;
    windPhase.addScaledVector(snowU.uWind.value, dt);
    snowU.uWindPhase.value.copy(windPhase);
  }
  /* Vignette + a hint of warm light from the sun's corner: one static see-through layer over the canvas (the browser
     composites it; no extra render pass). */
  const vignette = document.createElement("div");
  vignette.style.cssText = "position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 78% 78% at 50% 46%,rgba(20,40,110,0) 58%,rgba(20,40,110,.2) 100%),linear-gradient(140deg,rgba(255,206,140,.1),rgba(255,206,140,0) 42%)";
  U.$("stage").appendChild(vignette);

  /* ---------- Camera: smooth glide to a goal ---------- */
  const camPos = new THREE.Vector3(0, 6, 14), camLook = new THREE.Vector3(0, 1, 0), goalPos = camPos.clone(), goalLook = camLook.clone();
  /** Move the camera. snap=true jumps instantly (use after a fade). */
  E.setCamera = function (pos, look, snap) {
    goalPos.set(pos[0], pos[1], pos[2]); goalLook.set(look[0], look[1], look[2]);
    if (snap) { camPos.copy(goalPos); camLook.copy(goalLook); }
  };
  E.camSpeed = 3;
  function updateCam(dt) {
    const k = 1 - Math.exp(-dt * E.camSpeed);
    camPos.lerp(goalPos, k); camLook.lerp(goalLook, k);
    camera.position.copy(camPos); camera.lookAt(camLook);
  }

  /* ---------- Ultra: the top tier, for strong PCs only ----------
     On top of the soft look: a real sun shadow map (soft, 2048, a box that follows the camera target), a small post chain
     (half-float 4x MSAA target, soft bloom on sun, sparkle and bright snow, a gentle shoulder and grade, dither against
     sky banding), a higher pixel ratio, twice the snowfall with flakes that glint. Nothing here runs on any other tier.
     Shadows fall from the sun in the SKY (E.SUN_DIR, like the fake ground shadows), not from the light that shades the
     models, and only onto faces turned toward that sun; so the lighting of every model stays as it is.
     Every lit, solid mesh casts and receives by itself. A scene can opt out or in: E.shadowCaster(obj, false). */
  /* The shadow sun: the sky sun's compass direction, but never lower than about 33 degrees, so shadows stay shorter than
     about 1.5x the height of what casts them (the real disc sits at 21 degrees: every house would shade the whole street). */
  const shSun = new THREE.Vector3(), sdSun = { value: shSun }, hideMats = new Set();
  const shSunUpdate = () => { const S = E.SUN_DIR; shSun.set(S.x, Math.max(S.y, 0.65 * Math.hypot(S.x, S.z)), S.z).normalize(); };
  let ultraRuns = 0, ultraSlow = 0, ultraDrops = 0, ultraHold = 0, ultraGrace = 0, post = null, gpuOk = null;
  const ultraPr = () => Math.min(2, Math.max(window.devicePixelRatio || 1, 1.25));
  /** True on a graphics card that may try ultra on "auto" (WebGL2 and a discrete-class GPU by name). Chromebooks never pass. */
  E.ultraCapable = function () {
    if (gpuOk == null) {
      gpuOk = false;
      try {
        const gl = renderer.getContext(), x = renderer.capabilities.isWebGL2 && gl.getExtension("WEBGL_debug_renderer_info"), s = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : "";
        E.gpu = s;
        gpuOk = /NVIDIA|GeForce|RTX|GTX|Quadro|Radeon(\(TM\))? (RX|Pro)|Intel.*Arc|Apple M\d/i.test(s) && !/SwiftShader|llvmpipe|Basic Render|Mali|Adreno|PowerVR|GeForce (MX|GT )|\d{3}M[ ,)]/i.test(s);
      } catch (e) { gpuOk = false; }
    }
    return gpuOk;
  };
  /** A material that draws something ultra replaces (fake sun shadows): hidden while ultra is on. Returns the material. */
  E.ultraHide = function (m) { hideMats.add(m); m.visible = !shOn; m.addEventListener("dispose", () => hideMats.delete(m)); return m; };
  /** Real shadows (ultra): make obj and everything in it cast (on = true) or never cast (on = false). Lit solid meshes
      cast by default, so this is mostly for opting out (big flat ground, far scenery) or opting an unlit mesh in. */
  E.shadowCaster = function (obj, on) { obj.traverse((o) => { if (o.isMesh) { o.userData.sdSh = 1; o.castShadow = on !== false; } }); return obj; };
  function tagShadows() {
    scene.traverse((o) => {
      if (!o.isMesh || o.userData.sdTag) return;
      o.userData.sdTag = 1;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial || m.isMeshToonMaterial)) return;
      o.receiveShadow = true;
      /* casts: solid, not ground (snow relief material), and not land-sized (hills shade whole scenes and show stair steps on far slopes) */
      if (!o.userData.sdSh) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        o.castShadow = !o.userData.noShadow && !m.userData.sdGround && !m.transparent && m.opacity >= 1 && m.depthWrite && o.geometry.boundingSphere.radius * o.getWorldScale(shC).x <= SH_BIG;
      }
    });
  }
  /* The shadow box: centered a little ahead of the camera target, sized by the camera distance (in steps, so it does not
     breathe), snapped to whole texels (so shadow edges do not swim when the camera moves). */
  const SH_MAP = 2048, SH_BIG = 60, shC = new THREE.Vector3(), shR = new THREE.Vector3(), shU = new THREE.Vector3(), shM = new THREE.Matrix4();
  let shHalf = 0;
  sun.shadow.mapSize.set(SH_MAP, SH_MAP); sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.085;
  sun.shadow.updateMatrices = function () {
    shSunUpdate();
    const c = this.camera, L = shSun, want = camPos.distanceTo(camLook) * 2 + (E.ultra ? 14 : 6);
    const maxH = E.ultra ? 68 : 24;
    let h = E.ultra ? 20 : 16; while (h < want && h < maxH) h *= 1.45;
    if (h !== shHalf) { shHalf = h; c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 1; c.far = E.ultra ? 220 : 140; c.updateProjectionMatrix(); }
    shC.set(camLook.x - camPos.x, 0, camLook.z - camPos.z); const fl = shC.length();
    if (fl > 1e-4) shC.multiplyScalar(h * 0.3 / fl); shC.add(camLook);
    shR.crossVectors(E.UP, L).normalize(); shU.crossVectors(L, shR).normalize();
    const tx = 2 * h / shRes, a = Math.round(shC.dot(shR) / tx) * tx, b = Math.round(shC.dot(shU) / tx) * tx, d = shC.dot(L);
    shC.set(0, 0, 0).addScaledVector(shR, a).addScaledVector(shU, b).addScaledVector(L, d);
    c.position.copy(shC).addScaledVector(L, 110); c.up.copy(shU); c.lookAt(shC); c.updateMatrixWorld();
    shM.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this._frustum.setFromProjectionMatrix(shM);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  };
  /* The post chain (WebGL2 only; without it ultra is shadows + pixel ratio + snow). All passes are one triangle. */
  function makePost() {
    if (!renderer.capabilities.isWebGL2 || !THREE.WebGLMultisampleRenderTarget) return null;
    const hdr = !!renderer.extensions.get("EXT_color_buffer_float");
    const opt = { format: THREE.RGBAFormat, type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
    const main = new THREE.WebGLMultisampleRenderTarget(4, 4, Object.assign({}, opt, { depthBuffer: true })); main.samples = 4;
    const half = new THREE.WebGLRenderTarget(4, 4, opt), lv = [0, 1, 2].map(() => [new THREE.WebGLRenderTarget(4, 4, opt), new THREE.WebGLRenderTarget(4, 4, opt)]);
    const VS = "varying vec2 vU; void main(){ vU = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
    const mk = (fs, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, fog: false });
    /* bright pass at half size: only what is near or above white keeps anything (soft knee), very bright points are capped */
    const bright = mk("uniform sampler2D t; uniform vec2 px; varying vec2 vU; vec3 s(vec2 o){ return min(texture2D(t, vU + o * px).rgb, vec3(5.0)); }\n" +
      "void main(){ vec3 c = (s(vec2(-0.5, -0.5)) + s(vec2(0.5, -0.5)) + s(vec2(-0.5, 0.5)) + s(vec2(0.5, 0.5))) * 0.25; float y = max(c.r, max(c.g, c.b)), k = max(0.0, y - 0.92); k = k * k / (k + 0.12); gl_FragColor = vec4(c * (k / max(y, 1e-4)), 1.0); }",
      { t: { value: null }, px: { value: new THREE.Vector2() } });
    const blur = mk("uniform sampler2D t; uniform vec2 d; varying vec2 vU;\n" +
      "void main(){ vec3 c = texture2D(t, vU).rgb * 0.227027; c += (texture2D(t, vU + d * 1.384615).rgb + texture2D(t, vU - d * 1.384615).rgb) * 0.316216; c += (texture2D(t, vU + d * 3.230769).rgb + texture2D(t, vU - d * 3.230769).rgb) * 0.07027; gl_FragColor = vec4(c, 1.0); }",
      { t: { value: null }, d: { value: new THREE.Vector2() } });
    /* composite: scene + bloom, a soft shoulder so nothing clips hard, a touch of saturation and contrast, dither */
    const comp = mk("uniform sampler2D t; uniform sampler2D b1; uniform sampler2D b2; uniform sampler2D b3; uniform float bloom; varying vec2 vU;\n" +
      "void main(){ vec3 c = texture2D(t, vU).rgb; float y0 = dot(c, vec3(0.3, 0.59, 0.11));\n" +
      "  c += (texture2D(b1, vU).rgb * 0.42 + texture2D(b2, vU).rgb * 0.33 + texture2D(b3, vU).rgb * 0.25) * bloom * (1.0 - 0.75 * smoothstep(0.55, 0.92, y0));\n" +
      "  vec3 x = max(c - 0.9, 0.0); c = min(c, 0.9) + 0.1 * (1.0 - exp(-x * 10.0));\n" +
      "  float y = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(y), c, 1.06); c = mix(c, c * c * (3.0 - 2.0 * c), 0.08);\n" +
      "  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0); }",
      { t: { value: main.texture }, b1: { value: lv[0][1].texture }, b2: { value: lv[1][1].texture }, b3: { value: lv[2][1].texture }, bloom: { value: 0.72 } });
    const tri = new THREE.BufferGeometry(); tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = new THREE.Mesh(tri, bright), ps = new THREE.Scene(), pc = new THREE.Camera(); quad.frustumCulled = false; ps.add(quad);
    const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(ps, pc); };
    return {
      main, comp, all: [main, half].concat(lv[0], lv[1], lv[2]),
      size(w, h) { main.setSize(w, h); let W = Math.max(2, w >> 1), H = Math.max(2, h >> 1); half.setSize(W, H); lv.forEach((l) => { W = Math.max(2, W >> 1); H = Math.max(2, H >> 1); l[0].setSize(W, H); l[1].setSize(W, H); }); },
      run() {
        bright.uniforms.t.value = main.texture; bright.uniforms.px.value.set(1 / main.width, 1 / main.height); draw(bright, half);
        let src = half;
        for (const l of lv) {
          blur.uniforms.t.value = src.texture; blur.uniforms.d.value.set(1 / src.width, 0); draw(blur, l[0]);
          blur.uniforms.t.value = l[0].texture; blur.uniforms.d.value.set(0, 1 / l[0].height); draw(blur, l[1]);
          src = l[1];
        }
        draw(comp, null);
      }
    };
  }
  const sizeV = new THREE.Vector2();
  function sizePost() { if (post) { renderer.getDrawingBufferSize(sizeV); post.size(sizeV.x, sizeV.y); } }
  function renderUltra() {
    if (frameN++ % 12 === 0) tagShadows();
    if (!post) { renderer.render(scene, camera); return; }
    renderer.setRenderTarget(post.main); renderer.render(scene, camera); post.run();
  }
  /** Bloom strength of the ultra post chain (default 0.72). Only does something while E.ultra is on. */
  E.bloom = function (v) { if (post && v != null) post.comp.uniforms.bloom.value = v; return post ? post.comp.uniforms.bloom.value : 0; };
  /* Lightweight real-shadow toggle (1024 on "high", 2048 on "ultra") without forcing the post-processing chain. */
  function setShadows(on, hiRes) {
    on = !!on;
    const res = hiRes ? 2048 : 1024;
    const sizeChanged = on && res !== shRes;
    const stateChanged = on !== shOn;
    shOn = on; E.shadows = on;
    if (on) shRes = res;
    renderer.shadowMap.enabled = on;
    renderer.shadowMap.type = on ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.castShadow = on;
    if (on) {
      if (sizeChanged || !sun.shadow.map) {
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        sun.shadow.mapSize.set(res, res);
      }
      frameN = 0; shSunUpdate(); tagShadows();
    } else if (sun.shadow.map) {
      sun.shadow.map.dispose(); sun.shadow.map = null;
    }
    if (stateChanged) fxMats.forEach((m) => { m.needsUpdate = true; });
    hideMats.forEach((m) => { m.visible = !on; });
    if (blobMat) blobMat.opacity = on ? BLOB_ULTRA : 0.4;
  }
  E.setShadows = setShadows;
  /* Switch ultra on or off. Leaving frees the big render targets and puts every other tier's settings back untouched. */
  function ultraMode(on) {
    on = !!on; if (E.ultra === on) return;
    E.ultra = on;
    if (on && !post) post = makePost();
    setShadows(on || !!(Q[E.quality] && Q[E.quality].shadows), on);
    fxMats.forEach((m) => { m.needsUpdate = true; });
    snowU.uUltra.value = on ? 1 : 0;
    updateSnowRange();
    renderer.setPixelRatio(on ? ultraPr() : pr); resize();
    if (on) { frameN = 0; shSunUpdate(); }
    else {
      renderer.setRenderTarget(null);
      if (post) post.all.forEach((t) => t.dispose());
    }
  }

  /* ---------- Time ---------- */
  E.time = 0; E.paused = false;
  E.held = false;   // the whole game stands still behind the "turn your phone" card (phone.js); E.paused stays as the game left it
  const waits = [], updaters = [];
  /** Wait in game seconds. Stops counting while E.paused is true (e.g. during questions if a game wants that). */
  E.wait = (s) => new Promise((r) => waits.push({ t: E.time + s, r }));
  /** Run fn(dt, time) every frame until it returns "done" or E.offUpdate(fn). */
  E.onUpdate = (fn) => { updaters.push(fn); return fn; };
  E.offUpdate = (fn) => { const i = updaters.indexOf(fn); if (i >= 0) updaters.splice(i, 1); };
  /* Live updaters (multiplayer, M-3A): other children keep walking while a question card holds this child's game time
     (E.paused), so these get the real dt then too. Only a lost picture or the phone card (E.lost / E.held) stops them.
     Same contract as E.onUpdate: fn(dt, time), return "done" or E.offLiveUpdate(fn) to stop. Empty unless js/net is loaded. */
  const liveUpdaters = [];
  E.onLiveUpdate = (fn) => { liveUpdaters.push(fn); return fn; };
  E.offLiveUpdate = (fn) => { const i = liveUpdaters.indexOf(fn); if (i >= 0) liveUpdaters.splice(i, 1); };

  /* ---------- Pointer: one handler at a time (the hub or the current game) ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), tmp = new THREE.Vector3();
  E.pointerHandler = null;
  function makeEvent(e, type) {
    ndc.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return {
      type, x: e.clientX, y: e.clientY, id: e.pointerId, ray: ray.ray,
      /** Where the pointer meets the flat ground at height y (default 0). Returns a new Vector3 or null. */
      ground(y) { plane.constant = -(y || 0); return ray.ray.intersectPlane(plane, tmp) ? tmp.clone() : null; },
      /** First mesh hit among objects (searched recursively). Returns three.js intersection or null. */
      hit(objects) { const h = ray.intersectObjects(objects, true); return h[0] || null; }
    };
  }
  const cvs = renderer.domElement;
  cvs.addEventListener("pointerdown", (e) => { SD.A.unlock(); if (E.pointerHandler) { cvs.setPointerCapture(e.pointerId); E.pointerHandler(makeEvent(e, "down")); } });
  cvs.addEventListener("pointermove", (e) => { if (E.pointerHandler) E.pointerHandler(makeEvent(e, "move")); });
  cvs.addEventListener("pointerup", (e) => { if (E.pointerHandler) E.pointerHandler(makeEvent(e, "up")); });
  cvs.addEventListener("pointercancel", (e) => { if (E.pointerHandler) E.pointerHandler(makeEvent(e, "up")); });

  /** World position -> screen pixels (for floating labels). Pass `out` (any object) to fill it instead of allocating a new one.
      Also sets out.behind = true when the point is behind the camera. */
  const projV = new THREE.Vector3();
  E.toScreen = function (v, out) {
    const p = projV.copy(v).project(camera); out = out || {};
    out.x = (p.x + 1) / 2 * window.innerWidth; out.y = (1 - p.y) / 2 * window.innerHeight; out.behind = p.z > 1; return out;
  };

  /* ---------- Lost picture ----------
     The browser may take the graphics away (a weak Chromebook short of memory, an iPad with the tab in the background).
     Game time then stands still behind "One moment…". three.js uploads everything again when the graphics come back; we
     go on one quality level lower for this visit (the teacher's setting stays). E.lost says if it is gone now. */
  E.lost = false;
  let waitCard = null, waitTimer = 0, waitBack = null;
  function showWait(on) {
    if (!waitCard) {
      waitCard = document.createElement("section"); waitCard.id = "waitCard"; waitCard.className = "screen dim"; waitCard.style.zIndex = 90; waitCard.tabIndex = -1;
      waitCard.setAttribute("role", "alertdialog"); waitCard.setAttribute("aria-label", "One moment…");
      waitCard.innerHTML = '<div class="card dialog"><h2>One moment…</h2><p>The picture is coming back.</p><button type="button" class="btn green" hidden>Reload</button></div>';
      waitCard.querySelector("button").onclick = () => location.reload();
      document.body.appendChild(waitCard);
    }
    const btn = waitCard.querySelector("button");
    clearTimeout(waitTimer); btn.hidden = true;
    if (!on) { waitCard.hidden = true; if (waitBack && waitBack.isConnected) waitBack.focus({ preventScroll: true }); waitBack = null; return; }
    waitBack = document.activeElement; waitCard.hidden = false; waitCard.focus({ preventScroll: true });
    const offer = () => {
      if (document.hidden) { waitTimer = setTimeout(offer, 1000); return; }   // nobody is looking: the button can wait
      btn.hidden = false; btn.focus({ preventScroll: true });
    };
    waitTimer = setTimeout(offer, 5000);
  }
  cvs.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();   // without this the browser never gives the graphics back
    if (E.lost) return;
    E.lost = true; SD.Diag.note("graphics lost"); showWait(true);
  });
  cvs.addEventListener("webglcontextrestored", () => {   // three.js was told first and is ready again
    const autoUltra = E.ultra && E.quality === "auto";
    ultraDrops = 3;      // no climbing back to ultra in this visit
    try { if (autoUltra) ultraMode(false); else E.applyQuality({ ultra: "high", high: "auto" }[E.quality] || "low"); }
    catch (e) { SD.Diag.caught("graphics back", e); }
    E.lost = false; SD.Diag.note("graphics back");   // the card goes once a frame is drawn
  });

  /* ---------- Watchdog: a pause that nothing on the screen explains ends by itself ---------- */
  const PAUSE_MAX = 60;
  let quiet = 0, quietSeen = 0;
  const dialogUp = () => SD.Q.isOpen() || Array.from(document.querySelectorAll('.screen,.side,#saveNotice,[role="dialog"]:not(#townCard):not(#audioMixer)')).some((el) => !el.hidden && el.getClientRects().length > 0);
  function watchPause(raw) {
    if (!E.paused || E.lost || E.held) { quiet = quietSeen = 0; return; }
    quiet += Math.min(1, raw);
    if (quiet - quietSeen < 1) return;   // looks at the page once a second
    quietSeen = quiet;
    if (dialogUp()) quiet = quietSeen = 0;
    else if (quiet > PAUSE_MAX) { quiet = quietSeen = 0; SD.Diag.note("pause without a dialog"); E.paused = false; }
  }

  /* ---------- Main loop ---------- */
  let last = performance.now(), slowSum = 0, slowN = 0, slowRuns = 0, fastRuns = 0, basePr = 1, frameN = 0;
  let climbedAt = -1e9, climbHold = 0, bounces = 0;   // "auto": when it last climbed, until when it may not, and how often a climb did not hold
  renderer.info.autoReset = false;   // counted per frame here, so the numbers cover the shadow and post passes too
  E.fps = 60;
  /* Nothing that throws may stop the picture or the other updaters: each has its own catch, and the frame is always drawn. */
  /* Art kit (js/core/kit_loader.js, off unless ?kit=1): its shared clay uniforms follow this engine's quality level,
     look and clock. Nothing happens while SD.Kit is absent, off or not loaded yet; a preset is only re-sent when the
     look's name, the quality or the kit's shared uniforms change, so this costs no allocation in a normal frame. */
  const KIT_LOOK = { morning: "morning", midday: "midday", afternoon: "golden", twilight: "twilight", dusk: "twilight" };
  let kitShared = null, kitLook = "", kitTier = "";
  function kitSync() {
    const K = SD.Kit;
    if (!K || !K.enabled) return;
    try {
      const tier = E.lite || E.quality === "low" ? "low" : "high";
      if (tier !== kitTier && typeof K.setQuality === "function") { kitTier = tier; K.setQuality(tier); }
      if (!K.shared) return;
      const look = E.indoor ? "indoors" : KIT_LOOK[envName] || "";   // "" = the kit's own default look (palette.day)
      if (K.shared !== kitShared || look !== kitLook) {
        if (typeof K.setPreset === "function" && K.setPreset(look || null)) { kitShared = K.shared; kitLook = look; }
      }
      if (typeof K.setTime === "function") K.setTime(uTime.value);
    } catch (e) { kitShared = K.shared; kitLook = E.indoor ? "indoors" : KIT_LOOK[envName] || ""; SD.Diag.caught("kit", e); }
  }
  E.kitSync = kitSync;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;
    try { tick(raw, dt); } catch (e) { SD.Diag.caught("frame", e); }
    if (E.lost) return;
    try { draw(); if (waitCard && !waitCard.hidden) showWait(false); } catch (e) { SD.Diag.caught("draw", e); }
  }
  function tick(raw, dt) {
    // Auto quality. Frames longer than 0.25 s (hidden/background tab, a load hitch) and hidden pages are ignored, so a
    // throttled background tab never downgrades the game. Two slow 2-second windows in a row step quality down; three
    // fast windows in a row step it back up, so a temporary slowdown is not permanent.
    // The step down follows the measured rate (G-56): drawing time goes with the number of dots, so the picture scale goes
    // straight to where about 33 a second can be expected, not a tenth every four seconds. At the smallest scale the soft
    // look goes as soon as 30 is still not reached (E.lite: the next scene is built with the light trees).
    // It must not swing. A climb that is followed by a step down within 20 s did not hold. Each such bounce doubles the wait
    // before the next climb (60 s, 120 s), and after the third the level stays for this visit.
    if (raw > 0.25 || document.hidden) { slowSum = 0; slowN = 0; }
    else { slowSum += raw; slowN++; }
    if (slowSum > 2) {
      E.fps = slowN / slowSum;
      const auto = E.quality === "auto";
      if (auto && E.ultra) {
        // "auto" inside ultra: two windows in a row under 45 fps (4 s) and it is back to the normal look. Each drop makes
        // the next climb wait longer; after three drops it stays out for this visit. Windows right after a scene change don't count.
        slowRuns = fastRuns = 0;
        if (E.fps >= 45 || uTime.value < ultraGrace) ultraSlow = 0;
        else if (++ultraSlow >= 2) { ultraSlow = ultraRuns = 0; ultraDrops++; ultraHold = uTime.value + 30 * ultraDrops; ultraMode(false); }
      } else if (auto && E.fps < 29.5) {
        fastRuns = 0; ultraRuns = 0;
        if (++slowRuns >= 2) {
          slowRuns = 0;
          if (uTime.value - climbedAt < 20) { bounces++; climbHold = uTime.value + 30 * (1 << bounces); }
          climbedAt = -1e9;
          if (pr > 0.655) { pr = Math.max(0.65, Math.round(Math.min(pr - 0.1, pr * Math.sqrt(E.fps / 33)) * 100) / 100); renderer.setPixelRatio(pr); resize(); }
          else if (E.fx) setFx(false);   // last resort on "auto": the plain look, if 30 is still out of reach at 0.65 PR
        }
      } else if (auto && E.fps > 48) {
        slowRuns = 0;
        if (++fastRuns >= 3) {
          fastRuns = 0;
          if (bounces < 3 && uTime.value >= climbHold) {
            if (!E.fx) { setFx(true); climbedAt = uTime.value; }
            else if (pr < basePr - 0.005) { pr = Math.min(basePr, Math.round((pr + 0.1) * 100) / 100); renderer.setPixelRatio(pr); resize(); climbedAt = uTime.value; }
          }
        }
        // The climb to ultra: a strong graphics card only (E.ultraCapable), the soft look at full pixel ratio, and
        // four windows in a row (8 s) above 55 fps.
        if (E.fps > 55 && E.fx && pr >= basePr - 0.005 && ultraDrops < 3 && uTime.value > ultraHold && E.ultraCapable()) { if (++ultraRuns >= 4) { ultraRuns = 0; ultraGrace = uTime.value + 5; ultraMode(true); } }
        else ultraRuns = 0;
      } else { slowRuns = 0; fastRuns = 0; ultraRuns = 0; }
      slowSum = 0; slowN = 0;
    }
    watchPause(raw);
    if (!E.paused && !E.lost && !E.held) {
      E.time += dt;
      for (let i = waits.length - 1; i >= 0; i--) if (waits[i].t <= E.time) { const w = waits.splice(i, 1)[0]; try { w.r(); } catch (e) { SD.Diag.caught("timer", e); } }
      if (todOn) { todT = E.worldClock.sky; applyTimeOfDay(todT); }
    }
    for (let i = updaters.length - 1; i >= 0; i--) {
      const fn = updaters[i]; if (!fn) continue;   // one that ran before took others off the list
      try { if (fn(E.paused || E.lost || E.held ? 0 : dt, E.time) === "done") E.offUpdate(fn); } catch (e) { SD.Diag.caught("updater", e); }
    }
    if (liveUpdaters.length) {
      const liveDt = (E.lost || E.held) ? 0 : dt;
      for (let i = liveUpdaters.length - 1; i >= 0; i--) {
        const fn = liveUpdaters[i]; if (!fn) continue;
        try { if (fn(liveDt, E.time) === "done") E.offLiveUpdate(fn); } catch (e) { SD.Diag.caught("live updater", e); }
      }
    }
    uTime.value += dt;
    sdSunDirU.value.copy(sun.position).normalize();
    updateWeather(dt);
    skyU.shift.value = uTime.value * 0.0012;
    const skyNow = E.fx ? skyFull : E.nightFactor.value > 0.2 ? skyDark : skyDay;   // the stars only show past 0.2, so the change cannot be seen
    if (sky.material !== skyNow) sky.material = skyNow;
    updateCam(dt);
    sky.position.copy(camera.position);
    const aurShow = !E.indoor && E.fx && !reduceMotion && E.nightFactor.value > 0.22;
    aurora.visible = aurShow;
    if (aurShow) {
      aurora.position.copy(camera.position);
      const af = Math.min(1, Math.max(0, (E.nightFactor.value - 0.22) / 0.45));
      auroraU.uAlpha.value = af * af * (3 - 2 * af) * 0.68;
    }
    if (sunGlow.visible) sunGlow.position.copy(camera.position).addScaledVector(E.SUN_DIR, 230);
    kitSync();
  }
  function draw() {
    renderer.info.reset();
    if (E.ultra) renderUltra();
    else { if (shOn && frameN++ % 12 === 0) tagShadows(); renderer.render(scene, camera); }
  }
  E.start = function () { E.applyQuality((SD.save && SD.save.settings.quality) || "auto"); extras(E.fx); requestAnimationFrame(frame); };
})(window.SD);
