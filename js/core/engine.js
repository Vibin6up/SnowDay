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

  /* Quality: "auto" starts at pixel ratio 1 and steps down if frames are slow. "low" is for the slowest Chromebooks. */
  const Q = { auto: { pr: 1, snow: 450 }, low: { pr: 0.7, snow: 180 }, high: { pr: 1.5, snow: 650 } };
  let pr = 1;
  E.applyQuality = function (name) {
    const q = Q[name] || Q.auto;
    pr = Math.min(window.devicePixelRatio || 1, q.pr);
    renderer.setPixelRatio(pr); resize();
    snow.geometry.setDrawRange(0, q.snow);
  };
  function resize() { renderer.setSize(window.innerWidth, window.innerHeight); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); }
  window.addEventListener("resize", resize);

  /* ---------- Sky, fog, light ---------- */
  E.SKY_TOP = 0x5fa9e6; E.SKY_LOW = 0xe6f4ff;
  const skyGeo = new THREE.SphereGeometry(300, 24, 12), cols = [], top = new THREE.Color(E.SKY_TOP), low = new THREE.Color(E.SKY_LOW), c = new THREE.Color();
  for (let i = 0; i < skyGeo.attributes.position.count; i++) { const y = skyGeo.attributes.position.getY(i) / 300; c.copy(low).lerp(top, U.clamp(y * 1.6, 0, 1)); cols.push(c.r, c.g, c.b); }
  skyGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);
  scene.fog = new THREE.Fog(E.SKY_LOW, 35, 110);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xaec6e2, 0.85));
  const sun = new THREE.DirectionalLight(0xfff1dc, 0.55); sun.position.set(6, 12, 8); scene.add(sun);

  /* ---------- Materials (cached: share them, never dispose them) ---------- */
  const cache = {};
  /** Matte lit material. Cheapest lit material that still looks soft. */
  E.mat = function (color, opts) {
    const k = "l" + color + (opts ? JSON.stringify(opts) : "");
    if (!cache[k]) { cache[k] = new THREE.MeshLambertMaterial(Object.assign({ color }, opts || {})); cache[k].userData.shared = true; }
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
  E.canvasTex = function (w, h, draw) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); const t = new THREE.CanvasTexture(cv); t.sdCanvas = cv; return t; };
  /** Soft dark circle under characters and objects (no real shadows: too slow on Chromebooks). */
  E.blobShadow = function (r) {
    const m = new THREE.Mesh(E.geo("blob", () => new THREE.CircleGeometry(1, 20)), E.basic(0x5b7aa8, { transparent: true, opacity: 0.28, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.scale.setScalar(r || 0.6); return m;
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
  E.clearWorld = function () { E.dispose(E.world); E.world = new THREE.Group(); scene.add(E.world); };

  /* ---------- Falling snow ---------- */
  const SNOW_MAX = 650, sp = new Float32Array(SNOW_MAX * 3), speed = new Float32Array(SNOW_MAX);
  for (let i = 0; i < SNOW_MAX; i++) { sp[i * 3] = U.rand(-30, 30); sp[i * 3 + 1] = U.rand(0, 20); sp[i * 3 + 2] = U.rand(-30, 20); speed[i] = U.rand(0.6, 1.4); }
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const flake = E.canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(255,255,255,.8)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.22, map: flake, transparent: true, depthWrite: false }));
  snow.frustumCulled = false; scene.add(snow);
  E.snow = snow;
  /** Center the snowfall box (call when a game's play area is somewhere else). */
  E.snowAt = function (x, z) { snow.position.set(x, 0, z); };
  function updateSnow(dt, t) {
    if (!snow.visible) return;
    const n = snowGeo.drawRange.count === Infinity ? SNOW_MAX : snowGeo.drawRange.count;
    for (let i = 0; i < n; i++) {
      let y = sp[i * 3 + 1] - speed[i] * dt * 1.4;
      sp[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.25;
      if (y < 0) y += 20;
      sp[i * 3 + 1] = y;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }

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

  /** World position -> screen pixels (for floating labels). */
  E.toScreen = function (v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight }; };

  /* ---------- Main loop ---------- */
  let last = performance.now(), slowSum = 0, slowN = 0;
  E.fps = 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;
    // auto quality: if frames stay slow, render fewer pixels
    slowSum += raw; slowN++;
    if (slowSum > 2) {
      E.fps = slowN / slowSum;
      if (E.fps < 26 && pr > 0.6 && (!SD.save || SD.save.settings.quality === "auto")) { pr = Math.max(0.6, pr - 0.15); renderer.setPixelRatio(pr); resize(); }
      slowSum = 0; slowN = 0;
    }
    if (!E.paused) {
      E.time += dt;
      for (let i = waits.length - 1; i >= 0; i--) if (waits[i].t <= E.time) waits.splice(i, 1)[0].r();
    }
    for (let i = updaters.length - 1; i >= 0; i--) if (updaters[i](E.paused ? 0 : dt, E.time) === "done") updaters.splice(i, 1);
    updateSnow(dt, now / 1000);
    updateCam(dt);
    renderer.render(scene, camera);
  }
  E.start = function () { E.applyQuality((SD.save && SD.save.settings.quality) || "auto"); requestAnimationFrame(frame); };
})(window.SD);
