/* Mini-game: Ice Skating ("skating").
   Question pattern: SKATE THROUGH ANSWER GATES. 6 rounds on a cozy frozen winter rink.
   Each round: question shown in the banner (+ read aloud), 3-4 glowing Ice Arch Gates spaced around the rink,
   and 4 floating Ice Stars arranged in a figure-8 arc (one set per question; pickups pay at the end).
   Right gate: celebratory spin trick, sparkle particle burst, combo SFX, coins.
   Wrong gate: gentle snow puff + wrong SFX, highlights right gate green + explains cleanly, records once per question.
   Chromebook-lean: <70 draw calls, merged static rink scenery, single THREE.Points particle pool, fixed gate/star pools. */
(function (SD) {
  "use strict";

  const RINK_R = 13.5;
  const SKATE_R = RINK_R - 0.85;
  const ROUNDS = 6;
  const STAR_COUNT = 4;
  const GATE_HW = 1.45;
  const GATE_H = 2.45;
  const BANNER_Y = 3.72;
  const MAX_SPD = 9.2;
  const ACCEL = 22;
  const COAST_DRAG = 2.2;
  const MAX_PTS = 260;
  const MAX_PTS_LITE = 180;
  const LANTERN_SLOTS = 14;
  const CARVE_MAX = 88;
  const CARVE_MAX_LITE = 52;

  const GATE_COLS = [0x38a9f5, 0xf27449, 0x9466f5, 0x25b49b];
  const GATE_CSS = ["#2d9ae6", "#e8683c", "#8354e8", "#1ca58d"];
  const SPARK_COLS = [
    [1.0, 0.85, 0.25],
    [0.45, 0.88, 1.0],
    [0.52, 0.96, 0.65],
    [1.0, 0.56, 0.78],
    [1.0, 1.0, 1.0]
  ];
  const RIBBON_COLS = [
    [1.0, 0.88, 0.34],
    [0.42, 0.95, 0.82],
    [0.58, 0.92, 1.0],
    [1.0, 0.70, 0.86]
  ];
  const FONT = 'SDDigits, "Fredoka", "Andika", sans-serif';

  const plain = (html) => {
    const d = document.createElement("div");
    d.innerHTML = String(html == null ? "" : html);
    return d.textContent.replace(/\s+/g, " ").trim();
  };

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /** Draw sparkling glossy ice rink surface texture with skate-carve swirls and center snowflake medallion. */
  function drawRinkIce(g, W, H, U) {
    const c = W / 2, r = W / 2;
    const gr = g.createRadialGradient(c, c, 8, c, c, r);
    gr.addColorStop(0, "#e6f7ff");
    gr.addColorStop(0.55, "#c5e9fc");
    gr.addColorStop(0.88, "#a2d6f4");
    gr.addColorStop(0.965, "#cbe7f8");
    gr.addColorStop(1, "#eaf5fd");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // subtle figure-8 / outer track rink rings
    g.strokeStyle = "rgba(255, 255, 255, 0.34)";
    g.lineWidth = 4;
    g.setLineDash([14, 10]);
    g.beginPath();
    g.arc(c, c, r * 0.66, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = "rgba(92, 162, 218, 0.22)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c, c, r * 0.25, 0, Math.PI * 2);
    g.stroke();

    // center snowflake medallion
    g.save();
    g.translate(c, c);
    g.fillStyle = "rgba(255, 255, 255, 0.35)";
    g.beginPath();
    g.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    g.fill();
    g.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.strokeStyle = "rgba(115, 182, 232, 0.35)";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -r * 0.19);
      g.stroke();
      g.strokeStyle = "rgba(255, 255, 255, 0.78)";
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -r * 0.19);
      g.moveTo(-10, -r * 0.105);
      g.lineTo(0, -r * 0.08);
      g.lineTo(10, -r * 0.105);
      g.moveTo(-13, -r * 0.155);
      g.lineTo(0, -r * 0.13);
      g.lineTo(13, -r * 0.155);
      g.stroke();
      g.restore();
    }
    g.fillStyle = "rgba(255, 255, 255, 0.85)";
    g.beginPath();
    g.arc(0, 0, 7, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // skate-carve twin blade arcs across the ice
    g.lineCap = "round";
    for (let i = 0; i < 34; i++) {
      const a = U.rand(0, Math.PI * 2);
      const dist = U.rand(r * 0.18, r * 0.86);
      const cx = c + Math.cos(a) * dist;
      const cy = c + Math.sin(a) * dist;
      const rad = U.rand(26, 68);
      const a0 = U.rand(0, Math.PI * 2);
      const span = U.rand(0.7, 1.8);
      g.strokeStyle = "rgba(105, 168, 222, 0.16)";
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(cx, cy, rad, a0, a0 + span);
      g.stroke();
      g.strokeStyle = "rgba(255, 255, 255, 0.36)";
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(cx, cy, rad + 3, a0 + 0.04, a0 + span);
      g.stroke();
    }

    // glossy diagonal sun reflection sheen
    const sh = g.createLinearGradient(0, 0, W, H);
    sh.addColorStop(0.24, "rgba(255,255,255,0)");
    sh.addColorStop(0.38, "rgba(255,255,255,0.22)");
    sh.addColorStop(0.48, "rgba(255,255,255,0)");
    sh.addColorStop(0.62, "rgba(255,255,255,0.12)");
    sh.addColorStop(0.72, "rgba(255,255,255,0)");
    g.fillStyle = sh;
    g.fillRect(0, 0, W, H);

    // soft frosted snow rim along the boards
    const rim = g.createRadialGradient(c, c, r * 0.9, c, c, r);
    rim.addColorStop(0, "rgba(255,255,255,0)");
    rim.addColorStop(0.7, "rgba(240,248,255,0.5)");
    rim.addColorStop(1, "rgba(255,255,255,0.92)");
    g.fillStyle = rim;
    g.fillRect(0, 0, W, H);
  }

  /** Draw glowing threshold pad placed under an Ice Arch Gate. */
  function drawGatePad(g, W, H) {
    g.clearRect(0, 0, W, H);
    const gr = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.48);
    gr.addColorStop(0, "rgba(255, 255, 255, 0.92)");
    gr.addColorStop(0.55, "rgba(255, 255, 255, 0.45)");
    gr.addColorStop(1, "rgba(255, 255, 255, 0)");
    g.fillStyle = gr;
    rr(g, 8, 8, W - 16, H - 16, 40);
    g.fill();
    g.strokeStyle = "rgba(255, 255, 255, 0.85)";
    g.lineWidth = 6;
    rr(g, 18, 18, W - 36, H - 36, 32);
    g.stroke();
  }

  function drawCbPill(g, idx, x, y) {
    const pw = 88, ph = 38, r = 19;
    g.save();
    rr(g, x, y, pw, ph, r);
    g.fillStyle = "#1d2b4f";
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = "#ffffff";
    g.stroke();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = '700 24px "Fredoka", "Andika", sans-serif';
    g.fillStyle = "#ffffff";
    g.fillText(["A", "B", "C", "D"][idx % 4], x + 26, y + ph / 2 + 1);
    const cx = x + 62, cy = y + ph / 2;
    g.fillStyle = "#ffd859";
    const s = idx % 4;
    if (s === 0) {
      g.beginPath(); g.arc(cx, cy, 9.5, 0, Math.PI * 2); g.fill();
    } else if (s === 1) {
      g.beginPath(); g.moveTo(cx, cy - 10.5); g.lineTo(cx + 10.5, cy + 9); g.lineTo(cx - 10.5, cy + 9); g.closePath(); g.fill();
    } else if (s === 2) {
      g.fillRect(cx - 8.5, cy - 8.5, 17, 17);
    } else {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? 5 : 11, a = i * Math.PI / 5 - Math.PI / 2;
        if (i === 0) g.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
    }
    g.restore();
  }

  /** Draw high-contrast answer banner for an Ice Arch Gate (state: 0 normal, 1 right, 2 wrong/dim). */
  function drawGateBanner(g, text, idx, state) {
    const W = 512, H = 236;
    const cb = !!(SD.Access && SD.Access.is("colorblind"));
    g.clearRect(0, 0, W, H);

    const accent = state === 1 ? "#1fa64a" : state === 2 ? "#8a94a6" : GATE_CSS[idx % GATE_CSS.length];
    const fill = state === 1 ? "#24b556" : state === 2 ? "#e4e9f2" : "#ffffff";
    const border = state === 1 ? "#11642c" : "#1d2b4f";

    // soft shadow under plaque
    rr(g, 12, 16, W - 24, H - 24, 38);
    g.fillStyle = "rgba(20, 34, 72, 0.28)";
    g.fill();

    // outer dark border
    rr(g, 12, 8, W - 24, H - 24, 38);
    g.fillStyle = border;
    g.fill();

    // accent rim band
    rr(g, 20, 16, W - 40, H - 40, 30);
    g.fillStyle = accent;
    g.fill();

    // inner high-contrast card face
    rr(g, 32, 28, W - 64, H - 64, 22);
    g.fillStyle = fill;
    g.fill();

    // snow cap highlight along the top edge
    g.save();
    rr(g, 20, 16, W - 40, H - 40, 30);
    g.clip();
    g.fillStyle = "rgba(255, 255, 255, 0.9)";
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 34);
    for (let i = 0; i < 6; i++) {
      const x0 = i * 86;
      g.quadraticCurveTo(x0 + 43, 46 + (i % 2) * 5, x0 + 86, 32);
    }
    g.lineTo(W, 0);
    g.closePath();
    g.fill();
    g.restore();

    // fit answer text (1 or 2 lines cleanly)
    const str = String(text || "");
    const rightSpace = state ? 96 : 0;
    const maxW = W - 96 - rightSpace;
    const tx = state ? (48 + W - 116) / 2 : W / 2;
    const ty = H / 2 + (cb ? 14 : 6);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";

    const fitOne = (s, startPx, minPx) => {
      let px = startPx;
      g.font = `700 ${px}px ${FONT}`;
      while (px > minPx && g.measureText(s).width > maxW) {
        px -= 4;
        g.font = `700 ${px}px ${FONT}`;
      }
      return px;
    };

    let twoLines = null;
    if (str.length > 11 && str.indexOf(" ") > 0) {
      const words = str.split(" ");
      let best = null;
      g.font = `700 54px ${FONT}`;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(" ");
        const b = words.slice(i).join(" ");
        const mw = Math.max(g.measureText(a).width, g.measureText(b).width);
        if (!best || mw < best.mw) best = { a, b, mw };
      }
      if (best && best.mw <= maxW * 1.15) twoLines = best;
    }

    if (twoLines) {
      const pxA = fitOne(twoLines.a, cb ? 56 : 62, 30);
      const pxB = fitOne(twoLines.b, cb ? 56 : 62, 30);
      const px = Math.min(pxA, pxB);
      g.font = `700 ${px}px ${FONT}`;
      g.lineWidth = Math.max(6, px * 0.14);
      g.strokeStyle = state === 1 ? "#0e5a28" : "rgba(255,255,255,0.92)";
      const gap = px * 0.56;
      g.strokeText(twoLines.a, tx, ty - gap, maxW);
      g.strokeText(twoLines.b, tx, ty + gap, maxW);
      g.fillStyle = state === 1 ? "#ffffff" : state === 2 ? "#59647a" : "#1d2b4f";
      g.fillText(twoLines.a, tx, ty - gap, maxW);
      g.fillText(twoLines.b, tx, ty + gap, maxW);
    } else {
      const px = fitOne(str, cb ? 108 : 124, 34);
      g.font = `700 ${px}px ${FONT}`;
      g.lineWidth = Math.max(7, px * 0.11);
      g.strokeStyle = state === 1 ? "#0e5a28" : "rgba(255,255,255,0.92)";
      g.strokeText(str, tx, ty, maxW);
      g.fillStyle = state === 1 ? "#ffffff" : state === 2 ? "#59647a" : "#1d2b4f";
      g.fillText(str, tx, ty, maxW);
    }

    if (cb) drawCbPill(g, idx, 38, 40);

    // state corner badge (tick / cross)
    if (state === 1 || state === 2) {
      const bx = W - 76, by = H / 2 + 2, br = 34;
      g.beginPath();
      g.arc(bx, by, br, 0, Math.PI * 2);
      g.fillStyle = state === 1 ? "#147d38" : "#7c8699";
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = "#ffffff";
      g.stroke();
      g.lineCap = "round";
      g.lineJoin = "round";
      g.lineWidth = 9;
      g.beginPath();
      if (state === 1) {
        g.moveTo(bx - 14, by + 2);
        g.lineTo(bx - 3, by + 13);
        g.lineTo(bx + 15, by - 11);
      } else {
        g.moveTo(bx - 11, by - 11);
        g.lineTo(bx + 11, by + 11);
        g.moveTo(bx + 11, by - 11);
        g.lineTo(bx - 11, by + 11);
      }
      g.stroke();
    }
  }

  /** Build wooden rink boards, perimeter light posts, cozy glowing lanterns, festoon cables, and north entrance gazebo. */
  function buildRinkPerimeter(THREE, E, S, uTime, uNight, uCalm) {
    const C = S.C;
    const B = [];
    const L = [];
    const lanterns = [];
    const segs = 24;
    const rBoard = RINK_R + 0.14;
    const segLen = (2 * Math.PI * rBoard) / segs + 0.08;
    const lightCols = [0xffcf5a, 0xffa84c, 0xffe49e, 0xff825e, 0x8ee2ff];

    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r1, r2, h, n, open) => new THREE.CylinderGeometry(r1, r2, h, n || 6, 1, !!open);
    const dome = (r) => new THREE.SphereGeometry(r, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 4);

    for (let i = 0; i < segs; i++) {
      const a = ((i + 0.5) / segs) * Math.PI * 2;
      const x = Math.sin(a) * rBoard;
      const z = Math.cos(a) * rBoard;
      // low timber board + dark kickplate + top wood rail + fluffy snow trim
      B.push({ g: box(segLen, 0.56, 0.24), c: i % 2 ? 0x86542e : 0x9b663b, c2: 0xb67d4a, ao: 0.25, p: [x, 0.28, z], r: [0, a, 0] });
      B.push({ g: box(segLen, 0.14, 0.28), c: 0x32405a, p: [x, 0.08, z], r: [0, a, 0] });
      B.push({ g: box(segLen + 0.03, 0.09, 0.34), c: 0x6c4223, c2: 0x9c673a, p: [x, 0.6, z], r: [0, a, 0] });
      B.push({ g: box(segLen * 0.96, 0.09, 0.28), c: 0xd3e4f8, c2: 0xf6faff, p: [x, 0.68, z], r: [0, a, 0] });
    }

    // 12 timber posts + cozy wrought-iron hanging lanterns + draped festoon wires + glowing bulbs
    const nPosts = 12;
    const rPost = RINK_R + 0.32;
    const posts = [];
    for (let i = 0; i < nPosts; i++) {
      const a = (i / nPosts) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      const x = sx * rPost;
      const z = cz * rPost;
      posts.push([x, z]);
      B.push({ g: cyl(0.11, 0.14, 2.55, 6, true), c: 0x5c3a20, c2: 0x8d5c36, ao: 0.25, p: [x, 1.28, z] });
      B.push({ g: dome(0.19), c: 0xd0e2f6, c2: 0xf7fbff, p: [x, 2.54, z], s: [1, 0.6, 1] });

      // cozy inward-hanging perimeter lantern
      const lx = x - sx * 0.34;
      const lz = z - cz * 0.34;
      const ly = 2.12;
      B.push({ g: box(0.05, 0.055, 0.42), c: C.iron, p: [x - sx * 0.19, 2.38, z - cz * 0.19], r: [0, a, 0] });
      B.push({ g: cone(0.19, 0.13, 4), c: 0x2f3545, c2: 0x566075, p: [lx, ly + 0.17, lz], r: [0, a + Math.PI / 4, 0] });
      B.push({ g: cyl(0.12, 0.09, 0.06, 4, true), c: 0x2f3545, p: [lx, ly - 0.13, lz], r: [0, a + Math.PI / 4, 0] });
      L.push({ g: new THREE.BoxGeometry(0.15, 0.22, 0.15), c: 0xffc65c, c2: 0xfff0b2, p: [lx, ly + 0.01, lz], r: [0, a, 0] });
      lanterns.push([lx, ly, lz, 1.75, 0.44]);
    }

    const up = new THREE.Vector3(0, 1, 0);
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), dir = new THREE.Vector3(), mid = new THREE.Vector3();
    const q = new THREE.Quaternion(), scl = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < nPosts; i++) {
      const p0 = posts[i];
      const p1 = posts[(i + 1) % nPosts];
      const sub = 4;
      for (let k = 0; k < sub; k++) {
        const t0 = k / sub, t1 = (k + 1) / sub;
        const sag0 = Math.sin(t0 * Math.PI) * 0.38;
        const sag1 = Math.sin(t1 * Math.PI) * 0.38;
        vA.set(p0[0] + (p1[0] - p0[0]) * t0, 2.42 - sag0, p0[1] + (p1[1] - p0[1]) * t0);
        vB.set(p0[0] + (p1[0] - p0[0]) * t1, 2.42 - sag1, p0[1] + (p1[1] - p0[1]) * t1);
        dir.subVectors(vB, vA);
        const len = dir.length();
        dir.normalize();
        mid.addVectors(vA, vB).multiplyScalar(0.5);
        q.setFromUnitVectors(up, dir);
        B.push({ g: new THREE.CylinderGeometry(0.018, 0.018, len + 0.02, 3, 1, true), c: C.iron, m: new THREE.Matrix4().compose(mid, q, scl) });
        if (k > 0) {
          L.push({ g: new THREE.OctahedronGeometry(0.11, 0), c: lightCols[(i * 3 + k) % lightCols.length], p: [vA.x, vA.y - 0.1, vA.z] });
        }
      }
    }

    // north side cozy wooden warming arch / skating pavilion ornament (outside skate bounds)
    const gz = -RINK_R - 0.85;
    [-2.4, 2.4].forEach((gx) => {
      B.push({ g: box(0.45, 0.5, 0.45), c: 0x68758b, c2: 0x9aa6bc, p: [gx, 0.25, gz] });
      B.push({ g: cyl(0.16, 0.19, 3.3, 6, true), c: 0x5c3a20, c2: 0x8d5c36, p: [gx, 2.05, gz] });
      // flanking hero warm pavilion lanterns
      const hlz = gz + 0.44;
      B.push({ g: box(0.06, 0.06, 0.36), c: C.iron, p: [gx, 3.24, gz + 0.24] });
      B.push({ g: cone(0.24, 0.16, 4), c: 0x2f3545, c2: 0x566075, p: [gx, 3.10, hlz], r: [0, Math.PI / 4, 0] });
      B.push({ g: cyl(0.15, 0.11, 0.07, 4, true), c: 0x2f3545, p: [gx, 2.74, hlz], r: [0, Math.PI / 4, 0] });
      L.push({ g: new THREE.BoxGeometry(0.20, 0.28, 0.20), c: 0xffd06a, c2: 0xfff5c8, p: [gx, 2.91, hlz] });
      lanterns.push([gx, 2.91, hlz, 2.25, 0.52]);
    });
    B.push({ g: box(5.8, 0.26, 0.85), c: 0x4b2c18, c2: 0x7b4c2a, p: [0, 3.72, gz] });
    B.push({ g: box(6.0, 0.22, 0.96), c: 0xd0e2f6, c2: 0xffffff, p: [0, 3.94, gz] });
    B.push({ g: box(3.6, 0.85, 0.18), c: 0xb9473b, c2: 0xd95b4e, p: [0, 3.32, gz + 0.22] });
    // warm cream trim frame + 6-point golden snowflake emblem on the north pavilion banner (0 extra draw calls / 0 textures)
    B.push({ g: box(3.74, 0.08, 0.22), c: 0xf6ebd2, c2: 0xffffff, p: [0, 3.73, gz + 0.23] });
    B.push({ g: box(3.74, 0.08, 0.22), c: 0xf6ebd2, c2: 0xffffff, p: [0, 2.91, gz + 0.23] });
    B.push({ g: box(0.08, 0.86, 0.22), c: 0xf6ebd2, c2: 0xffffff, p: [-1.83, 3.32, gz + 0.23] });
    B.push({ g: box(0.08, 0.86, 0.22), c: 0xf6ebd2, c2: 0xffffff, p: [1.83, 3.32, gz + 0.23] });
    for (let si = 0; si < 3; si++) {
      B.push({ g: box(0.56, 0.06, 0.05), c: 0xffe08a, c2: 0xfff8dc, p: [0, 3.32, gz + 0.33], r: [0, 0, si * Math.PI / 3] });
    }
    B.push({ g: cyl(0.11, 0.11, 0.06, 6, true), c: 0xffd24d, c2: 0xfff6cf, p: [0, 3.32, gz + 0.34], r: [Math.PI / 2, 0, 0] });
    [-1.12, 1.12].forEach((sx) => {
      B.push({ g: box(0.24, 0.24, 0.05), c: 0xffeb9c, c2: 0xffffff, p: [sx, 3.32, gz + 0.33], r: [0, 0, Math.PI / 4] });
    });

    // WebGL1-safe breathing warm lantern & festoon bulb shader (0 extra draw calls)
    const lanternMat = new THREE.ShaderMaterial({
      uniforms: { uTime, uNight, uCalm },
      vertexShader: [
        "attribute vec3 color;",
        "varying vec3 vColor;",
        "varying float vPulse;",
        "uniform float uTime;",
        "uniform float uCalm;",
        "void main() {",
        "  vColor = color;",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  float ph = wp.x * 0.73 + wp.z * 0.59 + wp.y * 1.1;",
        "  vPulse = 1.0 + (0.09 * sin(uTime * 2.1 + ph) + 0.04 * sin(uTime * 4.5 + ph * 1.7)) * (1.0 - uCalm);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor;",
        "varying float vPulse;",
        "uniform float uNight;",
        "void main() {",
        "  vec3 col = vColor * (vPulse + uNight * 0.18);",
        "  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);",
        "}"
      ].join("\n")
    });

    const grp = new THREE.Group();
    grp.add(E.mesh(E.merge(B), E.vmat({ sparkle: true })));
    grp.add(E.mesh(E.merge(L), lanternMat));
    return { group: grp, lanterns };
  }

  /** Shared Ice Arch Gate geometry: icy crystal pillars + snow plinths + faceted ice arch + crystal finials. */
  function buildArchGeo(THREE, E) {
    return E.geo("sk.gateArch", () => {
      const P = [];
      const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8);
      const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 6);
      const dome = (r) => new THREE.SphereGeometry(r, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);

      // left & right crystalline ice columns
      [-1, 1].forEach((s) => {
        const px = s * GATE_HW;
        P.push({ g: dome(0.46), c: 0xcfe3f8, c2: 0xf7fbff, p: [px, 0, 0], s: [1.1, 0.55, 1.1] });
        P.push({ g: cyl(0.21, 0.27, GATE_H - 0.15, 6), c: 0x7bc8f6, c2: 0xe6f7ff, p: [px, (GATE_H - 0.15) / 2 + 0.08, 0] });
        P.push({ g: cyl(0.28, 0.28, 0.14, 6), c: 0x99d9fa, c2: 0xffffff, p: [px, GATE_H - 0.12, 0] });
        P.push({ g: cone(0.20, 0.42, 6), c: 0xb5e6ff, c2: 0xffffff, p: [px, GATE_H + 0.02, 0] });
      });

      // overhead ice crystal arch curve connecting both columns
      const archSegs = 8;
      const up = new THREE.Vector3(0, 1, 0);
      const a0 = new THREE.Vector3(), a1 = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Vector3();
      const q = new THREE.Quaternion(), scl = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < archSegs; i++) {
        const u0 = i / archSegs, u1 = (i + 1) / archSegs;
        const x0 = -GATE_HW + u0 * GATE_HW * 2, x1 = -GATE_HW + u1 * GATE_HW * 2;
        const y0 = GATE_H - 0.15 + Math.sin(u0 * Math.PI) * 0.35;
        const y1 = GATE_H - 0.15 + Math.sin(u1 * Math.PI) * 0.35;
        a0.set(x0, y0, 0);
        a1.set(x1, y1, 0);
        d.subVectors(a1, a0);
        const len = d.length();
        d.normalize();
        m.addVectors(a0, a1).multiplyScalar(0.5);
        q.setFromUnitVectors(up, d);
        P.push({ g: new THREE.CylinderGeometry(0.13, 0.13, len + 0.06, 6), c: 0x8fd6fb, c2: 0xf0fbff, m: new THREE.Matrix4().compose(m, q, scl) });
      }
      // frosted center support stem connecting arch crown cleanly up to floating answer banner
      P.push({ g: cyl(0.06, 0.08, 0.44, 6), c: 0x9fdaf9, c2: 0xf4fbff, p: [0, 2.84, 0] });
      return E.merge(P);
    });
  }

  /** Shared faceted 3D Ice Star geometry (for floating figure-8 collectibles). */
  function buildStarGeo(THREE, E) {
    return E.geo("sk.iceStar", () => {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 ? 0.24 : 0.56;
        if (i === 0) sh.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else sh.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 1 });
      g.center();
      return g;
    });
  }

  SD.Games.register({
    id: "skating",
    name: "Ice Skating",
    icon: "⛸️",
    color: 0xc8ecff,
    status: "ready",
    blurb: "Skate through glowing answer gates and chain spins!",
    unlock: { ride: "skates", label: "Get Ice Skates at the Lodge!" },

    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid;
      const HOOK = window.SD_SKATE_TEST || null;
      const TS = (HOOK && +HOOK.time) || 1;
      const grade = ctx.grade || 3;
      const young = grade <= 2;
      const a11yT = ctx.timeScale || 1;
      const maxSpd = a11yT > 1 ? MAX_SPD * Math.max(0.68, 1 / Math.sqrt(a11yT)) : MAX_SPD;
      const isLite = !!E.lite;
      const calmMode0 = !!(ctx.settings && ctx.settings.calmMode);
      const isCalm = () => !!(E.reduceMotion || (ctx.settings && ctx.settings.calmMode));
      if (SD.CoopGames && typeof SD.CoopGames.mount === "function") {
        SD.CoopGames.mount("skating", { reduceMotion: isCalm(), calm: calmMode0 });
      }
      const carveCap = isLite ? CARVE_MAX_LITE : CARVE_MAX;
      const ptsCap = isLite ? MAX_PTS_LITE : MAX_PTS;
      const uTime = E.uTime || { value: 0 };
      const uNight = E.nightFactor || { value: 0 };
      const uPtScale = E.uPointScale || { value: 420 };
      const uCalm = { value: (E.reduceMotion || calmMode0) ? 1.0 : 0.0 };
      const uSkater = { value: new THREE.Vector3(0, 5.4, 0) };
      const uSheenOffset = { value: new THREE.Vector2(0, 0) };
      const uIceGlow = { value: isLite ? 0.72 : 1.0 };
      const uIceSparkle = { value: isLite ? 0.0 : (E.reduceMotion || calmMode0 ? 0.2 : 1.0) };

      const sfx = (n, arg) => {
        try {
          const fn = A && A.sfx && A.sfx[n];
          if (fn) fn(arg);
        } catch (e) { /* audio optional */ }
      };

      /* ----- Cozy Winter Rink World (< 80 draw calls; <= 30 draws under ?kit=1) ----- */
      const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
      const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
      const kitHandles = [];
      E.snowAt(0, 0);
      ctx.add(S.ground(80, RINK_R));
      ctx.add(S.mountains({ full: true }));

      const trees = [
        [-17.2, -9.5, 1.3], [-19.5, -2.5, 1.15], [-16.5, 5.2, 1.05], [-15.2, -14.8, 1.4],
        [-9.8, -18.5, 1.35], [-2.5, -20.5, 1.45], [5.8, -19.5, 1.3], [12.5, -16.8, 1.35],
        [17.5, -10.2, 1.25], [19.8, -2.8, 1.15], [17.2, 5.8, 1.05], [-22.5, -14.0, 1.6],
        [22.5, -13.5, 1.55], [-14.0, -23.5, 1.65], [14.5, -23.0, 1.6], [0.5, -26.0, 1.7],
        [-23.5, 4.5, 1.35], [23.5, 3.8, 1.35], [-18.5, 11.2, 1.1], [18.8, 11.0, 1.1]
      ];
      if (kitOn) {
        const kitPines = SD.KitGames.mountPineForest(kitRoot, trees, { lod: 1, name: "sd_kit_skating_pines" });
        if (kitPines) kitHandles.push(kitPines);
      } else {
        ctx.add(S.forest(trees));
      }

      const drifts = [
        [-16.2, -6.0, 2.8, 0.85, 2.0, 0.4], [16.2, -6.0, 2.8, 0.85, 2.0, -0.4],
        [-14.5, 8.5, 2.6, 0.72, 1.8, 0.9], [14.5, 8.5, 2.6, 0.72, 1.8, -0.9],
        [-9.2, -15.2, 3.4, 0.95, 2.2, 0.2], [9.2, -15.2, 3.4, 0.95, 2.2, -0.2],
        [0, -17.5, 4.4, 1.1, 2.4, 0], [-21.0, -18.0, 5.5, 1.8, 3.8, 0.5],
        [21.0, -18.0, 5.5, 1.8, 3.8, -0.5], [0, -24.0, 8.5, 2.2, 4.2, 0]
      ];
      ctx.add(S.drifts(drifts));

      // glossy sparkling ice rink surface with motion-reactive sheen shimmer (WebGL1/r128 safe, 1 draw call)
      const iceTex = E.canvasTex(512, 512, (g, w, hh) => drawRinkIce(g, w, hh, U));
      iceTex.anisotropy = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
      const iceMat = new THREE.ShaderMaterial({
        uniforms: {
          uIceMap: { value: iceTex },
          uTime,
          uNight,
          uCalm,
          uSkater,
          uSheenOffset,
          uGlow: uIceGlow,
          uSparkle: uIceSparkle
        },
        vertexShader: [
          "varying vec2 vUv;",
          "varying vec3 vWorld;",
          "void main() {",
          "  vUv = uv;",
          "  vec4 wp = modelMatrix * vec4(position, 1.0);",
          "  vWorld = wp.xyz;",
          "  gl_Position = projectionMatrix * viewMatrix * wp;",
          "}"
        ].join("\n"),
        fragmentShader: [
          "uniform sampler2D uIceMap;",
          "uniform float uTime;",
          "uniform float uNight;",
          "uniform float uCalm;",
          "uniform vec3 uSkater;",
          "uniform vec2 uSheenOffset;",
          "uniform float uGlow;",
          "uniform float uSparkle;",
          "varying vec2 vUv;",
          "varying vec3 vWorld;",
          "void main() {",
          "  vec3 base = texture2D(uIceMap, vUv).rgb;",
          "  vec3 dayTint = mix(vec3(0.97, 0.99, 1.02), vec3(0.46, 0.57, 0.80), uNight);",
          "  vec3 col = base * dayTint;",
          "  float drift = (1.0 - uCalm) * (uTime * 0.16);",
          "  vec2 sUv = vWorld.xz * 0.11 + uSheenOffset * 0.85;",
          "  float d1 = sin(sUv.x * 2.1 + sUv.y * 1.45 - drift);",
          "  float d2 = sin(sUv.x * 1.1 - sUv.y * 2.3 + drift * 0.7 + 1.4);",
          "  float band = smoothstep(0.60, 0.99, d1 * 0.65 + d2 * 0.45);",
          "  float bandSoft = smoothstep(0.28, 0.96, 0.5 + 0.5 * d1);",
          "  vec3 sheenCol = mix(vec3(0.20, 0.27, 0.34), vec3(0.09, 0.16, 0.28), uNight);",
          "  col += sheenCol * (band * 0.52 + bandSoft * 0.11) * uGlow;",
          "  vec2 ds = vWorld.xz - uSkater.xy;",
          "  float pool = exp(-dot(ds, ds) * 0.18) * (0.10 + 0.18 * uSkater.z) * uGlow;",
          "  col += vec3(0.75, 0.92, 1.0) * pool;",
          "  if (uSparkle > 0.01) {",
          "    vec2 sp = vWorld.xz * 1.65;",
          "    float h = fract(sin(dot(floor(sp), vec2(12.9898, 78.233))) * 43758.5453);",
          "    vec2 dc = abs(fract(sp) - 0.5 - (vec2(h, fract(h * 17.3)) - 0.5) * 0.48);",
          "    float st = max(0.0, 1.0 - (dc.x + dc.y) * 9.0 - min(dc.x, dc.y) * 42.0);",
          "    float tw = 0.5 + 0.5 * sin(uTime * (1.8 + h * 2.2) * (1.0 - uCalm * 0.85) + h * 50.0 + (uSkater.x + uSkater.y) * 0.35);",
          "    col += vec3(1.0, 0.99, 0.94) * (step(0.86, h) * st * tw * tw * uSparkle * 0.68);",
          "  }",
          "  float rNorm = length(vWorld.xz) / 13.85;",
          "  float ang = (rNorm > 0.05) ? atan(vWorld.x, vWorld.z) : 0.0;",
          "  float lob = 0.45 + 0.55 * (0.5 + 0.5 * cos(ang * 12.0));",
          "  float rimGlow = smoothstep(0.75, 1.0, rNorm) * lob;",
          "  float lPulse = 0.92 + 0.08 * sin(uTime * 1.8 + ang * 3.0) * (1.0 - uCalm);",
          "  col += vec3(1.0, 0.72, 0.34) * rimGlow * (0.14 + 0.24 * uNight) * lPulse;",
          "  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);",
          "}"
        ].join("\n")
      });
      const iceMesh = E.mesh(new THREE.CircleGeometry(RINK_R + 0.35, 64), iceMat, 0, 0.02, 0);
      iceMesh.rotation.x = -Math.PI / 2;
      iceMesh.userData.noShadow = true;
      ctx.add(iceMesh);

      // perimeter boards, glowing warm lanterns, string lights, gazebo, benches, lamps, snowman, firepit
      const perim = buildRinkPerimeter(THREE, E, S, uTime, uNight, uCalm);
      ctx.add(perim.group);
      let kitPet = null;
      if (kitOn) {
        const kitBenches = SD.KitGames.mountProp(kitRoot, "prop_bench", {
          lod: 1,
          name: "sd_kit_skating_benches",
          instances: [
            { x: -16.4, y: 0, z: -0.6, ry: 1.534, scale: 1.15 },
            { x: 16.4, y: 0, z: -0.6, ry: -1.534, scale: 1.15 },
            { x: -11.4, y: 0, z: -10.6, ry: 0.72, scale: 1.15 },
            { x: 11.4, y: 0, z: -10.6, ry: -0.72, scale: 1.15 }
          ]
        });
        if (kitBenches) kitHandles.push(kitBenches);
        const kitLanterns = SD.KitGames.mountProp(kitRoot, "prop_lantern", {
          lod: 1,
          name: "sd_kit_skating_lanterns",
          instances: [
            { x: -14.8, y: 0, z: -7.8, ry: 0.6, scale: 1.45 },
            { x: 14.8, y: 0, z: -7.8, ry: 2.5, scale: 1.45 },
            { x: -11.8, y: 0, z: 9.8, ry: -0.7, scale: 1.45 },
            { x: 11.8, y: 0, z: 9.8, ry: -2.4, scale: 1.45 },
            { x: -4.2, y: 0, z: -14.3, ry: 0.0, scale: 1.45 },
            { x: 4.2, y: 0, z: -14.3, ry: 0.0, scale: 1.45 }
          ]
        });
        if (kitLanterns) kitHandles.push(kitLanterns);
        kitPet = SD.KitGames.mountCompanionPet(kitRoot, {
          x: -9.0, y: 0, z: 10.9, ry: 0.72, scale: 1.38,
          player: ctx.player,
          name: "sd_kit_skating_pet"
        });
        if (kitPet) kitHandles.push(kitPet);
      } else {
        [[-14.9, -2.5, Math.PI / 2], [14.9, -2.5, -Math.PI / 2]].forEach(([x, z, ry]) => {
          const b = S.bench();
          b.position.set(x, 0, z);
          b.rotation.y = ry;
          ctx.add(b);
        });
        [[-14.8, -7.8, 0.6], [14.8, -7.8, 2.5], [-11.8, 9.8, -0.7], [11.8, 9.8, -2.4]].forEach(([x, z, ry]) => {
          const lp = S.lamp();
          lp.position.set(x, 0, z);
          lp.rotation.y = ry;
          ctx.add(lp);
        });
        const sm = S.snowman();
        sm.position.set(11.4, 0, -10.8);
        sm.rotation.y = -0.75;
        ctx.add(sm);
        const fp = S.firepit();
        fp.position.set(-11.8, 0, -10.6);
        ctx.add(fp);
        ctx.add(S.shadows([[-14.9, -2.5, 1.4, 0.9], [14.9, -2.5, 1.4, 0.9], [-11.8, -10.6, 1.6], [0, -14.3, 3.2, 1.0]]));
      }

      /* ----- Tap target ripple ring + Skate carve track InstancedMesh ----- */
      const tapRingMat = new THREE.MeshBasicMaterial({ color: 0x70e4ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const tapRing = E.mesh(new THREE.RingGeometry(0.32, 0.56, 24), tapRingMat, 0, 0.036, 0);
      tapRing.rotation.x = -Math.PI / 2;
      tapRing.visible = false;
      ctx.add(tapRing);
      let tapPulse = 0;

      const carveGeo = new THREE.PlaneGeometry(0.088, 0.72);
      carveGeo.rotateX(-Math.PI / 2);
      const carveAlpha = new Float32Array(carveCap);
      const carveTint = new Float32Array(carveCap * 3);
      for (let i = 0; i < carveCap; i++) {
        carveTint[i * 3] = 0.92;
        carveTint[i * 3 + 1] = 0.97;
        carveTint[i * 3 + 2] = 1.0;
      }
      const carveAlphaAttr = new THREE.InstancedBufferAttribute(carveAlpha, 1);
      carveAlphaAttr.setUsage(THREE.DynamicDrawUsage);
      const carveTintAttr = new THREE.InstancedBufferAttribute(carveTint, 3);
      carveTintAttr.setUsage(THREE.DynamicDrawUsage);
      carveGeo.setAttribute("aAlpha", carveAlphaAttr);
      carveGeo.setAttribute("aTint", carveTintAttr);
      const carveMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: [
          "attribute float aAlpha;",
          "attribute vec3 aTint;",
          "varying vec2 vUv;",
          "varying float vAlpha;",
          "varying vec3 vTint;",
          "void main() {",
          "  vUv = uv;",
          "  vAlpha = aAlpha;",
          "  vTint = aTint;",
          "  vec4 mp = vec4(position, 1.0);",
          "  #ifdef USE_INSTANCING",
          "    mp = instanceMatrix * mp;",
          "  #endif",
          "  gl_Position = projectionMatrix * modelViewMatrix * mp;",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying vec2 vUv;",
          "varying float vAlpha;",
          "varying vec3 vTint;",
          "void main() {",
          "  if (vAlpha <= 0.01) discard;",
          "  float cx = abs(vUv.x - 0.5) * 2.0;",
          "  float cy = abs(vUv.y - 0.5) * 2.0;",
          "  float taper = max(0.0, 1.0 - cy * cy);",
          "  float edge = 1.0 - smoothstep(max(0.0, taper * 0.22), taper + 0.08, cx);",
          "  float glint = (1.0 - smoothstep(0.0, 0.60, cx)) * (1.0 - smoothstep(0.14, 0.95, cy));",
          "  vec3 col = mix(vTint * vec3(0.76, 0.90, 1.0), vec3(1.0, 1.0, 1.0), glint * 0.85);",
          "  float a = edge * (1.0 - smoothstep(0.62, 1.0, cy)) * vAlpha;",
          "  if (a <= 0.01) discard;",
          "  gl_FragColor = vec4(col, a);",
          "}"
        ].join("\n")
      });
      const carveMesh = new THREE.InstancedMesh(carveGeo, carveMat, carveCap);
      carveMesh.frustumCulled = false;
      carveMesh.renderOrder = 2;
      ctx.add(carveMesh);
      const carveLife = new Float32Array(carveCap);
      const carveMax = new Float32Array(carveCap);
      const carvePos = new Float32Array(carveCap * 3);
      const carveAng = new Float32Array(carveCap);
      const carveWid = new Float32Array(carveCap);
      let carveHead = 0, carveTintDirty = false;
      const cM4 = new THREE.Matrix4(), cQ = new THREE.Quaternion(), cE = new THREE.Euler();
      const cPos = new THREE.Vector3(), cScl = new THREE.Vector3();
      for (let i = 0; i < carveCap; i++) {
        cM4.makeScale(0, 0, 0);
        carveMesh.setMatrixAt(i, cM4);
      }
      carveMesh.instanceMatrix.needsUpdate = true;

      function dropCarve(x, z, ang, sideSign, r, g, b, wMul, lifeSec) {
        const i = carveHead;
        carveHead = (carveHead + 1) % carveCap;
        const ox = Math.cos(ang) * 0.135 * sideSign;
        const oz = -Math.sin(ang) * 0.135 * sideSign;
        carvePos[i * 3] = x + ox;
        carvePos[i * 3 + 1] = 0.028;
        carvePos[i * 3 + 2] = z + oz;
        carveAng[i] = ang;
        carveWid[i] = wMul || 1.0;
        const lf = lifeSec || 2.75;
        carveLife[i] = lf;
        carveMax[i] = lf;
        carveAlpha[i] = isCalm() ? 0.56 : 0.78;
        carveTint[i * 3] = r;
        carveTint[i * 3 + 1] = g;
        carveTint[i * 3 + 2] = b;
        carveTintDirty = true;
      }

      /* ----- Single THREE.Points pool (slots 0..13 = warm lantern halos; 14+ = ice shavings, puffs, sparkles, star ribbons) ----- */
      const ptPos = new Float32Array(ptsCap * 3);
      const ptVel = new Float32Array(ptsCap * 3);
      const ptCol = new Float32Array(ptsCap * 3);
      const ptLife = new Float32Array(ptsCap);
      const ptMax = new Float32Array(ptsCap);
      const ptSize = new Float32Array(ptsCap);
      const ptAlpha = new Float32Array(ptsCap);
      const ptKind = new Float32Array(ptsCap);
      const ptGrav = new Float32Array(ptsCap);
      const ptRot = new Float32Array(ptsCap);
      const ptSpin = new Float32Array(ptsCap);
      const ptSwirl = new Float32Array(ptsCap);
      for (let i = 0; i < ptsCap; i++) ptPos[i * 3 + 1] = -999;

      // Seed fixed cozy warm perimeter lantern halo slots (zero extra draw calls!)
      const lList = perim.lanterns;
      for (let i = 0; i < LANTERN_SLOTS && i < lList.length; i++) {
        const ln = lList[i];
        ptPos[i * 3] = ln[0];
        ptPos[i * 3 + 1] = ln[1];
        ptPos[i * 3 + 2] = ln[2];
        ptCol[i * 3] = 1.0;
        ptCol[i * 3 + 1] = 0.76;
        ptCol[i * 3 + 2] = 0.34;
        ptSize[i] = ln[3];
        ptAlpha[i] = ln[4];
        ptKind[i] = 4.0;
        ptLife[i] = 0;
      }

      const ptGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(ptPos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(ptCol, 3); colAttr.setUsage(THREE.DynamicDrawUsage);
      const sizeAttr = new THREE.BufferAttribute(ptSize, 1); sizeAttr.setUsage(THREE.DynamicDrawUsage);
      const alphaAttr = new THREE.BufferAttribute(ptAlpha, 1); alphaAttr.setUsage(THREE.DynamicDrawUsage);
      const kindAttr = new THREE.BufferAttribute(ptKind, 1); kindAttr.setUsage(THREE.DynamicDrawUsage);
      const rotAttr = new THREE.BufferAttribute(ptRot, 1); rotAttr.setUsage(THREE.DynamicDrawUsage);
      ptGeo.setAttribute("position", posAttr);
      ptGeo.setAttribute("aColor", colAttr);
      ptGeo.setAttribute("aSize", sizeAttr);
      ptGeo.setAttribute("aAlpha", alphaAttr);
      ptGeo.setAttribute("aKind", kindAttr);
      ptGeo.setAttribute("aRot", rotAttr);
      const ptMat = new THREE.ShaderMaterial({
        uniforms: { uScale: uPtScale, uTime, uCalm, uNight },
        transparent: true,
        depthWrite: false,
        vertexShader: [
          "uniform float uScale;",
          "uniform float uTime;",
          "uniform float uCalm;",
          "uniform float uNight;",
          "attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aKind; attribute float aRot;",
          "varying vec3 vColor; varying float vAlpha; varying float vKind; varying float vRot;",
          "void main() {",
          "  vColor = aColor; vKind = aKind; vRot = aRot;",
          "  float a = aAlpha;",
          "  float sz = aSize;",
          "  if (aKind > 3.5) {",
          "    float ph = position.x * 0.71 + position.z * 0.53;",
          "    float pulse = (0.09 * sin(uTime * 1.9 + ph) + 0.04 * sin(uTime * 3.7 + ph * 1.4)) * (1.0 - uCalm);",
          "    sz *= 1.0 + pulse * 0.45;",
          "    a *= (0.86 + pulse + uNight * 0.38);",
          "  }",
          "  vAlpha = a;",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = clamp(sz * uScale / max(0.5, -mv.z), 1.0, 96.0);",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying vec3 vColor; varying float vAlpha; varying float vKind; varying float vRot;",
          "void main() {",
          "  if (vAlpha <= 0.01) discard;",
          "  vec2 d = gl_PointCoord - 0.5;",
          "  float c = cos(vRot);",
          "  float s = sin(vRot);",
          "  vec2 dr = vec2(d.x * c - d.y * s, d.x * s + d.y * c);",
          "  float r = length(d) * 2.0;",
          "  float a = 0.0;",
          "  vec3 col = vColor;",
          "  if (vKind < 0.5) {",
          "    a = 1.0 - smoothstep(0.22, 1.0, r);",
          "  } else if (vKind < 1.5) {",
          "    vec2 ad = abs(dr);",
          "    float star = max(0.0, 1.0 - (ad.x + ad.y) * 3.8 - min(ad.x, ad.y) * 18.0);",
          "    float core = 1.0 - smoothstep(0.0, 0.55, r);",
          "    a = clamp(star + core * 0.72, 0.0, 1.0);",
          "    col = mix(vColor, vec3(1.0, 1.0, 1.0), core * 0.45);",
          "  } else if (vKind < 2.5) {",
          "    float ex = abs(dr.x) * 2.2;",
          "    float ey = abs(dr.y) * 6.8;",
          "    float shard = 1.0 - smoothstep(0.15, 1.0, ex + ey);",
          "    col = mix(vColor, vec3(1.0, 1.0, 1.0), shard * 0.65);",
          "    a = shard;",
          "  } else if (vKind < 3.5) {",
          "    float rx = abs(dr.x) * 2.05;",
          "    float ry = abs(dr.y - dr.x * dr.x * 0.65) * 4.4;",
          "    float rib = 1.0 - smoothstep(0.18, 1.0, rx * 0.72 + ry);",
          "    float halo = (1.0 - smoothstep(0.0, 1.0, r)) * 0.48;",
          "    float core = 1.0 - smoothstep(0.0, 0.42, rx + ry * 0.8);",
          "    col = mix(vColor, vec3(1.0, 0.99, 0.92), core * 0.75);",
          "    a = clamp(rib + halo, 0.0, 1.0);",
          "  } else {",
          "    float g = clamp(1.0 - r, 0.0, 1.0);",
          "    float core = 1.0 - smoothstep(0.0, 0.32, r);",
          "    col = mix(vColor, vec3(1.0, 0.95, 0.76), core * 0.65);",
          "    a = g * g * 0.48;",
          "  }",
          "  if (a * vAlpha <= 0.01) discard;",
          "  gl_FragColor = vec4(col, a * vAlpha);",
          "}"
        ].join("\n")
      });
      const ptsMesh = new THREE.Points(ptGeo, ptMat);
      ptsMesh.frustumCulled = false;
      ptsMesh.renderOrder = 6;
      ctx.add(ptsMesh);
      const ptPoolSpan = Math.max(1, ptsCap - LANTERN_SLOTS);
      let ptHead = LANTERN_SLOTS, ptDirty = false;

      function emitPt(x, y, z, vx, vy, vz, life, size, r, g, b, kind, grav, rot, spin, swirl) {
        const i = ptHead;
        ptHead = LANTERN_SLOTS + ((ptHead - LANTERN_SLOTS + 1) % ptPoolSpan);
        ptPos[i * 3] = x; ptPos[i * 3 + 1] = y; ptPos[i * 3 + 2] = z;
        ptVel[i * 3] = vx; ptVel[i * 3 + 1] = vy; ptVel[i * 3 + 2] = vz;
        ptCol[i * 3] = r; ptCol[i * 3 + 1] = g; ptCol[i * 3 + 2] = b;
        ptLife[i] = life; ptMax[i] = life; ptSize[i] = size; ptAlpha[i] = 1;
        ptKind[i] = kind; ptGrav[i] = grav;
        ptRot[i] = rot || 0; ptSpin[i] = spin || 0; ptSwirl[i] = swirl || 0;
        ptDirty = true;
      }

      function burstSparkles(x, y, z, count, spread) {
        const rm = !!E.reduceMotion;
        const calm = rm || !!(ctx.settings && ctx.settings.calmMode);
        const n = rm ? Math.ceil(count * 0.42) : calm ? Math.ceil(count * 0.65) : count;
        for (let i = 0; i < n; i++) {
          const c = SPARK_COLS[i % SPARK_COLS.length];
          const a = U.rand(0, Math.PI * 2);
          const sp = U.rand(0.8, (spread || 4.8) * (calm ? 0.78 : 1.0));
          emitPt(
            x + U.rand(-0.35, 0.35), y + U.rand(-0.2, 0.4), z + U.rand(-0.35, 0.35),
            Math.cos(a) * sp, U.rand(1.8, calm ? 3.8 : 5.2), Math.sin(a) * sp,
            U.rand(0.5, 1.05), U.rand(0.24, 0.46), c[0], c[1], c[2], 1, 5.2,
            U.rand(0, 6.28), rm ? 0 : U.rand(-3.2, 3.2), 0
          );
        }
      }

      /** Swirling double-helix glowing star-ribbon burst when passing through rink rings & collecting stars. */
      function burstStarRibbon(x, y, z, ry, isGate, count) {
        const rm = !!E.reduceMotion;
        const calm = rm || !!(ctx.settings && ctx.settings.calmMode);
        const n = rm ? Math.ceil(count * 0.42) : calm ? Math.ceil(count * 0.62) : count;
        const cR = Math.cos(ry || 0), sR = Math.sin(ry || 0);
        const baseR = isGate ? 1.15 : 0.45;
        for (let i = 0; i < n; i++) {
          const strand = i % 2 === 0 ? 1 : -1;
          const u = i / Math.max(1, n);
          const a = u * Math.PI * 2.2 * strand + (isGate ? 0 : 0.4);
          const lx = Math.cos(a) * (baseR + U.rand(-0.18, 0.25));
          const ly = (isGate ? -0.35 + u * 2.1 : -0.15 + u * 0.9) + U.rand(-0.15, 0.15);
          const lz = Math.sin(a) * 0.35;
          const wx = x + lx * cR - lz * sR;
          const wz = z + lx * sR + lz * cR;
          const sp = (isGate ? U.rand(2.0, 4.4) : U.rand(1.4, 3.0)) * (calm ? 0.72 : 1.0);
          const c = RIBBON_COLS[i % RIBBON_COLS.length];
          const isRib = i % 3 !== 0;
          emitPt(
            wx, y + ly * 0.55, wz,
            Math.cos(a) * sp, U.rand(isGate ? 1.4 : 1.2, calm ? 3.2 : 4.6), Math.sin(a) * sp,
            U.rand(0.68, 1.18), isRib ? U.rand(0.38, 0.62) : U.rand(0.28, 0.48),
            c[0], c[1], c[2], isRib ? 3 : 1, isRib ? 2.4 : 3.8,
            a, rm ? 0 : strand * U.rand(2.2, 4.5), rm ? 0 : strand * (calm ? 1.1 : 2.6)
          );
        }
      }

      function burstPuff(x, y, z, count, spread) {
        const rm = !!E.reduceMotion;
        const calm = rm || !!(ctx.settings && ctx.settings.calmMode);
        const n = rm ? Math.ceil(count * 0.5) : calm ? Math.ceil(count * 0.72) : count;
        for (let i = 0; i < n; i++) {
          const a = U.rand(0, Math.PI * 2);
          const sp = U.rand(0.6, (spread || 3.2) * (calm ? 0.8 : 1.0));
          emitPt(
            x + U.rand(-0.3, 0.3), y + U.rand(0.05, 0.35), z + U.rand(-0.3, 0.3),
            Math.cos(a) * sp, U.rand(1.1, 3.0), Math.sin(a) * sp,
            U.rand(0.35, 0.72), U.rand(0.22, 0.42), 0.93, 0.97, 1.0, 0, 4.8,
            0, 0, 0
          );
        }
      }

      /* ----- Ice Arch Gates pool (4 gates) ----- */
      const archGeo = buildArchGeo(THREE, E);
      const padGeo = E.geo("sk.gatePad", () => new THREE.PlaneGeometry(2.85, 1.5));
      const boardGeo = E.geo("sk.gateBoard", () => new THREE.PlaneGeometry(3.2, 1.36));
      const padTex = E.canvasTex(256, 128, drawGatePad);
      const gates = [];
      const gateHitObjs = [];
      for (let i = 0; i < 4; i++) {
        const grp = new THREE.Group();
        grp.visible = false;

        const archMat = E.soft(new THREE.MeshLambertMaterial({ vertexColors: true }), { sparkle: true, rim: 1.25 });
        const arch = new THREE.Mesh(archGeo, archMat);
        grp.add(arch);

        const padMat = new THREE.MeshBasicMaterial({ map: padTex, color: GATE_COLS[i], transparent: true, opacity: 0.72, depthWrite: false });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.032;
        pad.renderOrder = 2;
        if (kitOn) pad.visible = false;
        grp.add(pad);

        const tex = E.canvasTex(512, 236, (g) => drawGateBanner(g, "", i, 0));
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
        const boardMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
        const board = new THREE.Mesh(boardGeo, boardMat);
        board.position.set(0, BANNER_Y, 0);
        board.userData.gateIdx = i;
        grp.add(board);

        arch.userData.gateIdx = i;
        gateHitObjs.push(arch, board);
        ctx.add(grp);
        gates.push({ idx: i, grp, arch, archMat, pad, padMat, board, tex, x: 0, z: 0, ry: 0, text: "", ans: null, state: 0, pulse: 0, active: false });
      }

      /* ----- Collectible Floating Ice Stars pool (4 stars in figure-8 arc) ----- */
      const starGeo = buildStarGeo(THREE, E);
      const starMat = E.soft(new THREE.MeshLambertMaterial({ color: 0xffdf59, emissive: 0x5c3e00, emissiveIntensity: 0.45 }), { rim: 1.4, sparkle: true });
      const starShadowGeo = E.geo("sk.starRing", () => {
        const g = new THREE.RingGeometry(0.18, 0.46, 20);
        g.rotateX(-Math.PI / 2);
        return g;
      });
      const starShadowMat = new THREE.MeshBasicMaterial({ color: 0x70dcff, transparent: true, opacity: 0.42, depthWrite: false });
      const iceStars = [];
      for (let i = 0; i < STAR_COUNT; i++) {
        const grp = new THREE.Group();
        const mesh = new THREE.Mesh(starGeo, starMat);
        mesh.position.y = 1.15;
        grp.add(mesh);
        const ring = new THREE.Mesh(starShadowGeo, starShadowMat);
        ring.position.y = 0.034;
        ring.renderOrder = 2;
        if (kitOn) ring.visible = false;
        grp.add(ring);
        grp.visible = false;
        ctx.add(grp);
        iceStars.push({ idx: i, grp, mesh, ring, x: 0, z: 0, active: false, spawnT: 0 });
      }

      /* ----- Equip Kid with Ice Skates ----- */
      let kx = 0, kz = 5.4, prevKx = 0, prevKz = 5.4;
      let vx = 0, vz = 0, heading = Math.PI;
      let carveLean = 0, carveLeanV = 0, glidePitch = 0, carveStepAcc = 0, sprayAcc = 0;
      let sqY = 1, sqV = 0, jumpT = 0, jumpDur = 0, jumpAmp = 0, spinSprayT = 0, ribbonGlowT = 0;
      let sheenX = 0, sheenZ = 0;
      let tx = 0, tz = 5.4, hasTarget = false, dragging = false;
      function triggerJumpTwirl(power) {
        const rm = !!E.reduceMotion;
        const calm = rm || !!(ctx.settings && ctx.settings.calmMode);
        const p = power || 1.0;
        sqV = Math.max(sqV, rm ? 1.8 * p : calm ? 2.8 * p : 4.2 * p);
        jumpDur = rm ? 0.36 : 0.62;
        jumpT = jumpDur;
        jumpAmp = rm ? 0.16 * p : calm ? 0.28 * p : 0.44 * p;
        spinSprayT = rm ? 0.25 : 0.68;
      }
      function triggerMiniHop() {
        const rm = !!E.reduceMotion;
        sqV = Math.max(sqV, rm ? 1.2 : 2.5);
        if (jumpT <= 0.01) {
          jumpDur = 0.28;
          jumpT = jumpDur;
          jumpAmp = rm ? 0.08 : 0.18;
        }
      }
      /* When is a gate an answer? Only when the child chose the way into it: the gate they tapped, or any gate they steer into by key or by a
         tap on the ice. Not one on the way to a tapped gate, nor one the skater still glides into after a change of mind. Counted in game
         time, so a slow frame changes nothing. A gate that did not count stays closed until the skater is clear of it (G.crossing). */
      const GRACE = 0.35;
      let aimGate = -1;                     // the gate the child tapped
      let steerBy = "", changeT = -9;       // "keys" or "tap", and when that last changed on the move
      let steered = false;                  // has the child steered since this question came? Gliding on from before is no answer
      function noteSteer(by, fresh, aim) {
        if (aimGate !== aim ? aimGate >= 0 : (fresh || by !== steerBy) && Math.hypot(vx, vz) > 0.5) changeT = T;
        steerBy = by; aimGate = aim; steered = true;
      }

      kid.place(kx, kz, Math.PI);
      if (typeof kid.setRide === "function") kid.setRide("skates");
      kid.poseHook = (k) => {
        const actFade = k.act ? 0.35 : 1;
        const lean = carveLean * actFade;
        const jumpLift = jumpT > 0 && jumpDur > 0 ? Math.sin(U.clamp(jumpT / jumpDur, 0, 1) * Math.PI) * jumpAmp : 0;
        const sy = U.clamp(sqY, 0.84, 1.22);
        const sxz = 1 / Math.sqrt(sy);
        if (k.body) {
          if (k.body.rotation) {
            k.body.rotation.z += lean;
            k.body.rotation.x += glidePitch * actFade;
          }
          if (k.body.position && jumpLift > 0) k.body.position.y += jumpLift;
          if (k.body.scale) {
            k.body.scale.x *= sxz;
            k.body.scale.y *= sy;
            k.body.scale.z *= sxz;
          }
        }
        if (k.torso && k.torso.rotation) {
          k.torso.rotation.z += lean * 0.42;
          k.torso.rotation.x += glidePitch * 0.65 * actFade;
        }
        if (k.head && k.head.rotation) {
          // head counter-balances softly to gaze gracefully into the turn
          k.head.rotation.z -= lean * 0.56;
        }
        if (k.rideG) {
          if (k.rideG.rotation) k.rideG.rotation.z += lean;
          if (k.rideG.position && jumpLift > 0) k.rideG.position.y += jumpLift;
        }
        k.airY = jumpLift;
      };

      /* ----- Game State ----- */
      let T = 0;
      let phase = "intro";        // "intro" | "play" | "finish"
      let roundState = "idle";    // "idle" | "active" | "celebrate" | "explain" | "between"
      let roundIdx = 0;
      let rightCount = 0;
      let streak = 0;
      let bestStreak = 0;
      let starsCollected = 0;
      let stateT = 0;
      let gateAge = 0;
      let explainVisited = false, wrongT = 0;
      let q = null, qShownAt = 0, qRecorded = false, rightGateIdx = 0;
      let starArcPhase = 0;
      let finT = 0, ended = false, finSpun = false, confAcc = 0;
      const keys = { u: false, d: false, l: false, r: false };

      const KEYMAP = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r" };
      const onKeyDown = (e) => {
        const k = KEYMAP[e.code] || KEYMAP[e.key];
        if (!k || !ctx.alive || SD.Q.isOpen()) return;
        if (e.target && e.target.closest && e.target.closest("input,textarea")) return;
        keys[k] = true;
        hasTarget = false;
        noteSteer("keys", false, -1);
        e.preventDefault();
      };
      const onKeyUp = (e) => {
        const k = KEYMAP[e.code] || KEYMAP[e.key];
        if (k) keys[k] = false;
      };
      const onBlur = () => { keys.u = keys.d = keys.l = keys.r = false; dragging = false; };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", onBlur);

      function updateChips() {
        const rNum = Math.max(1, Math.min(ROUNDS, roundIdx || 1));
        const list = [
          { id: "round", icon: "⛸️", label: "Round", value: `${rNum}/${ROUNDS}` },
          { id: "stars", icon: "⭐", label: "Stars", value: starsCollected }
        ];
        if (streak >= 2) list.push({ id: "streak", icon: "🔥", label: "Streak", value: `x${streak}` });
        else list.push({ id: "score", icon: "🎯", label: "Right", value: rightCount });
        ctx.chips(list);
      }

      function reportTestState() {
        if (!HOOK) return;
        HOOK.state = {
          phase,
          roundState,
          round: roundIdx,
          total: ROUNDS,
          right: rightCount,
          stars: starsCollected,
          streak,
          bestStreak,
          coins: ctx.earned(),
          x: +kx.toFixed(2),
          z: +kz.toFixed(2),
          speed: +Math.hypot(vx, vz).toFixed(2)
        };
      }

      function clampToRink(x, z, margin) {
        const maxR = RINK_R - (margin || 0.85);
        const d = Math.hypot(x, z);
        if (d > maxR && d > 1e-5) return [x * (maxR / d), z * (maxR / d)];
        return [x, z];
      }

      function setTapTarget(x, z, showRing) {
        const p = clampToRink(x, z, 0.9);
        tx = p[0];
        tz = p[1];
        hasTarget = true;
        const aimed = gates.find((g) => g.active && Math.hypot(g.x - x, g.z - z) < GATE_HW);
        noteSteer("tap", showRing, aimed ? aimed.idx : -1);
        if (showRing) {
          tapRing.position.set(tx, 0.036, tz);
          tapRing.scale.setScalar(0.5);
          tapRing.visible = true;
          tapPulse = 1;
        }
      }

      ctx.onPointer((e) => {
        if (phase === "finish") return;
        if (e.type === "down") {
          const hit = e.hit(gateHitObjs);
          if (hit && hit.object && hit.object.userData.gateIdx != null) {
            const g = gates[hit.object.userData.gateIdx];
            if (g && g.active && g.grp.visible) {
              setTapTarget(g.x, g.z, true);
              sfx("tap");
              return;
            }
          }
          const gnd = e.ground(0.02);
          if (gnd) {
            dragging = true;
            setTapTarget(gnd.x, gnd.z, true);
          }
        } else if (e.type === "move" && dragging) {
          const gnd = e.ground(0.02);
          if (gnd) setTapTarget(gnd.x, gnd.z, false);
        } else if (e.type === "up") {
          dragging = false;
        }
      });

      function setGateVisual(G, state) {
        G.state = state;
        if (state !== 1) G.pad.scale.setScalar(1);
        drawGateBanner(G.tex.sdCanvas.getContext("2d"), G.text, G.idx, state);
        G.tex.needsUpdate = true;
        if (state === 1) {
          G.padMat.color.setHex(0x36e679);
          G.padMat.opacity = 0.92;
          G.archMat.color.setHex(0xd6ffe6);
          G.archMat.emissive.setHex(0x1fa64a);
          G.archMat.emissiveIntensity = 0.52;
        } else if (state === 2) {
          G.padMat.color.setHex(0x8a94a6);
          G.padMat.opacity = 0.35;
          G.archMat.color.setHex(0xa8b3c4);
          G.archMat.emissive.setHex(0x000000);
          G.archMat.emissiveIntensity = 0;
        } else {
          G.padMat.color.setHex(GATE_COLS[G.idx]);
          G.padMat.opacity = 0.72;
          G.archMat.color.setHex(0xffffff);
          G.archMat.emissive.setHex(GATE_COLS[G.idx]);
          G.archMat.emissiveIntensity = 0.16;
        }
      }

      const refreshGateTex = () => {
        if (!ctx.alive) return;
        for (let i = 0; i < gates.length; i++) {
          if (gates[i].active) {
            drawGateBanner(gates[i].tex.sdCanvas.getContext("2d"), gates[i].text, i, gates[i].state);
            gates[i].tex.needsUpdate = true;
          }
        }
      };
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(refreshGateTex);
      }
      const unsubAccess = SD.Access && SD.Access.onChange ? SD.Access.onChange(refreshGateTex) : null;

      /** Place 4 floating Ice Stars in a graceful figure-8 arc clear of gates and the kid. */
      function spawnFigure8Stars() {
        starArcPhase += 0.75;
        const rot = starArcPhase;
        const cr = Math.cos(rot), sr = Math.sin(rot);
        for (let i = 0; i < STAR_COUNT; i++) {
          const st = iceStars[i];
          const u = -Math.PI * 0.65 + (i / (STAR_COUNT - 1)) * Math.PI * 1.3;
          let sx = 7.4 * Math.sin(u);
          let sz = 4.3 * Math.sin(2 * u);
          let wx = sx * cr - sz * sr;
          let wz = sx * sr + sz * cr;
          // nudge clear of active gates and skater
          for (let pass = 0; pass < 4; pass++) {
            for (let gI = 0; gI < gates.length; gI++) {
              const G = gates[gI];
              if (!G.active) continue;
              const dx = wx - G.x, dz = wz - G.z, d = Math.hypot(dx, dz);
              if (d < 2.6) {
                const ang = d > 0.05 ? Math.atan2(dz, dx) : i * 1.5;
                wx = G.x + Math.cos(ang) * 2.8;
                wz = G.z + Math.sin(ang) * 2.8;
              }
            }
            const kd = Math.hypot(wx - kx, wz - kz);
            if (kd < 2.6) {
              const ang = kd > 0.05 ? Math.atan2(wz - kz, wx - kx) : i * 1.5;
              wx = kx + Math.cos(ang) * 2.7;
              wz = kz + Math.sin(ang) * 2.7;
            }
          }
          const cl = clampToRink(wx, wz, 1.8);
          st.x = cl[0];
          st.z = cl[1];
          st.active = true;
          st.spawnT = T;
          st.grp.position.set(st.x, 0, st.z);
          st.grp.scale.setScalar(0.01);
          st.grp.visible = true;
        }
      }

      /** Place 3-4 Ice Arch Gates >= 4.5 units apart and >= 4.5 units from the skater. */
      function layoutGates(nAns) {
        const baseAngles = nAns <= 2 ? [-1.57, 1.57] : nAns === 3 ? [-2.25, -0.15, 1.95] : [-2.35, -0.78, 0.78, 2.35];
        const radii = nAns <= 2 ? [7.6, 7.6] : nAns === 3 ? [7.6, 8.2, 7.6] : [7.8, 8.4, 7.8, 8.4];
        let bestPts = null, bestScore = -1;
        const baseRot = roundIdx * 0.95 + U.rand(-0.25, 0.25);

        for (let t = 0; t < 8; t++) {
          const rot = baseRot + (t * Math.PI) / 4;
          const pts = [];
          let minKid = Infinity;
          let minPair = Infinity;
          for (let i = 0; i < nAns; i++) {
            const a = baseAngles[i] + rot;
            const r = radii[i];
            const px = Math.sin(a) * r;
            const pz = -Math.cos(a) * r;
            pts.push([px, pz]);
            minKid = Math.min(minKid, Math.hypot(px - kx, pz - kz));
            for (let j = 0; j < i; j++) {
              minPair = Math.min(minPair, Math.hypot(px - pts[j][0], pz - pts[j][1]));
            }
          }
          const score = Math.min(minKid, minPair);
          if (score > bestScore) { bestScore = score; bestPts = pts; }
        }
        return bestPts;
      }

      function startRound() {
        roundIdx++;
        const nq = ctx.nextQuestion();
        if (nq.card) { askOnCard(nq.q); return; }
        q = nq;
        let ans = q.answers.slice();
        if (ans.length > 4) {
          const rightA = ans.find((a) => a.correct) || ans[0];
          ans = U.shuffle(U.shuffle(ans.filter((a) => a !== rightA)).slice(0, 3).concat([rightA]));
        }
        rightGateIdx = Math.max(0, ans.findIndex((a) => a.correct));
        qShownAt = T;
        qRecorded = false;
        explainVisited = false;
        aimGate = -1;
        steered = false;
        const wait = SD.Q.rushWait();     // after hasty wrong answers the question stands alone for a moment, then the gates rise
        gateAge = -wait;
        roundState = "active";

        const pts = layoutGates(ans.length);
        for (let i = 0; i < 4; i++) {
          const G = gates[i];
          if (i >= ans.length) {
            G.active = false;
            G.grp.visible = false;
            continue;
          }
          const a = ans[i];
          G.text = a.text != null && a.text !== "" ? String(a.text) : plain(a.html || "");
          G.ans = a;
          G.x = pts[i][0];
          G.z = pts[i][1];
          // orient gate opening generally toward rink center/player
          G.ry = Math.atan2(-G.x, -G.z + 2.5);
          G.pulse = 0;
          G.crossing = false;
          G.active = true;
          setGateVisual(G, 0);
          G.grp.position.set(G.x, 0, G.z);
          G.grp.rotation.y = G.ry;
          G.board.rotation.y = Math.atan2(E.camera.position.x - G.x, E.camera.position.z - G.z) - G.ry;
          G.grp.scale.setScalar(0.01);
          G.grp.visible = true;
        }

        spawnFigure8Stars();
        updateChips();

        // an answer picked in the workspace is a tap on its gate: a gate crossed on the way does not count
        if (SD.Whiteboard) SD.Whiteboard.setPick(q, ans, (i) => { if (roundState === "active" && !qRecorded) { setTapTarget(gates[i].x, gates[i].z, true); } });
        const title = q.title || q.speak || "Skate through the right gate!";
        ctx.banner(title, 0, q.speak || title);
        if (SD.Q && SD.Q.speechParts && ctx.settings && ctx.settings.readChoices !== false && q.speakChoices !== false) {
          try { A.say(SD.Q.speechParts(q, true)); } catch (e) { /* speech optional */ }
        }
        sfx("jingle");
        reportTestState();
      }

      /** No allowed skill has short answers for the gates: ask on the card (skating pauses), then skate the result.
          The stars stay out for a few seconds of free skating before the next card. */
      async function askOnCard(cq) {
        roundState = "card";
        spawnFigure8Stars();
        updateChips();
        reportTestState();
        const ok = await ctx.askCard(cq);
        if (ok) skateRight("");
        else { skateWrong(); ctx.banner("Not quite. Keep skating!", 1900 * a11yT, true); }
        stateT = 4.5 * a11yT;
        updateChips();
        reportTestState();
      }
      /** Right answer (already paid when it was recorded): a spin and sparkles. label = the answer to show ("" after the card, which showed it). */
      function skateRight(label) {
        rightCount++;
        streak++;
        bestStreak = Math.max(bestStreak, streak);
        if (SD.CoopGames && typeof SD.CoopGames.tick === "function") SD.CoopGames.tick(1);
        roundState = "celebrate";
        stateT = 1.55 * a11yT;

        kid.react(E.reduceMotion ? "hop" : "spin");
        if (kitPet) kitPet.celebrate("right_answer");
        ribbonGlowT = 1.65;
        triggerJumpTwirl(1.0);
        burstSparkles(kx, 1.2, kz, 18, 4.2);
        if (A && A.sfx && A.sfx.combo) sfx("combo", streak);
        else sfx("right");
        if (streak >= 3 && A && A.sfx && A.sfx.sparkle) sfx("sparkle");

        const streakTag = streak >= 3 ? `  🔥 x${streak}` : streak === 2 ? "  ✨ x2" : "";
        ctx.banner(`Yes!${label ? " " + label : ""}${streakTag}  ${ctx.money(ctx.gain())}`, 1500);
      }
      /** Wrong answer: a wobble in a puff of snow. */
      function skateWrong() {
        streak = 0;
        roundState = "explain";
        sqV = Math.min(sqV, -2.6);
        if (A && A.sfx && A.sfx.oops) sfx("oops");
        else sfx("wrong");
        sfx("crunch");
        kid.react("oops");
        burstPuff(kx, 0.45, kz, 26, 3.5);
        vx *= 0.35;
        vz *= 0.35;
        hasTarget = false;
      }

      function handleGatePass(G) {
        if (roundState === "explain") {
          if (G.idx === rightGateIdx && !explainVisited) {
            explainVisited = true;
            G.pulse = 1;
            sfx("right");
            kid.react("hop");
            triggerJumpTwirl(0.55);
            burstStarRibbon(G.x, 1.4, G.z, G.ry, true, 22);
            ctx.banner("That’s it! ✨", 1000);
            stateT = Math.min(stateT, Math.max(0.75, wrongT + ctx.wrongSecs() * TS - T));     // the explanation still stays its time
          }
          return;
        }
        if (roundState !== "active" || qRecorded) return;
        qRecorded = true;
        const worked = SD.Whiteboard ? SD.Whiteboard.spent() : 0;      // the clock of the game stood still meanwhile
        const ms = Math.max(100, Math.round(((T - qShownAt) * 1000) / TS) + worked);
        const ok = G.idx === rightGateIdx;
        q.tapMs = Math.round((gateAge * 1000) / TS) + worked;     // from when the gates stood
        q.picked = G.text;
        try { ctx.Q.record(q, ok, ms); } catch (e) { console.error(e); }

        const rightG = gates[rightGateIdx];
        if (ok) {
          setGateVisual(G, 1);
          G.pulse = 1;
          burstStarRibbon(G.x, 1.5, G.z, G.ry, true, 36);
          skateRight(G.text);
        } else {
          skateWrong();
          setGateVisual(G, 2);
          setGateVisual(rightG, 1);
          rightG.pulse = 1;
          stateT = Math.max(young ? 4.2 : 3.4, ctx.wrongSecs()) * a11yT;
          wrongT = T;

          const ex = q.explain ? plain(q.explain) : "";
          const exSay = q.explainSay ? plain(q.explainSay) : ex;
          if (ex) ctx.banner(`Not quite. ${ex}`, 0, `Not quite. ${exSay}`);
          else ctx.banner(`Not quite! The answer is ${rightG.text}`, 0, `Not quite. The answer is ${rightG.text}`);
        }
        updateChips();
        reportTestState();
      }

      function collectStar(st) {
        st.active = false;
        st.grp.visible = false;
        starsCollected++;
        ctx.pickup("star");
        burstStarRibbon(st.x, 1.15, st.z, heading, false, 18);
        triggerMiniHop();
        if (starsCollected % 3 === 0) {
          sfx("jingle");
          if (roundState !== "celebrate" && roundState !== "explain") {
            ctx.banner("3 Ice Stars! ⭐", 1600);
          }
        } else {
          if (A && A.sfx && A.sfx.chime) sfx("chime");
          else sfx("sparkle");
        }
        if (!kid.act) kid.react("hop");
        updateChips();
        reportTestState();
        // no new stars here: the next set comes with the next question, so skating past the question never pays
      }

      function finishGame() {
        if (ended) return;
        ended = true;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        if (A.rideAudio) A.rideAudio(null, 0);
        const title = rightCount >= 5 ? "Figure-Skating Star!" : rightCount >= 3 ? "Super Skating!" : "Nice Skating!";
        const lines = [
          `Right gates: ${rightCount} of ${ROUNDS}`,
          `Ice Stars collected: ${starsCollected}`
        ];
        if (bestStreak >= 2) lines.push(`Best streak: ${bestStreak} in a row`);
        ctx.finish({
          title,
          lines,
          right: rightCount,
          total: ROUNDS,
          score: rightCount * 12 + starsCollected * 3 + bestStreak * 4
        });
      }

      /* ----- Test hook API ----- */
      if (HOOK) {
        HOOK.api = {
          skateTo(x, z) { setTapTarget(x, z, true); },
          gates() {
            return gates.filter((g) => g.active).map((g) => ({
              index: g.idx, x: g.x, z: g.z, text: g.text, correct: g.idx === rightGateIdx, state: g.state
            }));
          },
          stars() {
            return iceStars.filter((s) => s.active).map((s) => ({ index: s.idx, x: s.x, z: s.z, active: s.active }));
          },
          hitGate(correct) {
            const target = correct
              ? gates[rightGateIdx]
              : gates.find((g) => g.active && g.idx !== rightGateIdx);
            if (!target || !target.active) return false;
            setTapTarget(target.x, target.z, false);
            return true;
          },
          collectStar(i) {
            const s = i != null ? iceStars[i] : iceStars.find((x) => x.active);
            if (!s || !s.active) return false;
            setTapTarget(s.x, s.z, false);
            return true;
          }
        };
      }

      /* ----- Initial Camera & Intro ----- */
      const camPos = [0, 10.6, 20.2], camLook = [0, 2.1, -1.6];
      ctx.camera([0, 11.2, 26.0], [0, 1.2, 0], true);
      ctx.camera(camPos, camLook);
      updateChips();
      ctx.banner("Tap, drag, or use arrow keys to skate!", 2200, "Skate around, catch stars, and find the right answers!");
      kid.react("wave");
      reportTestState();

      /* ----- Main Frame Loop ----- */
      ctx.every((dt0) => {
        if (dt0 <= 0) return;
        const dt = dt0 * TS;
        T += dt;

        // autopilot option for automated verification
        if (HOOK && HOOK.steer && phase === "play" && roundState === "active" && gateAge > 0.4) {
          const tgt = HOOK.steer === "wrong"
            ? gates.find((g) => g.active && g.idx !== rightGateIdx)
            : gates[rightGateIdx];
          if (tgt && tgt.active) setTapTarget(tgt.x, tgt.z, false);
        }

        // intro -> Round 1
        if (phase === "intro" && T >= Math.max(1.35, ctx.settle())) {
          phase = "play";
          startRound();
        }

        // skating physics (smooth ice glide + carve lean)
        prevKx = kx;
        prevKz = kz;
        let ax = 0, az = 0, braking = false;
        if (phase !== "finish") {
          const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
          const iz = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
          if (ix || iz) {
            const il = Math.hypot(ix, iz);
            ax = ix / il;
            az = iz / il;
            braking = ax * vx + az * vz < -0.5;      // pushing against the glide is a change of mind too
          } else if (hasTarget) {
            const dx = tx - kx, dz = tz - kz;
            const d = Math.hypot(dx, dz);
            if (d < 0.48) {
              hasTarget = false;
            } else {
              const ramp = U.clamp(d / 1.8, 0.32, 1);
              ax = (dx / d) * ramp;
              az = (dz / d) * ramp;
            }
          }
        }

        if (ax || az) {
          vx += (ax * maxSpd - vx) * Math.min(1, dt * (ACCEL / maxSpd) * 2.2);
          vz += (az * maxSpd - vz) * Math.min(1, dt * (ACCEL / maxSpd) * 2.2);
        } else {
          const drag = Math.exp(-dt * (phase === "finish" ? 3.5 : COAST_DRAG));
          vx *= drag;
          vz *= drag;
        }

        const spd = Math.hypot(vx, vz);
        if (spd > maxSpd) {
          vx *= maxSpd / spd;
          vz *= maxSpd / spd;
        }
        if (spd < 0.04 && !ax && !az) { vx = 0; vz = 0; }

        kx += vx * dt;
        kz += vz * dt;

        // smooth boundary slide along wooden rink boards
        const distR = Math.hypot(kx, kz);
        if (distR > SKATE_R) {
          const nx = kx / distR, nz = kz / distR;
          kx = nx * SKATE_R;
          kz = nz * SKATE_R;
          const vn = vx * nx + vz * nz;
          if (vn > 0) {
            vx -= vn * nx * 1.15;
            vz -= vn * nz * 1.15;
            if (vn > 3.2) sfx("crunch");
          }
          hasTarget = false;
        }

        const curSpd = Math.hypot(vx, vz);
        const speed01 = U.clamp(curSpd / MAX_SPD, 0, 1);
        const rmNow = !!E.reduceMotion;
        const calmNow = rmNow || !!(ctx.settings && ctx.settings.calmMode);
        uCalm.value = calmNow ? 1.0 : 0.0;
        uIceSparkle.value = isLite ? 0.0 : (rmNow ? 0.14 : calmNow ? 0.28 : 1.0);
        const sdt = Math.min(0.05, dt);

        let turnRate = 0;
        if (curSpd > 0.25) {
          const wantH = Math.atan2(vx, vz);
          const diff = Math.atan2(Math.sin(wantH - heading), Math.cos(wantH - heading));
          turnRate = U.clamp(diff / Math.max(0.016, dt), -6.5, 6.5);
          heading = wantH;
          kid.faceTo(heading);
        } else if (phase === "finish") {
          kid.faceTo(0);
        }

        // Graceful damped spring banking lean + forward glide tuck
        const leanLimit = rmNow ? 0.15 : calmNow ? 0.24 : 0.34;
        const wantLean = U.clamp(-turnRate * 0.068 * (0.35 + speed01 * 0.65), -leanLimit, leanLimit);
        carveLeanV += ((wantLean - carveLean) * 85 - carveLeanV * 13) * sdt;
        carveLean = U.clamp(carveLean + carveLeanV * sdt, -leanLimit, leanLimit);
        const wantPitch = (rmNow ? 0.04 : 0.13) * speed01;
        glidePitch += (wantPitch - glidePitch) * Math.min(1, sdt * 8);

        // Joyful jump-twirl squash-stretch spring (zero allocations)
        if (jumpT > 0) {
          jumpT = Math.max(0, jumpT - dt);
          if (jumpT === 0) sqV = Math.min(sqV, rmNow ? -1.4 : -3.2); // soft landing squash
        }
        sqV += ((1.0 - sqY) * 145 - sqV * 12) * sdt;
        sqY = U.clamp(sqY + sqV * sdt, 0.84, 1.22);
        if (spinSprayT > 0) spinSprayT = Math.max(0, spinSprayT - dt);
        if (ribbonGlowT > 0) ribbonGlowT = Math.max(0, ribbonGlowT - dt);

        // Soft motion-reactive glossy ice sheen offset & skater reflection pool
        if (calmNow) {
          sheenX *= Math.exp(-sdt * 3.0);
          sheenZ *= Math.exp(-sdt * 3.0);
        } else {
          sheenX += (kx * 0.08 + vx * 0.045 - sheenX) * Math.min(1, sdt * 3.2);
          sheenZ += (kz * 0.08 + vz * 0.045 - sheenZ) * Math.min(1, sdt * 3.2);
        }
        uSkater.value.set(kx, kz, speed01);
        uSheenOffset.value.set(sheenX, sheenZ);

        kid.root.position.set(kx, 0, kz);
        kid.walk = speed01 > 0.03 ? U.clamp(speed01 * 1.12, 0.15, 1) : 0;

        if (A.rideAudio) A.rideAudio(phase === "finish" ? null : "skates", phase === "finish" ? 0 : speed01);

        // Crisp silver skate carve trails + fine ice-shaving spray on turns & spins
        const sharpness = Math.abs(turnRate);
        const turningHard = sharpness > 1.15;
        const spinning = spinSprayT > 0;
        if (curSpd > 0.65 || spinning) {
          const stepGoal = spinning ? 0.24 : turningHard ? 0.28 : 0.38;
          carveStepAcc += Math.max(curSpd, spinning ? 4.2 : 0) * dt;
          if (carveStepAcc >= stepGoal) {
            carveStepAcc = 0;
            const ang = spinning ? T * 9.5 : Math.atan2(vx, vz);
            const gMix = ribbonGlowT > 0;
            const cr = gMix ? 1.0 : 0.92;
            const cg = gMix ? 0.92 : 0.97;
            const cb = gMix ? 0.56 : 1.0;
            const wMul = spinning ? 1.38 : turningHard ? 1.28 : 1.0;
            const lifeSec = rmNow ? 1.7 : 2.85;
            if (spinning) {
              const rx = kx + Math.cos(ang) * 0.42;
              const rz = kz + Math.sin(ang) * 0.42;
              dropCarve(rx, rz, ang + Math.PI / 2, 1, cr, cg, cb, wMul, lifeSec);
            } else {
              dropCarve(kx, kz, ang, -1, cr, cg, cb, wMul, lifeSec);
              dropCarve(kx, kz, ang, 1, gMix ? 0.52 : cr, gMix ? 0.96 : cg, 1.0, wMul, lifeSec);
            }
          }
          const sprayRate = rmNow ? 0.4 : calmNow ? 0.68 : 1.0;
          sprayAcc += dt * (curSpd * 2.2 + sharpness * 7.2 + (spinning ? 18.0 : 0)) * sprayRate;
          while (sprayAcc >= 1) {
            sprayAcc -= 1;
            if (spinning) {
              const sa = U.rand(0, Math.PI * 2);
              const outSp = U.rand(1.4, 3.2);
              emitPt(
                kx + Math.cos(sa) * 0.36, 0.12, kz + Math.sin(sa) * 0.36,
                Math.cos(sa) * outSp, U.rand(1.0, 2.5), Math.sin(sa) * outSp,
                U.rand(0.28, 0.52), U.rand(0.18, 0.32), 0.94, 0.98, 1.0,
                Math.random() < 0.55 ? 2 : 1, 5.2, sa, rmNow ? 0 : U.rand(-5, 5), 0
              );
            } else {
              const s = turnRate > 0.25 ? -1 : turnRate < -0.25 ? 1 : (Math.random() < 0.5 ? -1 : 1);
              const spNorm = Math.max(0.01, curSpd);
              const backX = -vx / spNorm, backZ = -vz / spNorm;
              const sideX = -backZ * s, sideZ = backX * s;
              const isShard = turningHard && Math.random() < 0.65;
              const fanSp = turningHard ? U.rand(1.0, 2.5) : U.rand(0.35, 1.3);
              emitPt(
                kx + backX * 0.32 + sideX * 0.18, 0.09, kz + backZ * 0.32 + sideZ * 0.18,
                backX * U.rand(0.6, 1.9) + sideX * fanSp, U.rand(0.9, turningHard ? 2.6 : 1.9), backZ * U.rand(0.6, 1.9) + sideZ * fanSp,
                U.rand(0.24, 0.48), isShard ? U.rand(0.18, 0.30) : U.rand(0.13, 0.24),
                0.92, 0.98, 1.0, isShard ? 2 : 0, 5.8,
                isShard ? Math.atan2(sideZ, sideX) : 0, isShard && !rmNow ? U.rand(-4, 4) : 0, 0
              );
            }
          }
        }

        // update crisp silver skate carve tracks (zero alloc)
        let carveDirty = false;
        const cBaseA = calmNow ? 0.56 : 0.78;
        for (let i = 0; i < carveCap; i++) {
          if (carveLife[i] <= 0) continue;
          carveDirty = true;
          carveLife[i] = Math.max(0, carveLife[i] - dt);
          const k = carveLife[i] / Math.max(0.01, carveMax[i]);
          carveAlpha[i] = k * (2 - k) * cBaseA;
          cPos.set(carvePos[i * 3], carvePos[i * 3 + 1], carvePos[i * 3 + 2]);
          cQ.setFromEuler(cE.set(0, carveAng[i], 0));
          const wScl = k > 0 ? carveWid[i] * (0.42 + 0.58 * k) : 0;
          cScl.set(wScl, 1, k > 0 ? 1 : 0);
          cM4.compose(cPos, cQ, cScl);
          carveMesh.setMatrixAt(i, cM4);
        }
        if (carveDirty) {
          carveMesh.instanceMatrix.needsUpdate = true;
          carveAlphaAttr.needsUpdate = true;
        }
        if (carveTintDirty) {
          carveTintDirty = false;
          carveTintAttr.needsUpdate = true;
        }

        // update tap target ripple
        if (tapPulse > 0) {
          tapPulse = Math.max(0, tapPulse - dt * 2.2);
          tapRing.scale.setScalar(0.55 + (1 - tapPulse) * 1.15);
          tapRingMat.opacity = tapPulse * 0.72;
          if (tapPulse <= 0) tapRing.visible = false;
        }

        // update floating Ice Stars + collect check
        for (let i = 0; i < STAR_COUNT; i++) {
          const st = iceStars[i];
          if (!st.active) continue;
          const age = U.clamp((T - st.spawnT) / 0.35, 0, 1);
          const ease = age < 1 ? 1 + 2.2 * Math.pow(age - 1, 3) + 1.2 * Math.pow(age - 1, 2) : 1;
          st.grp.scale.setScalar(Math.max(0.01, ease));
          st.mesh.position.y = 1.15 + Math.sin(T * 3.1 + i * 1.4) * 0.16;
          if (!E.reduceMotion) st.mesh.rotation.y += dt * 2.1;
          st.ring.scale.setScalar(0.92 + Math.sin(T * 3.1 + i * 1.4) * 0.12);
          if (phase === "play" && Math.hypot(kx - st.x, kz - st.z) < 1.48) {
            collectStar(st);
          }
        }

        // update Ice Arch Gates & pass-through collision
        if (phase === "play") {
          gateAge += dt;
          for (let i = 0; i < gates.length; i++) {
            const G = gates[i];
            if (!G.active || !G.grp.visible) continue;
            if (G.pulse > 0) G.pulse = Math.max(0, G.pulse - dt * 2.2);
            const pulseWave = Math.sin(G.pulse * Math.PI);
            const bounce = 1 + pulseWave * 0.18;
            if (G.state === 1) {
              G.pad.scale.setScalar(1 + pulseWave * 0.45);
              G.archMat.emissiveIntensity = 0.52 + pulseWave * 0.62;
            } else if (G.pad.scale.x !== 1) {
              G.pad.scale.setScalar(1);
            }
            if (roundState === "between") {
              const shrink = U.clamp(stateT / 0.45, 0, 1);
              G.grp.scale.setScalar(Math.max(0.001, shrink * shrink));
            } else {
              const g0 = U.clamp(gateAge / 0.42, 0, 1);
              const grow = g0 < 1 ? 1 + 2.4 * Math.pow(g0 - 1, 3) + 1.4 * Math.pow(g0 - 1, 2) : 1;
              G.grp.scale.setScalar(Math.max(0.001, grow * bounce));
            }
            // billboard answer sign toward camera so text is never backwards or edge-on
            const camAng = Math.atan2(E.camera.position.x - G.x, E.camera.position.z - G.z);
            G.board.rotation.y = camAng - G.ry;

            // gate pass-through & pillar nudge
            if ((roundState === "active" || roundState === "explain") && gateAge > 0.35) {
              const c = Math.cos(-G.ry), s = Math.sin(-G.ry);
              const dx = kx - G.x, dz = kz - G.z;
              const lx = dx * c - dz * s, lz = dx * s + dz * c;
              const pdx = prevKx - G.x, pdz = prevKz - G.z;
              const plz = pdx * s + pdz * c;

              const clear = Math.hypot(dx, dz) > 2;
              if (clear) G.crossing = false;
              else if (braking && roundState === "active") G.crossing = true;      // turning away right in front of it
              if (Math.abs(lx) <= GATE_HW - 0.05 && (Math.abs(lz) <= 0.95 || (plz * lz <= 0 && Math.abs(plz) < 2.4))) {
                const chosen = aimGate >= 0 ? aimGate === i : steered && T - changeT > GRACE;
                if (aimGate === i) G.crossing = false;
                else if (roundState === "active" && !chosen) G.crossing = true;
                if (!G.crossing) handleGatePass(G);
              }
              if (Math.abs(lx) > GATE_HW - 0.05 && Math.abs(lz) < 0.5 && Math.abs(lx) < GATE_HW + 0.42) {
                // soft pillar deflection
                const side = lx >= 0 ? 1 : -1;
                const push = (GATE_HW + 0.42 - Math.abs(lx)) * side;
                kx += Math.cos(G.ry) * push * 0.6;
                kz -= Math.sin(G.ry) * push * 0.6;
              }
            }
          }

          if (roundState === "celebrate" || roundState === "explain") {
            stateT -= dt;
            if (stateT <= 0) {
              if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
              if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
              roundState = "between";
              stateT = 0.45;
            }
          } else if (roundState === "between") {
            stateT -= dt;
            if (stateT <= 0) {
              for (let i = 0; i < gates.length; i++) {
                gates[i].active = false;
                gates[i].grp.visible = false;
              }
              if (roundIdx < ROUNDS) {
                startRound();
              } else {
                phase = "finish";
                finT = 0;
                hasTarget = false;
                for (let i = 0; i < STAR_COUNT; i++) {
                  iceStars[i].active = false;
                  iceStars[i].grp.visible = false;
                }
                const title = rightCount >= 5 ? "Figure-Skating Star! ⛸️✨" : rightCount >= 3 ? "Super Skating! ⛸️" : "Nice Skating! ⛸️";
                ctx.banner(title, 2200, true);
                sfx("win");
                sfx("cheer");
                kid.react(E.reduceMotion ? "cheer" : "spin");
                if (kitPet) kitPet.celebrate("streak");
                ribbonGlowT = 2.0;
                triggerJumpTwirl(1.25);
                burstStarRibbon(kx, 1.55, kz, heading, true, 44);
                reportTestState();
              }
            }
          }
        } else if (phase === "finish") {
          finT += dt;
          if (!finSpun && finT >= 0.8) {
            finSpun = true;
            kid.react("cheer");
            sfx("jingle");
            if (SD.A && SD.A.playVoiceClip && !(SD.A.isSpeaking && SD.A.isSpeaking())) SD.A.playVoiceClip("npc:skate_cheer_" + U.randi(0, 3), "narrator", "");
          }
          if (!E.reduceMotion) {
            confAcc += dt * (calmNow ? 14 : 26);
            while (confAcc >= 1) {
              confAcc -= 1;
              const c = SPARK_COLS[(Math.random() * SPARK_COLS.length) | 0];
              emitPt(
                kx + U.rand(-5, 5), U.rand(4.5, 6.2), kz + U.rand(-5, 4),
                U.rand(-0.5, 0.5), U.rand(-1.2, 0.2), U.rand(-0.5, 0.5),
                U.rand(1.2, 2.0), U.rand(0.24, 0.42), c[0], c[1], c[2], 1, 2.5,
                U.rand(0, 6.28), U.rand(-2.5, 2.5), 0
              );
            }
          }
          if (finT >= 1.85) {
            finishGame();
            return;
          }
        }

        // update unified particle pool (skip fixed lantern halo slots 0..LANTERN_SLOTS-1; zero allocations)
        let rotDirty = false;
        for (let i = LANTERN_SLOTS; i < ptsCap; i++) {
          if (ptLife[i] <= 0) continue;
          ptLife[i] -= dt;
          if (ptLife[i] <= 0) {
            ptPos[i * 3 + 1] = -999;
            ptAlpha[i] = 0;
            continue;
          }
          const ix = i * 3;
          const sw = ptSwirl[i];
          if (sw !== 0) {
            const sa = sw * dt;
            const cs = Math.cos(sa), sn = Math.sin(sa);
            const nvx = ptVel[ix] * cs - ptVel[ix + 2] * sn;
            const nvz = ptVel[ix] * sn + ptVel[ix + 2] * cs;
            ptVel[ix] = nvx;
            ptVel[ix + 2] = nvz;
          }
          if (ptSpin[i] !== 0) {
            ptRot[i] += ptSpin[i] * dt;
            rotDirty = true;
          }
          ptVel[ix + 1] -= ptGrav[i] * dt;
          ptPos[ix] += ptVel[ix] * dt;
          ptPos[ix + 1] += ptVel[ix + 1] * dt;
          ptPos[ix + 2] += ptVel[ix + 2] * dt;
          if (ptPos[ix + 1] < 0.05) {
            ptPos[ix + 1] = 0.05;
            ptVel[ix + 1] *= -0.25;
            ptVel[ix] *= 0.8;
            ptVel[ix + 2] *= 0.8;
          }
          ptAlpha[i] = U.clamp(ptLife[i] / Math.max(0.01, ptMax[i]), 0, 1);
        }
        ptGeo.attributes.position.needsUpdate = true;
        ptGeo.attributes.aAlpha.needsUpdate = true;
        if (rotDirty || ptDirty) ptGeo.attributes.aRot.needsUpdate = true;
        if (ptDirty) {
          ptDirty = false;
          ptGeo.attributes.aColor.needsUpdate = true;
          ptGeo.attributes.aSize.needsUpdate = true;
          ptGeo.attributes.aKind.needsUpdate = true;
        }

        if (kitPet) kitPet.update(dt);
        // smooth overhead-follow winter rink camera (keeps all active gates & skater framed below banner)
        if (phase !== "finish") {
          camPos[0] = kx * 0.44;
          camPos[1] = 10.9;
          camPos[2] = kz * 0.44 + 21.1;
          camLook[0] = kx * 0.48;
          camLook[1] = 1.95;
          camLook[2] = kz * 0.48 - 1.5;
          ctx.camera(camPos, camLook);
        }

        reportTestState();
      });

      ctx.skateCleanup = () => {
        if (kitOn) SD.KitGames.disposeAll(kitHandles);
        if (unsubAccess) unsubAccess();
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("blur", onBlur);
        if (HOOK) HOOK.api = null;
        if (A && A.rideAudio) A.rideAudio(null, 0);
        kid.poseHook = null;
        kid.walk = 0;
        kid.airY = 0;
        if (kid.body) {
          if (kid.body.rotation) kid.body.rotation.set(0, 0, 0);
          if (kid.body.scale) kid.body.scale.set(1, 1, 1);
          if (kid.body.position) { kid.body.position.x = 0; kid.body.position.z = 0; }
        }
        if (kid.torso && kid.torso.rotation) kid.torso.rotation.set(0, 0, 0);
        if (kid.head && kid.head.rotation) kid.head.rotation.set(0, 0, 0);
        if (kid.rideG) {
          if (kid.rideG.rotation) kid.rideG.rotation.set(0, 0, 0);
          if (kid.rideG.position) kid.rideG.position.y = 0;
        }
        if (typeof kid.setRide === "function") {
          try { kid.setRide(null); } catch (e) { console.error(e); }
        }
        if (SD.CoopGames && typeof SD.CoopGames.unmount === "function") SD.CoopGames.unmount("skating");
        ctx.actions([]);
      };
    },

    exit(ctx) {
      if (SD.CoopGames && typeof SD.CoopGames.unmount === "function") SD.CoopGames.unmount("skating");
      if (ctx.skateCleanup) {
        ctx.skateCleanup();
        ctx.skateCleanup = null;
      } else {
        if (ctx.A && ctx.A.rideAudio) ctx.A.rideAudio(null, 0);
        if (ctx.kid) {
          ctx.kid.poseHook = null;
          ctx.kid.walk = 0;
          if (typeof ctx.kid.setRide === "function") {
            try { ctx.kid.setRide(null); } catch (e) { console.error(e); }
          }
        }
      }
    }
  });
})(window.SD);
