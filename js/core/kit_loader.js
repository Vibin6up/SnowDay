/* Snow Day core: Art-Kit loader and shared Pixar sd_clay shader (F-23).
 * Classic script (IIFE on window.SD.Kit, no ES modules/bundler).
 * Default OFF behind SD.Kit.enabled (?kit=1 or localStorage["snowDay.kit"] === "1").
 * Falls back gracefully to procedural SD.Kid on any fetch, version, or loader error.
 *
 * Exports SD.Kit:
 *   enabled, manifest, palette, cache, decoded, kidGeo, clips, base, shared, quality, failed, lastError, shaders
 *   load(base?)            -> Promise<SD.Kit> (cache: "no-cache", validates contract major 1.x)
 *   asset(id)              -> Promise<asset>  (lazy GLB via THREE.GLTFLoader, ?v=<sha256[:10]>, shared geos)
 *   instance(asset, opt?)  -> THREE.Group
 *   setLod(grp, lod), setShapes(grp, weights), expression(name)
 *   paletteFor(over), initShared(), material(over, morph, skin), releaseMaterial(m)
 *   setPreset(name, lamps), setQuality(tier), setTime(sec)
 *   decode(asset, lod), loadClips(pack), animate(kid), fallbackKid(look, opts)
 *   Pure helpers: resolveEnabled, checkContractVersion, assetUrl, sortLodNodes, remapAttributes, buildGrainData
 */
(function (global) {
  "use strict";
  var SD = global.SD = global.SD || {};
  var Kit = SD.Kit = SD.Kit || {};
  var CONTRACT_MAJOR = 1;
  var MAX_LAMPS = 3;
  var warned = Object.create(null);

  function warnOnce(key, msg, err) {
    if (warned[key]) return;
    warned[key] = 1;
    if (global.console && typeof global.console.warn === "function") {
      if (err !== undefined) global.console.warn("[SD.Kit] " + msg, err);
      else global.console.warn("[SD.Kit] " + msg);
    }
  }

  /* ---------- Pure helpers (safe without THREE / DOM) ---------- */
  function resolveEnabled(search, storage) {
    try {
      if (search != null && search !== "") {
        var qs = String(search);
        if (typeof URLSearchParams === "function") {
          var params = new URLSearchParams(qs);
          if (params.has("kit")) return params.get("kit") === "1";
        } else {
          var m = qs.match(/(?:^\?|&)kit=([^&]*)/);
          if (m) return decodeURIComponent(m[1]) === "1";
        }
      }
    } catch (e) {}
    try {
      if (storage && typeof storage.getItem === "function") {
        return storage.getItem("snowDay.kit") === "1";
      }
    } catch (e) {}
    return false;
  }

  function parseMajor(ver) {
    if (ver === null || ver === undefined) return null;
    var s = String(ver).trim();
    var m = s.match(/^(\d+)(?:\.\d+)*(?:[-+].*)?$/);
    return m ? parseInt(m[1], 10) : null;
  }

  function checkContractVersion(version, expected) {
    var got = parseMajor(version);
    var want = expected === undefined ? CONTRACT_MAJOR : parseMajor(expected);
    if (got === null || want === null) return false;
    return got === want;
  }

  function normalizeBase(base) {
    var b = base == null ? "assets/kit/" : String(base);
    if (b && b.charAt(b.length - 1) !== "/") b += "/";
    return b;
  }

  function assetUrl(base, entry) {
    var url = normalizeBase(base) + (entry && entry.file ? entry.file : "");
    var sha = entry && entry.sha256 ? String(entry.sha256).slice(0, 10) : "";
    if (!sha) return url;
    return url + (url.indexOf("?") >= 0 ? "&" : "?") + "v=" + encodeURIComponent(sha);
  }

  function sortLodNodes(nodes) {
    return (nodes || []).slice().sort(function (x, y) {
      var a = (x && x.name) ? String(x.name) : "";
      var b = (y && y.name) ? String(y.name) : "";
      return a < b ? -1 : (a > b ? 1 : 0);
    });
  }

  function remapAttributes(geo) {
    if (!geo || !geo.attributes) return geo;
    if (geo.attributes.color) {
      geo.setAttribute("sdc", geo.attributes.color);
      if (typeof geo.deleteAttribute === "function") geo.deleteAttribute("color");
      else delete geo.attributes.color;
    }
    if (geo.attributes._sd) {
      geo.setAttribute("sds", geo.attributes._sd);
      if (typeof geo.deleteAttribute === "function") geo.deleteAttribute("_sd");
      else delete geo.attributes._sd;
    }
    return geo;
  }

  /* Deterministic 64x64 one-channel clay grain (blurred once so it reads as clay, not static). */
  function buildGrainData(size) {
    var n = size || 64, d = new Uint8Array(n * n), s = 12345;
    var rnd = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    var base = new Float32Array(n * n), i, x, y, dx, dy, acc;
    for (i = 0; i < n * n; i++) base[i] = rnd();
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        acc = 0;
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            acc += base[((y + dy + n) % n) * n + ((x + dx + n) % n)];
          }
        }
        d[y * n + x] = Math.max(0, Math.min(255, Math.round((acc / 9 - 0.5) * 2.6 * 255 + 127.5)));
      }
    }
    return d;
  }

  function normalizePresetName(name, palette) {
    var presets = (palette && palette.presets) || {};
    if (name && presets[name]) return name;
    if (palette && palette.day && presets[palette.day]) return palette.day;
    if (presets.golden) return "golden";
    var keys = Object.keys(presets);
    return keys.length ? keys[0] : "";
  }

  /* ---------- Pixar sd_clay shader (WebGL1 / Three.js r128 safe) ----------
   * - Zero extra draw calls, zero extra vertex attributes, zero extra texture units.
   * - No dFdx/dFdy/fwidth, no round(), no dynamic fragment array indexing.
   * - Guards all pow(max(x, 0.), p) and sqrt(max(x, 0.)).
   * - Compiles to 2 programs per tier (morphTargets: true / false).
   */
  var UNI = "uniform vec3 sunDir, litC, shadeC, rimC, rimC2, fogC, lampC; uniform vec3 lampP[3]; uniform float lampK, glowK, grainK, sparkleK, night, skinK, tw; uniform vec2 fogR;";
  var LIGHT = [
    "float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "vec3 sdSafeNorm(vec3 v){ float l = length(v); return l > 1e-4 ? v / l : vec3(0., 0., 1.); }",
    "vec3 sdLight(vec3 N, vec3 V, vec3 W, vec3 O, vec3 a, vec4 FA, vec4 FB, vec3 aux, float g, float fg){",
    "  float wrap = FA.x, spec = FA.y, gloss = FA.z, rimK = FA.w, glow = FB.x, warm = FB.y, sparkle = FB.z, sheen = FB.w;",
    "  float isSkin = warm;",
    "  float isEye = step(.4, glow) * step(glow, .6);",
    "  float isHair = step(.85, sheen);",
    "  float isWool = step(.35, sheen) * step(sheen, .65);",
    "  float isSnow = smoothstep(.7, 1., sparkle);",
    "  float gk = grainK * fg * (1. - glow) * (1. - warm) * (1. - isEye) * (1. - .6 * isHair);",
    "  N = sdSafeNorm(N + (g - .5) * .14 * gk * sdSafeNorm(cross(N, vec3(0., 1., .001))));",
    "  #ifndef SD_LOW",
    "  float rib = sin(O.x * 165. + O.z * 115.) * .65 + sin(O.y * 195.) * .35;",
    "  N = sdSafeNorm(N + sdSafeNorm(cross(N, vec3(0., 0., 1.) + vec3(1e-4, 0., 0.))) * rib * .06 * isWool);",
    "  #endif",
    "  a = mix(a, a * vec3(1.02, .985, .955), isEye);",
    "  float ir = clamp((aux.z - .14) / .19, 0., 1.);",
    "  float irisRing = (1. + .26 * (1. - ir) * (1. - smoothstep(-.35, .2, N.y))) * mix(1., .42, smoothstep(.72, 1., ir));",
    "  a *= mix(1., irisRing, isEye * step(.5, aux.y));",
    "  float nd = dot(N, sunDir);",
    "  float d = (nd + wrap) / (1. + wrap);",
    "  float wrapD = clamp((nd + .55) / 1.55, 0., 1.);",
    "  float b = .34 * smoothstep(-.42, -.06, d) + .36 * smoothstep(.02, .34, d) + .30 * smoothstep(.46, .86, d);",
    "  b = mix(b, smoothstep(-.55, .95, d), isSkin * .85);",
    "  vec3 sh = mix(shadeC, shadeC * vec3(1.22, .90, .84) + vec3(.04, 0., 0.), isSkin);",
    "  float lk = isSkin * skinK; vec3 LM = vec3(.2126, .7152, .0722);",
    "  vec3 li = mix(litC, vec3(dot(litC, LM)) * vec3(1.10, .985, .90), lk);",
    "  sh = mix(sh, vec3(dot(sh, LM)) * vec3(1.20, .97, .88) * (1. + .22 * night), lk);",
    "  vec3 c = a * mix(sh, li, b) * (.97 + .06 * g * gk);",
    "  vec3 pl = vec3(0.);",
    "  for (int i = 0; i < 3; i++){ vec3 L = lampP[i] - W; float r = length(L); pl += lampC * max(dot(N, L / max(r, 1e-4)) * .6 + .4, 0.) / (1. + r * r * .9); }",
    "  c += a * pl * lampK;",
    "  c += a * vec3(.05, .07, .12) * max(N.y, 0.) * (1. - night * .6);",
    "  float nv = max(dot(N, V), 0.), fr = pow(max(1. - nv, 0.), 3.);",
    "  float sssMask = smoothstep(-.52, .08, nd) * (1. - smoothstep(-.02, .58, nd));",
    "  float thin = .45 + .55 * clamp(1. - aux.x, 0., 1.) + .30 * pow(max(1. - nv, 0.), 2.2);",
    "  c += a * vec3(1., .34, .22) * sssMask * thin * (.24 - .08 * night) * (1. - .35 * lk) * isSkin;",
    "  c += mix(rimC, rimC2, smoothstep(-.2, .7, N.x)) * fr * rimK * (.35 + .65 * max(N.y, 0.)) * (.55 + .5 * night) * (1. - .55 * lk);",
    "  vec3 H = sdSafeNorm(sunDir + V); float nh = max(dot(N, H), 0.);",
    "  vec3 baseSpec = litC * spec * pow(max(nh, 0.), max(gloss, 1.)) * smoothstep(-.1, .2, nd);",
    "  vec3 skinSpec = litC * (pow(max(nh, 0.), 28.) * .025 + pow(max(1. - nv, 0.), 2.8) * .055 * wrapD) * smoothstep(-.15, .25, nd);",
    "  c += mix(baseSpec, skinSpec, isSkin);",
    "  vec3 T = sdSafeNorm(vec3(0., 1., 0.) - N * N.y + vec3(1e-4, 0., 0.));",
    "  vec3 T1 = sdSafeNorm(T + N * .20), T2 = sdSafeNorm(T - N * .14);",
    "  float t1h = dot(T1, H), t2h = dot(T2, H);",
    "  float s1 = pow(max(sqrt(max(0., 1. - t1h * t1h)), 0.), 22.);",
    "  float s2 = pow(max(sqrt(max(0., 1. - t2h * t2h)), 0.), 40.);",
    "  float hairLit = smoothstep(-.25, .35, nd) * (.45 + .55 * b) * isHair;",
    "  c += (mix(a, litC, .55) * s1 * .28 + a * vec3(1.18, 1.05, .90) * s2 * .22) * hairLit;",
    "  c += a * sheen * .30 * (1. - .55 * isHair) * pow(max(1. - abs(dot(N, V)), 0.), 1.6) * (.5 + .5 * b);",
    "  float lidAO = 1. - .34 * smoothstep(.06, .44, N.y);",
    "  vec3 lidC = mix(vec3(1.), mix(vec3(.82, .78, .90), vec3(1.), lidAO), isEye);",
    "  c *= lidC;",
    "  #ifndef SD_LOW",
    "  float spDist = (1. - smoothstep(6., 38., length(W - cameraPosition)));",
    "  vec3 sc = floor(O * 135.); float rn = h3(sc);",
    "  vec3 mn = sdSafeNorm(N + (vec3(rn, h3(sc + 7.1), h3(sc + 13.7)) - .5) * .85);",
    "  float phase = .55 + .45 * sin(tw * 1.4 + rn * 31.4);",
    "  float gl = smoothstep(.76, .97, pow(max(dot(mn, H), 0.), 26.)) * step(.955, rn) * phase;",
    "  c += litC * gl * sparkle * mix(.75, 1., isSnow) * b * .65 * spDist * sparkleK * grainK;",
    "  #endif",
    "  c -= max(c - .84, 0.) * .40;",
    "  vec3 outC = mix(c, a * mix(1., glowK, step(.75, glow)) * lidC, glow);",
    "  #ifndef SD_LOW",
    "  vec3 H1 = sdSafeNorm(sunDir + V);",
    "  float g1 = smoothstep(.982, .994, max(dot(N, H1), 0.)) * .90;",
    "  vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);",
    "  vec3 H2 = sdSafeNorm(V + .30 * cu - .16 * cr);",
    "  float g2 = smoothstep(.989, .996, max(dot(N, H2), 0.)) * .60;",
    "  outC += mix(litC, vec3(1.), .6) * (g1 + g2) * isEye;",
    "  outC -= max(outC - .96, 0.) * .60 * isEye;",
    "  #endif",
    "  return outC;",
    "}"
  ].join("\n");

  var VS = [
    "attribute vec4 sdc;",
    "attribute vec4 sds;",
    "uniform vec3 pal[16]; uniform vec4 famA[12]; uniform vec4 famB[12]; uniform float famG[12]; uniform vec3 aoCool, aoWarm;",
    "#ifdef SD_LOW",
    "varying vec3 vLit, vEyeN; varying float vFog, vEye;", UNI, LIGHT,
    "#else",
    "varying vec3 vCol, vN, vW, vO, vAux; varying vec4 vFA, vFB; varying float vG;",
    "#endif",
    "#include <common>",
    "#include <morphtarget_pars_vertex>",
    "#include <skinning_pars_vertex>",
    "void main(){",
    "  vec3 transformed = position; vec3 objectNormal = normal;",
    "  vec3 restN = normal / max(length(normal), 1e-5);",
    "  #include <skinbase_vertex>",
    "  #include <skinnormal_vertex>",
    "  #include <morphtarget_vertex>",
    "  #include <skinning_vertex>",
    "  vec3 nn = objectNormal;",
    "  #ifdef USE_INSTANCING",
    "    transformed = (instanceMatrix * vec4(transformed, 1.)).xyz; nn = mat3(instanceMatrix) * nn;",
    "  #endif",
    "  vec4 w = modelMatrix * vec4(transformed, 1.);",
    "  vec3 worldN = normalize(mat3(modelMatrix) * nn);",
    "  #ifdef USE_SKINNING",
    "  vec3 objP = position * length(modelMatrix[0].xyz);",
    "  #else",
    "  vec3 objP = transformed * length(modelMatrix[0].xyz);",
    "  #endif",
    "  int f = int(clamp(floor(sds.w + .5), 0., 11.));",
    "  vec4 fa = famA[f]; vec4 fb = famB[f]; float fg = famG[f];",
    "  vec3 c = pow(max(sdc.rgb, vec3(0.)), vec3(1. / 2.2));",
    "  if (sds.x > .5) c = mix(pal[int(clamp(floor(sds.x + .5), 0., 15.))], pal[int(clamp(floor(sds.y + .5), 0., 15.))], sds.z / 255.);",
    "  float gazeLen = max(length(vec3(sign(position.x) * .26, .024, .965)), 1e-5);",
    "  vec3 gazeAxis = vec3(sign(position.x) * .26, .024, .965) / gazeLen;",
    "  vec3 aux = vec3(sdc.a, step(4.5, sds.x) * step(sds.x, 5.5), length(cross(restN, gazeAxis)));",
    "  float isEyeV = step(.4, fb.x) * step(fb.x, .6);",
    "  vec3 eyeAO = mix(vec3(.95, .88, .86), vec3(1.), aux.x);",
    "  vec3 col = c * mix(mix(mix(aoCool, aoWarm, fb.y), vec3(1.), sdc.a), eyeAO, isEyeV);",
    "  vec3 worldP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;",
    "  #ifdef SD_LOW",
    "  vLit = sdLight(worldN, normalize(cameraPosition - worldP), worldP, objP, col, fa, fb, aux, .5, 0.);",
    "  vFog = smoothstep(fogR.x, fogR.y, length(worldP - cameraPosition)) * (1. - fb.x * .6);",
    "  vEyeN = worldN; vEye = isEyeV;",
    "  #else",
    "  vCol = col; vN = worldN; vW = worldP; vO = objP; vAux = aux; vFA = fa; vFB = fb; vG = fg;",
    "  #endif",
    "}"
  ].join("\n");

  var FS = [
    "precision highp float;",
    "#ifdef SD_LOW",
    "varying vec3 vLit, vEyeN; varying float vFog, vEye; uniform vec3 fogC, litC;",
    "vec3 sdSafeNorm(vec3 v){ float l = length(v); return l > 1e-4 ? v / l : vec3(0., 0., 1.); }",
    "void main(){",
    "  vec3 c = vLit;",
    "  if (vEye > .5) {",
    "    vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);",
    "    vec3 cv = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);",
    "    float g2 = smoothstep(.985, .995, max(dot(sdSafeNorm(vEyeN), sdSafeNorm(cv + .30 * cu - .16 * cr)), 0.)) * .65;",
    "    c += mix(litC, vec3(1.), .6) * g2;",
    "    c -= max(c - .96, 0.) * .60;",
    "  }",
    "  gl_FragColor = vec4(mix(c, fogC, vFog), 1.);",
    "}",
    "#else",
    "varying vec3 vCol, vN, vW, vO, vAux; varying vec4 vFA, vFB; varying float vG;", UNI,
    "uniform sampler2D grain;", LIGHT,
    "void main(){",
    "  vec3 N = sdSafeNorm(vN), V = sdSafeNorm(cameraPosition - vW);",
    "  float g = texture2D(grain, vO.xy * 2.3 + vO.zz * 1.7).r;",
    "  vec3 c = sdLight(N, V, vW, vO, vCol, vFA, vFB, vAux, g, vG);",
    "  float fog = smoothstep(fogR.x, fogR.y, length(vW - cameraPosition)) * (1. - vFB.x * .6);",
    "  gl_FragColor = vec4(mix(c, fogC, fog), 1.);",
    "}",
    "#endif"
  ].join("\n");

  /* ---------- Runtime state ---------- */
  var storage = null;
  try { storage = global.localStorage; } catch (e) { storage = null; }
  var search = (global.location && global.location.search) || "";

  Kit.CONTRACT_MAJOR = CONTRACT_MAJOR;
  Kit.MAX_LAMPS = MAX_LAMPS;
  Kit.enabled = Kit.enabled !== undefined ? !!Kit.enabled : resolveEnabled(search, storage);
  Kit.manifest = Kit.manifest || null;
  Kit.palette = Kit.palette || null;
  Kit.cache = Kit.cache || {};
  Kit.decoded = Kit.decoded || {};
  Kit.kidGeo = Kit.kidGeo || {};
  Kit.clips = Kit.clips || {};
  Kit.base = Kit.base || "";
  Kit.shared = Kit.shared || null;
  Kit.quality = Kit.quality || "high";
  Kit.failed = false;
  Kit.lastError = null;
  Kit._loadPromise = null;
  Kit._clipPromises = Kit._clipPromises || {};
  Kit._materials = Kit._materials || new Set();
  Kit.shaders = { UNI: UNI, LIGHT: LIGHT, VS: VS, FS: FS };

  /* Export pure helpers */
  Kit.resolveEnabled = resolveEnabled;
  Kit.checkContractVersion = checkContractVersion;
  Kit.assetUrl = assetUrl;
  Kit.sortLodNodes = sortLodNodes;
  Kit.remapAttributes = remapAttributes;
  Kit.buildGrainData = buildGrainData;
  Kit.normalizePresetName = normalizePresetName;
  Kit._warnOnce = warnOnce;

  function T3() { return global.THREE; }
  function hex(h) {
    var T = T3();
    var c = new T.Color(h);
    return new T.Vector3(c.r, c.g, c.b);
  }

  function grainTexture() {
    var T = T3(), n = 64, d = buildGrainData(n);
    var t = new T.DataTexture(d, n, n, T.LuminanceFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    t.userData = { shared: true, bytes: Math.round(n * n * 4 / 3) };
    return t;
  }

  Kit.initShared = function () {
    var T = T3();
    if (!T || !Kit.palette) return null;
    var P = Kit.palette, fa = [], fb = [], fg = [], i, f;
    for (i = 0; i < 12; i++) {
      f = P.families[i] || P.families[0];
      fa.push(new T.Vector4(f.wrap, f.spec, f.gloss, f.rim));
      fb.push(new T.Vector4(f.glow, f.warm, f.sparkle, f.sheen));
      fg.push((i === 10 || f.name === "eye") ? 0 : (f.grain == null ? 1 : f.grain));
    }
    var low = Kit.quality === "low";
    Kit.shared = {
      famA: { value: fa },
      famB: { value: fb },
      famG: { value: fg },
      aoCool: { value: hex(P.ao_cool) },
      aoWarm: { value: hex(P.ao_warm) },
      sunDir: { value: new T.Vector3(0, 1, 0) },
      litC: { value: new T.Vector3(1, 1, 1) },
      shadeC: { value: new T.Vector3(0.6, 0.7, 0.9) },
      rimC: { value: new T.Vector3(1, 1, 1) },
      rimC2: { value: new T.Vector3(1, 1, 1) },
      fogC: { value: new T.Vector3(1, 1, 1) },
      fogR: { value: new T.Vector2(30, 90) },
      lampC: { value: new T.Vector3(1, 0.8, 0.4) },
      lampP: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] },
      lampK: { value: 0 },
      glowK: { value: 1 },
      grainK: { value: low ? 0 : 1 },
      sparkleK: { value: low ? 0 : 1 },
      night: { value: 0 },
      skinK: { value: 0 },
      tw: { value: 0 },
      grain: { value: grainTexture() }
    };
    return Kit.shared;
  };

  Kit.setQuality = function (tier) {
    var low = tier === "low" || tier === "fastest";
    Kit.quality = low ? "low" : "high";
    if (Kit.shared) {
      Kit.shared.grainK.value = low ? 0 : 1;
      Kit.shared.sparkleK.value = low ? 0 : 1;
      if (SD.E && SD.E.reduceMotion) Kit.shared.tw.value = 0;
    }
    Kit._materials.forEach(function (m) {
      var hasLow = !!(m.defines && m.defines.SD_LOW);
      if (hasLow !== low) {
        m.defines = low ? { SD_LOW: 1 } : {};
        m.needsUpdate = true;
      }
    });
    return Kit.quality;
  };

  Kit.setTime = function (sec) {
    if (!Kit.shared) return;
    Kit.shared.tw.value = (SD.E && SD.E.reduceMotion) ? 0 : (+sec || 0);
  };

  Kit.setPreset = function (name, lamps) {
    if (!Kit.palette || !Kit.shared) return null;
    var key = normalizePresetName(name, Kit.palette);
    var p = Kit.palette.presets[key], S = Kit.shared;
    if (!p) return null;
    S.sunDir.value.set(p.sun[0], p.sun[1], p.sun[2]).normalize();
    S.litC.value.copy(hex(p.lit));
    S.shadeC.value.copy(hex(p.shade));
    S.rimC.value.copy(hex(p.rim));
    S.rimC2.value.copy(hex(p.rim2));
    S.fogC.value.copy(hex(p.fog));
    S.fogR.value.set(p.fog_range[0], p.fog_range[1]);
    S.lampC.value.copy(hex(p.lamp));
    S.lampK.value = p.lamp_power;
    S.glowK.value = p.glow;
    S.night.value = (key === "aurora" || key === "twilight") ? 1 : 0;
    S.skinK.value = p.skin_keep || 0;
    var maxL = Math.min(MAX_LAMPS, Kit.palette.max_lamps || MAX_LAMPS);
    for (var i = 0; i < MAX_LAMPS; i++) {
      var lp = (i < maxL && lamps && lamps[i]) ? lamps[i] : null;
      if (lp && Array.isArray(lp)) S.lampP.value[i].set(lp[0], lp[1], lp[2]);
      else if (lp && typeof lp.x === "number") S.lampP.value[i].copy(lp);
      else S.lampP.value[i].set(0, -99, 0);
    }
    return p;
  };

  Kit.paletteFor = function (over) {
    var P = Kit.palette, out = [], id = {};
    if (!P) return out;
    P.slots.forEach(function (s) { id[s.name] = s.id; out[s.id] = hex(s["default"] || "#ffffff"); });
    over = over || {};
    Object.keys(over).forEach(function (k) { if (id[k] != null) out[id[k]] = hex(over[k]); });
    if (over.skin && !over.skin_warm) {
      P.skin_tones.forEach(function (t) {
        if (t.skin.toLowerCase() === over.skin.toLowerCase()) out[id.skin_warm] = hex(t.skin_warm);
      });
    }
    if (over.hair && !over.hair_light) {
      P.hair_colours.forEach(function (t) {
        if (t.hair.toLowerCase() === over.hair.toLowerCase()) out[id.hair_light] = hex(t.hair_light);
      });
    }
    return out;
  };

  Kit.material = function (over, morph, skin) {
    var T = T3();
    if (!T || !Kit.shared) return null;
    var u = { pal: { value: Kit.paletteFor(over) } };
    Object.keys(Kit.shared).forEach(function (k) { u[k] = Kit.shared[k]; });
    var m = new T.ShaderMaterial({
      uniforms: u,
      vertexShader: VS,
      fragmentShader: FS,
      morphTargets: !!morph,
      skinning: !!skin,
      defines: Kit.quality === "low" ? { SD_LOW: 1 } : {}
    });
    m.name = "sd_clay";
    Kit._materials.add(m);
    return m;
  };

  Kit.releaseMaterial = function (m) {
    if (!m) return;
    Kit._materials.delete(m);
    if (typeof m.dispose === "function") m.dispose();
  };

  Kit.fallbackKid = function (look, opts) {
    if (SD.Kid && typeof SD.Kid.Kid === "function") {
      try {
        var inst = new SD.Kid.Kid(look && look.legacyLook ? look.legacyLook : look, opts);
        if (inst && inst.root) {
          inst.root.userData = inst.root.userData || {};
          inst.root.userData.kitFallback = true;
          inst.root.userData.legacyKid = inst;
          return inst.root;
        }
        return inst;
      } catch (e) {
        warnOnce("fallback", "SD.Kit fallback to SD.Kid failed", e);
      }
    }
    return null;
  };

  Kit.load = function (base) {
    base = normalizeBase(base);
    if (Kit.manifest && Kit.palette && Kit.base === base) return Promise.resolve(Kit);
    if (Kit._loadPromise && Kit.base === base) return Kit._loadPromise;
    Kit.base = base;
    Kit.failed = false;
    Kit.lastError = null;
    var get = function (f) {
      return fetch(base + f, { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error(f + " HTTP " + r.status);
        return r.json();
      });
    };
    Kit._loadPromise = Promise.all([get("manifest.json"), get("palette.json")]).then(function (r) {
      var manifest = r[0], palette = r[1];
      var cVer = manifest && manifest.contract && manifest.contract.version;
      if (!checkContractVersion(cVer, CONTRACT_MAJOR)) {
        throw new Error("Unsupported kit contract version: " + cVer);
      }
      Kit.manifest = manifest;
      Kit.palette = palette;
      if (SD.E) Kit.quality = (SD.E.lite || SD.E.quality === "low") ? "low" : "high";
      Kit.initShared();
      if (palette.day) Kit.setPreset(palette.day);
      return Kit;
    }).catch(function (err) {
      Kit.failed = true;
      Kit.lastError = err;
      Kit._loadPromise = null;
      warnOnce("load", "Failed to load art kit; falling back to SD.Kid", err);
      throw err;
    });
    return Kit._loadPromise;
  };

  Kit.asset = function (id) {
    if (Kit.cache[id]) return Kit.cache[id];
    var T = T3();
    if (!T || !T.GLTFLoader) return Promise.reject(new Error("THREE.GLTFLoader unavailable"));
    if (!Kit.manifest || !Kit.manifest.assets) return Promise.reject(new Error("kit manifest not loaded"));
    var e = Kit.manifest.assets[id];
    if (!e) return Promise.reject(new Error("no asset " + id + " in manifest"));
    if (!checkContractVersion(e.contract, Kit.manifest.contract.version)) {
      return Promise.reject(new Error(id + ": incompatible contract " + e.contract));
    }
    var url = assetUrl(Kit.base, e);
    Kit.cache[id] = new Promise(function (res, rej) {
      new T.GLTFLoader().load(url, function (g) {
        var out = { id: id, entry: e, lods: [], sockets: {}, bytes: 0 };
        var root = g && g.scene && g.scene.children && g.scene.children[0];
        var children = root ? sortLodNodes(root.children) : [];
        children.forEach(function (n) {
          if (n.isMesh && n.geometry) {
            var geo = remapAttributes(n.geometry);
            geo.userData = geo.userData || {};
            geo.userData.shared = true;
            var names = n.morphTargetDictionary
              ? Object.keys(n.morphTargetDictionary).sort(function (a, b) { return n.morphTargetDictionary[a] - n.morphTargetDictionary[b]; })
              : [];
            var bytes = geo.index ? geo.index.array.byteLength : 0;
            Object.keys(geo.attributes).forEach(function (k) {
              var a = geo.attributes[k];
              if (a && !a.data && a.array) bytes += a.array.byteLength;
            });
            if (geo.attributes.position && geo.attributes.position.data && geo.attributes.position.data.array) {
              bytes += geo.attributes.position.data.array.byteLength;
            }
            ((geo.morphAttributes && geo.morphAttributes.position) || []).forEach(function (a) {
              bytes += (a.data ? a.data.array.byteLength : (a.array ? a.array.byteLength : 0));
            });
            out.lods.push({
              geometry: geo,
              position: n.position.clone(),
              scale: n.scale.clone(),
              shapes: names,
              tris: geo.index ? geo.index.count / 3 : 0,
              bytes: bytes
            });
            out.bytes += bytes;
          } else if (n.name && n.name.indexOf("sock_") === 0) {
            out.sockets[n.name.slice(5)] = { position: n.position.clone(), quaternion: n.quaternion.clone() };
          }
        });
        res(out);
      }, undefined, function (err) {
        delete Kit.cache[id];
        warnOnce("asset:" + id, "Failed to load asset " + id, err);
        rej(err);
      });
    });
    return Kit.cache[id];
  };

  Kit.instance = function (asset, opt) {
    var T = T3();
    opt = opt || {};
    var grp = new T.Group();
    grp.name = asset.id;
    var lodIdx = Math.min(opt.lod || 0, asset.lods.length - 1);
    var L = asset.lods[lodIdx];
    var mesh = new T.Mesh(L.geometry, opt.material || Kit.material(opt.palette, L.shapes.length > 0, false));
    mesh.position.copy(L.position);
    mesh.scale.copy(L.scale);
    if (L.shapes.length) {
      mesh.morphTargetInfluences = L.shapes.map(function () { return 0; });
      mesh.morphTargetDictionary = {};
      L.shapes.forEach(function (n, i) { mesh.morphTargetDictionary[n] = i; });
    }
    grp.add(mesh);
    grp.userData = { asset: asset, mesh: mesh, lod: lodIdx, sockets: {} };
    Object.keys(asset.sockets).forEach(function (k) {
      var o = new T.Object3D();
      o.name = "sock_" + k;
      o.position.copy(asset.sockets[k].position);
      o.quaternion.copy(asset.sockets[k].quaternion);
      grp.add(o);
      grp.userData.sockets[k] = o;
    });
    return grp;
  };

  Kit.setLod = function (grp, lod) {
    var a = grp.userData.asset, m = grp.userData.mesh;
    var idx = Math.min(lod, a.lods.length - 1);
    var L = a.lods[idx];
    var old = m.morphTargetDictionary || {}, w = m.morphTargetInfluences || [];
    m.geometry = L.geometry;
    grp.userData.lod = idx;
    var keep = {};
    Object.keys(old).forEach(function (k) { keep[k] = w[old[k]]; });
    m.morphTargetDictionary = {};
    m.morphTargetInfluences = L.shapes.map(function (n, i) { m.morphTargetDictionary[n] = i; return keep[n] || 0; });
    if (!!m.material.morphTargets !== (L.shapes.length > 0)) {
      m.material.morphTargets = L.shapes.length > 0;
      m.material.needsUpdate = true;
    }
  };

  Kit.setShapes = function (grp, weights) {
    var m = grp.userData.mesh;
    if (!m.morphTargetDictionary) return;
    Object.keys(m.morphTargetDictionary).forEach(function (k) {
      m.morphTargetInfluences[m.morphTargetDictionary[k]] = weights[k] || 0;
    });
  };

  Kit.expression = function (name) {
    return (Kit.manifest && Kit.manifest.contract && Kit.manifest.contract.expressions && Kit.manifest.contract.expressions[name]) || {};
  };

  /* Decode one LOD into plain arrays in file space (unpacked from 16-bit quantized positions). */
  Kit.decode = function (asset, lod) {
    var idx = Math.min(lod || 0, asset.lods.length - 1);
    var key = asset.id + "@" + idx;
    if (Kit.decoded[key]) return Kit.decoded[key];
    var L = asset.lods[idx], g = L.geometry;
    var P = g.attributes.position, N = g.attributes.normal, n = P.count;
    var sc = L.scale.x, o = L.position;
    var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), i;
    for (i = 0; i < n; i++) {
      pos[i * 3] = P.getX(i) / 32767 * sc + o.x;
      pos[i * 3 + 1] = P.getY(i) / 32767 * sc + o.y;
      pos[i * 3 + 2] = P.getZ(i) / 32767 * sc + o.z;
      nor[i * 3] = N.getX(i) / 127;
      nor[i * 3 + 1] = N.getY(i) / 127;
      nor[i * 3 + 2] = N.getZ(i) / 127;
    }
    var d = {
      n: n,
      pos: pos,
      nor: nor,
      col: g.attributes.sdc ? g.attributes.sdc.array : new Uint8Array(n * 4),
      sds: g.attributes.sds ? g.attributes.sds.array : new Uint8Array(n * 4),
      idx: g.index ? g.index.array : new Uint16Array(0),
      ji: null,
      jw: null,
      morph: {}
    };
    if (g.attributes.skinIndex && g.attributes.skinWeight) {
      d.ji = new Uint8Array(n * 4);
      d.jw = new Uint8Array(n * 4);
      var J = g.attributes.skinIndex, W = g.attributes.skinWeight;
      for (i = 0; i < n; i++) {
        d.ji[i * 4] = J.getX(i); d.ji[i * 4 + 1] = J.getY(i); d.ji[i * 4 + 2] = J.getZ(i); d.ji[i * 4 + 3] = J.getW(i);
        d.jw[i * 4] = W.getX(i); d.jw[i * 4 + 1] = W.getY(i); d.jw[i * 4 + 2] = W.getZ(i); d.jw[i * 4 + 3] = W.getW(i);
      }
    }
    ((g.morphAttributes && g.morphAttributes.position) || []).forEach(function (a, k) {
      var m = new Float32Array(n * 3);
      for (var q = 0; q < n; q++) {
        m[q * 3] = a.getX(q) / 32767 * sc;
        m[q * 3 + 1] = a.getY(q) / 32767 * sc;
        m[q * 3 + 2] = a.getZ(q) / 32767 * sc;
      }
      d.morph[L.shapes[k]] = m;
    });
    Kit.decoded[key] = d;
    return d;
  };

  /* ---------- Clip pack loader & animation player ---------- */
  Kit.loadClips = function (pack) {
    if (!Kit.manifest) return Promise.reject(new Error("kit manifest not loaded"));
    if (Kit._clipPromises[pack]) return Kit._clipPromises[pack];
    var entry = Kit.manifest.clips && Kit.manifest.clips[pack];
    if (entry && !checkContractVersion(entry.contract, Kit.manifest.contract.version)) {
      return Promise.reject(new Error(pack + ": incompatible contract " + entry.contract));
    }
    var url = entry ? assetUrl(Kit.base, entry) : normalizeBase(Kit.base) + pack + ".glb";
    Kit._clipPromises[pack] = fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(pack + " HTTP " + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      if (!buf || buf.byteLength < 28) throw new Error(pack + ": truncated GLB");
      var dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(pack + ": invalid GLB magic");
      var jl = dv.getUint32(12, true);
      if (20 + jl + 8 > buf.byteLength) throw new Error(pack + ": truncated GLB JSON chunk");
      var js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
      var bin = buf.slice(20 + jl + 8);
      var i16 = new Int16Array(bin, 0, bin.byteLength >> 1);
      var u8 = new Uint8Array(bin);
      var sc = js.nodes && js.nodes[0] && js.nodes[0].extras && js.nodes[0].extras.sd_clips;
      if (!sc) throw new Error(pack + ": missing sd_clips metadata");
      var names = Kit.manifest.contract.kid_bones.map(function (b) { return b[0]; });
      var map = sc.bones.map(function (n) { return names.indexOf(n); });
      var flip = names.map(function (n) {
        var m = /[LR]$/.test(n) ? n.slice(0, -1) + (n.slice(-1) === "L" ? "R" : "L") : n;
        return names.indexOf(m);
      });
      sc.clips.forEach(function (e) {
        var n = e.keys, ns = e.still.length, nm = e.moving.length, o = e.off >> 1, tr = [];
        e.still.forEach(function (b, i) { tr.push([map[b], o + 4 * i, 0]); });
        e.moving.forEach(function (b, i) { tr.push([map[b], o + 4 * ns + 4 * i, 4 * nm]); });
        var c = {
          name: e.name, pack: pack, fps: e.fps, keys: n, dur: e.dur, loop: e.loop,
          i16: i16, u8: u8, tracks: { g23: tr },
          hips: e.hips ? o + 4 * ns + 4 * nm * n : -1,
          shapes: e.shapes, shapesAt: e.off + 8 * ns + 8 * nm * n + (e.hips ? 6 * n : 0),
          flip: flip, speed: e.speed || 0, turn: e.turn || 0, travel: e.travel || null,
          events: e.events || {}, layer: e.layer || null, next: e.next || null,
          freeFeet: !!e.free_feet, note: e.note || "", bytes: e.len
        };
        Object.keys(e.bands || {}).forEach(function (band) {
          var bd = e.bands[band], own = {}, nb = bd.bones.length;
          bd.bones.forEach(function (b, i) { own[map[b]] = [map[b], (bd.off >> 1) + 4 * i, 4 * nb]; });
          c.tracks[band] = tr.map(function (t) { return own[t[0]] || t; });
        });
        Kit.clips[e.name] = c;
      });
      return Kit.clips;
    }).catch(function (err) {
      delete Kit._clipPromises[pack];
      warnOnce("clips:" + pack, "Failed to load clip pack " + pack, err);
      throw err;
    });
    return Kit._clipPromises[pack];
  };

  function Anim(kid) {
    var U = kid.userData, names = Kit.manifest.contract.kid_bones.map(function (b) { return b[0]; });
    this.kid = kid; this.band = U.band;
    this.bones = names.map(function (n) { return U.bones[n]; });
    this.hips = U.bones.hips; this.k = U.legScale;
    this.cur = null; this.old = null; this.other = null;
    this.fade = 0; this.fadeT = 0; this.layers = [];
    this.every = 1; this.tick = 0; this.travel = 0; this.turned = 0; this.done = false;
    this.morph = [];
    var self = this;
    U.meshes.forEach(function (m) { if (m.morphTargetDictionary) self.morph.push(m); });
    this.bones.forEach(function (b) { if (b) { b.matrixAutoUpdate = false; b.updateMatrix(); } });
  }

  function clipSlot(a, name, o) {
    var c = Kit.clips[name];
    if (!c) throw new Error("no clip " + name + " (load its pack first)");
    return {
      c: c,
      t: (o && o.at) || 0,
      rate: (o && o.rate) || 1,
      mirror: !!(o && o.mirror),
      w: 1,
      tr: c.tracks[a.band] || c.tracks.g23,
      idx: null
    };
  }

  Anim.prototype.play = function (name, o) {
    o = o || {};
    this.old = this.cur;
    this.fade = this.cur ? (o.fade != null ? o.fade : 0.15) : 0;
    this.fadeT = 0;
    this.cur = clipSlot(this, name, o);
    this.travel = 0;
    this.turned = 0;
    this.done = false;
    this.tick = 0;
    return this;
  };

  Anim.prototype.layer = function (name, w, o) {
    this.layers = this.layers.filter(function (l) { return l.c.name !== name; });
    if (w > 0) {
      var s = clipSlot(this, name, o);
      s.w = w;
      this.layers.push(s);
    }
    return this;
  };

  Anim.prototype.mix = function (name, w, o) {
    if (!name || w <= 0) { this.other = null; return this; }
    if (!this.other || this.other.c.name !== name || this.other.mirror !== !!(o && o.mirror)) {
      this.other = clipSlot(this, name, o);
    }
    this.other.w = w;
    return this;
  };

  Anim.prototype.apply = function (s, w) {
    var c = s.c, d = c.i16;
    var x = Math.min(Math.max(s.t * c.fps, 0), Math.max(0, c.keys - 1));
    var i = Math.min(x | 0, Math.max(0, c.keys - 2)), u = x - i;
    var tr = s.tr, B = this.bones, mir = s.mirror, n = tr.length, j;
    for (j = 0; j < n; j++) {
      var t = tr[j], b = B[mir ? c.flip[t[0]] : t[0]];
      if (!b) continue;
      var o = t[1] + i * t[2], p = o + t[2], q = b.quaternion;
      var ax = d[o], ay = d[o + 1], az = d[o + 2], aw = d[o + 3];
      if (t[2]) {
        var bx = d[p], by = d[p + 1], bz = d[p + 2], bw = d[p + 3];
        if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
        ax += (bx - ax) * u; ay += (by - ay) * u; az += (bz - az) * u; aw += (bw - aw) * u;
      }
      if (mir) { ay = -ay; az = -az; }
      var len = Math.sqrt(ax * ax + ay * ay + az * az + aw * aw);
      if (len > 1e-8) { var l = 1 / len; ax *= l; ay *= l; az *= l; aw *= l; }
      else { ax = 0; ay = 0; az = 0; aw = 1; }
      if (w < 1) {
        var k = q.x * ax + q.y * ay + q.z * az + q.w * aw < 0 ? -w : w, v = 1 - w;
        ax = q.x * v + ax * k; ay = q.y * v + ay * k; az = q.z * v + az * k; aw = q.w * v + aw * k;
        len = Math.sqrt(ax * ax + ay * ay + az * az + aw * aw);
        if (len > 1e-8) { l = 1 / len; ax *= l; ay *= l; az *= l; aw *= l; }
        else { ax = 0; ay = 0; az = 0; aw = 1; }
      }
      q.x = ax; q.y = ay; q.z = az; q.w = aw;
    }
    if (c.hips >= 0 && this.hips) {
      var h = c.hips + i * 3, K = this.k / 32767, r = this.hips.userData.rest, P = this.hips.position;
      var hx = (d[h] + (d[h + 3] - d[h]) * u) * K * (mir ? -1 : 1) + r.x;
      var hy = (d[h + 1] + (d[h + 4] - d[h + 1]) * u) * K + r.y;
      var hz = (d[h + 2] + (d[h + 5] - d[h + 2]) * u) * K + r.z;
      if (w < 1) { hx = P.x + (hx - P.x) * w; hy = P.y + (hy - P.y) * w; hz = P.z + (hz - P.z) * w; }
      P.x = hx; P.y = hy; P.z = hz;
    }
    var ns = c.shapes.length;
    if (ns) {
      if (!s.idx) {
        var M = this.morph;
        s.idx = c.shapes.map(function (nm) {
          if (mir && /[LR]$/.test(nm)) nm = nm.slice(0, -1) + (nm.slice(-1) === "L" ? "R" : "L");
          return M.map(function (m) { var idx = m.morphTargetDictionary[nm]; return idx == null ? -1 : idx; });
        });
      }
      var so = c.shapesAt + i * ns;
      for (j = 0; j < ns; j++) {
        var val = (c.u8[so + j] + (c.u8[so + ns + j] - c.u8[so + j]) * u) / 255, ix = s.idx[j];
        for (var m = 0; m < ix.length; m++) {
          if (ix[m] >= 0) {
            var inf = this.morph[m].morphTargetInfluences;
            inf[ix[m]] = w < 1 ? inf[ix[m]] + (val - inf[ix[m]]) * w : val;
          }
        }
      }
    }
  };

  function advanceClip(s, dt) {
    s.t += dt * s.rate;
    if (s.c.loop) {
      if (s.c.dur > 0 && s.t >= s.c.dur) s.t -= s.c.dur * Math.floor(s.t / s.c.dur);
    } else if (s.t >= s.c.dur) {
      s.t = s.c.dur;
      return true;
    }
    return false;
  }

  Anim.prototype.update = function (dt) {
    var c = this.cur;
    if (!c) return;
    this.done = advanceClip(c, dt) || this.done;
    if (this.old) {
      advanceClip(this.old, dt);
      this.fadeT += dt;
      if (this.fadeT >= this.fade) this.old = null;
    }
    if (this.other) advanceClip(this.other, dt);
    var i;
    for (i = 0; i < this.layers.length; i++) advanceClip(this.layers[i], dt);
    var cc = c.c;
    if (cc.travel) {
      var x = Math.min(c.t * cc.fps, Math.max(0, cc.keys - 1));
      var k = Math.min(x | 0, Math.max(0, cc.keys - 2));
      this.travel = (cc.travel[k] + (cc.travel[k + 1] - cc.travel[k]) * (x - k)) * this.k;
    }
    if (cc.turn && cc.dur > 0) this.turned = cc.turn * (c.mirror ? -1 : 1) * Math.min(c.t / cc.dur, 1);
    if (this.every > 1 && (this.tick++ % this.every)) return;
    var M = this.morph, m, j;
    for (m = 0; m < M.length; m++) {
      var inf = M[m].morphTargetInfluences, base = M[m].userData.clipShapes;
      if (!base) {
        base = M[m].userData.clipShapes = Object.keys(M[m].morphTargetDictionary)
          .filter(function (n) { return /^[xh]_/.test(n); })
          .map(function (n) { return M[m].morphTargetDictionary[n]; });
      }
      for (j = 0; j < base.length; j++) inf[base[j]] = 0;
    }
    if (this.old) {
      this.apply(this.old, 1);
      var f = this.fade > 0 ? Math.min(1, Math.max(0, this.fadeT / this.fade)) : 1;
      this.apply(c, f * f * (3 - 2 * f));
    } else {
      this.apply(c, 1);
    }
    if (this.other) this.apply(this.other, this.other.w);
    for (i = 0; i < this.layers.length; i++) {
      var L = this.layers[i];
      if (L.c.layer === "face") {
        for (m = 0; m < M.length; m++) {
          var d = M[m].morphTargetDictionary, fi = M[m].morphTargetInfluences;
          for (var nm in d) {
            if (nm.charCodeAt(0) === 120 && nm.charCodeAt(1) === 95) fi[d[nm]] *= 1 - L.w;
          }
        }
      }
      this.apply(L, L.w);
    }
    var B = this.bones;
    for (i = 0; i < B.length; i++) if (B[i]) B[i].updateMatrix();
    this.kid.userData.skeleton.sdDirty = true;
  };

  Kit.animate = function (kid) {
    if (!kid || !kid.userData || !kid.userData.skeleton) return null;
    if (kid.userData.anim) return kid.userData.anim;
    var sk = kid.userData.skeleton;
    if (!sk.sdGuarded) {
      var up = sk.update, last = new Float32Array(16);
      sk.sdDirty = true;
      sk.sdGuarded = true;
      sk.update = function () {
        var e = kid.matrixWorld.elements, same = !this.sdDirty;
        for (var i = 0; same && i < 16; i++) same = e[i] === last[i];
        if (same) return;
        last.set(e);
        this.sdDirty = false;
        up.call(this);
      };
    }
    return (kid.userData.anim = new Anim(kid));
  };
})(window);
