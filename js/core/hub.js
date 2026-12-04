/* Snow Day core: shared scenery pieces (SD.Scenery) and the hub: the yard outside the kid's house
   where signs lead to each mini-game. Games should build their worlds from SD.Scenery parts so
   everything matches and stays cheap to draw. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;
  if (!E.ok) return;
  const C = { snow: 0xf4f9ff, snowShade: 0xdde9f7, ice: 0xbfe3f7, pine: 0x2f7d5b, pineD: 0x24644a, bark: 0x7a4a2e, wood: 0xa8703f, woodD: 0x7d5230, red: 0xb9473b, roof: 0x5b3a3a, ink: 0x1d2b4f, glow: 0xffe7a3 };
  const S = { C };
  const G = (k, f) => E.geo("scn." + k, f);

  /** Flat snowy ground disc. hole > 0 leaves a round gap in the middle (for ponds). */
  S.ground = function (r, hole) { const geo = hole ? new THREE.RingGeometry(hole, r || 80, 48, 2) : new THREE.CircleGeometry(r || 80, 48); const m = E.mesh(geo, E.mat(C.snow)); m.rotation.x = -Math.PI / 2; return m; };
  /** Soft lump of snow. */
  S.snowbank = function (w, h, d) { const m = E.mesh(G("bank", () => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), E.mat(C.snow)); m.scale.set(w || 1.5, h || 0.6, d || 1); return m; };
  /** Snowy pine tree, about 4 units tall at scale 1. */
  S.tree = function (s) {
    const g = new THREE.Group();
    g.add(E.mesh(G("trunk", () => new THREE.CylinderGeometry(0.18, 0.24, 0.9, 7)), E.mat(C.bark), 0, 0.45, 0));
    [[1.5, 1.6, 1.3], [1.15, 1.4, 2.2], [0.8, 1.2, 3.0]].forEach(([r, h, y], i) => {
      g.add(E.mesh(G("cone" + i, () => new THREE.ConeGeometry(r, h, 8)), E.mat(i % 2 ? C.pineD : C.pine), 0, y, 0));
      const cap = E.mesh(G("ccap" + i, () => new THREE.ConeGeometry(r * 0.55, h * 0.42, 8)), E.mat(C.snow), 0, y + h * 0.3, 0); g.add(cap);
    });
    g.add(E.blobShadow(1.3));
    g.scale.setScalar(s || 1); return g;
  };
  /** Wooden post with a snow cap. */
  S.post = function (h) {
    const g = new THREE.Group();
    g.add(E.mesh(G("post", () => new THREE.CylinderGeometry(0.12, 0.14, 1, 7)), E.mat(C.woodD), 0, (h || 1) / 2, 0)); g.children[0].scale.y = h || 1;
    g.add(E.mesh(G("postcap", () => new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2)), E.mat(C.snow), 0, h || 1, 0));
    return g;
  };
  /** Distant mountains ring (very cheap, sits in the fog). */
  S.mountains = function () {
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.23 + U.rand(-0.05, 0.05), r = U.rand(70, 85), h = U.rand(14, 26);
      const m = E.mesh(G("mtn", () => new THREE.ConeGeometry(1, 1, 6)), E.mat(0xc9def2), Math.sin(a) * r, h / 2 - 1, -Math.cos(a) * r); m.scale.set(h * 0.9, h, h * 0.9); g.add(m);
      const cap = E.mesh(G("mtncap", () => new THREE.ConeGeometry(1, 1, 6)), E.mat(C.snow), m.position.x, h - 1 - h * 0.17, m.position.z); cap.scale.set(h * 0.32, h * 0.36, h * 0.32); g.add(cap); }
    return g;
  };
  /** A label board drawn on a canvas: emoji + title. Returns a Mesh (plane, unlit). */
  S.sign = function (emoji, title, color, w, h) {
    w = w || 2.6; h = h || 1.6;
    const tex = E.canvasTex(320, 200, (g) => drawSign(g, emoji, title, color));
    tex.minFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    m.userData.redraw = () => { drawSign(tex.sdCanvas.getContext("2d"), emoji, title, color); tex.needsUpdate = true; };
    return m;
  };
  function drawSign(g, emoji, title, color) {
    const W = 320, H = 200; g.clearRect(0, 0, W, H);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    rr(8, 8, W - 16, H - 16, 34); g.fillStyle = "#1d2b4f"; g.fill();
    rr(16, 14, W - 32, H - 32, 28); g.fillStyle = color ? U.hex(color) : "#fff"; g.fill();
    rr(16, 14, W - 32, 30, 14); g.fillStyle = "rgba(255,255,255,.9)"; g.fill();   // snow on top
    g.textAlign = "center"; g.textBaseline = "middle";
    if (!emoji) { g.fillStyle = "#1d2b4f"; g.font = "800 76px Sniglet, 'Trebuchet MS', sans-serif"; g.fillText(title, W / 2, 112, W - 50); return; }
    g.font = "64px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif"; g.fillText(emoji, W / 2, 84);
    g.fillStyle = "#1d2b4f"; g.font = "800 34px Sniglet, 'Trebuchet MS', sans-serif"; g.fillText(title, W / 2, 150, W - 50);
  }

  /** Cozy house front. About 10 wide, faces +z. */
  S.house = function () {
    const g = new THREE.Group(), W = 10, Hh = 4.6, D = 5;
    g.add(E.mesh(new THREE.BoxGeometry(W, Hh, D), E.mat(C.red), 0, Hh / 2, 0));
    const tri = new THREE.Shape(); tri.moveTo(-W / 2 - 0.6, 0); tri.lineTo(W / 2 + 0.6, 0); tri.lineTo(0, 3.2); tri.closePath();
    const roof = E.mesh(new THREE.ExtrudeGeometry(tri, { depth: D + 0.8, bevelEnabled: false }), E.mat(C.roof), 0, Hh, -D / 2 - 0.4); g.add(roof);
    const slope = Math.atan2(3.2, W / 2 + 0.6), len = Math.hypot(3.2, W / 2 + 0.6);
    [-1, 1].forEach((s) => { const sn = E.mesh(new THREE.BoxGeometry(len + 0.2, 0.35, D + 1.0), E.mat(C.snow), s * (W / 4 + 0.3), Hh + 1.6 + 0.12, 0); sn.rotation.z = -s * slope; g.add(sn); });
    g.add(E.mesh(new THREE.BoxGeometry(0.9, 2, 0.9), E.mat(0x8c4a3c), 2.6, Hh + 2.6, -0.6));
    g.add(E.mesh(new THREE.BoxGeometry(1.1, 0.3, 1.1), E.mat(C.snow), 2.6, Hh + 3.65, -0.6));
    // door + wreath
    g.add(E.mesh(new THREE.BoxGeometry(1.6, 2.7, 0.15), E.mat(C.woodD), 0, 1.35, D / 2 + 0.05));
    const wr = E.mesh(new THREE.TorusGeometry(0.38, 0.12, 6, 14), E.mat(C.pine), 0, 2.0, D / 2 + 0.17); g.add(wr);
    g.add(E.mesh(new THREE.SphereGeometry(0.1, 6, 5), E.mat(0xd93a48), 0, 1.64, D / 2 + 0.25));
    g.add(E.mesh(new THREE.SphereGeometry(0.08, 6, 5), E.mat(0xffcf4a), 0.55, 1.3, D / 2 + 0.16));
    // glowing windows
    [-1, 1].forEach((s) => {
      g.add(E.mesh(new THREE.BoxGeometry(1.9, 1.5, 0.12), E.mat(0xf4f6fb), s * 3.2, 2.7, D / 2 + 0.04));
      g.add(E.mesh(new THREE.BoxGeometry(1.6, 1.2, 0.14), E.basic(C.glow), s * 3.2, 2.7, D / 2 + 0.05));
      g.add(E.mesh(new THREE.BoxGeometry(0.1, 1.2, 0.16), E.mat(0xf4f6fb), s * 3.2, 2.7, D / 2 + 0.06));
      g.add(E.mesh(new THREE.BoxGeometry(2.1, 0.22, 0.4), E.mat(C.snow), s * 3.2, 1.86, D / 2 + 0.18));
    });
    g.add(E.mesh(new THREE.BoxGeometry(2.4, 0.25, 1.4), E.mat(C.snowShade), 0, 0.12, D / 2 + 0.7)); // step
    return g;
  };
  SD.Scenery = S;

  /* =========================================================
     The hub
     ========================================================= */
  const Hub = { KID_HOME: [0, -2.6], KID_YARD: [0, 4.4] };
  const CAM = [[0, 7.2, 15.5], [0, 1.5, -0.6]];
  let state = null;

  /** Build the yard and wire up taps. onPick(gameId) when a sign is chosen. */
  Hub.enter = function (kid, onPick, opts) {
    opts = opts || {};
    E.clearWorld(); E.snowAt(0, -4);
    const W = E.world;
    W.add(S.ground(90)); W.add(S.mountains());
    const house = S.house(); house.position.set(0, 0, -8); W.add(house);
    [[-11, -7, 1.2], [-14, -2, 1.0], [12, -6, 1.3], [15, -1, 0.9], [-9, -13, 1.4], [9, -13, 1.2], [-19, -9, 1.5], [19, -10, 1.4], [-17, 5, 1.1], [17, 5, 1.0]].forEach(([x, z, s]) => { const t = S.tree(s); t.position.set(x, 0, z); t.rotation.y = U.rand(0, 6); W.add(t); });
    [[-6, -4.5, 2.2, 0.7, 1.2], [6.5, -4.4, 2.4, 0.8, 1.3], [-11, 3, 2, 0.6, 1.2], [11, 2.5, 1.8, 0.55, 1.1], [0, 8, 3, 0.4, 1.4]].forEach(([x, z, w, h, d]) => { const b = S.snowbank(w, h, d); b.position.set(x, 0, z); W.add(b); });
    for (let i = -5; i <= 5; i++) { if (Math.abs(i) < 2) continue; const p = S.post(1.1); p.position.set(i * 1.6, 0, -5.6); W.add(p); }
    // path to the door
    const path = E.mesh(new THREE.PlaneGeometry(2.6, 7), E.mat(C.snowShade), 0, 0.015, -2.2); path.rotation.x = -Math.PI / 2; W.add(path);
    // signs, one per game, in an arc
    const games = opts.noSigns ? [] : SD.Games.list(), n = games.length, signs = [];
    games.forEach((gm, i) => {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5, x = t * 15.5, z = -1.3 + 3.4 * Math.pow(t * 2, 2);
      const grp = new THREE.Group(); grp.position.set(x, 0, z); W.add(grp);
      const post = S.post(1.7); grp.add(post);
      const board = S.sign(gm.icon, gm.name, gm.color); board.position.set(0, 2.5, 0.16); grp.add(board);
      grp.rotation.y = Math.atan2(CAM[0][0] - x, CAM[0][2] - z) * 0.6;
      grp.add(E.blobShadow(0.5));
      signs.push({ id: gm.id, grp, board, ph: i * 1.3 });
    });
    if (document.fonts) document.fonts.ready.then(() => signs.forEach((s) => s.board.userData.redraw && s.board.userData.redraw()));
    kid.place(Hub.KID_YARD[0], Hub.KID_YARD[1], 0);
    E.setCamera(CAM[0], CAM[1], true);
    const upd = E.onUpdate((dt, t) => { signs.forEach((s) => { s.board.rotation.z = Math.sin(t * 1.4 + s.ph) * 0.025; }); });
    let busy = false;
    E.pointerHandler = (e) => {
      if (e.type !== "down" || busy) return;
      const h = e.hit(signs.map((s) => s.grp));
      if (h) { let o = h.object; const s = signs.find((x) => { let p = o; while (p) { if (p === x.grp) return true; p = p.parent; } return false; }); if (s) Hub.go(s.id); return; }
      const p = e.ground(); if (p && Math.abs(p.x) < 16 && p.z > -5 && p.z < 9) kid.walkTo(p.x, p.z);
    };
    /** Walk to a sign, then start its game. */
    Hub.go = async function (id) {
      if (busy) return; busy = true; SD.A.unlock(); SD.A.sfx.tap();
      const s = signs.find((x) => x.id === id);
      if (s) { await kid.walkTo(s.grp.position.x * 0.92, s.grp.position.z + 1.3); kid.faceTo(Math.PI); kid.react("hop"); await U.sleep(350); }
      onPick(id);
    };
    state = { upd, signs };
  };
  Hub.exit = function () { if (!state) return; E.offUpdate(state.upd); E.pointerHandler = null; state = null; };

  SD.Hub = Hub;
})(window.SD);
