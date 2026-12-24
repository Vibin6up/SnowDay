/* viewer.js: a standalone page that shows kit assets in the game's own three.js r128, by day and by northern-lights
   night, and reports what they cost: draw calls, triangles, texture memory and frame time.
   Open art/viewer/index.html through any static server from the repo root (tools/serve.py or tools/shot.py).
     ?set=props | one | kid | bands | compare | poses | faces | hairs | row | crowd       &preset=golden | aurora | morning | midday | twilight | indoors
     &lod=0|1|2   detail level for everything  &id=prop_lantern (set=one)   &q=low  the low quality level (weak Chromebooks)
     &n=40        stress: that many copies of the prop row (set=props) or that many kids (set=crowd)
     &spin=1 slow turntable   &hud=0 hide the panels
   The kid sets: &band=k1|g23|g45  &tone=0..7  &pose=stand|walk_a|... (art/viewer/poses.json)  &face=happy|...  &turn=radians
     &hair=hair_puffs  &hat=hat_wool  &ears=ear_phones  &px=height on screen in pixels (of the head for compare, faces,
     hairs, row and crowd; of the tallest kid for bands)  &view=front|side|34  &today=0 (bands: leave today's kid out)  &sil=1 silhouettes
     &heads=0.9,1,1.1 (bands: a trial head size per band; the kit has ONE head size, this is the picture that decided it)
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

  /* ---- the kid ---- */
  var kids = [], POSES = null, STYLES = ["hair_crop", "hair_sweep", "hair_waves", "hair_curls", "hair_puffs", "hair_braids"];
  var R = function (n) { return SDKit.palette.roles[n]; };
  /* ten outfits from palette roles: coat, trim, trousers, boots, mittens, hat, hat cuff, scarf */
  var OUTFITS = [["barn_red", "gold", "#3B5B9A", "timber", "gold", "teal", "cream", "plum"], ["teal", "cream", "#2F4476", "timber_dark", "rose", "gold", "cream", "carrot"],
    ["plum", "gold", "#34446E", "timber", "teal", "rose", "cream", "gold"], ["sky_blue", "cream", "#4B5A80", "timber_dark", "carrot", "barn_red", "cream", "leaf"],
    ["gold", "plum", "#3B5B9A", "timber", "plum", "sky_blue", "cream", "teal"], ["leaf", "cream", "#2F4476", "timber_dark", "gold", "plum", "gold", "rose"],
    ["rose", "cream", "#34446E", "timber", "sky_blue", "leaf", "cream", "gold"], ["carrot", "cream", "#3B5B9A", "timber_dark", "teal", "sky_blue", "gold", "plum"],
    ["#3FA7A0", "gold", "#4B5A80", "timber", "barn_red", "gold", "cream", "sky_blue"], ["#8E5BD0", "rose", "#2F4476", "timber_dark", "cream", "teal", "cream", "barn_red"]];
  var HC = function (i) { return SDKit.palette.hair_colours[i].hair; };
  var col = function (c) { return c.charAt(0) === "#" ? c : R(c); };
  function outfit(i) { var o = OUTFITS[((i % 10) + 10) % 10]; return { main: col(o[0]), trim: col(o[1]), legs: col(o[2]), boot: col(o[3]), mitten: col(o[4]), hat: col(o[5]), hat2: col(o[6]), accent: col(o[7]) }; }
  /* kid number i of a varied class: every band, every skin tone, every hair style, some hats and headphones */
  function classmate(i) {
    var P = SDKit.palette, A = SDKit.manifest.assets, tone = [3, 6, 1, 5, 0, 7, 2, 4][i % 8], hairCol = HC([1, 0, 2, 0, 4, 1, 5, 3, 0, 2][i % 10]);
    var o = { band: ["g23", "k1", "g45"][i % 3], tone: tone, hairCol: hairCol, eyeCol: P.eye_colours[(i * 5) % 6], outfit: i, hair: STYLES[(i * 5 + 4) % 6] };
    if (i % 4 === 1 && A.hat_wool) o.hat = "hat_wool"; if (i % 7 === 3 && A.ear_phones) o.ears = "ear_phones";
    return o;
  }
  function loadPoses() { return POSES ? Promise.resolve(POSES) : fetch("poses.json").then(function (r) { return r.json(); }).then(function (j) { POSES = j.poses; return POSES; }); }
  function pieceGeo(geo, colour, fam) { return new T.Mesh(clayGeo(geo, colour, fam || 0), SDKit.material()); }
  /* Simple things to hold and sit on, made here: they only show that the hands, seat and feet sockets work. */
  function addProps(k, pose) {
    k.updateMatrixWorld(true);
    var S = k.userData.sockets, inv = new T.Matrix4().copy(k.matrixWorld).invert(), loc = function (o) { return o.getWorldPosition(new T.Vector3()).applyMatrix4(inv); };
    (pose.props || []).forEach(function (pr) {
      var hand = S[pr.hand === "L" ? "handL" : "handR"], m;
      if (pr.kind === "snowball") { m = pieceGeo(new T.SphereGeometry(0.062, 10, 7), R("snow_lit"), 1); m.position.set(0.012, 0, 0.030); hand.add(m); }
      if (pr.kind === "rod") { m = pieceGeo(new T.CylinderGeometry(0.007, 0.016, 1.5, 6), R("timber_light")); m.position.set(0, 0.52, 0.022); hand.add(m); }
      if (pr.kind === "stool" || pr.kind === "sled") {
        var seat = loc(S.seat), h = Math.max(0.05, seat.y - 0.012);
        if (pr.kind === "stool") { m = pieceGeo(new T.CylinderGeometry(0.19, 0.17, h, 12), R("timber_light")); m.position.set(seat.x, h / 2, seat.z); k.add(m); }
        else {
          m = pieceGeo(new T.BoxGeometry(0.46, 0.035, 0.84), R("barn_red")); m.position.set(0, h - 0.018, seat.z + 0.10); k.add(m);
          [-0.19, 0.19].forEach(function (x) { var r = pieceGeo(new T.BoxGeometry(0.035, Math.max(0.02, h - 0.035), 0.90), R("timber")); r.position.set(x, (h - 0.035) / 2, seat.z + 0.10); k.add(r); });
          k.userData.sledFront = new T.Vector3(0, h, seat.z + 0.52);
        }
      }
      if (pr.kind === "rope" && k.userData.sledFront) ["handL", "handR"].forEach(function (hn) {
        var a = loc(S[hn]), b = k.userData.sledFront.clone().setX(a.x > 0 ? 0.16 : -0.16), d = b.clone().sub(a), r = pieceGeo(new T.CylinderGeometry(0.008, 0.008, d.length(), 5), R("cream"), 2);
        r.position.copy(a).addScaledVector(d, 0.5); r.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()); k.add(r);
      });
      if (pr.kind === "skates") ["footL", "footR"].forEach(function (fn) { m = pieceGeo(new T.BoxGeometry(0.014, 0.045, 0.30), R("tin"), 3); m.position.set(0, -0.022, 0.0); S[fn].add(m); });
    });
  }
  /* One dressed, posed kid. o = { band, tone, hairCol, eyeCol, outfit, hair, hat, ears, pose, face, gaze, at, ry, scale, lod, head, bare } */
  function kidAt(o) {
    var P = SDKit.palette, pal = Object.assign({ skin: SKIN[o.tone != null ? o.tone : 3], hair: o.hairCol || HC(1), eye: o.eyeCol || P.eye_colours[0] }, outfit(o.outfit || 0), o.palette || {});
    var wear = Object.assign({ hair: o.hair === undefined ? "hair_sweep" : o.hair, head_top: o.hat, ears: o.ears }, o.wear || {});
    if (o.bare) { wear.torso = wear.legs = wear.feet = wear.hands = wear.neck = null; }
    if (wear.hair && !SDKit.manifest.assets[wear.hair + ".open"]) wear.hair = null;
    return loadPoses().then(function () { return SDKit.kid({ band: o.band || "g23", lod: o.lod != null ? o.lod : LOD, palette: pal, wear: wear, face: o.variety, head: SDKit.manifest.assets.kid_head ? o.head : null }); }).then(function (k) {
      var pose = POSES[o.pose || "stand"] || POSES.stand, g = o.gaze || pose.gaze;
      SDKit.poseKid(k, pose); SDKit.setFace(k, o.face || pose.face || "neutral"); if (g && (g[0] || g[1])) SDKit.setGaze(k, g[0], g[1]);
      if (o.blink) SDKit.setFace(k, o.face || "neutral", { x_blinkL: 1, x_blinkR: 1 });
      if (o.at) k.position.set(o.at[0], o.at[1], o.at[2]);
      k.rotation.y = (o.ry || 0) + (o.poseTurn ? pose.turn || 0 : 0); if (o.scale) k.scale.setScalar(o.scale);
      scene.add(k); kids.push(k); if (o.props !== false) addProps(k, pose); k.updateMatrixWorld(true);
      return k;
    });
  }
  /* Aim the camera so that `units` of height at `mid` take `px` pixels (a long lens: nearly a flat design sheet). */
  function frame(x, mid, units, px, fov, wide) {
    fov = fov || 12; var vis = Math.max(units * innerHeight / px, (wide || 0) * innerHeight / innerWidth), D = vis / (2 * Math.tan(fov * Math.PI / 360));
    look.set(x, mid, 0); camera.fov = fov; camera.position.set(x, mid + (Q.high ? D * 0.12 : 0), D);
  }
  function plain() { buildWorld([]); ground.visible = false; shadows.visible = false; }
  var HEAD = 0.48, VIEW = { front: 0, side: Math.PI / 2, "34": 0.62, back: Math.PI, "34b": Math.PI - 0.7 };

  /* Today's kid, built by the game's own code (read in place), lit the way the game lights it. */
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); }); }
  var gameCode = null;
  function todaysKid(opt) {
    window.SD = window.SD || {};
    gameCode = gameCode || loadScript("../../js/core/util.js").then(function () { return loadScript("../../js/core/engine.js"); }).then(function () { return loadScript("../../js/core/assets.js"); })
      .then(function () { return loadScript("../../js/core/kid.js"); }).then(function () {
        var night = SDKit.palette.presets[PRESET].lamp_power > 0.9;
        var hemi = new T.HemisphereLight(night ? 0x8f9fe8 : 0xdcebff, night ? 0x4a4f9a : 0x89a3d2, 0.66), sun = new T.DirectionalLight(night ? 0xaeb9f4 : 0xffe4b5, 0.62);
        sun.position.set(-7, 11, 8); scene.add(hemi); scene.add(sun);
      });
    return gameCode.then(function () {
        var L = SD.Kid.normLook(Object.assign({ type: "boy", skin: opt.skin, hair: opt.hair, hairStyle: opt.hairStyle || "short", hat: opt.hat || "none", mouth: opt.mouth || "smile", jacket: 0 }, opt.look || {}));
        var k = new SD.Kid.Kid(L, { grade: opt.grade || 3 });
        scene.add(k.root); k.root.position.set(opt.at[0], opt.at[1], opt.at[2]); if (opt.ry) k.root.rotation.y = opt.ry;
        if (k.solve) k.solve();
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
        jobs.push(kidAt({ band: "g23", tone: 3, hat: "hat_wool", at: [1.15 + x, 0, z], ry: -0.35, pose: "wave", outfit: i, scale: 0.62 })); spots.push([1.15 + x, z, 0.26]);
      }
      tag("Porch lantern", [-1.25, -0.02, 0.15]); tag("Snowman yard decoration", [-0.15, -0.02, -0.25]); tag("A kid in the default winter outfit", [1.15, -0.02, 0]);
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
    kid: function () {
      var band = Q.band || "g23", H = SDKit.manifest.contract.bands[band].height;
      return kidAt({ band: band, tone: +(Q.tone || 3), pose: Q.pose || "stand", face: Q.face, hair: Q.hair, hat: Q.hat, ears: Q.ears, ry: +(Q.turn || 0), poseTurn: !Q.turn, bare: Q.bare, outfit: +(Q.outfit || 0) }).then(function () {
        if (Q.zoom === "head") frame(0, H - 0.26, 0.66, innerHeight * 0.9); else frame(0, H * 0.5, H * 1.12, innerHeight * 0.92, 14);
        buildWorld([[0, 0, 0.3]]);
      });
    },
    bands: function () {
      /* A-14: the three grade bands side by side (and today's kid for the same grades, drawn to the same scale) */
      var C = SDKit.manifest.contract, bands = ["k1", "g23", "g45"], grades = { k1: 1, g23: 3, g45: 5 }, names = { k1: "K-1", g23: "grades 2-3", g45: "grades 4-5" };
      var withToday = Q.today !== "0", ry = VIEW[Q.view || "front"] || 0, gap = withToday ? 2.7 : 1.45, jobs = [], spots = [], tone = +(Q.tone || 3);
      var first = withToday ? todaysKid({ skin: 3, hair: 1, grade: 3, at: [50, 0, 0] }).then(function (k) { var b = headBox(k.root); k.root.visible = false; return (b.max.y - b.min.y) / C.bands.g23.height; }) : Promise.resolve(1);
      return first.then(function (s) {
        bands.forEach(function (b, i) {
          var x = (i - 1) * gap, dx = withToday ? 0.62 : 0;
          if (withToday) jobs.push(todaysKid({ skin: [2, 3, 6][i], hair: 1, grade: grades[b], at: [(x - dx) * 1, 0, 0], ry: ry }).then(function (k) { k.root.scale.multiplyScalar(1 / s); }));
          jobs.push(kidAt({ band: b, tone: Q.tone ? tone : [2, 3, 6][i], hairCol: HC([2, 1, 0][i]), hair: Q.hair || ["hair_waves", "hair_sweep", "hair_puffs"][i], outfit: i, at: [x + dx, 0, 0], ry: ry, pose: Q.pose || "stand", bare: Q.bare }).then(function (k) {
            var hs = Q.heads ? +Q.heads.split(",")[i] : 1; if (k && hs !== 1) k.userData.bones.head.scale.setScalar(hs); return k; }));
          spots.push([x + dx, 0, 0.3]); if (withToday) spots.push([x - dx, 0, 0.3]);
          tag(names[b] + (withToday ? ": today, new" : ""), [x, -0.03, 0]);
        });
        var H = C.bands.g45.height; frame(0, H * 0.5, H * 1.1, +(Q.px || innerHeight * 0.86) * 1.1, 12, 2 * gap + 2 * (withToday ? 0.62 : 0) + 1.3);
        return Promise.all(jobs).then(function () { buildWorld(spots); if (Q.sil) { scene.overrideMaterial = new T.MeshBasicMaterial({ color: 0x2b2440, skinning: true }); shadows.visible = false; ground.visible = false; sky.visible = false; renderer.setClearColor(0xffffff); } });
      });
    },
    compare: function () {
      /* today's kid beside the new kid, whole body, same height on screen. &px = head height in pixels (large 150, closet 170 needs a tall window, town 36) */
      var px = +(Q.px || 150), band = Q.band || "g23", grade = { k1: 1, g23: 3, g45: 5 }[band], C = SDKit.manifest.contract, tone = +(Q.tone || 3);
      return todaysKid({ skin: tone, hair: 1, grade: grade, at: [0, 0, 0] }).then(function (k) {
        var hb = headBox(k.root), H = hb.max.y - hb.min.y, s = C.bands[band].height / H;
        k.root.scale.multiplyScalar(s); k.root.position.x = -0.75;
        return kidAt({ band: band, tone: tone, face: Q.face || "smile", hair: Q.hair, at: [0.75, 0, 0], pose: Q.pose || "stand" }).then(function () {
          var Hn = C.bands[band].height; frame(0, Hn * 0.5, HEAD, px);
          buildWorld([[-0.75, 0, 0.3], [0.75, 0, 0.3]]);
        });
      });
    },
    poses: function () {
      var band = Q.band || "g23", jobs = [], spots = [], H = SDKit.manifest.contract.bands[band].height;
      return loadPoses().then(function () {
        var names = (Q.poses ? Q.poses.split(",") : ["stand", "walk_a", "walk_b", "run", "throw", "sit_sled", "skate", "rod", "wave", "cheer", "think", "sad"]), cols = +(Q.cols || 6), rows = Math.ceil(names.length / cols), dx = 1.55, dz = 0, dy = H * 1.22;
        names.forEach(function (n, i) {
          var cx = (i % cols - (cols - 1) / 2) * dx, cy = (rows - 1 - Math.floor(i / cols)) * dy;
          jobs.push(kidAt({ band: band, tone: +(Q.tone || [3, 6, 1, 5, 0, 7, 2, 4][i % 8]), pose: n, at: [cx, cy, dz], ry: +(Q.turn || 0), poseTurn: !Q.turn, outfit: i, hair: Q.hair || STYLES[i % 6], bare: Q.bare, hairCol: HC([1, 0, 2, 0, 4, 1][i % 6]) }));
          tag(POSES[n].title, [cx, cy - 0.04, 0]);
        });
        frame(0, rows * dy / 2 - 0.1, rows * dy, innerHeight * 0.96, 10, cols * dx + 0.3);
        return Promise.all(jobs).then(plain);
      });
    },
    faces: function () {
      /* the expression sheet: heads only. &px = head height in pixels */
      var band = Q.band || "g23", C = SDKit.manifest.contract, hy = C.bands[band].head_pivot, jobs = [], tone = Q.tone;
      var list = [["neutral"], ["smile"], ["happy", "big smile"], ["laugh"], ["surprised"], ["thinking"], ["sad"], ["determined"], ["worried"], ["neutral", "blink", null, 1],
        ["neutral", "look left", [22, 0]], ["neutral", "look right", [-22, 0]], ["neutral", "look up", [0, 14]], ["neutral", "look down", [0, -14]]];
      if (Q.only) list = list.filter(function (l) { return Q.only.split(",").indexOf(l[1] || l[0]) >= 0; });
      var cols = +(Q.cols || 7); if (Q.row) list = list.slice(+Q.row * cols, +Q.row * cols + cols);     /* whole kids stand behind the heads, so a sheet is shot one row at a time */
      var rows = Math.ceil(list.length / cols), dx = 0.66, dy = 0.74, px = +(Q.px || 230);
      list.forEach(function (l, i) {
        var cx = (i % cols - (cols - 1) / 2) * dx, cy = (rows - 1 - Math.floor(i / cols)) * dy;
        jobs.push(kidAt({ band: band, tone: tone != null ? +tone : [3, 6, 1, 5, 0, 7, 2][i % 7], face: l[0], gaze: l[2], blink: l[3], at: [cx, cy - hy - 0.20, 0], ry: +(Q.turn || 0), outfit: i, hair: Q.hair || STYLES[(i + 1) % 6],
          hairCol: HC([1, 0, 2, 0, 4, 1, 3][i % 7]), eyeCol: SDKit.palette.eye_colours[(i * 5) % 6] }));
        tag(l[1] || l[0], [cx, cy - 0.33, 0]);
      });
      frame(0, (rows - 1) * dy / 2 - 0.03, HEAD, px, 12, cols * dx);
      return Promise.all(jobs).then(plain);
    },
    hairs: function () {
      /* every hair style (columns) on three skin tones (rows), optionally under a hat and / or headphones */
      var band = Q.band || "g23", C = SDKit.manifest.contract, hy = C.bands[band].head_pivot, jobs = [], tones = (Q.tones || "1,3,6").split(","), dx = 0.70, dy = 0.76, px = +(Q.px || 190), ry = VIEW[Q.view || "front"] != null ? VIEW[Q.view || "front"] : 0;
      var cols = [5, 1, 0, 0, 0, 2, 4, 3];
      STYLES.forEach(function (st, si) {
        tones.forEach(function (t, ti) {
          var cx = (si - 2.5) * dx, cy = (tones.length - 1 - ti) * dy;
          jobs.push(kidAt({ band: Q.bands ? ["k1", "g23", "g45"][ti % 3] : band, tone: +t, hair: st, hat: Q.hat, ears: Q.ears, at: [cx, cy - (Q.bands ? C.bands[["k1", "g23", "g45"][ti % 3]].head_pivot : hy) - 0.20, 0], ry: ry + +(Q.turn || 0), face: "smile", outfit: si + ti * 3,
            hairCol: HC([1, 2, 4, 0, 0, 0, 5, 3][(si + (+t > 4 ? 3 : 0) + ti) % 8]) }));
        });
        tag(st.replace("hair_", ""), [(si - 2.5) * dx, -0.33, 0]);
      });
      frame(0, (tones.length - 1) * dy / 2 - 0.03, HEAD, px, 12, 6 * dx);
      return Promise.all(jobs).then(plain);
    },
    row: function () {
      /* ten classmates in a row at town size. &px = head height in pixels */
      var n = +(Q.n || 10), jobs = [], spots = [], px = +(Q.px || 36), dx = 1.05;
      for (var i = 0; i < n; i++) { var x = (i - (n - 1) / 2) * dx; jobs.push(kidAt(Object.assign(classmate(i), { at: [x, 0, 0], pose: Q.pose || ["stand", "wave", "stand", "think", "stand", "cheer", "stand", "walk_b", "stand", "sad"][i % 10], face: i % 2 ? "smile" : "happy", props: false }))); spots.push([x, 0, 0.3]); }
      frame(0, 0.95, HEAD, px, 14); camera.position.y += camera.position.z * 0.16;
      return Promise.all(jobs).then(function () { buildWorld(spots); });
    },
    crowd: function () {
      /* a whole class on screen at town size: the heaviest view the game may ask for (30 classmates) */
      var n = +(Q.n || 30), jobs = [], spots = [], px = +(Q.px || 36), per = 10, dx = 1.15, poses = ["stand", "walk_a", "wave", "run", "stand", "walk_b", "cheer", "think", "throw", "skate"];
      for (var i = 0; i < n; i++) { var x = (i % per - (per - 1) / 2) * dx + (Math.floor(i / per) % 2) * 0.5, z = -Math.floor(i / per) * 2.3;
        jobs.push(kidAt(Object.assign(classmate(i), { at: [x, 0, z], pose: Q.pose || poses[(i * 3) % 10], poseTurn: true, props: false }))); spots.push([x, z, 0.3]); }
      frame(0, 0.6, HEAD, px, 14); camera.position.y += camera.position.z * 0.22; look.z = -2.3 * (Math.ceil(n / per) - 1) / 2;
      return Promise.all(jobs).then(function () { buildWorld(spots); });
    }
  };

  var SDV = { renderer: renderer, scene: scene, camera: camera, kit: kitObjects, kids: kids };
  SDV.stats = function () {
    var i = renderer.info, kt = 0, kb = 0, seen = {};
    kitObjects.forEach(function (o) { var a = o.userData.asset, L = a.lods[Math.min(o.userData.lod, a.lods.length - 1)]; kt += L.tris; if (!seen[a.id + o.userData.lod]) { seen[a.id + o.userData.lod] = 1; kb += L.bytes; } });
    var kd = 0; kids.forEach(function (k) { kt += k.userData.tris; kd += k.userData.meshes.length; k.userData.meshes.forEach(function (m) { if (!seen[m.geometry.uuid]) { seen[m.geometry.uuid] = 1; kb += m.geometry.userData.bytes; } }); });
    var texBytes = (LOW ? 0 : SDKit.shared.grain.value.userData.bytes) + extraTex;                     // low never samples the grain, so it is never uploaded
    var ktm = 0, kdm = 0, kov = -1e9; kids.forEach(function (k) { ktm = Math.max(ktm, k.userData.tris); kdm = Math.max(kdm, k.userData.meshes.length); kov = Math.max(kov, k.userData.tris - k.userData.budget); });
    return { preset: PRESET, set: SET, lod: LOD, quality: SDKit.quality, draws: i.render.calls, triangles: i.render.triangles, kit_draws: kitObjects.length + kd, kids: kids.length, kid_draws: kd, kit_triangles: kt, kit_vertex_bytes: kb,
      kid_tris_max: ktm, kid_draws_max: kdm, kid_over_budget: kids.length ? kov : 0, kid_bones: kids.length ? Object.keys(kids[0].userData.bones).length : 0,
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
    ["props", "kid", "bands", "compare", "poses", "faces", "hairs", "row", "crowd"].forEach(function (s) { link(s, "set", s); });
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
