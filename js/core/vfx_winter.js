/* Snow Day AAA Winter Atmosphere VFX (Three.js r128 / WebGL1-safe).
   Provides at most 2 draw calls:
     1) Sweeping northern-lights aurora sky-ribbon mesh (ShaderMaterial, additive, depthWrite off)
     2) Single pooled InstancedMesh (zero per-frame allocations) driving warm hearth/window glow
        halos, curling chimney smoke wisps, golden star-burst milestone particles, and directional
        snow-powder kick bursts.
   Classic IIFE exposing window.SD.WinterVFX. */
(function (SD) {
  "use strict";

  var KIND_GLOW = 0;
  var KIND_SMOKE = 1;
  var KIND_STAR = 2;
  var KIND_POWDER = 3;
  var KIND_SPARKLE = 4;

  var DEFAULT_MAX_POOL = 384;
  var DEFAULT_MAX_ANCHORS = 64;
  var DEFAULT_MAX_CHIMNEYS = 32;

  var QUALITY_CAPS = {
    low: 64,
    lite: 64,
    auto: 192,
    medium: 192,
    high: 288,
    ultra: 384
  };

  var MOODS = {
    morning: { aurora: 0.0, glow: 0.22 },
    day: { aurora: 0.0, glow: 0.12 },
    midday: { aurora: 0.0, glow: 0.0 },
    afternoon: { aurora: 0.0, glow: 0.45 },
    dusk: { aurora: 0.72, glow: 0.85 },
    twilight: { aurora: 0.85, glow: 0.95 },
    night: { aurora: 0.95, glow: 1.0 },
    aurora: { aurora: 1.0, glow: 1.0 }
  };

  /* Deterministic PRNG (mulberry32) so smoke curls & bursts behave repeatably without touching Math.random. */
  var rngState = 0x51a7b3d1;
  function rand01() {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    var t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randRange(a, b) {
    return a + (b - a) * rand01();
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function isFin(v) {
    return typeof v === "number" && isFinite(v);
  }

  /* ---------- WebGL1-safe Shaders ---------- */
  var AURORA_VERT = [
    "attribute float aBand;",
    "uniform float uTime;",
    "uniform float uShimmer;",
    "varying vec2 vUv;",
    "varying float vBand;",
    "varying float vSway;",
    "void main() {",
    "  vUv = uv;",
    "  vBand = aBand;",
    "  float t = uTime * uShimmer;",
    "  float phase = uv.x * 6.2831853 + aBand * 2.1;",
    "  float sway = sin(phase * 1.4 + t * 0.24) * 5.2 + cos(phase * 2.7 - t * 0.17) * 2.6;",
    "  float lift = sin(phase * 1.9 - t * 0.15) * 2.8;",
    "  vec3 p = position;",
    "  p.z += sway * (0.35 + uv.y * 0.65);",
    "  p.x += cos(phase * 1.1 + t * 0.13) * 3.1 * uv.y;",
    "  p.y += lift * uv.y;",
    "  vSway = sway;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
    "}"
  ].join("\n");

  var AURORA_FRAG = [
    "uniform float uTime;",
    "uniform float uAlpha;",
    "uniform float uShimmer;",
    "varying vec2 vUv;",
    "varying float vBand;",
    "varying float vSway;",
    "void main() {",
    "  float u = vUv.x;",
    "  float v = vUv.y;",
    "  float t = uTime * uShimmer;",
    "  float endFade = smoothstep(0.0, 0.15, u) * (1.0 - smoothstep(0.85, 1.0, u));",
    "  float vertFade = smoothstep(0.0, 0.12, v) * (1.0 - smoothstep(0.58, 1.0, v));",
    "  float lowerHem = exp(-max(0.0, v - 0.11) * 6.5) * smoothstep(0.03, 0.13, v);",
    "  float foldA = sin(u * 18.0 + vBand * 2.7 + t * 0.26 + sin(u * 9.0 - t * 0.18) * 1.25);",
    "  float foldB = cos(u * 34.0 - vBand * 1.9 - t * 0.21 + foldA * 0.7);",
    "  float rayA = pow(max(0.5 + 0.5 * sin(u * 72.0 + foldA * 2.2 + t * 0.52), 0.0), 2.4);",
    "  float rayB = pow(max(0.5 + 0.5 * cos(u * 124.0 - foldB * 1.6 - t * 0.44), 0.0), 2.1);",
    "  float rays = 0.22 + 0.58 * rayA + 0.36 * rayA * rayB + 0.16 * rayB;",
    "  float shimmerWave = 0.86 + 0.14 * sin(u * 14.0 - t * 0.38 + vBand * 3.1);",
    "  float curtain = (0.48 + 0.52 * (0.5 + 0.5 * foldA)) * rays * shimmerWave;",
    "  float body = (vertFade * curtain * 0.78 + lowerHem * (0.55 + 0.45 * rayA)) * endFade;",
    "  vec3 colEm = vec3(0.14, 0.98, 0.68);",
    "  vec3 colCy = vec3(0.22, 0.88, 1.0);",
    "  vec3 colVi = vec3(0.64, 0.38, 0.98);",
    "  vec3 colRose = vec3(0.92, 0.42, 0.78);",
    "  vec3 colPrimary = mix(colEm, colCy, smoothstep(0.12, 0.44, v));",
    "  colPrimary = mix(colPrimary, colVi, smoothstep(0.40, 0.76, v));",
    "  colPrimary = mix(colPrimary, colRose, smoothstep(0.68, 0.96, v) * (0.35 + 0.65 * rayB));",
    "  vec3 colSecond = mix(colCy, colVi, smoothstep(0.14, 0.66, v));",
    "  colSecond = mix(colSecond, colRose, smoothstep(0.58, 0.95, v) * 0.55);",
    "  vec3 col = mix(colPrimary, colSecond, vBand * 0.62);",
    "  col = mix(col, vec3(0.62, 1.0, 0.86), lowerHem * 0.32);",
    "  float bandBoost = mix(1.0, 0.78, vBand);",
    "  float lum = clamp(body * bandBoost * uAlpha * 0.78, 0.0, 0.78);",
    "  if (lum < 0.004) discard;",
    "  gl_FragColor = vec4(col * lum, lum);",
    "}"
  ].join("\n");

  var PARTICLE_VERT = [
    "attribute vec4 aMeta;",
    "attribute vec3 aColor;",
    "varying vec2 vUv;",
    "varying float vKind;",
    "varying float vAlpha;",
    "varying float vPhase;",
    "varying vec3 vColor;",
    "void main() {",
    "  vUv = uv;",
    "  vKind = aMeta.x;",
    "  vAlpha = aMeta.y;",
    "  vPhase = aMeta.w;",
    "  vColor = aColor;",
    "  if (aMeta.y <= 0.002) {",
    "    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);",
    "    return;",
    "  }",
    "  vec4 mvCenter = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);",
    "  float sx = length(instanceMatrix[0].xyz);",
    "  float sy = length(instanceMatrix[1].xyz);",
    "  float c = cos(aMeta.z);",
    "  float s = sin(aMeta.z);",
    "  vec2 scaled = vec2(position.x * sx, position.y * sy);",
    "  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);",
    "  mvCenter.xy += rotated;",
    "  gl_Position = projectionMatrix * mvCenter;",
    "}"
  ].join("\n");

  var PARTICLE_FRAG = [
    "varying vec2 vUv;",
    "varying float vKind;",
    "varying float vAlpha;",
    "varying float vPhase;",
    "varying vec3 vColor;",
    "void main() {",
    "  vec2 p = vUv * 2.0 - 1.0;",
    "  float r2 = dot(p, p);",
    "  float r = sqrt(max(r2, 0.0));",
    "  if (r > 1.0) discard;",
    "  float a = 0.0;",
    "  vec3 col = vColor;",
    "  if (vKind < 0.5) {",
    "    float core = exp(-r2 * 6.5);",
    "    float halo = pow(max(1.0 - r, 0.0), 2.4);",
    "    float mask = clamp(core * 0.65 + halo * 0.55, 0.0, 1.0);",
    "    col = mix(vColor, vec3(1.0, 0.96, 0.86), core * 0.45);",
    "    a = mask * vAlpha;",
    "    if (a < 0.003) discard;",
    "    gl_FragColor = vec4(col * a, 0.0);",
    "  } else if (vKind < 1.5) {",
    "    float ang = vPhase * 6.2831853;",
    "    vec2 d1 = vec2(cos(ang), sin(ang)) * 0.14;",
    "    vec2 d2 = vec2(sin(ang * 1.7 + 1.2), cos(ang * 1.3)) * 0.18;",
    "    float l0 = max(1.0 - r * 1.05, 0.0);",
    "    float l1 = max(1.0 - sqrt(max(dot(p - d1, p - d1), 0.0)) * 1.25, 0.0);",
    "    float l2 = max(1.0 - sqrt(max(dot(p + d2, p + d2), 0.0)) * 1.30, 0.0);",
    "    float puff = clamp(l0 * 0.60 + l1 * 0.42 + l2 * 0.38, 0.0, 1.0);",
    "    float mask = smoothstep(0.0, 0.72, puff) * (1.0 - smoothstep(0.68, 1.0, r));",
    "    a = mask * vAlpha;",
    "    if (a < 0.003) discard;",
    "    gl_FragColor = vec4(col * a, a);",
    "  } else if (vKind < 2.5) {",
    "    vec2 ap = abs(p);",
    "    float spikeH = exp(-ap.y * 12.0) * max(1.0 - ap.x, 0.0);",
    "    float spikeV = exp(-ap.x * 12.0) * max(1.0 - ap.y, 0.0);",
    "    vec2 dp = abs(vec2(p.x * 0.7071 - p.y * 0.7071, p.x * 0.7071 + p.y * 0.7071));",
    "    float diagH = exp(-dp.y * 16.0) * max(1.0 - dp.x * 1.15, 0.0);",
    "    float diagV = exp(-dp.x * 16.0) * max(1.0 - dp.y * 1.15, 0.0);",
    "    float core = exp(-r2 * 18.0);",
    "    float mask = clamp(core * 0.95 + (spikeH + spikeV) * 0.85 + (diagH + diagV) * 0.38, 0.0, 1.0);",
    "    col = mix(vColor, vec3(1.0, 0.98, 0.90), clamp(core * 0.75 + 0.15, 0.0, 1.0));",
    "    a = mask * vAlpha;",
    "    if (a < 0.003) discard;",
    "    gl_FragColor = vec4(col * a, 0.0);",
    "  } else if (vKind < 3.5) {",
    "    float base = pow(max(1.0 - r, 0.0), 1.55);",
    "    float crisp = exp(-r2 * 4.2);",
    "    float mask = clamp(base * 0.65 + crisp * 0.50, 0.0, 1.0) * (1.0 - smoothstep(0.82, 1.0, r));",
    "    a = mask * vAlpha;",
    "    if (a < 0.003) discard;",
    "    gl_FragColor = vec4(col * a, a);",
    "  } else {",
    "    vec2 ap = abs(p);",
    "    float glintH = exp(-ap.y * 14.0) * max(1.0 - ap.x * 1.05, 0.0);",
    "    float glintV = exp(-ap.x * 14.0) * max(1.0 - ap.y * 1.05, 0.0);",
    "    float dotC = exp(-r2 * 22.0);",
    "    float halo = exp(-r2 * 5.2) * 0.25;",
    "    float mask = clamp(dotC * 0.95 + (glintH + glintV) * 0.72 + halo, 0.0, 1.0);",
    "    col = mix(vColor, vec3(0.95, 0.98, 1.0), clamp(dotC * 0.72 + 0.12, 0.0, 1.0));",
    "    a = mask * vAlpha;",
    "    if (a < 0.003) discard;",
    "    gl_FragColor = vec4(col * a, 0.0);",
    "  }",
    "}"
  ].join("\n");

  /* ---------- Geometry Builder: Merged Dual Sweeping Aurora Ribbons ---------- */
  function buildAuroraGeometry(THREE) {
    var b0Segs = 56, b1Segs = 44, rows = 4;
    var vCount = (b0Segs + 1) * rows + (b1Segs + 1) * rows;
    var iCount = (b0Segs + b1Segs) * (rows - 1) * 6;
    var pos = new Float32Array(vCount * 3);
    var uvs = new Float32Array(vCount * 2);
    var band = new Float32Array(vCount);
    var idx = new Uint16Array(iCount);
    var vp = 0, ip = 0, pi, r, i, u, v, az, rad, y0, h, x, y, z, base, a, b, c, d;

    function addRibbon(segs, bandId, azStart, azEnd, radBase, radAmp, radFreq, radPhase, yBase, yAmp, yFreq, yPhase, heightBase, heightAmp, heightFreq, heightPhase) {
      base = vp;
      for (i = 0; i <= segs; i++) {
        u = i / segs;
        az = azStart + (azEnd - azStart) * u;
        rad = radBase + Math.sin(u * Math.PI * radFreq + radPhase) * radAmp;
        y0 = yBase + Math.sin(u * Math.PI * yFreq + yPhase) * yAmp;
        h = heightBase + Math.sin(u * Math.PI * heightFreq + heightPhase) * heightAmp;
        for (r = 0; r < rows; r++) {
          v = r / (rows - 1);
          x = Math.sin(az) * (rad + v * 12.0);
          z = -Math.cos(az) * (rad + v * 12.0);
          y = y0 + v * h;
          pi = vp * 3;
          pos[pi] = x; pos[pi + 1] = y; pos[pi + 2] = z;
          uvs[vp * 2] = u; uvs[vp * 2 + 1] = v;
          band[vp] = bandId;
          vp++;
        }
      }
      for (i = 0; i < segs; i++) {
        for (r = 0; r < rows - 1; r++) {
          a = base + i * rows + r;
          b = a + 1;
          c = a + rows;
          d = c + 1;
          idx[ip++] = a; idx[ip++] = c; idx[ip++] = b;
          idx[ip++] = b; idx[ip++] = c; idx[ip++] = d;
        }
      }
    }

    addRibbon(b0Segs, 0.0, -Math.PI * 0.48, Math.PI * 0.48, 200.0, 22.0, 2.0, 0.4, 30.0, 10.0, 1.6, 0.0, 54.0, 14.0, 3.0, 0.2);
    addRibbon(b1Segs, 1.0, -Math.PI * 0.40, Math.PI * 0.52, 228.0, 18.0, 2.2, 1.5, 48.0, 14.0, 1.8, 1.1, 60.0, 12.0, 2.6, 1.0);

    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("aBand", new THREE.BufferAttribute(band, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    if (geo.computeBoundingSphere) geo.computeBoundingSphere();
    return geo;
  }

  /* ---------- Color Helper (called only at anchor add time, never per frame) ---------- */
  function parseColor(color, out) {
    var r = 1.0, g = 0.71, b = 0.35;
    if (typeof color === "number" && isFinite(color)) {
      r = ((color >> 16) & 255) / 255;
      g = ((color >> 8) & 255) / 255;
      b = (color & 255) / 255;
    } else if (typeof color === "string") {
      var s = color.trim();
      if (s.charAt(0) === "#") s = s.slice(1);
      if (s.length === 3) s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
      if (s.length === 6) {
        var n = parseInt(s, 16);
        if (isFinite(n)) {
          r = ((n >> 16) & 255) / 255;
          g = ((n >> 8) & 255) / 255;
          b = (n & 255) / 255;
        }
      }
    } else if (color && typeof color === "object" && isFin(color.r) && isFin(color.g) && isFin(color.b)) {
      r = clamp(color.r, 0, 1);
      g = clamp(color.g, 0, 1);
      b = clamp(color.b, 0, 1);
    }
    out.r = r; out.g = g; out.b = b;
  }

  /* ---------- Module State ---------- */
  var scene = null;
  var group = null;
  var followTarget = null;
  var mounted = false;
  var disposed = false;

  var auroraGeo = null, auroraMat = null, auroraMesh = null, auroraUniforms = null;
  var particleGeo = null, particleMat = null, particleMesh = null;
  var attrMeta = null, attrColor = null;
  var matArray = null, metaArray = null, colorArray = null;
  var createdGeos = [];
  var createdMats = [];
  var createdTexs = [];

  var moodName = "day";
  var targetAurora = 0.0;
  var auroraAlpha = 0.0;
  var targetGlow = MOODS.day.glow;
  var glowStrength = MOODS.day.glow;
  var qualityName = "auto";
  var explicitLite = null;
  var lite = false;
  var reduceMotion = false;     /* effective value: rmOverride || SD.E.reduceMotion || calm (re-read every frame) */
  var rmOverride = false;       /* setReduceMotion(true) forces reduced motion on top of the live environment flags */
  var calmOverride = null;      /* setCalm(bool); null = follow SD.Access.is("sensoryCalm") */
  var calm = false;             /* effective sensoryCalm: bursts off, aurora x0.5, no glow flicker */
  var CALM_AURORA_SCALE = 0.5;
  var elapsed = 0.0;
  var motionTime = 0.0;

  var maxPool = DEFAULT_MAX_POOL;
  var poolCap = QUALITY_CAPS.auto;
  var maxAnchors = DEFAULT_MAX_ANCHORS;
  var maxChimneys = DEFAULT_MAX_CHIMNEYS;
  var transientCursor = 0;
  var recycledCount = 0;
  var lastHadInstances = false;
  var sparkleAcc = 0.0;
  var SPARKLE_RATE = 2.6;

  var activeTotal = 0, activeGlow = 0, activeSmoke = 0, activeStars = 0, activePowder = 0, activeSparkles = 0;

  /* SOA particle pool (allocated once at mount) */
  var pActive = null, pKind = null;
  var px = null, py = null, pz = null;
  var vx = null, vy = null, vz = null;
  var pAge = null, pLife = null;
  var pSize = null, pEndSize = null, pStretch = null;
  var pRot = null, pSpin = null, pAlpha = null, pPhase = null;
  var pR = null, pG = null, pB = null;

  /* Pre-allocated anchors & chimneys */
  var anchors = [];
  var anchorCount = 0;
  var chimneys = [];
  var chimneyCount = 0;

  function resolveCap(tier) {
    var base = QUALITY_CAPS[tier];
    if (!base) base = QUALITY_CAPS.auto;
    return base > maxPool ? maxPool : base;
  }

  function isLiteNow() {
    if (explicitLite === true || qualityName === "low") return true;
    if (explicitLite === false) return false;
    return !!(SD && SD.E && SD.E.lite);
  }

  function syncTier() {
    lite = isLiteNow();
    poolCap = lite ? resolveCap("low") : resolveCap(qualityName);
    if (poolCap < 1) poolCap = 1;
    if (pActive) {
      for (var i = poolCap; i < maxPool; i++) pActive[i] = 0;
    }
    if (transientCursor >= poolCap) transientCursor = 0;
    if (lite && auroraMesh) {
      auroraAlpha = 0.0;
      auroraMesh.visible = false;
      if (auroraUniforms) auroraUniforms.uAlpha.value = 0.0;
    }
  }

  function readAccessCalm() {
    return !!(SD && SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  /* Cheap per-frame re-read of reduceMotion / sensoryCalm (bools only, zero allocations).
     Returns true when reduced motion just switched on so callers can drop burst particles. */
  function refreshMotionFlags() {
    calm = calmOverride !== null ? calmOverride : readAccessCalm();
    var wantRM = rmOverride || !!(SD && SD.E && SD.E.reduceMotion) || calm;
    var turnedOn = wantRM && !reduceMotion;
    reduceMotion = wantRM;
    if (auroraUniforms) auroraUniforms.uShimmer.value = reduceMotion ? 0.0 : 1.0;
    if (turnedOn) clearBurstParticles();
    return turnedOn;
  }

  function auroraGoal() {
    if (lite) return 0.0;
    return calm ? targetAurora * CALM_AURORA_SCALE : targetAurora;
  }

  function clearBurstParticles() {
    if (!pActive) return;
    sparkleAcc = 0.0;
    for (var i = 0; i < maxPool; i++) {
      if (pActive[i] && (pKind[i] === KIND_STAR || pKind[i] === KIND_POWDER || pKind[i] === KIND_SPARKLE)) {
        pActive[i] = 0;
      }
    }
  }

  function spawnSparkle(cx, cy, cz) {
    if (!mounted || !pActive || poolCap <= 0) return false;
    var slot = allocTransientSlot();
    if (slot < 0) return false;
    pActive[slot] = 1;
    pKind[slot] = KIND_SPARKLE;
    px[slot] = cx + randRange(-18.0, 18.0);
    py[slot] = cy + randRange(1.2, 11.0);
    pz[slot] = cz + randRange(-18.0, 18.0);
    vx[slot] = randRange(-0.22, 0.22);
    vy[slot] = randRange(-0.28, -0.06);
    vz[slot] = randRange(-0.22, 0.22);
    pAge[slot] = 0.0;
    pLife[slot] = randRange(1.8, 3.2);
    pSize[slot] = randRange(0.20, 0.36);
    pEndSize[slot] = randRange(0.10, 0.22);
    pStretch[slot] = 1.0;
    pRot[slot] = randRange(0.0, 6.2831853);
    pSpin[slot] = randRange(-0.45, 0.45);
    pAlpha[slot] = randRange(0.42, 0.68);
    pPhase[slot] = rand01();
    /* Soft twilight diamond-dust palette: ice silver, pale cyan, gentle aurora mint */
    var tint = rand01();
    if (tint < 0.50) {
      pR[slot] = 0.86; pG[slot] = 0.94; pB[slot] = 1.0;
    } else if (tint < 0.80) {
      pR[slot] = 0.66; pG[slot] = 0.94; pB[slot] = 1.0;
    } else {
      pR[slot] = 0.68; pG[slot] = 1.0; pB[slot] = 0.88;
    }
    return true;
  }

  function allocTransientSlot() {
    if (!pActive || poolCap <= 0) return -1;
    var i, idx;
    /* First pass: find an inactive slot within poolCap */
    for (i = 0; i < poolCap; i++) {
      idx = transientCursor;
      transientCursor++;
      if (transientCursor >= poolCap) transientCursor = 0;
      if (!pActive[idx]) return idx;
    }
    /* Pool full: recycle oldest transient slot */
    idx = transientCursor;
    transientCursor++;
    if (transientCursor >= poolCap) transientCursor = 0;
    recycledCount++;
    return idx;
  }

  function spawnSmokeWisp(cx, cy, cz, phaseBase) {
    if (!mounted || !pActive || poolCap <= 0) return false;
    var slot = allocTransientSlot();
    if (slot < 0) return false;
    pActive[slot] = 1;
    pKind[slot] = KIND_SMOKE;
    px[slot] = cx + randRange(-0.14, 0.14);
    py[slot] = cy + randRange(0.0, 0.16);
    pz[slot] = cz + randRange(-0.14, 0.14);
    vx[slot] = randRange(-0.18, 0.22);
    vy[slot] = randRange(0.75, 1.25);
    vz[slot] = randRange(-0.16, 0.18);
    pAge[slot] = 0.0;
    pLife[slot] = randRange(3.2, 5.2);
    pSize[slot] = randRange(0.45, 0.72);
    pEndSize[slot] = randRange(1.75, 2.55);
    pStretch[slot] = 1.0;
    pRot[slot] = randRange(0.0, 6.2831853);
    pSpin[slot] = randRange(-0.35, 0.35);
    pAlpha[slot] = randRange(0.24, 0.38);
    pPhase[slot] = phaseBase + rand01();
    pR[slot] = 0.80;
    pG[slot] = 0.84;
    pB[slot] = 0.92;
    return true;
  }

  function writeInstance(slotIdx, kind, x, y, z, sx, sy, alpha, rot, phase, r, g, b) {
    var o = slotIdx * 16;
    matArray[o] = sx; matArray[o + 1] = 0.0; matArray[o + 2] = 0.0; matArray[o + 3] = 0.0;
    matArray[o + 4] = 0.0; matArray[o + 5] = sy; matArray[o + 6] = 0.0; matArray[o + 7] = 0.0;
    matArray[o + 8] = 0.0; matArray[o + 9] = 0.0; matArray[o + 10] = 1.0; matArray[o + 11] = 0.0;
    matArray[o + 12] = x; matArray[o + 13] = y; matArray[o + 14] = z; matArray[o + 15] = 1.0;
    var m = slotIdx * 4;
    metaArray[m] = kind;
    metaArray[m + 1] = alpha;
    metaArray[m + 2] = rot;
    metaArray[m + 3] = phase;
    var c = slotIdx * 3;
    colorArray[c] = r;
    colorArray[c + 1] = g;
    colorArray[c + 2] = b;
  }

  /* ---------- Public API ---------- */
  var WinterVFX = {
    KIND_GLOW: KIND_GLOW,
    KIND_SMOKE: KIND_SMOKE,
    KIND_STAR: KIND_STAR,
    KIND_POWDER: KIND_POWDER,
    KIND_SPARKLE: KIND_SPARKLE,

    mount: function (targetScene, opts) {
      var THREE = (SD && SD.THREE) || (typeof window !== "undefined" ? window.THREE : null);
      if (!targetScene || typeof targetScene.add !== "function" || !THREE) return WinterVFX;
      if (mounted) WinterVFX.dispose();

      opts = opts || {};
      scene = targetScene;
      followTarget = opts.follow || null;
      rngState = isFin(opts.seed) ? (opts.seed >>> 0) || 1 : 0x51a7b3d1;
      maxPool = clamp(isFin(opts.poolSize) ? Math.floor(opts.poolSize) : DEFAULT_MAX_POOL, 32, 1024);
      maxAnchors = clamp(isFin(opts.maxAnchors) ? Math.floor(opts.maxAnchors) : DEFAULT_MAX_ANCHORS, 1, 256);
      maxChimneys = clamp(isFin(opts.maxChimneys) ? Math.floor(opts.maxChimneys) : DEFAULT_MAX_CHIMNEYS, 1, 128);

      group = new THREE.Group();
      group.name = "sd-winter-vfx";

      createdGeos = [];
      createdMats = [];
      createdTexs = [];

      /* Draw call 1: Sweeping northern-lights aurora sky-ribbon mesh */
      auroraGeo = buildAuroraGeometry(THREE);
      createdGeos.push(auroraGeo);
      auroraUniforms = {
        uTime: { value: 0.0 },
        uAlpha: { value: 0.0 },
        uShimmer: { value: 1.0 }
      };
      auroraMat = new THREE.ShaderMaterial({
        uniforms: auroraUniforms,
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        side: THREE.DoubleSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        fog: false
      });
      createdMats.push(auroraMat);
      auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
      auroraMesh.name = "sd-winter-aurora";
      auroraMesh.renderOrder = -1;
      auroraMesh.frustumCulled = false;
      auroraMesh.visible = false;
      group.add(auroraMesh);

      /* Draw call 2: Single pooled InstancedMesh for glow halos, smoke, stars & powder */
      particleGeo = new THREE.PlaneGeometry(1, 1);
      createdGeos.push(particleGeo);
      metaArray = new Float32Array(maxPool * 4);
      colorArray = new Float32Array(maxPool * 3);
      attrMeta = new THREE.InstancedBufferAttribute(metaArray, 4);
      attrColor = new THREE.InstancedBufferAttribute(colorArray, 3);
      if (attrMeta.setUsage && THREE.DynamicDrawUsage) attrMeta.setUsage(THREE.DynamicDrawUsage);
      if (attrColor.setUsage && THREE.DynamicDrawUsage) attrColor.setUsage(THREE.DynamicDrawUsage);
      particleGeo.setAttribute("aMeta", attrMeta);
      particleGeo.setAttribute("aColor", attrColor);

      particleMat = new THREE.ShaderMaterial({
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        side: THREE.DoubleSide,
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.NormalBlending,
        depthWrite: false,
        depthTest: true,
        fog: false
      });
      createdMats.push(particleMat);

      particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, maxPool);
      particleMesh.name = "sd-winter-particles";
      particleMesh.frustumCulled = false;
      particleMesh.renderOrder = 4;
      particleMesh.count = 0;
      particleMesh.visible = false;
      matArray = particleMesh.instanceMatrix.array;
      if (particleMesh.instanceMatrix.setUsage && THREE.DynamicDrawUsage) {
        particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      group.add(particleMesh);

      /* Allocate SOA pools & fixed anchor/chimney tables once */
      pActive = new Uint8Array(maxPool);
      pKind = new Uint8Array(maxPool);
      px = new Float32Array(maxPool);
      py = new Float32Array(maxPool);
      pz = new Float32Array(maxPool);
      vx = new Float32Array(maxPool);
      vy = new Float32Array(maxPool);
      vz = new Float32Array(maxPool);
      pAge = new Float32Array(maxPool);
      pLife = new Float32Array(maxPool);
      pSize = new Float32Array(maxPool);
      pEndSize = new Float32Array(maxPool);
      pStretch = new Float32Array(maxPool);
      pRot = new Float32Array(maxPool);
      pSpin = new Float32Array(maxPool);
      pAlpha = new Float32Array(maxPool);
      pPhase = new Float32Array(maxPool);
      pR = new Float32Array(maxPool);
      pG = new Float32Array(maxPool);
      pB = new Float32Array(maxPool);

      anchors = new Array(maxAnchors);
      for (var ai = 0; ai < maxAnchors; ai++) {
        anchors[ai] = { x: 0, y: 0, z: 0, scale: 1, r: 1, g: 0.71, b: 0.35, phase: 0 };
      }
      anchorCount = 0;

      chimneys = new Array(maxChimneys);
      for (var ci = 0; ci < maxChimneys; ci++) {
        chimneys[ci] = { x: 0, y: 0, z: 0, acc: 0, rate: 2.6, phase: 0 };
      }
      chimneyCount = 0;

      transientCursor = 0;
      recycledCount = 0;
      lastHadInstances = false;
      sparkleAcc = 0.0;
      activeTotal = activeGlow = activeSmoke = activeStars = activePowder = activeSparkles = 0;
      elapsed = 0.0;
      motionTime = 0.0;
      disposed = false;
      mounted = true;

      scene.add(group);

      /* Apply initial quality, lite, reduceMotion & mood */
      if (opts.quality != null) WinterVFX.setQuality(opts.quality);
      else if (SD && SD.E && SD.E.quality) WinterVFX.setQuality(SD.E.quality);
      else syncTier();
      if (typeof opts.lite === "boolean") {
        explicitLite = opts.lite;
        syncTier();
      }

      /* No explicit option: follow live SD.E.reduceMotion / sensoryCalm (re-read every frame in update). */
      WinterVFX.setReduceMotion(opts.reduceMotion != null ? opts.reduceMotion : null);
      if (opts.calm != null) WinterVFX.setCalm(opts.calm);

      WinterVFX.setMood(opts.mood || "day", { instant: !!opts.instantMood });
      return WinterVFX;
    },

    setMood: function (mood, opts) {
      var key = typeof mood === "string" ? mood.trim().toLowerCase() : "day";
      if (!MOODS[key]) key = "day";
      moodName = key;
      targetAurora = MOODS[key].aurora;
      targetGlow = MOODS[key].glow;
      if (opts && opts.instant) {
        refreshMotionFlags();
        auroraAlpha = auroraGoal();
        glowStrength = targetGlow;
        if (auroraUniforms) auroraUniforms.uAlpha.value = auroraAlpha;
        if (auroraMesh) auroraMesh.visible = !lite && auroraAlpha > 0.004;
      }
      return WinterVFX;
    },

    setQuality: function (tier) {
      var t = typeof tier === "string" ? tier.trim().toLowerCase() : "auto";
      if (t === "lite" || t === "low") {
        qualityName = "low";
        explicitLite = true;
      } else if (t === "auto") {
        qualityName = "auto";
        explicitLite = null;
      } else if (QUALITY_CAPS[t]) {
        qualityName = t;
        explicitLite = false;
      } else {
        qualityName = "auto";
        explicitLite = null;
      }
      syncTier();
      return WinterVFX;
    },

    /* true forces reduced motion; false/null follows SD.E.reduceMotion || sensoryCalm (OR-combined). */
    setReduceMotion: function (yes) {
      rmOverride = !!yes;
      reduceMotion = false;
      refreshMotionFlags();
      if (reduceMotion) clearBurstParticles();
      return WinterVFX;
    },

    /* sensoryCalm override: true/false forces it, null follows SD.Access.is("sensoryCalm"). */
    setCalm: function (yes) {
      calmOverride = yes === null || yes === undefined ? null : !!yes;
      refreshMotionFlags();
      return WinterVFX;
    },

    isCalm: function () {
      return calmOverride !== null ? calmOverride : readAccessCalm();
    },

    addGlowAnchor: function (x, y, z, scale, color) {
      if (!mounted || disposed || anchorCount >= maxAnchors) return -1;
      if (!isFin(x) || !isFin(y) || !isFin(z)) return -1;
      var a = anchors[anchorCount];
      a.x = x;
      a.y = y;
      a.z = z;
      a.scale = isFin(scale) && scale > 0 ? scale : 1.6;
      a.phase = rand01() * 6.2831853;
      parseColor(color, a);
      return anchorCount++;
    },

    addChimney: function (x, y, z, rate) {
      if (!mounted || disposed || chimneyCount >= maxChimneys) return -1;
      if (!isFin(x) || !isFin(y) || !isFin(z)) return -1;
      var c = chimneys[chimneyCount];
      c.x = x;
      c.y = y;
      c.z = z;
      c.rate = isFin(rate) && rate > 0 ? clamp(rate, 0.2, 8.0) : 2.6;
      c.acc = 0.0;
      c.phase = rand01() * 6.2831853;
      return chimneyCount++;
    },

    burstStars: function (x, y, z, count) {
      if (!mounted || disposed || !pActive) return 0;
      refreshMotionFlags();
      if (reduceMotion || calm) return 0;
      if (!isFin(x) || !isFin(y) || !isFin(z)) return 0;
      var n = isFin(count) ? Math.floor(count) : 16;
      if (n <= 0) return 0;
      if (lite) n = Math.max(1, Math.round(n * 0.45));
      if (n > poolCap) n = poolCap;
      var spawned = 0;
      for (var i = 0; i < n; i++) {
        var slot = allocTransientSlot();
        if (slot < 0) break;
        var ang = (i / n) * 6.2831853 + randRange(-0.28, 0.28);
        var spd = randRange(1.6, 4.4);
        pActive[slot] = 1;
        pKind[slot] = KIND_STAR;
        px[slot] = x + randRange(-0.18, 0.18);
        py[slot] = y + randRange(-0.1, 0.2);
        pz[slot] = z + randRange(-0.18, 0.18);
        vx[slot] = Math.cos(ang) * spd;
        vy[slot] = randRange(2.4, 5.2);
        vz[slot] = Math.sin(ang) * spd;
        pAge[slot] = 0.0;
        pLife[slot] = randRange(0.75, 1.35);
        pSize[slot] = randRange(0.32, 0.58);
        pEndSize[slot] = 0.08;
        pStretch[slot] = 1.0;
        pRot[slot] = randRange(0.0, 6.2831853);
        pSpin[slot] = randRange(-2.6, 2.6);
        pAlpha[slot] = randRange(0.82, 1.0);
        pPhase[slot] = rand01();
        pR[slot] = 1.0;
        pG[slot] = randRange(0.78, 0.92);
        pB[slot] = randRange(0.24, 0.45);
        spawned++;
      }
      return spawned;
    },

    burstPowder: function (x, y, z, dx, dz, count) {
      if (!mounted || disposed || !pActive) return 0;
      refreshMotionFlags();
      if (reduceMotion || calm) return 0;
      if (!isFin(x) || !isFin(y) || !isFin(z)) return 0;
      var n = isFin(count) ? Math.floor(count) : 14;
      if (n <= 0) return 0;
      if (lite) n = Math.max(1, Math.round(n * 0.45));
      if (n > poolCap) n = poolCap;
      var dirX = isFin(dx) ? dx : 0.0;
      var dirZ = isFin(dz) ? dz : -1.0;
      var dLen = Math.sqrt(dirX * dirX + dirZ * dirZ);
      if (dLen > 0.0001) {
        dirX /= dLen;
        dirZ /= dLen;
      } else {
        dirX = 0.0;
        dirZ = -1.0;
      }
      var perpX = -dirZ;
      var perpZ = dirX;
      var launchRot = Math.atan2(0.45, Math.abs(dirX) + 0.35);
      var spawned = 0;
      for (var i = 0; i < n; i++) {
        var slot = allocTransientSlot();
        if (slot < 0) break;
        var fwd = randRange(1.4, 4.6);
        var side = randRange(-1.4, 1.4);
        pActive[slot] = 1;
        pKind[slot] = KIND_POWDER;
        px[slot] = x + randRange(-0.15, 0.15);
        py[slot] = y + randRange(0.02, 0.18);
        pz[slot] = z + randRange(-0.15, 0.15);
        vx[slot] = dirX * fwd + perpX * side;
        vy[slot] = randRange(0.9, 2.7);
        vz[slot] = dirZ * fwd + perpZ * side;
        pAge[slot] = 0.0;
        pLife[slot] = randRange(0.48, 0.95);
        pSize[slot] = randRange(0.24, 0.44);
        pEndSize[slot] = randRange(0.75, 1.25);
        pStretch[slot] = randRange(1.3, 1.85);
        pRot[slot] = launchRot + randRange(-0.55, 0.55);
        pSpin[slot] = randRange(-1.1, 1.1);
        pAlpha[slot] = randRange(0.58, 0.85);
        pPhase[slot] = rand01();
        pR[slot] = randRange(0.90, 0.98);
        pG[slot] = randRange(0.94, 1.0);
        pB[slot] = 1.0;
        spawned++;
      }
      return spawned;
    },

    update: function (dt, t) {
      if (!mounted || disposed) return;
      var safeDt = isFin(dt) ? clamp(dt, 0.0, 0.1) : 0.0;
      if (isFin(t)) elapsed = t;
      else elapsed += safeDt;

      /* Re-read SD.E.reduceMotion / sensoryCalm every frame (cheap bools, zero allocations) */
      refreshMotionFlags();
      if (!reduceMotion) motionTime += safeDt;

      /* Keep E.lite respected even if toggled dynamically after mount */
      var wantLite = isLiteNow();
      if (wantLite !== lite) syncTier();

      /* Smooth mood transitions */
      var fadeK = safeDt > 0.0 ? 1.0 - Math.exp(-safeDt * 1.8) : 0.0;
      var wantAur = auroraGoal();
      auroraAlpha += (wantAur - auroraAlpha) * fadeK;
      if (Math.abs(wantAur - auroraAlpha) < 0.002) auroraAlpha = wantAur;
      if (lite) auroraAlpha = 0.0;

      glowStrength += (targetGlow - glowStrength) * fadeK;
      if (Math.abs(targetGlow - glowStrength) < 0.002) glowStrength = targetGlow;

      /* Draw call 1: Aurora ribbon visibility & uniforms */
      var showAurora = !lite && auroraAlpha > 0.004;
      auroraMesh.visible = showAurora;
      if (showAurora) {
        auroraUniforms.uAlpha.value = auroraAlpha;
        auroraUniforms.uTime.value = reduceMotion ? motionTime : elapsed;
        auroraUniforms.uShimmer.value = reduceMotion ? 0.0 : 1.0;
        var cam = followTarget || (SD && SD.E && SD.E.camera) || null;
        if (cam && cam.position) {
          auroraMesh.position.set(cam.position.x, cam.position.y, cam.position.z);
        }
      } else {
        auroraUniforms.uAlpha.value = 0.0;
      }

      /* Emit curling smoke wisps from registered chimneys */
      var rateScale = lite ? 0.45 : 1.0;
      var ci, ch;
      if (safeDt > 0.0) {
        for (ci = 0; ci < chimneyCount; ci++) {
          ch = chimneys[ci];
          ch.acc += safeDt * ch.rate * rateScale;
          while (ch.acc >= 1.0) {
            ch.acc -= 1.0;
            spawnSmokeWisp(ch.x, ch.y, ch.z, ch.phase);
          }
        }
      }

      /* Emit gentle twilight/aurora snow-sparkles (diamond dust) in the same InstancedMesh pool */
      if (safeDt > 0.0 && !lite && !reduceMotion && !calm && targetAurora > 0.1) {
        var camSp = followTarget || (SD && SD.E && SD.E.camera) || null;
        var spX = camSp && camSp.position && isFin(camSp.position.x) ? camSp.position.x : 0.0;
        var spY = camSp && camSp.position && isFin(camSp.position.y) ? camSp.position.y : 0.0;
        var spZ = camSp && camSp.position && isFin(camSp.position.z) ? camSp.position.z : 0.0;
        sparkleAcc += safeDt * SPARKLE_RATE * targetAurora;
        while (sparkleAcc >= 1.0) {
          sparkleAcc -= 1.0;
          spawnSparkle(spX, spY, spZ);
        }
      }

      /* Pack active instances into single GPU InstancedMesh (zero allocations) */
      var writeIdx = 0;
      var nGlow = 0, nSmoke = 0, nStars = 0, nPowder = 0, nSparkles = 0;

      /* Glow anchors first so bursts never evict hearth/window glow halos */
      if (glowStrength > 0.005 && anchorCount > 0) {
        var maxGlowSlots = Math.floor(poolCap * 0.4);
        if (maxGlowSlots < 1) maxGlowSlots = 1;
        var glowLimit = anchorCount < maxGlowSlots ? anchorCount : maxGlowSlots;
        var noFlicker = reduceMotion || calm;
        var flickerT = noFlicker ? 0.0 : elapsed;
        for (var ai = 0; ai < glowLimit && writeIdx < poolCap; ai++) {
          var a = anchors[ai];
          var flick = noFlicker ? 1.0 : (0.9 + 0.1 * Math.sin(flickerT * 3.1 + a.phase) * Math.cos(flickerT * 1.7 + a.phase * 0.7));
          var gScale = a.scale * (0.96 + 0.04 * flick);
          var gAlpha = glowStrength * 0.56 * flick;
          writeInstance(writeIdx++, KIND_GLOW, a.x, a.y, a.z, gScale, gScale, gAlpha, 0.0, a.phase, a.r, a.g, a.b);
          nGlow++;
        }
      }

      /* Transient particles: smoke, stars, powder */
      var i, kind, age, life, u, invU, size, alpha, drag, curlX, curlZ, sx, sy, rot;
      var curlScale = reduceMotion ? 0.0 : 1.0;
      for (i = 0; i < poolCap && writeIdx < poolCap; i++) {
        if (!pActive[i]) continue;
        kind = pKind[i];
        age = pAge[i] + safeDt;
        life = pLife[i];
        if (age >= life) {
          pActive[i] = 0;
          continue;
        }
        pAge[i] = age;
        u = age / life;
        invU = 1.0 - u;

        if (kind === KIND_SMOKE) {
          if (safeDt > 0.0) {
            curlX = Math.sin(elapsed * 1.3 + pPhase[i] * 6.2831853 + py[i] * 0.45) * 0.55 * curlScale;
            curlZ = Math.cos(elapsed * 1.05 + pPhase[i] * 5.1 + py[i] * 0.4) * 0.42 * curlScale;
            px[i] += (vx[i] + curlX) * safeDt;
            py[i] += vy[i] * safeDt;
            pz[i] += (vz[i] + curlZ) * safeDt;
            vy[i] *= (1.0 - safeDt * 0.14);
            pRot[i] += pSpin[i] * safeDt * curlScale;
          }
          alpha = pAlpha[i] * Math.min(1.0, u / 0.18) * invU * invU;
          size = pSize[i] + (pEndSize[i] - pSize[i]) * u;
          sx = size; sy = size; rot = pRot[i];
        } else if (kind === KIND_STAR) {
          if (safeDt > 0.0) {
            vy[i] -= 4.6 * safeDt;
            drag = Math.max(0.0, 1.0 - safeDt * 0.9);
            vx[i] *= drag;
            vz[i] *= drag;
            px[i] += vx[i] * safeDt;
            py[i] += vy[i] * safeDt;
            pz[i] += vz[i] * safeDt;
            pRot[i] += pSpin[i] * safeDt;
          }
          var twinkle = 0.72 + 0.28 * Math.sin(elapsed * 16.0 + pPhase[i] * 6.2831853);
          alpha = pAlpha[i] * invU * twinkle;
          size = pSize[i] + (pEndSize[i] - pSize[i]) * u;
          sx = size; sy = size; rot = pRot[i];
        } else if (kind === KIND_SPARKLE) {
          if (safeDt > 0.0) {
            px[i] += (vx[i] + Math.sin(elapsed * 0.9 + pPhase[i] * 6.2831853) * 0.16) * safeDt;
            py[i] += vy[i] * safeDt;
            pz[i] += (vz[i] + Math.cos(elapsed * 0.7 + pPhase[i] * 5.2) * 0.16) * safeDt;
            pRot[i] += pSpin[i] * safeDt;
          }
          var sTwinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 5.2 + pPhase[i] * 12.56637));
          alpha = pAlpha[i] * Math.min(1.0, u / 0.22) * invU * sTwinkle;
          size = pSize[i] + (pEndSize[i] - pSize[i]) * u;
          sx = size; sy = size; rot = pRot[i];
        } else {
          if (safeDt > 0.0) {
            vy[i] -= 5.8 * safeDt;
            drag = Math.max(0.0, 1.0 - safeDt * 2.2);
            vx[i] *= drag;
            vz[i] *= drag;
            px[i] += vx[i] * safeDt;
            py[i] += vy[i] * safeDt;
            pz[i] += vz[i] * safeDt;
            pRot[i] += pSpin[i] * safeDt;
          }
          alpha = pAlpha[i] * Math.min(1.0, u / 0.10) * invU;
          size = pSize[i] + (pEndSize[i] - pSize[i]) * u;
          sx = size * (1.0 + (pStretch[i] - 1.0) * invU);
          sy = size;
          rot = pRot[i];
        }

        if (alpha > 0.002) {
          if (kind === KIND_SMOKE) nSmoke++;
          else if (kind === KIND_STAR) nStars++;
          else if (kind === KIND_SPARKLE) nSparkles++;
          else nPowder++;
          writeInstance(writeIdx++, kind, px[i], py[i], pz[i], sx, sy, alpha, rot, pPhase[i], pR[i], pG[i], pB[i]);
        }
      }

      activeTotal = writeIdx;
      activeGlow = nGlow;
      activeSmoke = nSmoke;
      activeStars = nStars;
      activePowder = nPowder;
      activeSparkles = nSparkles;

      particleMesh.count = writeIdx;
      particleMesh.visible = writeIdx > 0;
      if (writeIdx > 0 || lastHadInstances) {
        particleMesh.instanceMatrix.needsUpdate = true;
        attrMeta.needsUpdate = true;
        attrColor.needsUpdate = true;
      }
      lastHadInstances = writeIdx > 0;
    },

    stats: function () {
      var aurVis = !!(auroraMesh && auroraMesh.visible);
      var partVis = !!(particleMesh && particleMesh.visible && particleMesh.count > 0);
      return {
        mounted: mounted,
        disposed: disposed,
        mood: moodName,
        quality: qualityName,
        lite: lite,
        reduceMotion: reduceMotion,
        calm: calm,
        drawCalls: (aurVis ? 1 : 0) + (partVis ? 1 : 0),
        maxDrawCalls: 2,
        auroraVisible: aurVis,
        auroraAlpha: auroraAlpha,
        auroraTarget: auroraGoal(),
        glowStrength: glowStrength,
        poolMax: maxPool,
        poolCap: poolCap,
        activeParticles: activeTotal,
        activeGlow: activeGlow,
        activeSmoke: activeSmoke,
        activeStars: activeStars,
        activePowder: activePowder,
        activeSparkles: activeSparkles,
        anchors: anchorCount,
        chimneys: chimneyCount,
        recycled: recycledCount,
        resources: {
          geometries: createdGeos.length,
          materials: createdMats.length,
          textures: createdTexs.length
        }
      };
    },

    getStats: function () {
      return WinterVFX.stats();
    },

    dispose: function () {
      if (disposed && !mounted) return WinterVFX;
      var i;
      if (group && scene && typeof scene.remove === "function") {
        scene.remove(group);
      }
      if (particleMesh && typeof particleMesh.dispose === "function") {
        particleMesh.dispose();
      }
      for (i = 0; i < createdGeos.length; i++) {
        if (createdGeos[i] && typeof createdGeos[i].dispose === "function") createdGeos[i].dispose();
      }
      for (i = 0; i < createdMats.length; i++) {
        if (createdMats[i] && typeof createdMats[i].dispose === "function") createdMats[i].dispose();
      }
      for (i = 0; i < createdTexs.length; i++) {
        if (createdTexs[i] && typeof createdTexs[i].dispose === "function") createdTexs[i].dispose();
      }
      createdGeos = [];
      createdMats = [];
      createdTexs = [];

      scene = null;
      group = null;
      followTarget = null;
      auroraGeo = auroraMat = auroraMesh = auroraUniforms = null;
      particleGeo = particleMat = particleMesh = null;
      attrMeta = attrColor = null;
      matArray = metaArray = colorArray = null;
      pActive = pKind = null;
      px = py = pz = vx = vy = vz = null;
      pAge = pLife = pSize = pEndSize = pStretch = pRot = pSpin = pAlpha = pPhase = null;
      pR = pG = pB = null;
      anchors = [];
      anchorCount = 0;
      chimneys = [];
      chimneyCount = 0;
      activeTotal = activeGlow = activeSmoke = activeStars = activePowder = activeSparkles = 0;
      sparkleAcc = 0.0;
      auroraAlpha = 0.0;
      targetAurora = 0.0;
      glowStrength = 0.0;
      targetGlow = 0.0;
      lastHadInstances = false;
      mounted = false;
      disposed = true;
      return WinterVFX;
    }
  };

  /* Expose shader strings read-only for static WebGL1 linting tests. */
  WinterVFX.SHADERS = Object.freeze({
    auroraVert: AURORA_VERT,
    auroraFrag: AURORA_FRAG,
    particleVert: PARTICLE_VERT,
    particleFrag: PARTICLE_FRAG
  });

  SD.WinterVFX = WinterVFX;
})(window.SD = window.SD || {});
