/* viewer.js: a standalone page that shows kit assets in the game's own three.js r128, by day and by northern-lights
   night, and reports what they cost: draw calls, triangles, texture memory and frame time.
   Open art/viewer/index.html through any static server from the repo root (tools/serve.py or tools/shot.py).
     ?set=props | heads | compare | one      what to show            &preset=golden | aurora | morning | midday | twilight | indoors
     &lod=0|1|2   detail level for everything  &id=prop_lantern (set=one)   &px=180 (set=compare: head height in pixels)
     &n=40        stress: that many copies of the prop row               &spin=1 slow turntable   &hud=0 hide the panels
     &q=low       the low quality level: light worked out per vertex, no smoothing of edges, no grain (weak Chromebooks)
   window.SDV.ready is a Promise; window.SDV.measure(frames) returns the numbers as an object. */
(function () {
  "use strict";
  var T = THREE, Q = {};
  location.search.slice(1).split("&").forEach(function (kv) { var p = kv.split("="); if (p[0]) Q[p[0]] = decodeURIComponent(p[1] || ""); });
  var SET = Q.set || "props", PRESET = Q.preset || "golden", LOD = +(Q.lod || 0), HUD = Q.hud !== "0", LOW = Q.q === "low";
  SDKit.quality = LOW ? "low" : "high";
  var canvas = document.getElementById("view");
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: !LOW, powerPreference: "high-performance" });
  renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.autoClear = true;
  var scene = new T.Scene(), camera = new T.PerspectiveCamera(26, innerWidth / innerHeight, 0.1, 400);
  var kitObjects = [], lamps = [], tags = [], extraTex = 0, look = new T.Vector3(0, 0.5, 0), today = null;

  /* ---- sky: one draw, no texture. Gradient by height; stars and a slow aurora at night. ---- */
  var skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { top: { value: new T.Vector3() }, mid: { value: new T.Vector3() }, low: { value: new T.Vector3() }, night: { value: 0 }, t: { value: 0 }, a1: { value: new T.Vector3() }, a2: { value: new T.Vector3() } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }",
    fragmentShader: ["precision highp float; varying vec3 vD; uniform vec3 top, mid, low, a1, a2; uniform float night, t;",
      "float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
      "float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h2(vec2(i, 1.)), h2(vec2(i + 1., 1.)), f); }",
      "void main(){ vec3 d = normalize(vD); float y = d.y; vec3 c = y > .18 ? mix(mid, top, smoothstep(.18, .75, y)) : mix(low, mid, smoothstep(-.05, .18, y));",
      "  if (night > .5) { vec2 s = floor(vec2(atan(d.x, d.z) * 90., y * 140.)); c += step(.9965, h2(s)) * (.3 + .7 * h2(s + 3.)) * smoothstep(.1, .4, y);",
      "    float az = atan(d.x, -d.z); for (int i = 0; i < 3; i++){ float k = float(i); float yy = .20 + .10 * k + .05 * sin(az * (3. + k * 1.3) + k * 2. + t) + .02 * sin(az * 9. + k);",
      "      float v = y - yy; float w = smoothstep(-.01, .02, v) * exp(-max(v, 0.) * (7. - k)); float ray = .55 + .45 * n1(az * (30. + k * 11.) + k * 9.);",
      "      c += mix(a1, a2, clamp(v * 4. + k * .22, 0., 1.)) * w * ray * (.55 - .10 * k); } }",
      "  gl_FragColor = vec4(c, 1.); }"].join("\n")
  });
  var sky = new T.Mesh(new T.SphereGeometry(200, 24, 12), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  var hexv = function (h) { var c = new T.Color(h); return new T.Vector3(c.r, c.g, c.b); };
  function linear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

  /* A flat piece of clay-shaded geometry made here (ground, plinths): same vertex layout as a kit file. */
  function clayGeo(geo, colourHex, family) {
    var n = geo.attributes.position.count, c = new Uint8Array(n * 4), s = new Uint8Array(n * 4), col = new T.Color(colourHex);
    for (var i = 0; i < n; i++) { c[i * 4] = Math.round(linear(col.r) * 255); c[i * 4 + 1] = Math.round(linear(col.g) * 255); c[i * 4 + 2] = Math.round(linear(col.b) * 255); c[i * 4 + 3] = 255; s[i * 4 + 3] = family; }
    geo.setAttribute("sdc", new T.BufferAttribute(c, 4, true)); geo.setAttribute("sds", new T.BufferAttribute(s, 4, false));
    return geo;
  }

  var ground, shadows, glowTex;
  function buildWorld(spots) {
    var P = SDKit.palette.presets[PRESET];
    var g = clayGeo(new T.CircleGeometry(120, 48), P.ground, 1); g.rotateX(-Math.PI / 2);
    ground = new T.Mesh(g, SDKit.material()); scene.add(ground);
    /* blob shadows: every item's soft shadow in ONE mesh (one draw). spots = [[x, z, radius]] */
    var pos = [], col = [], idx = [], seg = 20, sc = new T.Color(P.ground_shade);
    spots.forEach(function (sp) {
      var b = pos.length / 3; pos.push(sp[0], 0.012, sp[1]); col.push(sc.r * .62, sc.g * .62, sc.b * .78, .62);
      for (var i = 0; i < seg; i++) { var a = i / seg * Math.PI * 2; pos.push(sp[0] + Math.cos(a) * sp[2] * 1.25 - sp[2] * .18, 0.012, sp[1] + Math.sin(a) * sp[2] - sp[2] * .1); col.push(sc.r, sc.g, sc.b, 0); idx.push(b, b + 1 + (i + 1) % seg, b + 1 + i); }
    });
    var sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); sg.setAttribute("color", new T.Float32BufferAttribute(col, 4)); sg.setIndex(idx);
    shadows = new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); shadows.renderOrder = 1; scene.add(shadows);
  }
  function addGlowSprites() {
    if (!lamps.length || SDKit.palette.presets[PRESET].lamp_power <= 0.3) return;
    var n = 32, d = new Uint8Array(n * n * 4);
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var r = Math.hypot(x - 15.5, y - 15.5) / 15.5, a = Math.max(0, 1 - r); a = a * a; d[(y * n + x) * 4] = 255; d[(y * n + x) * 4 + 1] = 200; d[(y * n + x) * 4 + 2] = 120; d[(y * n + x) * 4 + 3] = Math.round(a * 255); }
    glowTex = new T.DataTexture(d, n, n, T.RGBAFormat); glowTex.magFilter = T.LinearFilter; glowTex.minFilter = T.LinearFilter; glowTex.needsUpdate = true; extraTex += n * n * 4;
    var k = SDKit.palette.presets[PRESET].lamp_power;
    lamps.forEach(function (p) { var s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, opacity: .34 * k })); s.position.copy(p); s.scale.set(1.5, 1.5, 1); s.renderOrder = 5; scene.add(s); });
  }

  function place(id, opt) {
    opt = opt || {};
    return SDKit.asset(id).then(function (a) {
      var o = SDKit.instance(a, { lod: opt.lod != null ? opt.lod : LOD, palette: opt.palette });
      if (opt.at) o.position.set(opt.at[0], opt.at[1], opt.at[2]);
      if (opt.ry) o.rotation.y = opt.ry;
      if (opt.scale) o.scale.setScalar(opt.scale);
      if (opt.shapes) SDKit.setShapes(o, opt.shapes);
      (opt.parent || scene).add(o); kitObjects.push(o); o.updateMatrixWorld(true);
      if (o.userData.sockets.light && !opt.parent) lamps.push(o.userData.sockets.light.getWorldPosition(new T.Vector3()));
      return o;
    });
  }
  function tag(text, at) { tags.push({ text: text, at: new T.Vector3(at[0], at[1], at[2]) }); }

  /* A dressed head: head + hair variant (+ hat) + bust, for one grade band. The band's shapes come from the manifest. */
  function bust(opt) {
    var C = SDKit.manifest.contract, band = C.bands[opt.band], grp = new T.Group(), shapes = {};
    if (band.head_shape) shapes[band.head_shape] = 1;
    var ex = SDKit.expression(opt.expression || "neutral"); Object.keys(ex).forEach(function (k) { shapes[k] = ex[k]; });
    var pal = { skin: opt.skin, hair: opt.hair, eye: opt.eye, main: opt.coat, trim: opt.trim, hat: opt.hat, hat2: opt.hat2 };
    Object.keys(pal).forEach(function (k) { if (!pal[k]) delete pal[k]; });
    var neck = band.neck, headY = (opt.bustHeight != null ? opt.bustHeight : 0.36) + neck;
    var head = new T.Group(); head.position.set(0, headY, 0); grp.add(head); grp.userData.head = head;
    var jobs = [place("kid_head_study", { parent: head, palette: pal, shapes: shapes, lod: opt.lod }),
      place("hair_study_sweep." + (opt.hatId ? "cap" : "open"), { parent: head, palette: pal, lod: opt.lod }),
      place("coat_bust_study", { parent: grp, palette: pal, lod: opt.lod }).then(function (b) { b.scale.set(band.shoulder / C.bands.g23.shoulder, 1, band.torso_w); return b; })];
    if (opt.hatId) jobs.push(place(opt.hatId, { parent: head, palette: pal, lod: opt.lod }));
    if (opt.at) grp.position.set(opt.at[0], opt.at[1], opt.at[2]);
    if (opt.ry) grp.rotation.y = opt.ry;
    scene.add(grp);
    return Promise.all(jobs).then(function () { return grp; });
  }

  /* Today's kid, built by the game's own code (read in place), lit the way the game lights it. */
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); }); }
  function todaysKid(opt) {
    window.SD = window.SD || {};
    return loadScript("../../js/core/util.js").then(function () { return loadScript("../../js/core/engine.js"); }).then(function () { return loadScript("../../js/core/assets.js"); })
      .then(function () { return loadScript("../../js/core/kid.js"); }).then(function () {
        var L = SD.Kid.normLook(Object.assign({ type: "boy", skin: opt.skin, hair: opt.hair, hairStyle: opt.hairStyle || "short", hat: opt.hat || "none", mouth: opt.mouth || "smile", jacket: 0 }, opt.look || {}));
        var k = new SD.Kid.Kid(L, { grade: opt.grade || 3 });
        scene.add(k.root); k.root.position.set(opt.at[0], opt.at[1], opt.at[2]); if (opt.ry) k.root.rotation.y = opt.ry;
        if (k.solve) k.solve();
        var night = SDKit.palette.presets[PRESET].lamp_power > 0.9;
        var hemi = new T.HemisphereLight(night ? 0x8f9fe8 : 0xdcebff, night ? 0x4a4f9a : 0x89a3d2, 0.66), sun = new T.DirectionalLight(night ? 0xaeb9f4 : 0xffe4b5, 0.62);
        sun.position.set(-7, 11, 8); scene.add(hemi); scene.add(sun);
        today = k; return k;
      });
  }
  function headBox(obj) { obj.updateMatrixWorld(true); return new T.Box3().setFromObject(obj); }

  /* ---- sets ---- */
  var SKIN = ["#FDE3CF", "#F5CFB0", "#E9B98E", "#D8A072", "#C2865A", "#A56A42", "#87512F", "#663C22"];
  var sets = {
    props: function () {
      var n = +(Q.n || 1), jobs = [], spots = [];
      for (var i = 0; i < n; i++) {
        var z = -i * 1.6, x = (i % 2) * 0.4;
        jobs.push(place("prop_lantern", { at: [-1.25 + x, 0, z + 0.15], ry: 0.5 }), place("prop_snowman", { at: [-0.15 + x, 0, z - 0.25], ry: 0.25 }));
        spots.push([-1.25 + x, z + 0.15, 0.24], [-0.15 + x, z - 0.25, 0.5]);
        if (SDKit.manifest.assets.kid_head_study) { jobs.push(bust({ band: "g23", skin: SKIN[3], hair: "#3D2717", hatId: "hat_wool", at: [1.15 + x, 0, z], ry: -0.35, expression: "happy" })); spots.push([1.15 + x, z, 0.36]); }
        else jobs.push(place("hat_wool", { at: [1.15 + x, 0.3, z], ry: -0.35 }));
      }
      tag("Porch lantern", [-1.25, -0.02, 0.15]); tag("Snowman yard decoration", [-0.15, -0.02, -0.25]); tag("Wool hat (wearable) on the head study", [1.15, -0.02, 0]);
      look.set(0.05, 0.78, 0); camera.position.set(0.5, 1.02, 6.6); camera.fov = 22;
      return Promise.all(jobs).then(function () { buildWorld(spots); });
    },
    empty: function () { buildWorld([]); ground.visible = false; shadows.visible = false; return Promise.resolve(); },   // sky only: the floor of any measurement
    one: function () {
      var id = Q.id || "prop_lantern";
      return place(id, { at: [0, 0, 0], ry: +(Q.ry || 0.5) }).then(function (o) {
        var e = o.userData.asset.entry, h = e.hi[1] - Math.min(0, e.lo[1]), r = Math.max(e.hi[0] - e.lo[0], e.hi[2] - e.lo[2], h);
        look.set(0, (e.hi[1] + e.lo[1]) / 2, 0); camera.position.set(r * 0.9, look.y + r * 0.6, r * 3.4); camera.fov = 24; tag(e.title + " · lod" + LOD + " · " + e.tris[LOD] + " triangles", [0, e.lo[1] - 0.04, 0]);
        buildWorld([[0, 0, r * 0.45]]);
      });
    },
    heads: function () {
      /* three bands x two skin tones x two expressions: one row per skin tone, the three bands side by side */
      var jobs = [], bands = ["k1", "g23", "g45"], names = { k1: "K-1", g23: "grades 2-3", g45: "grades 4-5" };
      var tones = [{ skin: SKIN[2], hair: "#6E4123", eye: "#3F7FD0", coat: "#3FA7A0", trim: "#FFF0D8" }, { skin: SKIN[6], hair: "#2A1E17", eye: "#5A3620", coat: "#E4574F", trim: "#FFC54D" }];
      var dx = 0.74, rowH = 0.98;
      bands.forEach(function (b, bi) {
        tones.forEach(function (t, ti) {
          ["neutral", Q.ex2 || "happy"].forEach(function (ex, ei) {
            var x = ((bi * 2 + ei) - 2.5) * dx + (bi - 1) * 0.10;
            jobs.push(bust(Object.assign({ band: b, expression: ex, at: [x, (1 - ti) * rowH, 0], ry: (ei ? -0.30 : 0.30) + (Q.turn ? +Q.turn : 0) }, t)));
          });
        });
        tag(names[b], [((bi * 2 + 0.5) - 2.5) * dx + (bi - 1) * 0.10, 2 * rowH - 0.07, 0]);
      });
      look.set(0, rowH - 0.06, 0); camera.fov = 12; camera.position.set(0, rowH - 0.06, 10.9);
      return Promise.all(jobs).then(function () { buildWorld([]); ground.visible = false; shadows.visible = false; });
    },
    compare: function () {
      /* today's kid head beside the new head at the SAME head height on screen (&px= pixels from chin to top of hair) */
      var px = +(Q.px || 300), tone = +(Q.tone || 3), ex = Q.ex || "neutral", band = Q.band || "g23", grade = { k1: 1, g23: 3, g45: 5 }[band];
      return todaysKid({ skin: tone, hair: 1, grade: grade, at: [0, 0, 0], mouth: ex === "laugh" ? "grin" : "smile" }).then(function (k) {
        var hb = headBox(k.head), H = hb.max.y - hb.min.y, mid = (hb.max.y + hb.min.y) / 2, gap = H * 1.55;
        k.root.position.x = -gap / 2;
        return bust({ band: band, expression: ex, skin: SKIN[tone], hair: "#3D2717", at: [gap / 2, 0, 0] }).then(function (b) {
          var C = SDKit.manifest.contract, chin = C.head_band_anchors.chin[band][1], top = 0.455, s = H / (top - chin);   // new head: chin to hair top
          b.scale.setScalar(s); b.updateMatrixWorld(true);
          var headY = b.userData.head.getWorldPosition(new T.Vector3()).y;
          b.position.y += (hb.min.y - chin * s) - headY;             // chins level
          var fov = 20 * Math.PI / 180, visible = H * innerHeight / px, D = visible / (2 * Math.tan(fov / 2));
          look.set(0, mid - H * 0.10, 0); camera.fov = 20; camera.position.set(0, mid - H * 0.10, D);
          tag("today", [-gap / 2, hb.min.y - H * 0.42, 0]); tag("sculpted head, designed face (study)", [gap / 2, hb.min.y - H * 0.42, 0]);
          buildWorld([]); ground.visible = false; shadows.visible = false;
        });
      });
    }
  };

  var SDV = { renderer: renderer, scene: scene, camera: camera, kit: kitObjects };
  SDV.stats = function () {
    var i = renderer.info, kt = 0, kb = 0, seen = {};
    kitObjects.forEach(function (o) { var a = o.userData.asset, L = a.lods[Math.min(o.userData.lod, a.lods.length - 1)]; kt += L.tris; if (!seen[a.id + o.userData.lod]) { seen[a.id + o.userData.lod] = 1; kb += L.bytes; } });
    var texBytes = (LOW ? 0 : SDKit.shared.grain.value.userData.bytes) + extraTex;                     // low never samples the grain, so it is never uploaded
    return { preset: PRESET, set: SET, lod: LOD, quality: SDKit.quality, draws: i.render.calls, triangles: i.render.triangles, kit_draws: kitObjects.length, kit_triangles: kt, kit_vertex_bytes: kb,
      textures: i.memory.textures, texture_bytes: texBytes, kit_texture_bytes: 0, geometries: i.memory.geometries, programs: i.programs ? i.programs.length : 0, w: innerWidth, h: innerHeight };
  };
  /* Draw `frames` frames and wait for each to really finish (reading one pixel back forces it). Times in ms. */
  SDV.measure = function (frames) {
    var gl = renderer.getContext(), px = new Uint8Array(4), ts = [];
    for (var i = 0; i < (frames || 60); i++) { var t0 = performance.now(); draw(i * 0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t0); }
    ts.sort(function (a, b) { return a - b; });
    var s = SDV.stats(); s.frame_ms_median = +ts[ts.length >> 1].toFixed(2); s.frame_ms_p90 = +ts[Math.floor(ts.length * 0.9)].toFixed(2); s.frames = ts.length; SDV.last = s; hud(s); return s;
  };
  function hud(s) {
    var el = document.getElementById("hud"); if (!HUD) { el.style.display = "none"; document.getElementById("bar").style.display = "none"; return; }
    el.innerHTML = "<b>" + s.preset + "</b> light · " + s.set + " · detail level " + s.lod + " · quality " + s.quality + "<br><span class=n>" + s.draws + "</span> draw calls (" + s.kit_draws + " kit) · <span class=n>" + s.triangles +
      "</span> triangles (" + s.kit_triangles + " kit)<br>textures: " + s.textures + " (" + s.texture_bytes + " bytes; from the kit: 0) · kit vertex data " + s.kit_vertex_bytes + " bytes" +
      (s.frame_ms_median != null ? "<br>frame <span class=n>" + s.frame_ms_median + "</span> ms median, " + s.frame_ms_p90 + " ms 90th (" + s.frames + " frames)" : "");
  }
  function draw(t) {
    skyMat.uniforms.t.value = t * 0.2;
    if (Q.spin) kitObjects.forEach(function (o) { if (o.parent === scene) o.rotation.y += 0.01; });
    camera.lookAt(look); renderer.render(scene, camera);
  }
  function layoutTags() {
    var host = document.getElementById("tags"); host.innerHTML = ""; if (!HUD) return;
    tags.forEach(function (tg) { var p = tg.at.clone().project(camera), d = document.createElement("div"); d.className = "tag"; d.textContent = tg.text; d.style.left = ((p.x + 1) / 2 * innerWidth) + "px"; d.style.top = ((1 - p.y) / 2 * innerHeight + 4) + "px"; host.appendChild(d); });
  }
  function bar() {
    var b = document.getElementById("bar"), link = function (label, k, v) { var q = Object.assign({}, Q); q[k] = v; var a = document.createElement("a"); a.textContent = label; a.href = "?" + Object.keys(q).map(function (x) { return x + "=" + encodeURIComponent(q[x]); }).join("&"); if ((Q[k] || { set: "props", preset: "golden", lod: "0", q: "high" }[k]) === String(v)) a.className = "on"; b.appendChild(a); };
    ["props", "heads", "compare"].forEach(function (s) { link(s, "set", s); });
    ["golden", "aurora", "morning", "midday", "twilight", "indoors"].forEach(function (p) { link(p, "preset", p); });
    [0, 1, 2].forEach(function (l) { link("lod " + l, "lod", l); });
    link("high", "q", "high"); link("low", "q", "low");
  }

  SDV.ready = SDKit.load("../../assets/kit/").then(function () { return (sets[SET] || sets.props)(); }).then(function () {
    var P = SDKit.setPreset(PRESET, lamps.slice(0, SDKit.palette.max_lamps));
    skyMat.uniforms.top.value.copy(hexv(P.sky[0])); skyMat.uniforms.mid.value.copy(hexv(P.sky[1])); skyMat.uniforms.low.value.copy(hexv(P.sky[2]));
    skyMat.uniforms.night.value = PRESET === "aurora" ? 1 : 0; skyMat.uniforms.a1.value.copy(hexv(SDKit.palette.roles.aurora_green)); skyMat.uniforms.a2.value.copy(hexv(SDKit.palette.roles.aurora_violet));
    addGlowSprites(); camera.updateProjectionMatrix(); bar();
    var t0 = performance.now();
    (function loop() { draw((performance.now() - t0) / 1000); if (!SDV.last) hud(SDV.stats()); requestAnimationFrame(loop); })();
    draw(0); layoutTags(); SDV.ok = true; return SDV;
  }).catch(function (e) { document.getElementById("hud").textContent = "viewer error: " + e.message; SDV.error = String(e && e.stack || e); console.error(e); throw e; });
  addEventListener("resize", function () { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); layoutTags(); });
  window.SDV = SDV;
})();
