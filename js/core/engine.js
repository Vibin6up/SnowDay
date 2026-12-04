/* Snow Day core: the one renderer, scene, camera and main loop every screen shares.
   Games never create their own renderer. They add things to E.world (cleared between games). */
(function (SD) {
  "use strict";
  const U = SD.U, E = { ok: !!window.THREE };
  SD.E = E;
  if (!E.ok) return;

  /* ---------- Renderer ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(window.innerWidth, window.innerHeight);
  U.$("stage").appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);
  E.renderer = renderer; E.scene = scene; E.camera = camera; E.UP = new THREE.Vector3(0, 1, 0);

  /* Quality: "auto" starts at pixel ratio 1 and steps down if frames are slow. "low" (Fastest) is for the slowest
     Chromebooks: plain Lambert materials, no sparkle, fewer snowflakes. "auto" and "high" get the soft look (E.fx).
     "ultra" is for strong PCs only (see "Ultra" below): real sun shadows, bloom, 4x MSAA, sharper pixels, more snow.
     "auto" climbs into it by itself on a strong graphics card and leaves it at the first lasting dip (E.ultra says if it is on). */
  const Q = { auto: { pr: 1, snow: 520, fx: true }, low: { pr: 0.7, snow: 180, fx: false }, high: { pr: 1.5, snow: 800, fx: true }, ultra: { pr: 2, snow: 1600, fx: true, ultra: true } };
  let pr = 1;
  E.fx = true; E.quality = "auto"; E.ultra = false;
  const reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  E.reduceMotion = reduceMotion;
  function setFx(on) { if (E.fx !== on) { E.fx = on; fxMats.forEach((m) => { m.needsUpdate = true; }); applyEnv(); } extras(on); }
  /* Extras of the soft look (off on the plain tier): sun glow, ground wisps, screen vignette. */
  function extras(on) { sunGlow.visible = on; wisps.visible = on && !reduceMotion; vignette.style.display = on ? "block" : "none"; snowU.uFx.value = on ? 1 : 0; }
  E.applyQuality = function (name) {
    const q = Q[name] || Q.auto; E.quality = Q[name] ? name : "auto";
    ultraMode(false); ultraRuns = ultraSlow = 0;
    pr = basePr = Math.min(window.devicePixelRatio || 1, q.pr); slowRuns = fastRuns = 0;
    renderer.setPixelRatio(pr); resize();
    snow.geometry.setDrawRange(0, q.snow);
    setFx(q.fx);
    if (q.ultra) ultraMode(true);
  };
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    if (E.ultra) sizePost();
    uSnowScale.value = window.innerHeight * (E.ultra ? ultraPr() : pr) / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
  window.addEventListener("resize", resize);

  /* ---------- Sky, fog, light: a cozy winter morning (warm low sun, cool blue shade) ---------- */
  E.SKY_TOP = 0x4f9be6; E.SKY_LOW = 0xe4effb;
  const uTime = { value: 0 }, uSnowScale = { value: 1000 };
  E.uTime = uTime; E.uPointScale = uSnowScale;
  E.SUN_DIR = new THREE.Vector3(-0.56, 0.36, -0.75).normalize();   // where the sun disc sits in the sky
  /* Clouds are painted once on a canvas and scrolled sideways: one texture read per sky pixel. */
  const cloudTex = E_canvas(1024, 256, (g, w, h) => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const puff = (x, y, r, col) => { for (const dx of [0, -w, w]) { const gr = g.createRadialGradient(x + dx, y, r * 0.35, x + dx, y, r); gr.addColorStop(0, col + "1)"); gr.addColorStop(0.75, col + ".85)"); gr.addColorStop(1, col + "0)"); g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y, r, 0, 7); g.fill(); } };
    for (let i = 0; i < 7; i++) {
      const cx = (i + 0.2 + rnd() * 0.6) * w / 7, cy = h * (0.3 + rnd() * 0.5), sz = 11 + rnd() * 11, n = 3 + Math.floor(rnd() * 3), ps = [];
      for (let j = 0; j < n; j++) { const t = n > 1 ? j / (n - 1) - 0.5 : 0; ps.push([cx + t * sz * n * 0.85, cy - (0.25 - t * t) * sz * 1.5 * (0.6 + rnd() * 0.8), sz * (0.75 + rnd() * 0.5)]); }
      ps.forEach(([x, y, r]) => puff(x, y + r * 0.3, r, "rgba(186,208,240,"));   // cool underside
      ps.forEach(([x, y, r]) => puff(x, y, r * 0.94, "rgba(255,255,255,"));
      g.globalAlpha = 0.45; ps.forEach(([x, y, r]) => puff(x - r * 0.15, y - r * 0.35, r * 0.55, "rgba(255,247,230,")); g.globalAlpha = 1;   // sunlit tops
    }
    // flat-ish bottoms fade out
    g.globalCompositeOperation = "destination-in"; const fd = g.createLinearGradient(0, 0, 0, h); fd.addColorStop(0, "rgba(0,0,0,0)"); fd.addColorStop(0.12, "rgba(0,0,0,1)"); fd.addColorStop(0.86, "rgba(0,0,0,1)"); fd.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = fd; g.fillRect(0, 0, w, h);
  });
  cloudTex.wrapS = THREE.RepeatWrapping; cloudTex.minFilter = THREE.LinearFilter; cloudTex.generateMipmaps = false; cloudTex.flipY = false;
  const skyU = { top: { value: new THREE.Color(E.SKY_TOP) }, mid: { value: new THREE.Color(0xa9d4f7) }, low: { value: new THREE.Color(E.SKY_LOW) }, sunDir: { value: E.SUN_DIR }, clouds: { value: cloudTex }, shift: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false,
    vertexShader: "varying vec3 vD; varying vec2 vU; void main(){ vD = position; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; uniform sampler2D clouds; uniform float shift;",
      "varying vec3 vD; varying vec2 vU;",
      "void main(){",
      "  vec3 d = normalize(vD); float h = d.y;",
      "  vec3 c = mix(low, mid, smoothstep(-0.02, 0.2, h)); c = mix(c, top, smoothstep(0.14, 0.7, h));",
      "  float s = max(dot(d, sunDir), 0.0);",
      "  c += vec3(1.0, 0.8, 0.52) * (pow(s, 6.0) * 0.13 + pow(s, 40.0) * 0.3);",
      "  c += vec3(1.0, 0.72, 0.5) * (s * s * s * 0.2 * (1.0 - smoothstep(0.0, 0.34, h)));",
      "  float cv = (vU.y - 0.515) / 0.17;",
      "  vec4 cl = texture2D(clouds, vec2(vU.x * 3.0 + shift, 1.0 - cv)) * step(0.0, cv) * step(cv, 1.0);",
      "  c = mix(c, cl.rgb + vec3(0.1, 0.06, 0.0) * pow(s, 4.0), cl.a * 0.92);",
      "  c += vec3(1.0, 0.95, 0.8) * smoothstep(0.9984, 0.9992, s) + vec3(1.0, 0.9, 0.7) * pow(s, 400.0) * 0.6;",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"].join("\n")
  }));
  sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  E.sky = sky;
  /* Fog: a light sky-blue haze that starts far out, so the sky and the mountains show over roofs and slopes. The values
     come from the environment preset (E.env, below). */
  const FOG = [0xd2e5f9, 50, 190], fog = new THREE.Fog(FOG[0], FOG[1], FOG[2]);
  scene.fog = fog;
  /** Change the fog for a game: color (hex or null to keep), near, far (null keeps). Games may also set E.scene.fog directly. */
  E.setFog = function (color, near, far) {
    if (scene.fog !== fog) scene.fog = fog;
    if (color != null) fog.color.set(color);
    if (near != null) fog.near = near;
    if (far != null) fog.far = far;
    return fog;
  };
  /** Back to the current environment's haze (see E.env). */
  E.resetFog = function () { scene.fog = fog; fog.color.set(FOG[0]); fog.near = FOG[1]; fog.far = FOG[2]; return fog; };
  const hemi = new THREE.HemisphereLight(0xdcebff, 0x9db2de, 0.66); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6c0, 0.56); sun.position.set(-7, 11, 8); scene.add(sun);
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
       plain {..}                overrides for the plain-Lambert tier ("Fastest"), which has no snow tone curve */
  const ENVS = {
    day: { skyTop: 0x4f9be6, skyMid: 0xa9d4f7, skyLow: 0xdcebfb, sunDir: [-0.56, 0.36, -0.75], fog: 0xd2e5f9, fogNear: 50, fogFar: 190,
      hemiSky: 0xdcebff, hemiGround: 0x9db2de, hemi: 0.66, sunColor: 0xffe6c0, sun: 0.56, sunPos: [-7, 11, 8],
      snowShade: 0xd3e1f5, shadow: 0x8198c6, glow: 0.55, plain: { hemiGround: 0xb6c7e8, hemi: 0.72 } },
    dusk: { skyTop: 0x4863b4, skyMid: 0xf2b39a, skyLow: 0xffdcb8, sunDir: [-0.62, 0.13, -0.77], fog: 0xf0d6cf, fogNear: 45, fogFar: 170,
      hemiSky: 0xcfd3f6, hemiGround: 0x9391c6, hemi: 0.6, sunColor: 0xffc48a, sun: 0.62, sunPos: [-10, 6, 7],
      snowShade: 0xd9d4ec, shadow: 0x8587b6, glow: 0.8, plain: { hemiGround: 0xa9a7d4, hemi: 0.66 } }
  };
  E.ENVS = ENVS;
  /** Shared uniforms the preset drives: shaded-snow color (soft materials) and fake-shadow tint (SD.Scenery shadows). */
  /** Slides the snow relief and sparkle over the ground (world x, z), for a game that fakes travel by scrolling its ground
      texture under a still camera: add the distance moved each frame. E.clearWorld() sets it back to 0, 0. */
  E.snowScroll = { value: new THREE.Vector2() };
  E.snowShade = { value: new THREE.Color(ENVS.day.snowShade) }; E.shadowTint = { value: new THREE.Color(ENVS.day.shadow) };
  /** Ultra: what a real sun shadow multiplies the lit color with (the shadow tint, lightened). */
  E.shadowCol = { value: new THREE.Color(0xffffff) };
  let envName = "day", envCur = Object.assign({}, ENVS.day);
  function applyEnv() {
    const v = E.fx || !envCur.plain ? envCur : Object.assign({}, envCur, envCur.plain);
    skyU.top.value.set(v.skyTop); skyU.mid.value.set(v.skyMid); skyU.low.value.set(v.skyLow); E.SKY_TOP = v.skyTop; E.SKY_LOW = v.skyLow;
    E.SUN_DIR.set(v.sunDir[0], v.sunDir[1], v.sunDir[2]).normalize();
    FOG[0] = v.fog; FOG[1] = v.fogNear; FOG[2] = v.fogFar; E.resetFog();
    hemi.color.set(v.hemiSky); hemi.groundColor.set(v.hemiGround); hemi.intensity = v.hemi;
    sun.color.set(v.sunColor); sun.intensity = v.sun; sun.position.set(v.sunPos[0], v.sunPos[1], v.sunPos[2]);
    E.snowShade.value.set(v.snowShade); E.shadowTint.value.set(v.shadow);
    E.shadowCol.value.set(0xffffff).lerp(E.shadowTint.value, 0.46);
    if (blobMat) blobMat.color.copy(E.shadowTint.value).multiplyScalar(0.62);
    if (E.sunGlow) E.sunGlow.material.opacity = v.glow;
  }
  /** The shared look. E.env() returns the current values (a copy, with .name). E.env("day") applies a preset ("day" is
      the default; "dusk" exists for later). E.env("day", { fogFar: 300 }) applies a preset with some values changed;
      E.env({ fogFar: 300 }) changes values of the current one. E.clearWorld() puts "day" back, so a scene never
      has to restore anything. Unknown preset names fall back to "day". */
  E.env = function (name, overrides) {
    if (name && typeof name === "object") { overrides = name; name = null; }
    if (name || overrides) {
      if (name) envName = ENVS[name] ? name : "day";
      envCur = Object.assign({}, name ? ENVS[envName] : envCur, overrides || {});
      applyEnv();
    }
    const out = Object.assign({ name: envName }, envCur); out.sunDir = out.sunDir.slice(); out.sunPos = out.sunPos.slice(); return out;
  };

  /* ---------- Materials (cached: share them, never dispose them) ---------- */
  const cache = {}, fxMats = new Set();
  const SNOWY = { 0xf4f9ff: 1, 0xdde9f7: 1 };
  /* The soft look: MeshLambertMaterial (per-vertex light, the cheapest lit material) patched with
     wrap lighting (soft shadow edge), a cool sky rim on silhouettes, and optional sparkle for snow.
     All extra light math runs per vertex; only sparkle adds a few fragment instructions. */
  const VTX = [
    "#include <lights_lambert_vertex>",
    "#if NUM_DIR_LIGHTS > 0",
    "{ vec3 sdL = directionalLights[0].direction; vec3 sdC = directionalLights[0].color * PI;",
    "  #ifdef SD_ULTRA",   // real shadows land only on faces turned toward the sun in the sky; faces turned away keep the soft look
    "  sdSF = smoothstep(0.1, 0.42, dot(geometry.normal, normalize((viewMatrix * vec4(sdSun, 0.0)).xyz)));",
    "  #endif",
    "  float sdN = dot(geometry.normal, sdL);",
    "  float sdW = saturate((sdN + 0.45) / 1.45); sdW = sdW * sdW * (3.0 - 2.0 * sdW);",
    "  vLightFront += (sdW - saturate(sdN)) * sdC;",
    "  float sdF = 1.0 - saturate(abs(dot(geometry.normal, geometry.viewDir)));",
    "  vec3 sdR = SD_RIMC * (SD_RIM * sdF * sdF * sdF * saturate(1.7 + mvPosition.z * 0.035) * (0.55 + 0.45 * saturate(sdN + 0.5)) * PI);",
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
    "  #ifdef USE_COLOR",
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
    "#ifdef SD_WPOS",
    "  sdWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
    "#endif"].join("\n");
  const FRAG = [
    "#ifdef SD_WPOS",
    "{ float sdDist = length(cameraPosition - sdWPos); vec2 sdG = sdWPos.xz + sdScroll;",
    "#ifdef SD_DETAIL",
    /* snow surface: broad dunes (R, one tile per 32 units) and fine wind ripples (G, fading with distance), both baked as
       light-from-the-left shading. Lit slopes go a touch warm and bright, hollows go blue. Two texture reads. */
    "  float sdA = texture2D(sdSnowTex, sdG * 0.031).r - 0.5;",
    "  float sdB = (texture2D(sdSnowTex, sdG * 0.19).g - 0.5) * (1.0 - smoothstep(12.0, 46.0, sdDist));",
    "  outgoingLight *= 1.0 + (sdA * 1.1 + sdB * 0.3) * vec3(0.27, 0.2, 0.11);",
    "#endif",
    "#ifdef SD_SPARKLE",
    "  vec2 sdP = sdG * 7.0 + sdWPos.y * vec2(5.0, 3.0); vec2 sdI = floor(sdP);",
    "  float sdH = fract(sin(dot(sdI, vec2(12.9898, 78.233))) * 43758.5453);",
    "  vec2 sdD = abs(fract(sdP) - 0.5);",
    "  float sdS = max(0.0, 1.0 - (sdD.x + sdD.y) * 5.0 - min(sdD.x, sdD.y) * 30.0);",          // tiny 4-point star
    "  float sdT = 0.5 + 0.5 * sin(sdTime * (1.0 + sdH * 2.5) + sdH * 60.0 + dot(cameraPosition, vec3(1.3, 0.7, 1.1)));",
    "#ifdef SD_ULTRA",   // more glints, bright enough to bloom
    "  outgoingLight += step(0.82, sdH) * sdS * sdT * sdT * (1.0 - smoothstep(22.0, 60.0, sdDist)) * 3.2;",
    "#else",
    "  outgoingLight += step(0.9, sdH) * sdS * sdT * sdT * (1.0 - smoothstep(18.0, 42.0, sdDist)) * 1.6;",
    "#endif",
    "#endif",
    "}",
    "#endif",
    "#include <envmap_fragment>"].join("\n");
  /* Per-vertex tone: soft shoulder above `knee`, overall exposure `expo`, lift dark areas toward `shade`; s = how much (0..1). */
  const TONE = "vec3 sdTone(vec3 T, float s, float knee, float expo, vec3 shade){ float y = dot(T, vec3(0.3, 0.59, 0.11));" +
    " float q = y > knee ? (knee + (y - knee) * 0.32) / y : 1.0; vec3 o = T * (q * expo); o = max(o, shade * (0.92 - 0.12 * clamp(1.0 - y, 0.0, 1.0))); return mix(T, o, s); }\n";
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
  /* Tileable snow relief, baked as shading (0.5 = flat): R = broad dunes and hollows, G = wind ripples. */
  let snowTex = null;
  function snowDetail() {
    if (snowTex) return snowTex;
    const N = 256, T = Math.PI * 2, hA = new Float32Array(N * N), hB = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * T, v = y / N * T, i = y * N + x;
      hA[i] = 0.5 * Math.sin(u + 2 * v + 1.3) + 0.36 * Math.sin(2 * u - v + 0.4) + 0.3 * Math.sin(3 * u + v + 2.1) * Math.sin(u - 3 * v + 0.7) + 0.16 * Math.sin(4 * v - 2 * u + 3) + 0.1 * Math.sin(5 * u + 3 * v);
      hB[i] = Math.sin(9 * u + 3 * v + 2.2 * Math.sin(2 * v + u) + 1.5 * Math.sin(3 * u - 2 * v)) * (0.6 + 0.4 * Math.sin(u + 2 * v + 1)) + 0.3 * Math.sin(17 * u + 6 * v + 2 * Math.sin(3 * v));
    }
    const sh = (h, x, y, k, hol) => { const X = (x + 1) % N, X0 = (x + N - 1) % N, Y = (y + 1) % N, Y0 = (y + N - 1) % N; return ((h[y * N + X] - h[y * N + X0]) * 0.85 + (h[Y * N + x] - h[Y0 * N + x]) * 0.5) * k + h[y * N + x] * hol; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = U.clamp(128 + sh(hA, x, y, 14, 0.22) * 127, 0, 255); d[i + 1] = U.clamp(128 + sh(hB, x, y, 1.5, 0.12) * 127, 0, 255); d[i + 2] = 128; d[i + 3] = 255; }
    snowTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping; snowTex.magFilter = THREE.LinearFilter; snowTex.minFilter = THREE.LinearMipmapLinearFilter; snowTex.generateMipmaps = true; snowTex.needsUpdate = true;
    return snowTex;
  }
  /** Give any MeshLambertMaterial the soft look. fx: { rim: 0..2 (default 1), fill: 0..0.6 soft light from the camera side (default 0.08), sparkle: bool,
      skin: bool (warm rim, warm ground bounce, camera key light E.skinKey), snow: bool (tone curve for white snow; vertex-colored materials detect white by themselves),
      detail: bool (snow surface relief: dunes, hollows and wind ripples laid over world x/z; for ground and drifts) }. Returns the material. */
  E.soft = function (m, fx) {
    fx = fx || {};
    const rim = fx.rim == null ? 1 : +fx.rim, fill = fx.fill == null ? 0.08 : +fx.fill, sp = !!fx.sparkle, skin = !!fx.skin, sn = fx.snow ? 1 : 0, det = !!fx.detail, wp = sp || det;
    m.onBeforeCompile = function (sh) {
      if (!E.fx) return;
      sh.uniforms.sdTime = uTime; sh.uniforms.sdShade = E.snowShade; sh.uniforms.sdScroll = E.snowScroll;
      if (skin) sh.uniforms.sdKey = E.skinKey;
      if (det) sh.uniforms.sdSnowTex = { value: snowDetail() };
      sh.vertexShader = (wp ? "#define SD_WPOS\nvarying vec3 sdWPos;\n" : "") + (skin ? "#define SD_SKIN\nuniform float sdKey;\n#define SD_RIMC vec3(1.0, 0.84, 0.7)\n" : "#define SD_RIMC vec3(0.62, 0.78, 1.0)\n") +
        "uniform vec3 sdShade;\n#define SD_SNOW " + sn.toFixed(1) + "\n#define SD_RIM " + (rim * 0.3).toFixed(3) + "\n#define SD_FILL " + fill.toFixed(3) + "\n" + TONE + sh.vertexShader.replace("#include <lights_lambert_vertex>", VTX);
      if (E.ultra) {
        sh.uniforms.sdSun = sdSun; sh.uniforms.sdShCol = E.shadowCol;
        sh.vertexShader = "#define SD_ULTRA\nuniform vec3 sdSun;\nvarying float sdSF;\n" + sh.vertexShader;
        sh.fragmentShader = "#define SD_ULTRA\n#define SD_SHK " + (skin ? "0.5" : "1.0") + "\nuniform vec3 sdShCol;\nvarying float sdSF;\n" +
          sh.fragmentShader.replace("* getShadowMask();", "* sdShadow();").replace("#include <shadowmask_pars_fragment>", "#include <shadowmask_pars_fragment>\n" + SHFN);
      }
      if (wp) sh.fragmentShader = "#define SD_WPOS\n" + (sp ? "#define SD_SPARKLE\n" : "") + (det ? "#define SD_DETAIL\nuniform sampler2D sdSnowTex;\n" : "") + "varying vec3 sdWPos;\nuniform float sdTime;\nuniform vec2 sdScroll;\n" + sh.fragmentShader.replace("#include <envmap_fragment>", FRAG);
    };
    m.customProgramCacheKey = function () { return E.fx ? (E.ultra ? "U" : "") + "sd" + rim + "/" + fill + sp + (skin ? "k" : "") + sn + (det ? "d" : "") : "plain"; };
    fxMats.add(m); m.addEventListener("dispose", () => fxMats.delete(m));
    if (det) m.userData.sdGround = true;   // snow relief = ground, slopes, drifts: receives real shadows (ultra), casts none
    return m;
  };
  /** Matte lit material: the entry point for the shared look. Normal three.js options, plus
      rim (0..2, sky glow on edges; 0 for big flat ground), fill (0..0.5, soft light from the camera side),
      sparkle (true/false; snow colors sparkle by default), skin (true: the kid's skin lighting), snow (tone curve; default for snow colors),
      detail (true: snow surface relief for ground and drifts, see E.soft). */
  E.mat = function (color, opts) {
    const k = "l" + color + (opts ? JSON.stringify(opts) : "");
    if (!cache[k]) {
      const o = Object.assign({ color }, opts || {}), fx = { rim: o.rim, fill: o.fill, sparkle: o.sparkle == null ? !!SNOWY[color] && !o.transparent : o.sparkle, skin: o.skin, snow: o.snow == null ? !!SNOWY[color] : o.snow, detail: o.detail };
      delete o.rim; delete o.sparkle; delete o.fill; delete o.skin; delete o.snow; delete o.detail;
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
  E.mesh = function (geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; };
  /** Canvas texture for signs, faces, labels. draw(ctx, w, h). */
  function E_canvas(w, h, draw) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); const t = new THREE.CanvasTexture(cv); t.sdCanvas = cv; return t; }
  E.canvasTex = E_canvas;
  /** Soft dark blob under characters and objects (no real shadows: too slow on Chromebooks). */
  let blobMat = null; const BLOB_ULTRA = 0.15;   // ultra: only a faint contact shadow, the real one does the rest
  E.blobMat = function () {
    if (!blobMat) {
      const t = E_canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      /* a soft grey-blue (62% of the shadow tint): the old saturated blue read as paint on the snow */
      blobMat = new THREE.MeshBasicMaterial({ color: E.shadowTint.value.clone().multiplyScalar(0.62), map: t, transparent: true, opacity: E.ultra ? BLOB_ULTRA : 0.4, depthWrite: false }); blobMat.userData.shared = true; t.userData = { shared: true };
    }
    return blobMat;
  };
  E.blobShadow = function (r) {
    const m = new THREE.Mesh(E.geo("blob", () => new THREE.CircleGeometry(1.25, 20)), E.blobMat());
    m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.scale.setScalar(r || 0.6); m.renderOrder = 1; return m;
  };

  /** Merge many small static parts into ONE geometry (one draw call) with baked vertex colors.
      parts: [{ g: geometry, c: 0xcolor, c2: 0xcolorAtTop (optional gradient), ao: 0..1 (darken toward the part's bottom),
                p: [x,y,z], r: [rx,ry,rz], s: number | [sx,sy,sz], m: Matrix4 (instead of p/r/s), f(color, x, y, z): tweak a vertex color }]
      Draw it with E.mat(0xffffff, { vertexColors: true }). */
  E.merge = function (parts) {
    const P = [], N = [], C = [], UV = [], I = [];
    const m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), q = new THREE.Quaternion(), eu = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), v = new THREE.Vector3(), ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color();
    let base = 0;
    parts.forEach((pt) => {
      const g = pt.g, gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv, gc = g.attributes.color, p = pt.p || [0, 0, 0], r = pt.r || [0, 0, 0], s = pt.s == null ? 1 : pt.s;
      pos.set(p[0], p[1], p[2]); q.setFromEuler(eu.set(r[0], r[1], r[2])); if (typeof s === "number") scl.set(s, s, s); else scl.set(s[0], s[1], s[2]);
      if (pt.m) m4.copy(pt.m); else m4.compose(pos, q, scl);
      n3.getNormalMatrix(m4);
      if (!g.boundingBox) g.computeBoundingBox();
      const y0 = g.boundingBox.min.y, yr = Math.max(1e-6, g.boundingBox.max.y - y0), ao = pt.ao || 0;
      ca.set(pt.c == null ? 0xffffff : pt.c); cb.set(pt.c2 == null ? ca : pt.c2);
      for (let i = 0; i < gp.count; i++) {
        const t = (gp.getY(i) - y0) / yr;
        v.fromBufferAttribute(gp, i).applyMatrix4(m4); P.push(v.x, v.y, v.z);
        if (gn) { v.fromBufferAttribute(gn, i).applyMatrix3(n3).normalize(); N.push(v.x, v.y, v.z); } else N.push(0, 1, 0);
        cc.copy(ca).lerp(cb, t).multiplyScalar(1 - ao * (1 - t) * (1 - t));
        if (pt.f) pt.f(cc, gp.getX(i), gp.getY(i), gp.getZ(i));
        if (gc) { cc.r *= gc.getX(i); cc.g *= gc.getY(i); cc.b *= gc.getZ(i); }
        C.push(cc.r, cc.g, cc.b);
        if (gu) UV.push(gu.getX(i), gu.getY(i)); else UV.push(0, 0);
      }
      if (g.index) { const ix = g.index; for (let i = 0; i < ix.count; i++) I.push(base + ix.getX(i)); } else for (let i = 0; i < gp.count; i++) I.push(base + i);
      base += gp.count;
      if (!g.userData.shared) g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); out.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
    out.setIndex(I); return out;
  };
  /** The shared material for E.merge geometry (vertex colors carry the color). */
  E.vmat = function (opts) { return E.mat(0xffffff, Object.assign({ vertexColors: true }, opts || {})); };
  /** Run fn(dt, time) every frame for as long as obj is in the scene (stops by itself when the world is cleared). */
  E.animate = function (obj, fn) {
    let seen = false;
    E.onUpdate((dt, t) => { let o = obj; while (o.parent) o = o.parent; if (o !== scene) return seen ? "done" : undefined; seen = true; fn(dt, t); });
  };

  /** Free everything inside obj that isn't shared. */
  E.dispose = function (obj) {
    obj.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach((m) => { if (!m.userData.shared) { if (m.map) m.map.dispose(); m.dispose(); } });
    });
    if (obj.parent) obj.parent.remove(obj);
  };

  /* ---------- The world group: hub or one game at a time ---------- */
  E.world = new THREE.Group(); scene.add(E.world);
  /** Empty the world for the next scene and put the default look back (E.env("day")): sky, sun, fog, lights. */
  E.clearWorld = function () { E.dispose(E.world); E.world = new THREE.Group(); scene.add(E.world); E.snowScroll.value.set(0, 0); E.env("day"); ultraSlow = 0; ultraGrace = uTime.value + 5; };

  /* ---------- Falling snow: moved on the GPU (no per-frame buffer upload), sized by depth ---------- */
  const SNOW_MAX = 1600, sp = new Float32Array(SNOW_MAX * 3), sd = new Float32Array(SNOW_MAX * 4);
  for (let i = 0; i < SNOW_MAX; i++) {
    sp[i * 3] = U.rand(-30, 30); sp[i * 3 + 1] = U.rand(0, 20); sp[i * 3 + 2] = U.rand(-30, 20);
    sd[i * 4] = U.rand(0.6, 1.4); sd[i * 4 + 1] = Math.random() < 0.12 ? U.rand(0.3, 0.5) : U.rand(0.1, 0.24); sd[i * 4 + 2] = U.rand(0, 6.28); sd[i * 4 + 3] = Math.random();
  }
  const snowU = { uTime: uTime, uScale: uSnowScale, uFx: { value: 1 }, uUltra: { value: 0 } };
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3)); snowGeo.setAttribute("seed", new THREE.BufferAttribute(sd, 4));
  const snow = new THREE.Points(snowGeo, new THREE.ShaderMaterial({
    uniforms: snowU, transparent: true, depthWrite: false,
    vertexShader: [
      "uniform float uTime; uniform float uScale; uniform float uFx; uniform float uUltra; attribute vec4 seed; varying float vA; varying float vS; varying float vG;",
      "void main(){",
      "  vec3 p = position;",
      "  p.y = mod(p.y - uTime * seed.x * 1.3, 20.0);",
      "  p.x += sin(uTime * 0.8 + seed.z) * 0.5 + sin(uTime * 0.23 + seed.z * 2.0) * 0.9;",
      "  p.z += cos(uTime * 0.6 + seed.z * 1.7) * 0.4;",
      "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
      "  float d = max(0.1, -mv.z), px = seed.y * uScale / d;",
      "  gl_PointSize = clamp(px, 1.5, 36.0 + 18.0 * uFx);",
      "  vS = smoothstep(9.0, 26.0, px) * uFx;",
      "  vA = smoothstep(0.0, 1.2, p.y) * smoothstep(20.0, 18.0, p.y) * (0.6 + 0.4 * seed.w) * smoothstep(0.4, 2.5, d) * mix(1.0, 0.5, smoothstep(10.0, 36.0, px));",
      /* a few flakes catch the sun for a moment */
      "  float g = step(0.9 - 0.14 * uUltra, seed.w) * pow(max(0.0, sin(uTime * 2.6 + seed.z * 9.0)), 12.0) * uFx;",
      "  vA *= 1.0 + g * 1.2; gl_PointSize *= 1.0 + g * 0.5; vG = g * uUltra * 1.6 * (1.0 - vS);",   // ultra: glinting flakes go brighter than white, so they bloom
      "}"].join("\n"),
    /* far flakes: soft dots. Near flakes (vS -> 1): out-of-focus discs, flat inside with a slightly brighter rim. */
    fragmentShader: "varying float vA; varying float vS; varying float vG; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = mix(smoothstep(1.0, 0.3, r), smoothstep(1.0, 0.84, r) * (0.42 + 0.3 * r * r), vS); gl_FragColor = vec4(vec3(1.0 + vG), a * vA); }"
  }));
  snow.frustumCulled = false; snow.renderOrder = 5; scene.add(snow);
  E.snow = snow;
  /** Center the snowfall box (call when a game's play area is somewhere else). */
  E.snowAt = function (x, z) { snow.position.set(x, 0, z); };

  /* ---------- Cheap atmosphere (soft tier only): sun glow, wind-blown snow wisps, screen vignette ---------- */
  /* Sun glow: one additive sprite at the sun, drawn over the scene, so hills, trees and roofs near the sun bloom a little. */
  const glowTex = E_canvas(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,244,214,1)"); r.addColorStop(0.12, "rgba(255,226,170,.62)"); r.addColorStop(0.4, "rgba(255,205,140,.2)"); r.addColorStop(1, "rgba(255,190,120,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = "lighter"; g.translate(64, 64);
    for (let i = 0; i < 9; i++) { g.rotate(0.6 + i * 0.37); const l = 40 + (i * 37) % 24, s = g.createLinearGradient(0, 0, l, 0); s.addColorStop(0, "rgba(255,236,190,.2)"); s.addColorStop(1, "rgba(255,236,190,0)"); g.fillStyle = s; g.beginPath(); g.moveTo(0, -3.5); g.lineTo(l, -0.4); g.lineTo(l, 0.4); g.lineTo(0, 3.5); g.fill(); }
  });
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, opacity: 0.55 }));
  sunGlow.scale.setScalar(175); sunGlow.renderOrder = 6; scene.add(sunGlow);
  E.sunGlow = sunGlow; applyEnv();
  /* Wisps: a few long, faint streaks of blown snow sliding over the ground (GPU-moved points). They ride with the snowfall box. */
  const WN = 10, wsd = new Float32Array(WN * 4);
  for (let i = 0; i < WN; i++) { wsd[i * 4] = Math.random(); wsd[i * 4 + 1] = U.rand(-16, 12); wsd[i * 4 + 2] = U.rand(0.7, 1.3); wsd[i * 4 + 3] = U.rand(0, 6.28); }
  const wispGeo = new THREE.BufferGeometry(); wispGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WN * 3), 3)); wispGeo.setAttribute("seed", new THREE.BufferAttribute(wsd, 4));
  const wisps = new THREE.Points(wispGeo, new THREE.ShaderMaterial({
    uniforms: { uTime: uTime, uScale: uSnowScale }, transparent: true, depthWrite: false,
    vertexShader: [
      "uniform float uTime; uniform float uScale; attribute vec4 seed; varying float vA; varying float vP;",
      "void main(){",
      "  float k = fract(uTime * 0.045 * seed.z + seed.x);",
      "  vec3 p = vec3(-24.0 + k * 48.0, 0.28 + 0.12 * sin(seed.w + k * 9.0), seed.y + sin(k * 6.0 + seed.w) * 1.5);",
      "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
      "  float d = max(0.1, -mv.z); gl_PointSize = min(150.0, 5.0 * seed.z * uScale / d);",
      "  vA = smoothstep(0.0, 0.2, k) * smoothstep(1.0, 0.8, k) * smoothstep(3.0, 9.0, d) * 0.3; vP = seed.w + uTime * 0.7;",
      "}"].join("\n"),
    fragmentShader: "varying float vA; varying float vP; void main(){ vec2 d = gl_PointCoord - 0.5; float y = d.y + 0.035 * sin(d.x * 9.0 + vP); float a = (1.0 - smoothstep(0.1, 0.5, abs(d.x))) * exp(-y * y * 420.0); if (a < 0.01) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, a * vA); }"
  }));
  wisps.frustumCulled = false; wisps.renderOrder = 4; snow.add(wisps);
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
  E.ultraHide = function (m) { hideMats.add(m); m.visible = !E.ultra; m.addEventListener("dispose", () => hideMats.delete(m)); return m; };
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
  sun.shadow.mapSize.set(SH_MAP, SH_MAP); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.05;
  sun.shadow.updateMatrices = function () {
    shSunUpdate();
    const c = this.camera, L = shSun, want = camPos.distanceTo(camLook) * 2 + 14;
    let h = 24; while (h < want && h < 80) h *= 1.5;
    if (h !== shHalf) { shHalf = h; c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 1; c.far = 220; c.updateProjectionMatrix(); }
    shC.set(camLook.x - camPos.x, 0, camLook.z - camPos.z); const fl = shC.length();
    if (fl > 1e-4) shC.multiplyScalar(h * 0.3 / fl); shC.add(camLook);
    shR.crossVectors(E.UP, L).normalize(); shU.crossVectors(L, shR).normalize();
    const tx = 2 * h / SH_MAP, a = Math.round(shC.dot(shR) / tx) * tx, b = Math.round(shC.dot(shU) / tx) * tx, d = shC.dot(L);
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
  /* Switch ultra on or off. Leaving frees the big render targets and puts every other tier's settings back untouched. */
  function ultraMode(on) {
    on = !!on; if (E.ultra === on) return;
    E.ultra = on;
    if (on && !post) post = makePost();
    renderer.shadowMap.enabled = on; renderer.shadowMap.type = on ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; sun.castShadow = on;
    fxMats.forEach((m) => { m.needsUpdate = true; }); hideMats.forEach((m) => { m.visible = !on; });
    if (blobMat) blobMat.opacity = on ? BLOB_ULTRA : 0.4;
    snowU.uUltra.value = on ? 1 : 0;
    snow.geometry.setDrawRange(0, on ? Q.ultra.snow : (Q[E.quality] || Q.auto).snow);
    renderer.setPixelRatio(on ? ultraPr() : pr); resize();
    if (on) { frameN = 0; shSunUpdate(); }
    else {
      renderer.setRenderTarget(null);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      if (post) post.all.forEach((t) => t.dispose());
    }
  }

  /* ---------- Time ---------- */
  E.time = 0; E.paused = false;
  const waits = [], updaters = [];
  /** Wait in game seconds. Stops counting while E.paused is true (e.g. during questions if a game wants that). */
  E.wait = (s) => new Promise((r) => waits.push({ t: E.time + s, r }));
  /** Run fn(dt, time) every frame until it returns "done" or E.offUpdate(fn). */
  E.onUpdate = (fn) => { updaters.push(fn); return fn; };
  E.offUpdate = (fn) => { const i = updaters.indexOf(fn); if (i >= 0) updaters.splice(i, 1); };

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

  /* ---------- Main loop ---------- */
  let last = performance.now(), slowSum = 0, slowN = 0, slowRuns = 0, fastRuns = 0, basePr = 1, frameN = 0;
  renderer.info.autoReset = false;   // counted per frame here, so the numbers cover the shadow and post passes too
  E.fps = 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;
    // Auto quality. Frames longer than 0.25 s (hidden/background tab, a load hitch) and hidden pages are ignored, so a
    // throttled background tab never downgrades the game. Two slow 2-second windows in a row step quality down; three
    // fast windows in a row step it back up, so a temporary slowdown is not permanent.
    if (raw > 0.25 || document.hidden) { slowSum = 0; slowN = 0; }
    else { slowSum += raw; slowN++; }
    if (slowSum > 2) {
      E.fps = slowN / slowSum;
      const auto = !SD.save || SD.save.settings.quality === "auto";
      if (auto && E.ultra) {
        // "auto" inside ultra: two windows in a row under 45 fps (4 s) and it is back to the normal look. Each drop makes
        // the next climb wait longer; after three drops it stays out for this visit. Windows right after a scene change don't count.
        slowRuns = fastRuns = 0;
        if (E.fps >= 45 || uTime.value < ultraGrace) ultraSlow = 0;
        else if (++ultraSlow >= 2) { ultraSlow = ultraRuns = 0; ultraDrops++; ultraHold = uTime.value + 30 * ultraDrops; ultraMode(false); }
      } else if (auto && E.fps < 26) {
        fastRuns = 0; ultraRuns = 0;
        if (++slowRuns >= 2) {
          slowRuns = 0;
          if (pr > 0.6) { pr = Math.max(0.6, pr - 0.15); renderer.setPixelRatio(pr); resize(); }
          else if (E.fps < 20 && E.fx) setFx(false);   // last resort on "auto": drop the shader extras too
        }
      } else if (auto && E.fps > 50) {
        slowRuns = 0;
        if (++fastRuns >= 3) {
          fastRuns = 0;
          if (!E.fx) setFx(true);
          else if (pr < basePr) { pr = Math.min(basePr, pr + 0.15); renderer.setPixelRatio(pr); resize(); }
        }
        // The climb to ultra: a strong graphics card only (E.ultraCapable), the soft look at full pixel ratio, and
        // four windows in a row (8 s) above 55 fps.
        if (E.fps > 55 && E.fx && pr >= basePr && ultraDrops < 3 && uTime.value > ultraHold && E.ultraCapable()) { if (++ultraRuns >= 4) { ultraRuns = 0; ultraGrace = uTime.value + 5; ultraMode(true); } }
        else ultraRuns = 0;
      } else { slowRuns = 0; fastRuns = 0; ultraRuns = 0; }
      slowSum = 0; slowN = 0;
    }
    if (!E.paused) {
      E.time += dt;
      for (let i = waits.length - 1; i >= 0; i--) if (waits[i].t <= E.time) waits.splice(i, 1)[0].r();
    }
    for (let i = updaters.length - 1; i >= 0; i--) if (updaters[i](E.paused ? 0 : dt, E.time) === "done") updaters.splice(i, 1);
    uTime.value += dt;
    skyU.shift.value = uTime.value * 0.0012;
    updateCam(dt);
    sky.position.copy(camera.position);
    if (sunGlow.visible) sunGlow.position.copy(camera.position).addScaledVector(E.SUN_DIR, 230);
    renderer.info.reset();
    if (E.ultra) renderUltra(); else renderer.render(scene, camera);
  }
  E.start = function () { E.applyQuality((SD.save && SD.save.settings.quality) || "auto"); extras(E.fx); requestAnimationFrame(frame); };
})(window.SD);
