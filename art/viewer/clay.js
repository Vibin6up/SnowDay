/* clay.js: the reference reading of the model contract for three.js r128 (plain script, global SDKit).
   1. The ONE shared material ("sd_clay"): palette slots, baked shade, surface families and the light presets of
      art/palette.py, in a single forward pass with no textures from the kit and no post-processing.
   2. A small loader: manifest + palette -> meshes with detail levels, sockets and shapes.
   The game does not load this file. Packages F-21 (material) and F-23 (loader) take it as the starting point. */
(function (global) {
  "use strict";
  var T = THREE;
  var hex = function (h) { var c = new T.Color(h); return new T.Vector3(c.r, c.g, c.b); };

  /* The light, written once and used in either stage: per pixel (quality "high") or per vertex (quality "low":
     the fragment stage is then one mix, which is what a weak, fill-bound Chromebook GPU needs). */
  var UNI = "uniform vec3 sunDir, litC, shadeC, rimC, rimC2, fogC, lampC; uniform vec3 lampP[3]; uniform float lampK, glowK, grainK, sparkleK, night, skinK, tw; uniform vec2 fogR;";
  var LIGHT = [
    "float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "vec3 sdLight(vec3 N, vec3 V, vec3 W, vec3 O, vec3 a, vec4 FA, vec4 FB, vec3 aux, float g, float fg){",
    "  float wrap = FA.x, spec = FA.y, gloss = FA.z, rimK = FA.w, glow = FB.x, warm = FB.y, sparkle = FB.z, sheen = FB.w;",
    "  float isSkin = warm;",
    "  float isEye = step(0.4, glow) * step(glow, 0.6);",
    "  float isIris = aux.y * isEye;",
    "  float isHair = step(0.85, sheen);",
    "  float isWool = step(0.35, sheen) * step(sheen, 0.65);",
    "  float gk = grainK * fg * (1. - glow) * (1. - warm) * (1. - .6 * isHair);",                   // skin and eyes stay completely smooth
    "  N = normalize(N + (g - .5) * .14 * gk * normalize(cross(N, vec3(0., 1., .001)) + vec3(1e-5, 0., 0.)));",
    "  #ifndef SD_LOW",
    "  float rib = sin(O.x * 165. + O.z * 115.) * 0.65 + sin(O.y * 195.) * 0.35;",
    "  N = normalize(N + normalize(cross(N, vec3(0., 0., 1.) + vec3(1e-4, 0., 0.))) * rib * 0.06 * isWool);",
    "  #endif",
    "  float nd = dot(N, sunDir);",
    "  float d = (nd + wrap) / (1. + wrap);",
    // three soft bands of light: the storybook look. Edges are soft on purpose (hard edges show the triangles).
    "  float b = .34 * smoothstep(-.42, -.06, d) + .36 * smoothstep(.02, .34, d) + .30 * smoothstep(.46, .86, d);",
    "  float wrapD = clamp((nd + 0.55) / 1.55, 0., 1.);",
    "  b = mix(b, wrapD, isSkin);",                                           // skin turns smoothly from light to shade
    "  vec3 sh = mix(shadeC, shadeC * vec3(1.22, .90, .84) + vec3(.04, 0., 0.), warm);",   // skin: warm shade
    // skin keeps its own colour under coloured light: it takes the light's brightness and a warm cast, not its hue
    // (blue aurora light times brown skin is mauve). skinK is the preset's skin_keep.
    "  float lk = warm * skinK; vec3 LM = vec3(.2126, .7152, .0722);",
    "  vec3 li = mix(litC, vec3(dot(litC, LM)) * vec3(1.10, .985, .90), lk);",
    "  sh = mix(sh, vec3(dot(sh, LM)) * vec3(1.20, .97, .88) * (1. + .22 * night), lk);",
    "  vec3 aEye = mix(a, a * vec3(1.02, 0.985, 0.955), isEye * (1. - isIris));",          // creamy-warm sclera
    "  float ir = clamp((aux.z - 0.14) / 0.19, 0., 1.);",
    "  float irisLower = 0.26 * (1. - ir) * (1. - smoothstep(-0.35, 0.2, N.y));",
    "  float irisLimbus = mix(1., 0.42, smoothstep(0.72, 1.0, ir));",
    "  aEye = mix(aEye, a * (1. + irisLower) * irisLimbus, isIris);",
    "  vec3 c = aEye * mix(sh, li, b) * (.97 + .06 * g * gk);",
    "  float nv = max(dot(N, V), 0.), fr = pow(max(1. - nv, 0.), 3.);",
    // skin subsurface terminator tint (warm glow in thin zones: ears, nose, cheek edges)
    "  float sssMask = smoothstep(-0.52, 0.08, nd) * (1. - smoothstep(-0.02, 0.58, nd));",
    "  float thin = 0.45 + 0.55 * clamp(1. - aux.x, 0., 1.) + 0.30 * pow(max(1. - nv, 0.), 2.2);",
    "  c += a * vec3(1.00, 0.34, 0.22) * sssMask * thin * (0.24 - 0.08 * night) * (1. - 0.35 * lk) * isSkin;",
    "  vec3 pl = vec3(0.);",
    "  for (int i = 0; i < 3; i++){ vec3 L = lampP[i] - W; float r = length(L); pl += lampC * max(dot(N, L / max(r, 1e-4)) * .6 + .4, 0.) / (1. + r * r * .9); }",
    "  c += aEye * pl * lampK;",
    "  c += aEye * vec3(.05, .07, .12) * max(N.y, 0.) * (1. - night * .6);",   // sky fill from above
    "  c += mix(rimC, rimC2, smoothstep(-.2, .7, N.x)) * fr * rimK * (.35 + .65 * max(N.y, 0.)) * (.55 + .5 * night) * (1. - .55 * lk);",
    "  vec3 H = normalize(sunDir + V); float nh = max(dot(N, H), 0.);",
    "  c += litC * spec * pow(max(nh, 0.), gloss) * smoothstep(-.1, .2, nd) * (1. - isSkin);",
    "  c += li * (pow(max(nh, 0.), 28.) * 0.025 + pow(max(1. - nv, 0.), 2.8) * 0.055 * wrapD) * isSkin;",
    // hair anisotropic Kajiya-Kay dual strand sheen (world-vertical flow tangent)
    "  vec3 T = normalize(vec3(0., 1., 0.) - N * N.y + vec3(1e-4, 0., 0.));",
    "  vec3 T1 = normalize(T + N * 0.20), T2 = normalize(T - N * 0.14);",
    "  float t1h = dot(T1, H), t2h = dot(T2, H);",
    "  float s1 = pow(max(sqrt(max(0., 1. - t1h * t1h)), 0.), 22.);",
    "  float s2 = pow(max(sqrt(max(0., 1. - t2h * t2h)), 0.), 40.);",
    "  c += (mix(a, litC, 0.55) * s1 * 0.28 + a * vec3(1.18, 1.05, 0.90) * s2 * 0.22) * smoothstep(-0.25, 0.35, nd) * (.45 + .55 * b) * isHair;",
    "  c += a * sheen * .30 * (1. - 0.55 * isHair) * pow(max(1. - abs(dot(N, V)), 0.), 1.6) * (.5 + .5 * b);",  // nap of wool, soft hair rim
    // upper-eyelid occlusion shadow along the curved eyeball
    "  float lidAO = 1. - 0.34 * smoothstep(0.06, 0.44, N.y);",
    "  c *= mix(vec3(1.), mix(vec3(0.82, 0.78, 0.90), vec3(1.), lidAO), isEye);",
    "  #ifndef SD_LOW",
    "  float spDist = (1. - smoothstep(6., 38., length(W - cameraPosition)));",
    "  vec3 sc = floor(O * 135.); float rn = h3(sc);",
    "  vec3 mn = normalize(N + (vec3(rn, h3(sc + 7.1), h3(sc + 13.7)) - 0.5) * 0.85);",
    "  float phase = 0.55 + 0.45 * sin(tw * 1.4 + rn * 31.4);",
    "  float gl = smoothstep(0.76, 0.97, pow(max(dot(mn, H), 0.), 26.)) * step(0.955, rn) * phase;",
    "  c += litC * gl * sparkle * b * 0.65 * spDist * sparkleK * grainK;",
    "  #endif",
    "  c -= max(c - .84, 0.) * .40;",                                         // soft shoulder: snow never clips to flat white
    "  vec3 outC = mix(c, aEye * mix(1., glowK, step(.75, glow)) * mix(vec3(1.), mix(vec3(0.82, 0.78, 0.90), vec3(1.), lidAO), isEye), glow);",  // full glow gives light; eyes keep warm sclera, iris gradient & lid shadow
    "  #ifndef SD_LOW",
    "  float g1 = smoothstep(0.982, 0.994, max(dot(N, H), 0.)) * 0.90;",
    "  vec3 cr = normalize(cross(abs(V.y) > 0.99 ? vec3(0., 0., 1.) : vec3(0., 1., 0.), V) + vec3(1e-5, 0., 0.)), cu = cross(V, cr);",
    "  vec3 H2 = normalize(V + 0.30 * cu - 0.16 * cr);",           // camera-tied catchlight: always up-left, from every angle
    "  float g2 = smoothstep(0.989, 0.996, max(dot(N, H2), 0.)) * 0.60;",
    "  outC += mix(litC, vec3(1.), 0.6) * (g1 + g2) * isEye;",               // wet-cornea dual specular catchlights
    "  outC -= max(outC - .96, 0.) * .60 * isEye;",
    "  #endif",
    "  return outC;",
    "}"].join("\n");

  var VS = [
    "attribute vec4 sdc;",   // COLOR_0: rgb = colour (linear), a = baked shade
    "attribute vec4 sds;",   // _SD: slot A, slot B, mix, family
    "uniform vec3 pal[16]; uniform vec4 famA[12]; uniform vec4 famB[12]; uniform float famG[12]; uniform vec3 aoCool, aoWarm;",
    "varying vec3 vCol, vN, vW, vO, vAux; varying vec4 vFA, vFB; varying float vG;",
    "#ifdef SD_LOW",
    "varying vec3 vLit, vEyeN, vEyeV; varying float vFog, vEye;", UNI, LIGHT,
    "#endif",
    "#include <common>",
    "#include <morphtarget_pars_vertex>",
    "#include <skinning_pars_vertex>",
    "void main(){",
    "  vec3 transformed = position; vec3 objectNormal = normal;",
    "  float onl = length(normal); vec3 restN = onl > 1e-5 ? normal / onl : vec3(0., 0., 1.);",
    "  vec3 eyeAxis = normalize(vec3(sign(position.x) * 0.26, 0.024, 0.965));",
    "  vec3 aux = vec3(sdc.a, step(4.5, sds.x) * step(sds.x, 5.5), length(cross(restN, eyeAxis)));",
    "  vAux = aux;",
    "  #include <skinbase_vertex>",
    "  #include <skinnormal_vertex>",
    "  #include <morphtarget_vertex>",
    "  #include <skinning_vertex>",
    "  vec3 nn = objectNormal;",
    "  #ifdef USE_INSTANCING",
    "    transformed = (instanceMatrix * vec4(transformed, 1.)).xyz; nn = mat3(instanceMatrix) * nn;",
    "  #endif",
    "  vec4 w = modelMatrix * vec4(transformed, 1.);",
    "  vN = normalize(mat3(modelMatrix) * nn);",                       // contract: uniform scale only
    "  #ifdef USE_SKINNING",
    "  vO = position * length(modelMatrix[0].xyz);",                   // a skinned thing: the REST position, so the grain does not swim over a bending arm
    "  #else",
    "  vO = transformed * length(modelMatrix[0].xyz);",                // object space in game units: grain stays put when a thing turns
    "  #endif",
    "  int f = int(sds.w + .5); vFA = famA[f]; vFB = famB[f]; vG = famG[f];",
    "  vec3 c = pow(max(sdc.rgb, vec3(0.)), vec3(1. / 2.2));",                        // the file stores linear; the game lights display values
    "  if (sds.x > .5) c = mix(pal[int(sds.x + .5)], pal[int(sds.y + .5)], sds.z / 255.);",
    "  float isEyeV = step(0.4, vFB.x) * step(vFB.x, 0.6);",
    "  vec3 baseAO = mix(mix(aoCool, aoWarm, vFB.y), mix(vec3(0.95, 0.88, 0.86), vec3(0.32, 0.25, 0.24), aux.y), isEyeV);",
    "  vCol = c * mix(baseAO, vec3(1.), sdc.a);",                        // shade tints, never greys; eyes stay warm
    "  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;",
    "  #ifdef SD_LOW",
    "  vLit = sdLight(vN, normalize(cameraPosition - vW), vW, vO, vCol, vFA, vFB, aux, .5, 0.);",
    "  vFog = smoothstep(fogR.x, fogR.y, length(vW - cameraPosition)) * (1. - vFB.x * .6);",
    "  vEyeN = vN; vEyeV = cameraPosition - vW; vEye = isEyeV;",
    "  #endif",
    "}"].join("\n");

  var FS = [
    "precision highp float;",
    "#ifdef SD_LOW",
    "varying vec3 vLit, vEyeN, vEyeV; varying float vFog, vEye; uniform vec3 fogC, litC;",
    "void main(){",
    "  vec3 c = vLit;",
    "  if (vEye > 0.5) {",
    "    float vl = length(vEyeV); vec3 ev = vl > 1e-4 ? vEyeV / vl : vec3(0., 0., 1.);",
    "    vec3 rx = cross(abs(ev.y) > 0.99 ? vec3(0., 0., 1.) : vec3(0., 1., 0.), ev); float rl = length(rx); vec3 cr = rl > 1e-4 ? rx / rl : vec3(1., 0., 0.);",
    "    vec3 cu = cross(ev, cr);",
    "    float nl = length(vEyeN); vec3 en = nl > 1e-4 ? vEyeN / nl : vec3(0., 0., 1.);",
    "    vec3 hv = ev + 0.30 * cu - 0.16 * cr; float hl = length(hv); hv = hl > 1e-4 ? hv / hl : vec3(0., 0., 1.);",
    "    c += mix(litC, vec3(1.), 0.6) * smoothstep(0.985, 0.995, max(dot(en, hv), 0.)) * 0.65;",
    "    c -= max(c - 0.96, 0.) * 0.60;",
    "  }",
    "  gl_FragColor = vec4(mix(c, fogC, vFog), 1.);",
    "}",
    "#else",
    "varying vec3 vCol, vN, vW, vO, vAux; varying vec4 vFA, vFB; varying float vG;", UNI,
    "uniform sampler2D grain;", LIGHT,
    "void main(){",
    "  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);",
    "  float g = texture2D(grain, vO.xy * 2.3 + vO.zz * 1.7).r;",        // the faint hand-made surface; one tiny texture
    "  vec3 c = sdLight(N, V, vW, vO, vCol, vFA, vFB, vAux, g, vG);",
    "  float fog = smoothstep(fogR.x, fogR.y, length(vW - cameraPosition)) * (1. - vFB.x * .6);",
    "  gl_FragColor = vec4(mix(c, fogC, fog), 1.);",
    "}",
    "#endif"].join("\n");

  /* 64x64 one-channel noise. Made here so the kit ships no texture file. 4,096 bytes (5,461 with its small copies). */
  function grainTexture() {
    var n = 64, d = new Uint8Array(n * n), s = 12345;
    var rnd = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    var base = new Float32Array(n * n);
    for (var i = 0; i < n * n; i++) base[i] = rnd();
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {          // blur once so it reads as clay, not as static
      var acc = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) acc += base[((y + dy + n) % n) * n + (x + dx + n) % n];
      d[y * n + x] = Math.max(0, Math.min(255, Math.round((acc / 9 - .5) * 2.6 * 255 + 127.5)));
    }
    var t = new T.DataTexture(d, n, n, T.LuminanceFormat);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    t.userData = { bytes: Math.round(n * n * 4 / 3) };
    return t;
  }

  var Kit = { manifest: null, palette: null, cache: {}, base: "", shared: null, quality: "high" };   // quality "low": light per vertex, no grain, no sparkle

  /* Uniforms every clay material shares (light preset, families, grain). One object, so a preset change is one write. */
  Kit.initShared = function () {
    var P = Kit.palette, fa = [], fb = [], fg = [];
    for (var i = 0; i < 12; i++) {
      var f = P.families[i] || P.families[0];
      fa.push(new T.Vector4(f.wrap, f.spec, f.gloss, f.rim)); fb.push(new T.Vector4(f.glow, f.warm, f.sparkle, f.sheen)); fg.push(f.grain == null ? 1 : f.grain);
    }
    Kit.shared = {
      famA: { value: fa }, famB: { value: fb }, famG: { value: fg }, aoCool: { value: hex(P.ao_cool) }, aoWarm: { value: hex(P.ao_warm) },
      sunDir: { value: new T.Vector3(0, 1, 0) }, litC: { value: new T.Vector3(1, 1, 1) }, shadeC: { value: new T.Vector3(.6, .7, .9) },
      rimC: { value: new T.Vector3(1, 1, 1) }, rimC2: { value: new T.Vector3(1, 1, 1) }, fogC: { value: new T.Vector3(1, 1, 1) }, fogR: { value: new T.Vector2(30, 90) },
      lampC: { value: new T.Vector3(1, .8, .4) }, lampP: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] }, lampK: { value: 0 },
      glowK: { value: 1 }, grainK: { value: 1 }, sparkleK: { value: Kit.quality === "low" ? 0 : 1 }, night: { value: 0 }, skinK: { value: 0 }, tw: { value: 0 }, grain: { value: grainTexture() }
    };
  };

  /* Set a light preset by name (art/palette.py PRESETS). Only uniforms change: no shader is rebuilt. */
  Kit.setPreset = function (name, lamps) {
    var p = Kit.palette.presets[name], S = Kit.shared;
    S.sunDir.value.set(p.sun[0], p.sun[1], p.sun[2]).normalize();
    S.litC.value.copy(hex(p.lit)); S.shadeC.value.copy(hex(p.shade)); S.rimC.value.copy(hex(p.rim)); S.rimC2.value.copy(hex(p.rim2));
    S.fogC.value.copy(hex(p.fog)); S.fogR.value.set(p.fog_range[0], p.fog_range[1]); S.lampC.value.copy(hex(p.lamp)); S.lampK.value = p.lamp_power; S.glowK.value = p.glow;
    S.night.value = (name === "aurora" || name === "twilight") ? 1 : 0; S.skinK.value = p.skin_keep || 0;
    for (var i = 0; i < 3; i++) { if (lamps && lamps[i]) S.lampP.value[i].copy(lamps[i]); else S.lampP.value[i].set(0, -99, 0); }
    return p;
  };

  /* 16 colours for one kid, pet, ride or house. over = { slotName: "#hex" }; derived slots follow their parent. */
  Kit.paletteFor = function (over) {
    var P = Kit.palette, out = [], id = {};
    P.slots.forEach(function (s) { id[s.name] = s.id; out[s.id] = hex(s["default"] || "#ffffff"); });
    over = over || {};
    Object.keys(over).forEach(function (k) { if (id[k] != null) out[id[k]] = hex(over[k]); });
    if (over.skin && !over.skin_warm) P.skin_tones.forEach(function (t) { if (t.skin.toLowerCase() === over.skin.toLowerCase()) out[id.skin_warm] = hex(t.skin_warm); });
    if (over.hair && !over.hair_light) P.hair_colours.forEach(function (t) { if (t.hair.toLowerCase() === over.hair.toLowerCase()) out[id.hair_light] = hex(t.hair_light); });
    return out;
  };

  /* A clay material. All of them compile to the same two programs (with and without shapes) per quality level. */
  Kit.material = function (over, morph, skin) {
    var u = { pal: { value: Kit.paletteFor(over) } };
    Object.keys(Kit.shared).forEach(function (k) { u[k] = Kit.shared[k]; });      // shared by reference
    var m = new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, morphTargets: !!morph, skinning: !!skin, defines: Kit.quality === "low" ? { SD_LOW: 1 } : {} });
    m.name = "sd_clay";
    return m;
  };

  Kit.load = function (base) {
    Kit.base = base;
    var get = function (f) { return fetch(base + f).then(function (r) { if (!r.ok) throw new Error(f + " " + r.status); return r.json(); }); };
    return Promise.all([get("manifest.json"), get("palette.json")]).then(function (r) { Kit.manifest = r[0]; Kit.palette = r[1]; Kit.initShared(); return Kit; });
  };

  /* Read one model file once: geometries per detail level, the node transform that unpacks them, sockets. */
  Kit.asset = function (id) {
    if (Kit.cache[id]) return Kit.cache[id];
    var e = Kit.manifest.assets[id];
    if (!e) return Promise.reject(new Error("no asset " + id + " in the manifest"));
    if (String(e.contract).split(".")[0] !== String(Kit.manifest.contract.version).split(".")[0]) return Promise.reject(new Error(id + ": unknown contract " + e.contract));
    Kit.cache[id] = new Promise(function (res, rej) {
      new T.GLTFLoader().load(Kit.base + e.file, function (g) {
        var out = { id: id, entry: e, lods: [], sockets: {}, bytes: 0 };
        /* r128's loader adds child nodes in the order they finish loading, NOT in file order: sort the detail levels by name */
        g.scene.children[0].children.slice().sort(function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; }).forEach(function (n) {
          if (n.isMesh) {
            var geo = n.geometry;
            geo.setAttribute("sdc", geo.attributes.color); geo.deleteAttribute("color");
            geo.setAttribute("sds", geo.attributes._sd); geo.deleteAttribute("_sd");
            var names = n.morphTargetDictionary ? Object.keys(n.morphTargetDictionary).sort(function (a, b) { return n.morphTargetDictionary[a] - n.morphTargetDictionary[b]; }) : [];
            var bytes = geo.index.array.byteLength;
            Object.keys(geo.attributes).forEach(function (k) { var a = geo.attributes[k]; bytes += (a.data ? 0 : a.array.byteLength); });
            if (geo.attributes.position.data) bytes += geo.attributes.position.data.array.byteLength;
            (geo.morphAttributes.position || []).forEach(function (a) { bytes += a.data ? a.data.array.byteLength : a.array.byteLength; });
            out.lods.push({ geometry: geo, position: n.position.clone(), scale: n.scale.clone(), shapes: names, tris: geo.index.count / 3, bytes: bytes });
            out.bytes += bytes;
          } else if (n.name.indexOf("sock_") === 0) out.sockets[n.name.slice(5)] = { position: n.position.clone(), quaternion: n.quaternion.clone() };
        });
        res(out);
      }, undefined, rej);
    });
    return Kit.cache[id];
  };

  /* An instance: a Group you may move, holding the mesh (which keeps its own unpacking transform) and its sockets. */
  Kit.instance = function (asset, opt) {
    opt = opt || {};
    var grp = new T.Group(); grp.name = asset.id;
    var L = asset.lods[opt.lod || 0];
    var mesh = new T.Mesh(L.geometry, opt.material || Kit.material(opt.palette, L.shapes.length > 0));
    mesh.position.copy(L.position); mesh.scale.copy(L.scale);           // part of the mesh: never drop it
    if (L.shapes.length) { mesh.morphTargetInfluences = L.shapes.map(function () { return 0; }); mesh.morphTargetDictionary = {}; L.shapes.forEach(function (n, i) { mesh.morphTargetDictionary[n] = i; }); }
    grp.add(mesh); grp.userData = { asset: asset, mesh: mesh, lod: opt.lod || 0, sockets: {} };
    Object.keys(asset.sockets).forEach(function (k) { var o = new T.Object3D(); o.name = "sock_" + k; o.position.copy(asset.sockets[k].position); o.quaternion.copy(asset.sockets[k].quaternion); grp.add(o); grp.userData.sockets[k] = o; });
    return grp;
  };
  Kit.setLod = function (grp, lod) {
    var a = grp.userData.asset, m = grp.userData.mesh, L = a.lods[Math.min(lod, a.lods.length - 1)], old = m.morphTargetDictionary || {}, w = m.morphTargetInfluences || [];
    m.geometry = L.geometry; grp.userData.lod = lod;
    var keep = {}; Object.keys(old).forEach(function (k) { keep[k] = w[old[k]]; });
    m.morphTargetDictionary = {}; m.morphTargetInfluences = L.shapes.map(function (n, i) { m.morphTargetDictionary[n] = i; return keep[n] || 0; });
    if (!!m.material.morphTargets !== (L.shapes.length > 0)) { m.material.morphTargets = L.shapes.length > 0; m.material.needsUpdate = true; }
  };
  /* Set shapes by name; names a file does not have are ignored (contract: a missing channel does nothing). */
  Kit.setShapes = function (grp, weights) {
    var m = grp.userData.mesh; if (!m.morphTargetDictionary) return;
    Object.keys(m.morphTargetDictionary).forEach(function (k) { m.morphTargetInfluences[m.morphTargetDictionary[k]] = weights[k] || 0; });
  };
  Kit.expression = function (name) { return Kit.manifest.contract.expressions[name] || {}; };


  /* ================================================================================================================
     The kid. One skeleton (27 bones), one set of model files, three grade bands, two draw calls (one at the far level).
     This is the reference reading of CONTRACT.md 6 to 10; package A-17 builds the game's assembler from it.
       Kit.kid(look) -> Promise(Group)   look = { band, lod, palette, wear: { torso, legs, feet, hands, neck, hair,
                                                  head_top, ears }, face: { v_cheekFull: 1, ... }, head: "kid_head" }
       Kit.poseKid(kid, pose)   Kit.setFace(kid, "happy")   Kit.setGaze(kid, yawDeg, pitchDeg)
     ================================================================================================================ */
  var DEFAULT_WEAR = { torso: "coat_puffer", legs: "legs_snowpants", feet: "boots_snow", hands: "mitts_wool", neck: "scarf_knit" };
  Kit.decoded = {}; Kit.kidGeo = {};

  /* A detail level as plain arrays in the file's own space (positions unpacked from 16 bits). */
  function decode(asset, lod) {
    var key = asset.id + "@" + lod; if (Kit.decoded[key]) return Kit.decoded[key];
    var L = asset.lods[Math.min(lod, asset.lods.length - 1)], g = L.geometry, P = g.attributes.position, N = g.attributes.normal, n = P.count;
    var sc = L.scale.x, o = L.position, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), i;
    for (i = 0; i < n; i++) {
      pos[i * 3] = P.getX(i) / 32767 * sc + o.x; pos[i * 3 + 1] = P.getY(i) / 32767 * sc + o.y; pos[i * 3 + 2] = P.getZ(i) / 32767 * sc + o.z;
      nor[i * 3] = N.getX(i) / 127; nor[i * 3 + 1] = N.getY(i) / 127; nor[i * 3 + 2] = N.getZ(i) / 127;
    }
    var d = { n: n, pos: pos, nor: nor, col: g.attributes.sdc.array, sds: g.attributes.sds.array, idx: g.index.array, ji: null, jw: null, morph: {} };
    if (g.attributes.skinIndex) {
      d.ji = new Uint8Array(n * 4); d.jw = new Uint8Array(n * 4); var J = g.attributes.skinIndex, W = g.attributes.skinWeight;
      for (i = 0; i < n; i++) { d.ji[i * 4] = J.getX(i); d.ji[i * 4 + 1] = J.getY(i); d.ji[i * 4 + 2] = J.getZ(i); d.ji[i * 4 + 3] = J.getW(i); d.jw[i * 4] = W.getX(i); d.jw[i * 4 + 1] = W.getY(i); d.jw[i * 4 + 2] = W.getZ(i); d.jw[i * 4 + 3] = W.getW(i); }
    }
    (g.morphAttributes.position || []).forEach(function (a, k) {
      var m = new Float32Array(n * 3); for (var q = 0; q < n; q++) { m[q * 3] = a.getX(q) / 32767 * sc; m[q * 3 + 1] = a.getY(q) / 32767 * sc; m[q * 3 + 2] = a.getZ(q) / 32767 * sc; }
      d.morph[L.shapes[k]] = m;
    });
    Kit.decoded[key] = d; return d;
  }

  Kit.decode = decode;
  /* Bones for one band: rest positions from the band table. */
  Kit.skeleton = function (band) {
    var C = Kit.manifest.contract, tb = C.bands[band].bones, bones = [], by = {}, inv = [];
    C.kid_bones.forEach(function (bp) { var b = new T.Bone(); b.name = bp[0]; by[bp[0]] = b; bones.push(b); });
    C.kid_bones.forEach(function (bp) {
      var b = by[bp[0]], p = tb[bp[0]].pos, q = bp[1] ? tb[bp[1]].pos : [0, 0, 0];
      b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); b.userData.rest = b.position.clone(); if (bp[1]) by[bp[1]].add(b);
      inv.push(new T.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    });
    return { skeleton: new T.Skeleton(bones, inv), by: by, root: by.root, table: tb };
  };

  /* Merge decoded parts into one geometry in the band's rest pose. parts = [{ d, frame: "root" | "head", drop: {boneIndex: 1}, bake: {shape: weight} }] */
  function mergeParts(parts, band, keepMorph) {
    var C = Kit.manifest.contract, tb = C.bands[band].bones, g23 = C.kid_rest, names = C.kid_bones.map(function (b) { return b[0]; });
    var M = names.map(function (nm) { return tb[nm].m; }), P0 = names.map(function (nm) { return g23[nm]; }), P1 = names.map(function (nm) { return tb[nm].pos; });
    var HEAD = names.indexOf("head"), hp = tb.head.pos, nv = 0, nt = 0, morphNames = {};
    parts.forEach(function (p) { nv += p.d.n; nt += p.d.idx.length; Object.keys(p.d.morph).forEach(function (k) { if (keepMorph && (k.indexOf("x_") === 0 || k.indexOf("h_") === 0)) morphNames[k] = 1; }); });
    morphNames = Object.keys(morphNames).sort();
    var pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), sds = new Uint8Array(nv * 4), ji = new Uint8Array(nv * 4), jw = new Uint8Array(nv * 4);
    var idx = new Uint16Array(nt), mor = morphNames.map(function () { return new Float32Array(nv * 3); }), vo = 0, to = 0;
    parts.forEach(function (p) {
      var d = p.d, i, k, c;
      for (i = 0; i < d.n; i++) {
        var x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2], nx = d.nor[i * 3], ny = d.nor[i * 3 + 1], nz = d.nor[i * 3 + 2], o = (vo + i) * 3, o4 = (vo + i) * 4;
        Object.keys(p.bake || {}).forEach(function (sh) { var m = d.morph[sh], w = p.bake[sh]; if (m && w) { x += m[i * 3] * w; y += m[i * 3 + 1] * w; z += m[i * 3 + 2] * w; } });
        if (p.frame === "head") {
          pos[o] = x + hp[0]; pos[o + 1] = y + hp[1]; pos[o + 2] = z + hp[2]; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
          if (d.ji) for (k = 0; k < 4; k++) { ji[o4 + k] = d.ji[i * 4 + k]; jw[o4 + k] = d.jw[i * 4 + k]; } else { ji[o4] = HEAD; jw[o4] = 255; }
          morphNames.forEach(function (nm, mi) { var m = d.morph[nm]; if (m) { mor[mi][o] = m[i * 3]; mor[mi][o + 1] = m[i * 3 + 1]; mor[mi][o + 2] = m[i * 3 + 2]; } });
        } else {
          var ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
          for (k = 0; k < 4; k++) {
            var w = d.jw[i * 4 + k] / 255; if (!w) continue;
            var j = d.ji[i * 4 + k], m9 = M[j], a = P0[j], b = P1[j], rx = x - a[0], ry = y - a[1], rz = z - a[2];
            ax += w * (m9[0] * rx + m9[1] * ry + m9[2] * rz + b[0]); ay += w * (m9[3] * rx + m9[4] * ry + m9[5] * rz + b[1]); az += w * (m9[6] * rx + m9[7] * ry + m9[8] * rz + b[2]);
            bx += w * nx / m9[0]; by += w * ny / m9[4]; bz += w * nz / m9[8];                 // good enough for normals: the stretches are small and nearly diagonal
            ji[o4 + k] = j; jw[o4 + k] = d.jw[i * 4 + k];
          }
          var ln = Math.hypot(bx, by, bz) || 1; pos[o] = ax; pos[o + 1] = ay; pos[o + 2] = az; nor[o] = bx / ln; nor[o + 1] = by / ln; nor[o + 2] = bz / ln;
          morphNames.forEach(function (nm, mi) { var m = d.morph[nm]; if (m) { var s9 = M[d.ji[i * 4]]; mor[mi][o] = m[i * 3] * s9[0]; mor[mi][o + 1] = m[i * 3 + 1] * s9[4]; mor[mi][o + 2] = m[i * 3 + 2] * s9[8]; } });
        }
        for (c = 0; c < 4; c++) { col[o4 + c] = d.col[i * 4 + c]; sds[o4 + c] = d.sds[i * 4 + c]; }
      }
      for (i = 0; i < d.idx.length; i += 3) {                                  // leave out what a worn item covers (its `covers` list of bones)
        var a0 = d.idx[i], b0 = d.idx[i + 1], c0 = d.idx[i + 2];
        if (p.drop && d.ji && p.drop[d.ji[a0 * 4]] && p.drop[d.ji[b0 * 4]] && p.drop[d.ji[c0 * 4]]) continue;
        idx[to++] = a0 + vo; idx[to++] = b0 + vo; idx[to++] = c0 + vo;
      }
      vo += d.n;
    });
    var geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3)); geo.setAttribute("normal", new T.BufferAttribute(nor, 3));
    geo.setAttribute("sdc", new T.BufferAttribute(col, 4, true)); geo.setAttribute("sds", new T.BufferAttribute(sds, 4, false));
    geo.setAttribute("skinIndex", new T.BufferAttribute(ji, 4, false)); geo.setAttribute("skinWeight", new T.BufferAttribute(jw, 4, true));
    geo.setIndex(new T.BufferAttribute(idx.slice(0, to), 1));
    if (morphNames.length) { geo.morphAttributes.position = mor.map(function (m, i) { var a = new T.BufferAttribute(m, 3); a.name = morphNames[i]; return a; }); geo.morphTargetsRelative = true; }
    geo.userData = { tris: to / 3, shapes: morphNames, bytes: nv * 36 + to * 2 + morphNames.length * nv * 12 };
    geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.6;             // room for poses
    return geo;
  }

  Kit.kid = function (look) {
    look = look || {};
    var C = Kit.manifest.contract, band = look.band || "g23", lod = look.lod || 0, wear = Object.assign({}, DEFAULT_WEAR, look.wear || {}), A = Kit.manifest.assets;
    var names = C.kid_bones.map(function (b) { return b[0]; });
    /* Hat and headphones together (contract 9): the hat's fit picks the hair variant AND the ear item's variant. With a cap
       hat the band is under the hat, so the ear item's `.cap` file is drawn (cups only, under the hat's edge); a hat whose
       fit allows no ear item (hat_needs_ear = null) hides it. */
    var hatFit = wear.head_top && A[wear.head_top] && A[wear.head_top].fit, fit = hatFit || (wear.ears && A[wear.ears] && A[wear.ears].fit) || "none";
    var earVar = hatFit ? C.hat_needs_ear[hatFit] : "band", earId = !wear.ears || !earVar ? null : (earVar === "band" ? wear.ears : wear.ears + "." + earVar);
    var hairId = wear.hair ? wear.hair + "." + C.hat_needs_hair[fit] : null, headId = look.head === null ? null : (look.head || "kid_head");
    var bodyIds = ["kid_body", wear.torso, wear.legs, wear.feet, wear.hands, wear.neck].filter(Boolean), headIds = [headId, hairId, wear.head_top, earId].filter(function (x) { return x && A[x]; });
    var key = [band, lod, bodyIds.join("+"), headIds.join("+"), JSON.stringify(look.face || {})].join("|");
    return Promise.all(bodyIds.concat(headIds).map(Kit.asset)).then(function (assets) {
      var geos = Kit.kidGeo[key];
      if (!geos) {
        var drop = {}; bodyIds.forEach(function (id) { (A[id].covers || []).forEach(function (b) { var i = names.indexOf(b); if (i >= 0) drop[i] = 1; }); });
        var bake = Object.assign({}, look.face || {}); if (C.bands[band].head_shape) bake[C.bands[band].head_shape] = 1;
        var bp = assets.slice(0, bodyIds.length).map(function (a, i) { return { d: decode(a, lod), frame: "root", drop: i === 0 ? drop : null }; });
        var hp = assets.slice(bodyIds.length).map(function (a) { return { d: decode(a, lod), frame: "head", bake: bake }; });
        geos = lod >= 2 ? [mergeParts(bp.concat(hp), band, false)] : [mergeParts(bp, band, true)].concat(hp.length ? [mergeParts(hp, band, true)] : []);
        Kit.kidGeo[key] = geos;
      }
      var sk = Kit.skeleton(band), grp = new T.Group(), pal = Kit.paletteFor(look.palette), meshes = [];
      grp.add(sk.root);
      geos.forEach(function (g) {
        var mat = Kit.material(null, g.userData.shapes.length > 0, true); mat.uniforms.pal.value = pal;
        var m = new T.SkinnedMesh(g, mat); m.bind(sk.skeleton, new T.Matrix4()); m.frustumCulled = false; grp.add(m); meshes.push(m);
      });
      var socks = {}, body = assets[0];
      Object.keys(body.sockets).forEach(function (nm) {
        var bn = C.kid_socket_bone[nm] || "root", j = names.indexOf(bn), m9 = C.bands[band].bones[bn].m, a = C.kid_rest[bn], s = body.sockets[nm], o = new T.Object3D(), rx = s.position.x - a[0], ry = s.position.y - a[1], rz = s.position.z - a[2];
        o.position.set(m9[0] * rx + m9[1] * ry + m9[2] * rz, m9[3] * rx + m9[4] * ry + m9[5] * rz, m9[6] * rx + m9[7] * ry + m9[8] * rz); o.quaternion.copy(s.quaternion); o.name = "sock_" + nm; sk.by[bn].add(o); socks[nm] = o;
      });
      var extra = (C.kid_extra_slots || []).filter(function (s) { return wear[s] && A[wear[s]]; }).slice(1);      // the budget counts one head item; each further one may add its class budget
      var budget = C.kid_dressed_tris[lod] + extra.reduce(function (n, s) { return n + C.classes[C.wear_slots[s].cls].tris[lod]; }, 0);
      grp.userData = { kid: true, band: band, lod: lod, budget: budget, bones: sk.by, skeleton: sk.skeleton, meshes: meshes, sockets: socks, tris: geos.reduce(function (n, g) { return n + g.userData.tris; }, 0),
        bytes: geos.reduce(function (n, g) { return n + g.userData.bytes; }, 0), legScale: C.bands[band].leg / C.bands.g23.leg, palette: pal };
      return grp;
    });
  };
  function setMorphs(kid, weights, prefix) {
    kid.userData.meshes.forEach(function (m) { var d = m.morphTargetDictionary; if (!d) return; Object.keys(d).forEach(function (k) { if (k.indexOf(prefix) === 0) m.morphTargetInfluences[d[k]] = weights[k] || 0; }); });
  }
  /* An expression by name (contract.expressions) or a table of channel weights. */
  Kit.setFace = function (kid, face, extra) {
    var w = Object.assign({}, typeof face === "string" ? Kit.expression(face) : (face || {}), extra || {}); setMorphs(kid, w, "x_");
    var g = typeof face === "string" && Kit.manifest.contract.expression_gaze[face]; if (g) Kit.setGaze(kid, g[0], g[1]);
  };
  /* Where the eyes look: yaw to the kid's left, pitch up, in degrees (limits in contract.eye_ball). Both eyes turn together. */
  Kit.setGaze = function (kid, yaw, pitch) {
    var E = Kit.manifest.contract.eye_ball, y = Math.max(-E.yaw_max, Math.min(E.yaw_max, yaw || 0)) * Math.PI / 180, p = Math.max(-E.pitch_max, Math.min(E.pitch_max, pitch || 0)) * Math.PI / 180;
    ["eyeL", "eyeR"].forEach(function (n) { kid.userData.bones[n].rotation.set(-p, y, 0, "YXZ"); });
  };
  /* A pose from art/viewer/poses.json: a rotation per bone, a move of the hips (scaled to the band's legs), hand shapes. */
  Kit.poseKid = function (kid, pose) {
    var B = kid.userData.bones; pose = pose || {};
    Object.keys(B).forEach(function (n) { B[n].quaternion.set(0, 0, 0, 1); B[n].position.copy(B[n].userData.rest); });
    Object.keys(pose.bones || {}).forEach(function (n) { var q = pose.bones[n]; if (B[n]) B[n].quaternion.set(q[0], q[1], q[2], q[3]); });
    if (pose.hips) { var k = kid.userData.legScale; B.hips.position.x += pose.hips[0] * k; B.hips.position.y += pose.hips[1] * k; B.hips.position.z += pose.hips[2] * k; }
    setMorphs(kid, pose.shapes || {}, "h_");
  };


  /* ================================================================================================================
     Clips (art/CONTRACT.md 11). A pack is a small GLB whose keys are whole numbers on a fixed grid; playing one is
     two table look-ups and a straight blend per bone, with no search and nothing made per frame.

       Kit.loadClips("clips_core")           -> Promise; fills Kit.clips[name]
       var a = Kit.animate(kid)              one player per kid
       a.play("walk", { fade: 0.15, rate: 1, mirror: false })     cross-fades from whatever was playing
       a.layer("carry", 1)                   lay an arms-only or face-only clip over the body clip (weight 0 removes it)
       a.mix("sled_lean_l", 0.6, { mirror: true })   blend a second whole-body clip into the first by weight
       a.update(dt)                          once a frame. a.every = 3 poses the bones on every third call only (far kids)
       a.travel, a.turned                    how far a start / stop / turn clip wants the kid moved (band units, degrees)
     ================================================================================================================ */
  Kit.clips = {};
  Kit.loadClips = function (pack) {
    return fetch(Kit.base + pack + ".glb").then(function (r) { if (!r.ok) throw new Error(pack + " " + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var dv = new DataView(buf), jl = dv.getUint32(12, true), js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
      var bin = buf.slice(20 + jl + 8), i16 = new Int16Array(bin, 0, bin.byteLength >> 1), u8 = new Uint8Array(bin), sc = js.nodes[0].extras.sd_clips;
      var names = Kit.manifest.contract.kid_bones.map(function (b) { return b[0]; }), map = sc.bones.map(function (n) { return names.indexOf(n); });
      var flip = names.map(function (n) { var m = /[LR]$/.test(n) ? n.slice(0, -1) + (n.slice(-1) === "L" ? "R" : "L") : n; return names.indexOf(m); });
      sc.clips.forEach(function (e) {
        var n = e.keys, ns = e.still.length, nm = e.moving.length, o = e.off >> 1, tr = [];
        /* a track: bone, where its first key is (in 16-bit steps), how far to the next key (0 = one rotation for the whole clip) */
        e.still.forEach(function (b, i) { tr.push([map[b], o + 4 * i, 0]); });
        e.moving.forEach(function (b, i) { tr.push([map[b], o + 4 * ns + 4 * i, 4 * nm]); });
        var c = { name: e.name, pack: pack, fps: e.fps, keys: n, dur: e.dur, loop: e.loop, i16: i16, u8: u8, tracks: { g23: tr }, hips: e.hips ? o + 4 * ns + 4 * nm * n : -1,
          shapes: e.shapes, shapesAt: e.off + 8 * ns + 8 * nm * n + (e.hips ? 6 * n : 0), flip: flip, speed: e.speed || 0, turn: e.turn || 0, travel: e.travel || null, events: e.events || {}, layer: e.layer || null, next: e.next || null,
          freeFeet: !!e.free_feet, note: e.note || "", bytes: e.len };
        Object.keys(e.bands || {}).forEach(function (band) {
          var bd = e.bands[band], own = {}, nb = bd.bones.length;
          bd.bones.forEach(function (b, i) { own[map[b]] = [map[b], (bd.off >> 1) + 4 * i, 4 * nb]; });
          c.tracks[band] = tr.map(function (t) { return own[t[0]] || t; });
        });
        Kit.clips[e.name] = c;
      });
      return Kit.clips;
    });
  };

  function Anim(kid) {
    var U = kid.userData, names = Kit.manifest.contract.kid_bones.map(function (b) { return b[0]; });
    this.kid = kid; this.band = U.band; this.bones = names.map(function (n) { return U.bones[n]; }); this.hips = U.bones.hips; this.k = U.legScale;
    this.cur = null; this.old = null; this.fade = 0; this.fadeT = 0; this.layers = []; this.every = 1; this.tick = 0; this.travel = 0; this.turned = 0; this.done = false;
    this.morph = []; var self = this;
    U.meshes.forEach(function (m) { if (m.morphTargetDictionary) self.morph.push(m); });
    this.bones.forEach(function (b) { b.matrixAutoUpdate = false; b.updateMatrix(); });      // a bone's own matrix is rebuilt only when a clip moves it
  }
  function slot(a, name, o) {
    var c = Kit.clips[name]; if (!c) throw new Error("no clip " + name + " (load its pack first)");
    return { c: c, t: (o && o.at) || 0, rate: (o && o.rate) || 1, mirror: !!(o && o.mirror), w: 1, tr: c.tracks[a.band] || c.tracks.g23, idx: null };
  }
  Anim.prototype.play = function (name, o) {
    o = o || {}; this.old = this.cur; this.fade = this.cur ? (o.fade != null ? o.fade : 0.15) : 0; this.fadeT = 0; this.cur = slot(this, name, o); this.travel = 0; this.turned = 0; this.done = false; this.tick = 0; return this;
  };
  Anim.prototype.layer = function (name, w, o) {
    this.layers = this.layers.filter(function (l) { return l.c.name !== name; });
    if (w > 0) { var s = slot(this, name, o); s.w = w; this.layers.push(s); }
    return this;
  };
  Anim.prototype.mix = function (name, w, o) { if (!name || w <= 0) { this.other = null; return this; } if (!this.other || this.other.c.name !== name || this.other.mirror !== !!(o && o.mirror)) this.other = slot(this, name, o); this.other.w = w; return this; };
  /* Write one clip at its own time into the bones: w = 1 sets them, less blends toward them from what is there. */
  Anim.prototype.apply = function (s, w) {
    var c = s.c, d = c.i16, x = Math.min(Math.max(s.t * c.fps, 0), c.keys - 1), i = Math.min(x | 0, c.keys - 2), u = x - i, tr = s.tr, B = this.bones, mir = s.mirror, n = tr.length;
    for (var j = 0; j < n; j++) {
      var t = tr[j], b = B[mir ? c.flip[t[0]] : t[0]], o = t[1] + i * t[2], p = o + t[2], q = b.quaternion;
      var ax = d[o], ay = d[o + 1], az = d[o + 2], aw = d[o + 3];
      if (t[2]) { var bx = d[p], by = d[p + 1], bz = d[p + 2], bw = d[p + 3]; if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; } ax += (bx - ax) * u; ay += (by - ay) * u; az += (bz - az) * u; aw += (bw - aw) * u; }
      if (mir) { ay = -ay; az = -az; }
      var l = 1 / Math.sqrt(ax * ax + ay * ay + az * az + aw * aw); ax *= l; ay *= l; az *= l; aw *= l;
      if (w < 1) { var k = q.x * ax + q.y * ay + q.z * az + q.w * aw < 0 ? -w : w, v = 1 - w; ax = q.x * v + ax * k; ay = q.y * v + ay * k; az = q.z * v + az * k; aw = q.w * v + aw * k; l = 1 / Math.sqrt(ax * ax + ay * ay + az * az + aw * aw); ax *= l; ay *= l; az *= l; aw *= l; }
      q.x = ax; q.y = ay; q.z = az; q.w = aw;
    }
    if (c.hips >= 0) {
      var h = c.hips + i * 3, K = this.k / 32767, r = this.hips.userData.rest, P = this.hips.position;
      var hx = (d[h] + (d[h + 3] - d[h]) * u) * K * (mir ? -1 : 1) + r.x, hy = (d[h + 1] + (d[h + 4] - d[h + 1]) * u) * K + r.y, hz = (d[h + 2] + (d[h + 5] - d[h + 2]) * u) * K + r.z;
      if (w < 1) { hx = P.x + (hx - P.x) * w; hy = P.y + (hy - P.y) * w; hz = P.z + (hz - P.z) * w; }
      P.x = hx; P.y = hy; P.z = hz;
    }
    var ns = c.shapes.length;
    if (ns) {
      if (!s.idx) { var M = this.morph; s.idx = c.shapes.map(function (nm) { if (mir && /[LR]$/.test(nm)) nm = nm.slice(0, -1) + (nm.slice(-1) === "L" ? "R" : "L"); return M.map(function (m) { var k = m.morphTargetDictionary[nm]; return k == null ? -1 : k; }); }); }
      var so = c.shapesAt + i * ns;
      for (j = 0; j < ns; j++) {
        var val = (c.u8[so + j] + (c.u8[so + ns + j] - c.u8[so + j]) * u) / 255, ix = s.idx[j];
        for (var m = 0; m < ix.length; m++) if (ix[m] >= 0) { var inf = this.morph[m].morphTargetInfluences; inf[ix[m]] = w < 1 ? inf[ix[m]] + (val - inf[ix[m]]) * w : val; }
      }
    }
  };
  function advance(s, dt) { s.t += dt * s.rate; if (s.c.loop) { if (s.t >= s.c.dur) s.t -= s.c.dur * Math.floor(s.t / s.c.dur); } else if (s.t >= s.c.dur) { s.t = s.c.dur; return true; } return false; }
  Anim.prototype.update = function (dt) {
    var c = this.cur; if (!c) return;
    this.done = advance(c, dt) || this.done;
    if (this.old) { advance(this.old, dt); this.fadeT += dt; if (this.fadeT >= this.fade) this.old = null; }
    if (this.other) advance(this.other, dt);
    for (var i = 0; i < this.layers.length; i++) advance(this.layers[i], dt);
    var cc = c.c;
    if (cc.travel) { var x = Math.min(c.t * cc.fps, cc.keys - 1), k = Math.min(x | 0, cc.keys - 2); this.travel = (cc.travel[k] + (cc.travel[k + 1] - cc.travel[k]) * (x - k)) * this.k; }
    if (cc.turn) this.turned = cc.turn * (c.mirror ? -1 : 1) * Math.min(c.t / cc.dur, 1);
    if (this.every > 1 && (this.tick++ % this.every)) return;                 // far kids: time moves on, the bones wait
    var M = this.morph, m, j;
    for (m = 0; m < M.length; m++) { var inf = M[m].morphTargetInfluences, base = M[m].userData.clipShapes; if (!base) { base = M[m].userData.clipShapes = Object.keys(M[m].morphTargetDictionary).filter(function (n) { return /^[xh]_/.test(n); }).map(function (n) { return M[m].morphTargetDictionary[n]; }); } for (j = 0; j < base.length; j++) inf[base[j]] = 0; }
    if (this.old) { this.apply(this.old, 1); var f = this.fadeT / this.fade; this.apply(c, f * f * (3 - 2 * f)); } else this.apply(c, 1);
    if (this.other) this.apply(this.other, this.other.w);
    for (i = 0; i < this.layers.length; i++) {
      var L = this.layers[i];
      if (L.c.layer === "face") for (m = 0; m < M.length; m++) { var d = M[m].morphTargetDictionary, fi = M[m].morphTargetInfluences; for (var nm in d) if (nm.charCodeAt(0) === 120 && nm.charCodeAt(1) === 95) fi[d[nm]] *= 1 - L.w; }      // a face clip takes the whole face over
      this.apply(L, L.w);
    }
    var B = this.bones; for (i = 0; i < B.length; i++) B[i].updateMatrix();
    this.kid.userData.skeleton.sdDirty = true;
  };
  Kit.animate = function (kid) {
    if (kid.userData.anim) return kid.userData.anim;
    var sk = kid.userData.skeleton, up = sk.update, last = new Float32Array(16);
    /* three.js rebuilds and re-sends all bone matrices for every skinned kid on every frame. Here that happens only
       when a clip moved a bone or the kid itself moved: a far kid posed on every third frame costs a third. */
    sk.update = function () {
      var e = kid.matrixWorld.elements, same = !this.sdDirty;
      for (var i = 0; same && i < 16; i++) same = e[i] === last[i];
      if (same) return;
      last.set(e); this.sdDirty = false; up.call(this);
    };
    return (kid.userData.anim = new Anim(kid));
  };

  global.SDKit = Kit;
})(window);
