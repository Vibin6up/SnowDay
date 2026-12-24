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
  var UNI = "uniform vec3 sunDir, litC, shadeC, rimC, rimC2, fogC, lampC; uniform vec3 lampP[3]; uniform float lampK, glowK, grainK, night, skinK; uniform vec2 fogR;";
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
    // skin keeps its own colour under coloured light: it takes the light's brightness and a warm cast, not its hue
    // (blue aurora light times brown skin is mauve). skinK is the preset's skin_keep.
    "  float lk = warm * skinK; vec3 LM = vec3(.2126, .7152, .0722);",
    "  vec3 li = mix(litC, vec3(dot(litC, LM)) * vec3(1.10, .985, .90), lk);",
    "  sh = mix(sh, vec3(dot(sh, LM)) * vec3(1.20, .97, .88) * (1. + .22 * night), lk);",
    "  vec3 c = a * mix(sh, li, b) * (.97 + .06 * g * gk);",
    "  vec3 pl = vec3(0.);",
    "  for (int i = 0; i < 3; i++){ vec3 L = lampP[i] - W; float r = length(L); pl += lampC * max(dot(N, L / r) * .6 + .4, 0.) / (1. + r * r * .9); }",
    "  c += a * pl * lampK;",
    "  c += a * vec3(.05, .07, .12) * max(N.y, 0.) * (1. - night * .6);",   // sky fill from above
    "  float nv = max(dot(N, V), 0.), fr = pow(1. - nv, 3.);",
    "  c += mix(rimC, rimC2, smoothstep(-.2, .7, N.x)) * fr * rimK * (.35 + .65 * max(N.y, 0.)) * (.55 + .5 * night) * (1. - .55 * lk);",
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
    "#include <skinning_pars_vertex>",
    "void main(){",
    "  vec3 transformed = position; vec3 objectNormal = normal;",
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
      glowK: { value: 1 }, grainK: { value: 1 }, night: { value: 0 }, skinK: { value: 0 }, grain: { value: grainTexture() }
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


  /* ================================================================================================================
     The kid. One skeleton (25 bones), one set of model files, three grade bands, two draw calls (one at the far level).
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
    var fit = (wear.head_top && A[wear.head_top] && A[wear.head_top].fit) || (wear.ears && A[wear.ears] && A[wear.ears].fit) || "none";
    var hairId = wear.hair ? wear.hair + "." + C.hat_needs_hair[fit] : null, headId = look.head === null ? null : (look.head || "kid_head");
    var bodyIds = ["kid_body", wear.torso, wear.legs, wear.feet, wear.hands, wear.neck].filter(Boolean), headIds = [headId, hairId, wear.head_top, wear.ears].filter(function (x) { return x && A[x]; });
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

  global.SDKit = Kit;
})(window);
