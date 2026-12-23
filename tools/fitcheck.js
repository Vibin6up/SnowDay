/* Page side of tools/test_fit.py: puts kids in a private scene, draws contact sheets and measures how worn things fit.
   Everything is read from the live catalogue (SD.Kid.LOOK), so a new hair style or hat is covered without a change here. */
window.FIT = (function () {
  const E = SD.E, K = SD.Kid, R = E.renderer, T = THREE, L = K.LOOK, ids = (l) => l.map((x) => x[0]);
  const HAIR = ids(L.hairStyles), HATS = ids(L.hats).filter((h) => h !== "none"), FACE = ids(L.faceItems).filter((f) => f !== "none");
  const DARK = { afro: 1, puffs: 1, locs: 1, cornrows: 1, fade: 1, curls: 1 };
  const BASE = { type: "girl", grade: 3, skin: 2, hair: 2, eyes: 0, hairStyle: "short", eyeStyle: "round", brows: "soft", mouth: "smile", nose: "button", faceItem: "none",
    shirt: 6, jacket: 0, pants: 0, boots: 0, jacketStyle: "puffer", mittens: 5, hat: "none", scarf: "none", backpack: "none", suit: "none" };
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 0.1, 80), kids = {}, rts = {};
  scene.add(new T.HemisphereLight(0xffffff, 0x8899bb, 0.85)); { const d = new T.DirectionalLight(0xffffff, 0.75); d.position.set(3, 6, 5); scene.add(d); const b = d.clone(); b.intensity = 0.35; b.position.set(-3, 5, -6); scene.add(b); }
  const lookOf = (o) => Object.assign({}, BASE, DARK[o.hairStyle] ? { hair: 0, skin: 5 } : {}, o);
  function kid(lod) { lod = lod || 0; if (!kids[lod]) kids[lod] = new K.Kid(BASE, { parent: scene, shadow: false, lod }); Object.keys(kids).forEach((l) => { kids[l].root.visible = +l === lod; }); return kids[lod]; }
  function rt(w, h) { const k = w + "x" + h; return rts[k] || (rts[k] = { rt: new T.WebGLRenderTarget(w, h), buf: new Uint8Array(w * h * 4) }); }
  function render(w, h, bg) {
    const o = rt(w, h), oldT = R.getRenderTarget(), oldA = R.getClearAlpha(), col = new T.Color(); R.getClearColor(col);
    R.setRenderTarget(o.rt); R.setClearColor(bg == null ? 0xdfe6ee : bg, 1); R.clear();
    R.info.reset();   // three.js moves the arm and leg bones once per counted frame: without this, a second picture in one frame shows the old pose
    R.render(scene, cam); R.readRenderTargetPixels(o.rt, 0, 0, w, h, o.buf); R.setRenderTarget(oldT); R.setClearColor(col, oldA); return o.buf;
  }
  /* c: { look, turn, act:[name,phase], walk:speed, ride, held, pet, hook(k), lod, view:"head"|"face"|"body"|"ride", tilt, label } */
  function setup(c) {
    const k = kid(c.lod);
    k.poseHook = null; k.act = null; k.held = c.held || null; k.goal = null; k.walk = 0; k.t = c.t || 0; k.holdK = c.held ? 1 : 0; k.airY = 0; k.landSquash = 0;
    if ((k.ride || null) !== (c.ride || null)) k.setRide(c.ride || null);
    const look = lookOf(c.look || {}); k.setLook(look); if (k.setGrade) k.setGrade(look.grade);
    k.blink = false; k.blinkT = 99; k.expr = null; k.joy = false; k.place(0, 0, c.turn || 0);
    if (c.walk) {
      const sp = k.speed; k.speed = c.walk; k.goal = { x: Math.sin(c.turn || 0) * 999, z: Math.cos(c.turn || 0) * 999, r() {} };
      for (let i = 0; i < 40 + (c.frame || 0); i++) k.update(1 / 60);
      k.goal = null; k.speed = sp;
    } else {
      if (c.act) k.act = { type: c.act[0], p: c.act[1] };
      k.update(0); if (!c.act && !c.ride && !c.held) k.head.rotation.set(0, 0, 0);
    }
    k.redrawFace(); return k;
  }
  function aim(k, c, asp) {
    const hs = k._hs || 1, v = c.view || "head", p = k.root.position; let y, d;
    if (v === "head") { y = k._headY + 0.10 * hs; d = 2.45 * hs; } else if (v === "face") { y = k._headY + 0.02 * hs; d = 1.8 * hs; }
    else if (v === "ride") { y = 1.0; d = 6.6; } else { y = (k._headY + 0.45) / 2; d = (k._headY + 0.95) / 0.44; }
    const tl = c.tilt != null ? c.tilt : 0.07; cam.aspect = asp; cam.updateProjectionMatrix();
    cam.position.set(p.x, p.y + y + d * Math.sin(tl), p.z + d * Math.cos(tl)); cam.lookAt(p.x, p.y + y, p.z);
  }
  /** Draws the cells on one canvas and gives it back as a JPEG data URL. */
  function sheet(cells, cols, cw, ch, title) {
    const rows = Math.ceil(cells.length / cols), cv = document.createElement("canvas"), top = title ? 24 : 0; cv.width = cols * cw; cv.height = rows * ch + top;
    const g = cv.getContext("2d"), raw = document.createElement("canvas"); raw.width = cw * 2; raw.height = ch * 2; const rg = raw.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.textBaseline = "top"; g.imageSmoothingQuality = "high";
    if (title) { g.fillStyle = "#101828"; g.font = "bold 15px sans-serif"; g.fillText(title, 6, 4); }
    cells.forEach((c, i) => {
      if (!c) return; const x = i % cols * cw, y = top + Math.floor(i / cols) * ch, k = setup(c); let pet = null;
      if (c.pet) { pet = new SD.Pets.Pet(c.pet, { parent: scene, shadow: false, allowChirp: false }); pet.kid = k; pet.follow(0, 0, c.turn || 0, 0.016, false, 0); }
      aim(k, c, cw / ch); const b = render(cw * 2, ch * 2), im = rg.createImageData(cw * 2, ch * 2), row = cw * 8;
      for (let j = 0; j < ch * 2; j++) im.data.set(b.subarray((ch * 2 - 1 - j) * row, (ch * 2 - j) * row), j * row);
      rg.putImageData(im, 0, 0); g.drawImage(raw, x, y, cw, ch); g.strokeStyle = "#b8c2d0"; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      if (c.label) { g.font = "10px sans-serif"; g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(x + 1, y + 1, Math.min(cw - 2, g.measureText(c.label).width + 4), 12); g.fillStyle = "#101828"; g.fillText(c.label, x + 3, y + 2, cw - 4); }
      if (pet) { scene.remove(pet.root); pet.dispose(); }
    });
    return cv.toDataURL("image/jpeg", 0.86);
  }
  /* ---- measuring: hair red, the worn thing green, skin blue, nothing black ---- */
  const flat = (c) => new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }), mHair = flat(0xff0000), mWorn = flat(0x00ff00), mSkin = flat(0x0000ff), S = 96;
  /** For one look: the share of the worn thing that hair hides, in percent, from the front, side, back and above; and the tallest
      strip of daylight between a hat and the hair under it, seen from the front, as a share of the head's height. */
  function look(o, pack) {
    const k = setup({ look: o }), all = [], hide = []; let gap = 0;
    const hair = [k.hairM, k.tailM], worn = pack ? [k.backM, k.specBackM] : [k.hatM, k.pomM, k.specHeadM], skin = [k.headM, k.faceM];
    k.root.traverse((m) => { if (m.isMesh) all.push([m, m.material, m.visible]); }); const was = new Map(all.map((a) => [a[0], a[2]]));
    all.forEach(([m]) => { m.visible = false; });
    const show = (l, m, on) => l.forEach((x) => { if (x) { x.material = m; x.visible = on && was.get(x); } }), kind = (b, i) => (b[i] > 200 ? 1 : b[i + 1] > 200 ? 2 : b[i + 2] > 200 ? 3 : 0);
    const count = (b) => { let n = 0; for (let i = 0; i < b.length; i += 4) if (kind(b, i) === 2) n++; return n; };
    show(skin, mSkin, true); show(worn, mWorn, true);
    (pack ? [[3.14], [2.6]] : [[0], [1.57], [3.14], [0.7, 0.75]]).forEach(([turn, tilt], n) => {
      k.root.rotation.y = turn; aim(k, { tilt, view: pack ? "body" : "head" }, 1);
      show(hair, mHair, false); const a = count(render(S, S, 0)); show(hair, mHair, true); const b = render(S, S, 0), c = count(b);
      hide.push(a > (pack ? 6 : 40) ? Math.max(0, Math.round(100 * (1 - c / a))) : pack ? 100 : 0);
      if (!pack && !n) {      // down the middle columns: hat, then nothing, then hair or skin = daylight (a brim or an antler may hang over the edge, so only the middle counts)
        gap = 99; for (let x = S * 0.44 | 0; x <= S * 0.56; x++) {
          let last = 0, run = 0, m = 0; for (let y = S - 1; y > 0; y--) { const t = kind(b, (y * S + x) * 4); if (!t) { run++; continue; } if (last === 2 && (t === 1 || t === 3)) m = Math.max(m, run); last = t; run = 0; }
          gap = Math.min(gap, m);
        }
      }
    });
    all.forEach(([m, mt, v]) => { m.material = mt; m.visible = v; });
    return { hide, gap: +(gap / S * 2 * Math.tan(13 * Math.PI / 180) * 2.45 / 0.61).toFixed(3) };
  }
  const ray = new T.Raycaster(), O = new T.Vector3(), D = new T.Vector3();
  const far = (ms, d) => { ray.set(O, D.copy(d).normalize()); let m = 0; ms.forEach((x) => { if (x && x.visible) ray.intersectObject(x).forEach((h) => { m = Math.max(m, h.distance); }); }); return m; };
  /** The thinnest hair over the scalp (in head units; below 0 = skin shows through). */
  function thinnest(style, type) {
    const k = setup({ look: { hairStyle: style, type } }), hs = k._hs, d = new T.Vector3(); k.root.updateMatrixWorld(true); k.head.getWorldPosition(O); let min = 9;
    for (let ph = -3.1; ph < 3.1; ph += 0.13) for (let th = 0.1; th < (Math.abs(ph) > 2.2 ? 1.84 : Math.abs(ph) > 1.9 ? 1.6 : 0.78); th += 0.12) {
      d.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)); min = Math.min(min, (far([k.hairM], d) - far([k.headM], d)) / hs);
    }
    return +min.toFixed(4);
  }
  /** Is an eyebrow behind the hat, seen from the front? */
  function browsHidden(hat) {
    const k = setup({ look: { hat, hairStyle: "buzz" } }), hs = k._hs, up = new T.Vector3(0, 0.05, 1); k.root.updateMatrixWorld(true);
    return [-1, 1].some((s) => [0.17, 0.25, 0.33].some((ph) => { const th = 1.13; k.head.getWorldPosition(O); O.x += Math.sin(th) * Math.sin(ph) * s * 0.29 * hs; O.y += Math.cos(th) * 0.30 * hs; O.z += 0.30 * hs; return far([k.hatM], up) > 0; }));
  }
  /** Hand to handlebar / rein, the worse of the two hands, with the rider leaning the way Snowmobile Delivery leans them. */
  function grip(ride, grade, side) {
    const k = setup({ look: { grade }, ride }), v = new T.Vector3(); k.rideTilt = side ? { fwd: 0.036, side } : null; k.update(0); k.root.updateMatrixWorld(true);
    const b = k.rv.bob || 0, d = [-1, 1].map((i) => { k.hands[i].getWorldPosition(v); return ride === "snowmobile" ? Math.hypot(v.x - i * 0.28, v.y - 0.845 - b, v.z - 0.06) : Math.hypot(v.x - i * 0.22, v.y - 1.44 - b, v.z - 0.24); });
    k.rideTilt = null; return +Math.max(d[0], d[1]).toFixed(3);
  }
  return { HAIR, HATS, FACE, BASE, DARK, sheet, look, thinnest, browsHidden, grip, setup, kid };
})();
