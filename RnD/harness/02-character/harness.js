/* Audit harness (read-only): builds Kids in a private scene and draws contact sheets on a DOM canvas overlay. */
window.H = (function () {
  const E = SD.E, K = SD.Kid, R = E.renderer, T = THREE;
  let scene, cam, cv, g, rts = {}, kids = {}, pets = [];
  const BASE = { type: "girl", grade: 3, skin: 3, hair: 1, eyes: 0, hairStyle: "short", eyeStyle: "round", brows: "soft", mouth: "smile", nose: "button", faceItem: "none",
    shirt: 6, jacket: 0, pants: 0, boots: 0, jacketStyle: "puffer", mittens: 5, hat: "none", scarf: "none", backpack: "none", suit: "none" };
  function init() {
    if (scene) return;
    scene = new T.Scene(); let n = 0;
    E.scene.traverse((o) => { if (o.isLight) { const l = o.clone(); l.position.copy(o.position); scene.add(l); if (l.target) scene.add(l.target); n++; } });
    if (!n) { scene.add(new T.HemisphereLight(0xffffff, 0x8899bb, 0.9)); const d = new T.DirectionalLight(0xffffff, 0.8); d.position.set(3, 6, 5); scene.add(d); }
    cam = new T.PerspectiveCamera(26, 1, 0.1, 80);
    cv = document.createElement("canvas"); cv.width = innerWidth; cv.height = innerHeight;
    cv.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;background:#fff"; document.body.appendChild(cv); g = cv.getContext("2d");
    return n;
  }
  function getKid(lod) { init(); lod = lod || 0; if (!kids[lod]) kids[lod] = new K.Kid(BASE, { parent: scene, shadow: false, lod }); return kids[lod]; }
  function getRT(w, h) { const k = w + "x" + h; if (!rts[k]) rts[k] = { rt: new T.WebGLRenderTarget(w, h), buf: new Uint8Array(w * h * 4), raw: Object.assign(document.createElement("canvas"), { width: w, height: h }) }; return rts[k]; }
  /* view: {frame:"head"|"top"|"body"|"wide", turn, tilt, y, d, ox} */
  function aim(k, v, aspect) {
    const hs = k._hs || 1; let fy, fd;
    if (v.frame === "head") { fy = k._headY + 0.13 * hs; fd = 2.75 * hs; }
    else if (v.frame === "face") { fy = k._headY + 0.02 * hs; fd = 1.75 * hs; }
    else if (v.frame === "top") { fy = k._headY - 0.30; fd = 4.6; }
    else if (v.frame === "wide") { fy = 1.25; fd = 10.5; }
    else if (v.frame === "fit") { fy = (k._headY + 0.4) / 2; fd = (k._headY + 0.75) / 0.44; }
    else { fy = 1.42; fd = 7.6; }
    if (v.y != null) fy = v.y; if (v.d != null) fd = v.d * (v.frame === 'head' ? hs : 1); if (v.yo != null) fy = k._headY + v.yo * hs;
    const tilt = v.tilt != null ? v.tilt : 0.07, p = k.root.position;
    cam.aspect = aspect; cam.updateProjectionMatrix();
    cam.position.set(p.x + (v.ox || 0), fy + fd * tilt, p.z + fd); cam.lookAt(p.x + (v.ox || 0), fy, p.z);
  }
  function render(w, h, sc, cm, bg) {
    const o = getRT(w, h), oldT = R.getRenderTarget(), oldA = R.getClearAlpha(), col = new T.Color(); R.getClearColor(col);
    R.setRenderTarget(o.rt); R.setClearColor(bg == null ? 0xdfe6ee : bg, 1); R.clear(); R.info.reset(); R.render(sc || scene, cm || cam);
    const info = { calls: R.info.render.calls, tris: R.info.render.triangles };
    R.readRenderTargetPixels(o.rt, 0, 0, w, h, o.buf);
    R.setRenderTarget(oldT); R.setClearColor(col, oldA);
    return Object.assign(o, info);
  }
  function blit(o, w, h, x, y, cw, ch) {
    const rg = o.raw.getContext("2d"), img = rg.createImageData(w, h), row = w * 4;
    for (let j = 0; j < h; j++) img.data.set(o.buf.subarray((h - 1 - j) * row, (h - j) * row), j * row);
    rg.putImageData(img, 0, 0); g.imageSmoothingQuality = "high"; g.drawImage(o.raw, 0, 0, w, h, x, y, cw, ch);
  }
  function label(t, x, y, cw, small) {
    g.font = (small ? "9px" : "11px") + " sans-serif"; g.textBaseline = "top";
    const w = Math.min(cw - 2, g.measureText(t).width + 4); g.fillStyle = "rgba(255,255,255,0.78)"; g.fillRect(x + 1, y + 1, w, small ? 10 : 12);
    g.fillStyle = "#101828"; g.fillText(t, x + 3, y + 1, cw - 4);
  }
  /* Apply a cell spec to the kid and pose it. c: {look, turn, act:[type,phase], ride, walk, held, t, head:[x,y,z], shiver, lod, pose(k)} */
  function setup(c) {
    const k = getKid(c.lod);
    if ((k.ride || null) !== (c.ride || null) || c.paint) k.setRide(c.ride || null, c.paint ? { paint: c.paint } : undefined);
    k.setLook(Object.assign({}, BASE, c.look || {}));
    k.blink = false; k.blinkT = 99; k.expr = null; k.joy = false; k.act = null; k.held = null; k.goal = null; k.walk = 0; k.shivering = !!c.shiver; k.poseHook = null;
    k.airY = 0; k.landSquash = 0; k.t = c.t != null ? c.t : 0; k.holdK = 0;
    k.place(0, 0, c.turn || 0);
    if (c.walk) { k.walk = 1; k.goal = { x: Math.sin(c.turn || 0) * 99, z: Math.cos(c.turn || 0) * 99, r() {} };
      for (let i = 0; i < (c.walkFrames || 50); i++) k.update(1 / 60); k.goal = null; const ww = k.walk; k.update(0); k.walk = ww; }
    if (c.held) { k.held = c.held; k.holdK = 1; }
    if (c.act) k.act = { type: c.act[0], p: c.act[1] };
    if (!c.walk) k.update(0);
    else { /* keep walk blend: update(0) decays nothing at dt=0 */ k.goal = { x: k.root.position.x + Math.sin(c.turn || 0) * 99, z: k.root.position.z + Math.cos(c.turn || 0) * 99, r() {} }; k.update(0); k.goal = null; }
    if (c.pose) c.pose(k);
    if (!c.keepHead && !c.act && !c.walk) k.head.rotation.set(0, 0, 0);
    if (c.head) k.head.rotation.set(c.head[0], c.head[1], c.head[2]);
    k.redrawFace();
    return k;
  }
  /* cells: array of specs (see setup) each with view + label. grid: {cols, rows, cw, ch, x0, y0, ss} */
  function sheet(cells, grid) {
    init(); grid = grid || {};
    const cols = grid.cols || 12, cw = grid.cw || Math.floor(cv.width / cols), rows = grid.rows || Math.ceil(cells.length / cols), ch = grid.ch || Math.floor(cv.height / rows), ss = grid.ss || 2;
    if (!grid.keep) { g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); }
    const stats = [];
    cells.forEach((c, i) => {
      if (!c) return;
      const x = (grid.x0 || 0) + (i % cols) * cw, y = (grid.y0 || 0) + Math.floor(i / cols) * ch;
      only(c.lod || 0); const k = setup(c); let pet = null;
      if (c.pet) { pet = new SD.Pets.Pet(c.pet, { parent: scene, shadow: false, allowChirp: false }); pet.place(c.petX != null ? c.petX : 0.9, c.petZ != null ? c.petZ : 0.3, c.turn || 0); if (pet.update) pet.update(0); }
      aim(k, c.view || {}, cw / ch);
      const o = render(cw * ss, ch * ss, null, null, c.bg);
      blit(o, cw * ss, ch * ss, x, y, cw, ch);
      g.strokeStyle = "#b8c2d0"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      if (c.label) label(c.label, x, y, cw, grid.small);
      stats.push([o.calls, o.tris]);
      if (pet) { pet.root.parent && pet.root.parent.remove(pet.root); if (pet.dispose) pet.dispose(); }
    });
    return stats;
  }
  /* ---- overlap metric: how much of the hat is hidden by hair (and vice versa), per view ---- */
  const mRed = new T.MeshBasicMaterial({ color: 0xff0000 }), mGrn = new T.MeshBasicMaterial({ color: 0x00ff00 }), mBlu = new T.MeshBasicMaterial({ color: 0x0000ff });
  function count(o, n) { let r = 0, gg = 0; const b = o.buf; for (let i = 0; i < n * 4; i += 4) { if (b[i] > 200 && b[i + 1] < 60) r++; else if (b[i + 1] > 200 && b[i] < 60) gg++; } return [r, gg]; }
  function clip(look, views) {
    init(); only(0); const k = setup({ look }), S = 96;
    const hair = [k.hairM, k.tailM], hat = [k.hatM, k.pomM, k.specHeadM], skin = [k.headM, k.faceM];
    const all = []; k.root.traverse((o) => { if (o.isMesh) all.push([o, o.material, o.visible]); });
    all.forEach(([o]) => { o.visible = false; });
    const vis0 = new Map(all.map((a) => [a[0], a[2]]));
    hair.forEach((m) => { m.material = mRed; }); hat.forEach((m) => { m.material = mGrn; }); skin.forEach((m) => { m.material = mBlu; });
    const show = (list, on) => list.forEach((m) => { m.visible = on && vis0.get(m); });
    const out = [];
    (views || [0, 1.57, 3.14, 0.7]).forEach((turn, vi) => {
      k.root.rotation.y = turn; aim(k, { frame: "head", tilt: vi === 3 ? 0.9 : 0.07 }, 1);
      show(skin, true); show(hat, true); show(hair, false); const a = count(render(S, S, null, null, 0), S * S);
      show(hair, true); const b = count(render(S, S, null, null, 0), S * S);
      show(hat, false); const c = count(render(S, S, null, null, 0), S * S);
      out.push([a[1], b[1], c[0], b[0]]);   // hat alone, hat with hair, hair alone, hair with hat
    });
    all.forEach(([o, m, v]) => { o.material = m; o.visible = v; });
    return out;
  }
  function tris(look, lod, ride) {
    init(); const k = setup({ look, lod, ride }); aim(k, { frame: "body" }, 1);
    Object.keys(kids).forEach((l) => { kids[l].root.visible = (+l === (lod || 0)); });
    const o = render(64, 64); Object.keys(kids).forEach((l) => { kids[l].root.visible = true; });
    let verts = 0, meshes = 0; k.root.traverse((m) => { if (m.isMesh && m.visible && m.geometry && m.geometry.attributes.position) { meshes++; verts += m.geometry.attributes.position.count; } });
    return { calls: o.calls, tris: o.tris, meshes, verts };
  }
  function only(lod) { Object.keys(kids).forEach((l) => { kids[l].root.visible = (+l === (lod || 0)); }); }
  return { init, sheet, clip, tris, setup, getKid, aim, render, blit, label, only, BASE, get scene() { return scene; }, get cam() { return cam; }, get cv() { return cv; }, get g() { return g; } };
})();
;H.inset = function (specs, kid) {
  H.init(); var T = THREE, R = SD.E.renderer, k = kid || SD.App.kid, cv = H.cv, g = H.g, cam = H.cam;
  cv.style.background = "transparent"; g.clearRect(0, 0, cv.width, cv.height);
  var P = new T.Vector3(); k.root.getWorldPosition(P); var q = new T.Quaternion(); k.root.getWorldQuaternion(q);
  var f = new T.Euler().setFromQuaternion(q, "YXZ").y, out = [];
  specs.forEach(function (s) {
    var d = s.d || 5, y = s.y != null ? s.y : (k._headY || 1.5) * 0.55, a = f + (s.az || 0);
    cam.aspect = s.w / s.h; cam.updateProjectionMatrix();
    cam.position.set(P.x + Math.sin(a) * d, P.y + y + d * (s.tilt != null ? s.tilt : 0.12), P.z + Math.cos(a) * d); cam.lookAt(P.x, P.y + y, P.z);
    var o = H.render(s.w * 2, s.h * 2, SD.E.scene, cam, 0x9fb4cc); H.blit(o, s.w * 2, s.h * 2, s.x, s.y0, s.w, s.h);
    g.strokeStyle = "#fff"; g.lineWidth = 3; g.strokeRect(s.x, s.y0, s.w, s.h); if (s.label) H.label(s.label, s.x, s.y0, s.w);
    out.push([o.calls, o.tris]);
  });
  return out;
};
H.hide = function () { if (H.cv) H.cv.style.display = "none"; }; H.show = function () { if (H.cv) H.cv.style.display = "block"; };
H.screenH = function (kid) { var k = kid || SD.App.kid, T = THREE, a = new T.Vector3(), b = new T.Vector3(); k.root.getWorldPosition(a); b.copy(a); b.y += (k._headY || 1.5) + 0.3 * (k._hs || 1); a.project(SD.E.camera); b.project(SD.E.camera); return Math.round(Math.abs(a.y - b.y) * innerHeight / 2); };
