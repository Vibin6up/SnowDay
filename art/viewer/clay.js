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
  var UNI = "uniform vec3 sunDir, litC, shadeC, rimC, rimC2, fogC, lampC; uniform vec3 lampP[3]; uniform float lampK, glowK, grainK, night; uniform vec2 fogR;";
  var LIGHT = [
    "float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "vec3 sdLight(vec3 N, vec3 V, vec3 W, vec3 O, vec3 a, vec4 FA, vec4 FB, float g){",
    "  float wrap = FA.x, spec = FA.y, gloss = FA.z, rimK = FA.w, glow = FB.x, warm = FB.y, sparkle = FB.z, sheen = FB.w;",
    "  float gk = grainK * (1. - glow) * (1. - .9 * warm);",               // skin stays smooth: grain on a face reads as bad skin
    "  N = normalize(N + (g - .5) * .14 * gk);",
    "  float d = (dot(N, sunDir) + wrap) / (1. + wrap);",
    // three soft bands of light: the storybook look. Edges are soft on purpose (hard edges show the triangles).
    "  float b = .34 * smoothstep(-.42, -.06, d) + .36 * smoothstep(.02, .34, d) + .30 * smoothstep(.46, .86, d);",
    "  b = mix(b, smoothstep(-.55, .95, d), warm * .85);",                 // skin turns from light to shade in one smooth step, no bands
    "  vec3 sh = mix(shadeC, shadeC * vec3(1.22, .90, .84) + vec3(.04, 0., 0.), warm);",   // skin: warm shade
    "  vec3 c = a * mix(sh, litC, b) * (.97 + .06 * g * gk);",
    "  vec3 pl = vec3(0.);",
    "  for (int i = 0; i < 3; i++){ vec3 L = lampP[i] - W; float r = length(L); pl += lampC * max(dot(N, L / r) * .6 + .4, 0.) / (1. + r * r * .9); }",
    "  c += a * pl * lampK;",
    "  c += a * vec3(.05, .07, .12) * max(N.y, 0.) * (1. - night * .6);",   // sky fill from above
    "  float nv = max(dot(N, V), 0.), fr = pow(1. - nv, 3.);",
    "  c += mix(rimC, rimC2, smoothstep(-.2, .7, N.x)) * fr * rimK * (.35 + .65 * max(N.y, 0.)) * (.55 + .5 * night);",
    "  vec3 H = normalize(sunDir + V); float nh = max(dot(N, H), 0.);",
    "  c += litC * spec * pow(nh, gloss) * smoothstep(-.1, .2, dot(N, sunDir));",
    "  c += a * sheen * .30 * pow(1. - abs(dot(N, V)), 1.6) * (.5 + .5 * b);",              // nap of wool, sheen of hair
    "  #ifndef SD_LOW",
    "  float sp = step(.9965, h3(floor(O * 150.) + floor(dot(V, vec3(5., 3., 7.)) * 4.)));",
    "  c += litC * sp * sparkle * b * .55 * grainK;",
    "  #endif",
    "  c -= max(c - .84, 0.) * .40;",                                    // soft shoulder: snow never clips to flat white
    "  return mix(c, a * mix(1., glowK, step(.75, glow)), glow);",              // full glow gives light; part glow keeps its own colour (eyes)
    "}"].join("\n");

  var VS = [
    "attribute vec4 sdc;",   // COLOR_0: rgb = colour (linear), a = baked shade
    "attribute vec4 sds;",   // _SD: slot A, slot B, mix, family
    "uniform vec3 pal[16]; uniform vec4 famA[11]; uniform vec4 famB[11]; uniform vec3 aoCool, aoWarm;",
    "varying vec3 vCol, vN, vW, vO; varying vec4 vFA, vFB;",
    "#ifdef SD_LOW",
    "varying vec3 vLit; varying float vFog;", UNI, LIGHT,
    "#endif",
    "#include <common>",
    "#include <morphtarget_pars_vertex>",
    "void main(){",
    "  vec3 transformed = position; vec3 nn = normal;",
    "  #include <morphtarget_vertex>",
    "  #ifdef USE_INSTANCING",
    "    transformed = (instanceMatrix * vec4(transformed, 1.)).xyz; nn = mat3(instanceMatrix) * nn;",
    "  #endif",
    "  vec4 w = modelMatrix * vec4(transformed, 1.);",
    "  vN = normalize(mat3(modelMatrix) * nn);",                       // contract: uniform scale only
    "  vO = transformed * length(modelMatrix[0].xyz);",                // object space in game units: grain stays put when a thing turns
    "  int f = int(sds.w + .5); vFA = famA[f]; vFB = famB[f];",
    "  vec3 c = pow(sdc.rgb, vec3(1. / 2.2));",                        // the file stores linear; the game lights display values
    "  if (sds.x > .5) c = mix(pal[int(sds.x + .5)], pal[int(sds.y + .5)], sds.z / 255.);",
    "  vCol = c * mix(mix(aoCool, aoWarm, vFB.y), vec3(1.), sdc.a);",   // shade tints, never greys
    "  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;",
    "  #ifdef SD_LOW",
    "  vLit = sdLight(vN, normalize(cameraPosition - vW), vW, vO, vCol, vFA, vFB, .5);",
    "  vFog = smoothstep(fogR.x, fogR.y, length(vW - cameraPosition)) * (1. - vFB.x * .6);",
    "  #endif",
    "}"].join("\n");

  var FS = [
    "precision highp float;",
    "#ifdef SD_LOW",
    "varying vec3 vLit; varying float vFog; uniform vec3 fogC;",
    "void main(){ gl_FragColor = vec4(mix(vLit, fogC, vFog), 1.); }",
    "#else",
    "varying vec3 vCol, vN, vW, vO; varying vec4 vFA, vFB;", UNI,
    "uniform sampler2D grain;", LIGHT,
    "void main(){",
    "  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);",
    "  float g = texture2D(grain, vO.xy * 2.3 + vO.zz * 1.7).r;",        // the faint hand-made surface; one tiny texture
    "  vec3 c = sdLight(N, V, vW, vO, vCol, vFA, vFB, g);",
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
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipMapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    t.userData = { bytes: Math.round(n * n * 4 / 3) };
    return t;
  }

  var Kit = { manifest: null, palette: null, cache: {}, base: "", shared: null, quality: "high" };   // quality "low": light per vertex, no grain, no sparkle

  /* Uniforms every clay material shares (light preset, families, grain). One object, so a preset change is one write. */
  Kit.initShared = function () {
    var P = Kit.palette, fa = [], fb = [];
    for (var i = 0; i < 11; i++) {
      var f = P.families[i] || P.families[0];
      fa.push(new T.Vector4(f.wrap, f.spec, f.gloss, f.rim)); fb.push(new T.Vector4(f.glow, f.warm, f.sparkle, f.sheen));
    }
    Kit.shared = {
      famA: { value: fa }, famB: { value: fb }, aoCool: { value: hex(P.ao_cool) }, aoWarm: { value: hex(P.ao_warm) },
      sunDir: { value: new T.Vector3(0, 1, 0) }, litC: { value: new T.Vector3(1, 1, 1) }, shadeC: { value: new T.Vector3(.6, .7, .9) },
      rimC: { value: new T.Vector3(1, 1, 1) }, rimC2: { value: new T.Vector3(1, 1, 1) }, fogC: { value: new T.Vector3(1, 1, 1) }, fogR: { value: new T.Vector2(30, 90) },
      lampC: { value: new T.Vector3(1, .8, .4) }, lampP: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] }, lampK: { value: 0 },
      glowK: { value: 1 }, grainK: { value: 1 }, night: { value: 0 }, grain: { value: grainTexture() }
    };
  };

  /* Set a light preset by name (art/palette.py PRESETS). Only uniforms change: no shader is rebuilt. */
  Kit.setPreset = function (name, lamps) {
    var p = Kit.palette.presets[name], S = Kit.shared;
    S.sunDir.value.set(p.sun[0], p.sun[1], p.sun[2]).normalize();
    S.litC.value.copy(hex(p.lit)); S.shadeC.value.copy(hex(p.shade)); S.rimC.value.copy(hex(p.rim)); S.rimC2.value.copy(hex(p.rim2));
    S.fogC.value.copy(hex(p.fog)); S.fogR.value.set(p.fog_range[0], p.fog_range[1]); S.lampC.value.copy(hex(p.lamp)); S.lampK.value = p.lamp_power; S.glowK.value = p.glow;
    S.night.value = (name === "aurora" || name === "twilight") ? 1 : 0;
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
  Kit.material = function (over, morph) {
    var u = { pal: { value: Kit.paletteFor(over) } };
    Object.keys(Kit.shared).forEach(function (k) { u[k] = Kit.shared[k]; });      // shared by reference
    var m = new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, morphTargets: !!morph, defines: Kit.quality === "low" ? { SD_LOW: 1 } : {} });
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
        g.scene.children[0].children.forEach(function (n) {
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

  global.SDKit = Kit;
})(window);
