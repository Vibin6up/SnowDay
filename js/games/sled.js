/* Mini-game: Sled Hill.  Spec: DESIGN.md "Game 3: Sled Hill" + DESIGN_v2 "Game 3".
   Question pattern: GATES. A ~90 s downhill run with 5 gate rounds. Each round the question shows in the banner
   (and is read aloud) and the answer gates wait on the crest ahead until the child says Go: the button, Enter, Up, or
   a tap on a gate. Nobody is launched who has not, and only a gate chosen for this question can be the answer: tapped,
   picked on the Board, or steered to and then Go. It is marked in gold, and can be changed until the last moment. The
   right one: boost, sparkles, coins. A wrong one: snow puff, short slowdown, the right answer is shown. Trees and rocks bump and wobble (never a crash-out).
   A round is at least ROUND_GAP long, so a quick answer buys more riding, not a shorter run (and no more coins a minute).
   What everything pays: SD.Games.REWARDS.

   How it moves: the sled stays at z = SZ and the hill scrolls toward +z (keeps everything inside the sky dome).
   Everything on the slope comes from fixed pools (no create/destroy in the loop, no per-frame allocations).
   Static scenery is merged into one vertex-coloured mesh per object (trees, clusters, gates, sled) to stay far
   under the draw-call budget.

   Test hook (harmless when unset): window.SD_SLED_TEST = { time: 3, steer: "right" | "wrong", think: 2 }
     time  = game-clock multiplier, steer = autopilot through the right / a wrong gate, think = seconds until it says Go.
     With the hook set the slope picker is skipped (tier = "bunny" | "pine" | "peak").
     pauseOn = an event name ("ask", "gates", "green", "right", "wrong", "finish"): sets E.paused when it happens (screenshots).
     The game writes its progress to SD_SLED_TEST.state. */
(function (SD) {
  "use strict";
  const K = 0.33, SLOPE = Math.atan(K), COS = Math.cos(SLOPE);
  const SZ = 4;                          // the sled's z (the world scrolls past it)
  /* The hill: a straight slope near the sled that rounds over a brow ahead (BROW) and drops away, so far things
     rise over the crest instead of popping in, and the valley + ridges show beyond it. Uphill it rounds over a top. */
  const BROW = SZ - 26, BC = 0.017, TOPZ = SZ + 30, TC = 0.004;
  const h = (z) => {                     // ground height at z
    let y = (z + 70) * K;
    if (z < BROW) { const d = Math.min(BROW - z, 140); y -= BC * d * d; }
    else if (z > TOPZ) { const d = Math.min(z - TOPZ, 90); y -= TC * d * d; }
    return y;
  };
  const SPAWN_Z = -125, GATE_Z = -95, KILL_Z = SZ + 16, CL_KILL = SZ + 40;   // things spawn far behind the brow
  const CREST_Z = -58;                   // further away than this the crest hides even a tall tree on a jump: not drawn
  /* Seconds of game time (a slow picture cannot shorten them) before a new question takes any tap, key, switch or drag: the
     gates need 0.7 to rise. What comes sooner was meant for something else. */
  const SETTLE = 0.8;
  const HOLD_NEAR = 21;                  // nearer on a phone on its side, or the answers are too small to read
  const HOLD = 29;                       // the answer gates wait on the crest this far ahead while the question is up
  const CAM_B = 8.4, CAM_H = 6.9, PITCH = Math.tan(25.0 * Math.PI / 180);  // ride camera: pulled back & slightly higher for wider downhill visibility
  const SIGN_Y = 3.2;                    // gate board height (above the kid's head on screen, clear of #banner)
  const XMAX = 10.6;
  const ROUNDS = 5, ROUND_GAP = 14;
  /* Snowflakes laid out between two questions at most: a quick child gets more ride, not more bonus coins. Fewer than there
     used to be; the run is a little shorter for it (ROUND_GAP), so careful play still earns the same coins a minute. */
  const MOST_FLAKES = 59;                // one short of the third coin (20 flakes a coin, SD.Games.REWARDS)
  const FLAKES_A_ROUND = { bunny: 14, pine: 15, peak: 16 };
  const TIERS = {
    bunny: {
      id: "bunny", name: "Bunny Slope", shortName: "Bunny", icon: "🛷", ride: "sled",
      cruise: 15.5, boost: 24.5, slow: 8.5,
      jumpV: 10.0, rampChance: 0.28, slalomChance: 0.0, doubleObs: 0.35,
      blurb: "Cozy sled run & bonus snowflakes!"
    },
    pine: {
      id: "pine", name: "Pine Run", shortName: "Pine Run", icon: "🎿", ride: "skis",
      cruise: 18.5, boost: 28.5, slow: 10.5,
      jumpV: 11.4, rampChance: 0.38, slalomChance: 0.45, doubleObs: 0.55,
      blurb: "Faster skis, slalom weaves & a bigger finish bonus!"
    },
    peak: {
      id: "peak", name: "Avalanche Peak", shortName: "Peak", icon: "🏂", ride: "snowboard",
      cruise: 21.0, boost: 32.0, slow: 12.0,
      jumpV: 13.0, rampChance: 0.48, slalomChance: 0.40, doubleObs: 0.65,
      blurb: "Big air ramps, spin tricks & the biggest finish bonus!"
    }
  };
  const SLOPES = ["bunny", "pine", "peak"];
  /* The slope a child rode last, per player, on this computer only (like the town's small notes: not part of the save). */
  const LAST_KEY = "snowDay.sled.v1";
  const lastSlopes = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY) || "{}") || {}; } catch (e) { return {}; } };
  const keepSlope = (pid, id) => { if (!pid) return; try { const all = lastSlopes(); all[pid] = id; localStorage.setItem(LAST_KEY, JSON.stringify(all)); } catch (e) { /* no room: the easy slope is chosen next time */ } };

  /* ---------- The slope picker: three picture cards with a trail sign, and Go! ---------- */
  const SIGN = {
    bunny: '<circle cx="12" cy="12" r="9" fill="#1f9e4a"/>',
    pine: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" fill="#2467d6"/>',
    peak: '<path d="M12 1.5 22.5 12 12 22.5 1.5 12z" fill="#1d2b4f"/>'
  };
  const PICK_CSS = `
#sledPick{position:fixed;z-index:24;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);display:flex;align-items:stretch;justify-content:center;gap:clamp(8px,1.1vw,16px);max-width:calc(100vw - 20px)}
#sledPick .sl-card{position:relative;display:grid;grid-template-columns:auto auto;align-items:center;justify-content:center;gap:0 8px;min-width:0;width:clamp(120px,17vw,214px);padding:8px 10px 9px;border:4px solid var(--ink,#1d2b4f);border-radius:20px;background:#fff;color:var(--ink,#1d2b4f);box-shadow:0 5px 0 var(--ink,#1d2b4f);font-family:var(--display,sans-serif);cursor:pointer}
#sledPick .sl-card svg{width:clamp(22px,2.4vw,32px);height:auto}
#sledPick .sl-pic{font-size:clamp(26px,3vw,42px);line-height:1.1}
#sledPick .sl-name{grid-column:1/-1;font-weight:800;font-size:clamp(15px,1.45vw,20px);line-height:1.15}
#sledPick .sl-need{grid-column:1/-1;font-weight:700;font-size:clamp(13px,1.1vw,16px);line-height:1.2}
#sledPick .sl-card.on{background:#d3f2df;border-color:#217a49;box-shadow:0 5px 0 #217a49}
#sledPick .sl-card.on::after{content:"✓";position:absolute;right:-9px;top:-11px;width:28px;height:28px;border-radius:50%;background:#217a49;color:#fff;font:900 16px/22px sans-serif;text-align:center;border:3px solid #fff}
#sledPick .sl-card.locked{background:#e6ecf5}
#sledPick .sl-card.locked .sl-pic,#sledPick .sl-card.locked svg{opacity:.5}
#sledPick .btn{align-self:center;white-space:nowrap}
@media (max-height:430px){#actions.sl-go{left:auto;right:calc(env(safe-area-inset-right,0px) + 18px);transform:none}#sledPick .sl-card{padding:4px 8px 5px;width:clamp(104px,17vw,170px)}}
@media (max-width:620px){#sledPick{flex-wrap:wrap}#sledPick .sl-card{width:calc(33.3vw - 18px);grid-template-columns:auto}}
`;
  const LANE_COL = [0xe84855, 0x3a8ee6, 0xff9f1c, 0x9b5de5];
  const LANE_CSS = ["#e84855", "#3a8ee6", "#ff9f1c", "#9b5de5"];
  const LANE_DARK = ["#a62432", "#1c58a6", "#c46200", "#6530a8"];
  const LANE_RGB = [[0.91, 0.28, 0.33], [0.23, 0.56, 0.90], [1.0, 0.62, 0.11], [0.61, 0.36, 0.90]];
  const LANE_NAME = ["Red", "Blue", "Orange", "Purple"];
  let sledShadowMat = null;   // page-lifetime, made once (see the sled rig)
  const BARK = 0x7a4a2e, SNOW = 0xeef4fc, SHADE = 0xd3e0f0;   // the S.forest palette

  /* ---------- Geometry baking: many parts -> one vertex-coloured BufferGeometry (one draw call) ---------- */
  function bake(THREE, parts) {
    const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const c = new THREE.Color(), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (const pt of parts) {
      const g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
      const r = pt.r || [0, 0, 0], p = pt.p || [0, 0, 0], s = pt.s == null ? 1 : pt.s;
      e.set(r[0], r[1], r[2]); q.setFromEuler(e); P.set(p[0], p[1], p[2]);
      if (typeof s === "number") S.set(s, s, s); else S.set(s[0], s[1], s[2]);
      m.compose(P, q, S); g.applyMatrix4(m);
      const pa = g.attributes.position, na = g.attributes.normal;
      let y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
      c.setHex(pt.c); const ao = pt.ao == null ? 1 : pt.ao;
      for (let i = 0; i < pa.count; i++) {
        pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); nor.push(na.getX(i), na.getY(i), na.getZ(i));
        const k = y1 > y0 ? (pa.getY(i) - y0) / (y1 - y0) : 1, sh = ao + (1 - ao) * k;
        col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      g.dispose(); pt.g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  function parts(THREE) {
    const cyl = (a, b, hh, n) => new THREE.CylinderGeometry(a, b, hh, n || 8);
    const cone = (r, hh, n) => new THREE.ConeGeometry(r, hh, n || 8);
    const dome = (r) => new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const disc = (r) => new THREE.CircleGeometry(r, 14);
    const onSlope = [-Math.PI / 2 - SLOPE, 0, 0];
    return {
      cyl, cone, dome, disc, onSlope,
      lump(list, x, z, sx, sy, sz) { list.push({ g: dome(1), c: SNOW, p: [x, z * K - 0.1, z], s: [sx, sy, sz], ao: 0.86 }); }
    };
  }

  /* ---------- Canvas textures ---------- */
  function rr(g, x, y, w, hh, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const FONT = '"Fredoka", "Andika", sans-serif';
  const NUM_FONT = 'SDDigits, "Fredoka", "Andika", sans-serif';
  function drawCbPill(g, lane, x, y) {
    const pw = 88, ph = 40, r = 20;
    g.save();
    rr(g, x, y, pw, ph, r);
    g.fillStyle = "#1d2b4f"; g.fill();
    g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 24px ${FONT}`; g.fillStyle = "#ffffff";
    g.fillText(["A", "B", "C", "D"][lane % 4], x + 26, y + ph / 2 + 1);
    const cx = x + 62, cy = y + ph / 2, s = lane % 4;
    g.fillStyle = "#ffd859";
    if (s === 0) { g.beginPath(); g.arc(cx, cy, 9.5, 0, Math.PI * 2); g.fill(); }
    else if (s === 1) { g.beginPath(); g.moveTo(cx, cy - 10.5); g.lineTo(cx + 10.5, cy + 9); g.lineTo(cx - 10.5, cy + 9); g.closePath(); g.fill(); }
    else if (s === 2) { g.fillRect(cx - 8.5, cy - 8.5, 17, 17); }
    else {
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
  function tick(g, x, y, r) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#1f9e4a"; g.fill();
    g.lineWidth = r * 0.18; g.strokeStyle = "#ffffff"; g.stroke();
    g.beginPath(); g.moveTo(x - r * 0.45, y + r * 0.02); g.lineTo(x - r * 0.12, y + r * 0.36); g.lineTo(x + r * 0.5, y - r * 0.34);
    g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = r * 0.26; g.stroke();
  }
  /** Answer board: state 0 normal, 1 right answer (green + tick badge), 2 the gate the child has chosen (gold frame). */
  function drawGate(g, text, lane, state) {
    const W = 512, H = 256, cb = !!(SD.Access && SD.Access.is("colorblind"));
    g.clearRect(0, 0, W, H);
    // warm alpine-lit frame gradient
    const bg = g.createLinearGradient(0, 0, 0, H);
    if (state === 1) { bg.addColorStop(0, "#24a84e"); bg.addColorStop(0.55, "#177e39"); bg.addColorStop(1, "#0f5927"); }
    else { bg.addColorStop(0, LANE_CSS[lane]); bg.addColorStop(0.65, LANE_CSS[lane]); bg.addColorStop(1, LANE_DARK[lane]); }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // subtle warm golden sunlit sheen across top bezel
    const sunG = g.createLinearGradient(0, 0, 0, 56);
    sunG.addColorStop(0, "rgba(255,238,176,0.42)"); sunG.addColorStop(1, "rgba(255,238,176,0)");
    g.fillStyle = sunG; g.fillRect(0, 0, W, 56);
    // inner board with sunlit ivory-to-snow warmth (or radiant emerald-mint when right)
    rr(g, 16, 16, W - 32, H - 32, 34);
    const inner = g.createLinearGradient(0, 16, 0, H - 16);
    if (state === 1) { inner.addColorStop(0, "#4ce37d"); inner.addColorStop(0.52, "#29bd58"); inner.addColorStop(1, "#1e9b47"); }
    else { inner.addColorStop(0, "#fffdf6"); inner.addColorStop(0.55, "#ffffff"); inner.addColorStop(1, "#edf3fb"); }
    g.fillStyle = inner; g.fill();
    // sculpted snow cap with cool underside and warm sunlit crest
    g.fillStyle = "rgba(202,224,248,0.85)"; rr(g, 0, 5, W, 21, 10); g.fill();
    const cap = g.createLinearGradient(0, 0, 0, 22);
    cap.addColorStop(0, "#fffef8"); cap.addColorStop(1, "rgba(244,250,255,0.96)");
    g.fillStyle = cap; rr(g, 0, 0, W, 20, 10); g.fill();
    if (state === 1) {
      rr(g, 18, 18, W - 36, H - 36, 32); g.lineWidth = 6; g.strokeStyle = "rgba(255,236,148,0.85)"; g.stroke();
    } else if (state === 2) {
      rr(g, 8, 8, W - 16, H - 16, 38); g.lineWidth = 14; g.strokeStyle = "rgba(255,212,72,0.52)"; g.stroke();
      rr(g, 13, 13, W - 26, H - 26, 34); g.lineWidth = 24; g.strokeStyle = "#ffc938"; g.stroke();
      rr(g, 15, 15, W - 30, 58, 30); g.lineWidth = 6; g.strokeStyle = "rgba(255,246,196,0.72)"; g.stroke();
      rr(g, 27, 27, W - 54, H - 54, 24); g.lineWidth = 5; g.strokeStyle = "#1d2b4f"; g.stroke();
    }
    g.textAlign = "center"; g.textBaseline = "middle";
    const maxW = state === 1 ? W - 196 : W - 64;
    let fs = cb ? 168 : 196; g.font = `700 ${fs}px ${NUM_FONT}`;
    while (fs > 56 && g.measureText(text).width > maxW) { fs -= 6; g.font = `700 ${fs}px ${NUM_FONT}`; }
    const tx = state === 1 ? (30 + W - 142) / 2 : W / 2, ty = H / 2 + (cb ? 18 : 10);
    g.lineJoin = "round"; g.lineWidth = Math.max(8, fs * 0.08);
    g.strokeStyle = state === 1 ? "#0f5a27" : "rgba(29,43,79,.12)"; g.strokeText(text, tx, ty);
    g.fillStyle = state === 1 ? "#ffffff" : "#1d2b4f"; g.fillText(text, tx, ty);
    if (cb) drawCbPill(g, lane, 26, 26);
    if (state === 1) tick(g, W - 78, H / 2 + 8, 52);
  }
  function drawFinish(g) {
    const W = 512, H = 72, sq = 12;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#f2545b"); bg.addColorStop(0.5, "#cf2d3e"); bg.addColorStop(1, "#9a1d2d");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 200);
    glow.addColorStop(0, "rgba(255,224,132,0.34)"); glow.addColorStop(1, "rgba(255,224,132,0)");
    g.fillStyle = glow; g.fillRect(72, 0, W - 144, H);
    g.fillStyle = "#ffd966"; g.fillRect(72, 0, W - 144, 5); g.fillRect(72, H - 5, W - 144, 5);
    g.fillStyle = "#f4a226"; g.fillRect(72, 5, W - 144, 2); g.fillRect(72, H - 7, W - 144, 2);
    for (let y = 0; y < H; y += sq) for (let x = 0; x < 72; x += sq) { g.fillStyle = ((x + y) / sq) % 2 ? "#1d2b4f" : "#fff9ec"; g.fillRect(x, y, sq, sq); g.fillRect(W - 72 + x, y, sq, sq); }
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 54px ${FONT}`;
    g.lineJoin = "round";
    g.lineWidth = 10; g.strokeStyle = "#6e1722"; g.strokeText("FINISH!", W / 2, H / 2 + 3);
    g.lineWidth = 3; g.strokeStyle = "rgba(255,222,126,0.45)"; g.strokeText("FINISH!", W / 2, H / 2 + 3);
    g.fillStyle = "#fffdf6"; g.fillText("FINISH!", W / 2, H / 2 + 3);
  }

  /** Scalloped pine bough cone for distant ridges (crisp notched silhouette, lean triangle count). */
  function scallopCone(THREE, r, hh, lobes, ph, droop) {
    const seg = lobes * 2, pos = [0, hh * 0.5, 0], idx = [];
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * Math.PI * 2, tip = (j & 1) === 0;
      const rad = r * (tip ? 1.18 : 0.72), dy = tip ? -hh * (droop || 0.08) : hh * 0.04;
      pos.push(Math.cos(th + ph) * rad, -hh * 0.5 + dy, Math.sin(th + ph) * rad);
    }
    for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function sledParts(THREE, P) {
    const list = [], RED = 0xd93a48, RED_L = 0xf06a72, MET = 0x8b95a6, WOOD = 0xa8703f;
    // compact deck (~1/3 shorter than v1), cushioned mid-deck seat, crossbar, and low rope loop
    list.push({ g: new THREE.BoxGeometry(1.04, 0.11, 1.50), c: RED, p: [0, 0.30, 0], ao: 0.8 });
    list.push({ g: new THREE.BoxGeometry(0.84, 0.035, 1.24), c: RED_L, p: [0, 0.37, -0.04] });
    list.push({ g: new THREE.BoxGeometry(1.04, 0.075, 0.09), c: WOOD, p: [0, 0.38, 0.68], ao: 0.75 });
    [-1, 1].forEach((s) => {
      list.push({ g: new THREE.BoxGeometry(0.09, 0.14, 1.48), c: WOOD, p: [s * 0.51, 0.39, 0], ao: 0.7 });
      list.push({ g: new THREE.BoxGeometry(0.075, 0.055, 1.66), c: MET, p: [s * 0.42, 0.035, -0.02] });
      list.push({ g: new THREE.TorusGeometry(0.18, 0.04, 6, 10, Math.PI), c: MET, p: [s * 0.42, 0.215, 0.81], r: [0, -Math.PI / 2, -Math.PI / 2] });
      [-0.48, 0.40].forEach((z) => list.push({ g: new THREE.BoxGeometry(0.075, 0.24, 0.075), c: MET, p: [s * 0.42, 0.17, z] }));
    });
    list.push({ g: new THREE.TorusGeometry(0.30, 0.026, 5, 14, Math.PI), c: 0xffd166, p: [0, 0.41, 0.68], r: [-Math.PI / 2 + 0.65, 0, 0] });   // low rope loop toward hands
    return bake(THREE, list);
  }

  function rampParts(THREE, P) {
    const list = [], seg = 6, W = 1.65, L0 = 1.85, L1 = -1.75, H = 0.95;
    const pos = [], idx = [], col = [];
    const cBerm = new THREE.Color(0xc2d8f4), cDeck = new THREE.Color(0x1b64d8), cDeckHi = new THREE.Color(0x3a8ef0), cRim = new THREE.Color(0x88dcff);
    // crisp dark shadow apron under the ramp so it pops unmistakably off the white snow
    list.push({ g: new THREE.BoxGeometry(W * 2.86, 0.03, (L0 - L1) + 0.72), c: 0x3b537a, p: [0, 0.015, (L0 + L1) * 0.5 - 0.28] });
    // sculpted curved alpine-blue kicker surface + snowy berm shoulders (in local y=0 plane, sheared onto hill)
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, z = L0 + (L1 - L0) * u, y = H * Math.pow(u, 1.65);
      const cMid = cDeck.clone().lerp(cDeckHi, u * 0.55);
      const cEdge = cDeck.clone().lerp(cRim, 0.35 + u * 0.45);
      const row = [
        [-W * 1.34, 0, z, cBerm],
        [-W, y, z, cEdge],
        [0, y + 0.035, z, cMid],
        [W, y, z, cEdge],
        [W * 1.34, 0, z, cBerm]
      ];
      for (const [rx, ry, rz, rc] of row) {
        pos.push(rx, ry, rz);
        const k = y > 0 ? 0.92 + 0.08 * (ry / H) : 0.88;
        col.push(rc.r * k, rc.g * k, rc.b * k);
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j, b = a + 1, c = a + 5, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    // solid dark-walnut/slate back wall so rear & side views look substantially framed
    const b0 = pos.length / 3, cBack = new THREE.Color(0x4a3426);
    [[-W * 1.34, 0], [-W, H], [W, H], [W * 1.34, 0]].forEach(([rx, ry]) => {
      pos.push(rx, ry, L1); col.push(cBack.r, cBack.g, cBack.b);
    });
    idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    const wedge = new THREE.BufferGeometry();
    wedge.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    wedge.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    wedge.setIndex(idx);
    wedge.computeVertexNormals();
    // bold red-and-white candy-striped take-off lip across the crest
    const lipN = 6, lipSegW = (W * 2) / lipN;
    for (let i = 0; i < lipN; i++) {
      const lx = -W + (i + 0.5) * lipSegW;
      list.push({ g: new THREE.BoxGeometry(lipSegW + 0.01, 0.11, 0.22), c: i % 2 ? 0xffffff : 0xd93a48, p: [lx, H + 0.035, L1 + 0.10], r: [-0.28, 0, 0] });
    }
    // deep alpine-blue & gold chevron deck stripes pointing downhill
    [-0.92, -0.30, 0.34, 0.96].forEach((zOff, k) => {
      const u = (L0 - zOff) / (L0 - L1), y = H * Math.pow(u, 1.65) + 0.05;
      const chevCol = k % 2 === 0 ? 0xffcf40 : 0x154fb3;
      [-1, 1].forEach((s) => list.push({ g: new THREE.BoxGeometry(0.84, 0.05, 0.20), c: chevCol, p: [s * 0.38, y, zOff], r: [-0.34, s * 0.48, 0] }));
    });
    [-1, 1].forEach((s) => {
      // snowy berm shoulder cushion + dark walnut/cedar structural side rails
      list.push({ g: new THREE.SphereGeometry(0.45, 8, 6), c: 0xd8e8fa, c2: 0xffffff, p: [s * (W + 0.36), 0.12, 0.15], s: [0.85, 0.42, 3.6], ao: 0.12 });
      list.push({ g: new THREE.BoxGeometry(0.18, 0.20, 3.15), c: 0x6b3e22, c2: 0x85502e, p: [s * (W + 0.05), H * 0.46, 0.08], r: [0.27, 0, 0], ao: 0.35 });
      list.push({ g: new THREE.BoxGeometry(0.19, 0.06, 3.10), c: 0xf4f9ff, p: [s * (W + 0.05), H * 0.46 + 0.11, 0.08], r: [0.27, 0, 0] });
      // sturdy walnut take-off support post + festive candy-striped kicker pole + gold finial + coral-red flag
      list.push({ g: new THREE.BoxGeometry(0.16, H * 0.94, 0.18), c: 0x56311a, p: [s * (W + 0.06), H * 0.47, L1 + 0.18] });
      list.push({ g: P.cyl(0.065, 0.08, 1.32, 6), c: 0x6b3e22, p: [s * (W + 0.14), H * 0.92 + 0.60, L1 + 0.25] });
      list.push({ g: P.cyl(0.072, 0.072, 0.34, 6), c: 0xffffff, p: [s * (W + 0.14), H * 0.92 + 0.72, L1 + 0.25] });
      list.push({ g: P.cyl(0.074, 0.074, 0.22, 6), c: 0xd93a48, p: [s * (W + 0.14), H * 0.92 + 0.98, L1 + 0.25] });
      list.push({ g: new THREE.SphereGeometry(0.11, 7, 5), c: 0xffcf40, p: [s * (W + 0.14), H * 0.92 + 1.28, L1 + 0.25] });
      list.push({ g: P.cone(0.26, 0.62, 3), c: 0xe84855, p: [s * (W + 0.39), H * 0.92 + 1.04, L1 + 0.25], r: [0, 0, -s * Math.PI / 2], s: [0.85, 1, 0.25] });
    });
    const deco = bake(THREE, list);
    // merge wedge + deco cleanly (both already have non-indexed/indexed position, normal, color)
    const wn = wedge.toNonIndexed(), dn = deco, p1 = wn.attributes.position, p2 = dn.attributes.position;
    const n1 = wn.attributes.normal, n2 = dn.attributes.normal, c1 = wn.attributes.color, c2 = dn.attributes.color;
    const mPos = new Float32Array((p1.count + p2.count) * 3), mNor = new Float32Array((p1.count + p2.count) * 3), mCol = new Float32Array((p1.count + p2.count) * 3);
    mPos.set(p1.array); mPos.set(p2.array, p1.count * 3);
    mNor.set(n1.array); mNor.set(n2.array, p1.count * 3);
    mCol.set(c1.array); mCol.set(c2.array, p1.count * 3);
    wedge.dispose(); wn.dispose(); deco.dispose();
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(mNor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(mCol, 3));
    out.computeBoundingSphere();
    return out;
  }

  function slalomParts(THREE, P, kind) {
    const list = [];
    if (kind === 0) {
      // cheerful slalom pole + banner flag seated in a sculpted snow-mound socket embedded in the slope
      list.push({ g: P.dome(0.72), c: 0xf4f9ff, p: [0, -0.14, 0], s: [1, 0.56, 1], ao: 0.80 });
      list.push({ g: P.dome(0.48), c: 0xdceafc, p: [0.16, -0.16, -0.12], s: [1, 0.44, 1], ao: 0.82 });
      list.push({ g: P.cyl(0.125, 0.165, 0.14, 8), c: 0x5c82b4, p: [0, 0.14, 0], ao: 0.85 });
      for (let i = 0; i < 4; i++) list.push({ g: P.cyl(0.08, 0.08, 0.55, 7), c: i % 2 ? 0xffffff : 0x3a8ee6, p: [0, 0.28 + i * 0.55, 0] });
      list.push({ g: new THREE.SphereGeometry(0.14, 7, 5), c: 0xffcf4a, p: [0, 2.26, 0] });
      list.push({ g: P.cone(0.32, 0.72, 3), c: 0xff5d73, p: [0.36, 1.98, 0], r: [0, 0, -Math.PI / 2], s: [0.9, 1, 0.22] });
    } else {
      // cozy course mini-snowman to weave past
      list.push({ g: new THREE.SphereGeometry(0.78, 14, 8), c: 0xf2f8ff, p: [0, -0.10, 0], s: [1, 0.44, 1], ao: 0.78 });
      [[0.52, 0.44], [0.38, 1.12], [0.28, 1.66]].forEach(([r, y]) => list.push({ g: new THREE.SphereGeometry(r, 9, 6), c: 0xffffff, p: [0, y, 0], ao: 0.65 }));
      list.push({ g: P.cone(0.05, 0.26, 6), c: 0xff8a2a, p: [0, 1.65, 0.35], r: [Math.PI / 2, 0, 0] });
      list.push({ g: new THREE.TorusGeometry(0.24, 0.075, 5, 10), c: 0xe84855, p: [0, 1.44, 0], r: [Math.PI / 2, 0, 0] });
      list.push({ g: P.dome(0.28), c: 0x3a8ee6, p: [0, 1.78, 0], ao: 0.8 });
      list.push({ g: new THREE.SphereGeometry(0.08, 6, 4), c: 0xffffff, p: [0, 2.1, 0] });
    }
    return bake(THREE, list);
  }

  function flake3DGeo(THREE) {
    const l = [];
    // beveled hexagonal crystal core (bipyramid gem)
    l.push({ g: new THREE.ConeGeometry(0.28, 0.16, 6), c: 0xdff5ff, p: [0, 0, 0.08], r: [Math.PI / 2, 0, 0], ao: 0.92 });
    l.push({ g: new THREE.ConeGeometry(0.28, 0.16, 6), c: 0xaee3ff, p: [0, 0, -0.08], r: [-Math.PI / 2, 0, 0], ao: 0.88 });
    // 6 beveled crystalline arms + diamond tips + side crystal chevrons
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      l.push({ g: new THREE.OctahedronGeometry(0.18, 0), c: 0x72d4ff, p: [ca * 0.44, sa * 0.44, 0], r: [0, 0, a - Math.PI / 2], s: [0.56, 2.55, 0.38], ao: 0.88 });
      l.push({ g: new THREE.OctahedronGeometry(0.11, 0), c: 0xffffff, p: [ca * 0.84, sa * 0.84, 0], r: [0, 0, a - Math.PI / 2], s: [0.68, 1.15, 0.44], ao: 0.95 });
      [-1, 1].forEach((sd) => {
        const ba = a + sd * 0.72;
        l.push({ g: new THREE.OctahedronGeometry(0.10, 0), c: 0xc2eeff, p: [ca * 0.56 + Math.cos(ba) * 0.16, sa * 0.56 + Math.sin(ba) * 0.16, 0], r: [0, 0, ba - Math.PI / 2], s: [0.46, 1.45, 0.34], ao: 0.92 });
      });
    }
    return bake(THREE, l);
  }

  SD.Games.register({
    id: "sled", name: "Sled Hill", icon: "🛷", color: 0xffd5d9, status: "ready",
    blurb: "Zoom down the hill and ride through the right answer!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid;
      const P = parts(THREE), HOOK = window.SD_SLED_TEST || null;
      const TS = (HOOK && +HOOK.time) || 1;
      const grade = ctx.grade || (ctx.player && ctx.player.grade) || 3;
      const a11yT = ctx.timeScale || 1;
      const roundGap = ROUND_GAP * a11yT;
      const LEAD = grade <= 2 ? 5.75 : 4;
      const unlockAll = !!(ctx.settings && ctx.settings.unlockAllGames) || !!(SD.save && SD.save.settings && SD.save.settings.unlockAllGames);
      const ownsRide = (id) => unlockAll || !!(SD.save && SD.save.ownsRide && SD.save.ownsRide(id, ctx.player));
      const hasSkis = ownsRide("skis"), hasBoard = ownsRide("snowboard");
      const owns = { bunny: true, pine: hasSkis, peak: hasBoard };
      const pid = ctx.player && ctx.player.id, last = lastSlopes()[pid];
      let tier = TIERS[HOOK ? (TIERS[HOOK.tier] ? HOOK.tier : hasBoard ? "peak" : hasSkis ? "pine" : "bunny") : owns[last] ? last : "bunny"];
      let CRUISE = tier.cruise, BOOST = tier.boost, SLOW = tier.slow;
      try { if (document.fonts && document.fonts.load) document.fonts.load("700 100px Andika"); } catch (e) { /* the fallback font still works */ }
      const vmat = E.mat(0xffffff, { vertexColors: true, sparkle: false });   // sparkle is world-space: it would slide on moving things
      const gateMat = E.mat(0xffffff, { vertexColors: true, emissive: 0xffc978, emissiveIntensity: 0.11, rim: 1, sparkle: false });   // warm alpine sunlight glow shared across gates & finish arch (0 extra draw calls)
      const sfx = (name, alt, arg) => {
        const bank = (A && A.sfx) || (SD.A && SD.A.sfx);
        if (!bank) return;
        const f = bank[name] || (alt ? bank[alt] : alt === null ? null : bank.tap);
        if (typeof f === "function") { try { f(arg); } catch (e) { /* audio is optional */ } }
      };
      const say = (text, ms, speak) => {
        if (ctx.banner.length >= 3) ctx.banner(text, ms, speak);
        else { ctx.banner(text, ms); if (speak) A.say(speak); }
      };

      /* ----- the hill: one big plane on the slope with a scrolling snow texture ----- */
      const HILL_W = 220, HILL_L = 240, TILE = 12;
      const hillTex = E.canvasTex(256, 256, (g) => {
        g.fillStyle = "#f3f8fe"; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 26; i++) {
          const x = U.rand(0, 256), y = U.rand(0, 256), r = U.rand(16, 50);
          for (let ox = -256; ox <= 256; ox += 256) for (let oy = -256; oy <= 256; oy += 256) {
            const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
            gr.addColorStop(0, "rgba(186,208,236,0.42)"); gr.addColorStop(1, "rgba(186,208,236,0)");
            g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
          }
        }
        g.strokeStyle = "rgba(160,188,224,0.35)"; g.lineWidth = 2.5;
        for (let i = 0; i < 9; i++) {
          const y0 = U.rand(0, 256), k = U.randi(1, 3), ph = U.rand(0, 6);
          for (let oy = -256; oy <= 256; oy += 256) { g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y0 + oy + Math.sin(x / 256 * Math.PI * 2 * k + ph) * 5); g.stroke(); }
        }
        g.fillStyle = "rgba(255,255,255,0.95)";
        for (let i = 0; i < 70; i++) g.fillRect(U.rand(0, 256), U.rand(0, 256), 2, 2);
      });
      hillTex.wrapS = hillTex.wrapT = THREE.RepeatWrapping;
      const ANISO = Math.min(4, E.renderer.capabilities.getMaxAnisotropy());
      hillTex.anisotropy = ANISO;
      // one bent strip: straight slope by the sled, rounding over the brow ahead and over the top behind
      const HZ0 = -170, HZ1 = SZ + 110, HROWS = 96;
      const hillGeo = new THREE.PlaneGeometry(HILL_W, HILL_L, 6, HROWS);
      const bend = (geo, lift) => { const pa = geo.attributes.position;
        for (let i = 0; i < pa.count; i++) { const z = HZ1 - (pa.getY(i) + HILL_L / 2) / HILL_L * (HZ1 - HZ0); pa.setXYZ(i, pa.getX(i), h(z) + lift, z); }
        geo.computeVertexNormals(); geo.computeBoundingSphere(); return geo; };
      bend(hillGeo, 0);
      hillTex.repeat.set(HILL_W / TILE, (HZ1 - HZ0) / COS / TILE);
      const hill = new THREE.Mesh(hillGeo, E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, map: hillTex }), { snow: true, rim: 0, detail: true, sparkle: true }));   // the shared snow look
      hill.position.set(0, 0, 0); ctx.add(hill);
      /* the run: a packed corridor between the fences (one see-through overlay on the hill, same rows so it never
         z-fights): pale packed snow, groomer ripples across, old sled ruts, blue dye dashes along both edges. It
         scrolls with the hill, so the ripples and dashes rushing past are the main speed cue. */
      const TRK_W = 25.6;
      const trackTex = E.canvasTex(512, 512, (g) => {
        g.clearRect(0, 0, 512, 512);
        const C = "150,186,232", gr = g.createLinearGradient(0, 0, 512, 0);
        gr.addColorStop(0, `rgba(${C},0)`); gr.addColorStop(0.07, `rgba(${C},.3)`); gr.addColorStop(0.5, `rgba(${C},.15)`); gr.addColorStop(0.93, `rgba(${C},.3)`); gr.addColorStop(1, `rgba(${C},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 64) {
          const b = g.createLinearGradient(0, y, 0, y + 30); b.addColorStop(0, "rgba(118,158,214,0)"); b.addColorStop(0.5, "rgba(118,158,214,.2)"); b.addColorStop(1, "rgba(118,158,214,0)");
          g.fillStyle = b; g.fillRect(34, y, 444, 30);
        }
        g.lineCap = "round";
        for (let i = 0; i < 6; i++) {
          const x0 = 64 + i * 74 + U.rand(-14, 14), k = U.randi(1, 2), ph = U.rand(0, 6), A = U.rand(4, 10);
          for (let s = 0; s < 4; s++) {   // two runner lines, each with a light lip beside it
            g.beginPath(); for (let y = -8; y <= 520; y += 8) g.lineTo(x0 + (s >> 1) * 24 + (s & 1) * 3.5 + Math.sin(y / 512 * 6.283 * k + ph) * A, y);
            g.strokeStyle = s & 1 ? "rgba(255,255,255,.45)" : "rgba(100,142,206,.3)"; g.lineWidth = s & 1 ? 2 : 3.5; g.stroke();
          }
        }
        for (let y = 0; y < 512; y += 128) [24, 488].forEach((x) => {
          // glossy luminous ice strip with frosty cyan rim + inner directional highlight
          g.fillStyle = "rgba(96,214,255,.26)"; rr(g, x - 11, y + 12, 22, 78, 11); g.fill();
          const ig = g.createLinearGradient(0, y + 15, 0, y + 87);
          ig.addColorStop(0, "rgba(130,242,255,.96)"); ig.addColorStop(0.5, "rgba(44,168,242,.92)"); ig.addColorStop(1, "rgba(26,104,204,.88)");
          g.fillStyle = ig; rr(g, x - 8, y + 15, 16, 72, 8); g.fill();
          g.strokeStyle = "rgba(204,248,255,.95)"; g.lineWidth = 2.2; g.stroke();
          g.fillStyle = "rgba(255,255,255,.88)"; rr(g, x - 2.5, y + 23, 5, 42, 2.5); g.fill();
          g.beginPath(); g.moveTo(x, y + 18); g.lineTo(x - 5.5, y + 29); g.lineTo(x + 5.5, y + 29); g.closePath(); g.fill();
        });
      });
      trackTex.wrapS = trackTex.wrapT = THREE.RepeatWrapping; trackTex.anisotropy = ANISO;
      trackTex.repeat.set(1, (HZ1 - HZ0) / COS / TRK_W);
      const track = new THREE.Mesh(bend(new THREE.PlaneGeometry(TRK_W, HILL_L, 1, HROWS), 0.012),
        new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      track.renderOrder = -1; ctx.add(track);
      // this game sees further than the yard: bright midday-crisp alpine sky (no tan sun tint in top-left clouds)
      const FOG_C = E.env({ fogNear: 60, fogFar: 300, sunDir: [0.36, 0.62, -0.70], skyTop: 0x4595e8, skyMid: 0xa4d4fc, skyLow: 0xe4f1fe, glow: 0.24 }).fog;
      const sledCloudTex = E.canvasTex(1024, 256, (g) => {
        let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const puff = (x, y, r, col, sy) => {
          for (const dx of [0, -1024, 1024]) {
            g.save(); g.translate(x + dx, y); if (sy && sy !== 1) g.scale(1, sy);
            const gr = g.createRadialGradient(0, 0, r * 0.26, 0, 0, r);
            gr.addColorStop(0, col + "1)"); gr.addColorStop(0.68, col + ".84)"); gr.addColorStop(1, col + "0)");
            g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
          }
        };
        g.globalAlpha = 0.26;
        for (let i = 0; i < 12; i++) puff(rnd() * 1024, 256 * (0.22 + rnd() * 0.42), 24 + rnd() * 34, "rgba(235,244,255,", 0.34);
        g.globalAlpha = 1;
        for (let i = 0; i < 9; i++) {
          const cx = (i + 0.15 + rnd() * 0.7) * 1024 / 9, cy = 256 * (0.34 + rnd() * 0.44), sz = 11 + rnd() * 11, n = 4 + Math.floor(rnd() * 3), ps = [];
          for (let j = 0; j < n; j++) { const t = n > 1 ? j / (n - 1) - 0.5 : 0; ps.push([cx + t * sz * n * 0.78, cy - (0.28 - t * t) * sz * 1.45 * (0.65 + rnd() * 0.7), sz * (0.72 + rnd() * 0.5)]); }
          g.globalAlpha = 0.65; ps.forEach(([x, y, r]) => puff(x + r * 0.06, y + r * 0.30, r * 1.02, "rgba(208,228,252,", 0.88));
          g.globalAlpha = 0.84; ps.forEach(([x, y, r]) => puff(x, y + r * 0.12, r * 0.96, "rgba(238,247,255,", 0.94));
          g.globalAlpha = 0.98; ps.forEach(([x, y, r]) => puff(x - r * 0.04, y - r * 0.06, r * 0.94, "rgba(255,255,255,", 1));
          g.globalAlpha = 1;
        }
        g.globalCompositeOperation = "destination-in"; const fd = g.createLinearGradient(0, 0, 0, 256); fd.addColorStop(0, "rgba(0,0,0,0)"); fd.addColorStop(0.12, "rgba(0,0,0,1)"); fd.addColorStop(0.86, "rgba(0,0,0,1)"); fd.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = fd; g.fillRect(0, 0, 1024, 256);
      });
      sledCloudTex.wrapS = THREE.RepeatWrapping; sledCloudTex.minFilter = THREE.LinearFilter; sledCloudTex.generateMipmaps = false; sledCloudTex.flipY = false;
      const skyCloudU = E.sky && E.sky.material && E.sky.material.uniforms && E.sky.material.uniforms.clouds;
      const prevCloudTex = skyCloudU ? skyCloudU.value : null;
      if (skyCloudU) skyCloudU.value = sledCloudTex;

      /* ----- far ridge layers with snow-capped evergreen silhouettes (cool alpine blue-indigo atmospheric haze, 1 draw call each) ----- */
      function ridge(zr, yTop, amp, halfW, snow, pine, mix, nTrees, treeH) {
        const fc = new THREE.Color(FOG_C), mist = new THREE.Color(0x5b82c8).lerp(fc, 0.38);
        const cs = new THREE.Color(snow).lerp(mist, mix * 0.56);
        const cp = new THREE.Color(pine).lerp(mist, Math.min(0.84, mix * 0.92));
        const cTree = cp.getHex(), cFrost = cp.clone().lerp(cs, 0.48).getHex();
        const cCap = cs.clone().lerp(new THREE.Color(0xffffff), 0.35).getHex();
        const ph1 = U.rand(0, 6), ph2 = U.rand(0, 6), ry = (x) => yTop + amp * (Math.sin(x * 0.011 + ph1) * 0.6 + Math.sin(x * 0.031 + ph2) * 0.3 + Math.sin(x * 0.083) * 0.1);
        const shp = new THREE.Shape(); shp.moveTo(-halfW, yTop - 110);
        for (let x = -halfW; x <= halfW + 0.1; x += halfW / 48) shp.lineTo(x, ry(x));
        shp.lineTo(halfW, yTop - 110); shp.closePath();
        const l = [{ g: new THREE.ShapeGeometry(shp), c: cs.getHex(), ao: 0.62 }];
        const tiers = nTrees > 120 ? 2 : 3;
        for (let i = 0, cx = 0; i < nTrees; i++) {
          if (i % 4 === 0) cx = U.rand(-halfW, halfW);   // small clumps, so the snowy ridge shows between them
          const x = cx + U.rand(-treeH * 1.4, treeH * 1.4), th = treeH * U.rand(0.65, 1.3), y = ry(x) - th * 0.08, ph = U.rand(0, 6.28);
          if (tiers === 3) {
            l.push({ g: scallopCone(THREE, th * 0.42, th * 0.46, 5, ph, 0.09), c: cTree, c2: cFrost, p: [x, y + th * 0.24, 1.5], ao: 0.78 });
            l.push({ g: scallopCone(THREE, th * 0.33, th * 0.43, 5, ph + 0.63, 0.08), c: cTree, c2: cCap, p: [x, y + th * 0.52, 1.5], ao: 0.80 });
            l.push({ g: scallopCone(THREE, th * 0.23, th * 0.38, 5, ph + 1.25, 0.07), c: cFrost, c2: cCap, p: [x, y + th * 0.78, 1.5], ao: 0.84 });
            l.push({ g: scallopCone(THREE, th * 0.19, th * 0.22, 5, ph + 1.25, 0.06), c: cCap, p: [x, y + th * 0.87, 1.55] });
          } else {
            l.push({ g: scallopCone(THREE, th * 0.40, th * 0.56, 5, ph, 0.08), c: cTree, c2: cFrost, p: [x, y + th * 0.28, 1.5], ao: 0.78 });
            l.push({ g: scallopCone(THREE, th * 0.28, th * 0.48, 5, ph + 0.63, 0.07), c: cFrost, c2: cCap, p: [x, y + th * 0.62, 1.5], ao: 0.84 });
            l.push({ g: scallopCone(THREE, th * 0.21, th * 0.24, 5, ph + 0.63, 0.06), c: cCap, p: [x, y + th * 0.77, 1.55] });
          }
        }
        const m = new THREE.Mesh(bake(THREE, l), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
        m.position.z = zr; return ctx.add(m);
      }
      const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
      const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
      const kitHandles = [];
      if (!kitOn) ridge(-195, -14, 6.5, 300, 0xdeecfc, 0x3b6796, 0.66, 46, 15);
      ridge(-120, -12, 4.5, 200, 0xd8e8fb, 0x35628e, 0.58, 52, 13);
      // a snow-capped evergreen treeline far down in the valley, harmonized in cool alpine blue-indigo atmospheric haze
      ridge(-88, -22, 2.5, 150, 0xd4e6fa, 0x2f6084, 0.48, 160, 11);
      // the shared far mountains (one style for every scene), sunk so they rise over the valley beyond the ridges
      { const mt = ctx.Scenery.mountains({ scale: 2.6, foothills: false }); mt.position.y = -62; ctx.add(mt); }

      /* ----- geometry variants (baked once) ----- */
      /* Trees are the shared S.forest pines (rounded boughs, snow clumps, soft shadows), like every other scene. A
         forest patch is flat, so each copy sits in a sheared group (y += K * z): it lies on the slope, trunks upright. */
      const shearK = new THREE.Matrix4(); shearK.elements[9] = K;
      const onHill = (tpl) => {
        const g = new THREE.Group(), inner = new THREE.Group(); inner.matrixAutoUpdate = false; inner.matrix.copy(shearK);
        const kids = tpl.children && tpl.children.length ? tpl.children : [tpl];
        for (const ch of kids) inner.add(ch.clone());   // shares geometry + material with the template
        g.add(inner); return g;
      };
      const setPatch = (g, tpl) => { const ch = g.children[0].children; for (let i = 0; i < ch.length; i++) ch[i].geometry = tpl.children[i].geometry; };
      const clusterMat = kitOn ? null : E.mat(0xecf4ff, { vertexColors: true, emissive: 0x2d4e80, emissiveIntensity: 0.15, sparkle: false, sway: true });
      const clusterTpl = kitOn ? [] : [0, 1, 2].map((v) => {
        const l = [], n = 2;   // two big pines per patch, the 3- and 2-tier silhouettes: about 1k triangles a patch
        for (let i = 0; i < n; i++) l.push([U.rand(-2.4, 2.4), -4 + i * (8 / n) + U.rand(-1, 1), U.rand(1.05, 1.6), (i + v) % 2 ? 2 : 0]);
        const f = S.forest(l);
        if (f.children[0]) f.children[0].material = clusterMat;
        return f;
      });
      clusterTpl.forEach((t) => { t.visible = false; ctx.add(t); });   // hidden, so that the shapes of a template no patch wears at the end are freed too
      const treeTpl = kitOn ? [] : [0, 1].map((v) => S.forest([[0, 0, 1, v * 2]]));
      const rockGeo = (() => {
        const l = [{ g: P.disc(1.25), c: SHADE, p: [0, 0.05, 0], r: P.onSlope }];
        l.push({ g: new THREE.DodecahedronGeometry(0.75, 0), c: 0x8d97a8, p: [0, 0.32, 0], s: [1.35, 0.8, 1.1], r: [0.3, 0.5, 0], ao: 0.6 });
        l.push({ g: new THREE.SphereGeometry(0.78, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: SNOW, p: [0, 0.5, 0], s: [1.2, 0.45, 0.95], ao: 0.85 });
        return bake(THREE, l);
      })();
      const bumpGeo = (() => { const l = []; P.lump(l, 0, 0, 2.4, 0.55, 1.7); return bake(THREE, l); })();
      const rampMeshTpl = new THREE.Mesh(rampParts(THREE, P), vmat);
      const slalomMeshTpl = [0, 1].map((vr) => new THREE.Mesh(slalomParts(THREE, P, vr), vmat));

      /* ----- pools ----- */
      const clusters = [];
      const CL_N = 11, CL_GAP = 15, CL_SPAN = CL_N * CL_GAP, CL_X0 = 18.5, CL_X1 = 21.5;
      const KIT_TREE_OBS_N = 9;
      const kitPines = kitOn ? SD.KitGames.mountPineForest(kitRoot, null, {
        count: CL_N * 2 + KIT_TREE_OBS_N,
        lod: 1,
        scaleMul: 1.15,
        dynamic: true,
        name: "sd_kit_sled_pines"
      }) : null;
      if (kitPines) kitHandles.push(kitPines);
      [-1, 1].forEach((side) => {
        for (let i = 0; i < CL_N; i++) {
          const idx = clusters.length;
          const sc = U.rand(0.85, 1.3);
          const m = kitOn ? null : ctx.add(onHill(clusterTpl[(i + (side > 0 ? 1 : 0)) % 3]));
          if (m) m.scale.setScalar(sc);
          clusters.push({ m, idx, side, sc, ry: (idx * 2.39996) % 6.283, x: side * U.rand(CL_X0, CL_X1), z: CL_KILL - (i + (side > 0 ? 0.5 : 0)) * CL_GAP });
        }
      });
      const placeCluster = (c) => {
        if (kitPines) {
          kitPines.setInstance(c.idx, c.x, h(c.z) - 0.22, c.z, c.ry, c.sc);
          return;
        }
        const locK = (h(c.z + 3) - h(c.z - 3)) / 6;
        c.m.children[0].matrix.elements[9] = locK;
        c.m.position.set(c.x, h(c.z) - 0.22, c.z);
      };
      /* the course edge: striped poles with bunting between them (ONE instanced draw call), and snowman fans that hop
         when the sled comes by (two variants, one call each). Close to the lane, so they whoosh past: the speed cue. */
      const imat = E.mat(0xffffff, { vertexColors: true, sparkle: false });   // own material: instanced + plain meshes must not share a program
      const FN_N = 20, FN_SEG = CL_SPAN / FN_N, FN_X = 13.4, RB6 = [0xe84855, 0xffd166, 0x3dbb63, 0x3a8ee6, 0x9b5de5, 0xff9f1c];
      const fence = (() => {
        const l = [];
        for (let i = 0; i < 4; i++) l.push({ g: new THREE.CylinderGeometry(0.09, 0.09, 0.62, 6, 1, true), c: i % 2 ? 0xffffff : 0xe84855, p: [0, 0.31 + i * 0.62, 0] });
        l.push({ g: new THREE.SphereGeometry(0.15, 6, 4), c: 0xffd166, p: [0, 2.58, 0] });
        l.push({ g: new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xf4f9ff, p: [0, -0.14, 0], s: [0.62, 0.52, 0.62], ao: 0.80 });
        l.push({ g: new THREE.CylinderGeometry(0.13, 0.16, 0.12, 7), c: 0xb8d0ee, p: [0, 0.12, 0], ao: 0.86 });
        l.push({ g: new THREE.BoxGeometry(0.035, 0.035, FN_SEG), c: 0x6b4a32, p: [0, 2.3, -FN_SEG / 2] });
        for (let i = 0; i < 7; i++) l.push({ g: P.cone(0.24, 0.52, 3), c: RB6[i % 6], p: [0, 2.04 - Math.sin((i + 0.5) / 7 * Math.PI) * 0.1, -FN_SEG * (i + 0.5) / 7], r: [Math.PI, 0, 0], s: [0.22, 1, 1] });
        const m = new THREE.InstancedMesh(bake(THREE, l), imat, FN_N * 2); m.frustumCulled = false; ctx.add(m);
        return { m, off: 0, mx: new THREE.Matrix4() };
      })();
      const kitFans = kitOn ? SD.KitGames.mountProp(kitRoot, "prop_snowman", {
        count: 8,
        lod: 1,
        scaleMul: 1.25,
        dynamic: true,
        pal: { accent: "#C94C4C" },
        name: "sd_kit_sled_fans"
      }) : null;
      if (kitFans) kitHandles.push(kitFans);
      const fans = kitFans ? [] : [0, 1].map((vr) => {
        const l = [], sc = vr ? 0x3a8ee6 : 0xe84855;
        l.push({ g: new THREE.SphereGeometry(0.84, 14, 10), c: 0xdbeafc, c2: 0xffffff, p: [0, -0.02, 0], s: [1.0, 0.36, 1.0], ao: 0.14 });
        [[0.62, 0.48], [0.46, 1.30], [0.34, 1.94]].forEach(([r, y]) => l.push({ g: new THREE.SphereGeometry(r, 10, 7), c: 0xffffff, p: [0, y, 0], ao: 0.22 }));
        l.push({ g: P.cone(0.06, 0.32, 6), c: 0xff8a2a, p: [0, 1.97, 0.45], r: [Math.PI / 2, 0, 0] });
        [-1, 1].forEach((s) => {
          l.push({ g: new THREE.SphereGeometry(0.05, 6, 4), c: 0x1d2b4f, p: [s * 0.12, 2.08, 0.3] });
          l.push({ g: new THREE.BoxGeometry(0.055, 0.75, 0.055), c: BARK, p: [s * 0.66, 1.72, 0], r: [0, 0, -s * 0.85] });
        });
        [1.25, 1.02].forEach((y) => l.push({ g: new THREE.SphereGeometry(0.05, 6, 4), c: 0x1d2b4f, p: [0, y + 0.2, 0.44] }));
        l.push({ g: new THREE.TorusGeometry(0.3, 0.095, 6, 12), c: sc, p: [0, 1.72, 0], r: [Math.PI / 2, 0, 0] });
        l.push({ g: new THREE.BoxGeometry(0.16, 0.42, 0.07), c: sc, p: [0.2, 1.5, 0.33], r: [0.15, 0, -0.15] });
        if (vr) {   // beanie + a little flag in the hand
          l.push({ g: P.dome(0.33), c: 0xff9f1c, p: [0, 2.12, 0], s: [1, 0.95, 1], ao: 0.8 });
          l.push({ g: new THREE.SphereGeometry(0.1, 6, 4), c: 0xffffff, p: [0, 2.5, 0] });
          l.push({ g: P.cone(0.2, 0.5, 3), c: 0xffd166, p: [1.12, 2.2, 0], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.22] });
        } else {    // top hat
          l.push({ g: P.cyl(0.32, 0.32, 0.05, 10), c: 0x1d2b4f, p: [0, 2.26, 0] });
          l.push({ g: P.cyl(0.2, 0.22, 0.36, 10), c: 0x1d2b4f, p: [0, 2.45, 0], ao: 0.8 });
          l.push({ g: P.cyl(0.225, 0.225, 0.08, 10), c: 0xe84855, p: [0, 2.34, 0] });
        }
        const m = new THREE.InstancedMesh(bake(THREE, l), imat, 4); m.frustumCulled = false; ctx.add(m);
        return m;
      });
      const FAN_GAP = CL_SPAN / 4, fan = [], fanD = new THREE.Object3D();
      for (let i = 0; i < 8; i++) { const side = i % 2 ? 1 : -1; fan.push({ side, x: side * U.rand(FN_X + 1.3, FN_X + 2), z: CL_KILL - 14 - (i >> 1) * FAN_GAP - (i % 2) * FAN_GAP * 0.5 - U.rand(0, 8), s: U.rand(0.95, 1.2), ph: U.rand(0, 6) }); }
      function stepEdge(dz) {
        fence.off = (fence.off + dz) % FN_SEG;
        const m = fence.mx, e = m.elements;
        for (let i = 0; i < FN_N; i++) {
          const z = CL_KILL - (i + 1) * FN_SEG + fence.off, y = h(z), sh = (y - h(z - FN_SEG)) / FN_SEG;   // sheared, so the bunting follows the hill and the poles stay upright
          for (let sd = 0; sd < 2; sd++) { m.identity(); e[9] = sh; e[12] = sd ? FN_X : -FN_X; e[13] = y; e[14] = z; fence.m.setMatrixAt(i * 2 + sd, m); }
        }
        fence.m.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < 8; i++) {
          const f = fan[i]; f.z += dz;
          if (f.z > CL_KILL) { f.z -= CL_SPAN; f.x = f.side * U.rand(FN_X + 1.3, FN_X + 2); }
          const near = U.clamp(1 - Math.abs(f.z - (SZ - 7)) / 16, 0, 1), fanCalm = calm() ? 0.3 : 1;   // hop + wave as the sled comes by
          const fy = h(f.z) + Math.abs(Math.sin(T * 7.5 + f.ph)) * 0.22 * near * fanCalm;
          const fry = Math.atan2(-f.side, 0.7);
          const frz = Math.sin(T * (2 + 5.5 * near) + f.ph) * (0.05 + 0.1 * near) * fanCalm;
          if (kitFans) {
            kitFans.setInstance(i, f.x, fy, f.z, fry, f.s, f.s, f.s, 0, frz);
          } else {
            fanD.position.set(f.x, fy, f.z);
            fanD.rotation.set(0, fry, frz);
            fanD.scale.setScalar(f.s); fanD.updateMatrix();
            fans[i >> 2].setMatrixAt(i & 3, fanD.matrix);
          }
        }
        if (kitFans) kitFans.commit();
        else { fans[0].instanceMatrix.needsUpdate = true; fans[1].instanceMatrix.needsUpdate = true; }
      }
      const obs = [];   // trees, rocks, bumps, slaloms, ramps in the lane
      let kitObsTreeSlot = CL_N * 2;
      const addObs = (geo, kind, n, tplFn) => {
        for (let i = 0; i < n; i++) {
          const kitSlot = (kitPines && kind === "tree") ? kitObsTreeSlot++ : -1;
          const m = kitSlot >= 0 ? new THREE.Group() : ctx.add(tplFn ? onHill(tplFn(i)) : geo ? new THREE.Mesh(geo, vmat) : onHill(treeTpl[i % 2]));
          m.visible = false; obs.push({ m, kind, kitSlot, ry: (i * 2.39996) % 6.283, on: false, x: 0, z: 0, s: 1, wob: 0, hit: false });
        }
      };
      addObs(null, "tree", 9); addObs(rockGeo, "rock", 3); addObs(bumpGeo, "bump", 6);
      addObs(null, "slalom", 5, (i) => slalomMeshTpl[i % 2]);
      addObs(null, "ramp", 4, () => rampMeshTpl);

      // particles: one THREE.Points each
      const dotTex = E.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.55, "rgba(255,255,255,.94)"); r.addColorStop(0.82, "rgba(240,248,255,.45)"); r.addColorStop(1, "rgba(235,245,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
      const starTex = E.canvasTex(64, 64, (g) => {
        g.translate(32, 32);
        const cg = g.createRadialGradient(0, 0, 0, 0, 0, 28);
        cg.addColorStop(0, "rgba(255,255,255,1)");
        cg.addColorStop(0.28, "rgba(240,250,255,.88)");
        cg.addColorStop(0.62, "rgba(210,236,255,.28)");
        cg.addColorStop(1, "rgba(200,232,255,0)");
        g.fillStyle = cg; g.beginPath(); g.arc(0, 0, 28, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(255,255,255,.75)";
        for (let a = 0; a < 2; a++) { g.save(); g.rotate(a * Math.PI / 2); g.beginPath(); g.ellipse(0, 0, 2.2, 22, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
      });
      function makePts(n, tex, size, colors) {
        const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        let col = null; if (colors) { col = new Float32Array(n * 3).fill(1); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, transparent: true, depthWrite: false, vertexColors: !!colors, alphaTest: 0.03 }));
        pts.frustumCulled = false; ctx.add(pts);
        return { pts, geo, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), n, i: 0 };
      }
      const spray = makePts(360, dotTex, 0.90), puff = makePts(200, dotTex, 1.12), spark = makePts(240, starTex, 0.36, true), mist = makePts(220, dotTex, 0.94, true);
      spray.pts.material.color.setHex(0xffffff); puff.pts.material.color.setHex(0xffffff); mist.pts.material.opacity = 0.68;
      // 3D beveled crystalline snowflake pickups + soft ground drop shadows (2 instanced draw calls total)
      const FL_N = 34;
      const flakeMat = E.mat(0xffffff, { vertexColors: true, gloss: 1.6, spec: 1.4, rim: 1.3, sparkle: false, snow: false });
      const flakeMesh = new THREE.InstancedMesh(flake3DGeo(THREE), flakeMat, FL_N);
      flakeMesh.frustumCulled = false; ctx.add(flakeMesh);
      const flakeShGeo = new THREE.CircleGeometry(0.66, 12); flakeShGeo.rotateX(-Math.PI / 2 - SLOPE);
      const flakeShMesh = new THREE.InstancedMesh(flakeShGeo, E.blobMat(), FL_N);
      flakeShMesh.frustumCulled = false; flakeShMesh.renderOrder = 1; ctx.add(flakeShMesh);
      const flakeD = new THREE.Object3D();
      flakeD.position.set(0, -9999, 0); flakeD.scale.setScalar(0); flakeD.updateMatrix();
      for (let i = 0; i < FL_N; i++) { flakeMesh.setMatrixAt(i, flakeD.matrix); flakeShMesh.setMatrixAt(i, flakeD.matrix); }
      flakeMesh.instanceMatrix.needsUpdate = true; flakeShMesh.instanceMatrix.needsUpdate = true;
      const drift = makePts(56, dotTex, 0.42); drift.pts.material.opacity = 0.85;   // blowing snow rushing up the run at the camera
      const fl = []; for (let i = 0; i < FL_N; i++) fl.push({ on: false, x: 0, z: 0, dy: 0, z0: null });
      function emit(Pt, x, y, z, vx, vy, vz, life, r, g, b) {
        const i = Pt.i; Pt.i = (i + 1) % Pt.n;
        Pt.pos[i * 3] = x; Pt.pos[i * 3 + 1] = y; Pt.pos[i * 3 + 2] = z;
        Pt.vel[i * 3] = vx; Pt.vel[i * 3 + 1] = vy; Pt.vel[i * 3 + 2] = vz; Pt.life[i] = life;
        if (Pt.col) { Pt.col[i * 3] = r; Pt.col[i * 3 + 1] = g; Pt.col[i * 3 + 2] = b; }
      }
      function stepPts(Pt, dt, grav, scroll, drag) {
        const p = Pt.pos, v = Pt.vel, L = Pt.life, dk = Math.exp(-dt * drag);
        let any = false;
        for (let i = 0; i < Pt.n; i++) {
          if (L[i] <= 0) continue;
          L[i] -= dt;
          const j = i * 3;
          v[j + 1] -= grav * dt; v[j] *= dk; v[j + 1] *= dk; v[j + 2] *= dk;
          p[j] += v[j] * dt; p[j + 1] += (v[j + 1] + scroll * K) * dt; p[j + 2] += (v[j + 2] + scroll) * dt;   // scroll along the slope
          if (L[i] <= 0 || p[j + 2] > SZ + 3.4 || (grav > 6 && p[j + 1] < h(p[j + 2]))) { L[i] = 0; p[j + 1] = -9999; }   // gone before they reach the ride camera (no giant sprites)
          else any = true;
        }
        if (kitOn) Pt.pts.visible = any;
        Pt.geo.attributes.position.needsUpdate = true;
        if (Pt.col) Pt.geo.attributes.color.needsUpdate = true;
      }
      const SPARK_C = [[1, 1, 1], [0.42, 0.91, 1.0], [1.0, 0.84, 0.31]];
      function sparkBurst(x, y, z, n, spd) {
        for (let i = 0; i < n; i++) { const c = SPARK_C[i % SPARK_C.length], a = Math.random() * 6.283, u = U.rand(-0.6, 1);
          emit(spark, x, y, z, Math.cos(a) * spd * U.rand(0.4, 1), (u + 0.7) * spd * 0.8, Math.sin(a) * spd * U.rand(0.4, 1), U.rand(0.6, 1.1), c[0], c[1], c[2]); }
      }
      /** A ring of stars in the sled's trailing wake (never covering the rider). */
      function ringBurst(x, y, z, n, rad, spd) {
        for (let i = 0; i < n; i++) { const c = SPARK_C[i % SPARK_C.length], a = i / n * 6.283, ca = Math.cos(a), sa = Math.sin(a);
          emit(spark, x + ca * rad, y + Math.abs(sa) * rad * 0.45, z, ca * spd, Math.abs(sa) * spd * 0.55 + 1.2, U.rand(0.4, 1.4), U.rand(0.65, 1.0), c[0], c[1], c[2]); }
      }
      function puffBurst(x, y, z, n, spd) { for (let i = 0; i < n; i++) emit(puff, x + U.rand(-0.5, 0.5), y + U.rand(0, 0.6), z + U.rand(-0.5, 0.5), U.rand(-spd, spd), U.rand(0.5, 1.6) * spd, U.rand(-spd, spd), U.rand(0.5, 0.9)); }
      /** Zero-allocation boost-gate pass ribbon burst from both arch posts using existing spark + mist pools. */
      function gateRibbonBurst(x, y, z, laneIdx, scale) {
        const fx = E.lite ? 0.55 : 1, isCalm = calm();
        const rgb = LANE_RGB[(laneIdx || 0) & 3], hw = GATE_HW * (scale || 1);
        const nSp = Math.max(4, Math.round((isCalm ? 6 : 16) * fx));
        for (let s = -1; s <= 1; s += 2) {
          const px = x + s * hw;
          for (let i = 0; i < nSp; i++) {
            const u = i / nSp, ang = u * 6.283 + (s > 0 ? 0 : 1.57);
            const gold = i % 3 === 0, white = i % 3 === 1;
            const cr = gold ? 1.0 : white ? 0.96 : rgb[0];
            const cg = gold ? 0.86 : white ? 0.99 : rgb[1];
            const cb = gold ? 0.34 : white ? 1.0 : rgb[2];
            emit(spark, px + Math.cos(ang) * 0.25, y + 0.6 + u * 3.4, z + Math.sin(ang) * 0.25,
              s * (1.8 + u * 3.6) + Math.cos(ang) * 1.1, 1.8 + (1 - u) * 3.2, 1.4 + u * 3.4,
              U.rand(0.55, 0.95), cr, cg, cb);
          }
          if (!isCalm) {
            const nM = Math.max(2, Math.round(5 * fx));
            for (let i = 0; i < nM; i++) {
              const u = i / nM;
              emit(mist, px, y + 0.8 + u * 2.8, z + 0.2,
                s * U.rand(1.2, 3.0), U.rand(0.8, 2.2), U.rand(1.0, 2.6),
                U.rand(0.42, 0.72), 1.0, 0.92, 0.66);
            }
          }
        }
      }

      // gates: 4 arches (one per lane colour) + 4 sign boards; finish arch
      const GATE_HW = 1.9;
      // a faint lane line on the snow from each gate toward the sled (lane colour, fading out): part of the gate group
      const laneTex = E.canvasTex(32, 128, (g) => {
        const id = g.createImageData(32, 128);
        for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) { const u = Math.abs(x - 15.5) / 15.5, j = (y * 32 + x) * 4; id.data[j] = id.data[j + 1] = id.data[j + 2] = 255; id.data[j + 3] = 255 * (1 - y / 127) * Math.min(1, (1 - u) * 3); }
        g.putImageData(id, 0, 0);
      });
      const laneGeo = new THREE.PlaneGeometry(2, 14, 1, 1); laneGeo.rotateX(-Math.PI / 2); laneGeo.translate(0, 0, 7.4);
      { const pa = laneGeo.attributes.position; for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getZ(i) * K + 0.03); laneGeo.computeBoundingSphere(); }
      const gates = LANE_COL.map((c, lane) => {
        const l = [];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 7; i++) l.push({ g: P.cyl(0.17, 0.17, 0.62, 8), c: i % 2 ? 0xffffff : c, p: [s * GATE_HW, 0.31 + i * 0.62, 0] });
          l.push({ g: new THREE.SphereGeometry(0.26, 10, 8), c: 0xffd166, p: [s * GATE_HW, 4.48, 0] });
          l.push({ g: P.dome(1), c: SNOW, p: [s * GATE_HW, -0.05, 0], s: [0.6, 0.38, 0.6], ao: 0.85 });
        });
        l.push({ g: new THREE.BoxGeometry(GATE_HW * 2 + 0.74, 2.5, 0.3), c, p: [0, SIGN_Y, 0.06], ao: 0.85 });   // in front of the posts: they never cover the answer
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), gateMat));
        const tex = E.canvasTex(512, 256, (g) => drawGate(g, "", lane, 0)); tex.anisotropy = ANISO;
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.44, 2.22), new THREE.MeshBasicMaterial({ map: tex }));
        sign.position.set(0, SIGN_Y, 0.225); grp.add(sign);
        const lane1 = new THREE.Mesh(laneGeo, new THREE.MeshBasicMaterial({ map: laneTex, color: c, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
        grp.add(lane1); ctx.add(grp);
        return { grp, tex, line: lane1, mark: 1, x: 0, z: 0, sc: 1, pulse: 0, text: "", green: false, fly: -1, fx: 0, fz: 0 };
      });
      const finish = (() => {
        const l = [], RB = [0xe84855, 0xffd166, 0x3dbb63, 0x3a8ee6, 0x9b5de5, 0xff9f1c];
        [-1, 1].forEach((s) => {
          for (let i = 0; i < 11; i++) l.push({ g: P.cyl(0.3, 0.3, 0.7, 10), c: i % 2 ? 0x1d2b4f : 0xffffff, p: [s * 10, 0.35 + i * 0.7, 0] });
          l.push({ g: new THREE.SphereGeometry(0.42, 12, 8), c: 0xffd166, p: [s * 10, 7.9, 0] });
          l.push({ g: P.cone(0.6, 1.6, 3), c: 0xe84855, p: [s * 10.9, 7.4, 0], r: [0, 0, -s * Math.PI / 2], s: [1, 1, 0.25] });
          l.push({ g: P.dome(1), c: SNOW, p: [s * 10, -0.1, 0], s: [1.2, 0.6, 1.2], ao: 0.85 });
        });
        l.push({ g: new THREE.BoxGeometry(19.2, 2.9, 0.2), c: 0xd93a48, p: [0, 6.5, -0.05], ao: 0.85 });
        l.push({ g: new THREE.BoxGeometry(19.6, 0.06, 0.06), c: 0x6b4a32, p: [0, 4.95, 0] });
        for (let i = 0; i < 24; i++) l.push({ g: P.cone(0.32, 0.75, 3), c: RB[i % 6], p: [-9.2 + i * 0.8, 4.55 - Math.sin(i / 23 * Math.PI) * 0.35, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.25] });
        const grp = new THREE.Group(); grp.visible = false;
        grp.add(new THREE.Mesh(bake(THREE, l), gateMat));
        const ftex = E.canvasTex(512, 72, drawFinish); ftex.anisotropy = ANISO;
        const fmat = new THREE.MeshBasicMaterial({ map: ftex }), fgeo = new THREE.PlaneGeometry(18.6, 2.62);
        const sign = new THREE.Mesh(fgeo, fmat); sign.position.set(0, 6.5, 0.07); grp.add(sign);
        const back = new THREE.Mesh(fgeo, fmat); back.position.set(0, 6.5, -0.17); back.rotation.y = Math.PI; grp.add(back);   // seen by the finish camera
        ctx.add(grp);
        return { grp, z: 0, on: false };
      })();

      /* ----- the ride rig (sled / skis / snowboard) + kid ----- */
      const rig = new THREE.Group(); rig.rotation.order = "YXZ"; ctx.add(rig);
      const sledM = new THREE.Mesh(sledParts(THREE, P), vmat); sledM.scale.setScalar(1.20); rig.add(sledM);
      let kitSled = kitOn ? SD.KitGames.mountRide("sled", { lod: 0 }) : null;
      const kitSledObj = (kitSled && kitSled.root && kitSled.root[0]) ? kitSled.root[0] : null;
      if (kitSledObj) {
        kitSledObj.scale.setScalar(1.22);
        kitSledObj.position.set(0, 0.02, 0);
        rig.add(kitSledObj);
      }
      const shadow = E.blobShadow(1); shadow.rotation.x = -Math.PI / 2 - SLOPE; ctx.add(shadow);
      /* the rider's own blob, hidden in ultra (the real sun shadow points the true way); other tiers look the same */
      if (E.ultraHide) {
        if (!sledShadowMat) { sledShadowMat = E.ultraHide(E.blobMat().clone()); sledShadowMat.opacity = 0.4; sledShadowMat.userData = { shared: true }; }
        sledShadowMat.color.copy(E.blobMat().color); shadow.material = sledShadowMat;
      }
      const hidden = [];
      let lean = 0, look = 0, fwd = 0;
      function resetKidPose(k) {
        if (k.body && k.body.rotation) k.body.rotation.set(0, 0, 0);
        if (k.torso && k.torso.rotation) k.torso.rotation.set(0, 0, 0);
        if (k.torso && k.torso.position) k.torso.position.set(0, 0, 0);
        if (k.head && k.head.rotation) k.head.rotation.set(0, 0, 0);
        if (k.legs) for (let i = 0; i < 2; i++) if (k.legs[i] && k.legs[i].rotation) k.legs[i].rotation.set(0, 0, 0);
      }
      function sledPose(k) {
        if (k.legs) for (let i = 0; i < 2; i++) if (k.legs[i] && k.legs[i].rotation) { k.legs[i].rotation.x = -1.5; k.legs[i].rotation.z = (i ? 1 : -1) * 0.1; }
        if ((!k.act || k.act.type === "oops") && k.arms) for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; if (k.arms[i] && k.arms[i].rotation) k.arms[i].rotation.set(-0.92 + fwd * 0.45, 0, -s * 0.16); }
        if (k.body && k.body.rotation) k.body.rotation.set(fwd, 0, lean);
        if (k.head && k.head.rotation) k.head.rotation.set(0.04, look, -lean * 1.4);   // keep the head about level while the body leans
      }
      function skiPose(k) {
        const tuck = boostT > 0 ? 1 : phase === "run" ? 0.45 : 0;
        k.crouch = 0.10 + tuck * 0.24;
        const legA = -0.50 - tuck * 0.24;
        if (k.legs) for (let i = 0; i < 2; i++) if (k.legs[i] && k.legs[i].rotation) { k.legs[i].rotation.x = legA; k.legs[i].rotation.z = (i ? 1 : -1) * 0.03; }
        if ((!k.act || k.act.type === "oops") && k.arms) {
          const pump = phase === "run" && hopY <= 0.15 ? Math.sin(T * 7.5) * 0.14 * (boostT > 0 ? 1.3 : 0.7) : 0;
          const airSpread = hopY > 0.25 ? 0.35 : 0;
          for (let i = 0; i < 2; i++) {
            const s = i ? 1 : -1;
            if (k.arms[i] && k.arms[i].rotation) k.arms[i].rotation.set(-0.82 - tuck * 0.28 + (i ? pump : -pump), 0, s * (0.22 + airSpread));
          }
        }
        const tx = 0.10 + tuck * 0.22, tz = lean * 0.45;
        if (k.torso && k.torso.rotation) k.torso.rotation.set(tx, 0, tz);
        if (k.torso && k.torso.position) k.torso.position.set(Math.sin(tz) * 0.88, 0, -Math.sin(tx) * 0.88);
        if (k.body && k.body.rotation) k.body.rotation.z = lean * 0.6;
        if (k.head && k.head.rotation) k.head.rotation.set(-0.08 - tuck * 0.10, look, -lean * 0.8);
      }
      function boardPose(k) {
        const tuck = boostT > 0 ? 1 : phase === "run" ? 0.4 : 0;
        k.crouch = 0.16 + tuck * 0.2;
        if ((!k.act || k.act.type === "oops") && k.arms) {
          const sway = phase === "run" ? Math.sin(T * 3.5) * 0.08 : 0;
          const airLift = hopY > 0.25 ? 0.28 : 0;
          if (k.arms[0] && k.arms[0].rotation) k.arms[0].rotation.set(-0.14 - tuck * 0.12, 0, -0.82 - sway - airLift - lean * 0.55);
          if (k.arms[1] && k.arms[1].rotation) k.arms[1].rotation.set(-0.08 - tuck * 0.12, 0, 0.82 - sway + airLift - lean * 0.55);
        }
        const tx = 0.07 + tuck * 0.12, tz = lean * 0.42;
        if (k.torso && k.torso.rotation) k.torso.rotation.set(tx, 0, tz);
        if (k.torso && k.torso.position) k.torso.position.set(Math.sin(tz) * 0.88, 0, -Math.sin(tx) * 0.88);
        if (k.head && k.head.rotation) k.head.rotation.set(-0.02, -1.08 + look * 0.7, -lean * 0.5);
      }
      let mounted = true;
      function hideKidShadow() {
        if (kid.shadow && kid.shadow.visible) { kid.shadow.visible = false; if (hidden.indexOf(kid.shadow) < 0) hidden.push(kid.shadow); }
      }
      rig.add(kid.root);
      hideKidShadow();

      /* ----- runner trails: one ribbon mesh (two strips) rewritten in place ----- */
      const TR_N = 64, TR_SEG = 0.5;
      const trX = new Float32Array(TR_N), trZ = new Float32Array(TR_N), trAir = new Uint8Array(TR_N);
      const trGeo = new THREE.BufferGeometry(), trPos = new Float32Array(TR_N * 4 * 3), trCol = new Float32Array(TR_N * 4 * 3), trNor = new Float32Array(TR_N * 4 * 3);
      { const idx = [];
        for (let r = 0; r < 2; r++) for (let i = 0; i < TR_N - 1; i++) { const a = (r * TR_N + i) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }   // wound to face up
        for (let i = 0; i < TR_N * 4; i++) { trNor[i * 3 + 1] = COS; trNor[i * 3 + 2] = Math.sin(SLOPE); }
        trGeo.setIndex(idx); }
      trGeo.setAttribute("position", new THREE.BufferAttribute(trPos, 3));
      trGeo.setAttribute("color", new THREE.BufferAttribute(trCol, 3));
      trGeo.setAttribute("normal", new THREE.BufferAttribute(trNor, 3));
      const trail = new THREE.Mesh(trGeo, E.soft(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { rim: 0 }));
      trail.frustumCulled = false; ctx.add(trail);
      function resetTrail() { for (let i = 0; i < TR_N; i++) { trX[i] = 0; trZ[i] = SZ - 0.6 + i * TR_SEG; trAir[i] = 1; } }
      resetTrail();
      const TRC0 = new THREE.Color(0x7f9fd0), TRC1 = new THREE.Color(0xf3f8fe);
      function stepTrail(dz, x, air, steerAmt) {
        for (let i = 1; i < TR_N; i++) trZ[i] += dz;
        trX[0] = x; trZ[0] = SZ - 0.6; trAir[0] = air ? 1 : 0;
        if (trZ[1] - trZ[0] > TR_SEG) {
          for (let i = TR_N - 1; i > 0; i--) { trX[i] = trX[i - 1]; trZ[i] = trZ[i - 1]; trAir[i] = trAir[i - 1]; }
          trZ[1] = trZ[0] + 0.001;
        }
        const runX = tier.id === "bunny" ? 0.50 : tier.id === "pine" ? 0.19 : 0.08;
        const baseW = tier.id === "peak" ? 0.11 + Math.min(0.08, (steerAmt || 0) * 0.01) : 0.08;
        for (let r = 0; r < 2; r++) {
          const ox = r ? runX : -runX;
          for (let i = 0; i < TR_N; i++) {
            // tapers to nothing with age (no visible end), zero width where the rider was in the air
            const j = ((r * TR_N + i) * 2) * 3, y = h(trZ[i]) + 0.03, age = i / TR_N, k = 0.1 + 0.55 * age, w = trAir[i] ? 0 : baseW * Math.sqrt(1 - age);
            trPos[j] = trX[i] + ox - w; trPos[j + 1] = y; trPos[j + 2] = trZ[i];
            trPos[j + 3] = trX[i] + ox + w; trPos[j + 4] = y; trPos[j + 5] = trZ[i];
            const cr = TRC0.r + (TRC1.r - TRC0.r) * k, cg = TRC0.g + (TRC1.g - TRC0.g) * k, cb = TRC0.b + (TRC1.b - TRC0.b) * k;
            trCol[j] = trCol[j + 3] = cr; trCol[j + 1] = trCol[j + 4] = cg; trCol[j + 2] = trCol[j + 5] = cb;
          }
        }
        trGeo.attributes.position.needsUpdate = true; trGeo.attributes.color.needsUpdate = true;
      }

      /* ----- a striped scarf on the kid's neck (tail flaps with speed); removed on exit. Skipped when the kid already
         wears its own scarf (kid.look.scarf). ----- */
      const SC_SEG = 7, SC_L = 0.95, SC_W = 0.085;
      const scarf = (kid.look && kid.look.scarf && kid.look.scarf !== "none") ? { m: null, on: false } : (() => {
        const ringIdx = new THREE.TorusGeometry(0.25, 0.085, 6, 16);
        const ring = ringIdx.toNonIndexed(); ringIdx.dispose(); ring.rotateX(Math.PI / 2); ring.translate(0, -0.04, 0);
        const rn = ring.attributes.position.count, tn = SC_SEG * 6, n = rn + tn;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
        pos.set(ring.attributes.position.array); nor.set(ring.attributes.normal.array);
        const cA = new THREE.Color(0xff5d73), cB = new THREE.Color(0xfff3d6);
        for (let i = 0; i < rn; i++) { const c = (Math.floor((Math.atan2(pos[i * 3 + 2], pos[i * 3]) + Math.PI) / (Math.PI / 4)) % 2) ? cB : cA; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        for (let s = 0; s < SC_SEG; s++) { const c = s % 2 ? cB : cA; for (let v = 0; v < 6; v++) { const j = (rn + s * 6 + v) * 3; col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b; nor[j + 1] = 0.7; nor[j + 2] = -0.7; } }
        ring.dispose();
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        let mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        if (E.soft) mat = E.soft(mat, { rim: 0.8, fill: 0.25 }) || mat;
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
        const neck = kid.anchors && kid.anchors.neck; if (neck) neck.add(m);
        return { m, g, mat, pos, rn, pts: new Float32Array((SC_SEG + 1) * 6), on: !!neck };
      })();
      function stepScarf(f) {
        if (!scarf.on) return;
        const th = 0.3 + 1.1 * f, c = Math.cos(th), s = Math.sin(th), amp = 0.03 + 0.1 * f, P2 = scarf.pts;
        for (let k = 0; k <= SC_SEG; k++) {
          const t = k / SC_SEG, a = t * SC_L, w = Math.sin(T * (9 + 9 * f) - t * 7) * amp * t, side = Math.sin(T * 6.3 - t * 4) * 0.05 * t * f;
          const x = 0.1 + side, y = -0.06 - c * a + s * w, z = -0.24 - s * a - c * w, j = k * 6;
          P2[j] = x - SC_W; P2[j + 1] = y; P2[j + 2] = z; P2[j + 3] = x + SC_W; P2[j + 4] = y; P2[j + 5] = z;
        }
        const p = scarf.pos;
        for (let k = 0; k < SC_SEG; k++) {
          const a = k * 6, b = (k + 1) * 6, o = (scarf.rn + k * 6) * 3;
          // two triangles: a0 a1 b0, a1 b1 b0
          p[o] = P2[a]; p[o + 1] = P2[a + 1]; p[o + 2] = P2[a + 2];
          p[o + 3] = P2[a + 3]; p[o + 4] = P2[a + 4]; p[o + 5] = P2[a + 5];
          p[o + 6] = P2[b]; p[o + 7] = P2[b + 1]; p[o + 8] = P2[b + 2];
          p[o + 9] = P2[a + 3]; p[o + 10] = P2[a + 4]; p[o + 11] = P2[a + 5];
          p[o + 12] = P2[b + 3]; p[o + 13] = P2[b + 4]; p[o + 14] = P2[b + 5];
          p[o + 15] = P2[b]; p[o + 16] = P2[b + 1]; p[o + 17] = P2[b + 2];
        }
        scarf.g.attributes.position.needsUpdate = true;
      }

      /* ----- speed streaks: camera-space tapered wind lines + 1-call 3D wake ribbons behind the runners ----- */
      const ST_N = 26, ST_W = 0.085;
      const stGeo = new THREE.BufferGeometry(), stPos = new Float32Array(ST_N * 4 * 3);
      { const idx = []; for (let i = 0; i < ST_N; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } stGeo.setIndex(idx); }
      { const uv = new Float32Array(ST_N * 8); for (let i = 0; i < ST_N; i++) uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); stGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }
      stGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3));
      // luminous pure-white core with crisp frost-cyan edge and tapered needle-to-tail falloff
      const stTex = E.canvasTex(16, 64, (g) => {
        const id = g.createImageData(16, 64);
        for (let y = 0; y < 64; y++) for (let x = 0; x < 16; x++) {
          const v01 = y / 63, u = Math.abs(x - 7.5) / 7.5;
          const env = Math.pow(Math.sin(v01 * Math.PI), 0.72) * (1 - 0.35 * v01);
          const core = Math.max(0, 1 - u * u), a = env * core * core, j = (y * 16 + x) * 4;
          id.data[j] = 170 + 85 * core; id.data[j + 1] = 232 + 23 * core; id.data[j + 2] = 255; id.data[j + 3] = 255 * a;
        }
        g.putImageData(id, 0, 0);
      });
      const stMat = new THREE.MeshBasicMaterial({ map: stTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide });
      const streaks = new THREE.Mesh(stGeo, stMat); streaks.frustumCulled = false; streaks.visible = false; streaks.renderOrder = 6; ctx.add(streaks);
      const stD = new Float32Array(ST_N), stX = new Float32Array(ST_N), stY = new Float32Array(ST_N), stA = new Float32Array(ST_N), stL = new Float32Array(ST_N), stW = new Float32Array(ST_N);
      function spawnStreak(i, d) {
        const a = -0.32 * Math.PI + Math.random() * 1.64 * Math.PI, R = U.rand(4.9, 6.8);   // outer perimeter arc so center stays clear
        stA[i] = a; stX[i] = Math.cos(a) * R * 1.55; stY[i] = Math.sin(a) * R; stD[i] = d;
        stL[i] = U.rand(3.2, 5.2); stW[i] = U.rand(0.06, 0.11);
      }
      for (let i = 0; i < ST_N; i++) spawnStreak(i, U.rand(3, 20));
      function stepStreaks(dt, amt) {
        stMat.opacity = Math.min(1, amt * 1.25); streaks.visible = amt > 0.02;
        if (!streaks.visible) return;
        streaks.position.copy(E.camera.position); streaks.quaternion.copy(E.camera.quaternion);
        for (let i = 0; i < ST_N; i++) {
          stD[i] -= v * 2.0 * dt; if (stD[i] < 0.8) spawnStreak(i, U.rand(14, 22));
          const w0 = stW[i] * 0.18, w1 = stW[i] * 1.15;
          const ax = -Math.sin(stA[i]), ay = Math.cos(stA[i]), d0 = -stD[i], d1 = -(stD[i] + stL[i]), j = i * 12;
          stPos[j] = stX[i] - ax * w0; stPos[j + 1] = stY[i] - ay * w0; stPos[j + 2] = d0;
          stPos[j + 3] = stX[i] + ax * w0; stPos[j + 4] = stY[i] + ay * w0; stPos[j + 5] = d0;
          stPos[j + 6] = stX[i] - ax * w1; stPos[j + 7] = stY[i] - ay * w1; stPos[j + 8] = d1;
          stPos[j + 9] = stX[i] + ax * w1; stPos[j + 10] = stY[i] + ay * w1; stPos[j + 11] = d1;
        }
        stGeo.attributes.position.needsUpdate = true;
      }

      /* 3D world-space wake ribbons behind the runners/skis/board (1 draw call) */
      const WK_N = 12, wkGeo = new THREE.BufferGeometry(), wkPos = new Float32Array(WK_N * 4 * 3);
      { const idx = [], uv = new Float32Array(WK_N * 8);
        for (let i = 0; i < WK_N; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); }
        wkGeo.setIndex(idx); wkGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }
      wkGeo.setAttribute("position", new THREE.BufferAttribute(wkPos, 3));
      const wkMat = new THREE.MeshBasicMaterial({ map: stTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const wakeMesh = new THREE.Mesh(wkGeo, wkMat); wakeMesh.frustumCulled = false; wakeMesh.visible = false; wakeMesh.renderOrder = 2; ctx.add(wakeMesh);
      const wk = []; for (let i = 0; i < WK_N; i++) wk.push({ x: 0, y: 0, z: SZ + 10, len: 1.5, w: 0.08, life: 0 });
      let wkAcc = 0, wkIdx = 0;
      function stepWake(dt, amt) {
        if (phase === "run" && amt > 0.04 && !calm()) {
          const fx = E.lite ? 0.55 : 1;
          wkAcc += dt * (12 + amt * 26) * fx;
          const span = tier.id === "bunny" ? 0.62 : tier.id === "pine" ? 0.42 : 0.48;
          while (wkAcc >= 1) {
            wkAcc -= 1;
            let slot = null;
            for (let k = 0; k < WK_N; k++) { const cand = wk[(wkIdx + k) % WK_N]; if (cand.life <= 0) { slot = cand; wkIdx = (wkIdx + k + 1) % WK_N; break; } }
            if (!slot) { slot = wk[wkIdx]; wkIdx = (wkIdx + 1) % WK_N; }
            const side = Math.random() < 0.5 ? -1 : 1;
            slot.x = sx + side * U.rand(0.18, span);
            slot.y = h(SZ) + hopY + U.rand(0.12, 0.72);
            slot.z = SZ + U.rand(0.25, 0.65);
            slot.len = U.rand(1.1, 2.2) * (0.7 + amt * 0.8);
            slot.w = U.rand(0.055, 0.095);
            slot.life = U.rand(0.16, 0.28);
          }
        }
        let any = false;
        for (let i = 0; i < WK_N; i++) {
          const s = wk[i], j = i * 12;
          if (s.life <= 0) { wkPos[j + 1] = wkPos[j + 4] = wkPos[j + 7] = wkPos[j + 10] = -9999; continue; }
          s.life -= dt; s.z += v * 0.92 * dt; s.y += v * 0.92 * K * dt;
          if (s.life <= 0 || s.z > SZ + 4.8) { s.life = 0; wkPos[j + 1] = wkPos[j + 4] = wkPos[j + 7] = wkPos[j + 10] = -9999; continue; }
          any = true;
          const x0 = s.x, y0 = s.y, z0 = s.z, x1 = s.x, y1 = s.y + s.len * K, z1 = s.z + s.len;
          wkPos[j] = x0 - s.w; wkPos[j + 1] = y0; wkPos[j + 2] = z0;
          wkPos[j + 3] = x0 + s.w; wkPos[j + 4] = y0; wkPos[j + 5] = z0;
          wkPos[j + 6] = x1 - s.w * 0.25; wkPos[j + 7] = y1; wkPos[j + 8] = z1;
          wkPos[j + 9] = x1 + s.w * 0.25; wkPos[j + 10] = y1; wkPos[j + 11] = z1;
        }
        wakeMesh.visible = any && amt > 0.02;
        if (wakeMesh.visible) { wkMat.opacity = Math.min(0.85, 0.35 + amt * 0.55); wkGeo.attributes.position.needsUpdate = true; }
      }

      /* ----- screen-edge flash (camera space, one draw call, only while it shows): green-gold on a right gate, a soft
         glow at the edges for the whole boost, gold at the finish ----- */
      const flTex = E.canvasTex(128, 128, (g) => {
        const r = g.createRadialGradient(64, 64, 18, 64, 64, 90);
        r.addColorStop(0, "rgba(255,255,255,0)"); r.addColorStop(0.45, "rgba(255,255,255,.3)"); r.addColorStop(0.8, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,1)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      });
      const flMat = new THREE.MeshBasicMaterial({ map: flTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false });
      const flashM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flMat); flashM.frustumCulled = false; flashM.visible = false; flashM.renderOrder = 7; ctx.add(flashM);
      const flDir = new THREE.Vector3();
      let flashA = 0;
      function flash(hex, a) { flMat.color.setHex(hex); flashA = Math.max(flashA, E.reduceMotion || (ctx.settings && ctx.settings.calmMode) ? a * 0.4 : a); }
      function stepFlash(dt) {
        flashA = Math.max(0, flashA - dt * 1.5);
        const a = Math.max(flashA, boostT > 0 && phase === "run" ? 0.26 * Math.min(1, boostT * 2) : 0);
        flashM.visible = a > 0.01; if (!flashM.visible) return;
        flMat.opacity = Math.min(0.85, a);
        const d = 1.5, sy = Math.tan(E.camera.fov * Math.PI / 360) * d * 1.4;   // oversized: the engine may still ease the camera after this runs, the quad must never show an edge
        E.camera.getWorldDirection(flDir);
        flashM.position.copy(E.camera.position).addScaledVector(flDir, d); flashM.quaternion.copy(E.camera.quaternion);
        flashM.scale.set(sy * E.camera.aspect, sy, 1);
      }

      /* ----- two friends wait at the finish line and cheer (far-LOD kids; hidden, so free, until the last stretch) ----- */
      const friends = [];
      try {
        if (SD.Kid && SD.Kid.randomLook) for (let i = 0; i < 2; i++) {
          const k = new SD.Kid.Kid(SD.Kid.randomLook(), { parent: E.world, lod: 1 }); k.root.visible = false;
          const fr = { k, side: i ? 1 : -1, t: U.rand(0, 1) }; friends.push(fr);
          E.animate(k.root, (dt) => {   // keeps running on the results screen
            if (!k.root.visible) return;
            k.update(dt); fr.t -= dt;
            if (fr.t <= 0 && !k.act) { fr.t = U.rand(0.5, 1.2); k.react(Math.random() < 0.6 ? "cheer" : "clap"); }
          });
        }
      } catch (e) { console.error(e); friends.length = 0; }
      function placeFriend(fr, x, z, face) { fr.k.place(x, z, face); fr.k.root.position.y = h(z); fr.k.root.visible = true; }

      /* ----- input ----- */
      const keys = { l: false, r: false };
      const onKey = (e) => {
        const down = e.type === "keydown", k = e.key;
        if (down && E.paused) { keys.l = keys.r = false; return; }
        if (phase === "intro" && pick) {
          if (!down || e.repeat) return;
          if (k === "ArrowLeft" || k === "ArrowRight") { stepSlope(k === "ArrowLeft" ? -1 : 1); e.preventDefault(); return; }
        }
        if (k === "ArrowUp" || k === "w" || k === "W" || k === "Enter" || k === " ") {
          const onButton = e.target && e.target.closest && e.target.closest("button,a,input,select,textarea");
          if (!down || e.repeat || (onButton && (k === "Enter" || k === " "))) return;     // that key belongs to the button
          if (phase === "intro" && pick) { startRunNow(); e.preventDefault(); }
          else if (phase === "run" && rs === "ask") { if (T >= openT) wantGo(); e.preventDefault(); }
          return;
        }
        if (down && e.repeat) { if (/^(Arrow(Left|Right)|[adAD])$/.test(k)) e.preventDefault(); return; }     // a key held since before the question does not choose
        if (k === "ArrowLeft" || k === "a" || k === "A") { keys.l = down; e.preventDefault(); }
        else if (k === "ArrowRight" || k === "d" || k === "D") { keys.r = down; e.preventDefault(); }
      };
      const onBlur = () => { keys.l = keys.r = false; };
      window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlur);
      let drag = null, touched = false;     // touched = the child has steered on this ride
      ctx.onPointer((e) => {
        if (phase !== "run") return;
        if (e.type !== "move" || drag) touched = true;     // a pointer that only passes over is not steering
        if (e.type === "down") drag = scanning() ? null : { x: e.x, tx0: tx, moved: 0, old: false, at: T };     // one switch: a tap anywhere picks the lit button and never steers
        else if (e.type === "move" && drag) {
          drag.moved = Math.max(drag.moved, Math.abs(e.x - drag.x));
          if (drag.moved < 10 || locked || T < stillT) return;
          tx = U.clamp(drag.tx0 + (e.x - drag.x) * (2 * XMAX) / (0.55 * window.innerWidth), -XMAX, XMAX);
          if (!drag.old && drag.at >= openT && open()) choose(nearestLane(tx), false);
        }
        else if (e.type === "up" && drag) {
          const d = drag, right = e.x >= window.innerWidth / 2; drag = null;
          if (d.moved >= 10) return;
          // the second half of a double tap: the same spot again within a second, and the first tap was an answer or came too soon.
          // The gates have moved under the finger meanwhile, so it may meet another one
          const again = tapped.used && T - tapped.t < 1 * TS && Math.hypot(e.x - tapped.x, e.y - tapped.y) < 40;
          tapped.x = e.x; tapped.y = e.y; tapped.t = T; tapped.used = true;
          if (rs !== "ask" && rs !== "gates") { tx = U.clamp(tx + (right ? 2.6 : -2.6), -XMAX, XMAX); return; }
          if (again || !open() || d.old || d.at < openT || T < stillT) return;      // a finger that was down before the gates could be read has not chosen
          const hit = gateAt(e), said = goReq || rs === "gates";
          if (hit && (hit.sign || !said)) { const go = hit.sign && d.at >= readT; tapped.used = go || said; choose(hit.lane, go); return; }
          if (said) return;                     // after Go only another gate changes the choice
          tapped.used = false;
          let lane = right ? nAns - 1 : 0;      // on the snow: one gate over, to that side. It is marked, and Go says yes to it
          for (let k = 0; k < nAns; k++) { const i = right ? nAns - 1 - k : k; if (right ? gx[i] > tx + 1 : gx[i] < tx - 1) lane = i; }
          choose(lane, false);
        }
      });
      /** The answer gate under a tap: { lane, sign: on the arch or its sign (not on its coloured line on the snow) }, or null. */
      function gateAt(e) {
        const hit = e.hit(gates.filter((G) => G.grp.visible).map((G) => G.grp));
        for (let o = hit && hit.object; o; o = o.parent) { const i = gates.findIndex((G) => G.grp === o); if (i >= 0) return i < nAns ? { lane: i, sign: hit.object !== gates[i].line } : null; }
        return null;
      }

      /* ----- state ----- */
      let T = 0, phase = "intro", introStep = 0, runStartT = 0, finT = 0, ended = false;
      let v = 0, sx = 0, tx = 0, vx = 0, knock = 0, hopY = 0, hopV = 0, sprayAcc = 0, powderAcc = 0;
      let boostT = 0, slowT = 0, fovKick = 0, shake = 0, invT = 0, hillOff = 0, trackOff = 0, driftAcc = 0;
      let boostRibbonT = 0, boostRibbonAcc = 0, sq = 0, sqV = 0, camBank = 0;
      let dist = 0, nextEvt = 10, lastLineX = 99;
      let rowT = 0, roundI = 0, rs = "idle", nextAskT = 5.4, askT = 0, rowZ = 0, q = null, ans = null, rightLane = 0, nAns = 0, lastPassT = 0;
      let choiceSpeech = "", finCut = false, holdT = 0, holdG = null, boostAcc = 0, confAcc = 0;
      let right = 0, streak = 0, bestStreak = 0, tricks = 0, nFlakes = 0;
      const trick = { active: false, t: 0, dur: 1, spin: 0, flip: 0, style: 0 };
      const gx = [0, 0, 0, 0];
      /* The choice: aim = the gate chosen for this question (-1 = none yet), pickT = when it was last chosen or confirmed.
         goReq = the child has said Go; the gates come once the question can have been read (readT). locked = the gates are
         so near that the right one may be lit: no other choice from here. */
      let openT = 0, stillT = 0, decided = null;       // openT: no input counts for a question before this; stillT: no tap counts until then; decided: the question already recorded
      const tapped = { x: 0, y: 0, t: -9, used: false };
      let aim = -1, pickT = 0, goReq = false, readT = 0, locked = false, goShown = false, waitN = 0, waitD = 0, pick = null;
      const open = () => phase === "run" && !locked && ((rs === "ask" && T >= openT) || rs === "gates");
      const calm = () => !!(E.reduceMotion || (ctx.settings && ctx.settings.calmMode));
      let flLeft = FLAKES_A_ROUND[tier.id];     // snowflakes still to be laid out before the next question
      /** May another snowflake be laid out? Never so many in a run that the pickups could pay a third coin. */
      function moreFlakes() { let n = nFlakes; for (let i = 0; i < FL_N; i++) if (fl[i].on) n++; return flLeft > 0 && n < MOST_FLAKES; }
      let tilt = 0, tiltTo = 0, tiltT = 0; const tiltV = new THREE.Vector3();
      const scanning = () => !!(SD.Access && SD.Access.is && SD.Access.is("switchScan"));
      const camP = [0, 0, 0], camL = [0, 0, 0], cam = { a: Math.PI * 0.9, r: 7.2, h: 1.5, c: 0 }, cl = new THREE.Vector3(0, h(SZ) + 1.3, SZ);
      const baseFov = E.camera.fov; let fov = baseFov;
      const baseUpX = E.camera.up.x, baseUpY = E.camera.up.y, baseUpZ = E.camera.up.z;
      const report = (extra) => { if (HOOK) { HOOK.state = { phase, tier: tier.id, round: roundI, right, streak, tricks, flakes: nFlakes, coins: ctx.earned(), T: +T.toFixed(1), extra: extra || "" }; if (extra && HOOK.pauseOn === extra) { HOOK.pauseOn = ""; E.paused = true; } } };
      const chips = () => ctx.chips([{ id: "tier", icon: tier.icon, value: tier.shortName }, { id: "gates", icon: "🚩", value: `${roundI}/${ROUNDS}` }, { id: "flakes", icon: "❄️", value: nFlakes }]);

      function applyTier(id) {
        tier = TIERS[id] || TIERS.bunny;
        CRUISE = tier.cruise; BOOST = tier.boost; SLOW = tier.slow;
        kid.poseHook = null; kid.act = null;
        rig.add(kid.root);
        resetKidPose(kid);
        if (tier.id === "bunny") {
          sledM.visible = !kitSledObj;
          if (kitSledObj) kitSledObj.visible = true;
          if (typeof kid.setRide === "function") try { kid.setRide(null); } catch (e) { console.error(e); }
          kid.place(0, -0.22, 0); kid.root.position.y = -0.06;
          kid.poseHook = sledPose;
        } else {
          sledM.visible = false;
          if (kitSledObj) kitSledObj.visible = false;
          if (typeof kid.setRide === "function") try { kid.setRide(tier.ride); } catch (e) { console.error(e); }
          kid.place(0, 0, 0); kid.root.position.y = 0;
          kid.poseHook = tier.id === "pine" ? skiPose : boardPose;
        }
        hideKidShadow();
        kid.update(0);
        resetTrail();
        chips(); report();
      }
      applyTier(tier.id);
      E.snow.position.set(0, h(SZ) - 6, SZ - 10);

      function startRunNow() {
        if (phase !== "intro") return;
        closePick();
        phase = "run"; runStartT = T; nextAskT = T + Math.max(1.5, ctx.settle() - T);
        say(`GO! ${tier.icon}`, 1100); sfx("jingle"); sfx("whoosh"); report();
      }
      function paintPick() {
        if (!pick) return;
        SLOPES.forEach((id) => { const on = id === tier.id; pick.cards[id].classList.toggle("on", on); pick.cards[id].setAttribute("aria-pressed", String(on)); });
      }
      function pickTier(id) {
        if (phase !== "intro") return;
        const t = TIERS[id];
        if (!owns[id]) { const need = id === "pine" ? "Skis" : "a Snowboard"; say(`🔒 ${t.name} needs ${need}.`, 0, `${t.name} needs ${need}.`); return; }
        if (id !== tier.id) { applyTier(id); keepSlope(pid, id); }
        paintPick(); kid.react("hop");
        say(`${t.icon} ${t.name}. Tap Go!`, 0, `${t.name}. Tap Go!`);
      }
      function stepSlope(d) { const own = SLOPES.filter((id) => owns[id]), i = own.indexOf(tier.id) + d; if (own[i]) { A.sfx.tap(); pickTier(own[i]); } }
      const $actions = document.getElementById("actions");
      /** Three picture cards and Go!. It stays until the child starts: no countdown. */
      function openPick() {
        $actions.classList.add("sl-go");
        if (!document.getElementById("sledPickCss")) { const st = document.createElement("style"); st.id = "sledPickCss"; st.textContent = PICK_CSS; document.head.appendChild(st); }
        const el = document.createElement("div"); el.id = "sledPick"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Pick your slope");
        const cards = {};
        SLOPES.forEach((id) => {
          const t = TIERS[id], c = document.createElement("button"), need = id === "pine" ? "Skis" : id === "peak" ? "Snowboard" : "";
          c.type = "button"; c.className = "sl-card" + (owns[id] ? "" : " locked");
          c.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SIGN[id]}</svg><span class="sl-pic" aria-hidden="true">${t.icon}</span><span class="sl-name">${t.name}</span>${owns[id] ? "" : `<span class="sl-need">🔒 Needs ${need}</span>`}`;
          c.onclick = () => { A.sfx.tap(); pickTier(id); if (scanning()) scanPick(); };
          cards[id] = c; el.appendChild(c);
        });
        const go = document.createElement("button"); go.type = "button"; go.className = "btn green"; go.textContent = "Go! ▶"; go.onclick = () => { A.sfx.tap(); startRunNow(); };
        el.appendChild(go); document.body.appendChild(el);
        pick = { el, cards, go }; paintPick();
      }
      function scanPick() { if (pick && SD.Access.startScan) SD.Access.startScan(SLOPES.filter((id) => owns[id]).map((id) => pick.cards[id]).concat(pick.go)); }
      function closePick() { if (!pick) return; if (scanning()) SD.Access.stopScan(); pick.el.remove(); pick = null; }
      if (!HOOK) openPick();

      function placeAll() {
        for (const c of clusters) placeCluster(c);
        if (kitPines) kitPines.commit();
        rig.position.set(sx, h(SZ), SZ); rig.rotation.set(SLOPE, Math.PI, 0);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95, 1.6, 1);
        stepEdge(0);
      }
      placeAll();
      camP[0] = Math.sin(cam.a) * cam.r; camP[1] = h(SZ) + cam.h; camP[2] = SZ + Math.cos(cam.a) * cam.r; cl.toArray(camL); E.setCamera(camP, camL, true);

      /* ----- spawning ----- */
      function freeObs(kind) { for (const o of obs) if (!o.on && o.kind === kind) return o; return null; }
      function rampsOnCount() { let c = 0; for (const o of obs) if (o.on && o.kind === "ramp") c++; return c; }
      function nearRamp(zPos) { for (const o of obs) if (o.on && o.kind === "ramp" && Math.abs(o.z - zPos) < 20) return true; return false; }
      function spawnObs(kind, x, z) {
        const o = freeObs(kind); if (!o) return null;
        o.z0 = null; o.on = true; o.hit = false; o.wob = 0; o.x = x; o.z = z == null ? SPAWN_Z : z;
        o.s = kind === "tree" ? U.rand(0.75, 1.0) : kind === "ramp" ? (tier.id === "peak" ? 1.12 : 1.0) : 1;
        o.m.visible = o.z > CREST_Z; o.m.scale.setScalar(o.s); o.m.rotation.set(0, 0, 0);
        return o;
      }
      function canPlaceFlake(x, z) {
        for (let i = 0; i < FL_N; i++) {
          const f = fl[i];
          if (f.on && Math.abs(f.x - x) < 2.2 && Math.abs(f.z - z) < 3.6) return false;
        }
        return true;
      }
      function spawnLine(zStart, dyList) {
        let x = U.rand(-7.5, 7.5); if (Math.abs(x - lastLineX) < 2.4) x = -x;
        const x2 = Math.random() < 0.5 ? x : U.clamp(x + U.rand(-5, 5), -7.5, 7.5);
        let n = 0;
        for (let i = 0; i < FL_N && n < 4 && moreFlakes(); i++) if (!fl[i].on) {
          const fx = x + (x2 - x) * n / 3, fz = (zStart == null ? SPAWN_Z : zStart) - n * 3.8;
          if (!canPlaceFlake(fx, fz)) continue;
          const f = fl[i]; f.on = true; f.z0 = null; f.x = fx; f.z = fz; f.dy = dyList ? (dyList[n] || 0) : 0; n++; flLeft--;
        }
        lastLineX = x;
        return x;
      }
      function spawnRamp(zPos, xPos, force) {
        const rz = zPos == null ? SPAWN_Z : zPos;
        if (!force && (rampsOnCount() >= 2 || nearRamp(rz))) return false;
        const rx = xPos == null ? U.rand(-5.8, 5.8) : xPos;
        const r = spawnObs("ramp", rx, rz);
        if (!r) return false;
        r.m.position.set(rx, h(rz), rz);
        // aerial snowflake arc hovering over the jump trajectory
        const dys = [1.45, 2.2, 1.65];
        for (let k = 0, n = 0; k < FL_N && n < 3 && moreFlakes(); k++) if (!fl[k].on) {
          const fx = rx, fz = rz - 4 - n * 4.0;
          if (!canPlaceFlake(fx, fz)) continue;
          fl[k].on = true; fl[k].z0 = null; fl[k].x = fx; fl[k].z = fz; fl[k].dy = dys[n]; n++; flLeft--;
        }
        return true;
      }
      if (HOOK) HOOK.spawnRamp = (z, x) => spawnRamp(z, x, true);
      function spawnSlalom(z) {
        const s0 = Math.random() < 0.5 ? -1 : 1, x1 = s0 * U.rand(3.2, 5.4), x2 = -s0 * U.rand(3.2, 5.4);
        spawnOne("slalom", x1, z);
        spawnOne("slalom", x2, z - 9);
        // bonus snowflake line weaving cleanly between the two slalom gates
        for (let k = 0, n = 0; k < FL_N && n < 2 && moreFlakes(); k++) if (!fl[k].on) {
          const u = n, fx = (1 - u) * (-x1 * 0.5) + u * (-x2 * 0.5), fz = z - n * 9;
          if (!canPlaceFlake(fx, fz)) continue;
          fl[k].on = true; fl[k].z0 = null; fl[k].x = fx; fl[k].z = fz; fl[k].dy = 0; n++; flLeft--;
        }
      }
      /** One tree, rock, flag or bump: the wanted kind, or another when all of those are out on the slope. Three bumps
          are always kept back for the next question's wait. */
      function spawnOne(kind, x, z) {
        let bumps = 0; for (let i = 0; i < obs.length; i++) if (!obs[i].on && obs[i].kind === "bump") bumps++;
        return ((kind !== "bump" || bumps > 3) && spawnObs(kind, x, z)) || spawnObs("tree", x, z) || spawnObs("rock", x, z) || (bumps > 3 ? spawnObs("bump", x, z) : null);
      }
      function spawnEvent(z) {
        const r = Math.random();
        if (rs === "idle" && roundI < ROUNDS && T < nextAskT - 2.2 && rampsOnCount() < 2 && !nearRamp(z) && r < tier.rampChance && spawnRamp(z)) return;
        if (tier.slalomChance > 0 && r < tier.rampChance + tier.slalomChance) {
          spawnSlalom(z);
          return;
        }
        if (r < 0.58 && moreFlakes()) {
          const lx = spawnLine(z); let ox = U.rand(-8, 8);
          if (Math.abs(ox - lx) < 2.5) ox = lx > 0 ? lx - 4.5 : lx + 4.5;
          if (Math.random() < 0.65) spawnOne(tier.id !== "bunny" && Math.random() < 0.45 ? "slalom" : "tree", ox, z);
        }
        else if (r < 0.72 && (r >= 0.58 || r < 0.36)) spawnOne("bump", U.rand(-5, 5), z);
        else {
          const x1 = U.rand(-8, 8); spawnOne(Math.random() < 0.72 ? "tree" : "rock", x1, z);
          if (Math.random() < tier.doubleObs) { let x2 = U.rand(-8, 8); if (Math.abs(x2 - x1) < 4) x2 = x1 > 0 ? x1 - 6 : x1 + 6; spawnObs("tree", U.clamp(x2, -8, 8), z); }
        }
      }
      for (let z = SZ - 34; z > SPAWN_Z; z -= U.rand(9, 13)) spawnEvent(z);     // the slope is laid out before the ride starts

      /** While the question waits: something small now and then, out of the snow in front of the gates. One short row
          of flakes, then soft bumps, beside the sled: a child who reads and does not steer is left alone. */
      function spawnWait() {
        const z = rowZ + 4, k = waitN++;
        if (k === 0) {
          const x = U.clamp(sx + (Math.random() < 0.5 ? -1 : 1) * U.rand(2.2, 5), -7.5, 7.5);
          for (let i = 0, n = 0; i < FL_N && n < 3 && moreFlakes(); i++) if (!fl[i].on) { const f = fl[i]; flLeft--; f.on = true; f.x = x; f.z = z - n * 2.4; f.z0 = f.z; f.dy = 0; n++; }
          return;
        }
        let x = U.rand(-8, 8); if (Math.abs(x - sx) < 3.6) x = sx > 0 ? sx - U.rand(3.6, 6) : sx + U.rand(3.6, 6);
        const o = spawnObs("bump", x, z); if (o) o.z0 = z;
      }
      function quiet() {
        if (finish.on || phase !== "run") return true;
        if (rs === "ask" || rs === "card") return true;          // the far side of the crest waits with the gates (see "hold" in the loop)
        if (rs === "gates") return false;
        return roundI >= ROUNDS;
      }

      /* ----- gate rounds -----
         ask: the question shows and the gates rise at once on the crest HOLD ahead, readable from the start. While the
         question is up they wait there (with everything beyond them) until the child says Go, then come at the sled at
         boost speed (1 to 2 s). There is no time limit. HOLD_T is only the test autopilot's thinking time. */
      const HOLD_T = (LEAD + 4.5) * a11yT;
      function ask() {
        const nq = ctx.nextQuestion();
        if (nq.card) { askOnCard(nq.q); return; }
        q = nq; ans = q.answers.slice();
        if (ans.length > 4) { const c = ans.find((a) => a.correct) || ans[0]; ans = U.shuffle(U.shuffle(ans.filter((a) => a !== c)).slice(0, 3).concat([c])); }
        nAns = ans.length; rightLane = Math.max(0, ans.findIndex((a) => a.correct));
        askT = T; rs = "ask"; rowZ = SZ - (window.innerHeight < 430 ? HOLD_NEAR : HOLD); rowT = T;
        flLeft = FLAKES_A_ROUND[tier.id]; goReq = goShown = locked = false; aim = -1; waitN = 0; keys.l = keys.r = false; if (drag) drag.old = true; waitD = dist + 4;
        openT = T + SETTLE * TS;
        readT = T + Math.max(SETTLE, (ctx.Q.minReadMs ? ctx.Q.minReadMs(q) / 1000 : 0), ctx.Q.rushWait ? ctx.Q.rushWait() : 0) * TS;     // after hasty wrong answers the gates wait a moment longer
        const spread = nAns >= 4 ? 6.55 : nAns === 3 ? 8.6 : 10.4, sc = nAns >= 4 ? 1.06 : nAns === 3 ? 1.28 : 1.48;   // bold and readable with open snow between lanes, clear below #banner
        for (let i = 0; i < 4; i++) {
          const G = gates[i];
          if (i >= nAns) { G.grp.visible = false; continue; }
          G.x = gx[i] = (i - (nAns - 1) / 2) * spread; G.z = rowZ; G.sc = sc; G.pulse = 0; G.mark = 1; G.line.material.color.setHex(LANE_COL[i]); G.line.material.opacity = 0.8; G.green = false; G.fly = -1; G.text = String(ans[i].text);
          drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, 0); G.tex.needsUpdate = true;
          G.grp.visible = true; G.grp.scale.setScalar(0.01); G.grp.position.set(G.x, h(rowZ) - 3, rowZ);
        }
        // nothing may wait right behind the gate line or block answer gates
        for (const o of obs) if (o.on && o.z > rowZ - (o.kind === "ramp" ? 15 : 8) && o.z < rowZ + 5) o.z = rowZ - (o.kind === "ramp" ? 16 : 8) - Math.random() * 4;
        for (const f of fl) if (f.on && f.z > rowZ - 8 && f.z < rowZ + 4) f.z = rowZ - 8 - Math.random() * 4;
        if (SD.Whiteboard) SD.Whiteboard.setPick(q, ans, (i) => choose(i, true, true));      // picked on the Board = a tap on that gate
        say(q.title, 0, q.speak || q.title);
        const st = ctx.settings || {}, names = [];
        for (let i = 0; i < nAns; i++) names.push(`${LANE_NAME[i]}: ${gates[i].text}`);
        choiceSpeech = st.readChoices === false || q.speakChoices === false ? "" : names.join(". ");     // read out when the question has been
        sfx("whoosh");
        report("ask");
      }
      /** No allowed skill has short answers for the gates: ask on the card (the ride pauses), then ride the result. */
      async function askOnCard(cq) {
        rs = "card"; nAns = 0; askT = T;
        for (const G of gates) G.grp.visible = false;
        const ok = await ctx.askCard(cq);
        roundI++; rs = "after"; lastPassT = T; nextAskT = T + Math.max(3.5 * a11yT, roundGap - HOLD_T);
        if (ok) rideRight("");
        else { rideWrong(); say("Not quite. Keep riding!", 1900 * a11yT, true); }
        chips(); report(ok ? "right" : "wrong");
      }
      const refreshGates = () => {
        if (!ctx.alive) return;
        for (let i = 0; i < gates.length; i++) {
          const G = gates[i];
          if (G.grp.visible) { paintGate(i); }
        }
      };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshGates);
      const unsubAccess = SD.Access && SD.Access.onChange ? SD.Access.onChange(refreshGates) : null;
      const nearestLane = (x) => { let b = 0; for (let i = 1; i < nAns; i++) if (Math.abs(x - gx[i]) < Math.abs(x - gx[b])) b = i; return b; };
      function paintGate(i) { const G = gates[i]; drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, G.green ? 1 : i === aim ? 2 : 0); G.tex.needsUpdate = true; }
      /** The child chooses gate i, by tap, steering, switch or on the Board. go = and that is the answer: come. */
      /** sure = from the Board or a switch button: made on purpose, so it is never dropped, and a tap that follows at once is not another choice. */
      function choose(i, go, sure) {
        if (!(open() || (sure && phase === "run" && rs === "ask")) || !(i >= 0 && i < nAns)) return;
        touched = true;
        if (i !== aim) {
          const was = aim; aim = i; pickT = T; gates[i].pulse = 1;
          if (was >= 0) paintGate(was);
          paintGate(i);
          for (let k = 0; k < nAns; k++) { gates[k].line.material.color.setHex(k === i ? 0xffcf4a : LANE_COL[k]); gates[k].line.material.opacity = k === i ? 1 : 0.35; }
          if (was < 0 && goShown && !go) showGo();
        }
        if (sure) stillT = T + 0.6 * TS;
        if (go) wantGo();
      }
      /** Go: only with a chosen gate. Without one the gates wave and go on waiting, wherever the sled stands. */
      function wantGo() {
        if (phase !== "run" || rs !== "ask" || goReq) return;
        if (aim < 0) { for (let i = 0; i < nAns; i++) gates[i].pulse = 1; sfx("pop"); return; }
        goReq = true; pickT = T; hideGo();
      }
      function hideGo() { if (scanning() && SD.Access.stopScan) SD.Access.stopScan(); ctx.actions([]); }
      /** "Pick a gate" until one is chosen, then Go!. For switch scanning one button for each gate instead, since one switch cannot steer. */
      function showGo() {
        goShown = true;
        if (scanning()) ctx.actions(ans.map((a, i) => ({ label: `${LANE_NAME[i]}: ${gates[i].text}`, kind: "white", onClick: () => choose(i, true, true) })));
        else ctx.actions([aim < 0 ? { label: "Pick a gate 👆", kind: "white", onClick: wantGo } : { label: "Go! ▶", kind: "green", onClick: wantGo }]);
      }
      function showGates() {     // here they come
        rs = "gates"; goReq = false; choiceSpeech = "";
        if (!calm()) { boostT = Math.max(boostT, 1.6); fovKick = Math.max(fovKick, 0.5); boostRibbonT = Math.max(boostRibbonT, 0.45); }
        if (aim >= 0 && aim < nAns && gates[aim]) gateRibbonBurst(gates[aim].x, h(rowZ), rowZ, aim, gates[aim].sc);
        sfx("whoosh"); hideGo(); report("gates");
      }
      function setGreen(G, i) { if (G.green) return; G.green = true; G.line.material.color.setHex(0x3ee676); G.line.material.opacity = 0.95; drawGate(G.tex.sdCanvas.getContext("2d"), G.text, i, 1); G.tex.needsUpdate = true; G.pulse = 1; }
      let laterT = -1, laterText = "";
      /** Right answer (already paid when it was recorded): a boost. label = the answer to show ("" after the card, which showed it already). */
      function rideRight(label) {
        streak++; if (streak > bestStreak) bestStreak = streak;
        right++;
        sfx("right"); sfx("boost", "whoosh"); sfx("sparkle", null);
        if (streak >= 2) sfx("combo", null, streak);
        const isCalm = calm();
        boostT = 2.4; boostRibbonT = isCalm ? 0 : 0.95; fovKick = isCalm ? 0 : 1; slowT = 0; shake = Math.max(shake, isCalm ? 0 : 0.22);
        sparkBurst(sx, h(SZ) + 0.35, SZ + 0.85, E.lite ? 14 : 24, 4.2);
        ringBurst(sx, h(SZ) + 0.35, SZ + 0.85, E.lite ? 12 : 22, 1.9, 4.5);
        flash(0x8dff8a, 0.8);
        const streakTag = streak >= 2 ? `  🔥 x${streak}` : "";
        const ansLabel = label && /[a-zA-Z]/.test(label) ? '"' + label + '"' : label;
        say(`Nice! ✓${ansLabel ? " " + ansLabel : ""}${streakTag}${ctx.gain() ? "  ⭐ " + ctx.money(ctx.gain()) : ""}`, 1900, `Nice! ${label}`.trim());
        kid.react("cheer");
        if (roundI < ROUNDS && Math.random() < (tier.id === "peak" ? 0.85 : tier.id === "pine" ? 0.55 : 0.45)) {
          spawnRamp(-58, U.rand(-5, 5));
        }
      }
      /** Wrong answer: the sled slows with a snow-puff bump. */
      function rideWrong() {
        streak = 0;
        sfx("wrong"); sfx("splat");
        slowT = 1.7; v *= 0.7; boostT = 0; boostRibbonT = 0; shake = calm() ? 0 : 0.6;
        hopV = Math.max(hopV, 4.2);                                  // a snow-puff bump
        puffBurst(sx, h(SZ) + 0.6, SZ - 1, E.lite ? 16 : 30, 3.4); puffBurst(sx, h(SZ) + 0.3, SZ + 0.5, E.lite ? 8 : 14, 2.2);
        kid.react("oops");
      }
      function judge() {
        if (!q || decided === q) return;      // one record for each question, whatever happens
        decided = q;
        const ok = aim === rightLane, rightText = gates[rightLane].text;      // the chosen gate: the row waited until the sled was in front of it
        const ms = Math.round((pickT - askT) * 1000 / TS) + (SD.Whiteboard ? SD.Whiteboard.spent() : 0);
        // a right answer always pays; a ride nobody has steered yet earns nothing on top (no finish bonus, no pickups)
        const noInput = !touched;
        q.picked = gates[aim] && gates[aim].text;
        try { ctx.Q.record(q, ok, ms, { noInput }); } catch (e) { console.error(e); }
        roundI++; rs = "after"; lastPassT = T; nextAskT = Math.max(askT + roundGap, T + 3.5 * a11yT);
        const G = gates[rightLane];
        setGreen(G, rightLane); G.pulse = 1;
        choiceSpeech = ""; aim = -1; locked = false;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        if (ok) {
          sparkBurst(G.x, h(rowZ) + SIGN_Y * G.sc, rowZ, E.lite ? 18 : 34, 6.2);
          gateRibbonBurst(G.x, h(rowZ), rowZ, rightLane, G.sc);
          rideRight(rightText);
        } else {
          rideWrong();
          // the right gate pops out in front of the kid, green with a tick, so the right answer is seen
          G.fly = 0; G.fx = G.x; G.fz = rowZ;
          holdT = 1.6 * a11yT; holdG = G;                                      // the camera holds on the green right gate
          nextAskT = Math.max(nextAskT, T + 5 * a11yT);
          // teach: the skill's explain (HTML, decoded to text) shown and read aloud; no explain = name the answer
          const ex = q.explain ? plain(q.explain) : "", exSay = q.explainSay ? plain(q.explainSay) : ex;
          if (ex) say(`Not quite. ${ex}`, Math.min(12000, (3200 + ex.length * 45) * a11yT), `Not quite. ${exSay}`);
          else { say("Not quite.", 1300 * a11yT, "Not quite."); laterT = T + 1.2 * TS * a11yT; laterText = rightText; }
        }
        chips(); report(ok ? "right" : "wrong");
      }

      /** Skill explains are HTML (e.g. "567 &gt; 562"): decode to plain text (the banner shows text, not HTML). */
      const plain = (x) => { const d = document.createElement("div"); d.innerHTML = String(x == null ? "" : x); return d.textContent.replace(/\s+/g, " ").trim(); };

      function bump(o) {
        o.hit = true;
        if (o.kind === "ramp") {
          const isCalm = calm();
          invT = 0.55;
          hopV = tier.jumpV + v * 0.14;
          boostT = Math.max(boostT, tier.id === "peak" ? 1.65 : 1.1);
          fovKick = isCalm ? 0 : Math.max(fovKick, 0.85);
          if (!isCalm) { sq = Math.max(sq, 0.22); sqV = 1.1; }
          trick.active = true; trick.t = 0; trick.dur = Math.max(0.65, (2 * hopV / 22) * 0.88);
          trick.style = (trick.style + 1) % 2;
          if (isCalm) { trick.spin = 0; trick.flip = -0.35; }
          else if (tier.id === "bunny") { trick.spin = (Math.random() < 0.5 ? 1 : -1) * Math.PI * 2; trick.flip = 0; }
          else { trick.spin = trick.style ? (Math.random() < 0.5 ? 1 : -1) * Math.PI * 2 : 0; trick.flip = trick.style ? 0 : -Math.PI * 2; }
          sfx("jump", "whoosh");
          puffBurst(sx, h(SZ) + 0.5, SZ, E.lite ? 7 : 12, 2.4);
          sparkBurst(sx, h(SZ) + 0.35, SZ + 0.85, E.lite ? 10 : 18, 4.4);
          kid.react("cheer");
          return;
        }
        invT = 0.7;
        if (o.kind === "bump") { hopV = 5.5 + v * 0.12; if (!calm()) { sq = Math.max(sq, 0.12); sqV = 0.5; } sfx("whoosh"); return; }
        const soft = o.kind === "slalom";
        v = Math.max(7, v * (soft ? 0.72 : 0.55));
        knock = (sx >= o.x ? 1 : -1) * (soft ? 6.5 : 9);
        shake = calm() ? 0 : (soft ? 0.45 : 0.7);
        if (o.kind === "tree" || soft) { o.wob = 1; puffBurst(o.x, h(o.z) + (soft ? 1.6 : 2.6 * o.s), o.z, E.lite ? 9 : 16, 2); }
        puffBurst(sx, h(SZ) + 0.5, SZ - 0.8, E.lite ? 7 : 12, 2.4);
        sfx("crunch"); sfx("splat", "pop");
        if (!kid.act) kid.react("oops");
      }

      function end() {
        if (ended) return; ended = true;
        // results framing: the card covers the right, the kid cheers on the left. The arch (its post would be cut by
        // the frame edge) goes away; the sled waits small, behind the kid and toward the middle of the course.
        finish.grp.visible = false;
        shadow.visible = tier.id === "bunny";
        if (!mounted) {
          // Staged in the results camera's frame (Games.celebrate looks at the kid from the current camera's side, the
          // kid left of the card): both friends go to the kid's screen-left, staggered back, so nobody stands behind
          // the kid or peeks out from behind the card. (a = to screen-left, b = away from the camera.)
          const kp = kid.root.position, cp = E.camera.position;
          let dx = cp.x - kp.x, dz = cp.z - kp.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
          const at = (a, b) => [kp.x - dz * a - dx * b, kp.z + dx * a - dz * b];
          const sp = at(2.6, 6.5), bz = sp[1];
          rig.position.set(sp[0], h(bz), bz); rig.rotation.set(SLOPE, Math.PI + 0.3, 0);
          shadow.position.set(rig.position.x, h(bz) + 0.04, bz); shadow.scale.set(0.95, 1.6, 1);
          friends.forEach((fr, i) => { const p = i ? at(3.5, 3.6) : at(1.85, 1.7); placeFriend(fr, p[0], p[1], Math.atan2(cp.x - p[0], cp.z - p[1])); });
        }
        const lines = [
          `${tier.icon} Slope: ${tier.name}`,
          `Right gates: ${right} of ${ROUNDS}`
        ];
        if (bestStreak >= 2) lines.push(`Best streak: ${bestStreak} in a row`);
        if (tricks > 0) lines.push(`Jump tricks: ${tricks}`);
        lines.push(`Snowflakes caught: ${nFlakes}`);
        ctx.finish({
          title: right >= 4 ? `Super ${tier.id === "bunny" ? "sledding" : tier.id === "pine" ? "skiing" : "snowboarding"}!` : right >= 2 ? "What a ride!" : "Nice ride!",
          lines,
          variant: tier.id, right, total: ROUNDS, score: right * 10 + nFlakes + tricks * 5
        });
      }

      /* ----- the loop ----- */
      ctx.every((dt0) => {
        if (dt0 <= 0) { if (A.rideAudio) A.rideAudio(null, 0); if (A.ambient) A.ambient(null, 0); return; }
        const dt = dt0 * TS; T += dt;

        // intro: the picker waits for the child; the test autopilot counts itself in
        if (phase === "intro") {
          if (!HOOK) {
            if (introStep === 0 && T > 0.2) { introStep = 1; say("Tap Go! Steer with ← →", window.innerHeight < 430 ? 4000 : 0, "Tap Go when you are ready! Steer left and right, or tap a gate."); kid.react("wave"); }
            if (scanning() && !SD.Access.isScanning()) scanPick();
          } else {
            if (introStep === 0 && T > 0.2) { introStep = 1; say("Drag or use ← → to steer!", 1700, "Drag left and right to steer!"); kid.react("wave"); }
            else if (introStep === 1 && T > 1.9) { introStep = 2; say("Ready…", 900); sfx("tick"); }
            else if (introStep === 2 && T > 2.9) { introStep = 3; say("Set…", 900); sfx("tick"); }
            else if (introStep === 3 && T > 3.9) { introStep = 4; startRunNow(); }
          }
        }

        // speed
        boostT -= dt; boostRibbonT = Math.max(0, boostRibbonT - dt); slowT -= dt; invT -= dt;
        let vt = phase === "run" ? (boostT > 0 ? BOOST : slowT > 0 ? SLOW : CRUISE) : 0;
        if (phase === "finish") vt = Math.max(0, SZ + 6 - finish.z) * 1.6;   // glide to a stop with the arch just behind the kid
        v += (vt - v) * Math.min(1, dt * (phase === "finish" ? 3 : vt > v ? 1.6 : 2.5));
        if (v < 0.01) v = 0;
        const dz = v * dt; dist += dz;
        if (phase === "run") {
          const sp01 = U.clamp(v / BOOST, 0, 1);
          if (tier.id !== "bunny" && A.rideAudio) A.rideAudio(tier.ride, hopY > 0.2 ? 0.06 : sp01);
          else if (A.rideAudio) A.rideAudio(null, 0);
          if (A.ambient) A.ambient("wind", sp01 * 0.36);
        } else {
          if (A.rideAudio) A.rideAudio(null, 0);
          if (A.ambient) A.ambient(null, 0);
        }

        // steering
        if (phase === "run") {
          if (rs === "ask" && T < openT) keys.l = keys.r = false;
          const kd = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
          if (kd && !locked) { tx = U.clamp(tx + kd * 12 * dt, -XMAX, XMAX); touched = true; choose(nearestLane(tx), false); }
          if (HOOK && HOOK.steer && open() && (rs === "gates" || T > askT + (HOOK.think != null ? HOOK.think * TS : HOLD_T - 1))) {
            HOOK.go = rs === "ask"; const i = HOOK.steer === "wrong" ? (rightLane + 1) % nAns : rightLane;
            if (i !== aim || (rs === "ask" && !goReq)) choose(i, true);
          }
          if (aim >= 0 && (goReq || rs === "gates") && (locked || (!kd && !(drag && drag.moved >= 10)))) tx = gx[aim];     // the way into the chosen gate
        }
        const want = U.clamp((tx - sx) * 7, -12, 12);
        vx += (want - vx) * Math.min(1, dt * 10);
        sx += (vx + knock) * dt; knock *= Math.exp(-dt * 5);
        if (sx > XMAX) { sx = XMAX; knock = Math.min(knock, 0); } else if (sx < -XMAX) { sx = -XMAX; knock = Math.max(knock, 0); }
        if (hopV !== 0 || hopY > 0) {
          hopV -= 22 * dt; hopY += hopV * dt;
          if (hopY <= 0) {
            const impact = Math.abs(hopV), imp01 = U.clamp((impact - 2.0) / 14.0, 0.18, 1.0);
            const fx = E.lite ? 0.55 : 1, isCalm = calm();
            const runOff = tier.id === "bunny" ? 0.52 : tier.id === "pine" ? 0.22 : 0.16;
            hopY = 0;
            if (!isCalm && (trick.active || impact > 1.8)) {
              sq = Math.min(sq, -(0.14 + 0.14 * imp01));
              sqV = -(1.5 + 1.2 * imp01);
            }
            if (trick.active) {
              trick.active = false; trick.t = 0; tricks++;
              sfx("land", "crunch");
              sparkBurst(sx, h(SZ) + 0.35, SZ + 0.85, Math.round(20 * fx), 4.4);
              puffBurst(sx - runOff, h(SZ) + 0.22, SZ + 0.28, Math.max(4, Math.round((8 + 6 * imp01) * fx)), 2.5 + imp01 * 1.1);
              puffBurst(sx + runOff, h(SZ) + 0.22, SZ + 0.28, Math.max(4, Math.round((8 + 6 * imp01) * fx)), 2.5 + imp01 * 1.1);
              const nArc = Math.max(6, Math.round((10 + 6 * imp01) * fx));
              for (let i = 0; i < nArc; i++) { const sd = i % 2 ? 1 : -1; emit(spray, sx + sd * runOff, h(SZ) + 0.18, SZ + 0.35, sd * U.rand(1.8, 4.4 + imp01 * 1.4), U.rand(2.4, 4.8 + imp01), U.rand(0.6, 2.6), U.rand(0.36, 0.62)); }
              if (!isCalm) {
                for (let i = 0; i < Math.max(2, Math.round(6 * fx)); i++) { const sd = i % 2 ? 1 : -1; emit(mist, sx + sd * (runOff + 0.15), h(SZ) + 0.2, SZ + 0.3, sd * U.rand(1.4, 3.6), U.rand(1.2, 2.6), U.rand(0.4, 1.8), U.rand(0.45, 0.78), 0.9, 0.96, 1.0); }
                shake = Math.max(shake, 0.32 * imp01 + 0.08);
              }
              if (rs === "idle" || rs === "after") say(tier.id === "peak" ? "Big Air Trick! 🏂" : "Awesome Jump! ✨", 1500);
              chips();
            } else if (impact > 2.2) {
              const pN = Math.max(3, Math.round((6 + 4 * imp01) * fx));
              puffBurst(sx - runOff, h(SZ) + 0.18, SZ + 0.35, pN, 2.2 + imp01 * 0.7);
              puffBurst(sx + runOff, h(SZ) + 0.18, SZ + 0.35, pN, 2.2 + imp01 * 0.7);
              const nArc = Math.max(5, Math.round((8 + 6 * imp01) * fx));
              for (let i = 0; i < nArc; i++) { const sd = i % 2 ? 1 : -1; emit(spray, sx + sd * runOff, h(SZ) + 0.15, SZ + 0.4, sd * U.rand(1.4, 3.6 + imp01), U.rand(2.0, 4.2 + imp01 * 0.8), U.rand(0.5, 2.5), U.rand(0.32, 0.56)); }
              if (!isCalm) shake = Math.max(shake, 0.22 * imp01 + 0.06);
              sfx("land", "crunch");
            }
            hopV = 0;
          }
        }

        // hill texture scroll
        hillOff = (hillOff + dz / (COS * TILE)) % 1; hillTex.offset.y = hillOff; trackOff = (trackOff + dz / (COS * TRK_W)) % 1; trackTex.offset.y = trackOff; E.snowScroll.value.y -= dz;

        // while the question is up, the gates and everything beyond them wait on the crest; and just ahead they wait again
        // until the sled is in front of the chosen gate, so that no other gate is ridden through on the way there
        const hold = rs === "ask" || (rs === "gates" && rowZ >= SZ - 12 && rowZ < SZ - 1 && Math.abs(gx[aim] - sx) >= 1.5);
        // spawning by distance
        while (dist >= nextEvt) { nextEvt += U.rand(9, 13); if (!quiet()) spawnEvent(SPAWN_Z); }
        if (rs === "ask" && phase === "run" && dist >= waitD) { waitD = dist + U.rand(18, 23); spawnWait(); }

        // scenery
        stepEdge(dz);
        for (let i = 0; i < clusters.length; i++) {
          const c = clusters[i]; c.z += dz;
          if (c.z > CL_KILL) {
            c.z -= CL_SPAN; c.x = c.side * U.rand(CL_X0, CL_X1); c.sc = U.rand(0.85, 1.3);
            if (!kitPines) { setPatch(c.m, clusterTpl[U.randi(0, 2)]); c.m.scale.setScalar(c.sc); }
          }
          placeCluster(c);
        }
        for (let i = 0; i < obs.length; i++) {
          const o = obs[i];
          if (!o.on) {
            if (kitPines && o.kitSlot >= 0) kitPines.setHidden(o.kitSlot);
            continue;
          }
          const pz = o.z; o.z += (hold && o.z < rowZ - 1) ? 0 : dz;
          if (o.z > KILL_Z) {
            o.on = false; o.m.visible = false;
            if (kitPines && o.kitSlot >= 0) kitPines.setHidden(o.kitSlot);
            continue;
          }
          const r = o.kind === "ramp" ? 2.1 * o.s : o.kind === "bump" ? 2.0 : o.kind === "slalom" ? 0.95 : 0.55 + 0.9 * o.s;
          const z0 = o.kind === "ramp" ? SZ - 1.3 : SZ - 0.9, z1 = o.kind === "ramp" ? SZ + 1.1 : SZ + 0.9;
          const maxHop = o.kind === "ramp" ? 0.9 : 0.6;
          if (!o.hit && invT <= 0 && hopY < maxHop && o.z >= z0 && pz <= z1 && Math.abs(sx - o.x) < r) bump(o);
          const behind = o.z - SZ - 1.5;   // once past the sled, sink into the snow so nothing passes through the camera
          const rise = o.z0 == null ? 0 : Math.max(0, 1 - (o.z - o.z0) / 6);     // what comes while the question waits rises out of the snow
          const oy = h(o.z) - (behind > 0 ? behind * behind * 0.12 : 0) - rise * 0.9;
          const vis = o.z > CREST_Z;
          if (o.wob > 0) { o.wob = Math.max(0, o.wob - dt * 0.9); o.m.rotation.z = Math.sin(T * 17) * 0.22 * o.wob; o.m.rotation.x = Math.cos(T * 13) * 0.08 * o.wob; }
          if (kitPines && o.kitSlot >= 0) {
            if (vis) kitPines.setInstance(o.kitSlot, o.x, oy, o.z, o.ry, o.s, o.s, o.s, o.m.rotation.x, o.m.rotation.z);
            else kitPines.setHidden(o.kitSlot);
          } else {
            o.m.position.set(o.x, oy, o.z);
            o.m.visible = vis;
          }
        }
        if (kitPines) kitPines.commit();
        // 3D crystalline snowflake pickups + soft ground drop shadows
        for (let i = 0; i < FL_N; i++) {
          const f = fl[i];
          if (!f.on) {
            flakeD.position.set(0, -9999, 0); flakeD.rotation.set(0, 0, 0); flakeD.scale.setScalar(0); flakeD.updateMatrix();
            flakeMesh.setMatrixAt(i, flakeD.matrix); flakeShMesh.setMatrixAt(i, flakeD.matrix);
            continue;
          }
          const pz = f.z; f.z += (hold && f.z < rowZ - 1) ? 0 : dz;
          if (f.z > SZ + 3.0 || f.z > KILL_Z) {
            f.on = false;
            flakeD.position.set(0, -9999, 0); flakeD.scale.setScalar(0); flakeD.updateMatrix();
            flakeMesh.setMatrixAt(i, flakeD.matrix); flakeShMesh.setMatrixAt(i, flakeD.matrix);
            continue;
          }
          const gy = h(f.z), y = gy + 1.55 + (f.dy || 0) + Math.sin(T * 3 + i) * 0.16;
          if (f.z >= SZ - 1 && pz <= SZ + 1 && Math.abs(sx - f.x) < 1.35 && Math.abs(hopY - (f.dy || 0)) < 2.2) {
            f.on = false; nFlakes++; ctx.pickup("flake");
            flakeD.position.set(0, -9999, 0); flakeD.scale.setScalar(0); flakeD.updateMatrix();
            flakeMesh.setMatrixAt(i, flakeD.matrix); flakeShMesh.setMatrixAt(i, flakeD.matrix);
            sparkBurst(f.x, y, f.z, 7, 3);
            if (nFlakes % 5 === 0) sfx("jingle"); else sfx("pop");
            chips(); continue;
          }
          const camFade = f.z0 != null && f.z < f.z0 + 5 ? Math.max(0.01, (f.z - f.z0) / 5) : f.z > SZ + 1.4 ? Math.max(0.01, 1 - (f.z - (SZ + 1.4)) / 1.6) : 1;
          flakeD.position.set(f.x, y, f.z);
          flakeD.rotation.set(0.18 * Math.sin(T * 2.0 + i), T * 2.2 + i * 0.7, 0);
          flakeD.scale.setScalar(1.22 * camFade);
          flakeD.updateMatrix();
          flakeMesh.setMatrixAt(i, flakeD.matrix);
          flakeD.position.set(f.x, gy + 0.04, f.z);
          flakeD.rotation.set(0, 0, 0);
          flakeD.scale.setScalar((1.0 / (1 + (f.dy || 0) * 0.22)) * camFade);
          flakeD.updateMatrix();
          flakeShMesh.setMatrixAt(i, flakeD.matrix);
        }
        flakeMesh.instanceMatrix.needsUpdate = true;
        flakeShMesh.instanceMatrix.needsUpdate = true;

        // gate rounds
        if (phase === "run") {
          if (rs === "idle" && roundI < ROUNDS && T >= nextAskT) ask();
          else if (rs === "ask") {
            if (!goReq && !HOOK && T >= readT && (!goShown || (scanning() && !SD.Access.isScanning()))) { showGo(); if (scanning() && SD.Access.startScan) SD.Access.startScan(document.querySelectorAll("#actions button")); }
            if (goReq && T >= readT) showGates();
          }
          else if (rs === "idle" && roundI >= ROUNDS && !finish.on && T >= lastPassT + 1.5) { finish.on = true; finish.z = GATE_Z; finish.grp.visible = true; say("Last stretch! Ride to the finish!", 2200); report("finishline"); }
        }
        if (rs === "ask" || rs === "gates" || rs === "after") {
          if (rs !== "ask") {
            const prev = rowZ; if (!hold) rowZ += dz;
            if (rs === "gates" && !locked && rowZ > SZ - 10) { locked = true; if (SD.Whiteboard) SD.Whiteboard.setPick(q, null, null, { back: "Back to the sled", note: "You chose your gate. Here it comes!" }); }
            if (rs === "gates" && rowZ >= SZ - 0.4 && prev < SZ - 0.4) judge();
          }
          let alive = false;
          const g0 = U.clamp((T - rowT) / 0.7, 0, 1), grow = g0 < 1 ? 1 + 2.7 * Math.pow(g0 - 1, 3) + 1.7 * Math.pow(g0 - 1, 2) : 1;   // ease-out-back
          for (let i = 0; i < nAns; i++) {
            const G = gates[i]; if (!G.grp.visible) continue;
            if (G.pulse > 0) G.pulse = Math.max(0, G.pulse - dt / TS * 2.2);
            G.mark += ((i === aim ? 1.16 : 1) - G.mark) * Math.min(1, dt / TS * 10);
            const bounce = 1 + Math.sin(G.pulse * Math.PI) * 0.22;
            // going through the right gate: it lights up green with a tick just before the pass + ribbon burst & whoosh accent
            if (rs === "gates" && i === rightLane && !G.green && rowZ >= SZ - 10 && Math.abs(sx - gx[i]) < GATE_HW * G.sc + 0.25) {
              setGreen(G, i);
              gateRibbonBurst(G.x, h(rowZ), rowZ, i, G.sc);
              sfx("whoosh");
              report("green");
            }
            if (G.line && G.line.visible) {
              if (i === aim && (rs === "ask" || rs === "gates")) G.line.material.opacity = calm() ? 0.95 : 0.84 + 0.16 * Math.sin(T * 5.2);
            }
            if (G.fly >= 0) {
              // wrong pass: the right gate pops out ahead of the kid and rides along for a moment, then pops away
              const pf = G.fly; G.fly += dt / TS / 2.1;
              if (pf < 0.3 && G.fly >= 0.3) G.pulse = 1;
              const e = 1 - Math.pow(1 - Math.min(1, G.fly / 0.16), 3), out = U.clamp((G.fly - 0.82) / 0.18, 0, 1);
              const z = G.fz + (SZ - 10 - G.fz) * e, x = G.fx + (sx * 0.8 - G.fx) * e;
              G.grp.position.set(x, h(z), z);
              G.grp.scale.setScalar(Math.max(0.001, G.sc * (0.75 + 0.25 * e) * bounce * (1 - out * out)));
              if (G.fly >= 1) { G.fly = -1; G.grp.visible = false; } else alive = true;
              continue;
            }
            // after the pass the gates pop away (before they reach the camera)
            const gone = rs === "ask" ? 0 : U.clamp((rowZ - SZ - 0.6) / 2.4, 0, 1);
            G.grp.position.set(G.x, h(rowZ) - (1 - g0) * (1 - g0) * 3, rowZ);
            G.grp.scale.setScalar(Math.max(0.001, G.sc * G.mark * grow * bounce * (1 - gone * gone)));
            if (gone >= 1) G.grp.visible = false; else alive = true;
          }
          if (rs === "after" && !alive) rs = "idle";
        }
        if (laterT >= 0 && T >= laterT) { laterT = -1; say(`The answer is ${laterText}`, 2600, `The answer is ${laterText}`); }
        if (choiceSpeech && T > askT + 1.2 * TS && !(A.isSpeaking && A.isSpeaking())) { A.say(choiceSpeech); choiceSpeech = ""; }
        if (finish.on) {
          finish.z += dz; finish.grp.position.set(0, h(finish.z), finish.z);
          // the friends stand just inside the posts (watching the sled come, then turning to the kid); the last metres funnel the sled between them
          if (phase === "run") tx = U.clamp(tx, -6.4, 6.4);
          if (!ended) for (const fr of friends) { const x = fr.side * 8.4, z = finish.z - 0.6; placeFriend(fr, x, z, phase === "run" ? Math.atan2(-fr.side * 0.5, 1) : Math.atan2(sx - x, -3)); }
          if (phase === "run" && finish.z >= SZ - 0.5) {
            phase = "finish"; finT = 0; tx = sx; finCut = true;
            if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
            say("You made it! 🎉", 3500, "You made it!");
            sfx("cheer");
            for (let i = 0; i < 5; i++) sparkBurst(-8 + i * 4 + U.rand(-1, 1), h(finish.z) + 9.6, finish.z + 4.5, 22, 4);   // above the sign and behind the arch: never across the FINISH lettering
            flash(0xffe27a, 0.75);
            report("finish");
          }
          if (finish.z > KILL_Z + 30) { finish.grp.visible = false; }
        }
        if (phase === "finish") {
          const pf = finT; finT += dt;
          if (pf < 2 && finT >= 2) {
            kid.react("cheer"); sparkBurst(kid.root.position.x, h(SZ) + 3.3, SZ - 0.8, 30, 4); sfx("jingle"); sfx("win", "jingle");
            if (A && A.playVoiceClip && !(A.isSpeaking && A.isSpeaking())) A.playVoiceClip("npc:sled_cheer_" + U.randi(0, 3), "narrator", "");
          }
          // confetti keeps falling BEHIND the arch (the sign hides it as it passes: the lettering stays clean)
          confAcc += dt * 34;
          while (confAcc >= 1) { confAcc -= 1; const c = SPARK_C[(Math.random() * SPARK_C.length) | 0], cz = finish.z + Math.max(0, SZ + 6 - finish.z) * 0.45 + U.rand(1, 4.5);
            emit(spark, U.rand(-9.5, 9.5), h(cz) + U.rand(8.5, 10.5), cz, U.rand(-0.6, 0.6), U.rand(-1.5, 0), U.rand(-0.3, 0.3), U.rand(1.8, 2.6), c[0], c[1], c[2]); }
          if (pf < 0.9 && finT >= 0.9) dismount(true);
          if (finT >= 4.2) { end(); return; }   // finish() runs exit(): touch nothing after it
        }

        // particles: speed-scaled carving snow rooster-tail spray & boost-gate pass ribbons (zero allocations, existing pools)
        const steer = Math.abs(vx), sp01 = U.clamp(v / BOOST, 0, 1), carve01 = U.clamp(steer / 10, 0, 1);
        const fxScale = E.lite ? 0.55 : 1, isCalm = calm(), sprayOff = tier.id === "bunny" ? 0.52 : tier.id === "pine" ? 0.22 : 0.16;
        sprayAcc += dt * fxScale * (v > 1 && hopY <= 0.25 ? (36 + sp01 * 110 + carve01 * (95 + sp01 * 155) + (boostT > 0 ? 64 : 0)) : 0);
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const turning = carve01 > 0.12 && Math.random() < (0.58 + carve01 * 0.32);
          const s = turning ? (vx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
          const fan = turning ? carve01 * (0.45 + sp01 * 1.15) : sp01 * 0.25;
          const out = s * (U.rand(1.0, 2.8) + fan * U.rand(2.8, 5.2));
          const lift = U.rand(2.6, 5.2) + sp01 * 2.2 + fan * U.rand(1.2, 2.8);
          const back = U.rand(1.1, 3.4) + sp01 * 2.0 + fan * 1.4;
          emit(spray, sx + s * sprayOff, h(SZ) + 0.16, SZ + U.rand(0.18, 1.35), out, lift, back, U.rand(0.38, 0.68) + fan * 0.08);
          if (v > 8 && Math.random() < (0.34 + sp01 * 0.24)) {
            emit(spray, sx - s * sprayOff, h(SZ) + 0.15, SZ + U.rand(0.25, 1.25), -s * U.rand(0.7, 2.0 + sp01 * 0.8), U.rand(2.1, 4.0) + sp01 * 1.4, U.rand(1.0, 2.9), U.rand(0.30, 0.54));
          }
          if (!isCalm && turning && carve01 > 0.32 && sp01 > 0.42 && Math.random() < 0.14) {
            emit(spark, sx + s * (sprayOff + 0.14), h(SZ) + 0.32, SZ + U.rand(0.45, 1.15), out * 0.85, lift * 0.82, back * 0.9, U.rand(0.28, 0.48), 0.78, 0.94, 1.0);
          }
        }
        powderAcc += dt * fxScale * (v > 2 && hopY <= 0.25 ? (16 + sp01 * 32 + carve01 * (24 + sp01 * 34) + (boostT > 0 ? 24 : 0)) : 0);
        while (powderAcc >= 1) {
          powderAcc -= 1;
          const carving = carve01 > 0.11 && Math.random() < (0.56 + carve01 * 0.3);
          const s = carving ? (vx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
          const kick = carving ? carve01 * (1.2 + sp01 * 2.4) : 0;
          emit(puff, sx + s * (sprayOff + 0.08), h(SZ) + 0.22, SZ + U.rand(0.55, 1.45), s * (U.rand(0.8, 1.9) + kick), U.rand(1.3, 3.0) + kick * 0.42, U.rand(1.1, 2.7), U.rand(0.38, 0.64));
        }
        if ((boostT > 0 || trick.active || (hopY <= 0.25 && (carve01 > 0.12 || sp01 > 0.35))) && phase === "run") {   // soft bright snow-dust plumes behind runners
          boostAcc += dt * fxScale * (trick.active ? 50 : boostT > 0 ? 44 : 22 + carve01 * sp01 * 24);
          while (boostAcc >= 1) {
            boostAcc -= 1;
            const s = (carve01 > 0.2 && Math.random() < 0.7) ? (vx > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1), iceBlue = Math.random() < 0.34;
            emit(mist, sx + s * U.rand(0.24, 0.74), h(SZ) + hopY + U.rand(0.08, 0.40), SZ + U.rand(0.65, 1.45),
              s * (U.rand(0.6, 2.2) + carve01 * sp01 * 1.6), U.rand(0.7, 2.2), U.rand(0.6, 1.8), U.rand(0.44, 0.76),
              iceBlue ? 0.86 : 0.98, iceBlue ? 0.94 : 0.99, 1.0);
          }
        }
        if (boostRibbonT > 0 && phase === "run" && !isCalm) {   // twin shimmering gold/mint/ice boost-gate ribbon trail
          boostRibbonAcc += dt * fxScale * 34;
          while (boostRibbonAcc >= 1) {
            boostRibbonAcc -= 1;
            for (let sd = -1; sd <= 1; sd += 2) {
              const sw = Math.sin(T * 18 + sd * 1.57) * 0.22;
              const isGold = Math.random() < 0.5;
              emit(spark, sx + sd * (sprayOff + 0.36 + sw * 0.4), h(SZ) + hopY + 0.42 + sw * 0.65, SZ + U.rand(0.72, 1.25),
                sd * U.rand(0.6, 1.8), U.rand(0.6, 2.1), U.rand(0.8, 2.4), U.rand(0.38, 0.62),
                isGold ? 1.0 : 0.45, isGold ? 0.86 : 0.96, isGold ? 0.32 : 0.72);
            }
          }
        }
        if (phase === "run" && !isCalm) {   // blowing snow low over the run, coming at the camera faster than the hill
          driftAcc += dt * fxScale * v * 1.5;
          while (driftAcc >= 1) { driftAcc -= 1; const z = SZ - U.rand(12, 42), vz = v * U.rand(0.7, 1.1); emit(drift, cam.c + U.rand(-14, 14), h(z) + U.rand(0.15, 1.7), z, U.rand(-1.2, 1.2), vz * K, vz, 1.5); }
        }
        stepPts(spray, dt, 14, v, 0.5); stepPts(puff, dt, 2.5, v, 2.2); stepPts(mist, dt, 1.8, v, 2.0); stepPts(spark, dt, 4, v * 0.6, 1.2); stepPts(drift, dt, 0, v, 0);
        if (mounted) stepTrail(dz, sx, hopY > 0.12, steer); else stepTrail(dz, sx, false, steer);
        stepScarf(sp01);

        // rider + trick arc + squash-stretch spring
        if (isCalm || phase === "intro") {
          sq = 0; sqV = 0; rig.scale.set(1, 1, 1);
        } else {
          const sdt = Math.min(dt, 0.05);
          sqV += (-135 * sq - 13 * sqV) * sdt;
          sq = U.clamp(sq + sqV * sdt, -0.28, 0.26);
          if (Math.abs(sq) < 0.001 && Math.abs(sqV) < 0.005) { sq = 0; sqV = 0; }
          const sy = 1 + sq, sxz = 1 / Math.sqrt(Math.max(0.5, sy));
          rig.scale.set(sxz, sy, sxz);
        }
        let trickSpin = 0, trickFlip = 0;
        if (trick.active) {
          trick.t = Math.min(1, trick.t + dt / trick.dur);
          const u = trick.t * trick.t * (3 - 2 * trick.t);
          trickSpin = trick.spin * u; trickFlip = trick.flip * u;
        }
        const roll = U.clamp(vx * 0.024, -0.24, 0.24);
        rig.position.set(sx, h(SZ) + hopY + (phase === "intro" || hopY > 0.1 ? 0 : Math.sin(T * 9) * 0.02 * Math.min(1, v / CRUISE)), SZ);
        rig.rotation.set(SLOPE - hopV * 0.015 + trickFlip, Math.PI - U.clamp(vx * 0.03, -0.28, 0.28) + trickSpin, roll);
        shadow.position.set(sx, h(SZ) + 0.04, SZ); shadow.scale.set(0.95 / (1 + hopY * 0.3), 1.6 / (1 + hopY * 0.3), 1);
        lean = roll * 1.05; look = -vx * 0.025; fwd = boostT > 0 ? 0.18 : slowT > 0 ? -0.08 : 0.06;

        /* camera: orbits around the rider. Ride: close behind, pitched down so the horizon sits in the top third,
           with gates clearly above the kid's head and a clear downhill drop. Intro: in front. Finish: downhill looking up. */
        const sp = U.clamp((v - CRUISE) / (BOOST - CRUISE), -1, 1);
        let gA, gR, gH, gC, glx, gly, glz, rate;
        if (phase === "intro") { gA = Math.PI * 0.9; gR = pick ? 8.6 : 6.8; gH = 1.5; gC = sx; glx = sx; gly = h(SZ) + (pick ? 0.55 : 1.4); glz = SZ; rate = 3; }   // in front, looking up the hill (level)
        else if (phase === "finish") {
          const cx = (sx + (sx > 0 ? -1.8 : 1.8)) * 0.4;   // between the kid and the middle of the arch
          gA = Math.PI; gR = FIN_R; gH = 0.7; gC = cx; glx = cx; gly = h(SZ) + 5.3; glz = SZ + 3; rate = 0.8;   // looks a little up: the FINISH sign sits below the banner
        }
        else { gA = 0; gR = CAM_B + Math.max(0, sp) * 0.9; gH = CAM_H + hopY * 0.45 - Math.max(0, sp) * 0.25; gC = sx * 0.8; glx = sx * 0.85; glz = SZ - 12; gly = h(SZ) + gH - PITCH * (gR + 12) + hopY * 0.25 + tilt; rate = T - runStartT < 1.7 ? 2.2 : 7; }
        /* A tall banner (two lines on a small screen, large print) must not cover the waiting gates: look up a little until they show below it. */
        tiltT -= dt / TS;
        if (tiltT <= 0) {
          tiltT = 0.2;
          if (rs === "ask" && phase === "run") {
            const b = document.getElementById("banner"), bot = b && b.classList.contains("show") ? b.getBoundingClientRect().bottom : 0, H = window.innerHeight;
            const top = E.toScreen(tiltV.set(gates[0].x, h(rowZ) + (SIGN_Y + 1.3) * gates[0].sc * 1.16, rowZ)).y;
            tiltTo = U.clamp(tiltTo + (bot + 6 - top) / H * 18, 0, 9);
          } else if (rs !== "gates") tiltTo = 0;
        }
        tilt += (tiltTo - tilt) * Math.min(1, dt * 4);
        holdT -= dt / TS;
        if (holdT > 0 && holdG && holdG.fly >= 0 && phase === "run") {   // wrong pass: frame the green right gate (sign centred, a little higher)
          const gp = holdG.grp.position; gC = (sx + gp.x) * 0.5; gR = CAM_B + 1.4; gH = CAM_H + 0.8;
          glx = gp.x; glz = gp.z; gly = gp.y + SIGN_Y * holdG.sc * 0.75; rate = 4;
        }
        const kc = 1 - Math.exp(-dt * rate);
        if (finCut) { finCut = false; cam.a = gA; cam.r = gR + 1.5; cam.h = gH; cam.c = gC; cl.set(glx, gly, glz); }   // cut to the finish shot
        cam.a += (gA - cam.a) * kc; cam.r += (gR - cam.r) * kc; cam.h += (gH - cam.h) * kc; cam.c += (gC - cam.c) * kc;
        cl.x += (glx - cl.x) * kc; cl.y += (gly - cl.y) * kc; cl.z += (glz - cl.z) * kc;
        shake = isCalm ? 0 : Math.max(0, shake - dt * 1.6);
        camP[0] = cam.c + Math.sin(cam.a) * cam.r + Math.sin(T * 53) * shake * 0.3;
        camP[1] = h(SZ) + cam.h + Math.cos(T * 47) * shake * 0.22 + (isCalm ? 0 : Math.sin(T * 61) * 0.014 * Math.max(0, sp));   // a fine rumble at boost speed
        camP[2] = SZ + Math.cos(cam.a) * cam.r;
        camL[0] = cl.x; camL[1] = cl.y; camL[2] = cl.z;
        E.setCamera(camP, camL, true);
        if (isCalm) {
          camBank = 0; fovKick = 0; fov = baseFov;
          E.camera.up.set(baseUpX, baseUpY, baseUpZ);
        } else {
          const bankGoal = phase === "run" ? U.clamp(vx * 0.0115 + (sx / XMAX) * 0.018, -0.11, 0.11) : 0;   // smooth slope-banked camera lean into turns
          camBank += (bankGoal - camBank) * (1 - Math.exp(-dt * 6.5));
          if (Math.abs(camBank) < 0.0005 && bankGoal === 0) camBank = 0;
          E.camera.up.set(Math.sin(camBank), Math.cos(camBank), 0);
          fovKick = Math.max(0, fovKick - dt * 1.3);
          const runBase = Math.max(baseFov, 63);
          const fGoal = phase === "intro" ? baseFov : phase === "finish" ? Math.min(baseFov, 58) : U.clamp(runBase + Math.max(0, sp) * 7.5 + fovKick * 3.5 + (hopY > 0.25 ? 1.6 : 0), baseFov, 76);
          fov += (fGoal - fov) * (1 - Math.exp(-dt * 4.5));
        }
        if (Math.abs(E.camera.fov - fov) > 0.02) { E.camera.fov = fov; E.camera.updateProjectionMatrix(); }
        const streakAmt = phase === "run" && !isCalm ? Math.max(U.clamp((v - 11) / (BOOST - 11), 0, 1) * 0.55, boostT > 0 ? U.clamp((v - CRUISE * 0.8) / (BOOST - CRUISE * 0.8), 0.35, 1) : 0, boostRibbonT > 0 ? 0.65 : 0, hopY > 0.4 ? 0.75 : 0) : 0;
        stepStreaks(dt, streakAmt);
        stepWake(dt, phase === "run" ? U.clamp((v - 10) / (BOOST - 10), 0, 1) * (boostT > 0 || boostRibbonT > 0 || hopY > 0.3 ? 1.15 : 0.75) : 0);
        stepFlash(dt);
      });

      /** Kid hops off the sled (or glides to a cheer on skis/board), facing the camera (finish, or leaving early). */
      const FIN_R = 10.5;
      function dismount(cheer) {
        if (!mounted) return; mounted = false;
        sq = 0; sqV = 0; rig.scale.set(1, 1, 1);
        kid.poseHook = null;
        E.scene.add(kid.root);
        resetKidPose(kid);
        hidden.forEach((o) => { o.visible = true; });
        const x = tier.id === "bunny" ? sx + (sx > 0 ? -1.8 : 1.8) : sx, z = SZ - 0.8;
        const fx = x * 0.4, fz = SZ - FIN_R;   // where the finish camera ends up
        kid.place(x, z, Math.atan2(fx - x, fz - z)); kid.root.position.y = h(z);
        if (cheer) { kid.react("cheer"); puffBurst(x, h(z) + 0.2, z, 8, 1.5); }
      }

      ctx.sledCleanup = () => {
        if (kitOn) {
          SD.KitGames.disposeAll(kitHandles);
          if (kitSled) { SD.KitGames.releaseRide(kitSled); kitSled = null; }
        }
        if (unsubAccess) unsubAccess();
        closePick(); $actions.classList.remove("sl-go");
        if (skyCloudU && prevCloudTex) skyCloudU.value = prevCloudTex;
        if (sledCloudTex) sledCloudTex.dispose();
        if (HOOK && HOOK.spawnRamp) delete HOOK.spawnRamp;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlur);
        ctx.actions([]);
        if (A.rideAudio) A.rideAudio(null, 0);
        if (A.ambient) A.ambient(null, 0);
        dismount(false);   // the yard places the kid again when it opens
        if (typeof kid.setRide === "function") try { kid.setRide(null); } catch (e) { console.error(e); }
        resetKidPose(kid);
        if (scarf.m) { if (scarf.m.parent) scarf.m.parent.remove(scarf.m); scarf.g.dispose(); scarf.mat.dispose(); }
        scarf.on = false;
        sq = 0; sqV = 0; camBank = 0; boostRibbonT = 0; boostRibbonAcc = 0; rig.scale.set(1, 1, 1);
        E.camera.up.set(baseUpX, baseUpY, baseUpZ); E.camera.fov = baseFov; E.camera.updateProjectionMatrix();
        E.snowAt(0, 0);
      };
    },
    exit(ctx) {
      if (ctx.sledCleanup) { ctx.sledCleanup(); ctx.sledCleanup = null; }
      if (ctx.kid && typeof ctx.kid.setRide === "function") { try { ctx.kid.setRide(null); } catch (e) { console.error(e); } }
    }
  });
})(window.SD);
