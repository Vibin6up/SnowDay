/* Snow Day core: the player's kid.
   Body = a few low-poly shapes. Face = drawn on a canvas and wrapped on the front of the head,
   so new eye / mouth / nose styles are just new drawing code (no new 3D parts).
   The kid faces +z. Feet at y=0. About 2.6 units tall. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;

  /* ---------- Every option a player can pick ---------- */
  const LOOK = {
    skins: [0xfde3cf, 0xf5cfb0, 0xe9b98e, 0xd8a072, 0xc2865a, 0xa56a42, 0x87512f, 0x663c22],
    hairColors: [0x1f1611, 0x3d2717, 0x6e4123, 0xa8743f, 0xe5c36e, 0xc4552b, 0xa3a8b3, 0x8a5cf0, 0x3f8fe0, 0xff7ab8],
    eyeColors: [0x5a3620, 0x241812, 0x8a6a2a, 0x3f8a4a, 0x3f7fd0, 0x6e7a8c],
    hairStyles: [["short", "Short"], ["buzz", "Buzz cut"], ["spiky", "Spiky"], ["curly", "Curly"], ["long", "Long"], ["ponytail", "Ponytail"], ["buns", "Two buns"], ["braids", "Braids"], ["afro", "Afro"]],
    eyeStyles: [["round", "Round"], ["sparkle", "Sparkly"], ["happy", "Happy"], ["sleepy", "Sleepy"], ["bean", "Bean"]],
    brows: [["soft", "Soft"], ["bold", "Bold"], ["raised", "Raised"], ["ready", "Ready"], ["thin", "Thin"]],
    mouths: [["smile", "Smile"], ["grin", "Big grin"], ["open", "Open"], ["smirk", "Smirk"], ["teeth", "Toothy"], ["small", "Small"]],
    noses: [["button", "Button"], ["dot", "Dot"], ["round", "Round"], ["freckles", "Freckles"]],
    shirts: [0xffffff, 0xd93a48, 0xff8a3d, 0xffcf4a, 0x6cc56a, 0x2fb8a6, 0x4aa3ff, 0x3b4fb8, 0x9a6bff, 0xff7ab8, 0x8a5a3a, 0x3a3f4f],
    jackets: [0xd93a48, 0xff8a3d, 0xffcf4a, 0x4fb35a, 0x1f8a7a, 0x3f8fe0, 0x2c3f8f, 0x8a5cf0, 0xff6fae, 0xf4f6fb, 0x7a8494, 0x2b2f3a],
    pants: [0x2c3f8f, 0x3f62a8, 0x2b2f3a, 0x6b7280, 0x6b4a32, 0x3e7a4a, 0xc43a4a, 0x7a4fd0, 0xff8fc0, 0xe8e4d8],
    boots: [0x6b4a32, 0x2b2f3a, 0xd93a48, 0x3f8fe0, 0xffcf4a, 0x4fb35a, 0x9a6bff, 0xff6fae, 0xf4f6fb, 0x8a5a3a]
  };
  const ids = (list) => list.map((x) => x[0]);
  function normLook(l) {
    l = l || {};
    const idx = (v, arr, d) => { v = +v; return Number.isInteger(v) && v >= 0 && v < arr.length ? v : d; };
    const one = (v, list, d) => (ids(list).includes(v) ? v : d);
    return {
      type: l.type === "girl" ? "girl" : "boy",
      skin: idx(l.skin, LOOK.skins, 2), hair: idx(l.hair, LOOK.hairColors, 1), eyes: idx(l.eyes, LOOK.eyeColors, 0),
      hairStyle: one(l.hairStyle, LOOK.hairStyles, "short"), eyeStyle: one(l.eyeStyle, LOOK.eyeStyles, "round"),
      brows: one(l.brows, LOOK.brows, "soft"), mouth: one(l.mouth, LOOK.mouths, "smile"), nose: one(l.nose, LOOK.noses, "button"),
      shirt: idx(l.shirt, LOOK.shirts, 0), jacket: idx(l.jacket, LOOK.jackets, 0), pants: idx(l.pants, LOOK.pants, 0), boots: idx(l.boots, LOOK.boots, 0)
    };
  }
  function randomLook() {
    const r = (a) => U.randi(0, a.length - 1), p = (list) => U.pick(list)[0], type = Math.random() < 0.5 ? "girl" : "boy";
    return normLook({
      type, skin: r(LOOK.skins), hair: U.randi(0, 6), eyes: r(LOOK.eyeColors),
      hairStyle: type === "girl" ? U.pick(["long", "ponytail", "buns", "braids", "curly", "afro"]) : U.pick(["short", "buzz", "spiky", "curly", "afro"]),
      eyeStyle: p(LOOK.eyeStyles), brows: p(LOOK.brows), mouth: U.pick(["smile", "grin", "smile", "small"]), nose: p(LOOK.noses),
      shirt: r(LOOK.shirts), jacket: r(LOOK.jackets), pants: r(LOOK.pants), boots: r(LOOK.boots)
    });
  }

  /* ---------- Drawing the face (shared by the 3D head and the 2D option pictures) ---------- */
  const FW = 256, FH = 192, FS = 2, INK = "#2a2230";   // faces are drawn in a 256x192 box, at FS times that many pixels
  const shade = (hex, k) => { const c = new THREE.Color(hex).multiplyScalar(k); return "#" + c.getHexString(); };
  /** Draw a face in a 256x192 box. st = {blink, expr, joy}. expr: null | "open" | "o" | "frown" overrides the mouth. */
  function drawFace(g, L, st) {
    st = st || {};
    const skin = U.hex(LOOK.skins[L.skin]);
    g.clearRect(0, 0, FW, FH); g.fillStyle = skin; g.fillRect(0, 0, FW, FH);
    g.lineCap = "round"; g.lineJoin = "round";
    g.save(); g.translate(128, 110); g.scale(1.2, 1.2); g.translate(-128, -104);   // big chibi features, set a little low
    const cx0 = 128, ey = 100;
    // cheeks: soft blush
    [-1, 1].forEach((s) => { const x = cx0 + s * 66, y = 129, r = g.createRadialGradient(x, y, 2, x, y, 21); r.addColorStop(0, "rgba(255,105,125,.5)"); r.addColorStop(1, "rgba(255,105,125,0)"); g.fillStyle = r; g.beginPath(); g.ellipse(x, y, 21, 15, 0, 0, Math.PI * 2); g.fill(); });
    // eyes
    [-1, 1].forEach((s) => drawEye(g, L, cx0 + s * 41, ey, s, st.blink, skin, st.joy));
    // brows
    const bc = shade(LOOK.hairColors[L.hair], 0.8), by = 68 - (st.expr === "o" ? 6 : 0) - (st.joy ? 3 : 0);
    g.strokeStyle = bc;
    [-1, 1].forEach((s) => {
      const cx = cx0 + s * 41; g.beginPath();
      if (L.brows === "ready") { g.lineWidth = 7; g.moveTo(cx + s * 15, by - 5); g.lineTo(cx - s * 12, by + 4); }
      else {
        const lift = L.brows === "raised" ? 8 : 0, curve = L.brows === "raised" ? 9 : L.brows === "thin" ? 3 : 6;
        g.lineWidth = L.brows === "bold" ? 9 : L.brows === "thin" ? 3 : 5.5;
        g.moveTo(cx - 15, by + 3 - lift); g.quadraticCurveTo(cx, by - curve - lift, cx + 15, by + 3 - lift);
      }
      g.stroke();
    });
    // nose
    const nd = shade(LOOK.skins[L.skin], 0.82);
    g.fillStyle = nd; g.beginPath();
    if (L.nose === "dot") g.arc(cx0, 125, 3.5, 0, Math.PI * 2);
    else if (L.nose === "round") g.ellipse(cx0, 124, 9, 7, 0, 0, Math.PI * 2);
    else g.ellipse(cx0, 125, 6, 4.2, 0, 0, Math.PI * 2);
    g.fill();
    if (L.nose === "round") { g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.arc(cx0 - 3, 121, 2.5, 0, Math.PI * 2); g.fill(); }
    if (L.nose === "freckles") { g.fillStyle = shade(LOOK.skins[L.skin], 0.7); [[-56, 118], [-64, 125], [-49, 127], [56, 118], [64, 125], [49, 127]].forEach(([x, y]) => { g.beginPath(); g.arc(cx0 + x, y, 2.4, 0, Math.PI * 2); g.fill(); }); }
    // mouth
    drawMouth(g, st.expr || L.mouth, cx0, 146);
    g.restore();
  }
  function drawEye(g, L, cx, cy, s, blink, skin, joy) {
    const iris = LOOK.eyeColors[L.eyes];
    g.strokeStyle = INK;
    if (blink || joy || L.eyeStyle === "happy") {
      g.lineWidth = 5.5; g.beginPath();
      if (blink && !joy) { g.moveTo(cx - 13, cy + 2); g.quadraticCurveTo(cx, cy + 8, cx + 13, cy + 2); }
      else g.arc(cx, cy + 8, 13, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
      if (L.type === "girl") lashes(g, cx, cy + 2, s, true);
      return;
    }
    if (L.eyeStyle === "bean") {
      g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, 9.5, 14, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = U.hex(iris); g.beginPath(); g.ellipse(cx, cy + 6, 6, 6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 3, cy - 5, 3.6, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(cx + 3, cy + 7, 1.8, 0, Math.PI * 2); g.fill();
    } else {
      const big = L.eyeStyle === "sparkle", rx = big ? 16 : 15, ry = big ? 20 : 18.5, ir = big ? 13 : 11.5;
      g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.save(); g.clip();
      const ig = g.createLinearGradient(0, cy - ir + 3, 0, cy + ir + 3); ig.addColorStop(0, shade(iris, 0.55)); ig.addColorStop(0.55, U.hex(iris)); ig.addColorStop(1, "#" + new THREE.Color(iris).lerp(new THREE.Color(0xffffff), 0.35).getHexString());
      g.fillStyle = ig; g.beginPath(); g.arc(cx, cy + 3, ir, 0, Math.PI * 2); g.fill();
      g.fillStyle = INK; g.beginPath(); g.arc(cx, cy + 3, big ? 6.5 : 5.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(42,34,48,.16)"; g.fillRect(cx - rx, cy - ry, rx * 2, 9);     // soft shade under the lid
      g.restore();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 5, cy - 4, big ? 5.5 : 4.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 5, cy + 8, big ? 3 : 2, 0, Math.PI * 2); g.fill();
      if (big) { g.beginPath(); g.arc(cx + 7, cy - 7, 1.6, 0, Math.PI * 2); g.fill(); }
      g.lineWidth = 2; g.strokeStyle = "rgba(42,34,48,.55)"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();   // lash line
      if (L.eyeStyle === "sleepy") {
        g.fillStyle = skin; g.beginPath(); g.ellipse(cx, cy, rx + 3, ry + 3, 0, Math.PI, Math.PI * 2); g.fill();
        g.lineWidth = 4.5; g.beginPath(); g.moveTo(cx - rx - 1, cy); g.lineTo(cx + rx + 1, cy); g.stroke();
      }
    }
    if (L.type === "girl") lashes(g, cx, cy, s, false);
  }
  function lashes(g, cx, cy, s, closed) {
    g.lineWidth = 3; g.strokeStyle = INK;
    const y0 = closed ? cy : cy - 11;
    [[12, 0], [15.5, 6]].forEach(([dx, dy]) => { g.beginPath(); g.moveTo(cx + s * dx, y0 + dy); g.lineTo(cx + s * (dx + 6), y0 + dy - 6); g.stroke(); });
  }
  function drawMouth(g, m, cx, cy) {
    const dark = "#5a2436";
    g.strokeStyle = dark; g.fillStyle = dark; g.lineWidth = 5;
    if (m === "smile") { g.beginPath(); g.arc(cx, cy - 8, 14, Math.PI * 0.18, Math.PI * 0.82); g.stroke(); }
    else if (m === "grin") { g.beginPath(); g.arc(cx, cy - 12, 21, Math.PI * 0.14, Math.PI * 0.86); g.stroke(); }
    else if (m === "small") { g.lineWidth = 4; g.beginPath(); g.arc(cx, cy - 4, 8, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
    else if (m === "smirk") { g.beginPath(); g.moveTo(cx - 13, cy + 1); g.quadraticCurveTo(cx + 4, cy + 8, cx + 15, cy - 4); g.stroke(); }
    else if (m === "frown") { g.beginPath(); g.arc(cx, cy + 12, 12, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
    else if (m === "o") { g.beginPath(); g.ellipse(cx, cy + 2, 7, 9, 0, 0, Math.PI * 2); g.fill(); }
    else { // open / teeth
      g.beginPath(); g.moveTo(cx - 18, cy - 4); g.lineTo(cx + 18, cy - 4); g.arc(cx, cy - 4, 18, 0, Math.PI); g.closePath(); g.fill();
      g.save(); g.clip();
      if (m === "teeth") { g.fillStyle = "#fff"; g.fillRect(cx - 18, cy - 4, 36, 7); }
      g.fillStyle = "#ff7d98"; g.beginPath(); g.ellipse(cx, cy + 12, 10, 6, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  /** A small round picture of a face (for buttons). Changes only what's passed in `over`. */
  const faceCv = document.createElement("canvas"); faceCv.width = FW * FS; faceCv.height = FH * FS;
  const faceG = () => { const g = faceCv.getContext("2d"); g.setTransform(FS, 0, 0, FS, 0, 0); return g; };
  function faceThumb(look, over, size) {
    const L = normLook(Object.assign({}, look, over)), S = size || 96, c = document.createElement("canvas");
    c.width = c.height = S;
    drawFace(faceG(), L, {});
    const g = c.getContext("2d");
    g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = U.hex(LOOK.skins[L.skin]); g.fillRect(0, 0, S, S);
    g.drawImage(faceCv, 36 * FS, 38 * FS, 184 * FS, 138 * FS, 0, S * 0.12, S, S * 0.75);
    g.restore();
    return c;
  }
  /** Head-and-shoulders portrait for player cards and the name chip. Returns a data URL. */
  function portrait(look, size) {
    const L = normLook(look), S = size || 128, c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d"), k = S / 128;
    const bg = g.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, "#bfe3ff"); bg.addColorStop(1, "#eef8ff"); g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const jc = LOOK.jackets[L.jacket], hc = LOOK.hairColors[L.hair];
    g.fillStyle = shade(hc, 0.85);
    if (L.hairStyle === "long" || L.hairStyle === "braids") { g.beginPath(); g.ellipse(64 * k, 84 * k, 46 * k, 44 * k, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = U.hex(jc); g.beginPath(); g.ellipse(64 * k, 134 * k, 52 * k, 32 * k, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = shade(jc, 0.8); g.beginPath(); g.ellipse(64 * k, 108 * k, 24 * k, 9 * k, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = U.hex(LOOK.skins[L.skin]); g.beginPath(); g.arc(64 * k, 62 * k, 41 * k, 0, Math.PI * 2); g.fill();
    drawFace(faceG(), L, {});
    g.save(); g.beginPath(); g.arc(64 * k, 62 * k, 41 * k, 0, Math.PI * 2); g.clip();
    g.drawImage(faceCv, 40 * FS, 44 * FS, 176 * FS, 132 * FS, 22 * k, 36 * k, 84 * k, 63 * k); g.restore();
    g.fillStyle = U.hex(hc);
    if (L.hairStyle === "afro") { g.beginPath(); g.ellipse(64 * k, 36 * k, 54 * k, 36 * k, 0, Math.PI, Math.PI * 2); g.fill(); }
    else { g.beginPath(); g.ellipse(64 * k, 45 * k, 43 * k, L.hairStyle === "buzz" ? 19 * k : 27 * k, 0, Math.PI, Math.PI * 2); g.fill(); }
    if (L.hairStyle === "buns") [-1, 1].forEach((s) => { g.beginPath(); g.arc((64 + s * 35) * k, 25 * k, 13 * k, 0, Math.PI * 2); g.fill(); });
    if (L.hairStyle === "spiky") for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo((64 + i * 16 - 9) * k, 26 * k); g.lineTo((64 + i * 19) * k, (6 + Math.abs(i) * 5) * k); g.lineTo((64 + i * 16 + 9) * k, 26 * k); g.fill(); }
    if (L.hairStyle === "ponytail") { g.beginPath(); g.ellipse(104 * k, 50 * k, 11 * k, 24 * k, -0.4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.ellipse(50 * k, 30 * k, 16 * k, 7 * k, -0.4, 0, Math.PI * 2); g.fill();
    return c.toDataURL("image/png");
  }

  /* ---------- 3D parts ----------
     To stay cheap, each kid is only 8 draw calls: torso, 2 legs, 2 arms, head (with hair), face, shadow.
     Each of those is many small shapes merged into one mesh with baked vertex colors (E.merge),
     rebuilt when the look changes. */
  const HR = 0.6, HEAD_Y = 1.97;
  const G = (k, f) => E.geo("kid." + k, f);
  /* Puffer jacket: three soft bands, open at the front (the shirt shows in the gap). */
  const JGAP = 0.4;
  function jacketGeo() {
    const pts = [], N = 15;
    for (let i = 0; i <= N; i++) { const t = i / N, band = (t * 3) % 1, puff = Math.pow(Math.sin(Math.PI * Math.min(1, band + (i === N ? 1 : 0) * 0)), 0.55); pts.push(new THREE.Vector2(0.325 + (1 - t) * 0.035 + (i === N ? 0 : puff) * 0.038, 0.67 + t * 0.67)); }
    return new THREE.LatheGeometry(pts, 20, JGAP, Math.PI * 2 - JGAP * 2);
  }
  const geos = () => ({
    head: G("head", () => new THREE.SphereGeometry(HR, 24, 18)),
    face: G("face", () => new THREE.SphereGeometry(HR * 1.004, 24, 16, Math.PI / 2 - 0.78, 1.56, 0.92, 1.17)),
    ear: G("ear", () => new THREE.SphereGeometry(0.13, 10, 8)),
    neck: G("neck", () => new THREE.CylinderGeometry(0.13, 0.14, 0.2, 10)),
    shirt: G("shirt", () => new THREE.CylinderGeometry(0.27, 0.31, 0.64, 16)),
    jacket: G("jacket2", jacketGeo),
    shoulders: G("shoulders", () => new THREE.SphereGeometry(0.34, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    collar: G("collar", () => new THREE.TorusGeometry(0.2, 0.085, 8, 18)),
    hem: G("hem", () => new THREE.TorusGeometry(0.35, 0.05, 6, 20, Math.PI * 2 - JGAP * 2)),
    zip: G("zip", () => new THREE.BoxGeometry(0.05, 0.66, 0.05)),
    pocket: G("pocket", () => new THREE.BoxGeometry(0.15, 0.035, 0.04)),
    hips: G("hips", () => new THREE.CylinderGeometry(0.31, 0.29, 0.22, 14)),
    leg: G("leg", () => new THREE.CylinderGeometry(0.14, 0.13, 0.5, 10)),
    boot: G("boot", () => new THREE.SphereGeometry(0.16, 12, 10)),
    sole: G("sole", () => new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12)),
    cuff: G("cuff2", () => new THREE.SphereGeometry(0.175, 12, 6)),
    arm: G("arm", () => new THREE.CylinderGeometry(0.115, 0.105, 0.46, 10)),
    shoulder: G("shoulder", () => new THREE.SphereGeometry(0.125, 10, 8)),
    mitten: G("mitten", () => new THREE.SphereGeometry(0.125, 12, 10)),
    thumb: G("thumb", () => new THREE.SphereGeometry(0.055, 8, 6)),
    cone: G("cone", () => new THREE.ConeGeometry(0.09, 0.3, 6)),
    puff: G("puff", () => new THREE.SphereGeometry(0.14, 10, 8)),
    bun: G("bun", () => new THREE.SphereGeometry(0.22, 12, 10)),
    braid: G("braid", () => new THREE.SphereGeometry(0.1, 8, 6)),
    tail: G("tail", () => new THREE.ConeGeometry(0.17, 0.75, 10)),
    tie: G("tie", () => new THREE.SphereGeometry(0.075, 8, 6))
  });
  const kidMat = () => E.vmat({ side: THREE.DoubleSide, rim: 1.5, fill: 0.3, sparkle: false });
  /* Head (skin + hair) and face: brighter, warmer lighting so faces never look muddy (see E.soft skin). */
  const SKIN_FX = { rim: 1.1, fill: 0.55, skin: true };
  /* On the plain-Lambert tier (Fastest, or "auto" after it gives up the shader) there is no skin shader, so skin glows
     a little instead (emissive = skin color x PLAIN_GLOW): even light from every side, no extra draw calls.
     Face: emissiveMap = the face texture itself (ink stays dark). Head: a 2-texel mask picked by UV (skin vs hair). */
  const PLAIN_GLOW = 0.32;
  let maskTex = null;
  const skinMask = () => { if (!maskTex) { maskTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1, THREE.RGBAFormat); maskTex.magFilter = maskTex.minFilter = THREE.NearestFilter; maskTex.needsUpdate = true; maskTex.userData = { shared: true }; } return maskTex; };
  const headMat = () => E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissiveMap: skinMask(), emissive: 0x000000 }), SKIN_FX);
  const mul = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  const tint = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), k).getHex();

  /* Hair: each style returns a Group in head space (head center = 0,0,0, face toward +z).
     A "cap" is the top of a sphere tilted back so the front edge sits above the brows. */
  function cap(m, r, len, tilt) { const c = new THREE.Mesh(new THREE.SphereGeometry(HR * r, 22, 12, 0, Math.PI * 2, 0, len), m); c.rotation.x = -(tilt == null ? 0.42 : tilt); return c; }
  function onCap(m, geo, r, az, el, out) {
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const o = new THREE.Mesh(geo, m); o.position.copy(d).multiplyScalar(HR * r);
    if (out) o.quaternion.setFromUnitVectors(E.UP, d);
    return o;
  }
  const HAIR = {
    short(m) { return [cap(m, 1.06, 1.3)]; },
    buzz(m) { return [cap(m, 1.025, 1.18, 0.38)]; },
    spiky(m, G) { const a = [cap(m, 1.05, 1.28)]; [[0, 1.25], [0.7, 1.0], [-0.7, 1.0], [1.5, 0.85], [-1.5, 0.85], [2.4, 0.8], [-2.4, 0.8], [Math.PI, 0.9], [0, 0.85]].forEach(([az, el]) => a.push(onCap(m, G.cone, 1.0, az, el, true))); return a; },
    curly(m, G) { const a = [cap(m, 1.07, 1.36)]; for (let i = 0; i < 16; i++) { const az = i * 2.4, el = 0.35 + (i % 4) * 0.3; if (Math.cos(az) > 0.55 && el < 0.7) continue; a.push(onCap(m, G.puff, 1.02, az, el)); } return a; },
    long(m) {
      const back = new THREE.Mesh(new THREE.CylinderGeometry(HR * 1.03, HR * 1.16, 1.05, 18, 1, true, Math.PI * 0.4, Math.PI * 1.2), m);
      back.position.y = -0.42; return [cap(m, 1.07, 1.38, 0.45), back];
    },
    ponytail(m, G) {
      const tie = new THREE.Mesh(G.tie, null); tie.position.set(0, 0.28, -0.62);
      const tail = new THREE.Mesh(G.tail, m); tail.position.set(0, -0.05, -0.74); tail.rotation.x = Math.PI + 0.35;
      return [cap(m, 1.06, 1.33), tie, tail];
    },
    buns(m, G) { const a = [cap(m, 1.06, 1.33)]; [-1, 1].forEach((s) => { const b = new THREE.Mesh(G.bun, m); b.position.set(s * 0.4, 0.42, -0.08); a.push(b); }); return a; },
    braids(m, G) {
      const a = [cap(m, 1.06, 1.35)];
      [-1, 1].forEach((s) => { for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(G.braid, m); b.position.set(s * (0.5 - i * 0.015), -0.12 - i * 0.15, -0.12 - i * 0.02); a.push(b); } const t = new THREE.Mesh(G.tie, null); t.position.set(s * 0.44, -0.86, -0.2); a.push(t); });
      return a;
    },
    afro(m) { const c = cap(m, 1.38, 1.62, 0.55); c.position.set(0, 0.1, -0.1); return [c]; }
  };

  /* ---------- The Kid ---------- */
  const DUR = { cheer: 1.25, hop: 0.6, oops: 1.0, wave: 1.4, throw: 0.55, sad: 1.6 };
  const FLUFF = 0xf6f8fc, MITT = 0xd93a48;
  class Kid {
    /** look: from LOOK options. opts.parent: where to add it (default the scene). */
    constructor(look, opts) {
      opts = opts || {};
      this.look = normLook(look);
      this.M = {};
      this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
      const mesh = (p) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), kidMat()); p.add(o); return o; };
      this.legs = []; this.legM = [];
      [-1, 1].forEach((s) => { const hip = new THREE.Group(); hip.position.set(s * 0.15, 0.66, 0); this.body.add(hip); this.legM.push(mesh(hip)); this.legs.push(hip); });
      this.torso = new THREE.Group(); this.body.add(this.torso); this.torsoM = mesh(this.torso);
      // arms (pivot at the shoulder so they can swing and throw)
      this.arms = []; this.armM = []; this.hands = {};
      [-1, 1].forEach((s) => {
        const sp = new THREE.Group(); sp.position.set(s * 0.41, 1.28, 0); this.torso.add(sp); this.armM.push(mesh(sp));
        const hand = new THREE.Group(); hand.position.y = -0.55; sp.add(hand);
        this.arms.push(sp); this.hands[s] = hand;
      });
      // head: one mesh for head + ears + hair, one for the face texture
      const head = new THREE.Group(); head.position.y = HEAD_Y; this.torso.add(head); this.head = head;
      this.headM = mesh(head); this.headM.material = headMat();
      this.faceCv = document.createElement("canvas"); this.faceCv.width = FW * FS; this.faceCv.height = FH * FS;
      this.faceTex = new THREE.CanvasTexture(this.faceCv); this.faceTex.minFilter = THREE.LinearFilter; this.faceTex.generateMipmaps = false;
      this.M.face = E.soft(new THREE.MeshLambertMaterial({ map: this.faceTex, emissiveMap: this.faceTex, emissive: 0x000000 }), SKIN_FX);
      this.M.head = this.headM.material;
      head.add(new THREE.Mesh(geos().face, this.M.face));
      this.root.add(E.blobShadow(0.62));
      // anchors for future shop items (hats, scarves, backpacks...)
      const back = new THREE.Group(); back.position.set(0, 1.05, -0.36); this.torso.add(back);
      const neck = new THREE.Group(); neck.position.set(0, 1.4, 0); this.torso.add(neck);
      this.anchors = { head, neck, back, hand: this.hands[1] };
      // state
      this.t = Math.random() * 9; this.walk = 0; this.goal = null; this.speed = 3.4;
      this.facing = 0; this.faceTarget = 0; this.act = null; this.expr = null; this.joy = false; this.blink = false; this.blinkT = U.rand(1.5, 4); this.poseHook = null;
      this.colorize(); this.redrawFace();
      (opts.parent || E.scene).add(this.root);
    }
    /** Rebuild the merged, vertex-colored meshes from the current look. */
    colorize() {
      const L = this.look, Gm = geos(), H = Math.PI / 2;
      const skinC = new THREE.Color(LOOK.skins[L.skin]), skin = skinC, hair = LOOK.hairColors[L.hair], shirt = LOOK.shirts[L.shirt], jk = LOOK.jackets[L.jacket], pants = LOOK.pants[L.pants], boot = LOOK.boots[L.boots];
      const jkD = mul(jk, 0.72), jkL = tint(jk, 0.14);
      const set = (m, parts) => { m.geometry.dispose(); m.geometry = E.merge(parts); };
      // legs + boots
      this.legM.forEach((m) => set(m, [
        { g: Gm.leg, c: mul(pants, 0.8), c2: pants, p: [0, -0.25, 0] },
        { g: Gm.boot, c: mul(boot, 0.82), c2: tint(boot, 0.1), p: [0, -0.53, 0.05], s: [1.05, 0.74, 1.5] },
        { g: Gm.sole, c: mul(boot, 0.5), p: [0, -0.635, 0.05], s: [1, 1, 1.5] },
        { g: Gm.cuff, c: 0xd5dded, c2: FLUFF, p: [0, -0.41, 0.01], s: [1, 0.42, 1.05] }]));
      // torso: hips, shirt, puffer jacket, collar, neck
      const puffShade = (c, x, y) => { const band = ((y - 0.67) / 0.67 * 3) % 1, k = 0.78 + 0.22 * Math.pow(Math.sin(Math.PI * U.clamp(band, 0, 1)), 0.5); c.multiplyScalar(y > 1.335 ? 1 : k); };
      const T = [
        { g: Gm.hips, c: mul(pants, 0.85), c2: pants, p: [0, 0.72, 0] },
        { g: Gm.shirt, c: mul(shirt, 0.86), c2: shirt, p: [0, 1.0, 0] },
        { g: Gm.jacket, c: mul(jk, 0.9), c2: jkL, f: puffShade },
        { g: Gm.shoulders, c: jk, c2: jkL, p: [0, 1.325, 0], s: [1, 0.42, 0.92] },
        { g: Gm.collar, c: jkL, p: [0, 1.41, 0], r: [H, 0, 0] },
        { g: Gm.hem, c: jkD, p: [0, 0.69, 0], r: [H, 0, H + JGAP] },
        { g: Gm.neck, c: skinC.clone().multiplyScalar(0.86), p: [0, 1.46, 0] }];
      [-1, 1].forEach((s) => {
        T.push({ g: Gm.zip, c: jkD, p: [Math.sin(s * JGAP) * 0.352, 1.0, Math.cos(JGAP) * 0.352], r: [0, s * JGAP, 0] });
        T.push({ g: Gm.pocket, c: jkD, p: [Math.sin(s * 0.95) * 0.372, 0.9, Math.cos(0.95) * 0.372], r: [0, s * 0.95, s * 0.25] });
      });
      set(this.torsoM, T);
      // arms: sleeve, fluffy cuff, mitten
      this.armM.forEach((m, i) => { const s = i ? 1 : -1; set(m, [
        { g: Gm.shoulder, c: jk, c2: jkL, p: [0, 0, 0] },
        { g: Gm.arm, c: mul(jk, 0.8), c2: jk, p: [0, -0.23, 0] },
        { g: Gm.cuff, c: 0xd5dded, c2: FLUFF, p: [0, -0.45, 0], s: [0.78, 0.4, 0.78] },
        { g: Gm.mitten, c: mul(MITT, 0.85), c2: tint(MITT, 0.12), p: [0, -0.57, 0], s: [0.95, 1.08, 0.86] },
        { g: Gm.thumb, c: MITT, p: [-s * 0.035, -0.54, 0.1] }]); });
      // head + ears + hair
      const Hd = [{ g: Gm.head, c: skin }];
      [-1, 1].forEach((s) => Hd.push({ g: Gm.ear, c: skinC.clone().multiplyScalar(0.94), p: [s * HR * 0.97, -0.05, -0.02], s: [0.55, 1, 0.8] }));
      const hm = new THREE.MeshBasicMaterial();
      HAIR[L.hairStyle](hm, Gm).forEach((o) => { o.updateMatrix(); Hd.push(o.material ? { g: o.geometry, c: mul(hair, 0.74), c2: tint(hair, 0.1), m: o.matrix } : { g: o.geometry, c: MITT, m: o.matrix }); });
      hm.dispose();
      set(this.headM, Hd);
      // UVs pick the glow mask: skin (head + ears) = white texel, hair = black texel
      const nSkin = Gm.head.attributes.position.count + 2 * Gm.ear.attributes.position.count, uv = this.headM.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, i < nSkin ? 0.25 : 0.75, 0.5);
      this.skinGlow();
    }
    /** Plain tier: skin glows a little (see PLAIN_GLOW). Shader tier: no glow (the skin shader does the work). */
    skinGlow() {
      this._fx = E.fx; const e = E.fx ? 0 : PLAIN_GLOW;
      this.M.head.emissive.set(LOOK.skins[this.look.skin]).multiplyScalar(e);
      this.M.face.emissive.setScalar(e);
    }
    buildHair() { this.colorize(); }
    redrawFace() { const g = this.faceCv.getContext("2d"); g.setTransform(FS, 0, 0, FS, 0, 0); drawFace(g, this.look, { blink: this.blink, expr: this.expr, joy: this.joy }); this.faceTex.needsUpdate = true; }
    /** Change any part of the look. */
    setLook(l) {
      this.look = normLook(Object.assign({}, this.look, l));
      this.colorize(); this.redrawFace();
    }
    /** Mouth override for a moment of feeling: "open", "o", "frown" or null. */
    setExpr(e) { if (this.expr !== e) { this.expr = e; this.redrawFace(); } }
    place(x, z, face) { this.goal = null; this.root.position.set(x, 0, z); this.facing = this.faceTarget = face || 0; this.root.rotation.y = this.facing; }
    walkTo(x, z) { return new Promise((r) => { if (this.goal) this.goal.r(); this.goal = { x, z, r }; }); }
    faceTo(a) { this.faceTarget = a; }
    /* kid.poseHook = fn(kid, dt): optional, runs at the END of every update, after the walk/idle/action pose is set,
       so a game can override limbs (sit on a sled, hold a rod or a mug) without replacing kid.update.
       Set it to null on exit (the hub clears it too). Replacing kid.update on the instance still works. */
    /** Play an action: "cheer", "hop", "oops", "wave", "throw", "sad". */
    react(type) { this.act = { type, p: 0 }; }
    update(dt) {
      this.t += dt;
      const p = this.root.position;
      if (this.goal) {
        const dx = this.goal.x - p.x, dz = this.goal.z - p.z, d = Math.hypot(dx, dz);
        if (d < 0.03) { p.x = this.goal.x; p.z = this.goal.z; const r = this.goal.r; this.goal = null; r(); }
        else { const st = Math.min(d, this.speed * dt); p.x += dx / d * st; p.z += dz / d * st; this.faceTarget = Math.atan2(dx, dz); }
      }
      this.walk += ((this.goal ? 1 : 0) - this.walk) * Math.min(1, dt * 8);
      let da = this.faceTarget - this.facing; da = Math.atan2(Math.sin(da), Math.cos(da));
      this.facing += da * Math.min(1, dt * 8); this.root.rotation.y = this.facing;
      const w = this.walk, s = Math.sin(this.t * 9);
      if (w > 0.5) { const step = Math.floor(this.t * 9 / Math.PI); if (step !== this.lastStep) { this.lastStep = step; SD.A.sfx.step(step & 1); } }
      const idle = 1 - w, br = Math.sin(this.t * 2.3);
      const pose = { leg: [s * 0.65 * w, -s * 0.65 * w], ax: [-s * 0.55 * w, s * 0.55 * w], az: [-0.17 - br * 0.025 * idle, 0.17 + br * 0.025 * idle],
        y: Math.abs(Math.cos(this.t * 9)) * 0.08 * w, sq: 1 + br * 0.014 * idle, lean: 0.09 * w, tz: 0,
        hx: br * 0.015 * idle, hy: Math.sin(this.t * 0.47) * Math.sin(this.t * 0.21) * 0.22 * idle, hz: Math.sin(this.t * 1.3) * 0.045 * idle, expr: null, joy: false };
      const A = this.act;
      if (A) {
        A.p += dt / (DUR[A.type] || 1); const k = Math.min(1, A.p), env = Math.min(1, k / 0.15, (1 - k) / 0.2), bump = (a, b) => (k > a && k < b ? Math.sin((k - a) / (b - a) * Math.PI) : 0);
        pose.hy *= 1 - env;
        if (A.type === "cheer") {          // crouch, two bouncy jumps with arms up, squashy landings
          const j = bump(0.12, 0.5) + bump(0.56, 0.84) * 0.6;
          pose.y += j * 0.55; pose.sq += -0.16 * bump(0, 0.14) + 0.1 * j - 0.12 * bump(0.48, 0.58) - 0.08 * bump(0.84, 0.96);
          pose.az = [-2.6 * env, 2.6 * env]; pose.ax = [Math.sin(this.t * 16) * 0.12 * env, -Math.sin(this.t * 16) * 0.12 * env];
          pose.leg = [-0.35 * j, 0.25 * j]; pose.hx = -0.18 * env; pose.expr = "open"; pose.joy = k > 0.1 && k < 0.9;
        }
        else if (A.type === "hop") { const j = bump(0.15, 0.85); pose.y += j * 0.36; pose.sq += -0.14 * bump(0, 0.18) + 0.09 * j - 0.1 * bump(0.84, 1); pose.az = [-0.8 * env, 0.8 * env]; pose.expr = "open"; }
        else if (A.type === "oops") { pose.az = [-0.95 * env, 0.95 * env]; pose.hz = 0.22 * env; pose.tz = Math.sin(k * Math.PI * 4) * 0.07 * env; pose.sq -= 0.05 * env; pose.expr = "o"; }
        else if (A.type === "sad") { pose.hx = 0.32 * env; pose.sq -= 0.04 * env; pose.az = [-0.08, 0.08]; pose.lean += 0.08 * env; pose.expr = "frown"; }
        else if (A.type === "wave") { pose.az[1] = 2.5 * env; pose.ax[1] = Math.sin(this.t * 14) * 0.42 * env; pose.tz = -0.06 * env; pose.hz = -0.1 * env; pose.y += Math.abs(Math.sin(this.t * 7)) * 0.04 * env; pose.expr = "open"; }
        else if (A.type === "throw") { const wind = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55; pose.ax[1] = k < 0.45 ? -2.6 * wind : -2.6 + 3.4 * (1 - wind); pose.ax[1] *= env > 0 ? 1 : 0; pose.lean += (k < 0.45 ? -0.14 * wind : 0.2 * wind); pose.sq += 0.04 * bump(0.4, 0.7); }
        if (A.p >= 1) this.act = null;
      }
      for (let i = 0; i < 2; i++) { this.legs[i].rotation.x = pose.leg[i]; this.arms[i].rotation.set(pose.ax[i], 0, pose.az[i]); }
      const sq = pose.sq, wd = 1 / Math.sqrt(sq);
      this.body.position.y = pose.y; this.body.scale.set(wd, sq, wd);          // squash and stretch
      this.torso.rotation.set(pose.lean, 0, pose.tz); this.torso.position.set(Math.sin(pose.tz) * 0.7, 0, -Math.sin(pose.lean) * 0.7);   // pivot at the hips
      this.head.rotation.set(pose.hx, pose.hy, pose.hz);
      if (pose.joy !== this.joy) { this.joy = pose.joy; this.redrawFace(); }
      // blink every few seconds (redraws the face texture, which is cheap at this size)
      this.blinkT -= dt;
      if (this.blinkT < 0 && !this.blink) { this.blink = true; this.blinkT = 0.13; this.redrawFace(); }
      else if (this.blink && this.blinkT < 0) { this.blink = false; this.blinkT = U.rand(2, 5); this.redrawFace(); }
      if (pose.expr !== this.expr) this.setExpr(pose.expr);
      if (this._fx !== E.fx) this.skinGlow();   // quality tier changed
      if (this.poseHook) this.poseHook(this, dt);
    }
    dispose() { E.dispose(this.root); this.faceTex.dispose(); }
  }

  SD.LOOK = LOOK;
  SD.Kid = { Kid, LOOK, normLook, randomLook, drawFace, faceThumb, portrait, HEAD_Y };
})(window.SD);
