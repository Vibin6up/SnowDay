/* Snow Day core: the player's kid.
   Body = a stylized-natural kid (about 3.3 heads tall): neck, shoulders, tapered torso, upper/lower arms, thighs/shins,
   boots, mittens. Every part is a smooth surface merged into a few vertex-colored meshes (12 draw calls per kid).
   Face = drawn on a canvas and wrapped on the front of the head, so new eye / mouth / nose styles are just new
   drawing code (no new 3D parts). The kid faces +z. Feet at y=0. About 2.6 units tall.

   Posing contract (games rely on it):
     kid.legs[i].rotation.x  = direction of the foot from the hip (0 = down, -1.5 = straight ahead: sitting).
     kid.arms[i].rotation    = direction of the hand from the shoulder (x: - forward/up, z: out to the side).
     Knees and elbows bend by themselves (kid.solve(), run at the end of update() and again right before drawing),
     so a game only sets those two rotations. Sitting (legs forward) lowers the hips to the old 0.66 seat height.
     kid.hands[1] / [-1] stay on the arm's line (held things keep their direction). */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E;

  /* ---------- Every option a player can pick ---------- */
  const LOOK = {
    skins: [0xfde3cf, 0xf5cfb0, 0xe9b98e, 0xd8a072, 0xc2865a, 0xa56a42, 0x87512f, 0x663c22],
    hairColors: [0x1f1611, 0x3d2717, 0x6e4123, 0xa8743f, 0xe5c36e, 0xc4552b, 0xa3a8b3, 0x8a5cf0, 0x3f8fe0, 0xff7ab8],
    eyeColors: [0x5a3620, 0x241812, 0x8a6a2a, 0x3f8a4a, 0x3f7fd0, 0x6e7a8c],
    hairStyles: [["short", "Short"], ["buzz", "Buzz cut"], ["spiky", "Spiky"], ["curly", "Curly"], ["long", "Long"], ["ponytail", "Ponytail"], ["buns", "Two buns"], ["braids", "Braids"], ["afro", "Afro"], ["bob", "Bob"]],
    eyeStyles: [["round", "Round"], ["sparkle", "Sparkly"], ["happy", "Happy"], ["sleepy", "Sleepy"], ["bean", "Bean"]],
    brows: [["soft", "Soft"], ["bold", "Bold"], ["raised", "Raised"], ["ready", "Ready"], ["thin", "Thin"]],
    mouths: [["smile", "Smile"], ["grin", "Big grin"], ["open", "Open"], ["smirk", "Smirk"], ["teeth", "Toothy"], ["small", "Small"]],
    noses: [["button", "Button"], ["dot", "Dot"], ["round", "Round"], ["freckles", "Freckles"]],
    /* "shirt" is the second (trim) color: collar lining, color blocks, stripes, vest sleeves, hat and scarf. */
    shirts: [0xffffff, 0xd93a48, 0xff8a3d, 0xffcf4a, 0x6cc56a, 0x2fb8a6, 0x4aa3ff, 0x3b4fb8, 0x9a6bff, 0xff7ab8, 0x8a5a3a, 0x3a3f4f],
    jackets: [0xd93a48, 0xff8a3d, 0xffcf4a, 0x4fb35a, 0x1f8a7a, 0x3f8fe0, 0x2c3f8f, 0x8a5cf0, 0xff6fae, 0xf4f6fb, 0x7a8494, 0x2b2f3a],
    jacketStyles: [["puffer", "Puffer"], ["parka", "Parka"], ["block", "Color block"], ["sporty", "Sporty"], ["vest", "Vest"]],
    pants: [0x2c3f8f, 0x3f62a8, 0x2b2f3a, 0x6b7280, 0x6b4a32, 0x3e7a4a, 0xc43a4a, 0x7a4fd0, 0xff8fc0, 0xe8e4d8],
    boots: [0x6b4a32, 0x2b2f3a, 0xd93a48, 0x3f8fe0, 0xffcf4a, 0x4fb35a, 0x9a6bff, 0xff6fae, 0xf4f6fb, 0x8a5a3a],
    mittens: [0xd93a48, 0xff8a3d, 0xffcf4a, 0x4fb35a, 0x2fb8a6, 0x3f8fe0, 0x8a5cf0, 0xff6fae, 0xf4f6fb, 0x2b2f3a],
    /* starter accessories (free for now; the shop can add more with the same builders: see ACC below) */
    hats: [["none", "None"], ["beanie", "Beanie"], ["earmuffs", "Earmuffs"]],
    scarves: [["none", "None"], ["striped", "Striped"], ["plain", "Cozy"]]
  };
  const ids = (list) => list.map((x) => x[0]);
  /** Clean up a look. Old saves (no jacketStyle / hat / scarf / mittens) get the defaults. */
  function normLook(l) {
    l = l || {};
    const idx = (v, arr, d) => { v = +v; return Number.isInteger(v) && v >= 0 && v < arr.length ? v : d; };
    const one = (v, list, d) => (ids(list).includes(v) ? v : d);
    return {
      type: l.type === "girl" ? "girl" : "boy",
      skin: idx(l.skin, LOOK.skins, 2), hair: idx(l.hair, LOOK.hairColors, 1), eyes: idx(l.eyes, LOOK.eyeColors, 0),
      hairStyle: one(l.hairStyle, LOOK.hairStyles, "short"), eyeStyle: one(l.eyeStyle, LOOK.eyeStyles, "round"),
      brows: one(l.brows, LOOK.brows, "soft"), mouth: one(l.mouth, LOOK.mouths, "smile"), nose: one(l.nose, LOOK.noses, "button"),
      shirt: idx(l.shirt, LOOK.shirts, 0), jacket: idx(l.jacket, LOOK.jackets, 0), pants: idx(l.pants, LOOK.pants, 0), boots: idx(l.boots, LOOK.boots, 0),
      jacketStyle: one(l.jacketStyle, LOOK.jacketStyles, "puffer"), mittens: idx(l.mittens, LOOK.mittens, 0),
      hat: one(l.hat, LOOK.hats, "none"), scarf: one(l.scarf, LOOK.scarves, "none")
    };
  }
  /** What "boy" / "girl" suggests when a new kid is made (every style stays open to everyone). */
  const TYPE_DEFAULTS = { boy: { hairStyle: "short", jacketStyle: "puffer" }, girl: { hairStyle: "ponytail", jacketStyle: "parka" } };
  const TYPE_HAIR = { girl: ["long", "ponytail", "buns", "braids", "bob", "curly", "afro"], boy: ["short", "buzz", "spiky", "curly", "afro", "short"] };
  /* Random looks (new-player suggestion, town kids, customers) are curated so every one reads as a friendly kid:
     natural hair colors only, weighted (grey and the fantasy colors stay in the creator); no "Ready" brows or
     "Sleepy" eyes (they read cross / bored at a distance); friendly smiles only. */
  const RANDOM = {
    hair: [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5],
    eyeStyle: ["round", "round", "round", "sparkle", "sparkle", "sparkle", "bean", "bean", "happy"],
    brows: ["soft", "soft", "soft", "thin", "raised", "bold"],
    mouth: ["smile", "smile", "smile", "grin", "grin", "teeth", "open"]
  };
  function randomLook() {
    const r = (a) => U.randi(0, a.length - 1), p = (list) => U.pick(list)[0], type = Math.random() < 0.5 ? "girl" : "boy";
    return normLook({
      type, skin: r(LOOK.skins), hair: U.pick(RANDOM.hair), eyes: r(LOOK.eyeColors), hairStyle: U.pick(TYPE_HAIR[type]),
      eyeStyle: U.pick(RANDOM.eyeStyle), brows: U.pick(RANDOM.brows), mouth: U.pick(RANDOM.mouth), nose: p(LOOK.noses),
      shirt: r(LOOK.shirts), jacket: r(LOOK.jackets), pants: r(LOOK.pants), boots: r(LOOK.boots),
      jacketStyle: Math.random() < 0.4 ? TYPE_DEFAULTS[type].jacketStyle : p(LOOK.jacketStyles), mittens: r(LOOK.mittens),
      hat: U.pick(["none", "none", "none", "beanie", "beanie", "earmuffs"]), scarf: U.pick(["none", "none", "striped", "plain"])
    });
  }

  /* ---------- Colors ---------- */
  const WHITE = new THREE.Color(0xffffff);
  const shade = (hex, k) => { const c = new THREE.Color(hex).multiplyScalar(k); return "#" + c.getHexString(); };
  const mul = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  const tint = (hex, k) => new THREE.Color(hex).lerp(WHITE, k).getHex();
  /* Skin as drawn (3D and face): very light tones are pulled down a little and warmed, so strong snow light never
     bleaches a face to white (the swatches keep the picked color). */
  function skinTone(i) {
    const c = new THREE.Color(LOOK.skins[i]), mx = Math.max(c.r, c.g, c.b);
    if (mx > 0.86) { const k = 0.86 / mx; c.r *= k; c.g *= k * 0.985; c.b *= k * 0.95; }
    return c;
  }
  const skinHex = (i) => "#" + skinTone(i).getHexString();

  /* ---------- Drawing the face (shared by the 3D head and the 2D option pictures) ---------- */
  const FW = 256, FH = 192, FS = 2, INK = "#2a2230";   // faces are drawn in a 256x192 box, at FS times that many pixels (512x384)
  /** Draw a face in a 256x192 box. st = {blink, expr, joy, only, far}. expr: null | "open" | "o" | "frown" overrides the mouth.
      "girl" / "boy" changes small cues only: lashes, brow weight, blush and a soft lip tint.
      only: "eyes" | "brows" | "nose" | "mouth" draws just that feature (creator option pictures).
      far: bolder, bigger eyes, brows and mouth, for kids seen small ({lod:1}). */
  function drawFace(g, L, st) {
    st = st || {};
    const girl = L.type === "girl", sk = skinTone(L.skin), skin = "#" + sk.getHexString(), skN = sk.getHex(), far = !!st.far;
    const on = (f) => !st.only || st.only === f;
    g.clearRect(0, 0, FW, FH); g.fillStyle = skin; g.fillRect(0, 0, FW, FH);
    g.lineCap = "round"; g.lineJoin = "round";
    g.save(); g.translate(128, 110); g.scale(1.34, 1.34); g.translate(-128, -104);   // big friendly features, set a little low
    const cx0 = 128, ey = 100;
    // cheeks: soft blush (rosier and a little bigger for girls)
    [-1, 1].forEach((s) => {
      const x = cx0 + s * 66, y = 129, rr = girl ? 23 : 20, col = girl ? "255,98,128" : "255,120,100", a = girl ? 0.55 : 0.34;
      const r = g.createRadialGradient(x, y, 2, x, y, rr); r.addColorStop(0, `rgba(${col},${a})`); r.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = r; g.beginPath(); g.ellipse(x, y, rr, rr * 0.72, 0, 0, Math.PI * 2); g.fill();
    });
    // eyes
    if (on("eyes") || st.only === "brows") {
      if (st.only === "brows") g.globalAlpha = 0.14;     // a faint eye under each brow shows how high the brow sits
      [-1, 1].forEach((s) => {
        const ex = cx0 + s * (far ? 43 : 41);
        if (far) { g.save(); g.translate(ex, ey); g.scale(1.2, 1.2); g.translate(-ex, -ey); }
        drawEye(g, L, ex, ey, s, st.blink, skin, st.joy, far);
        if (far) g.restore();
      });
      g.globalAlpha = 1;
    }
    // brows: boys a little heavier and flatter, girls finer and more arched
    const bc = shade(LOOK.hairColors[L.hair], 0.72), by = 68 - (st.expr === "o" ? 6 : 0) - (st.joy ? 3 : 0) - (far ? 4 : 0), tk = (girl ? 0.8 : 1.18) * (far ? 1.45 : 1), half = girl ? 14 : 16.5;
    g.strokeStyle = bc;
    if (on("brows")) [-1, 1].forEach((s) => {
      const cx = cx0 + s * (far ? 43 : 41); g.beginPath();
      // "Ready": a straight, low, confident brow with a small lift at the outer end (determined, not cross)
      if (L.brows === "ready") { g.lineWidth = 6.4 * tk; g.moveTo(cx - s * (half - 1), by + 2.5); g.quadraticCurveTo(cx + s * 2, by - (girl ? 3.5 : 2.5), cx + s * (half + 1), by - 2.5); }
      else {
        const lift = L.brows === "raised" ? 8 : 0, curve = (L.brows === "raised" ? 9 : L.brows === "thin" ? 3 : 6) + (girl ? 2.5 : -1.5);
        g.lineWidth = (L.brows === "bold" ? 9 : L.brows === "thin" ? 3.2 : 5.6) * tk;
        // inner end a touch lower and thicker-looking, outer end tapers up and out
        g.moveTo(cx - s * half, by + 2.5 - lift); g.quadraticCurveTo(cx - s * 1, by - curve - lift, cx + s * half, by + (girl ? 1 : 3) - lift);
      }
      g.stroke();
    });
    // nose (the head has a small 3D nose under it, so the drawing stays light)
    const nd = shade(skN, st.only === "nose" ? 0.66 : 0.78), nh = "rgba(255,255,255,.4)";
    g.strokeStyle = nd; g.fillStyle = nd; g.lineWidth = 3;
    if (!on("nose")) { /* no nose in this picture */ }
    else if (L.nose === "dot") { [-1, 1].forEach((s) => { g.beginPath(); g.ellipse(cx0 + s * 3.6, 127, 1.9, 1.5, 0, 0, Math.PI * 2); g.fill(); }); }
    else if (L.nose === "round") {
      g.globalAlpha = 0.75; g.beginPath(); g.ellipse(cx0, 125, 8.5, 6.5, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 2.5, 122, 3.2, 2.2, 0, 0, Math.PI * 2); g.fill();
    } else {
      g.beginPath(); g.arc(cx0, 122.5, 6, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
      g.fillStyle = nh; g.beginPath(); g.ellipse(cx0 - 1, 120.5, 2.6, 1.8, 0, 0, Math.PI * 2); g.fill();
    }
    if (L.nose === "freckles" && on("nose")) { g.fillStyle = shade(skN, 0.68); [[-58, 117], [-66, 124], [-50, 125], [-42, 119], [58, 117], [66, 124], [50, 125], [42, 119], [-9, 116], [9, 116]].forEach(([x, y]) => { g.beginPath(); g.arc(cx0 + x, y, 2.2, 0, Math.PI * 2); g.fill(); }); }
    // mouth
    if (on("mouth")) {
      if (far) { g.translate(cx0, 146); g.scale(1.22, 1.22); g.translate(-cx0, -146); }
      drawMouth(g, st.expr || L.mouth, cx0, 146, girl);
    }
    g.restore();
  }
  function drawEye(g, L, cx, cy, s, blink, skin, joy, far) {
    const iris = LOOK.eyeColors[L.eyes], girl = L.type === "girl";
    g.strokeStyle = INK;
    if (blink || joy || L.eyeStyle === "happy") {
      g.lineWidth = (girl ? 6 : 5.2) * (far ? 1.3 : 1); g.beginPath();
      if (blink && !joy) { g.moveTo(cx - 13, cy + 2); g.quadraticCurveTo(cx, cy + 8, cx + 13, cy + 2); }
      else g.arc(cx, cy + 8, 13, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
      if (girl) lashes(g, cx, cy + 2, s, true);
      return;
    }
    if (L.eyeStyle === "bean") {
      g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, 9.5, girl ? 14.8 : 14, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = U.hex(iris); g.beginPath(); g.ellipse(cx, cy + 6, 6, 6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 3, cy - 5, 3.6, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(cx + 3, cy + 7, 1.8, 0, Math.PI * 2); g.fill();
      if (girl) lashes(g, cx, cy, s, false, 9.5, 14.8);
      return;
    }
    const big = L.eyeStyle === "sparkle", rx = big ? 16 : 15, ry = (big ? 20 : 18.5) + (girl ? 0.8 : 0), ir = (big ? 13 : 11.5) + (far ? 1.5 : 0);
    g.fillStyle = "#fff"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.save(); g.clip();
    const ig = g.createLinearGradient(0, cy - ir + 3, 0, cy + ir + 3); ig.addColorStop(0, shade(iris, 0.5)); ig.addColorStop(0.55, U.hex(iris)); ig.addColorStop(1, "#" + new THREE.Color(iris).lerp(WHITE, 0.4).getHexString());
    g.fillStyle = ig; g.beginPath(); g.arc(cx, cy + 3, ir, 0, Math.PI * 2); g.fill();
    g.lineWidth = 1.6; g.strokeStyle = shade(iris, 0.42); g.beginPath(); g.arc(cx, cy + 3, ir - 0.8, 0, Math.PI * 2); g.stroke();   // iris rim
    g.fillStyle = INK; g.beginPath(); g.arc(cx, cy + 3, (big ? 6.5 : 5.5) + (far ? 3 : 0), 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(42,34,48,.18)"; g.fillRect(cx - rx, cy - ry, rx * 2, 9.5);     // soft shade under the lid
    g.restore();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 5, cy - 4, big ? 5.5 : 4.2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 5, cy + 8, big ? 3 : 2, 0, Math.PI * 2); g.fill();
    if (big) { g.beginPath(); g.arc(cx + 7, cy - 7, 1.6, 0, Math.PI * 2); g.fill(); }
    g.lineWidth = far ? 4 : 2; g.strokeStyle = far ? "rgba(42,34,48,.9)" : "rgba(42,34,48,.5)"; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = INK; g.lineWidth = girl ? 6 : 4.6; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, Math.PI * 1.06, Math.PI * 1.94); g.stroke();   // lash line
    if (L.eyeStyle === "sleepy") {
      g.fillStyle = skin; g.beginPath(); g.ellipse(cx, cy, rx + 3.5, ry + 3.5, 0, Math.PI, Math.PI * 2); g.fill();
      g.lineWidth = girl ? 5.4 : 4.5; g.beginPath(); g.moveTo(cx - rx - 1, cy); g.lineTo(cx + rx + 1, cy); g.stroke();
      if (girl) lashes(g, cx, cy + 11, s, true);
      return;
    }
    if (girl) lashes(g, cx, cy, s, false, rx, ry);
  }
  /* Three fine lashes sweeping out from the outer corner of the upper lid. */
  function lashes(g, cx, cy, s, closed, rx, ry) {
    g.strokeStyle = INK; g.lineWidth = 2.7;
    if (closed) { [[11, 1, 7, -4], [13.5, -1.5, 8, 0.5], [8, 3, 5, -6]].forEach(([dx, dy, lx, ly]) => { g.beginPath(); g.moveTo(cx + s * dx, cy + dy); g.lineTo(cx + s * (dx + lx), cy + dy + ly); g.stroke(); }); return; }
    [0.42, 0.78, 1.12].forEach((a, i) => {
      const x = cx + s * rx * Math.cos(a), y = cy - ry * Math.sin(a), len = 7.5 - i * 1.2, d = a - 0.5;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + s * Math.cos(d) * len * 0.6, y - Math.sin(d) * len * 0.5, x + s * Math.cos(d - 0.25) * len, y - Math.sin(d - 0.25) * len); g.stroke();
    });
  }
  function drawMouth(g, m, cx, cy, girl) {
    const dark = "#5a2436", lip = "rgba(222,84,112,.42)";
    g.strokeStyle = dark; g.fillStyle = dark; g.lineWidth = 5;
    const under = (y, w) => { if (!girl) return; g.save(); g.strokeStyle = lip; g.lineWidth = 4.5; g.beginPath(); g.arc(cx, y - 12, 14, Math.PI * (0.5 - w), Math.PI * (0.5 + w)); g.stroke(); g.restore(); };   // soft lower-lip tint
    if (m === "smile") { under(cy + 13.5, 0.2); g.beginPath(); g.arc(cx, cy - 8, 14, Math.PI * 0.18, Math.PI * 0.82); g.stroke(); }
    else if (m === "grin") { under(cy + 16.5, 0.24); g.beginPath(); g.arc(cx, cy - 12, 21, Math.PI * 0.14, Math.PI * 0.86); g.stroke(); }
    else if (m === "small") { under(cy + 11, 0.15); g.lineWidth = 4; g.beginPath(); g.arc(cx, cy - 4, 8, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
    else if (m === "smirk") { under(cy + 13, 0.16); g.beginPath(); g.moveTo(cx - 13, cy + 1); g.quadraticCurveTo(cx + 4, cy + 8, cx + 15, cy - 4); g.stroke(); }
    else if (m === "frown") { g.beginPath(); g.arc(cx, cy + 12, 12, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
    else if (m === "o") { g.beginPath(); g.ellipse(cx, cy + 2, 7, 9, 0, 0, Math.PI * 2); g.fill(); if (girl) { g.strokeStyle = lip; g.lineWidth = 2.5; g.stroke(); } }
    else { // open / teeth
      g.beginPath(); g.moveTo(cx - 18, cy - 4); g.lineTo(cx + 18, cy - 4); g.arc(cx, cy - 4, 18, 0, Math.PI); g.closePath(); g.fill();
      g.save(); g.clip();
      if (m === "teeth") { g.fillStyle = "#fff"; g.fillRect(cx - 18, cy - 4, 36, 7.5); }
      g.fillStyle = "#ff7d98"; g.beginPath(); g.ellipse(cx, cy + 13, 11, 6.5, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      if (girl) { g.strokeStyle = lip; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy - 4, 19.5, Math.PI * 0.12, Math.PI * 0.88); g.stroke(); }
      g.strokeStyle = dark; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 19, cy - 4); g.lineTo(cx + 19, cy - 4); g.stroke();
    }
  }

  /** A small round picture of a face (for buttons). Changes only what's passed in `over`. */
  const faceCv = document.createElement("canvas"); faceCv.width = FW * FS; faceCv.height = FH * FS;
  const faceG = () => { const g = faceCv.getContext("2d"); g.setTransform(FS, 0, 0, FS, 0, 0); return g; };
  /* Where each feature sits in the 256x192 face box: [x, y, width, height] (2:1), for the zoomed option pictures. */
  const ZOOM = { eyes: [44, 64, 168, 84], brows: [44, 26, 168, 84], nose: [72, 107, 112, 56], mouth: [70, 137, 116, 58] };
  /** A wide (2:1) picture of one feature only, zoomed in: zoom = "eyes" | "brows" | "nose" | "mouth". w = canvas pixels
      across (draw it at twice the size it is shown, so it stays crisp). Drawn straight from the face code, not scaled up. */
  function featureThumb(look, over, zoom, w) {
    const L = normLook(Object.assign({}, look, over)), Z = ZOOM[zoom] || ZOOM.eyes, W = w || 320, H = Math.round(W * Z[3] / Z[2]), c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d"), k = W / Z[2];
    g.fillStyle = skinHex(L.skin); g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, -Z[0] * k, -Z[1] * k);
    drawFace(g, L, { only: zoom });
    return c;
  }
  function faceThumb(look, over, size, zoom, w) {
    if (zoom) return featureThumb(look, over, zoom, w);
    const L = normLook(Object.assign({}, look, over)), S = size || 96, c = document.createElement("canvas");
    c.width = c.height = S;
    drawFace(faceG(), L, {});
    const g = c.getContext("2d");
    g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = skinHex(L.skin); g.fillRect(0, 0, S, S);
    g.drawImage(faceCv, 36 * FS, 38 * FS, 184 * FS, 138 * FS, 0, S * 0.12, S, S * 0.75);
    g.restore();
    return c;
  }

  /* ---------- 3D building blocks ----------
     Each kid is 12 draw calls: torso, head (+hair, hat), face, 2 upper arms, 2 forearms (+mitten), 2 thighs,
     2 shins (+boot), shadow. Each is many smooth shapes merged into one mesh with baked vertex colors (E.merge),
     rebuilt only when the part of the look it shows changes. */
  const TAU = Math.PI * 2, V3 = THREE.Vector3;
  const HR = 0.4, HEAD_Y = 2.17, HIP = 0.88, HIPX = 0.138, SEAT = 0.66, SH_Y = 1.53, NECK_Y = 1.66;
  const UA = 0.31, FA = 0.35, ARM = UA + FA, TH = 0.42, SHIN = 0.46;
  /* LOD: new Kid(look, {lod:1}) builds every shape with about half of the triangles (same rig, same API, 12 draw calls),
     for secondary kids. new Kid(look, {lod:2}) is the far kid: about 800 triangles in ONE mesh (2 draw calls with the
     shadow), see colorize2 / skin. LOD is only set while one kid's shapes are being built; the shared shapes are cached
     per level. */
  let LOD = 0;
  const G = (k, f) => E.geo("kid2." + (LOD ? "L" + LOD + "." : "") + k, f);
  const sstep = (a, b, x) => { x = U.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const lerp = U.lerp;

  /** A smooth surface from a function: fn(u, v, out) sets a point for u, v in 0..1. Normals come from the function
      itself (no seams), and always point away from the middle of the shape. o.vs = the v value of each row. */
  function surf(nu, nv, fn, o) {
    o = o || {};
    if (LOD && !o.vs && !o.raw) { const k = LOD > 1 ? 0.4 : 0.62; nu = nu <= 2 ? nu : Math.max(LOD > 1 ? 4 : 5, Math.round(nu * k)); nv = nv <= 2 ? nv : Math.max(3, Math.round(nv * k)); }
    const P = [], N = [], T = [], I = [], p = new V3(), a = new V3(), b = new V3(), c = new V3(), n = new V3(), e = 0.004;
    const nrm = (u, v) => { fn(u + e, v, a); fn(u - e, v, b); a.sub(b); fn(u, Math.min(1, v + e), b); fn(u, Math.max(0, v - e), c); b.sub(c); return n.crossVectors(b, a); };
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = o.vs ? o.vs[j] : j / nv;
      nrm(u, v); if (n.lengthSq() < 1e-16) nrm(u, v < 0.5 ? v + 0.04 : v - 0.04);
      n.normalize(); fn(u, v, p);
      P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); T.push(u, 1 - v); cx += p.x; cy += p.y; cz += p.z;
    }
    const cnt = P.length / 3; let s = 0;
    if (o.center) { cx = o.center[0]; cy = o.center[1]; cz = o.center[2]; } else { cx /= cnt; cy /= cnt; cz /= cnt; }
    for (let i = 0; i < cnt; i++) s += N[i * 3] * (P[i * 3] - cx) + N[i * 3 + 1] * (P[i * 3 + 1] - cy) + N[i * 3 + 2] * (P[i * 3 + 2] - cz);
    const flip = s < 0; if (flip) for (let i = 0; i < N.length; i++) N[i] = -N[i];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const A = j * (nu + 1) + i, B = A + nu + 1; if (flip) I.push(A, A + 1, B, A + 1, B + 1, B); else I.push(A, B, A + 1, A + 1, B, B + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2));
    g.setIndex(I); return g;
  }
  /** A round tube from rings [y, rx, rz (default rx), z offset, x offset], listed along the tube. Radius 0 closes an end. */
  function tube(nu, R, mod, o) {
    const n = R.length - 1;
    return surf(nu, n, (u, v, out) => {
      const t = U.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i, A = R[i], B = R[i + 1], ph = (u - 0.5) * TAU;
      const az = A[2] == null ? A[1] : A[2], bz = B[2] == null ? B[1] : B[2];
      out.set(lerp(A[1], B[1], f) * Math.sin(ph) + lerp(A[4] || 0, B[4] || 0, f), lerp(A[0], B[0], f), lerp(az, bz, f) * Math.cos(ph) + lerp(A[3] || 0, B[3] || 0, f));
      if (mod) mod(out, ph);
    }, o);
  }
  const ball = (w, h) => G("ball" + w + "x" + h, () => LOD > 1 ? new THREE.SphereGeometry(1, Math.max(4, Math.round(w * 0.45)), 3) : LOD ? new THREE.SphereGeometry(1, Math.max(5, Math.round(w * 0.62)), Math.max(4, Math.round(h * 0.62))) : new THREE.SphereGeometry(1, w, h));
  const box = () => G("box", () => new THREE.BoxGeometry(1, 1, 1));
  /** A fluffy (lumpy) ball or ring for fur trim and pom-poms. */
  const fluffBall = () => G("fluffBall", () => surf(8, 5, (u, v, out) => { const th = v * Math.PI, ph = (u - 0.5) * TAU, r = 1 + 0.13 * Math.sin(ph * 4 + th * 3) * Math.sin(th * 5); out.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)).multiplyScalar(r); }));
  const ring = (key, R, t, sy, lump, nu, nv) => G("ring." + key, () => surf(nu || 16, nv || 6, (u, v, out) => {
    const ph = (u - 0.5) * TAU, ps = v * TAU, tt = t * (1 + (lump || 0) * Math.sin(ph * 9 + ps * 2) * Math.cos(ps * 3 + ph * 4));
    out.set((R + tt * Math.cos(ps)) * Math.sin(ph), tt * Math.sin(ps) * (sy || 1), (R + tt * Math.cos(ps)) * Math.cos(ph));
  }));

  /* ----- head ----- */
  const NOSE_EL = -0.192, NOSE = new V3(0, Math.sin(NOSE_EL), Math.cos(NOSE_EL));   // where drawFace puts the nose
  /** Unit direction -> point on the head. Girls: softer cheeks, a smaller chin. Boys: a slightly wider jaw. */
  function headPt(d, girl, face) {
    const y = d.y, t = y < 0 ? -y : 0, az = Math.atan2(d.x, d.z), el = Math.asin(U.clamp(y, -1, 1));
    let r = 1 + (girl ? 0.05 : 0.03) * Math.exp(-Math.pow(el + 0.42, 2) / 0.06) * Math.exp(-Math.pow(Math.abs(az) - 0.72, 2) / 0.22);
    if (face) { const c = d.dot(NOSE); if (c > 0.8) { const a = Math.acos(Math.min(1, c)); r += 0.075 * Math.exp(-a * a / 0.02); } }
    const sx = 1 - (girl ? 0.27 : 0.17) * Math.pow(t, 1.6), sz = 1 - 0.08 * t;
    return d.set(d.x * sx * r, y * (y > 0 ? 1.03 : girl ? 0.97 : 0.95) * r, d.z * sz * r * 0.97).multiplyScalar(HR);
  }
  const dir = (out, th, ph) => out.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
  const headGeo = (girl) => G("head" + girl, () => surf(LOD > 1 ? 10 : 24, LOD > 1 ? 6 : 13, (u, v, out) => { headPt(dir(out, v * Math.PI, (u - 0.5) * TAU), girl, true); }, { raw: LOD > 1 }));
  const faceGeo = (girl) => G("face" + girl, () => surf(14, 10, (u, v, out) => { headPt(dir(out, 0.92 + v * 1.17, (u - 0.5) * 1.56), girl, true).multiplyScalar(1.012); }));

  /* ----- hair -----
     A style = a thick shell over the skull (its edge is the hairline, different all around the head) plus a few
     extra shapes (spikes, buns, a tail, braids). Angles: ph = around the head (0 = front), th = down from the top. */
  function knots(x, K) {
    if (x <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) if (x <= K[i][0]) { const t = (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (1 - Math.cos(t * Math.PI)) / 2; }
    return K[K.length - 1][1];
  }
  const lumps = (ph, th) => Math.sin(ph * 7 + th * 5) * Math.sin(th * 9 + ph * 2) * Math.min(1, th * 2.5);
  /* e: hairline (th) at the front, temple, in front of the ear, over the ear, behind the ear, nape.
     t: thickness at the fringe, on top, at the sides, at the back (in head radii). k: how thick the edge stays.
     gr: [depth, count, twist] of the strand grooves. sweep: side-swept fringe. part: a center part. lump: curls.
     drop: hair hanging below the hairline at the sides and back = [side length, extra back length, where it starts]. */
  const HS = {
    /* Front hairlines sit about a tenth of the head's height above the brows (the brows are near th 1.25): any higher
       and a style reads as a bald forehead from the front, where the games' cameras look from. */
    short: { e: [1.08, 1.17, 1.42, 1.3, 1.82, 2.02], t: [0.11, 0.16, 0.07, 0.09], k: 0.7, gr: [0.014, 7, 2], sweep: 0.09 },
    buzz: { e: [1.07, 1.15, 1.38, 1.28, 1.75, 1.95], t: [0.036, 0.04, 0.032, 0.034], k: 1, gr: [0, 1, 0] },
    spiky: { e: [1.03, 1.13, 1.4, 1.3, 1.8, 2.0], t: [0.1, 0.11, 0.06, 0.08], k: 0.7, gr: [0.012, 7, 0] },
    curly: { e: [1.04, 1.18, 1.5, 1.45, 1.9, 2.08], t: [0.17, 0.2, 0.16, 0.17], k: 0.8, gr: [0, 1, 0], lump: 0.07 },
    /* afro: a smooth round cap, with overlapping balls on top of it for the soft cloud outline (see hairParts) */
    afro: { e: [1.02, 1.24, 1.72, 1.8, 2.02, 2.12], t: [0.16, 0.26, 0.22, 0.24], k: 0.6, gr: [0, 1, 0], nu: 12, nS: 5 },
    long: { e: [0.98, 1.24, 1.75, 1.95, 2.0, 2.0], t: [0.1, 0.13, 0.1, 0.1], k: 0.75, gr: [0.012, 9, 0], part: 1, drop: [0.5, 0.24, 0.85], curl: 0.16, flare: 0.04 },
    bob: { e: [1.14, 1.2, 1.7, 1.9, 1.95, 1.95], t: [0.12, 0.15, 0.13, 0.13], k: 0.85, gr: [0.012, 9, 0], drop: [0.21, 0, 0.9], curl: 0.24, flare: 0.09 },
    ponytail: { e: [1.05, 1.14, 1.42, 1.32, 1.85, 2.02], t: [0.09, 0.1, 0.06, 0.07], k: 0.75, gr: [0.012, 9, 0], sweep: 0.08 },
    buns: { e: [1.02, 1.15, 1.42, 1.32, 1.85, 2.02], t: [0.08, 0.09, 0.06, 0.07], k: 0.75, gr: [0.01, 9, 0], part: 1 },
    braids: { e: [1.0, 1.18, 1.5, 1.5, 1.9, 2.02], t: [0.09, 0.1, 0.08, 0.08], k: 0.75, gr: [0.01, 9, 0], part: 1 }
  };
  function shellGeo(style, girl) {
    const o = HS[style];
    return G("hair." + style + girl, () => {
      const K = [0, 0.8, 1.22, 1.57, 1.95, Math.PI].map((x, i) => [x, o.e[i]]), d = new V3(), t = o.t;
      const edge = (ph) => knots(Math.abs(ph), K) + (o.sweep ? o.sweep * Math.sin(ph * 1.7 + 0.4) * sstep(1.2, 0.3, Math.abs(ph)) : 0) + (o.scal ? o.scal * Math.sin(ph * 7) : 0);
      const drop = (ph) => (o.drop ? o.drop[0] * sstep(o.drop[2], o.drop[2] + 0.5, Math.abs(ph)) + o.drop[1] * sstep(1.9, 2.7, Math.abs(ph)) : 0);
      const far = LOD > 1, nS = far ? 4 : o.nS || (o.drop ? 7 : 8), nH = o.drop ? (far ? 2 : 4) : 1, vl = o.drop ? 0.6 : 0.88, vs = [];
      for (let i = 0; i <= nS; i++) vs.push(i / nS * vl);
      for (let i = 1; i <= nH; i++) vs.push(vl + (1 - vl) * i / nH);
      return surf(far ? 10 : o.nu || 22, nS + nH, (u, v, out) => {
        const ph = (u - 0.5) * TAU, a = Math.abs(ph), k = Math.min(1, v / vl), th = k * edge(ph), s = v > vl ? (v - vl) / (1 - vl) : 0;
        const side = a < 0.8 ? lerp(t[0], t[2], sstep(0, 0.8, a)) : lerp(t[2], t[3], sstep(1.2, 2.4, a));
        let T = lerp(t[1], side, sstep(0.45, 1.35, th));
        if (o.lump) T += o.lump * lumps(ph, th);
        T += o.gr[0] * Math.sin(ph * o.gr[1] + th * o.gr[2]) * Math.min(1, th * 2);
        if (o.part) T -= 0.04 * Math.exp(-ph * ph / 0.012) * sstep(0.1, 0.5, th);
        T *= 1 - (1 - o.k) * k * k * k;
        const dr = drop(ph), w = sstep(0, 0.12, dr);
        T *= 1 - s * (1 - w);                       // no hanging hair here: the edge closes down to the skin
        headPt(dir(out, th, ph), girl, false).multiplyScalar(1 + T);
        if (s > 0 && dr > 0) { const q = 1 + (o.flare || 0) * Math.sin(Math.PI * s) - (o.curl || 0) * s * s; out.y -= dr * s; out.x *= q; out.z *= q; }
        if (o.off) { out.x += o.off[0]; out.y += o.off[1]; out.z += o.off[2]; }
      }, { vs });
    });
  }
  /** A part sitting on the head at direction (ph, th), r head radii out, its y axis pointing outward (plus lean). */
  function onHead(geo, ph, th, r, scale, lean) {
    const d = dir(new V3(), th, ph), up = d.clone(), s = scale == null ? 1 : scale;
    if (lean) up.add(new V3(lean[0], lean[1], lean[2])).normalize();
    d.multiplyScalar(HR * r);
    return { g: geo, m: new THREE.Matrix4().compose(d, new THREE.Quaternion().setFromUnitVectors(E.UP, up), typeof s === "number" ? new V3(s, s, s) : new V3(s[0], s[1], s[2])), o: [d.x, d.y, d.z] };
  }
  const spikeGeo = () => G("spike", () => { const g = new THREE.ConeGeometry(0.14, 0.27, LOD > 1 ? 4 : 7, 1, true); g.translate(0, 0.08, 0); return g; });
  /* The ponytail: a tube along a curve. A short high tail that lifts a little above the crown, swells, then hangs down
     close behind the head to about chin height and ends ROUND (a longer or higher one reads as a huge S from the side;
     a needle tip reads as a wedge from behind, the snowball fight's view). Its lower half swings well out to one side,
     so it shows past the head outline from the front and 3/4 front (a tail hidden behind the head reads as short hair),
     and it is thick from the root on (flat across the back), so from behind it is a full tail, not a thin strand. low: comes out under a beanie and lies
     toward the shoulder. Shading is baked in (a "color" attribute, E.merge multiplies it in): light along the outer
     ridge, dark at the root, the rims and underneath, so the tail has volume against hair of the same color. */
  const TAIL = [[0.27, -0.27], [0.55, -0.5], [0.1, -0.64], [-0.35, -0.39]], TAIL_LOW = [[-0.14, -0.33], [-0.2, -0.6], [-0.42, -0.62], [-0.64, -0.4]];
  const tailAt = (low, v, out) => {
    const P = low ? TAIL_LOW : TAIL, m = 1 - v, b = (k) => m * m * m * P[0][k] + 3 * m * m * v * P[1][k] + 3 * m * v * v * P[2][k] + v * v * v * P[3][k];
    return out.set(low ? 0.26 * sstep(0.15, 1, v) : 0.03 + 0.35 * sstep(0.1, 0.8, v), b(0), b(1));
  };
  const TAIL_CAP = 0.87;      // the last part of the curve is the round end
  const tailR = (v) => (0.105 + 0.07 * sstep(0.04, 0.4, v)) * (1 - 0.3 * Math.pow(sstep(0.45, 1, v), 1.3)) * (v > TAIL_CAP ? Math.sqrt(Math.max(0, 1 - Math.pow((v - TAIL_CAP) / (1 - TAIL_CAP), 2))) : 1);
  const tailGeo = (low) => G("tail4" + (low ? "L" : ""), () => {
    const c = new V3(), a = new V3(), b = new V3(), t = new V3(), nu = LOD > 1 ? 4 : LOD ? 7 : 10, nB = LOD > 1 ? 3 : LOD ? 6 : 9, vs = [];
    for (let i = 0; i <= nB; i++) vs.push(i / nB * TAIL_CAP);
    (LOD ? [0.95, 1] : [0.925, 0.97, 1]).forEach((v) => vs.push(v));
    const g = surf(nu, vs.length - 1, (u, v, out) => {
      v = U.clamp(v, 0, 1);
      tailAt(low, v, c); tailAt(low, Math.min(1, v + 0.01), a); tailAt(low, Math.max(0, v - 0.01), b); a.sub(b);
      const l = Math.hypot(a.y, a.z) || 1, r = tailR(v), ph = u * TAU;
      t.set(0, -a.z / l, a.y / l);       // across the curve, toward the outside of its bend
      out.set(c.x + Math.cos(ph) * r * 1.3, c.y + Math.sin(ph) * r * 0.94 * t.y, c.z + Math.sin(ph) * r * 0.94 * t.z);
    }, { vs });
    const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = 1 - uv.getY(i), s = Math.sin(u * TAU);
      const k = (0.84 + 0.2 * s + 0.3 * Math.exp(-Math.pow((v - 0.5) / 0.22, 2)) * Math.max(0, s) + (LOD > 1 ? 0 : 0.05 * Math.sin(u * TAU * 3 + v * 4))) * (0.66 + 0.34 * sstep(0, 0.16, v)) * (1 - 0.14 * sstep(0.75, 1, v));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });
  /* the hair shell of a ponytail, with a soft shadow where the tail lies on it (so the tail stands out from behind) */
  const tailShellGeo = (girl, low) => G("hair.ponytail.sh" + girl + (low ? "L" : ""), () => {
    const g = shellGeo("ponytail", girl).clone(), pos = g.attributes.position, col = new Float32Array(pos.count * 3), p = new V3(), c = new V3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i); let d = 9;
      for (let j = 1; j <= 12; j++) { const v = j / 12; d = Math.min(d, tailAt(low, v, c).distanceTo(p) - tailR(Math.min(v, TAIL_CAP)) * 1.1); }
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.6 + 0.4 * sstep(-0.02, 0.19, d);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });
  const braidGeo = (s) => G("braid" + s, () => surf(6, 9, (u, v, out) => {
    v = U.clamp(v, 0, 1);
    const ph = u * TAU, r = v > 0.98 ? 0.002 : 0.088 * (1 - 0.3 * v) * (1 + 0.3 * Math.abs(Math.sin(v * Math.PI * 4.5))) * (v > 0.84 ? 0.75 : 1);
    out.set(s * lerp(0.375, 0.3, v) + Math.cos(ph) * r, lerp(-0.1, -0.76, v), lerp(-0.03, 0.2, v * v) + Math.sin(ph) * r);
  }));
  /** Everything of a hair style: [{g, m | p/s/r, o: offset for the color pattern, acc: true = trim color (hair ties)}]. */
  function hairParts(style, girl, hat) {
    const a = [{ g: shellGeo(style, girl) }], b9 = ball(9, 6), b7 = ball(7, 5), b6 = ball(6, 4), far = LOD > 1;   // far kids ({lod:2}): the big shapes only
    /* fringe: flat locks lying over the hairline (they bring the hair down onto the forehead) */
    const fringe = (list, lean) => !far && list.forEach(([ph, th, s]) => a.push(onHead(b7, ph, th, 1.1, s, lean || [0.5, 0, 0.3])));
    if (style === "short") fringe([[-0.44, 1.02, [0.17, 0.07, 0.1]], [0.05, 0.98, [0.19, 0.08, 0.11]], [0.52, 1.04, [0.16, 0.07, 0.1]]]);
    if (style === "spiky") [[0, 0.72, 1.05, 0.5], [0.6, 0.66, 1, 0.4], [-0.6, 0.66, 1, 0.4], [0, 0.28, 1.2, 0.3], [1.0, 0.4, 1.05, 0.2], [-1.0, 0.4, 1.05, 0.2], [1.6, 0.8, 0.9, 0], [-1.6, 0.8, 0.9, 0], [2.4, 0.55, 1, 0], [-2.4, 0.55, 1, 0], [Math.PI, 0.95, 0.9, 0], [Math.PI, 0.3, 1.05, 0], [2.7, 1.3, 0.8, 0], [-2.7, 1.3, 0.8, 0]]
      .forEach(([ph, th, s, fw], i) => { if (!far || i < 8 || i === 10) a.push(onHead(spikeGeo(), ph, th, 1.04, [1, s, 1], [0, 0.2, fw + 0.25])); });
    if (style === "curly" && !far) [[0.05, 0.98, 0.15], [0.55, 1.06, 0.14], [-0.5, 1.04, 0.14], [1.05, 1.24, 0.125], [-1.05, 1.24, 0.125], [2.7, 1.95, 0.14], [-2.7, 1.95, 0.14], [0.8, 0.45, 0.15]]
      .forEach(([ph, th, r]) => a.push(onHead(b6, ph, th, 1.1, r)));
    if (style === "ponytail") {
      /* the hair tie is a bow in the trim color: two loops standing above the crown, so a ponytail reads from the front
         and on portraits too (the far kid keeps the loops, as two tiny shapes); under a beanie it sits at the nape */
      const low = hat === "beanie", by = low ? -0.17 : 0.455, bz = low ? -0.43 : -0.28;
      a[0] = { g: tailShellGeo(girl, low) };
      a.push({ g: tailGeo(low) }); if (!far) a.push({ g: ring("tie", 0.085, 0.036, 1, 0, 7, 4), p: low ? [0, -0.16, -0.405] : [0, 0.335, -0.345], r: [low ? -1.35 : -0.78, 0, 0], acc: true });
      [-1, 1].forEach((s) => a.push({ g: b7, p: [s * (low ? 0.115 : 0.15), by, bz], s: low ? [0.1, 0.07, 0.045] : [0.14, 0.1, 0.055], r: [low ? -0.25 : 0.3, s * (low ? 0.5 : 0.25), s * (low ? -0.2 : 0.42)], acc: true }));
      fringe([[-0.38, 1.0, [0.17, 0.062, 0.11]], [0.3, 0.97, [0.18, 0.066, 0.11]]], [0.22, 0, 0.35]);
    }
    /* afro: overlapping balls over the round cap. [around, down from the top, how far out (head radii), size] */
    /* under a beanie only the low side and back balls stay (a little smaller and lower, clear of the cuff) */
    if (style === "afro" && hat === "beanie") [[1.75, 1.56, 0.93, 0.22], [-1.75, 1.56, 0.93, 0.22], [2.6, 1.62, 0.93, 0.24], [-2.6, 1.62, 0.93, 0.24]].forEach(([ph, th, r, s]) => a.push(onHead(b9, ph, th, r, s)));
    else if (style === "afro") [[0, 0.1, 0.98, 0.3], [0, 0.62, 0.97, 0.2], [0.6, 0.66, 0.96, 0.2], [-0.6, 0.66, 0.96, 0.2], [1.35, 0.8, 0.95, 0.27], [-1.35, 0.8, 0.95, 0.27],
      [1.75, 1.42, 0.93, 0.25], [-1.75, 1.42, 0.93, 0.25], [2.6, 0.8, 0.96, 0.29], [-2.6, 0.8, 0.96, 0.29], [2.6, 1.5, 0.93, 0.27], [-2.6, 1.5, 0.93, 0.27]]
      .forEach(([ph, th, r, s], i) => { if ((hat !== "earmuffs" || th !== 1.42) && (!far || i === 0 || i > 3)) a.push(onHead(b9, ph, th, r, s)); });     // earmuffs take the place of the two balls over the ears
    if (style === "buns") [-1, 1].forEach((s) => { a.push({ g: ball(8, 5), p: [s * 0.27, 0.35, -0.06], s: [0.175, 0.16, 0.175], o: [s * 0.27, 0.35, -0.06] }); if (!far) a.push({ g: ring("tie", 0.085, 0.034, 1, 0, 7, 4), p: [s * 0.215, 0.26, -0.05], r: [0, 0, -s * 0.55], s: 1.05, acc: true }); });
    if (style === "braids") [-1, 1].forEach((s) => { a.push({ g: braidGeo(s) }); if (!far) a.push({ g: b6, p: [s * 0.312, -0.655, 0.145], s: [0.062, 0.04, 0.062], acc: true }); });
    return a;
  }
  /** Vertex color for hair at a point in head space: darker underneath, a soft highlight band, faint strands. */
  function hairColor(hex, skin, mix) {
    const base = new THREE.Color(hex); if (skin) base.lerp(skin, mix == null ? 0.3 : mix);
    const hi = base.clone().lerp(WHITE, 0.3);
    return (o) => (c, x, y, z) => {
      if (o) { x += o[0]; y += o[1]; z += o[2]; }
      const r = Math.hypot(x, y, z) || 1, el = y / r, az = Math.atan2(x, z);
      const band = Math.exp(-Math.pow((el - 0.5) / 0.17, 2)) * (0.55 + 0.45 * Math.cos(az - 0.5));
      c.copy(base).multiplyScalar(0.72 + 0.24 * (el * 0.5 + 0.5) + 0.03 * Math.sin(az * 13 + y * 11)).lerp(hi, band * 0.55);
    };
  }

  /* ----- accessories: builders return E.merge parts in the space of an anchor (ACC.hat: kid.anchors.head,
     ACC.scarf: kid.anchors.neck). The kid merges them into its head / torso mesh (no extra draw calls); the shop
     can also show one alone: new THREE.Mesh(E.merge(ACC.hat.beanie(color)), E.vmat()). ----- */
  const FLUFF = 0xf6f8fc, FLUFF_D = 0xd5dded, BEANIE_TILT = -0.3;
  const beanieGeo = () => G("beanie", () => {
    const R = [[1.46, 1.05], [1.46, 1.17], [1.3, 1.18], [1.15, 1.17], [1.12, 1.125], [0.85, 1.125], [0.3, 1.16], [0, 1.19]], n = R.length - 1;
    return surf(14, n, (u, v, out) => { const t = U.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i; dir(out, lerp(R[i][0], R[i + 1][0], f), (u - 0.5) * TAU).multiplyScalar(HR * lerp(R[i][1], R[i + 1][1], f)); });
  });
  const ACC = {
    hat: {
      beanie(color) {
        const cuff = new THREE.Color(tint(color, 0.22)), body = new THREE.Color(color), top = HR * 1.19 + 0.07;
        return [
          { g: beanieGeo(), r: [BEANIE_TILT, 0, 0], f: (c, x, y, z) => { if (y < 0.2) c.copy(cuff).multiplyScalar(Math.floor((Math.atan2(x, z) + Math.PI) * 18 / TAU + 0.5) % 2 ? 0.86 : 1); else c.copy(body).multiplyScalar(0.86 + 0.3 * (y - 0.2)); } },
          { g: fluffBall(), c: FLUFF_D, c2: FLUFF, p: [0, top * Math.cos(BEANIE_TILT), top * Math.sin(BEANIE_TILT)], s: 0.115 }];
      },
      earmuffs(color) {
        const a = [{ g: G("muffBand", () => (LOD > 1 ? new THREE.TorusGeometry(HR * 1.2, 0.035, 3, 5, Math.PI) : new THREE.TorusGeometry(HR * 1.2, 0.03, 4, 12, Math.PI))), c: mul(color, 0.55), p: [0, -0.04, -0.02] }];
        [-1, 1].forEach((s) => { a.push({ g: fluffBall(), c: mul(color, 0.8), c2: tint(color, 0.15), p: [s * 0.45, -0.06, -0.02], s: [0.075, 0.155, 0.155] }); });
        return a;
      }
    },
    scarf: {
      striped(color) { return scarfParts(color, true); },
      plain(color) { return scarfParts(color, false); }
    }
  };
  function scarfParts(color, striped) {
    const A = new THREE.Color(color), B = new THREE.Color(striped ? (A.r + A.g + A.b > 2.5 ? 0xd93a48 : 0xfff3e0) : mul(color, 0.82));
    const wrap = (c, x, y, z) => { c.copy(Math.floor((Math.atan2(x, z) + Math.PI) * (striped ? 12 : 24) / TAU) % 2 ? B : A).multiplyScalar(y < 0 ? 0.86 : 1); };
    const tail = (c, x, y) => { c.copy(Math.floor((y + 0.5) * 2.999) % 2 ? B : A); };
    const tg = G("scarfTail", () => new THREE.BoxGeometry(1, 1, 1, 1, 3, 1));
    return LOD > 1 ? [{ g: ring("scarf", 0.19, 0.08, 0.85, 0, 12, 5), c: A.getHex(), p: [0, 0.05, 0.005], r: [0.1, 0, 0] }, { g: box(), c: B.getHex(), c2: A.getHex(), p: [-0.1, -0.17, 0.238], r: [-0.1, 0, 0.1], s: [0.115, 0.3, 0.04] }] : [
      { g: ring("scarf", 0.19, 0.074, 0.85, 0, 12, 5), f: wrap, p: [0, 0.05, 0.005], r: [0.1, 0, 0] },
      { g: tg, f: tail, p: [-0.1, -0.17, 0.238], r: [-0.1, 0, 0.1], s: [0.105, 0.3, 0.036] },
      { g: tg, f: tail, p: [-0.17, -0.12, 0.215], r: [-0.08, 0.3, -0.38], s: [0.1, 0.22, 0.034] }];
  }

  /* ----- body ----- */
  /* Torso outline [y, half width, half depth]. Girls: slightly narrower shoulders and waist, a little flare at the hem.
     Boys: slightly broader shoulders, straighter sides. */
  function torsoProf(style, girl) {
    const sh = girl ? 0.293 : 0.318, ch = girl ? 0.303 : 0.325, wa = girl ? 0.268 : 0.298, he = girl ? 0.322 : 0.312, long = style === "parka";
    const K = [[1.70, 0.12, 0.12], [1.655, 0.175, 0.15], [1.61, 0.25, 0.185], [1.55, sh + 0.01, 0.213], [1.44, ch, 0.238], [1.25, (ch + wa) / 2 + 0.004, 0.232], [1.07, wa, 0.222], [0.93, (wa + he) / 2 + 0.004, 0.232], [0.81, he, 0.243], [0.7, he + 0.014, 0.25]];
    return { sh, bot: long ? 0.7 : 0.81, at(y) { for (let i = 1; i < K.length; i++) if (y >= K[i][0]) { const f = (K[i - 1][0] - y) / (K[i - 1][0] - K[i][0]); return [lerp(K[i - 1][1], K[i][1], f), lerp(K[i - 1][2], K[i][2], f)]; } return [K[K.length - 1][1], K[K.length - 1][2]]; } };
  }
  const SEAMS = [1.47, 1.3, 1.13, 0.96];
  const quilted = (style) => style === "puffer" || style === "vest";
  function torsoGeo(style, girl) {
    return G("torso." + style + girl, () => {
      const P = torsoProf(style, girl); let ys = [1.70, 1.655, 1.61, 1.55];
      if (quilted(style)) ys = ys.concat([1.47, 1.43, 1.34, 1.3, 1.26, 1.17, 1.13, 1.09, 1.0, 0.96, 0.92, 0.86, 0.83, 0.81]);
      else if (style === "block") ys = ys.concat([1.44, 1.372, 1.368, 1.25, 1.07, 0.93, 0.845, 0.841, 0.81]);
      else if (style === "sporty") ys = ys.concat([1.44, 1.402, 1.398, 1.342, 1.338, 1.302, 1.298, 1.262, 1.258, 1.07, 0.93, 0.845, 0.841, 0.81]);
      else ys = ys.concat([1.44, 1.25, 1.09, 1.072, 1.068, 1.05, 0.93, 0.81, 0.7]);
      const R = ys.map((y) => { const p = P.at(y), puff = quilted(style) && y < 1.5 && y > 0.84 ? (SEAMS.includes(y) ? -0.008 : 0.02) : 0; return [y, p[0] + puff, p[1] + puff * 0.85]; });
      const b = P.at(P.bot); R.push([P.bot - 0.03, b[0] - 0.04, b[1] - 0.035]);
      return tube(14, R);
    });
  }
  const pelvisGeo = () => G("pelvis", () => tube(12, [[1.0, 0.255, 0.205], [0.9, 0.283, 0.23], [0.8, 0.272, 0.225], [0.72, 0.2, 0.17], [0.69, 0, 0]]));
  const neckGeo = () => G("neck", () => tube(8, [[1.84, 0.1], [1.64, 0.112]]));
  const collarGeo = () => G("collar", () => tube(12, [[1.69, 0.116], [1.752, 0.126], [1.762, 0.146], [1.715, 0.166, 0.158], [1.66, 0.178, 0.16]]));
  const zipGeo = (style, girl) => G("zip." + style + girl, () => { const P = torsoProf(style, girl), q = quilted(style) ? 0.026 : 0.012; return surf(2, 12, (u, v, out) => { const y = lerp(1.675, P.bot, U.clamp(v, 0, 1)); out.set((u - 0.5) * 0.052, y, P.at(y)[1] + q - Math.pow((u - 0.5) * 2, 2) * 0.01); }, { center: [0, 1.2, 0] }); });
  function upperGeo(style) {
    return G("upper." + style, () => {
      let R;
      if (style === "vest") R = [[0.09, 0], [0.07, 0.06], [0.02, 0.094], [-0.06, 0.098], [-0.28, 0.086], [-0.325, 0.066], [-0.34, 0]];
      else if (style === "puffer") R = [[0.115, 0], [0.095, 0.07], [0.05, 0.114], [-0.02, 0.126], [-0.1, 0.12], [-0.135, 0.103], [-0.17, 0.116], [-0.26, 0.108], [-0.325, 0.078], [-0.345, 0]];
      else if (style === "block") R = [[0.115, 0], [0.095, 0.07], [0.05, 0.112], [-0.02, 0.122], [-0.098, 0.114], [-0.102, 0.114], [-0.28, 0.098], [-0.33, 0.075], [-0.345, 0]];
      else if (style === "sporty") R = [[0.115, 0], [0.095, 0.07], [0.05, 0.112], [-0.02, 0.122], [-0.078, 0.117], [-0.082, 0.117], [-0.138, 0.111], [-0.142, 0.111], [-0.28, 0.098], [-0.33, 0.075], [-0.345, 0]];
      else R = [[0.115, 0], [0.095, 0.07], [0.05, 0.112], [-0.02, 0.122], [-0.15, 0.109], [-0.28, 0.098], [-0.33, 0.075], [-0.345, 0]];
      return tube(8, R);
    });
  }
  function foreGeo(style) {
    return G("fore." + style, () => {
      const k = style === "vest" ? 0.9 : 1, R = [[0.04, 0], [0.02, 0.07 * k], [-0.03, 0.097 * k]];
      if (style === "puffer") R.push([-0.1, 0.104], [-0.135, 0.09], [-0.17, 0.1]); else R.push([-0.13, 0.092 * k]);
      R.push([-0.25, 0.082 * k], [-0.252, 0.091], [-0.292, 0.089], [-0.3, 0.06]);
      return tube(8, R);
    });
  }
  /* Legs taper like real ones under snow pants (rings: [y, rx, rz, z offset]): a full thigh narrowing to the knee, a small
     kneecap bump to the front, a calf that swells a little to the back, and a clearly narrower ankle where the pants
     gather into the fur cuff. The boot, cuff heights (-0.263 / -0.321, see the colors) and joint spots are unchanged.
     {lod:1} keeps every 1.5th ring, so the shin's 4th ring must stay the ankle (or the cuff color runs up the leg). */
  const thighGeo = () => G("thigh", () => tube(8, [[0.07, 0], [0, 0.142], [-0.09, 0.152, 0.15], [-0.24, 0.136, 0.138, -0.004], [-0.345, 0.113, 0.116], [-0.4, 0.117, 0.121, 0.013], [-0.45, 0.086, 0.09, 0.008], [-0.47, 0]]));
  const shinGeo = () => G("shin", () => tube(8, [[0.05, 0], [0.02, 0.1, 0.102, 0.008], [-0.085, 0.119, 0.126, -0.008], [-0.24, 0.096, 0.098], [-0.262, 0.097], [-0.264, 0.134], [-0.29, 0.146], [-0.318, 0.136], [-0.322, 0.112], [-0.41, 0.12, 0.124, 0.006]],
    (p, ph) => { if (p.y < -0.263 && p.y > -0.32) { const k = 1 + 0.07 * Math.sin(ph * 5 + p.y * 60); p.x *= k; p.z *= k; } }));

  /* Far kid ({lod:2}) shapes: a few rings each, in the same joint spaces as the full shapes. */
  const RAW = { raw: true };
  function torso2Geo(style, girl) {
    return G("torso2." + style + girl, () => {
      const P = torsoProf(style, girl), ys = style === "block" ? [1.70, 1.61, 1.53, 1.372, 1.368, 1.07, 0.845, P.bot] : style === "sporty" ? [1.70, 1.61, 1.53, 1.41, 1.37, 1.33, 1.07, P.bot] : [1.70, 1.61, 1.53, 1.07, 0.85, P.bot];
      const R = ys.map((y) => { const p = P.at(y); return [y, p[0] + 0.01, p[1] + 0.01]; }), b = P.at(P.bot); R.push([P.bot - 0.03, b[0] - 0.04, b[1] - 0.035]);
      return tube(8, R, null, RAW);
    });
  }
  const pelvis2Geo = () => G("pelvis2", () => tube(6, [[1.0, 0.255, 0.205], [0.82, 0.278, 0.228], [0.72, 0.2, 0.17], [0.69, 0, 0]], null, RAW));
  const neck2Geo = () => G("neck2", () => tube(5, [[1.84, 0.1], [1.64, 0.112]], null, RAW));
  const upper2Geo = (vest) => G("upper2" + vest, () => { const k = vest ? 0.8 : 1; return tube(5, [[0.11, 0], [0.04, 0.108 * k], [-0.14, 0.116 * k], [-0.34, 0.09 * k]], null, RAW); });
  const fore2Geo = (vest) => G("fore2" + vest, () => { const k = vest ? 0.88 : 1; return tube(5, [[0.04, 0], [-0.02, 0.096 * k], [-0.25, 0.084 * k], [-0.262, 0.098], [-0.37, 0.102, 0.082], [-0.468, 0]], null, RAW); });
  const thigh2Geo = () => G("thigh2", () => tube(5, [[0.07, 0], [0, 0.144], [-0.2, 0.14], [-0.44, 0.112]], null, RAW));
  const shin2Geo = () => G("shin2", () => tube(5, [[0.05, 0], [-0.02, 0.12], [-0.25, 0.097], [-0.264, 0.146], [-0.321, 0.142], [-0.325, 0.118], [-0.45, 0.124]], null, RAW));
  const dotGeo = (half) => G("dot" + (half ? "H" : ""), () => { const g = half ? new THREE.CircleGeometry(1, 5, Math.PI, Math.PI) : new THREE.CircleGeometry(1, 6); g.rotateX(-Math.PI / 2); return g; });     // a flat spot, facing +y (onHead turns it outward)

  const kidMat = () => E.vmat({ side: THREE.DoubleSide, rim: 1.5, fill: 0.3, sparkle: false });
  /* Head (skin + hair) and face: brighter, warmer lighting so faces never look muddy (see E.soft skin). */
  const SKIN_FX = { rim: 1.1, fill: 0.55, skin: true };
  /* On the plain-Lambert tier (Fastest, or "auto" after it gives up the shader) there is no skin shader, so skin glows
     a little instead (emissive = skin color x a small factor): even light from every side, no extra draw calls.
     Face: emissiveMap = the face texture itself (ink stays dark). Head: a 2-texel mask picked by UV (skin vs hair). */
  let maskTex = null;
  const skinMask = () => { if (!maskTex) { maskTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1, THREE.RGBAFormat); maskTex.magFilter = maskTex.minFilter = THREE.NearestFilter; maskTex.needsUpdate = true; maskTex.userData = { shared: true }; } return maskTex; };
  const headMat = () => E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissiveMap: skinMask(), emissive: 0x000000 }), SKIN_FX);

  /* ---------- The Kid ---------- */
  const DUR = { cheer: 1.25, hop: 0.6, oops: 1.0, wave: 1.4, throw: 0.55, sad: 1.6, spin: 0.75, clap: 1.5, dance: 2.6, thumbsup: 1.5, snowangel: 3.2 };
  const EMOTES = ["wave", "cheer", "clap", "dance", "thumbsup", "hop", "snowangel"];
  const bendA = (a, b, d) => Math.acos(U.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  /* How far the foot is from the hip for a leg pointing a radians forward. crouch (0..1, kid.crouch) bends the knees more. */
  const legD = (a, crouch) => lerp((TH + SHIN) * (1 - 0.1 * Math.sin(U.clamp(a, 0, 1.2) * 1.3)) * (1 - 0.3 * (crouch || 0)), SEAT - 0.02, sstep(0.8, 1.2, a));
  /* The forward leg angle that keeps the boot flat on the ground (or on a ski / board) for a knee bend. */
  const flatA = (crouch) => { let a = 0.3; for (let i = 0; i < 3; i++) a = bendA(SHIN, TH, legD(a, crouch)); return a; };
  const POLE_L = 1.12, POLE_X = 0.4;      // ski poles (SD.Rides builds them to these numbers): grip to tip, half the gap between them
  class Kid {
    /** look: from LOOK options. opts.parent: where to add it (default the scene). opts.shadow: false = no blob shadow. */
    constructor(look, opts) {
      opts = opts || {};
      this.lod = opts.lod >= 2 ? 2 : opts.lod ? 1 : 0; const lod0 = LOD, far = this.lod > 1; LOD = this.lod;
      this.look = normLook(look);
      this.M = {};
      this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
      /* rig: lowers the hips when the kid sits (see solve) and solves knees/elbows right before drawing, so poses a
         game sets after update() still get bent limbs. */
      this.rig = new THREE.Group(); this.body.add(this.rig);
      const kid = this, mat = kidMat();
      this.rig.updateMatrixWorld = function (force) { kid.solve(); THREE.Object3D.prototype.updateMatrixWorld.call(this, force); if (kid.far) kid.skin(); };
      const mesh = (p) => { if (far) return null; const o = new THREE.Mesh(new THREE.BufferGeometry(), mat); p.add(o); return o; };
      /* far kid: the same rig (every joint is still there for poses, rides and anchors), but empty; one mesh shows it all */
      this.far = null; this.farM = null;
      if (far) { this.farM = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.body.add(this.farM); }
      const grp = (p, x, y, z) => { const o = new THREE.Group(); o.position.set(x || 0, y || 0, z || 0); p.add(o); return o; };
      // legs: legs[i] = the hip (games turn it); inside: thigh, then the knee with the shin and boot
      this.legs = []; this.legM = []; this.shinM = []; this.thighP = []; this.kneeP = [];
      [-1, 1].forEach((s) => { const hip = grp(this.rig, s * HIPX, HIP, 0), th = grp(hip), kn = grp(th, 0, -TH, 0); this.legs.push(hip); this.thighP.push(th); this.kneeP.push(kn); this.legM.push(mesh(th)); this.shinM.push(mesh(kn)); });
      this.torso = grp(this.rig); this.torsoM = mesh(this.torso);
      // arms: arms[i] = the shoulder (games turn it); inside: upper arm, then the elbow with the forearm and mitten
      this.arms = []; this.armM = []; this.foreM = []; this.upperP = []; this.elbowP = []; this.hands = {};
      [-1, 1].forEach((s) => {
        const sp = grp(this.torso, s * 0.31, SH_Y, 0), up = grp(sp), el = grp(up, 0, -UA, 0);
        this.arms.push(sp); this.upperP.push(up); this.elbowP.push(el); this.armM.push(mesh(up)); this.foreM.push(mesh(el));
        this.hands[s] = grp(sp, 0, -ARM, 0);
      });
      // head: one mesh for head + ears + hair + hat, one for the face texture
      const head = grp(this.torso, 0, HEAD_Y, 0); this.head = head;
      this.headM = mesh(head); this.faceM = null; this.faceCv = null; this.faceTex = null;
      if (!far) {
        this.headM.material = headMat();
        this.faceS = this.lod ? 1 : FS;      // {lod:1} kids: a 256x192 face (drawn bold, see drawFace far), so features do not shimmer away
        this.faceCv = document.createElement("canvas"); this.faceCv.width = FW * this.faceS; this.faceCv.height = FH * this.faceS;
        this.faceTex = new THREE.CanvasTexture(this.faceCv); this.faceTex.minFilter = THREE.LinearFilter; this.faceTex.generateMipmaps = false;
        this.M.face = E.soft(new THREE.MeshLambertMaterial({ map: this.faceTex, emissiveMap: this.faceTex, emissive: 0x000000 }), SKIN_FX);
        this.M.head = this.headM.material;
        this.faceM = new THREE.Mesh(faceGeo(false), this.M.face); head.add(this.faceM);
      }
      this.shadow = opts.shadow !== false ? E.blobShadow(0.52) : null; if (this.shadow) this.root.add(this.shadow);
      // anchors for shop items (hats, scarves, backpacks...). A game that puts its own scarf on the neck hides ours.
      const back = grp(this.torso, 0, 1.3, -0.27), neck = grp(this.torso, 0, NECK_Y, 0);
      ["add", "remove"].forEach((fn) => { neck[fn] = function () { THREE.Object3D.prototype[fn].apply(this, arguments); kid.colorize(); return this; }; });
      this.anchors = { head, neck, back, hand: this.hands[1] };
      // state
      this.t = Math.random() * 9; this.walk = 0; this.goal = null; this.speed = 3.4;
      this.facing = 0; this.faceTarget = 0; this.act = null; this.expr = null; this.joy = false; this.blink = false; this.blinkT = U.rand(1.5, 4); this.poseHook = null;
      this.held = null; this.holdK = 0;       // a pose that stays (see pose())
      /* ride (see setRide): id, its meshes, the knee bend it asks for, and how the kid really moves (speed, turn rate) */
      this.ride = null; this.rideG = null; this.rideParts = []; this.poles = null; this.crouch = 0; this.crouchA = null; this.rv = { v: 0, om: 0, ph: 0, lift: 0, env: 0, px: 0, pz: 0, pf: 0, h: 0, lock: false };
      LOD = lod0;
      this.colorize(); this.redrawFace(); this.solve();
      (opts.parent || E.scene).add(this.root);
    }
    /** Rebuild the merged, vertex-colored meshes that the current look changes (each mesh remembers what it shows). */
    colorize() { const p = LOD; LOD = this.lod; try { if (this.lod > 1) this.colorize2(); else this.colorize0(); } finally { LOD = p; } }
    colorize0() {
      const L = this.look, girl = L.type === "girl", st = L.jacketStyle, P = torsoProf(st, girl), quilt = quilted(st);
      const skin = skinTone(L.skin), hair = LOOK.hairColors[L.hair], acc = LOOK.shirts[L.shirt], jk = LOOK.jackets[L.jacket], pants = LOOK.pants[L.pants], boot = LOOK.boots[L.boots], mit = LOOK.mittens[L.mittens];
      const jkD = mul(jk, 0.72), jkL = tint(jk, 0.14), cJ = new THREE.Color(jk), cA = new THREE.Color(acc), cD = new THREE.Color(jkD), cP = new THREE.Color(pants), cB = new THREE.Color(boot), cF = new THREE.Color(FLUFF), tmp = new THREE.Color();
      const set = (list, key, make) => { if (list[0].userData.key === key) return; const r = make(), g = r.isBufferGeometry ? r : E.merge(r); new Set(list.map((m) => m.geometry)).forEach((old) => old.dispose()); list.forEach((m) => { m.geometry = g; m.userData.key = key; }); };
      const seam = (c, y, list, w) => { let d = 9; for (let i = 0; i < list.length; i++) d = Math.min(d, Math.abs(y - list[i])); c.multiplyScalar(0.78 + 0.22 * sstep(0, w, d)); };
      // legs: snow pants, then fur cuff + boot with sole and laces (both sides share one geometry)
      set(this.legM, "t" + pants, () => [{ g: thighGeo(), f: (c, x, y, z) => { c.copy(cP).multiplyScalar(0.84 + 0.16 * sstep(-0.47, 0.07, y) + 0.05 * Math.exp(-Math.pow((y + 0.4) / 0.04, 2)) * sstep(0, 0.1, z)); } }]);   // a soft light spot on the kneecap
      set(this.shinM, "s" + pants + "|" + boot, () => [
        { g: shinGeo(), f: (c, x, y) => { if (y > -0.263) c.copy(cP).multiplyScalar(0.72 + 0.14 * sstep(-0.26, 0, y)); else if (y > -0.321) c.copy(cF).multiplyScalar(0.9 + 0.1 * sstep(-0.32, -0.27, y)); else c.copy(cB).multiplyScalar(0.92); } },
        { g: ball(8, 5), c: mul(boot, 0.8), c2: tint(boot, 0.12), p: [0, -0.4, 0.07], s: [0.128, 0.078, 0.205] },
        { g: G("sole", () => new THREE.CylinderGeometry(1, 1, 1, 8)), c: mul(boot, 0.42), p: [0, -0.4425, 0.07], s: [0.133, 0.035, 0.212] },
        { g: box(), c: tint(boot, 0.6), p: [0, -0.333, 0.142], r: [0.45, 0, 0], s: [0.1, 0.016, 0.03] }]);
      // torso: pelvis, neck, jacket by style, zip, collar or fur hood, pockets, scarf
      const scarf = L.scarf !== "none" && !this.anchors.neck.children.length;
      const jf = (c, x, y) => {
        if (quilt) { if (y < 0.835) c.copy(cD); else if (y < 1.5) seam(c, y, SEAMS, 0.04); }
        else if (st === "block") { if (y > 1.37) c.copy(cA).multiplyScalar(0.9 + 0.3 * (y - 1.37)); else if (y < 0.843) c.copy(cD); }
        else if (st === "sporty") { if (y < 1.4 && y > 1.34) c.copy(cA); else if (y < 1.3 && y > 1.26) c.copy(tmp.copy(cA).lerp(WHITE, 0.6)); else if (y < 0.843) c.copy(cD); }
        else if (y < 1.07 && y > 1.05) c.copy(cD);
      };
      set([this.torsoM], [L.type, st, jk, acc, pants, L.skin, scarf ? L.scarf : ""].join("|"), () => {
        const q = quilt ? 0.026 : 0.012, T = [
          { g: pelvisGeo(), c: mul(pants, 0.8), c2: pants },
          { g: neckGeo(), c: tmp.copy(skin).multiplyScalar(0.9).getHex() },
          { g: torsoGeo(st, girl), c: mul(jk, 0.86), c2: jkL, f: jf },
          { g: zipGeo(st, girl), c: jkD },
          { g: box(), c: 0xc4cad6, p: [0, 1.625, P.at(1.625)[1] + q + 0.009], s: [0.03, 0.05, 0.018] }];
        if (st === "parka") {
          T.push({ g: ring("fur", 0.215, 0.07, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.635 : 1.675, -0.025], r: [0.2, 0, 0], s: scarf ? 1.2 : 1 });
          T.push({ g: ball(9, 6), c: mul(jk, 0.78), c2: jk, p: [0, 1.5, -0.275], s: [0.24, 0.19, 0.12] });
        } else T.push({ g: collarGeo(), f: (c, x, y, z) => { if (Math.hypot(x, z) < 0.14) c.copy(cA).multiplyScalar(0.8); else c.copy(cJ).lerp(WHITE, 0.14); } });
        [-1, 1].forEach((s) => {
          const y = st === "parka" ? 0.92 : 0.99, p = P.at(y), ph = 0.62, x = p[0] * Math.sin(ph), z = p[1] * Math.cos(ph) + q - 0.002, ry = Math.atan2(Math.sin(ph) / p[0], Math.cos(ph) / p[1]);
          if (st === "parka") { T.push({ g: box(), c: jkL, p: [s * x, y, z], r: [0, s * ry, 0], s: [0.14, 0.09, 0.022] }); T.push({ g: ball(7, 5), c: jkD, p: [s * x * 1.02, y + 0.012, z + 0.012], s: 0.016 }); }
          else T.push({ g: box(), c: jkD, p: [s * x, y, z], r: [0, s * ry, -s * 0.32], s: [0.13, 0.024, 0.022] });
        });
        if (scarf) ACC.scarf[L.scarf](acc).forEach((pt) => { const p = (pt.p || [0, 0, 0]).slice(); p[1] += NECK_Y; T.push(Object.assign({}, pt, { p })); });
        return T;
      });
      // arms: sleeve (upper arm), then forearm with knit cuff and mitten (both sides share one geometry)
      const sleeve = st === "vest" ? cA : cJ;
      set(this.armM, [st, jk, acc].join("|"), () => [{ g: upperGeo(st), f: (c, x, y) => {
        c.copy(sleeve).multiplyScalar(0.84 + 0.5 * sstep(-0.35, 0.12, y) * 0.36);
        if (st === "puffer") seam(c, y, [-0.135], 0.035); else if (st === "block" && y > -0.1) c.copy(cA).multiplyScalar(0.95 + 0.1 * sstep(-0.1, 0.1, y)); else if (st === "sporty" && y < -0.08 && y > -0.14) c.copy(cA);
      } }]);
      set(this.foreM, [st, jk, acc, mit].join("|"), () => [
        { g: foreGeo(st), f: (c, x, y) => { if (y < -0.251) c.copy(st === "vest" ? cA : cD).multiplyScalar(st === "vest" ? 0.7 : 1); else { c.copy(sleeve).multiplyScalar(0.8 + 0.1 * sstep(-0.25, 0.03, y)); if (st === "puffer") seam(c, y, [-0.135], 0.035); } } },
        { g: ball(7, 5), c: mul(mit, 0.82), c2: tint(mit, 0.1), p: [0, -0.362, 0.004], s: [0.088, 0.106, 0.074] },
        { g: ball(5, 3), c: mul(mit, 0.9), p: [0, -0.335, 0.072], r: [0.5, 0, 0], s: [0.04, 0.056, 0.04] }]);
      this.arms.forEach((a, i) => { a.position.x = (i ? 1 : -1) * (P.sh - 0.004); });
      // head + ears + hair + hat
      set([this.headM], [L.type, L.skin, hair, L.hairStyle, L.hat, acc, L.jacket].join("|"), () => this.buildHead());
      if (this.faceM.geometry !== faceGeo(girl)) this.faceM.geometry = faceGeo(girl);
      this.skinGlow();
    }
    /** The head as one merged geometry: skin (+ ears), hair, hat. A hat presses the hair down. */
    buildHead() {
      const L = this.look, girl = L.type === "girl", skin = skinTone(L.skin), hair = LOOK.hairColors[L.hair], acc = LOOK.shirts[L.shirt], tmp = new THREE.Color();
      let nSkin = 0, nHair = 0;
      const hg = headGeo(girl), eg = ball(8, 6), Hd = [{ g: hg, c: skin.getHex() }];
      {
        const ears = LOD < 2 && HS[L.hairStyle].e[3] < 1.6;      // long styles cover the ears
        if (ears) [-1, 1].forEach((s) => Hd.push({ g: eg, c: tmp.copy(skin).multiplyScalar(0.88).getHex(), c2: skin.getHex(), p: [s * HR * 0.95, -0.07, -0.03], r: [0, s * 0.35, 0], s: [0.04, 0.088, 0.06] }));
        nSkin = hg.attributes.position.count + (ears ? 2 : 0) * eg.attributes.position.count; nHair = nSkin;
        /* hair ties and bows take the trim color; a near-white one would vanish against snow, so it takes the jacket color */
        const pale = (h) => { const q = tmp.set(h); return Math.max(q.r, q.g, q.b) > 0.8 && Math.min(q.r, q.g, q.b) > 0.62; }, jkc = LOOK.jackets[L.jacket], tie = !pale(acc) ? acc : !pale(jkc) ? jkc : 0xe8507a;
        const hf = hairColor(hair, L.hairStyle === "buzz" ? skin : null, L.hairStyle === "buzz" ? 0.14 : 0.3);
        hairParts(L.hairStyle, girl, L.hat).forEach((pt) => { nHair += pt.g.attributes.position.count; Hd.push(pt.acc ? Object.assign({ c: mul(tie, 0.74), c2: tie }, pt) : Object.assign({ f: hf(pt.o || pt.p) }, pt)); });
        if (L.hat !== "none") ACC.hat[L.hat](acc).forEach((pt) => Hd.push(pt));
      }
      const g = E.merge(Hd);
      {
        const uv = g.attributes.uv, pos = g.attributes.position, v = new V3();
        // UVs pick the glow mask: skin (head + ears) = white texel, everything else = black texel
        for (let i = 0; i < uv.count; i++) uv.setXY(i, i < nSkin ? 0.25 : 0.75, 0.5);
        // a hat presses the hair down: nothing pokes through
        const ay = Math.cos(BEANIE_TILT), az = Math.sin(BEANIE_TILT), lim = HR * (LOD > 1 ? 0.84 : 1.045), lim2 = HR * 1.16;     // far kid: coarse shapes, so the hair goes well inside
        if (L.hat !== "none") for (let i = nSkin; i < nHair; i++) {
          v.fromBufferAttribute(pos, i); const l = v.length();
          if (L.hat === "beanie") {
            const h = v.y * ay + v.z * az; if (h > 0.02 && l > lim) v.multiplyScalar(lerp(1, lim / l, sstep(0.02, 0.07, h)));
            else if (L.hairStyle === "curly" && l > lim2) v.multiplyScalar((lim2 + (l - lim2) * 0.35) / l);     // big curls tuck in under the cuff instead of flaring out
          }
          else {
            if (Math.abs(v.z + 0.02) < 0.075 && v.y > -0.04 && l > lim2) v.multiplyScalar(lim2 / l);
            if (Math.hypot(v.y + 0.06, v.z + 0.02) < 0.17 && Math.abs(v.x) > 0.405) v.x = Math.sign(v.x) * 0.405;
          }
          pos.setXYZ(i, v.x, v.y, v.z);
        }
      }
      return g;
    }
    /* ---------- The far kid ({lod:2}) ----------
       Everything the look shows (skin, hair style and color, hat, scarf, jacket style and colors, pants, boots, mittens) in
       ONE vertex-colored mesh of about 800 triangles. The face is two eye spots and a mouth. Every vertex belongs to one
       joint of the normal rig (torso, head, 2 thighs, 2 shins, 2 upper arms, 2 forearms); skin() moves the vertices with
       their joints once a frame, on the CPU (a few hundred points), so the walk, rides and every emote keep their shape. */
    colorize2() {
      const L = this.look, girl = L.type === "girl", st = L.jacketStyle, P = torsoProf(st, girl), vest = st === "vest", scarf = L.scarf !== "none" && !this.anchors.neck.children.length;
      const key = JSON.stringify(L) + scarf; if (this.far && this.far.key === key) return;
      const skin = skinTone(L.skin), acc = LOOK.shirts[L.shirt], jk = LOOK.jackets[L.jacket], pants = LOOK.pants[L.pants], boot = LOOK.boots[L.boots], mit = LOOK.mittens[L.mittens];
      const cJ = new THREE.Color(jk), cA = new THREE.Color(acc), cD = new THREE.Color(mul(jk, 0.72)), cP = new THREE.Color(pants), cB = new THREE.Color(boot), cF = new THREE.Color(FLUFF), cM = new THREE.Color(mit), sleeve = vest ? cA : cJ;
      // torso: pelvis, neck, jacket (trim bands by style), fur hood or collar color, scarf
      const T = [{ g: pelvis2Geo(), c: mul(pants, 0.8), c2: pants }, { g: neck2Geo(), c: skin.clone().multiplyScalar(0.9).getHex() },
        { g: torso2Geo(st, girl), c: mul(jk, 0.86), c2: tint(jk, 0.14), f: (c, x, y) => {
          if (y > 1.66 && st !== "parka") c.copy(cA).multiplyScalar(0.85);
          else if (st === "block") { if (y > 1.37) c.copy(cA).multiplyScalar(0.9 + 0.3 * (y - 1.37)); else if (y < 0.85) c.copy(cD); }
          else if (st === "sporty") { if (y === 1.37) c.copy(cA); else if (y < 0.85) c.copy(cD); }
          else if (st !== "parka" && y < 0.84) c.copy(cD);
        } }];
      if (st === "parka") {
        T.push({ g: ring("fur", 0.215, 0.075, 0.9, 0.2, 12, 5), c: FLUFF_D, c2: FLUFF, p: [0, scarf ? 1.635 : 1.675, -0.025], r: [0.2, 0, 0], s: scarf ? 1.2 : 1 });
        T.push({ g: ball(9, 6), c: mul(jk, 0.78), c2: jk, p: [0, 1.5, -0.275], s: [0.24, 0.19, 0.12] });
      }
      if (scarf) ACC.scarf[L.scarf](acc).forEach((pt) => { const p = pt.p.slice(); p[1] += NECK_Y; T.push(Object.assign({}, pt, { p })); });
      // head: the merged head (skin, hair, hat) + two eye spots and a mouth
      const eye = LOOK.eyeColors[L.eyes], Hd = [{ g: this.buildHead() }];
      [-1, 1].forEach((s) => Hd.push(Object.assign(onHead(dotGeo(), s * 0.33, 1.56, 1.0, [0.044, 1, 0.06]), { c: new THREE.Color(INK).lerp(new THREE.Color(eye), 0.12).getHex() })));
      Hd.push(Object.assign(onHead(dotGeo(true), 0, 1.9, 0.99, [0.085, 1, 0.055]), { c: 0x5a2436 }));          // a half circle: an open smile
      const thigh = [{ g: thigh2Geo(), c: mul(pants, 0.84), c2: pants }];
      const shin = [{ g: shin2Geo(), f: (c, x, y) => { if (y > -0.26) c.copy(cP).multiplyScalar(0.72 + 0.14 * sstep(-0.26, 0, y)); else if (y > -0.323) c.copy(cF).multiplyScalar(0.94); else c.copy(cB).multiplyScalar(0.92); } },
        { g: box(), c: mul(boot, 0.45), c2: tint(boot, 0.1), p: [0, -0.405, 0.075], s: [0.235, 0.105, 0.37] }];
      const upper = [{ g: upper2Geo(vest), f: (c, x, y) => { c.copy(st === "block" && y > -0.1 ? cA : sleeve).multiplyScalar(0.84 + 0.18 * sstep(-0.35, 0.12, y)); } }];
      const fore = [{ g: fore2Geo(vest), f: (c, x, y) => { if (y < -0.255) c.copy(cM).multiplyScalar(y < -0.4 ? 0.82 : 1); else c.copy(sleeve).multiplyScalar(0.8 + 0.1 * sstep(-0.25, 0.03, y)); } }];
      const groups = [T, Hd, thigh, thigh, shin, shin, upper, upper, fore, fore], rng = []; let n = 0;
      groups.forEach((list) => { rng.push(n); list.forEach((pt) => { n += pt.g.attributes.position.count; }); rng.push(n); });
      const g = E.merge([].concat.apply([], groups));
      g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      g.boundingSphere = new THREE.Sphere(new V3(0, 1.25, 0), 1.9);       // fixed and roomy: the points move every frame
      this.farM.geometry.dispose(); this.farM.geometry = g;
      this.arms.forEach((a, i) => { a.position.x = (i ? 1 : -1) * (P.sh - 0.004); });
      this.far = { key, geo: g, rng, P: g.attributes.position.array.slice(), N: g.attributes.normal.array.slice(), inv: new THREE.Matrix4(), m: new THREE.Matrix4(),
        bones: [this.torso, this.head, this.thighP[0], this.thighP[1], this.kneeP[0], this.kneeP[1], this.upperP[0], this.upperP[1], this.elbowP[0], this.elbowP[1]] };
      this.root.updateMatrixWorld(true);                                  // poses it now (the rig calls skin())
    }
    /** Far kid: move every vertex with its joint. Runs by itself once a frame, when the scene updates the rig. */
    skin() {
      const F = this.far; if (!F || !this.root.visible) return;
      const inv = F.inv.copy(this.body.matrixWorld).invert(), pa = F.geo.attributes.position, na = F.geo.attributes.normal, p = pa.array, q = na.array, P = F.P, N = F.N;
      for (let b = 0; b < F.bones.length; b++) {
        const e = F.m.multiplyMatrices(inv, F.bones[b].matrixWorld).elements, i1 = F.rng[b * 2 + 1] * 3;
        for (let i = F.rng[b * 2] * 3; i < i1; i += 3) {
          const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], c = N[i + 1], d = N[i + 2];
          p[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          q[i] = e[0] * a + e[4] * c + e[8] * d; q[i + 1] = e[1] * a + e[5] * c + e[9] * d; q[i + 2] = e[2] * a + e[6] * c + e[10] * d;
        }
      }
      pa.needsUpdate = na.needsUpdate = true;
    }
    /** Plain tier: skin glows a little (less for light skin, so it never bleaches). Shader tier: no glow. */
    skinGlow() {
      this._fx = E.fx; if (!this.M.head) return;      // the far kid has no skin material
      const c = skinTone(this.look.skin), e = E.fx ? 0 : 0.36 - 0.24 * Math.max(c.r, c.g, c.b);
      this.M.head.emissive.copy(c).multiplyScalar(e);
      this.M.face.emissive.setScalar(e);
    }
    buildHair() { this.colorize(); }
    redrawFace() { if (!this.faceCv) return; const g = this.faceCv.getContext("2d"), s = this.faceS; g.setTransform(s, 0, 0, s, 0, 0); drawFace(g, this.look, { blink: this.blink, expr: this.expr, joy: this.joy, far: !!this.lod }); this.faceTex.needsUpdate = true; }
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
    /* Actions: "cheer", "hop", "oops", "wave", "throw", "sad", "spin", "clap", "dance", "thumbsup", "snowangel". */
    /** Play an action: see above. opts.hold (with "cheer"): the arms stay up when the jumps end, and through every further
        react("cheer", {hold:true}), until pose(null) or any react() without hold. For results screens:
        kid.react("cheer", {hold:true}) every couple of seconds, kid.pose(null) on leaving. */
    react(type, opts) { this.act = { type, p: 0 }; this.held = opts && opts.hold && type === "cheer" ? "armsUp" : null; }
    /** A pose that stays until it is taken back: kid.pose("armsUp") = both arms up with a little wiggle (no jumping);
        kid.pose(null) lets go. It blends in and out over 0.3 s, on top of walking, rides and react(). Returns the kid. */
    pose(name) { this.held = name === "armsUp" ? name : null; return this; }
    /** Play an emote by name (see SD.Kid.EMOTES). Returns false for a name it doesn't know. */
    emote(name) { if (EMOTES.indexOf(name) < 0) return false; this.react(name); return true; }
    /** Bend knees and elbows so feet and hands land where the hip / shoulder rotations point (see the file header). */
    solve() {
      const lg = this.legs, ar = this.arms;
      this.rig.position.y = -(HIP - SEAT) * sstep(0.8, 1.2, -(lg[0].rotation.x + lg[1].rotation.x) / 2);
      for (let i = 0; i < 2; i++) {
        const a = -lg[i].rotation.x, d = legD(a, this.crouchA ? this.crouchA[i] : this.crouch);
        const k1 = bendA(TH, SHIN, d); this.thighP[i].rotation.x = -k1; this.kneeP[i].rotation.x = k1 + bendA(SHIN, TH, d);
        const s2 = Math.sin(U.clamp(-ar[i].rotation.x, 0, Math.PI)), da = ARM * (0.975 - 0.2 * s2 * s2), e1 = bendA(UA, FA, da);
        this.upperP[i].rotation.x = e1; this.elbowP[i].rotation.x = -(e1 + bendA(FA, UA, da));
        this.hands[i ? 1 : -1].position.y = -da;
      }
    }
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
      if (w > 0.5 && !this.ride) { const step = Math.floor(this.t * 9 / Math.PI); if (step !== this.lastStep) { this.lastStep = step; SD.A.sfx.step(step & 1); } }
      const idle = 1 - w, br = Math.sin(this.t * 2.3);
      const pose = { leg: [s * 0.52 * w, -s * 0.52 * w], lz: 0, ax: [-s * 0.5 * w, s * 0.5 * w], az: [-0.13 - br * 0.02 * idle, 0.13 + br * 0.02 * idle],
        y: Math.abs(Math.cos(this.t * 9)) * 0.07 * w, sq: 1 + br * 0.012 * idle, lean: 0.09 * w, tz: 0, spin: 0, rx: 0,
        hx: br * 0.015 * idle, hy: Math.sin(this.t * 0.47) * Math.sin(this.t * 0.21) * 0.22 * idle, hz: Math.sin(this.t * 1.3) * 0.045 * idle, expr: null, joy: false,
        lzA: null, roll: 0, yaw: 0, bx: 0, bz: 0, cr: 0, crA: null };       // ride extras: per-leg splay, body roll / turn / offset, knee bend (both legs, or one each)
      const RV = this.rv, riding = !!this.ride; let legs0 = null, y0 = 0;
      if (riding) { this.ridePose(pose, dt); legs0 = pose.leg; y0 = pose.y; }
      RV.env = 0;
      const A = this.act;
      if (A) {
        A.p += dt / (DUR[A.type] || 1); const k = Math.min(1, A.p), env = Math.max(0, Math.min(1, k / 0.15, (1 - k) / 0.2)), bump = (a, b) => (k > a && k < b ? Math.sin((k - a) / (b - a) * Math.PI) : 0), T = this.t;
        pose.hy *= 1 - env; RV.env = env;
        if (A.type === "cheer") {          // crouch, two bouncy jumps with arms up, squashy landings
          const j = bump(0.12, 0.5) + bump(0.56, 0.84) * 0.6;
          pose.y += j * 0.55; pose.sq += -0.16 * bump(0, 0.14) + 0.1 * j - 0.12 * bump(0.48, 0.58) - 0.08 * bump(0.84, 0.96);
          pose.az = [-2.6 * env, 2.6 * env]; pose.ax = [Math.sin(T * 16) * 0.12 * env, -Math.sin(T * 16) * 0.12 * env];
          pose.leg = [-0.35 * j, 0.25 * j]; pose.hx = -0.18 * env; pose.expr = "open"; pose.joy = k > 0.1 && k < 0.9;
        }
        else if (A.type === "hop") { const j = bump(0.15, 0.85); pose.y += j * 0.36; pose.sq += -0.14 * bump(0, 0.18) + 0.09 * j - 0.1 * bump(0.84, 1); pose.az = [-0.8 * env, 0.8 * env]; pose.expr = "open"; }
        else if (A.type === "spin") { const j = bump(0.05, 0.9), e = k * k * (3 - 2 * k); pose.spin = e * TAU; pose.y += j * 0.2; pose.sq += 0.05 * j - 0.08 * bump(0.88, 1); pose.az = [-0.9 * env, 0.9 * env]; pose.expr = "open"; }
        else if (A.type === "oops") { pose.az = [-0.95 * env, 0.95 * env]; pose.hz = 0.22 * env; pose.tz = Math.sin(k * Math.PI * 4) * 0.07 * env; pose.sq -= 0.05 * env; pose.expr = "o"; }
        else if (A.type === "sad") { pose.hx = 0.32 * env; pose.sq -= 0.04 * env; pose.az = [-0.08, 0.08]; pose.lean += 0.08 * env; pose.expr = "frown"; }
        else if (A.type === "wave") { pose.az[1] = 2.5 * env; pose.ax[1] = Math.sin(T * 14) * 0.42 * env; pose.tz = -0.06 * env; pose.hz = -0.1 * env; pose.y += Math.abs(Math.sin(T * 7)) * 0.04 * env; pose.expr = "open"; }
        else if (A.type === "throw") { const wind = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55; pose.ax[1] = k < 0.45 ? -2.6 * wind : -2.6 + 3.4 * (1 - wind); pose.ax[1] *= env > 0 ? 1 : 0; pose.lean += (k < 0.45 ? -0.14 * wind : 0.2 * wind); pose.sq += 0.04 * bump(0.4, 0.7); }
        else if (A.type === "clap") { const c = Math.sin(T * 17) * 0.2; pose.ax = [-1.2 * env, -1.2 * env]; pose.az = [-0.13 + (0.62 + c) * env, 0.13 - (0.62 + c) * env]; pose.y += Math.abs(Math.sin(T * 8.5)) * 0.05 * env; pose.hz = Math.sin(T * 4) * 0.08 * env; pose.expr = "open"; pose.joy = env > 0.9; }
        else if (A.type === "dance") {
          const b = Math.sin(T * 7), b2 = Math.sin(T * 3.5);
          pose.y += Math.abs(b) * 0.1 * env; pose.tz = b2 * 0.13 * env; pose.hz = -b2 * 0.12 * env; pose.sq += 0.03 * b * env;
          pose.az = [-0.13 - (1.25 + 0.95 * b2) * env, 0.13 + (1.25 - 0.95 * b2) * env]; pose.ax = [-0.5 * env, -0.5 * env];
          pose.leg = [0.3 * b2 * env, -0.3 * b2 * env]; pose.spin = sstep(0.4, 0.75, k) * TAU; pose.expr = "open"; pose.joy = env > 0.9;
        }
        else if (A.type === "thumbsup") { pose.ax[1] = -1.4 * env; pose.az[1] = 0.13 + 0.12 * env; pose.lean -= 0.06 * env; pose.hz = -0.12 * env; pose.y += bump(0.1, 0.35) * 0.08; pose.expr = "open"; pose.joy = env > 0.9; }
        else if (A.type === "snowangel") {   // flop back into the snow and sweep arms and legs
          const sw = 0.5 - 0.5 * Math.cos(T * 4.2), dn = sstep(0, 0.16, k) * (1 - sstep(0.86, 1, k));
          pose.rx = -Math.PI / 2 * dn; pose.y += 0.24 * dn; pose.az = [-0.13 - (0.5 + 1.7 * sw) * dn, 0.13 + (0.5 + 1.7 * sw) * dn]; pose.lz = 0.5 * sw * dn; pose.sq = 1; pose.expr = "open"; pose.joy = dn > 0.9;
        }
        if (A.p >= 1) this.act = null;
        if (riding) {                       // emotes on a ride: feet stay on it (hops and spins take the skis / board along), nobody lies down
          if (RV.lock) { pose.leg = legs0; pose.lz = 0; }
          if (pose.rx) { pose.rx = 0; pose.y = y0; }
          if (this.ride === "snowmobile") { pose.spin = 0; pose.y = y0 + (pose.y - y0) * 0.3; pose.sq = 1 + (pose.sq - 1) * 0.4; }
        }
      }
      this.holdK = U.clamp(this.holdK + (this.held ? dt : -dt) / 0.3, 0, 1);
      if (this.holdK > 0) {                 // held arms-up pose (pose("armsUp"), react("cheer", {hold:true})): over whatever the arms were doing
        const e = this.holdK * this.holdK * (3 - 2 * this.holdK), wg = Math.sin(this.t * 16) * 0.12;
        pose.az[0] += (-2.6 - pose.az[0]) * e; pose.az[1] += (2.6 - pose.az[1]) * e; pose.ax[0] += (wg - pose.ax[0]) * e; pose.ax[1] += (-wg - pose.ax[1]) * e;
      }
      for (let i = 0; i < 2; i++) { this.legs[i].rotation.x = pose.leg[i]; this.legs[i].rotation.z = (i ? 1 : -1) * (pose.lz + (pose.lzA ? pose.lzA[i] : 0)); this.arms[i].rotation.set(pose.ax[i], 0, pose.az[i]); }
      this.crouch = pose.cr; this.crouchA = pose.crA;
      const sq = pose.sq, wd = 1 / Math.sqrt(sq);
      this.body.position.y = pose.y; this.body.scale.set(wd, sq, wd);          // squash and stretch
      this.body.rotation.set(pose.rx, pose.spin, 0);
      if (riding) {
        const g = this.rideG, jump = pose.y - y0;
        this.body.position.x = pose.bx; this.body.position.z = pose.bz; this.body.rotation.y += pose.yaw; this.body.rotation.z = pose.roll;
        g.position.y = RV.lock && this.ride !== "snowmobile" ? jump : RV.bob || 0; g.rotation.set(0, pose.spin, pose.roll);
      }
      this.torso.rotation.set(pose.lean, 0, pose.tz); this.torso.position.set(Math.sin(pose.tz) * HIP, 0, -Math.sin(pose.lean) * HIP);   // pivot at the hips
      this.head.rotation.set(pose.hx, pose.hy, pose.hz);
      if (pose.joy !== this.joy) { this.joy = pose.joy; this.redrawFace(); }
      // blink every few seconds (redraws the face texture, which is cheap at this size)
      this.blinkT -= dt;
      if (this.blinkT < 0 && !this.blink) { this.blink = true; this.blinkT = 0.13; this.redrawFace(); }
      else if (this.blink && this.blinkT < 0) { this.blink = false; this.blinkT = U.rand(2, 5); this.redrawFace(); }
      if (pose.expr !== this.expr) this.setExpr(pose.expr);
      if (this._fx !== E.fx) this.skinGlow();   // quality tier changed
      if (this.poseHook) this.poseHook(this, dt);
      if (this.poles) this.syncPoles();
      this.solve();
    }
    /* ---------- Rides (catalog and models: SD.Rides in rides.js) ---------- */
    /** Put the kid on a ride: "skates" | "skis" | "snowboard" | "snowmobile". "boots" / null / undefined = on foot again
        (nothing of the ride is left behind). The ride swaps the walk and idle pose for its own; kid.ride = the current id or null. */
    setRide(id) {
      const R = SD.Rides, want = id && id !== "boots" && R && R.get(id) && R.build ? id : null;
      if (want === this.ride) return this.ride;
      this.rideParts.forEach((m) => { if (m.parent) m.parent.remove(m); }); this.rideParts = [];
      if (this.rideG) this.root.remove(this.rideG);
      this.rideG = null; this.poles = null; this.ride = null; this.crouch = 0; this.crouchA = null;
      this.body.position.set(0, 0, 0); this.body.rotation.order = "XYZ"; this.body.rotation.set(0, 0, 0);
      if (this.shadow) this.shadow.scale.setScalar(0.52);
      const b = want ? R.build(want) : null;
      if (b) {
        const g = this.rideG = new THREE.Group(), p = this.root.position, rv = this.rv; g.rotation.order = "ZXY"; this.root.add(g);
        this.body.rotation.order = "ZXY";      // roll (lean into a turn) is applied last, around the ground line
        (b.root || []).forEach((m) => { g.add(m); this.rideParts.push(m); });
        if (b.foot) this.kneeP.forEach((k) => { const m = b.foot(); k.add(m); this.rideParts.push(m); });
        if (b.poles) { this.poles = b.poles; this.root.add(b.poles); this.rideParts.push(b.poles); }
        if (this.shadow && b.shadow) this.shadow.scale.set(0.52 * b.shadow[0], 0.52 * b.shadow[1], 0.52);
        this.ride = want; rv.v = rv.om = rv.ph = rv.lift = rv.bob = 0; rv.px = p.x; rv.pz = p.z; rv.pf = this.facing; rv.h = b.h || 0; rv.lock = want !== "skates";
      }
      this.update(0);
      return this.ride;
    }
    /* The pose on a ride, in place of walking and standing. Driven by kid.walk (0..1), the real speed over the ground
       (rv.v, units per second, from the steps the kid actually took) and the real turn rate (rv.om), so it holds from a
       standstill up to twice the town speed. */
    ridePose(pose, dt) {
      const R = this.rv, id = this.ride, p = this.root.position, w = this.walk, idle = 1 - w, t = this.t;
      if (dt > 1e-4) {
        const d = Math.hypot(p.x - R.px, p.z - R.pz), k = Math.min(1, dt * 6); let df = this.facing - R.pf; df = Math.atan2(Math.sin(df), Math.cos(df));
        R.v += ((d < 2.5 ? Math.min(12, d / dt) : 0) - R.v) * k; R.om += (U.clamp(df / dt, -4, 4) - R.om) * k;
      }
      R.px = p.x; R.pz = p.z; R.pf = this.facing;
      const v = R.v, fast = U.clamp(v / 8.6, 0, 1), turn = U.clamp(-R.om * 0.13, -0.3, 0.3) * U.clamp(v / 2.5, 0, 1), br = Math.sin(t * 2.3);
      const reach = (i) => { const a = -pose.leg[i]; return legD(a, pose.crA ? pose.crA[i] : pose.cr) * Math.cos(a) * Math.cos(pose.lzA[i]); };
      pose.lean = 0; pose.y = 0; R.lift = 0; R.bob = 0;
      if (id === "skates") {
        /* glide stride: one leg pushes back and out while the other glides bent under the body; arms swing across */
        R.ph += dt * (2.5 + 0.5 * v) * (w > 0.03 ? 1 : 0);
        const s = Math.sin(R.ph), sw = Math.sin(t * 1.1) * idle;
        const cg = 0.05 + (0.2 + 0.08 * fast) * w, fa = flatA(cg), k = [Math.max(0, -s) * w, Math.max(0, s) * w];   // k: how far each leg is into its push
        pose.crA = [cg * (1 - k[0]), cg * (1 - k[1])];                 // the pushing leg stretches out, the gliding knee stays bent
        pose.leg = [-fa + k[0] * (0.62 + fa), -fa + k[1] * (0.62 + fa)]; pose.lzA = [0.05 + k[0] * 0.32, 0.05 + k[1] * 0.32];
        pose.ax = [s * 0.8 * w - 0.08, -s * 0.8 * w - 0.08]; pose.az = [-0.24 - 0.14 * w - sw * 0.03, 0.24 + 0.14 * w - sw * 0.03];
        pose.bz = -0.6 * legD(fa, cg) * Math.sin(fa); pose.lean = 0.06 + (0.22 + 0.1 * fast) * w; pose.tz = s * 0.08 * w + sw * 0.015 + turn * 0.6; pose.bx = -s * 0.05 * w; pose.hz = -s * 0.04 * w + pose.hz;
      } else if (id === "skis") {
        /* double-pole push: both arms reach forward, plant, and push back while the knees dip; skis stay side by side */
        R.ph += dt * (2.3 + 0.38 * v) * (w > 0.03 ? 1 : 0);
        const q = 0.5 - 0.5 * Math.cos(R.ph), a = lerp(-0.78 - br * 0.02, lerp(-1.15, 0.5, q), w);
        pose.cr = 0.1 + (0.1 + 0.26 * q) * w; const fa = flatA(pose.cr);
        pose.leg = [-fa, -fa]; pose.lzA = [0.02, 0.02]; pose.ax = [a, a]; pose.az = [-0.2, 0.2]; pose.bz = -0.6 * legD(fa, pose.cr) * Math.sin(fa);
        pose.lean = 0.08 + (0.14 + 0.2 * q + 0.06 * fast) * w; pose.roll = turn * 0.5; pose.hx = pose.hx - (0.1 + 0.14 * q) * w;
        R.lift = 0.45 * Math.max(0, -Math.sin(R.ph)) * w;
      } else if (id === "snowboard") {
        /* sideways stance, standing: body turned across the board, feet apart on the two bindings, knees bent about 25
           degrees (a little deeper while moving), arms out along the board for balance, a gentle sway from edge to edge.
           The legs point almost straight down (a = a third of the flat-foot angle): with the full flat-foot angle the
           thighs go forward and the shins stand upright, which reads as sitting on a chair. */
        const YAW = 1.42, sway = Math.sin(t * 1.6), pump = Math.sin(t * 3.2 + 0.8);
        pose.cr = 0.1 + (0.05 + 0.025 * pump + 0.04 * fast) * w; const fa = flatA(pose.cr) * 0.34, f = legD(fa, pose.cr) * Math.sin(fa);
        pose.leg = [-fa, -fa]; pose.lzA = [0.38, 0.38]; pose.yaw = YAW; pose.bx = -f * Math.sin(YAW); pose.bz = -f * Math.cos(YAW);
        pose.ax = [-0.1 - 0.12 * w, -0.1 + 0.06 * w]; pose.az = [-0.78 - (0.3 + 0.1 * sway) * w - br * 0.04 * idle, 0.78 + (0.3 - 0.1 * sway) * w + br * 0.04 * idle];
        pose.lean = 0.07 + 0.06 * w; pose.tz = (0.03 * br * idle + 0.05 * sway * w); pose.roll = (sway * 0.06 + turn * 1.1) * w;
        pose.hy = -1.08 + pose.hy * 0.4; pose.hz *= 0.5;
      } else {
        /* snowmobile: seated, feet on the running boards, hands on the bars; leans into turns; the engine shakes it a little */
        pose.leg = [-0.92, -0.92]; pose.lzA = [0.3, 0.3]; pose.ax = [-0.8, -0.8]; pose.az = [0.03, -0.03];
        pose.lean = 0.14 + 0.05 * fast * w; pose.roll = turn; pose.tz = turn * 0.35; pose.hy = pose.hy * 0.6 - R.om * 0.08 * w; pose.hx = pose.hx - 0.05 * w;
        R.bob = Math.sin(t * 34) * 0.004 + Math.sin(t * 2.3) * 0.004 * idle + Math.sin(t * 12) * 0.012 * w;
        pose.y = R.h + R.bob; pose.bz = -0.35; pose.sq = 1;
        return;
      }
      pose.y = R.h + Math.max(reach(0), reach(1)) - (TH + SHIN);        // the longer leg stands on the ride
    }
    /* Ski poles are one mesh (both poles): it follows the two hands, tips trailing on the snow. During an emote the poles
       wait planted in the snow beside the kid. */
    syncPoles() {
      const P = this.poles, ar = this.arms, R = this.rv, e = R.env, b = this.body;
      const ax = (ar[0].rotation.x + ar[1].rotation.x) / 2, az = (ar[1].rotation.z - ar[0].rotation.z) / 2, L = this.torso.rotation.x;
      const s2 = Math.sin(U.clamp(-ax, 0, Math.PI)), da = ARM * (0.975 - 0.2 * s2 * s2) + 0.02;
      const hx = ar[1].position.x + da * Math.sin(az), y0 = SH_Y - da * Math.cos(az) * Math.cos(ax), z0 = -da * Math.cos(az) * Math.sin(ax);
      const y = (y0 * Math.cos(L) - z0 * Math.sin(L)) * b.scale.y + b.position.y, z = y0 * Math.sin(L) + z0 * Math.cos(L) - Math.sin(L) * HIP + b.position.z + 0.03;
      const th = Math.acos(U.clamp(y / POLE_L, 0.3, 1)) + R.lift;
      P.position.set(0, lerp(y, POLE_L * 0.94, e), lerp(z, 0.12, e)); P.scale.x = lerp(hx, 0.56, e) / POLE_X; P.rotation.x = lerp(th, 0.05, e);
    }
    dispose() { E.dispose(this.root); if (this.faceTex) this.faceTex.dispose(); }
  }

  /* ---------- Pictures of a kid (player cards, the name chip, the option buttons) ----------
     Rendered from the real 3D kid with the game's own renderer into a small off-screen target, then cached. */
  const FRAMES = { bust: [2.02, 3.5, 0.32], head: [2.2, 2.75, 0.4], torso: [1.3, 3.3, 0.35], body: [1.32, 6.6, 0.3], feet: [0.3, 2.3, 0.6], hands: [1.0, 3.3, 0.35] };   // [look-at height, distance, turn]
  let studio = null; const snapCache = new Map(), snapQ = [];
  function getStudio() {
    if (studio) return studio;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40), S = 256;
    E.scene.traverse((o) => { if (o.isLight) { const l = o.clone(); l.position.copy(o.position); scene.add(l); if (l.target) scene.add(l.target); } });
    const kid = new Kid({}, { parent: scene, shadow: false }), rt = new THREE.WebGLRenderTarget(S, S);
    const raw = document.createElement("canvas"); raw.width = raw.height = S;
    return (studio = { scene, cam, kid, rt, raw, S, buf: new Uint8Array(S * S * 4), col: new THREE.Color() });
  }
  /** Draw the kid with this look onto a new canvas (size x size). frame: "bust" | "head" | "torso" | "body" | "feet" | "hands". */
  function snapNow(look, frame, size) {
    const st0 = getStudio(), S = size || 128, R = E.renderer, F = FRAMES[frame] || FRAMES.bust;
    /* big pictures (the Boy / Girl cards) are rendered at 512 so they stay crisp; small ones at 256 */
    if (S > 192 && !st0.big) { const B = 512, raw = document.createElement("canvas"); raw.width = raw.height = B; st0.big = Object.assign({}, st0, { rt: new THREE.WebGLRenderTarget(B, B), raw, S: B, buf: new Uint8Array(B * B * 4) }); }
    const st = S > 192 ? st0.big : st0, k = st.kid;
    k.look = normLook(look); k.blink = false; k.expr = null; k.joy = false; k.act = null; k.t = 0; k.blinkT = 9; k.colorize(); k.redrawFace();
    k.place(0, 0, F[2]); k.update(0); k.head.rotation.set(0, 0, 0);
    st.cam.position.set(0, F[0] + F[1] * 0.07, F[1]); st.cam.lookAt(0, F[0], 0);
    const oldT = R.getRenderTarget(), oldA = R.getClearAlpha(); R.getClearColor(st.col);
    R.setRenderTarget(st.rt); R.setClearColor(0x000000, 0); R.clear(); R.render(st.scene, st.cam);
    R.readRenderTargetPixels(st.rt, 0, 0, st.S, st.S, st.buf);
    R.setRenderTarget(oldT); R.setClearColor(st.col, oldA);
    const rg = st.raw.getContext("2d"), img = rg.createImageData(st.S, st.S), row = st.S * 4;
    for (let y = 0; y < st.S; y++) img.data.set(st.buf.subarray((st.S - 1 - y) * row, (st.S - y) * row), y * row);
    rg.putImageData(img, 0, 0);
    const c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d"), bg = g.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, "#a9d8fb"); bg.addColorStop(1, "#eef8ff");
    g.fillStyle = bg; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = "high"; g.drawImage(st.raw, 0, 0, S, S);
    return c;
  }
  const snapKey = (look, frame, size) => frame + size + JSON.stringify(normLook(look));
  function snapCached(look, frame, size) {
    const key = snapKey(look, frame, size); let c = snapCache.get(key);
    if (!c) { if (snapCache.size > 400) snapCache.clear(); c = snapNow(look, frame, size); snapCache.set(key, c); }
    return c;
  }
  /** Fill a canvas with a picture of the kid: at once when it is cached, otherwise a moment later (two per frame). */
  function snapInto(canvas, look, frame, size) {
    const S = size || 128, key = snapKey(look, frame, S), hit = snapCache.get(key);
    canvas.width = canvas.height = S;
    if (hit) { canvas.getContext("2d").drawImage(hit, 0, 0); return; }
    snapQ.push({ canvas, look, frame, S });
    if (snapQ.length === 1) requestAnimationFrame(pump);
  }
  function pump() {
    for (let n = 0; n < 2 && snapQ.length; ) {
      const q = snapQ.shift(); if (!q.canvas.isConnected) continue;
      try { q.canvas.getContext("2d").drawImage(snapCached(q.look, q.frame, q.S), 0, 0); } catch (e) { /* no picture; the button still has its label */ }
      n++;
    }
    if (snapQ.length) requestAnimationFrame(pump);
  }
  /** Head-and-shoulders portrait for player cards and the name chip. Returns a data URL. */
  function portrait(look, size) {
    try { const c = snapCached(look, "bust", size || 128); return c._url || (c._url = c.toDataURL("image/png")); }
    catch (e) { return faceThumb(look, {}, size || 128).toDataURL("image/png"); }
  }

  SD.LOOK = LOOK;
  SD.Kid = { Kid, LOOK, normLook, randomLook, drawFace, faceThumb, portrait, snapInto, snapNow, HEAD_Y, EMOTES, ACC, TYPE_DEFAULTS, POLE: [POLE_L, POLE_X] };
})(window.SD);
