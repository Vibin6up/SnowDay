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
  const MAX_PTS = 160;
  const CARVE_MAX = 48;

  const GATE_COLS = [0x38a9f5, 0xf27449, 0x9466f5, 0x25b49b];
  const GATE_CSS = ["#2d9ae6", "#e8683c", "#8354e8", "#1ca58d"];
  const SPARK_COLS = [
    [1.0, 0.85, 0.25],
    [0.45, 0.88, 1.0],
    [0.52, 0.96, 0.65],
    [1.0, 0.56, 0.78],
    [1.0, 1.0, 1.0]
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

  /** Build wooden rink boards, perimeter light posts, festoon cables, bulb mesh, and north entrance gazebo. */
  function buildRinkPerimeter(THREE, E, S) {
    const C = S.C;
    const B = [];
    const L = [];
    const segs = 24;
    const rBoard = RINK_R + 0.14;
    const segLen = (2 * Math.PI * rBoard) / segs + 0.08;
    const lightCols = [0xffcf4a, 0xff6b7a, 0x6ed4ff, 0x72eb9a, 0xffa447];

    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 7);
    const dome = (r) => new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);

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

    // 12 timber string-light posts around perimeter + draped festoon wires + glowing bulbs
    const nPosts = 12;
    const rPost = RINK_R + 0.32;
    const posts = [];
    for (let i = 0; i < nPosts; i++) {
      const a = (i / nPosts) * Math.PI * 2;
      const x = Math.sin(a) * rPost;
      const z = Math.cos(a) * rPost;
      posts.push([x, z]);
      B.push({ g: cyl(0.11, 0.14, 2.55, 7), c: 0x5c3a20, c2: 0x8d5c36, ao: 0.25, p: [x, 1.28, z] });
      B.push({ g: dome(0.19), c: 0xd0e2f6, c2: 0xf7fbff, p: [x, 2.54, z], s: [1, 0.6, 1] });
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
        B.push({ g: new THREE.CylinderGeometry(0.018, 0.018, len + 0.02, 4), c: C.iron, m: new THREE.Matrix4().compose(mid, q, scl) });
        if (k > 0) {
          L.push({ g: new THREE.OctahedronGeometry(0.11, 0), c: lightCols[(i * 3 + k) % lightCols.length], p: [vA.x, vA.y - 0.1, vA.z] });
        }
      }
    }

    // north side cozy wooden warming arch / skating pavilion ornament (outside skate bounds)
    const gz = -RINK_R - 0.85;
    [-2.4, 2.4].forEach((gx) => {
      B.push({ g: box(0.45, 0.5, 0.45), c: 0x68758b, c2: 0x9aa6bc, p: [gx, 0.25, gz] });
      B.push({ g: cyl(0.16, 0.19, 3.3, 8), c: 0x5c3a20, c2: 0x8d5c36, p: [gx, 2.05, gz] });
    });
    B.push({ g: box(5.8, 0.26, 0.85), c: 0x4b2c18, c2: 0x7b4c2a, p: [0, 3.72, gz] });
    B.push({ g: box(6.0, 0.22, 0.96), c: 0xd0e2f6, c2: 0xffffff, p: [0, 3.94, gz] });
    B.push({ g: box(3.6, 0.85, 0.18), c: 0xb9473b, c2: 0xd95b4e, p: [0, 3.32, gz + 0.22] });

    const grp = new THREE.Group();
    grp.add(E.mesh(E.merge(B), E.vmat({ sparkle: true })));
    grp.add(E.mesh(E.merge(L), E.basic(0xffffff, { vertexColors: true })));
    return grp;
  }

  /** Shared Ice Arch Gate geometry: icy crystal pillars + snow plinths + faceted ice arch + crystal finials. */
  function buildArchGeo(THREE, E) {
    return E.geo("sk.gateArch", () => {
      const P = [];
      const cyl = (r1, r2, h, n) => new THREE.CylinderGeometry(r1, r2, h, n || 8);
      const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 6);
      const dome = (r) => new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);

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

      const sfx = (n, arg) => {
        try {
          const fn = A && A.sfx && A.sfx[n];
          if (fn) fn(arg);
        } catch (e) { /* audio optional */ }
      };

      /* ----- Cozy Winter Rink World (< 80 draw calls) ----- */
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
      ctx.add(S.forest(trees));

      const drifts = [
        [-16.2, -6.0, 2.8, 0.85, 2.0, 0.4], [16.2, -6.0, 2.8, 0.85, 2.0, -0.4],
        [-14.5, 8.5, 2.6, 0.72, 1.8, 0.9], [14.5, 8.5, 2.6, 0.72, 1.8, -0.9],
        [-9.2, -15.2, 3.4, 0.95, 2.2, 0.2], [9.2, -15.2, 3.4, 0.95, 2.2, -0.2],
        [0, -17.5, 4.4, 1.1, 2.4, 0], [-21.0, -18.0, 5.5, 1.8, 3.8, 0.5],
        [21.0, -18.0, 5.5, 1.8, 3.8, -0.5], [0, -24.0, 8.5, 2.2, 4.2, 0]
      ];
      ctx.add(S.drifts(drifts));

      // glossy sparkling ice rink surface
      const iceTex = E.canvasTex(512, 512, (g, w, hh) => drawRinkIce(g, w, hh, U));
      iceTex.anisotropy = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
      const iceMat = E.soft(new THREE.MeshLambertMaterial({ map: iceTex }), { sparkle: true, rim: 0.25, fill: 0.25 });
      const iceMesh = E.mesh(new THREE.CircleGeometry(RINK_R + 0.35, 64), iceMat, 0, 0.02, 0);
      iceMesh.rotation.x = -Math.PI / 2;
      iceMesh.userData.noShadow = true;
      ctx.add(iceMesh);

      // perimeter boards, string lights, gazebo, benches, lamps, snowman, firepit
      ctx.add(buildRinkPerimeter(THREE, E, S));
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

      /* ----- Tap target ripple ring + Skate carve track InstancedMesh ----- */
      const tapRingMat = new THREE.MeshBasicMaterial({ color: 0x70e4ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const tapRing = E.mesh(new THREE.RingGeometry(0.32, 0.56, 24), tapRingMat, 0, 0.036, 0);
      tapRing.rotation.x = -Math.PI / 2;
      tapRing.visible = false;
      ctx.add(tapRing);
      let tapPulse = 0;

      const carveGeo = new THREE.PlaneGeometry(0.11, 0.48);
      carveGeo.rotateX(-Math.PI / 2);
      const carveMat = new THREE.MeshBasicMaterial({ color: 0xf2faff, transparent: true, opacity: 0.42, depthWrite: false });
      const carveMesh = new THREE.InstancedMesh(carveGeo, carveMat, CARVE_MAX);
      carveMesh.frustumCulled = false;
      carveMesh.renderOrder = 2;
      ctx.add(carveMesh);
      const carveLife = new Float32Array(CARVE_MAX);
      const carvePos = new Float32Array(CARVE_MAX * 3);
      const carveAng = new Float32Array(CARVE_MAX);
      let carveHead = 0;
      const cM4 = new THREE.Matrix4(), cQ = new THREE.Quaternion(), cE = new THREE.Euler();
      const cPos = new THREE.Vector3(), cScl = new THREE.Vector3();
      for (let i = 0; i < CARVE_MAX; i++) {
        cM4.makeScale(0, 0, 0);
        carveMesh.setMatrixAt(i, cM4);
      }
      carveMesh.instanceMatrix.needsUpdate = true;

      function dropCarve(x, z, ang, sideSign) {
        const i = carveHead;
        carveHead = (carveHead + 1) % CARVE_MAX;
        const ox = Math.cos(ang) * 0.14 * sideSign;
        const oz = -Math.sin(ang) * 0.14 * sideSign;
        carvePos[i * 3] = x + ox;
        carvePos[i * 3 + 1] = 0.027;
        carvePos[i * 3 + 2] = z + oz;
        carveAng[i] = ang;
        carveLife[i] = 2.4;
      }

      /* ----- Single THREE.Points pool (ice-blade spray, wrong snow puff, right/star sparkles) ----- */
      const ptPos = new Float32Array(MAX_PTS * 3);
      const ptVel = new Float32Array(MAX_PTS * 3);
      const ptCol = new Float32Array(MAX_PTS * 3);
      const ptLife = new Float32Array(MAX_PTS);
      const ptMax = new Float32Array(MAX_PTS);
      const ptSize = new Float32Array(MAX_PTS);
      const ptAlpha = new Float32Array(MAX_PTS);
      const ptKind = new Float32Array(MAX_PTS);
      const ptGrav = new Float32Array(MAX_PTS);
      for (let i = 0; i < MAX_PTS; i++) ptPos[i * 3 + 1] = -999;

      const ptGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(ptPos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(ptCol, 3); colAttr.setUsage(THREE.DynamicDrawUsage);
      const sizeAttr = new THREE.BufferAttribute(ptSize, 1); sizeAttr.setUsage(THREE.DynamicDrawUsage);
      const alphaAttr = new THREE.BufferAttribute(ptAlpha, 1); alphaAttr.setUsage(THREE.DynamicDrawUsage);
      const kindAttr = new THREE.BufferAttribute(ptKind, 1); kindAttr.setUsage(THREE.DynamicDrawUsage);
      ptGeo.setAttribute("position", posAttr);
      ptGeo.setAttribute("aColor", colAttr);
      ptGeo.setAttribute("aSize", sizeAttr);
      ptGeo.setAttribute("aAlpha", alphaAttr);
      ptGeo.setAttribute("aKind", kindAttr);
      const ptMat = new THREE.ShaderMaterial({
        uniforms: { uScale: E.uPointScale },
        transparent: true,
        depthWrite: false,
        vertexShader: [
          "uniform float uScale;",
          "attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aKind;",
          "varying vec3 vColor; varying float vAlpha; varying float vKind;",
          "void main() {",
          "  vColor = aColor; vAlpha = aAlpha; vKind = aKind;",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 1.0, 68.0);",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying vec3 vColor; varying float vAlpha; varying float vKind;",
          "void main() {",
          "  if (vAlpha <= 0.01) discard;",
          "  vec2 d = gl_PointCoord - 0.5;",
          "  float r = length(d) * 2.0;",
          "  float a = 0.0;",
          "  if (vKind < 0.5) {",
          "    a = smoothstep(1.0, 0.25, r);",
          "  } else {",
          "    vec2 ad = abs(d);",
          "    float star = max(0.0, 1.0 - (ad.x + ad.y) * 3.8 - min(ad.x, ad.y) * 18.0);",
          "    float core = smoothstep(0.55, 0.0, r);",
          "    a = clamp(star + core * 0.7, 0.0, 1.0);",
          "  }",
          "  gl_FragColor = vec4(vColor, a * vAlpha);",
          "}"
        ].join("\n")
      });
      const ptsMesh = new THREE.Points(ptGeo, ptMat);
      ptsMesh.frustumCulled = false;
      ptsMesh.renderOrder = 6;
      ctx.add(ptsMesh);
      let ptHead = 0, ptDirty = false;

      function emitPt(x, y, z, vx, vy, vz, life, size, r, g, b, kind, grav) {
        const i = ptHead;
        ptHead = (ptHead + 1) % MAX_PTS;
        ptPos[i * 3] = x; ptPos[i * 3 + 1] = y; ptPos[i * 3 + 2] = z;
        ptVel[i * 3] = vx; ptVel[i * 3 + 1] = vy; ptVel[i * 3 + 2] = vz;
        ptCol[i * 3] = r; ptCol[i * 3 + 1] = g; ptCol[i * 3 + 2] = b;
        ptLife[i] = life; ptMax[i] = life; ptSize[i] = size; ptAlpha[i] = 1;
        ptKind[i] = kind; ptGrav[i] = grav;
        ptDirty = true;
      }

      function burstSparkles(x, y, z, count, spread) {
        const n = E.reduceMotion ? Math.ceil(count * 0.45) : count;
        for (let i = 0; i < n; i++) {
          const c = SPARK_COLS[i % SPARK_COLS.length];
          const a = U.rand(0, Math.PI * 2);
          const sp = U.rand(0.8, spread || 4.8);
          emitPt(
            x + U.rand(-0.35, 0.35), y + U.rand(-0.2, 0.4), z + U.rand(-0.35, 0.35),
            Math.cos(a) * sp, U.rand(1.8, 5.2), Math.sin(a) * sp,
            U.rand(0.5, 1.05), U.rand(0.24, 0.46), c[0], c[1], c[2], 1, 5.2
          );
        }
      }

      function burstPuff(x, y, z, count, spread) {
        const n = E.reduceMotion ? Math.ceil(count * 0.5) : count;
        for (let i = 0; i < n; i++) {
          const a = U.rand(0, Math.PI * 2);
          const sp = U.rand(0.6, spread || 3.2);
          emitPt(
            x + U.rand(-0.3, 0.3), y + U.rand(0.05, 0.35), z + U.rand(-0.3, 0.3),
            Math.cos(a) * sp, U.rand(1.1, 3.0), Math.sin(a) * sp,
            U.rand(0.35, 0.72), U.rand(0.22, 0.42), 0.93, 0.97, 1.0, 0, 4.8
          );
        }
      }

      /* ----- Ice Arch Gates pool (4 gates) ----- */
      const archGeo = buildArchGeo(THREE, E);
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
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 1.5), padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.032;
        pad.renderOrder = 2;
        grp.add(pad);

        const tex = E.canvasTex(512, 236, (g) => drawGateBanner(g, "", i, 0));
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.anisotropy = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
        const boardMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
        const board = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.36), boardMat);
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
      const starShadowGeo = new THREE.RingGeometry(0.18, 0.46, 20);
      starShadowGeo.rotateX(-Math.PI / 2);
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
        grp.add(ring);
        grp.visible = false;
        ctx.add(grp);
        iceStars.push({ idx: i, grp, mesh, ring, x: 0, z: 0, active: false, spawnT: 0 });
      }

      /* ----- Equip Kid with Ice Skates ----- */
      let kx = 0, kz = 5.4, prevKx = 0, prevKz = 5.4;
      let vx = 0, vz = 0, heading = Math.PI;
      let carveLean = 0, carveStepAcc = 0, sprayAcc = 0;
      let tx = 0, tz = 5.4, hasTarget = false, dragging = false;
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
        const actFade = k.act ? 0.25 : 1;
        k.body.rotation.z += carveLean * actFade;
        if (k.rideG) k.rideG.rotation.z += carveLean * actFade;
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
        roundState = "celebrate";
        stateT = 1.55 * a11yT;

        kid.react(E.reduceMotion ? "hop" : "spin");
        burstSparkles(kx, 1.2, kz, 22, 4.2);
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
            burstSparkles(G.x, 1.4, G.z, 22, 4.2);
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
          burstSparkles(G.x, 1.5, G.z, 34, 5.4);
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
        burstSparkles(st.x, 1.15, st.z, 18, 3.8);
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
        let turnRate = 0;
        if (curSpd > 0.25) {
          const wantH = Math.atan2(vx, vz);
          const diff = Math.atan2(Math.sin(wantH - heading), Math.cos(wantH - heading));
          turnRate = U.clamp(diff / Math.max(0.016, dt), -6, 6);
          heading = wantH;
          kid.faceTo(heading);
        } else if (phase === "finish") {
          kid.faceTo(0);
        }

        const wantLean = U.clamp(-turnRate * 0.055 * speed01, -0.26, 0.26);
        carveLean += (wantLean - carveLean) * Math.min(1, dt * 10);

        kid.root.position.set(kx, 0, kz);
        kid.walk = speed01 > 0.03 ? U.clamp(speed01 * 1.12, 0.15, 1) : 0;

        if (A.rideAudio) A.rideAudio(phase === "finish" ? null : "skates", phase === "finish" ? 0 : speed01);

        // skate carve tracks + ice shaving spray
        if (curSpd > 0.85) {
          carveStepAcc += curSpd * dt;
          if (carveStepAcc >= 0.42) {
            carveStepAcc = 0;
            const ang = Math.atan2(vx, vz);
            dropCarve(kx, kz, ang, -1);
            dropCarve(kx, kz, ang, 1);
          }
          sprayAcc += dt * (curSpd * 2.1 + Math.abs(turnRate) * 4.5);
          while (sprayAcc >= 1) {
            sprayAcc -= 1;
            const s = Math.random() < 0.5 ? -1 : 1;
            const backX = -vx / curSpd, backZ = -vz / curSpd;
            emitPt(
              kx + backX * 0.35 + s * 0.18, 0.09, kz + backZ * 0.35,
              backX * U.rand(0.6, 1.8) + s * U.rand(0.3, 1.4), U.rand(0.9, 2.2), backZ * U.rand(0.6, 1.8),
              U.rand(0.24, 0.45), U.rand(0.14, 0.26), 0.9, 0.97, 1.0, 0, 5.5
            );
          }
        }

        // update skate carve marks
        let carveDirty = false;
        for (let i = 0; i < CARVE_MAX; i++) {
          if (carveLife[i] <= 0) continue;
          carveDirty = true;
          carveLife[i] = Math.max(0, carveLife[i] - dt);
          const k = carveLife[i] / 2.4;
          cPos.set(carvePos[i * 3], carvePos[i * 3 + 1], carvePos[i * 3 + 2]);
          cQ.setFromEuler(cE.set(0, carveAng[i], 0));
          cScl.set(k, 1, k > 0 ? 1 : 0);
          cM4.compose(cPos, cQ, cScl);
          carveMesh.setMatrixAt(i, cM4);
        }
        if (carveDirty) carveMesh.instanceMatrix.needsUpdate = true;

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
            const bounce = 1 + Math.sin(G.pulse * Math.PI) * 0.18;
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
                burstSparkles(kx, 1.5, kz, 40, 6.0);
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
          }
          if (!E.reduceMotion) {
            confAcc += dt * 26;
            while (confAcc >= 1) {
              confAcc -= 1;
              const c = SPARK_COLS[(Math.random() * SPARK_COLS.length) | 0];
              emitPt(
                kx + U.rand(-5, 5), U.rand(4.5, 6.2), kz + U.rand(-5, 4),
                U.rand(-0.5, 0.5), U.rand(-1.2, 0.2), U.rand(-0.5, 0.5),
                U.rand(1.2, 2.0), U.rand(0.24, 0.42), c[0], c[1], c[2], 1, 2.5
              );
            }
          }
          if (finT >= 1.85) {
            finishGame();
            return;
          }
        }

        // update unified particle pool (0 allocations)
        for (let i = 0; i < MAX_PTS; i++) {
          if (ptLife[i] <= 0) continue;
          ptLife[i] -= dt;
          if (ptLife[i] <= 0) {
            ptPos[i * 3 + 1] = -999;
            ptAlpha[i] = 0;
            continue;
          }
          ptVel[i * 3 + 1] -= ptGrav[i] * dt;
          ptPos[i * 3] += ptVel[i * 3] * dt;
          ptPos[i * 3 + 1] += ptVel[i * 3 + 1] * dt;
          ptPos[i * 3 + 2] += ptVel[i * 3 + 2] * dt;
          if (ptPos[i * 3 + 1] < 0.05) {
            ptPos[i * 3 + 1] = 0.05;
            ptVel[i * 3 + 1] *= -0.25;
            ptVel[i * 3] *= 0.8;
            ptVel[i * 3 + 2] *= 0.8;
          }
          ptAlpha[i] = U.clamp(ptLife[i] / Math.max(0.01, ptMax[i]), 0, 1);
        }
        ptGeo.attributes.position.needsUpdate = true;
        ptGeo.attributes.aAlpha.needsUpdate = true;
        if (ptDirty) {
          ptDirty = false;
          ptGeo.attributes.aColor.needsUpdate = true;
          ptGeo.attributes.aSize.needsUpdate = true;
          ptGeo.attributes.aKind.needsUpdate = true;
        }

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
        kid.body.rotation.set(0, 0, 0);
        if (typeof kid.setRide === "function") {
          try { kid.setRide(null); } catch (e) { console.error(e); }
        }
        ctx.actions([]);
      };
    },

    exit(ctx) {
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
