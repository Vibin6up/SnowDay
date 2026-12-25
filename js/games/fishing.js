/* Mini-game: Ice Fishing.  Spec: DESIGN.md "Game 4: Ice Fishing" + DESIGN_v2 "Game 4".
   Question pattern: CATCH THE ANSWER. The kid sits on a bucket by a hole in a frozen pond. Each round a question shows
   in the banner (read aloud) and 2-4 fish swim under the see-through ice, each with a big answer tag on its back.
   Tap "Drop line" (or just tap a fish), tap a fish to lure it; it swims to the hook, nibbles, then bites (bobber dips).
   Tap "Reel in" (or anywhere) in a forgiving window; grades 1-2 auto-catch when the window ends, grades 3-5 get
   another bite. Right fish: arcs into the bucket, coins. Wrong fish: flops on the ice and back in, the right fish
   glows. 6 fish per session, a rare golden bonus fish after a right catch (a pickup), then results.

   Budget: ~70-80 draw calls (kid ~30). Fish come from a fixed pool of 4 (+1 golden); tags are redrawn only when the
   question or tag state changes; the per-frame loop allocates nothing.
   Tag layout (every frame): tags draw on top of everything, are scaled by distance to one screen size, stay below the
   banner (+40 px) and inside the screen, and are pushed apart (fish >= 2.2 units, tag rects never overlap).

   Test hook (harmless when unset): window.SD_FISH_TEST = { gold: true }  forces the golden fish after the first right
   catch. The game writes SD_FISH_TEST.state = { phase, round, caught, coins } and exposes
   SD_FISH_TEST.where(correct) -> screen {x, y} of the right (true) or a wrong (false) fish, or of the golden fish ("gold"). */
(function (SD) {
  "use strict";
  const FISH_N = 6;
  const POND = 10, ICE_Y = 0.03, WATER_Y = -1.25, FISH_Y = -0.64;
  const HOLE = { x: 0.4, z: 3.5 }, HOLE_R = 0.78;
  const KID = { x: -1.55, z: 2.35 }, BUCKET = { x: -2.8, z: 3.45 }, LANTERN = { x: -4.1, z: 2.75 };
  // fish homes as screen slots [u, v] inside the free band (u: left..right, v: just under the banner..above the buttons)
  const SLOTS = [[0.1, 0.3], [0.9, 0.32], [0.6, 0.0], [0.16, 0.86]];
  const MIN_GAP = 2.2, TAG_GAP = 10;      // world units between fish; px between answer tags
  const COLS = [0xff7a2f, 0xff5c9a, 0x1fb8a8, 0x8f63ff], CSS = ["#ff7a2f", "#ff5c9a", "#14a596", "#8f63ff"];
  const SPECIES = ["Brook Trout", "Pink Salmon", "Frost Perch", "Ice Minnow"];
  const GOLD = 0xffc93a;
  const CAM = [0, 10.4, 15.6], LOOK = [0, -0.4, -0.3];

  /** Skill explains are HTML (e.g. "567 &gt; 562"); the banner shows plain text. */
  const plain = (h) => new DOMParser().parseFromString(String(h).replace(/<br\s*\/?>/gi, " "), "text/html").body.textContent.replace(/\s+/g, " ").trim();

  /* ---------- canvas art ---------- */
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  /** Answer tag: a speech bubble with a pointer down to the fish. state: "", "chosen", "right", "wrong", "gold".
      The border keeps the fish's own colour while it swims ("" and "chosen"); "chosen" (heading for the lure) adds
      a warm glow and a hook badge instead of recolouring the border. */
  function drawTag(g, text, css, state, num, focus) {
    const W = 512, H = 256; g.clearRect(0, 0, W, H);
    const fill = state === "right" ? "#e9ffe9" : state === "wrong" ? "#e6eaf0" : state === "gold" ? "#fff6d2" : "#ffffff";
    const ring = state === "right" ? "#1fa64a" : state === "gold" ? "#e9a300" : state === "wrong" ? "#8a94a6" : css;
    const x = 14, y = 10, w = W - 28, h = 196;
    g.fillStyle = "rgba(10,30,60,.28)"; rr(g, x + 4, y + 10, w, h, 60); g.fill();
    g.beginPath(); g.moveTo(W / 2 - 34, y + h - 4); g.lineTo(W / 2, H - 6); g.lineTo(W / 2 + 34, y + h - 4); g.closePath();
    g.fillStyle = ring; g.fill();
    if (state === "chosen") { g.save(); g.shadowColor = "rgba(255,190,30,.95)"; g.shadowBlur = 14; rr(g, x, y, w, h, 60); g.fillStyle = ring; g.fill(); g.fill(); g.restore(); }
    rr(g, x, y, w, h, 60); g.fillStyle = ring; g.fill();
    rr(g, x + 16, y + 16, w - 32, h - 32, 46); g.fillStyle = fill; g.fill();
    let size = 150; const font = (s) => `900 ${s}px SDDigits, "Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif`;
    g.font = font(size); while (size > 40 && g.measureText(text).width > w - (num ? 180 : 70)) { size -= 6; g.font = font(size); }
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = state === "wrong" ? "#5b6577" : "#10203f"; g.fillText(text, W / 2, y + h / 2 + size * 0.04);
    if (state === "right" || state === "wrong") {
      g.beginPath(); g.arc(W - 52, 46, 38, 0, 7); g.fillStyle = ring; g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 11; g.lineCap = "round"; g.beginPath();
      if (state === "right") { g.moveTo(W - 70, 46); g.lineTo(W - 56, 61); g.lineTo(W - 32, 31); } else { g.moveTo(W - 66, 32); g.lineTo(W - 38, 60); g.moveTo(W - 38, 32); g.lineTo(W - 66, 60); }
      g.stroke();
    }
    if (state === "chosen") {   // hook badge: gold disc, navy rim, white hook
      g.beginPath(); g.arc(W - 52, 46, 38, 0, 7); g.fillStyle = "#ffc93a"; g.fill(); g.lineWidth = 6; g.strokeStyle = "#10203f"; g.stroke();
      g.strokeStyle = "#10203f"; g.lineWidth = 9; g.lineCap = "round"; g.beginPath();
      g.moveTo(W - 50, 22); g.lineTo(W - 50, 52); g.arc(W - 61, 52, 11, 0, Math.PI, false); g.lineTo(W - 74, 44); g.stroke();
    }
    if (focus) {   // keyboard highlight: a dashed ring (a shape, not only a colour)
      g.save(); g.setLineDash([30, 16]); g.lineWidth = 14; g.strokeStyle = "#10203f"; rr(g, x + 7, y + 7, w - 14, h - 14, 54); g.stroke();
      g.lineDashOffset = 23; g.strokeStyle = "#ffc93a"; g.stroke(); g.restore();
    }
    if (num) {     // the number key that picks this fish
      g.beginPath(); g.arc(52, 46, 38, 0, 7); g.fillStyle = "#10203f"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#fff"; g.stroke();
      g.font = font(54); g.fillStyle = "#fff"; g.fillText(String(num), 52, 49);
    }
  }
  function px(v) { return (v / (POND + 0.4) + 1) * 256; }     // world x/z -> ice/water canvas pixel (512)
  function drawIce(g, U) {
    const W = 512, c = W / 2, R = 256;
    let gr = g.createRadialGradient(c, c, 0, c, c, R);
    gr.addColorStop(0, "rgba(182,226,250,.40)"); gr.addColorStop(0.58, "rgba(196,234,252,.48)"); gr.addColorStop(0.85, "rgba(222,242,255,.72)"); gr.addColorStop(0.97, "rgba(244,250,255,.96)"); gr.addColorStop(1, "rgba(248,252,255,1)");
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
    // frost patches across the sheet, denser near the shore
    for (let i = 0; i < 84; i++) {
      const a = U.rand(0, 6.283), d = Math.sqrt(U.rand(0.02, 1)) * R * 0.97, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, r = U.rand(9, 36) * (0.65 + d / R);
      const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(255,255,255,${(0.11 + 0.22 * d / R).toFixed(2)})`); f.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // wind-swept snow streaks
    g.lineCap = "round";
    for (let i = 0; i < 32; i++) {
      const x = U.rand(40, 470), y = U.rand(40, 470), l = U.rand(22, 74);
      g.strokeStyle = `rgba(255,255,255,${U.rand(0.14, 0.34).toFixed(2)})`; g.lineWidth = U.rand(2, 6);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.5, y - 6, x + l, y + 3); g.stroke();
    }
    // cracks (white with a blue shadow line), branching random walks
    const crack = (x, y, a, n, w) => {
      for (let k = 0; k < n; k++) {
        const nx = x + Math.cos(a) * U.rand(7, 15), ny = y + Math.sin(a) * U.rand(7, 15);
        g.strokeStyle = "rgba(70,130,185,.34)"; g.lineWidth = w + 0.8; g.beginPath(); g.moveTo(x + 1, y + 1.5); g.lineTo(nx + 1, ny + 1.5); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.68)"; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        if (Math.random() < 0.16 && w > 1) crack(nx, ny, a + U.rand(-1.1, 1.1), Math.floor(n * 0.5), w * 0.6);
        x = nx; y = ny; a += U.rand(-0.45, 0.45);
      }
    };
    [[120, 150, 0.4], [400, 120, 2.4], [90, 360, -0.3], [430, 380, 3.6], [260, 70, 1.6], [300, 470, -1.4], [185, 225, -0.7], [340, 250, 2.7]].forEach(([x, y, a]) => crack(x, y, a, 10, 1.5));
    // trapped bubbles
    for (let i = 0; i < 48; i++) {
      const x = U.rand(60, 450), y = U.rand(60, 450), r = U.rand(1.5, 4.5);
      g.strokeStyle = "rgba(255,255,255,.65)"; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    }
    // glossy sheen
    gr = g.createLinearGradient(0, 0, W, W); gr.addColorStop(0.28, "rgba(255,255,255,0)"); gr.addColorStop(0.41, "rgba(255,255,255,.22)"); gr.addColorStop(0.5, "rgba(255,255,255,0)"); gr.addColorStop(0.6, "rgba(255,255,255,.11)"); gr.addColorStop(0.68, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
    // soft warm candlelit reflection pool cast by the lantern on the ice
    const lx = px(LANTERN.x), ly = px(LANTERN.z), lr = 2.9 / (POND + 0.4) * 256;
    gr = g.createRadialGradient(lx, ly, lr * 0.04, lx, ly, lr);
    gr.addColorStop(0, "rgba(255,212,126,.26)"); gr.addColorStop(0.45, "rgba(255,180,86,.12)"); gr.addColorStop(1, "rgba(255,170,76,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(lx, ly, lr, 0, 7); g.fill();
    // the fishing hole: cut it out, then a slushy snow ring around it
    const hx = px(HOLE.x), hy = px(HOLE.z), hr = HOLE_R / (POND + 0.4) * 256;
    gr = g.createRadialGradient(hx, hy, hr * 0.9, hx, hy, hr * 2.3); gr.addColorStop(0, "rgba(255,255,255,.98)"); gr.addColorStop(0.45, "rgba(240,248,255,.8)"); gr.addColorStop(1, "rgba(240,248,255,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(hx, hy, hr * 2.3, 0, 7); g.fill();
    g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(hx, hy, hr, 0, 7); g.fill(); g.globalCompositeOperation = "source-over";
  }
  function drawWater(g, U) {
    const W = 512, c = 256;
    let gr = g.createRadialGradient(c, c * 1.05, 10, c, c, 256); gr.addColorStop(0, "#2577aa"); gr.addColorStop(0.55, "#185b8a"); gr.addColorStop(0.9, "#0f3a5e"); gr.addColorStop(1, "#0a2640");
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
    // pebbles and rocks on the bottom
    for (let i = 0; i < 40; i++) { const x = U.rand(30, 480), y = U.rand(30, 480), r = U.rand(4, 16); g.fillStyle = `rgba(10,40,70,${U.rand(0.15, 0.35).toFixed(2)})`; g.beginPath(); g.ellipse(x, y, r * 1.3, r, U.rand(0, 3), 0, 7); g.fill(); }
    // waving weeds near the edge
    g.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const a = U.rand(0, 6.283), d = U.rand(170, 235), x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
      for (let k = 0; k < 3; k++) { g.strokeStyle = `rgba(40,${U.rand(110, 150) | 0},90,.55)`; g.lineWidth = U.rand(2, 4); g.beginPath(); g.moveTo(x + k * 4, y); g.quadraticCurveTo(x + k * 4 + U.rand(-10, 10), y - 14, x + k * 4 + U.rand(-8, 8), y - U.rand(18, 30)); g.stroke(); }
    }
    // soft caustic web
    g.strokeStyle = "rgba(170,225,255,.10)"; g.lineWidth = 2;
    for (let i = 0; i < 90; i++) { const x = U.rand(0, W), y = U.rand(0, W), r = U.rand(10, 26); g.beginPath(); g.arc(x, y, r, U.rand(0, 3), U.rand(3, 6.2)); g.stroke(); }
  }
  function drawShafts(g) {
    const W = 256; g.clearRect(0, 0, W, W);
    [[30, 26, 0.5], [92, 14, 0.35], [140, 34, 0.45], [205, 18, 0.3]].forEach(([x, w, a]) => {
      const gr = g.createLinearGradient(x - w, 0, x + w, 0); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, `rgba(255,252,230,${a})`); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(x - w, 0, w * 2, W);
    });
  }
  function drawHalo(g) { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  function drawBite(g) {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = "#e8443a"; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.fill();
    g.fillStyle = "#e8443a"; g.font = '900 80px "Arial Black", system-ui, sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("!", 64, 68);
  }

  // a phone on its side: a smaller banner, so a question or an explanation does not hide the fish
  const CSS_SHORT = "@media (max-height:520px){body.sd-fishing #banner{max-width:min(720px,94vw)}body.sd-fishing #bannerText{font-size:clamp(14px,4.2vh,18px);line-height:1.2}}";

  SD.Games.register({
    id: "fishing", name: "Ice Fishing", icon: "🎣", color: 0xd3f2df, status: "ready",
    blurb: "Catch the fish with the right answer!",
    enter(ctx) {
      const S = ctx.Scenery, E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, kid = ctx.kid, C = S.C;
      const sfx = (n, a) => { try { if (A.sfx && A.sfx[n]) A.sfx[n](a); } catch (e) { /* sound is optional */ } };
      const grade = ctx.grade || 3, young = grade <= 2;
      const TEST = window.SD_FISH_TEST || null;
      const st = { phase: "intro", round: 0, caught: 0, coins: 0, streak: 0, bestStreak: 0, charCaught: 0 };
      if (TEST) TEST.state = st;
      if (!document.getElementById("sdFishCss")) { const el = document.createElement("style"); el.id = "sdFishCss"; el.textContent = CSS_SHORT; document.head.appendChild(el); }
      document.body.classList.add("sd-fishing");
      const isCalm = () => !!(ctx.settings && ctx.settings.calmMode);
      const isReduced = () => !!E.reduceMotion;
      const isLite = () => !!E.lite;
      const burstScale = () => isReduced() ? 0.35 : (isCalm() || isLite()) ? 0.55 : 1;
      const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tipW = new THREE.Vector3(), handW = new THREE.Vector3();
      const LINE_COL_IDLE = new THREE.Color(0xf4f8ff), LINE_COL_TENSE = new THREE.Color(0xffe184), LINE_COL_CALM = new THREE.Color(0xfff1c4), LINE_COL_BITE = new THREE.Color(0xffb84d), lineColTmp = new THREE.Color();
      const GOLD_GLOW_A = new THREE.Color(0xffd23a), GOLD_GLOW_B = new THREE.Color(0x98ffdf), goldGlowTmp = new THREE.Color();

      /* ===== world ===== */
      const kitOn = !!(SD.Kit && SD.Kit.enabled && SD.KitGames);
      const kitRoot = kitOn ? ctx.add(new THREE.Group()) : null;
      const kitHandles = [];
      ctx.add(S.ground(80, POND));
      ctx.add(S.mountains());
      const fishTrees = [[-15, -12, 1.4], [-10.5, -15, 1.15], [-4, -17.5, 1.25], [3, -17, 1.0], [9, -15, 1.3], [14.5, -11, 1.45], [17.5, -4, 1.2], [-18, -4.5, 1.25], [-13.5, 4, 1.1], [15, 4.5, 1.05]];
      if (kitOn) {
        const kitPines = SD.KitGames.mountPineForest(kitRoot, fishTrees, { lod: 1, name: "sd_kit_fishing_pines" });
        if (kitPines) kitHandles.push(kitPines);
      } else if (S.forest) {
        ctx.add(S.forest(fishTrees));
      }
      if (!kitOn && S.drifts) {
        const D = []; for (let i = 0; i < 13; i++) { const a = Math.PI * (0.98 + i * 0.087), r = POND + U.rand(0.6, 1.4); D.push([Math.cos(a) * r, Math.sin(a) * r, U.rand(1.4, 2.4), U.rand(0.45, 0.8), U.rand(0.8, 1.2)]); }
        D.push([-POND - 1.2, 4.5, 2, 0.6, 1.4], [POND + 1.2, 4, 2, 0.6, 1.4]); ctx.add(S.drifts(D));
      }
      // water floor, light shafts, translucent ice
      const waterTex = E.canvasTex(512, 512, (g) => drawWater(g, U));
      const water = E.mesh(new THREE.CircleGeometry(POND + 0.4, 48), new THREE.MeshBasicMaterial({ map: waterTex }), 0, WATER_Y, 0); water.rotation.x = -Math.PI / 2; ctx.add(water);
      const shaftTex = E.canvasTex(256, 256, drawShafts); shaftTex.wrapS = shaftTex.wrapT = THREE.RepeatWrapping; shaftTex.repeat.set(2.2, 1);
      const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xfff0cc, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
      const shafts = E.mesh(new THREE.CircleGeometry(POND, 32), shaftMat, 0, -0.25, 0); shafts.rotation.set(-Math.PI / 2, 0, 0.55); shafts.renderOrder = 1; if (kitOn) shafts.visible = false; ctx.add(shafts);
      const iceTex = E.canvasTex(512, 512, (g) => drawIce(g, U)); iceTex.anisotropy = 4;
      const ice = E.mesh(new THREE.CircleGeometry(POND + 0.4, 64), new THREE.MeshBasicMaterial({ map: iceTex, transparent: true, depthWrite: false }), 0, ICE_Y, 0); ice.rotation.x = -Math.PI / 2; ice.renderOrder = 2; ctx.add(ice);
      // the hole: single WebGL1 shader mesh combining deep water, caustics, shimmering concentric ripples, pre-bite tension ring & lantern glint
      const holeTimeU = { value: 0 }, holePulseU = { value: 1 }, holeTensionU = { value: 0 }, holeWarmU = { value: 0.65 }, holeMotionU = { value: 1 };
      const holeWaterMat = new THREE.ShaderMaterial({
        uniforms: { uTime: holeTimeU, uPulseT: holePulseU, uTension: holeTensionU, uWarm: holeWarmU, uMotion: holeMotionU },
        transparent: true, depthWrite: false,
        vertexShader: "varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform float uTime; uniform float uPulseT; uniform float uTension; uniform float uWarm; uniform float uMotion; varying vec2 vUv;\n" +
          "void main(){\n" +
          "  vec2 q = (vUv - 0.5) * 2.0;\n" +
          "  float r = length(q);\n" +
          "  if (r > 1.0) discard;\n" +
          "  float rt = uTime * (0.45 + 0.55 * uMotion);\n" +
          "  vec3 cDeep = vec3(0.03, 0.16, 0.28);\n" +
          "  vec3 cMid = vec3(0.07, 0.29, 0.46);\n" +
          "  vec3 cRim = vec3(0.68, 0.88, 0.98);\n" +
          "  vec3 cLip = vec3(0.92, 0.97, 1.0);\n" +
          "  float midK = smoothstep(0.0, 0.78, r);\n" +
          "  float rimK = smoothstep(0.76, 0.94, r);\n" +
          "  float lipK = smoothstep(0.92, 1.0, r);\n" +
          "  vec3 col = mix(cDeep, cMid, midK);\n" +
          "  float caust = 0.5 + 0.5 * sin(q.x * 7.5 + rt * 0.9) * cos(q.y * 7.5 - rt * 0.7);\n" +
          "  col += vec3(0.10, 0.26, 0.36) * caust * (1.0 - rimK) * 0.34;\n" +
          "  float w1 = sin(r * 18.0 - rt * (2.2 + uTension * 2.0));\n" +
          "  float ring1 = smoothstep(0.72, 0.97, w1) * (1.0 - smoothstep(0.08, 0.92, r)) * (0.24 + 0.24 * uMotion);\n" +
          "  float w2 = sin(r * 11.0 - rt * 1.45 + 1.9);\n" +
          "  float ring2 = smoothstep(0.78, 0.98, w2) * (1.0 - smoothstep(0.14, 0.95, r)) * (0.18 + 0.16 * uMotion);\n" +
          "  float pEnv = (1.0 - smoothstep(0.0, 1.0, uPulseT)) * step(uPulseT, 0.995);\n" +
          "  float pBand = 1.0 - smoothstep(0.0, 0.14, abs(r - (0.08 + uPulseT * 0.88)));\n" +
          "  float pRing = pBand * pEnv * (0.55 + 0.30 * uMotion);\n" +
          "  float tR = 0.22 + 0.12 * (0.5 + 0.5 * sin(rt * 4.2));\n" +
          "  float tRing = (1.0 - smoothstep(0.0, 0.11, abs(r - tR))) * uTension * 0.65;\n" +
          "  float lanDot = max(0.0, dot(q / max(r, 0.0001), vec2(-0.986, 0.164)));\n" +
          "  float lanSpec = pow(max(lanDot, 0.0001), 2.4) * smoothstep(0.32, 0.88, r) * (1.0 - lipK) * uWarm;\n" +
          "  float lanRipple = 0.68 + 0.32 * sin(r * 22.0 - rt * 2.0);\n" +
          "  col = mix(col, vec3(0.84, 0.96, 1.0), clamp((ring1 + ring2) * 0.75 + pRing * 0.85, 0.0, 0.9));\n" +
          "  col = mix(col, vec3(1.0, 0.91, 0.58), clamp(tRing * 0.85, 0.0, 0.8));\n" +
          "  col += vec3(1.0, 0.72, 0.30) * lanSpec * lanRipple * 0.56;\n" +
          "  col = mix(col, cRim, rimK * 0.85);\n" +
          "  col = mix(col, cLip, lipK);\n" +
          "  float alpha = mix(0.31, 0.50, midK);\n" +
          "  alpha = max(alpha, clamp(ring1 * 0.50 + ring2 * 0.40 + pRing * 0.70 + tRing * 0.58 + lanSpec * 0.40, 0.0, 0.82));\n" +
          "  alpha = mix(alpha, 0.76, rimK);\n" +
          "  alpha = mix(alpha, 0.92, lipK);\n" +
          "  gl_FragColor = vec4(col, alpha);\n" +
          "}"
      });
      const holeWater = E.mesh(E.geo("fi.holeWater", () => new THREE.CircleGeometry(HOLE_R, 24)), holeWaterMat, HOLE.x, ICE_Y + 0.005, HOLE.z);
      holeWater.rotation.x = -Math.PI / 2; holeWater.renderOrder = 3; ctx.add(holeWater);
      let holePulseT = 1;
      function holePulse() { holePulseT = 0; }
      const lip = [{ g: new THREE.TorusGeometry(HOLE_R + 0.08, 0.1, 6, 28), c: 0xcfe6f7, c2: 0xffffff, p: [0, 0.03, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.55] }];
      for (let i = 0; i < 11; i++) { const a = i * 0.571 + U.rand(-0.15, 0.15), r = HOLE_R + U.rand(0.18, 0.42); lip.push({ g: new THREE.DodecahedronGeometry(U.rand(0.1, 0.19), 0), c: 0xa9d6f2, c2: 0xf4fbff, p: [Math.cos(a) * r, 0.05, Math.sin(a) * r], r: [U.rand(0, 3), U.rand(0, 3), 0], s: [1, 0.7, 1] }); }
      ctx.add(E.mesh(E.merge(lip), E.vmat({ sparkle: true }), HOLE.x, ICE_Y, HOLE.z));
      // ice-fishing hut with a glowing window, a stove pipe and smoke (?kit=1: sculpted Pixar hut_fishing + cheering companion pet)
      let kitPet = null;
      if (kitOn) {
        const kitHut = SD.KitGames.mountProp(kitRoot, "hut_fishing", {
          x: -7.0, y: 0, z: -6.4, ry: 0.55, scale: 1.18, lod: 0,
          pal: { main: "#3FA7A0", trim: "#FFF0D8", accent: "#F08A3C" },
          name: "sd_kit_fishing_hut"
        });
        if (kitHut) kitHandles.push(kitHut);
        kitPet = SD.KitGames.mountCompanionPet(kitRoot, {
          x: 2.35, y: ICE_Y, z: 3.15, ry: -0.68, scale: 1.22,
          player: ctx.player,
          name: "sd_kit_fishing_pet"
        });
        if (kitPet) kitHandles.push(kitPet);
      } else (function hut() {
        const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), P = [];
        P.push({ g: box(2.8, 2.2, 2.3), c: 0x9c3a31, c2: 0xc9503f, p: [0, 1.1, 0] });
        for (let i = 0; i < 6; i++) P.push({ g: box(0.05, 2.2, 0.04), c: 0x7d2e27, p: [-1.15 + i * 0.46, 1.1, 1.16] });
        P.push({ g: box(1.8, 0.16, 2.6), c: 0x5b3a3a, p: [-0.72, 2.55, 0], r: [0, 0, 0.5] }, { g: box(1.8, 0.16, 2.6), c: 0x5b3a3a, p: [0.72, 2.55, 0], r: [0, 0, -0.5] });
        P.push({ g: box(1.8, 0.2, 2.7), c: 0xdbe9f8, c2: 0xffffff, p: [-0.7, 2.68, 0], r: [0, 0, 0.5] }, { g: box(1.8, 0.2, 2.7), c: 0xdbe9f8, c2: 0xffffff, p: [0.7, 2.68, 0], r: [0, 0, -0.5] });
        const gable = new THREE.CylinderGeometry(1.45, 1.45, 2.24, 3, 1); P.push({ g: gable, c: 0xb4483b, p: [0, 2.2, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.55] });
        P.push({ g: box(0.85, 1.55, 0.08), c: C.woodD, p: [0.55, 0.8, 1.17] }, { g: box(0.1, 0.1, 0.06), c: 0xffcf4a, p: [0.25, 0.85, 1.22] });
        P.push({ g: box(0.82, 0.66, 0.08), c: C.trim, p: [-0.62, 1.32, 1.17] });
        P.push({ g: new THREE.CylinderGeometry(0.1, 0.1, 1.1, 8), c: 0x3a4660, p: [0.9, 3.0, -0.4] });
        P.push({ g: new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xcfe0f5, c2: 0xffffff, p: [0, 0, 0], s: [1.9, 0.35, 1.6] });
        const h = new THREE.Group(); h.position.set(-7.0, 0, -6.4); h.rotation.y = 0.55;
        h.add(E.mesh(E.merge(P), E.vmat({ sparkle: true })));
        h.add(E.mesh(new THREE.PlaneGeometry(0.62, 0.48), E.basic(0xffd480), -0.62, 1.32, 1.22));
        const sm = S.smoke ? S.smoke(0.7, 3.2) : null; if (sm) { sm.position.set(0.9, 3.55, -0.4); h.add(sm); }
        if (S.sled) { const sl = S.sled(); sl.position.set(2.0, 0, 0.6); sl.rotation.y = 0.4; h.add(sl); }
        ctx.add(h);
      })();
      // props by the kid: seat bucket, catch bucket, tackle box, ice auger, lantern frame (one draw call)
      (function props() {
        const P = [], cyl = (a, b, h, n, open) => new THREE.CylinderGeometry(a, b, h, n || 14, 1, !!open);
        const kx = KID.x, kz = KID.z;
        P.push({ g: cyl(0.3, 0.36, 0.44), c: 0xb8332b, c2: 0xe8554a, p: [kx, 0.22, kz] }, { g: cyl(0.32, 0.32, 0.04), c: 0xf2f2f2, p: [kx, 0.44, kz] });
        const bx = BUCKET.x, bz = BUCKET.z;
        P.push({ g: cyl(0.42, 0.33, 0.62, 16, true), c: 0x6f7f96, c2: 0xa9b8cc, p: [bx, 0.31, bz] }, { g: cyl(0.33, 0.33, 0.02, 16), c: 0x6f7f96, p: [bx, 0.01, bz] });
        P.push({ g: new THREE.CircleGeometry(0.4, 16), c: 0x1f5f8c, p: [bx, 0.5, bz], r: [-Math.PI / 2, 0, 0] });
        P.push({ g: new THREE.TorusGeometry(0.42, 0.025, 5, 20), c: 0xc9d4e2, p: [bx, 0.62, bz], r: [Math.PI / 2, 0, 0] });
        P.push({ g: new THREE.TorusGeometry(0.4, 0.02, 4, 12, Math.PI), c: 0x5b6577, p: [bx, 0.62, bz], r: [0, 0.5, 0] });
        P.push({ g: new THREE.BoxGeometry(0.7, 0.32, 0.4), c: 0x2f7d5b, c2: 0x3fa06f, p: [kx - 0.35, 0.16, kz - 0.85], r: [0, 0.3, 0] }, { g: new THREE.BoxGeometry(0.72, 0.06, 0.42), c: 0x24644a, p: [kx - 0.35, 0.34, kz - 0.85], r: [0, 0.3, 0] });
        P.push({ g: cyl(0.04, 0.04, 1.4, 6), c: 0x8f99ad, p: [1.9, 0.06, 5.2], r: [0, 0, Math.PI / 2 - 0.04] }, { g: cyl(0.12, 0.02, 0.5, 8), c: 0xb7c1d1, p: [2.75, 0.07, 5.2], r: [0, 0, -Math.PI / 2] }, { g: new THREE.BoxGeometry(0.06, 0.06, 0.6), c: 0xd93a48, p: [1.2, 0.06, 5.2] });
        // an old refrozen hole with a tip-up flag (ice-fishing detail in the foreground)
        P.push({ g: new THREE.CircleGeometry(0.6, 20), c: 0xe4f1fb, c2: 0xffffff, p: [4.3, 0.045, 5.6], r: [-Math.PI / 2, 0, 0] }, { g: new THREE.TorusGeometry(0.66, 0.08, 5, 20), c: 0xd2e6f6, p: [4.3, 0.05, 5.6], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5] });
        P.push({ g: cyl(0.025, 0.025, 1.1, 5), c: 0x7d5230, p: [4.3, 0.55, 5.6] }, { g: new THREE.BoxGeometry(0.42, 0.28, 0.02), c: 0xff7a1f, p: [4.52, 0.98, 5.6] }, { g: new THREE.BoxGeometry(0.9, 0.04, 0.06), c: 0x7d5230, p: [4.3, 0.06, 5.6] });
        const lx = LANTERN.x, lz = LANTERN.z;
        P.push({ g: cyl(0.22, 0.24, 0.08, 8), c: 0x2c3650, p: [lx, 0.04, lz] }, { g: cyl(0.06, 0.24, 0.16, 8), c: 0x2c3650, p: [lx, 0.6, lz] }, { g: new THREE.TorusGeometry(0.1, 0.018, 4, 10), c: 0x2c3650, p: [lx, 0.74, lz] });
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; P.push({ g: cyl(0.016, 0.016, 0.46, 4), c: 0x2c3650, p: [lx + Math.cos(a) * 0.17, 0.3, lz + Math.sin(a) * 0.17] }); }
        ctx.add(E.mesh(E.merge(P), E.vmat({ sparkle: false, side: THREE.DoubleSide })));
        ctx.add(E.mesh(E.geo("fi.lglass", () => new THREE.CylinderGeometry(0.15, 0.15, 0.42, 8)), E.basic(0xffe6a0), lx, 0.3, lz));
        if (!kitOn) {
          const shadows = S.shadows ? S.shadows([[kx, kz, 0.55], [bx, bz, 0.55], [lx, lz, 0.4]]) : null; if (shadows) ctx.add(shadows);
        }
      })();
      const haloTex = E.canvasTex(64, 64, drawHalo);
      const haloMat = (color, op) => new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
      const lanternGlow = new THREE.Sprite(haloMat(0xffa947, 0.72)); lanternGlow.scale.setScalar(2.95); lanternGlow.position.set(LANTERN.x, 0.35, LANTERN.z); lanternGlow.renderOrder = 6; ctx.add(lanternGlow);
      const lanternPoolMat = new THREE.MeshBasicMaterial({ map: haloTex, color: 0xffab4a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
      const lanternPool = E.mesh(E.geo("fi.lanternPool", () => new THREE.CircleGeometry(2.85, 18)), lanternPoolMat, LANTERN.x, ICE_Y + 0.008, LANTERN.z);
      lanternPool.rotation.x = -Math.PI / 2; lanternPool.renderOrder = 3; if (kitOn) lanternPool.visible = false; ctx.add(lanternPool);

      /* ===== the kid on the bucket with a rod ===== */
      const FACE = Math.atan2(HOLE.x - KID.x, HOLE.z - KID.z);
      kid.place(KID.x, KID.z, FACE); kid.root.position.y = -0.2;
      const ROD_L = 2.15;
      const rod = E.mesh(E.geo("fi.rod", () => E.merge([
        { g: new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8), c: 0xc79a62, p: [0, 0, 0.12], r: [Math.PI / 2, 0, 0] },
        { g: new THREE.CylinderGeometry(0.012, 0.03, ROD_L - 0.3, 6), c: 0x24324f, c2: 0x24324f, p: [0, 0, 0.3 + (ROD_L - 0.3) / 2], r: [Math.PI / 2, 0, 0] },
        { g: new THREE.CylinderGeometry(0.07, 0.07, 0.07, 10), c: 0xd93a48, p: [-0.08, 0, 0.36], r: [0, 0, Math.PI / 2] },
        { g: new THREE.SphereGeometry(0.03, 6, 4), c: 0xffcf4a, p: [0, 0, ROD_L] }
      ])), E.vmat());
      ctx.add(rod);
      const bob = E.mesh(E.geo("fi.bob", () => E.merge([
        { g: new THREE.SphereGeometry(0.13, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xe8382f },
        { g: new THREE.SphereGeometry(0.13, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c: 0xffffff },
        { g: new THREE.CylinderGeometry(0.015, 0.015, 0.16, 4), c: 0xe8382f, p: [0, 0.17, 0] }
      ])), E.vmat()); ctx.add(bob);
      const LN = 12, linePos = new Float32Array(LN * 3), lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3));
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.85, depthWrite: false })); line.frustumCulled = false; line.renderOrder = 4; ctx.add(line);
      const biteTex = E.canvasTex(128, 128, drawBite);
      const biteSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: biteTex, transparent: true, depthWrite: false })); biteSpr.scale.setScalar(0.9); biteSpr.visible = false; biteSpr.renderOrder = 7; ctx.add(biteSpr);

      /* ===== fish pool (with underwater blue-tint / iridescent pearl / golden-aurora gleam shader) ===== */
      const waterColU = { value: new THREE.Color(0x1f70ad) };
      const fishTimeU = { value: 0 }, fishIriU = { value: 1 };
      function makeFishMat(col, allowIri) {
        const isGold = col === GOLD ? 1 : 0;
        const m = E.soft(new THREE.MeshLambertMaterial({
          vertexColors: true,
          emissive: isGold ? 0x5c4000 : 0x000000
        }), { rim: isGold ? 0.38 : 0.3, fill: 0.02 });
        m.transparent = true;      // drawn after the ice sheet (renderOrder below), so the ice does not wash the fish out
        const softCompile = m.onBeforeCompile, softKey = m.customProgramCacheKey;
        const underU = { value: 1 }, goldU = { value: isGold }, iriFlagU = { value: allowIri === false ? 0 : 1 };
        m.userData.uFishUnder = underU;
        m.onBeforeCompile = function (sh, ren) {
          if (softCompile) softCompile.call(this, sh, ren);
          sh.uniforms.uFishUnder = underU;
          sh.uniforms.uFishWater = waterColU;
          sh.uniforms.uFishTime = fishTimeU;
          sh.uniforms.uFishGold = goldU;
          sh.uniforms.uFishIri = fishIriU;
          sh.uniforms.uFishIriFlag = iriFlagU;
          sh.vertexShader = "varying float vFishY; varying float vFishRim; varying vec3 vFishLoc;\n" +
            sh.vertexShader.replace("#include <project_vertex>",
              "#include <project_vertex>\nvFishLoc = transformed;\nvFishY = (modelMatrix * vec4(transformed, 1.0)).y;\nvFishRim = 1.0 - clamp(abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz))), 0.0, 1.0);");
          sh.fragmentShader = "uniform float uFishUnder; uniform vec3 uFishWater; uniform float uFishTime; uniform float uFishGold; uniform float uFishIri; uniform float uFishIriFlag; varying float vFishY; varying float vFishRim; varying vec3 vFishLoc;\n" +
            sh.fragmentShader.replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );",
              "float sdSub = clamp(uFishUnder * (1.0 - smoothstep(-0.10, 0.06, vFishY)), 0.0, 1.0);\n" +
              "float sdIriK = uFishIri * uFishIriFlag;\n" +
              "float sdIriPh = vFishLoc.z * 3.8 + vFishLoc.y * 5.2 + uFishTime * (uFishGold > 0.5 ? 2.2 : 1.45);\n" +
              "vec3 sdIriCol = uFishGold > 0.5\n" +
              "  ? mix(vec3(1.0, 0.86, 0.30), mix(vec3(0.48, 1.0, 0.84), vec3(1.0, 0.68, 0.84), 0.5 + 0.5 * sin(sdIriPh * 0.7)), 0.45 + 0.45 * sin(sdIriPh))\n" +
              "  : (0.54 + 0.40 * cos(sdIriPh + vec3(0.0, 2.094, 4.189)));\n" +
              "float sdIriRim = pow(max(vFishRim, 0.0001), uFishGold > 0.5 ? 1.15 : 1.65) * sdIriK;\n" +
              "float sdGlint = (0.5 + 0.5 * sin(vFishLoc.z * 6.5 - uFishTime * 3.8)) * (uFishGold > 0.5 ? 0.46 : 0.24) * sdIriK;\n" +
              "vec3 sdAir = outgoingLight + sdIriCol * (sdIriRim * (uFishGold > 0.5 ? 0.56 : 0.28) + sdGlint * 0.30);\n" +
              "float sdEdge = pow(max(vFishRim, 0.0001), 1.45);\n" +
              "vec3 sdDeep = outgoingLight * 0.74;\n" +
              "vec3 sdCool = max(mix(vec3(dot(sdDeep, vec3(0.3, 0.59, 0.11))), sdDeep, 1.6), 0.0);\n" +
              "float sdShimmer = 0.95 + 0.05 * sin(vFishY * 14.0 + uFishTime * 2.4);\n" +
              "vec3 sdUnder = mix(sdCool * sdShimmer, uFishWater, 0.04 + 0.1 * sdEdge);\n" +
              "sdUnder += sdIriCol * (sdIriRim * (uFishGold > 0.5 ? 0.52 : 0.24) + sdGlint * 0.16);\n" +
              "vec3 sdRimOut = uFishGold > 0.5 ? mix(vec3(1.0, 0.97, 0.82), sdIriCol, 0.35) : vec3(1.0);\n" +
              "sdUnder = mix(sdUnder, sdRimOut, smoothstep(0.6, 0.82, vFishRim));\n" +
              "outgoingLight = mix(sdAir, sdUnder, sdSub);\n" +
              "gl_FragColor = vec4( outgoingLight, diffuseColor.a );");
        };
        m.customProgramCacheKey = function () { return (softKey ? softKey.call(this) : "") + "_fish2"; };
        return m;
      }
      const tailGeoFor = (col) => E.geo("fi.tail2." + col, () => {
        const sh = new THREE.Shape();
        sh.moveTo(0, 0.095);
        sh.quadraticCurveTo(0.22, 0.24, 0.54, 0.39);
        sh.quadraticCurveTo(0.41, 0.17, 0.27, 0.0);
        sh.quadraticCurveTo(0.41, -0.17, 0.54, -0.39);
        sh.quadraticCurveTo(0.22, -0.24, 0, -0.095);
        sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 6 });
        g.translate(0, 0, -0.018);
        g.rotateY(Math.PI / 2);   // thin in X, tall V-forked lobes in Y, extending -Z behind the tail peduncle
        const cc = new THREE.Color(col), tip = cc.clone().lerp(new THREE.Color(0xffffff), 0.25);
        return E.merge([{ g, c: col, f(c, x, y, z) { const k = U.clamp(-z / 0.54, 0, 1); c.copy(cc).lerp(tip, k * 0.65); } }]);
      });
      const bodyGeoFor = (col) => E.geo("fi.body2." + col, () => {
        const cc = new THREE.Color(col), belly = cc.clone().lerp(new THREE.Color(0xfffcf5), 0.72);
        const dark = cc.clone().multiplyScalar(0.68), sheen = cc.clone().lerp(new THREE.Color(0xffffff), 0.36);
        const RINGS = 15, SEGS = 16, vPos = [], vCol = [], idx = [], tmpC = new THREE.Color();
        for (let i = 0; i <= RINGS; i++) {
          const u = i / RINGS, z = 0.62 - u * 1.2;
          let env;
          if (u <= 0.3) env = Math.pow(Math.sin((u / 0.3) * (Math.PI / 2)), 0.72);
          else env = 1;
          const g = Math.max(0, (u - 0.3) / 0.7);
          const rx = Math.max(0.005, 0.27 * env * (1 - 0.8 * Math.pow(g, 1.25)));
          const ry = Math.max(0.005, 0.34 * env * (1 - 0.66 * Math.pow(g, 1.4)));
          const yOff = Math.sin(u * Math.PI) * 0.032;
          for (let j = 0; j <= SEGS; j++) {
            const a = (j / SEGS) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
            const yScale = sa > 0 ? 1.05 : 0.92;
            vPos.push(ca * rx, yOff + sa * ry * yScale, z);
            if (sa > 0.15) tmpC.copy(cc).lerp(dark, Math.min(1, (sa - 0.15) * 0.9));
            else if (sa < -0.15) tmpC.copy(cc).lerp(belly, Math.min(1, (-sa - 0.15) * 1.05));
            else tmpC.copy(cc);
            if (Math.abs(sa) < 0.45) {
              const sc = 0.5 + 0.5 * Math.sin(u * 28 + ca * 3.2);
              tmpC.lerp(sheen, 0.16 * sc);
            }
            if (u > 0.2 && u < 0.28 && sa > -0.45 && sa < 0.4) tmpC.lerp(dark, 0.24);
            vCol.push(tmpC.r, tmpC.g, tmpC.b);
          }
        }
        const stride = SEGS + 1;
        for (let i = 0; i < RINGS; i++) {
          for (let j = 0; j < SEGS; j++) {
            const a = i * stride + j, b = a + stride, c = b + 1, d = a + 1;
            idx.push(a, d, b, d, c, b);
          }
        }
        const loft = new THREE.BufferGeometry();
        loft.setAttribute("position", new THREE.Float32BufferAttribute(vPos, 3));
        loft.setAttribute("color", new THREE.Float32BufferAttribute(vCol, 3));
        loft.setIndex(idx);
        loft.computeVertexNormals();
        const dSh = new THREE.Shape();
        dSh.moveTo(-0.16, 0);
        dSh.quadraticCurveTo(-0.04, 0.25, 0.14, 0.22);
        dSh.quadraticCurveTo(0.24, 0.12, 0.22, 0);
        dSh.closePath();
        const dGeo = new THREE.ExtrudeGeometry(dSh, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1, curveSegments: 5 });
        dGeo.translate(0, 0, -0.013);
        dGeo.rotateY(Math.PI / 2);
        const pSh = new THREE.Shape();
        pSh.moveTo(0, 0);
        pSh.quadraticCurveTo(0.14, 0.08, 0.26, -0.02);
        pSh.quadraticCurveTo(0.18, -0.14, 0, -0.07);
        pSh.closePath();
        const pGeo = new THREE.ExtrudeGeometry(pSh, { depth: 0.02, bevelEnabled: false, curveSegments: 4 });
        pGeo.translate(0, 0, -0.01);
        pGeo.rotateY(Math.PI / 2);
        const darkHex = dark.getHex(), sheenHex = sheen.getHex();
        const P = [
          { g: loft, c: 0xffffff },
          { g: dGeo, c: darkHex, c2: sheenHex, p: [0, 0.27, 0.02] },
          { g: new THREE.TorusGeometry(0.055, 0.018, 5, 10), c: darkHex, p: [0, -0.015, 0.6], s: [1.15, 0.65, 0.8] }
        ];
        [-1, 1].forEach((s) => {
          P.push({ g: pGeo.clone(), c: darkHex, c2: sheenHex, p: [s * 0.21, -0.09, 0.15], r: [0.18, s * 0.58, -s * 0.34] });
          P.push({ g: pGeo.clone(), c: darkHex, c2: sheenHex, p: [s * 0.09, -0.23, -0.07], s: 0.62, r: [0.35, s * 0.35, -s * 0.45] });
          P.push({ g: new THREE.TorusGeometry(0.155, 0.013, 4, 10, Math.PI * 0.7), c: darkHex, p: [s * 0.15, -0.01, 0.25], r: [0.2, s * 1.25, -s * 0.25] });
          P.push({ g: new THREE.SphereGeometry(0.088, 10, 8), c: 0xffffff, p: [s * 0.165, 0.09, 0.37], s: [0.65, 1, 1] });
          P.push({ g: new THREE.SphereGeometry(0.054, 8, 6), c: 0x0e1830, p: [s * 0.205, 0.095, 0.39], s: [0.7, 1, 1] });
          P.push({ g: new THREE.SphereGeometry(0.02, 6, 4), c: 0xffffff, p: [s * 0.232, 0.12, 0.415] });
        });
        pGeo.dispose();
        return E.merge(P);
      });
      function makeFish(i, col, css) {
        const g = new THREE.Group(); g.rotation.order = "YXZ";
        const mat = makeFishMat(col);
        const body = E.mesh(bodyGeoFor(col), mat); body.userData.noShadow = true; body.renderOrder = 3; g.add(body);
        const tail = E.mesh(tailGeoFor(col), mat, 0, 0, -0.56); tail.userData.noShadow = true; tail.renderOrder = 3; g.add(tail);
        g.scale.setScalar(1.5); g.visible = false; ctx.add(g);
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256;
        const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
        tag.center.set(0.5, 0); tag.scale.set(2.5, 1.25, 1); tag.renderOrder = 20 + i; tag.visible = false; ctx.add(tag);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: col === GOLD ? 0xffd23a : 0x3dff6e, transparent: true, opacity: 0, depthWrite: false })); glow.scale.setScalar(3.6); glow.renderOrder = 1; glow.visible = false; ctx.add(glow);
        return { i, g, body, tail, mat, underU: mat.userData.uFishUnder, tag, tex, cv, glow, col, css, ans: null, text: "", tagState: null, mode: "off", x: 0, y: FISH_Y, z: 0, h: 0, hx: 0, hz: 0, ph: 0, sp: 0.35, wig: 0, speed: 0, tx: 0, tz: 0, glowOn: false, num: 0, key: "", sx: -999, sy: -999, wpp: 0.01 };
      }
      const pool = COLS.map((c, i) => makeFish(i, c, CSS[i]));
      const gold = makeFish(9, GOLD, "#e9a300");
      // Sunken Treasure chest visual tucked inside the bonus gold slot (1 merged draw call when active)
      const chestMesh = E.mesh(E.geo("fi.chest", () => {
        const P = [];
        P.push({ g: new THREE.BoxGeometry(0.84, 0.42, 0.54), c: 0x7a4822, c2: 0x995e2f, p: [0, -0.02, 0] });
        P.push({ g: new THREE.CylinderGeometry(0.27, 0.27, 0.84, 10, 1, false, 0, Math.PI), c: 0x8f5528, c2: 0xb27038, p: [0, 0.19, 0], r: [0, 0, Math.PI / 2] });
        [-0.28, 0.28].forEach((x) => {
          P.push({ g: new THREE.BoxGeometry(0.08, 0.46, 0.58), c: 0xf4be2a, c2: 0xffe476, p: [x, 0.0, 0] });
          P.push({ g: new THREE.CylinderGeometry(0.29, 0.29, 0.08, 10, 1, false, 0, Math.PI), c: 0xf4be2a, c2: 0xffe476, p: [x, 0.19, 0], r: [0, 0, Math.PI / 2] });
        });
        P.push({ g: new THREE.BoxGeometry(0.18, 0.2, 0.08), c: 0xffd147, p: [0, 0.14, 0.28] });
        P.push({ g: new THREE.OctahedronGeometry(0.08, 0), c: 0x3ef0d0, p: [0, 0.16, 0.33] });
        return E.merge(P);
      }), gold.mat);
      chestMesh.visible = false; chestMesh.userData.noShadow = true; chestMesh.renderOrder = 3; gold.g.add(chestMesh);
      // Silly Old Boot gag prop (1 merged draw call, visible only during the miss gag)
      const oldBoot = E.mesh(E.geo("fi.boot", () => {
        const P = [];
        P.push({ g: new THREE.BoxGeometry(0.42, 0.1, 0.78), c: 0x262933, p: [0, 0.05, 0.12] });
        P.push({ g: new THREE.SphereGeometry(0.22, 10, 8), c: 0x5c4232, c2: 0x735440, p: [0, 0.18, 0.28], s: [0.95, 0.78, 1.3] });
        P.push({ g: new THREE.CylinderGeometry(0.21, 0.19, 0.62, 10), c: 0x5c4232, c2: 0x6e503d, p: [0, 0.42, -0.08], r: [-0.14, 0, 0] });
        P.push({ g: new THREE.TorusGeometry(0.21, 0.065, 6, 12), c: 0x99806a, c2: 0xc2aa92, p: [0, 0.71, -0.12], r: [Math.PI / 2 - 0.14, 0, 0] });
        P.push({ g: new THREE.BoxGeometry(0.36, 0.1, 0.24), c: 0x262933, p: [0, 0.02, -0.14] });
        return E.merge(P);
      }), makeFishMat(0x5c4232, false));
      oldBoot.scale.setScalar(1.1); oldBoot.visible = false; oldBoot.userData.noShadow = true; oldBoot.renderOrder = 3; ctx.add(oldBoot);
      const bootProxy = { g: oldBoot, x: HOLE.x, y: FISH_Y, z: HOLE.z, h: 0 };
      const all = pool.concat([gold]);
      // keyboard: the highlighted fish, and whether to show the number keys (a mouse-and-keyboard machine, or once a key is used)
      let hi = null, keys = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
      function setTag(o, text, state) {
        const num = keys ? o.num : 0, key = [text, state, num, o === hi].join("|");
        if (o.key === key) return;
        o.key = key; o.text = text; o.tagState = state; drawTag(o.cv.getContext("2d"), text, o.css, state, num, o === hi); o.tex.needsUpdate = true;
      }
      const redraw = (o) => { if (o && o.tagState != null) setTag(o, o.text, o.tagState); };
      function highlight(o) { const old = hi; hi = o; redraw(old); redraw(o); }
      // a caught fish peeks out of the bucket
      const peek = new THREE.Group(); peek.rotation.order = "YXZ";
      const peekBody = E.mesh(bodyGeoFor(COLS[0]), E.vmat()); peekBody.scale.setScalar(0.62); peek.add(peekBody);
      const peekTail = E.mesh(tailGeoFor(COLS[0]), E.vmat(), 0, 0, -0.35); peekTail.scale.setScalar(0.62); peek.add(peekTail);
      peek.position.set(BUCKET.x, 0.72, BUCKET.z); peek.rotation.set(-1.15, 0.6, 0); peek.visible = false; ctx.add(peek);

      /* ===== particles (one Points draw call: droplets, star sparkles, aurora motes, embers, and rising bubbles) ===== */
      const PN = 160, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pA = new Float32Array(PN), pSz = new Float32Array(PN), pStyle = new Float32Array(PN), pV = new Float32Array(PN * 3), pL = new Float32Array(PN), pM = new Float32Array(PN), pG = new Float32Array(PN), pKind = new Uint8Array(PN);
      for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -50;
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute("pcol", new THREE.BufferAttribute(pCol, 3));
      pGeo.setAttribute("alpha", new THREE.BufferAttribute(pA, 1)); pGeo.setAttribute("psize", new THREE.BufferAttribute(pSz, 1));
      pGeo.setAttribute("pstyle", new THREE.BufferAttribute(pStyle, 1));
      const pts = new THREE.Points(pGeo, new THREE.ShaderMaterial({
        uniforms: { uScale: E.uPointScale || { value: 600 } }, transparent: true, depthWrite: false,
        vertexShader: "uniform float uScale; attribute vec3 pcol; attribute float alpha; attribute float psize; attribute float pstyle; varying vec3 vC; varying float vA; varying float vS;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(64.0, psize * uScale / max(0.1, -mv.z)); vC = pcol; vA = alpha; vS = pstyle; }",
        fragmentShader:
          "varying vec3 vC; varying float vA; varying float vS;\n" +
          "void main(){\n" +
          "  vec2 d = gl_PointCoord - 0.5;\n" +
          "  float r = length(d) * 2.0;\n" +
          "  if (r > 1.0) discard;\n" +
          "  if (vS > 1.5) {\n" +
          "    float diam = 1.0 - smoothstep(0.18, 1.0, (abs(d.x) + abs(d.y)) * 2.0);\n" +
          "    float core = 1.0 - smoothstep(0.0, 0.45, r);\n" +
          "    gl_FragColor = vec4(mix(vC, vec3(1.0), core * 0.8), vA * max(diam, core * 0.85));\n" +
          "  } else if (vS > 0.5) {\n" +
          "    float ax = abs(d.x) * 2.0; float ay = abs(d.y) * 2.0;\n" +
          "    float ray = max((1.0 - smoothstep(0.0, 0.16, ay)) * (1.0 - smoothstep(0.0, 1.0, ax)), (1.0 - smoothstep(0.0, 0.16, ax)) * (1.0 - smoothstep(0.0, 1.0, ay)));\n" +
          "    float core = 1.0 - smoothstep(0.0, 0.42, r);\n" +
          "    gl_FragColor = vec4(mix(vC, vec3(1.0), core * 0.9), vA * max(ray, core));\n" +
          "  } else {\n" +
          "    float rim = 1.0 - smoothstep(0.35, 1.0, r);\n" +
          "    float spec = 1.0 - smoothstep(0.0, 0.38, length(d - vec2(-0.14, -0.14)) * 2.2);\n" +
          "    vec3 col = mix(vC, vec3(1.0), clamp(spec * 0.85 + (1.0 - smoothstep(0.0, 0.5, r)) * 0.45, 0.0, 1.0));\n" +
          "    gl_FragColor = vec4(col, vA * rim);\n" +
          "  }\n" +
          "}"
      }));
      pts.frustumCulled = false; pts.renderOrder = 8; ctx.add(pts);
      let pAlive = 0, pNext = 0;
      const PCOL = { splash: [0.70, 0.92, 1], mist: [0.90, 0.98, 1], sparkle: [1, 0.84, 0.28], green: [0.45, 1, 0.55], bubble: [0.78, 0.94, 1], auroraA: [0.35, 0.98, 0.85], auroraB: [1, 0.86, 0.34], auroraC: [1, 0.62, 0.86], ember: [1, 0.72, 0.28] };
      const AURORA_KINDS = ["auroraA", "auroraB", "auroraC"];
      function burst(x, y, z, n, kind) {
        const count = Math.max(1, Math.round(n * burstScale()));
        const c = PCOL[kind] || PCOL.splash;
        const isSpark = kind === "sparkle" || kind === "green" || kind === "mist";
        const isAurora = kind === "auroraA" || kind === "auroraB" || kind === "auroraC";
        const isEmber = kind === "ember";
        for (let k = 0; k < count; k++) {
          const i = pNext; pNext = (pNext + 1) % PN; const a = Math.random() * 6.283;
          const out = isEmber ? U.rand(0.08, 0.28) : kind === "splash" ? U.rand(0.65, 1.85) : U.rand(0.8, 2.35);
          const up = isEmber ? U.rand(0.45, 0.95) : kind === "splash" ? U.rand(2.6, 4.7) : U.rand(0.6, 2.7);
          pKind[i] = isEmber ? 2 : 0;
          pStyle[i] = isAurora ? (Math.random() < 0.55 ? 2 : 1) : isSpark ? 1 : isEmber ? 2 : 0;
          pPos[i * 3] = x + (isEmber ? U.rand(-0.18, 0.18) : 0); pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z + (isEmber ? U.rand(-0.18, 0.18) : 0);
          pV[i * 3] = Math.cos(a) * out; pV[i * 3 + 1] = up; pV[i * 3 + 2] = Math.sin(a) * out;
          const w = Math.random() * 0.32; pCol[i * 3] = c[0] + (1 - c[0]) * w; pCol[i * 3 + 1] = c[1] + (1 - c[1]) * w; pCol[i * 3 + 2] = c[2] + (1 - c[2]) * w;
          pM[i] = pL[i] = isEmber ? U.rand(1.1, 1.9) : kind === "splash" ? U.rand(0.55, 0.95) : U.rand(0.85, 1.45);
          pSz[i] = isEmber ? U.rand(0.11, 0.19) : isAurora ? U.rand(0.18, 0.32) : kind === "splash" ? U.rand(0.13, 0.25) : U.rand(0.16, 0.30);
          pG[i] = isEmber ? -0.12 : kind === "splash" ? 10 : isAurora ? 1.4 : 2.2;
          pA[i] = isEmber ? 0.72 : 1;
        }
        pAlive = Math.max(pAlive, 2.0);
      }
      function splashArc(x, y, z, tx, tz, n) {
        const count = Math.max(2, Math.round(n * burstScale()));
        const dx = tx - x, dz = tz - z, baseA = Math.atan2(dz, dx);
        for (let k = 0; k < count; k++) {
          const i = pNext; pNext = (pNext + 1) % PN;
          const frac = k / count, isStar = k % 4 === 0;
          const a = baseA + (frac - 0.5) * 1.4 + U.rand(-0.18, 0.18);
          const spd = U.rand(1.2, 2.9), up = U.rand(3.0, 5.2);
          const c = isStar ? PCOL.mist : PCOL.splash;
          pKind[i] = 0; pStyle[i] = isStar ? 1 : 0;
          pPos[i * 3] = x + Math.cos(a) * 0.12; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z + Math.sin(a) * 0.12;
          pV[i * 3] = Math.cos(a) * spd; pV[i * 3 + 1] = up; pV[i * 3 + 2] = Math.sin(a) * spd;
          const w = Math.random() * 0.3; pCol[i * 3] = c[0] + (1 - c[0]) * w; pCol[i * 3 + 1] = c[1] + (1 - c[1]) * w; pCol[i * 3 + 2] = c[2] + (1 - c[2]) * w;
          pM[i] = pL[i] = isStar ? U.rand(0.5, 0.85) : U.rand(0.65, 1.05);
          pSz[i] = isStar ? U.rand(0.18, 0.28) : U.rand(0.13, 0.24);
          pG[i] = isStar ? 6.5 : 10.5; pA[i] = 1;
        }
        pAlive = Math.max(pAlive, 1.8);
      }
      function spawnBubble(x, y, z, n) {
        const c = PCOL.bubble;
        for (let k = 0; k < (n || 1); k++) {
          const i = pNext; pNext = (pNext + 1) % PN;
          pKind[i] = 1; pStyle[i] = 0;
          pPos[i * 3] = x + U.rand(-0.18, 0.18); pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z + U.rand(-0.18, 0.18);
          pV[i * 3] = U.rand(-0.08, 0.08); pV[i * 3 + 1] = U.rand(0.28, 0.52); pV[i * 3 + 2] = U.rand(-0.08, 0.08);
          pCol[i * 3] = c[0]; pCol[i * 3 + 1] = c[1]; pCol[i * 3 + 2] = c[2];
          pM[i] = pL[i] = U.rand(1.1, 1.8); pSz[i] = U.rand(0.08, 0.15); pG[i] = -0.4; pA[i] = 0.55;
        }
        pAlive = Math.max(pAlive, 1.9);
      }
      function updateParticles(dt, t) {
        if (pAlive <= 0) return; pAlive -= dt;
        for (let i = 0; i < PN; i++) {
          if (pL[i] <= 0) continue;
          pL[i] -= dt;
          if (pL[i] <= 0) { pA[i] = 0; pPos[i * 3 + 1] = -50; continue; }
          if (pKind[i] === 1) {
            pV[i * 3 + 1] = Math.min(0.75, pV[i * 3 + 1] - pG[i] * dt);
            pPos[i * 3] += (pV[i * 3] + Math.sin(t * 4.5 + i * 1.7) * 0.14) * dt;
            pPos[i * 3 + 1] += pV[i * 3 + 1] * dt;
            pPos[i * 3 + 2] += (pV[i * 3 + 2] + Math.cos(t * 3.8 + i * 2.3) * 0.14) * dt;
            const inHole = Math.hypot(pPos[i * 3] - HOLE.x, pPos[i * 3 + 2] - HOLE.z) < HOLE_R * 0.85;
            const capY = inHole ? ICE_Y + 0.02 : ICE_Y - 0.03;
            if (pPos[i * 3 + 1] >= capY) { pPos[i * 3 + 1] = capY; pL[i] = Math.min(pL[i], 0.14); }
            pA[i] = Math.min(1, pL[i] / pM[i] * 1.6) * 0.55;
          } else if (pKind[i] === 2) {
            pV[i * 3 + 1] = Math.min(0.95, pV[i * 3 + 1] - pG[i] * dt);
            pPos[i * 3] += (pV[i * 3] + Math.sin(t * 2.8 + i) * 0.18) * dt;
            pPos[i * 3 + 1] += pV[i * 3 + 1] * dt;
            pPos[i * 3 + 2] += (pV[i * 3 + 2] + Math.cos(t * 2.2 + i * 1.3) * 0.18) * dt;
            pA[i] = Math.min(1, pL[i] / pM[i] * 1.5) * (0.45 + 0.25 * Math.sin(t * 5 + i * 2.1));
          } else {
            pV[i * 3 + 1] -= pG[i] * dt;
            pPos[i * 3] += pV[i * 3] * dt; pPos[i * 3 + 1] += pV[i * 3 + 1] * dt; pPos[i * 3 + 2] += pV[i * 3 + 2] * dt;
            if (pPos[i * 3 + 1] < ICE_Y) { pPos[i * 3 + 1] = ICE_Y; pV[i * 3 + 1] *= -0.25; }
            pA[i] = Math.min(1, pL[i] / pM[i] * 1.6) * (pStyle[i] > 0.5 ? (0.78 + 0.22 * Math.sin(t * 14 + i * 3.1)) : 1);
          }
        }
        pGeo.attributes.position.needsUpdate = true; pGeo.attributes.alpha.needsUpdate = true; pGeo.attributes.pcol.needsUpdate = true; pGeo.attributes.psize.needsUpdate = true; pGeo.attributes.pstyle.needsUpdate = true;
      }
      // ripple rings on the hole
      const ripples = [0, 1].map(() => { const m = E.mesh(E.geo("fi.ring", () => new THREE.RingGeometry(0.42, 0.5, 32)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), HOLE.x, ICE_Y + 0.01, HOLE.z); m.rotation.x = -Math.PI / 2; m.renderOrder = 4; m.visible = false; ctx.add(m); return { m, t: 1 }; });
      let ripI = 0;
      /* ===== catch moment: "+N" coin pop over the bucket and a short camera push-in ===== */
      const popTex = {};
      function popTexFor(n) {
        return popTex[n] || (popTex[n] = E.canvasTex(256, 128, (g) => {
          g.font = "800 84px SDDigits, Sniglet, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
          g.fillStyle = "#ffcf3a"; g.strokeStyle = "#1d2b4f"; g.lineWidth = 7;
          g.beginPath(); g.arc(56, 64, 36, 0, Math.PI * 2); g.fill(); g.stroke();
          g.fillStyle = "#fff3b8"; g.beginPath(); g.arc(56, 64, 21, 0, Math.PI * 2); g.fill();
          const t = ctx.money(n); g.lineWidth = 12; g.strokeText(t, 172, 68, 150); g.fillStyle = "#ffd447"; g.fillText(t, 172, 68, 150);
        }));
      }
      const pop = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
      pop.center.set(0.5, 0); pop.visible = false; pop.renderOrder = 30; ctx.add(pop);
      let popT = 1;
      function coinPop(n) { pop.material.map = popTexFor(n); pop.material.needsUpdate = true; popT = 0; pop.visible = true; }
      function updatePop(dt) {
        if (!pop.visible) return;
        popT = Math.min(1, popT + dt / 1.5); const k = popT, s = 0.8 * Math.min(1, k / 0.12) * (1 + 0.18 * Math.sin(Math.min(1, k / 0.25) * Math.PI));
        pop.scale.set(s * 2, s, 1); pop.position.set(BUCKET.x, 1.0 + k * 0.9, BUCKET.z);
        pop.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; if (k >= 1) pop.visible = false;
      }
      /** Push the camera in on the kid + bucket for a catch; back out to the pond view with pushOut(). */
      function pushIn() {
        const mx = (KID.x + BUCKET.x) / 2 + 0.35, mz = (KID.z + BUCKET.z) / 2, k = E.reduceMotion ? 0.35 : 0.62;
        E.camSpeed = 2.6;
        ctx.camera([CAM[0] + (mx - CAM[0]) * k, CAM[1] + (1.1 - CAM[1]) * k, CAM[2] + (mz + 1 - CAM[2]) * k], [LOOK[0] + (mx - LOOK[0]) * k, LOOK[1] + (1.6 - LOOK[1]) * k, LOOK[2] + (mz - LOOK[2]) * k]);
      }
      function pushOut() { E.camSpeed = 3; ctx.camera(CAM, LOOK); }
      function ripple(x, z, colHex) { const r = ripples[ripI]; ripI = (ripI + 1) % ripples.length; r.t = 0; r.m.position.x = x; r.m.position.z = z; r.m.material.color.setHex(colHex || 0xeaf7ff); r.m.visible = true; holePulse(); }

      /* ===== tweens (events only allocate; the loop does not) ===== */
      const tweens = [];
      function tween(dur, fn) { return new Promise((res) => tweens.push({ t: 0, dur, fn, res })); }
      function runTweens(dt) {
        for (let i = tweens.length - 1; i >= 0; i--) {
          const w = tweens[i]; w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(k);
          if (k >= 1) { tweens.splice(i, 1); w.res(); }
        }
      }

      /* ===== line / bobber / squash-stretch bounce state ===== */
      let lineState = "up", bobDip = 0, bobT = 0, rodDip = 0, tension = 0, nibbleDur = 1, lastNibDip = -1;
      let kidBounceT = -1, kidBounceDur = 0.65, kidBounceAmp = 1, peekBounceT = -1;
      const bobP = new THREE.Vector3(), hookP = new THREE.Vector3(HOLE.x, FISH_Y + 0.05, HOLE.z), dropFrom = new THREE.Vector3();
      let flyFish = null;
      function triggerKidBounce(big) {
        kidBounceT = 0;
        kidBounceDur = big ? 0.78 : 0.64;
        kidBounceAmp = isReduced() ? 0.25 : isCalm() ? 0.45 : (big ? 1.22 : 1.0);
      }
      function dropLine() {
        if (lineState !== "up") return;
        lineState = "dropping"; dropFrom.copy(bobP); sfx("whoosh");
        tween(0.6, (k) => {
          bobP.set(dropFrom.x + (HOLE.x - dropFrom.x) * k, dropFrom.y + (ICE_Y + 0.02 - dropFrom.y) * k + Math.sin(k * Math.PI) * 0.6, dropFrom.z + (HOLE.z - dropFrom.z) * k);
        }).then(() => { lineState = "down"; sfx("splash"); burst(HOLE.x, ICE_Y + 0.05, HOLE.z, 12, "splash"); ripple(HOLE.x, HOLE.z); onLineDown(); });
      }

      /* ===== fish movement ===== */
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      function startFish(o, ans, home) {
        o.ans = ans; o.hx = home[0]; o.hz = home[1]; o.ph = U.rand(0, 6.28); o.sp = U.rand(0.28, 0.4) * (Math.random() < 0.5 ? 1 : -1);
        // swim in from the side of the pond nearest the home, at the home's depth (the far band stays clear)
        const R = POND - 0.8, hz = U.clamp(home[1], -R * 0.8, R * 0.8); o.z = hz; o.x = (home[0] < 0 ? -1 : 1) * Math.sqrt(R * R - hz * hz); o.y = FISH_Y; o.h = Math.atan2(home[0] - o.x, home[1] - o.z);
        o.mode = "home"; o.underU.value = 1; o.g.visible = true; o.tag.visible = true; o.g.rotation.set(0, o.h, 0); o.glowOn = false; o.glow.visible = false;
      }
      function steer(o, dt, tx, tz, maxSp, turn) {
        const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
        if (d > 0.02) o.h += U.clamp(wrap(Math.atan2(dx, dz) - o.h), -turn * dt, turn * dt);
        const want = Math.min(maxSp, d * 1.6), face = Math.cos(wrap(Math.atan2(dx, dz) - o.h));
        o.speed += (want * Math.max(0.25, face) - o.speed) * Math.min(1, dt * (o.mode === "lure" || o.mode === "cross" ? 5.5 : 3));
        o.x += Math.sin(o.h) * o.speed * dt; o.z += Math.cos(o.h) * o.speed * dt;
        return d;
      }
      function updateFish(o, dt, t) {
        if (o.mode === "off") return;
        let wigRate = 5;
        if (o.mode === "home") {
          o.ph += dt * o.sp; steer(o, dt, o.hx + Math.cos(o.ph) * 0.9, o.hz + Math.sin(o.ph * 2) * 0.35, 1.6, 2.0); o.y = FISH_Y + Math.sin(t * 1.3 + o.i) * 0.04;
        } else if (o.mode === "lure") {
          const d = steer(o, dt, HOLE.x, HOLE.z, o === gold ? 6.8 : 5.0, 5.5); o.y += (FISH_Y - 0.05 - o.y) * Math.min(1, dt * 3.5); wigRate = 13;
          if (d < 0.55) { o.mode = "nibble"; onArrive(o); }
        } else if (o.mode === "nibble") {
          const k = Math.sin(t * 6) * 0.06; o.x += (HOLE.x - Math.sin(o.h) * (0.5 + k) - o.x) * Math.min(1, dt * 4); o.z += (HOLE.z - Math.cos(o.h) * (0.5 + k) - o.z) * Math.min(1, dt * 4); o.speed = 0.2; wigRate = 7;
        } else if (o.mode === "away" || o.mode === "cross") {
          const isCross = o.mode === "cross";
          const d = steer(o, dt, o.tx, o.tz, isCross ? 3.5 : 2.4, isCross ? 3.4 : 2.2); wigRate = isCross ? 12 : 8;
          if (d < 0.6) { if (isCross) onGoldEscaped(); hideFish(o); return; }
        } else if (o.mode === "held") { wigRate = 22; }
        const wantUnder = (o.mode !== "catch" && (o.mode !== "held" || o.y <= ICE_Y + 0.02)) ? 1 : 0;
        o.underU.value += (wantUnder - o.underU.value) * Math.min(1, dt * 10);
        o.wig += dt * (wigRate + o.speed * 4);
        if (o === gold && goldKind === "treasure") {
          o.tail.rotation.y = 0; o.body.rotation.y = 0;
          if (o.mode !== "held") o.g.rotation.set(Math.sin(t * 2.5) * 0.06, o.h, Math.cos(t * 2.1) * 0.08);
        } else {
          o.tail.rotation.y = Math.sin(o.wig) * (o.mode === "held" ? 0.7 : 0.45); o.body.rotation.y = -Math.sin(o.wig) * 0.06;
          if (o.mode !== "held") o.g.rotation.set(0, o.h, 0);
        }
        o.g.position.set(o.x, o.y, o.z);
        o.tag.position.set(o.x, Math.max(o.y, ICE_Y) + (o.y > ICE_Y ? 0.6 : 0.28), o.z);
        if (o.glowOn) {
          o.glow.renderOrder = o.y > ICE_Y ? 4 : 1;
          o.glow.position.set(o.x, o.y + 0.04, o.z);
          const calm = isReduced() || isCalm();
          if (o === gold) {
            const gMix = 0.5 + 0.5 * Math.sin(t * (calm ? 1.4 : 3.2));
            o.glow.material.color.copy(goldGlowTmp.copy(GOLD_GLOW_A).lerp(GOLD_GLOW_B, gMix * 0.34));
            o.glow.scale.setScalar(3.6 + Math.sin(t * (calm ? 1.2 : 3.6)) * (calm ? 0.12 : 0.34));
          }
          o.glow.material.opacity = (o.y > ICE_Y ? 0.72 : 0.58) + Math.sin(t * (calm ? 2.2 : 5)) * (calm ? 0.1 : 0.22);
        }
      }
      function hideFish(o) {
        o.mode = "off"; o.g.visible = false; o.tag.visible = false; o.glow.visible = false; o.glowOn = false; o.g.rotation.set(0, 0, 0);
        if (o === gold) { gold.body.visible = true; gold.tail.visible = true; chestMesh.visible = false; }
      }
      function glow(o, on) { o.glowOn = on; o.glow.visible = on; if (!on) o.glow.material.opacity = 0; }

      /* ===== answer-tag layout: same screen size for every tag, never under the banner, never overlapping ===== */
      const TAG_Y = ICE_Y + 0.28;                       // tag anchor height while the fish is under the ice
      const lay = { th: 64, tw: 128, top: 200, bottom: 600, left: 80, right: 1200, pxZ: 0.03, meas: 0 };
      const scr = { x: 0, y: 0, behind: false };
      function toScr(x, y, z) { tv2.set(x, y, z); return E.toScreen(tv2, scr); }   // fills scr (no allocation)
      /** Free band for tag anchors (bottom-centre of a tag), from the live banner and screen size. No allocations. */
      function measureBand() {
        const W = window.innerWidth, H = window.innerHeight, b = document.getElementById("banner");
        lay.th = U.clamp(Math.round(H * 0.085), 54, 104); lay.tw = lay.th * 2;
        let top = 100;                                                     // below the HUD chips
        if (b && b.classList.contains("show") && b.offsetHeight) top = Math.max(top, b.offsetTop + b.offsetHeight + 40);   // offsetTop ignores the slide-in transform
        lay.bottom = H - (H < 520 ? 80 : Math.max(130, H * 0.17));         // above the action buttons (a phone on its side needs the room)
        lay.top = Math.min(top + lay.th, lay.bottom - 40);
        lay.left = 16 + lay.tw / 2; lay.right = W - 16 - lay.tw / 2;
        const a = toScr(0, TAG_Y, 0).y, c = toScr(0, TAG_Y, 2).y;
        lay.pxZ = c - a > 1 ? 2 / (c - a) : 0.03;
      }
      /** World point on the tag plane under screen point (sx, sy) -> out[0], out[1] (x, z). */
      function unproject(sx, sy, out) {
        tv2.set(sx / window.innerWidth * 2 - 1, 1 - sy / window.innerHeight * 2, 0.5).unproject(E.camera).sub(E.camera.position);
        const k = (TAG_Y - E.camera.position.y) / (tv2.y || -1e-4);
        out[0] = E.camera.position.x + tv2.x * k; out[1] = E.camera.position.z + tv2.z * k; return out;
      }
      const homeXZ = [[0, 0], [0, 0], [0, 0], [0, 0]];
      function homesFor(n) {
        measureBand();
        const idx = n <= 2 ? [0, 1] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
        U.shuffle(idx);
        for (let i = 0; i < n; i++) {
          const sl = SLOTS[idx[i]], hm = homeXZ[i]; unproject(lay.left + (lay.right - lay.left) * sl[0], lay.top + (lay.bottom - lay.top) * sl[1], hm);
          const r = Math.hypot(hm[0], hm[1]), rMax = POND - 2.2; if (r > rMax) { hm[0] *= rMax / r; hm[1] *= rMax / r; }   // stay off the snowy rim
        }
        return homeXZ;
      }
      const movable = (o) => o.mode === "home" || o.mode === "cross";
      const laidOut = (o) => o.tag.visible && o.mode !== "off" && o.mode !== "away" && o.mode !== "held";
      function project(o, tanH, H) {
        tv2.copy(o.tag.position).applyMatrix4(E.camera.matrixWorldInverse);
        o.wpp = 2 * Math.max(0.5, -tv2.z) * tanH / H;                    // world units per screen px at this depth
        const wh = lay.th * o.wpp * (o === hi ? 1.12 : 1); o.tag.scale.set(wh * 2, wh, 1);
        toScr(o.tag.position.x, o.tag.position.y, o.tag.position.z); o.sx = scr.x; o.sy = scr.y;
      }
      function layoutTags(dt) {
        lay.meas -= dt; if (lay.meas <= 0) { lay.meas = 0.5; measureBand(); }
        const H = window.innerHeight, tanH = Math.tan(E.camera.fov * Math.PI / 360);
        for (let i = 0; i < all.length; i++) {
          const o = all[i]; if (!o.tag.visible) continue;
          project(o, tanH, H);
          if (o.mode === "away" && o.sy < lay.top) o.tag.visible = false;   // a leaving fish takes its tag away before the banner
        }
        for (let it = 0; it < 2; it++) {
          let moved = false;
          for (let i = 0; i < all.length; i++) {
            const o = all[i]; if (!laidOut(o)) continue;
            const x0 = o.x, z0 = o.z;
            // out of the far band (under the banner). Not a fish on its way to the hook: under a tall banner the hole itself
            // is in that band, and a fish held out of it would never arrive (the round then stood still for good)
            if (o.sy < lay.top && o.mode !== "lure" && o.mode !== "nibble") o.z += (lay.top - o.sy) * lay.pxZ;
            if (o.mode === "home") {                                                     // (the golden fish may cross the whole screen)
              if (o.sy > lay.bottom) o.z -= (o.sy - lay.bottom) * lay.pxZ;
              if (o.sx < lay.left) o.x += (lay.left - o.sx) * o.wpp; else if (o.sx > lay.right) o.x -= (o.sx - lay.right) * o.wpp;
            }
            for (let j = i + 1; j < all.length; j++) {
              const p = all[j]; if (!laidOut(p)) continue;
              const ma = movable(o), mb = movable(p); if (!ma && !mb) continue;
              const fa = ma && mb ? 0.5 : ma ? 1 : 0, fb = 1 - fa;
              // keep the fish themselves apart
              let dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
              if (d < MIN_GAP) {
                if (d < 1e-3) { dx = o.i < p.i ? -1 : 1; dz = 0; d = 1; }
                const push = (MIN_GAP - d) / d; o.x += dx * push * fa; o.z += dz * push * fa; p.x -= dx * push * fb; p.z -= dz * push * fb;
              }
              // and their tags (screen rects) apart, along the axis that needs the smaller move
              const ox = lay.tw + TAG_GAP - Math.abs(o.sx - p.sx), oy = lay.th + TAG_GAP - Math.abs(o.sy - p.sy);
              if (ox > 0 && oy > 0) {
                if (ox <= oy * 1.6) { const s = o.sx < p.sx ? -1 : 1, w = ox * (o.wpp + p.wpp) / 2; o.x += s * w * fa; p.x -= s * w * fb; }
                else { const s = o.sy < p.sy ? -1 : 1, w = oy * lay.pxZ; o.z += s * w * fa; p.z -= s * w * fb; }
              }
            }
            if (o.x !== x0 || o.z !== z0) moved = true;
          }
          if (!moved) break;
          for (let i = 0; i < all.length; i++) { const o = all[i]; if (!laidOut(o)) continue; place(o); project(o, tanH, H); }
        }
      }
      function place(o) {
        o.g.position.x = o.x; o.g.position.z = o.z; o.tag.position.x = o.x; o.tag.position.z = o.z;
        if (o.glowOn) { o.glow.position.x = o.x; o.glow.position.z = o.z; }
      }

      /* ===== the kid rig: kid.poseHook, so it runs at the end of kid.update (the engine runs updaters newest-first, so
         ctx.every would be overwritten by the kid's own pose). Sitting legs, arms on the rod, rod, bobber and line. ===== */
      function rig(dt) {
        const t = E.time;
        // sitting pose (kid.update has already run this frame; override legs, and arms while holding the rod)
        if (kid.legs && kid.legs[0] && kid.legs[1]) { kid.legs[0].rotation.x = kid.legs[1].rotation.x = -1.2; }
        if (kid.arms && kid.arms[0] && kid.arms[1] && !kid.act) { kid.arms[0].rotation.set(-0.95 + rodDip * 0.3, 0, 0.42); kid.arms[1].rotation.set(-0.85 + rodDip * 0.3, 0, -0.52); }
        if (kid.solve) kid.solve();   // bend elbows now so the mitten position below is this frame's
        // rod: grip in the right mitten, tip over the hole (anticipatory flex before bite, damped under reduceMotion/calmMode)
        const hand = kid.hands && (kid.hands[-1] || kid.hands[1]);
        if (hand) hand.getWorldPosition(handW); else handW.set(KID.x + 0.3, 0.9, KID.z + 0.3);
        const calm = isCalm(), red = isReduced(), mot = red ? 0.2 : calm ? 0.5 : 1;
        const nibProg = (phase === "nibble" && nibbleFish) ? U.clamp(1 - nibbleT / Math.max(0.1, nibbleDur), 0, 1) : 0;
        const wantTension = phase === "bite" ? 1 : (phase === "nibble" && nibbleFish) ? U.clamp(0.25 + nibProg * 0.72, 0, 1) : flyFish ? 0.85 : 0;
        tension += (wantTension - tension) * Math.min(1, dt * 8);
        const wantRod = phase === "bite" ? 1 : phase === "reel" ? -0.65 : (phase === "nibble" && nibbleFish) ? 0.18 + nibProg * 0.22 : 0;
        rodDip += (wantRod - rodDip) * Math.min(1, dt * 6);
        const tremor = phase === "bite" ? Math.sin(t * 30) * 0.05 * mot : (phase === "nibble" && nibProg > 0.6) ? Math.sin(t * 22) * 0.018 * mot : 0;
        rod.position.copy(handW);
        tv.set(HOLE.x - 0.15, 1.75 - rodDip * 0.55 + tremor, HOLE.z - 0.1); rod.lookAt(tv);
        rod.updateMatrixWorld(); tipW.set(0, 0, ROD_L); rod.localToWorld(tipW);
        // bobber: anticipatory dip-wobble taps + taut hold right before strike
        bobT += dt;
        let bobTiltZ = 0, bobTiltX = 0;
        if (flyFish) { bobP.set(flyFish.x + Math.sin(flyFish.h) * 0.5, flyFish.y + 0.1, flyFish.z + Math.cos(flyFish.h) * 0.5); }
        else if (lineState === "up") { bobP.set(tipW.x, tipW.y - 0.65, tipW.z); bobP.x += Math.sin(t * 1.7) * 0.04 * mot; }
        else if (lineState === "down") {
          bobDip += ((phase === "bite" ? 1 : 0) - bobDip) * Math.min(1, dt * 10);
          let tw = 0, wob = 0;
          if (phase === "nibble" && nibbleFish) {
            if (nibProg < 0.72) {
              const s = Math.sin(nibProg * Math.PI * 4.5);
              tw = Math.max(0, s) * (0.065 + nibProg * 0.045) * (red ? 0.45 : calm ? 0.7 : 1);
              wob = Math.sin(t * 16) * 0.025 * mot;
              const dipIdx = Math.floor(nibProg * 2.5);
              if (dipIdx !== lastNibDip && s > 0.7 && !red) { lastNibDip = dipIdx; ripple(HOLE.x, HOLE.z, 0xd8f3ff); }
            } else {
              // dramatic poised pre-bite sink before strike
              tw = 0.095 * (red ? 0.5 : calm ? 0.75 : 1);
              wob = Math.sin(t * 24) * 0.012 * mot;
            }
          } else { lastNibDip = -1; }
          bobP.set(HOLE.x + (phase === "bite" ? Math.sin(t * 25) * 0.04 * mot : wob), ICE_Y + 0.02 + Math.sin(t * 2) * 0.015 * mot - tw - bobDip * 0.17, HOLE.z + (phase === "nibble" ? wob * 0.4 : 0));
          bobTiltZ = Math.sin(t * (phase === "nibble" ? 8.5 : 1.8)) * (phase === "nibble" ? 0.24 : 0.12) * mot + (phase === "bite" ? 0.28 * mot : 0);
          bobTiltX = (phase === "nibble" ? Math.cos(t * 7.2) * 0.18 : 0) * mot;
        }
        bob.position.copy(bobP);
        bob.rotation.set(bobTiltX, 0, bobTiltZ);
        // line: rod tip -> bobber (pulls taut + warm tension cue before bite) -> hook
        const sag = lineState === "up" ? 0 : flyFish ? 0.04 : (0.35 - 0.30 * tension);
        if (line.material) {
          const tenseCol = calm ? LINE_COL_CALM : LINE_COL_TENSE;
          lineColTmp.copy(LINE_COL_IDLE).lerp(phase === "bite" ? (calm ? LINE_COL_CALM : LINE_COL_BITE) : tenseCol, tension * (phase === "bite" ? 0.9 : 0.72));
          line.material.color.copy(lineColTmp);
          line.material.opacity = 0.82 + tension * 0.16;
        }
        for (let i = 0; i < 9; i++) { const s = i / 8; linePos[i * 3] = tipW.x + (bobP.x - tipW.x) * s; linePos[i * 3 + 1] = tipW.y + (bobP.y + 0.18 - tipW.y) * s - Math.sin(s * Math.PI) * sag; linePos[i * 3 + 2] = tipW.z + (bobP.z - tipW.z) * s; }
        if (lineState === "down" && !flyFish) { hookP.set(HOLE.x, FISH_Y + 0.05, HOLE.z); } else hookP.copy(bobP);
        for (let i = 9; i < LN; i++) { const s = (i - 8) / 3; linePos[i * 3] = bobP.x + (hookP.x - bobP.x) * s; linePos[i * 3 + 1] = bobP.y + (hookP.y - bobP.y) * s; linePos[i * 3 + 2] = bobP.z + (hookP.z - bobP.z) * s; }
        lineGeo.attributes.position.needsUpdate = true;
      }
      kid.poseHook = (k, dt) => { if (ctx.alive) rig(dt); };
      /** Game over (or left early): answer tags gone, the rod laid on the ice by the seat, line packed away, and the kid
          standing in front of the bucket seat, so the results cheer has free hands and nobody stands on the bucket. */
      let stood = false;
      function standUp() {
        if (stood) return; stood = true;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
        kid.poseHook = null; kid.root.position.y = 0; if (kid.root.scale) kid.root.scale.set(1, 1, 1); kid.act = null; kidBounceT = -1; peekBounceT = -1;
        peek.scale.set(1, 1, 1);
        for (let i = 0; i < all.length; i++) hideFish(all[i]);
        oldBoot.visible = false;
        biteSpr.visible = false; line.visible = false; flyFish = null;
        rod.position.set(KID.x + 0.15, 0.06, KID.z - 0.45); tv.set(KID.x + 2.2, 0.1, KID.z - 0.75); rod.lookAt(tv);
        rod.updateMatrixWorld(); tipW.set(0, 0, ROD_L); rod.localToWorld(tipW); bob.position.set(tipW.x, 0.13, tipW.z + 0.15); bob.rotation.set(0, 0, 0);
        const sx = KID.x + 0.35, sz = KID.z + 0.95;
        kid.place(sx, sz, Math.atan2(CAM[0] - sx, CAM[2] - sz));
      }
      ctx.restoreKid = standUp;

      /* ===== the loop ===== */
      let idleBubbleT = 0.6, idleRipT = 2.4, idleEmberT = 0.8, flyDropT = 0;
      ctx.every((dt, t) => {
        if (dt <= 0) return;
        const red = isReduced(), calm = isCalm(), mot = red ? 0.15 : calm ? 0.5 : 1;
        fishTimeU.value = t * (red ? 0.25 : calm ? 0.65 : 1);
        fishIriU.value = isLite() ? 0.55 : red ? 0.55 : calm ? 0.78 : 1;
        if (kitPet) kitPet.update(dt);
        runTweens(dt);
        for (let i = 0; i < all.length; i++) updateFish(all[i], dt, t);
        layoutTags(dt);
        // joyful squash-stretch bounce on kid & bucket catch fish
        if (kidBounceT >= 0 && !stood) {
          kidBounceT += dt;
          const k = Math.min(1, kidBounceT / kidBounceDur), a = kidBounceAmp;
          let sy = 1, yOff = 0;
          if (k < 0.16) { sy = 1 - 0.10 * a * Math.sin(k / 0.16 * Math.PI); }
          else if (k < 0.5) { const u = (k - 0.16) / 0.34; sy = 1 + 0.14 * a * Math.sin(u * Math.PI); yOff = (red ? 0 : 0.2 * a * Math.sin(u * Math.PI)); }
          else { const u = (k - 0.5) / 0.5; sy = 1 + Math.sin(u * Math.PI * 2.5) * 0.06 * a * (1 - u); }
          const sxz = 1 / Math.sqrt(Math.max(0.7, sy));
          if (kid.root && kid.root.scale) kid.root.scale.set(sxz, sy, sxz);
          if (kid.root && kid.root.position) kid.root.position.y = -0.2 + yOff;
          if (k >= 1) { kidBounceT = -1; if (kid.root && kid.root.scale) kid.root.scale.set(1, 1, 1); if (kid.root && kid.root.position) kid.root.position.y = -0.2; }
        }
        if (peekBounceT >= 0 && peek.visible) {
          peekBounceT += dt;
          const k = Math.min(1, peekBounceT / 0.55), a = red ? 0.25 : calm ? 0.5 : 1;
          const sy = 1 + Math.sin(k * Math.PI * 3) * 0.24 * a * (1 - k), sxz = 1 / Math.sqrt(Math.max(0.65, sy));
          peek.scale.set(sxz, sy, sxz);
          if (k >= 1) { peekBounceT = -1; peek.scale.set(1, 1, 1); }
        }
        // bite marker
        if (biteSpr.visible) { biteSpr.position.set(HOLE.x + 1.05, 0.5 + Math.abs(Math.sin(t * (red ? 2.2 : 6))) * (red ? 0.08 : 0.22), HOLE.z + 0.1); }
        // ambience: warm light shafts, cozy flickering lantern + ground pool + shimmering ice-hole water shader
        shaftTex.offset.x = t * (red ? 0.004 : 0.012); shaftMat.opacity = 0.28 + Math.sin(t * 0.7) * (red ? 0.02 : 0.07);
        const flick = red ? 0 : (Math.sin(t * 6.8) * 0.045 + Math.sin(t * 2.9) * 0.04) * (calm ? 0.4 : 1);
        lanternGlow.material.opacity = 0.68 + flick;
        lanternGlow.scale.setScalar(2.95 + flick * 1.9);
        lanternPool.material.opacity = 0.28 + flick * 0.75;
        holeTimeU.value = t;
        holeMotionU.value = mot;
        holeTensionU.value = tension;
        holeWarmU.value = 0.65 + flick * 2.2;
        if (holePulseT < 1) { holePulseT = Math.min(1, holePulseT + dt / (red ? 1.1 : 0.75)); holePulseU.value = holePulseT; }
        idleRipT -= dt;
        if (idleRipT <= 0) {
          idleRipT = lineState === "down" ? U.rand(2.4, 3.6) : U.rand(3.4, 4.8);
          if (!red) ripple(HOLE.x, HOLE.z);
        }
        idleBubbleT -= dt;
        if (idleBubbleT <= 0) {
          idleBubbleT = nibbleFish ? U.rand(0.22, 0.42) : U.rand(0.55, 1.05);
          if (!red) {
            if (nibbleFish) spawnBubble(nibbleFish.x, nibbleFish.y + 0.05, nibbleFish.z, 1);
            else spawnBubble(HOLE.x + U.rand(-1.8, 1.8), WATER_Y + 0.12, HOLE.z + U.rand(-1.8, 1.2), 1);
          }
        }
        idleEmberT -= dt;
        if (idleEmberT <= 0) {
          idleEmberT = isLite() ? U.rand(1.1, 1.7) : U.rand(0.55, 1.05);
          if (!red && !calm) burst(LANTERN.x, 0.68, LANTERN.z, 1, "ember");
        }
        for (let i = 0; i < ripples.length; i++) { const r = ripples[i]; if (r.t >= 1) continue; r.t = Math.min(1, r.t + dt / 0.9); r.m.scale.setScalar(0.6 + r.t * 1.6); r.m.material.opacity = (1 - r.t) * (calm ? 0.55 : 0.78); if (r.t >= 1) r.m.visible = false; }
        if (peek.visible) peekTail.rotation.y = Math.sin(t * (red ? 4 : 9)) * (red ? 0.25 : 0.5) * Math.max(0, Math.sin(t * 0.8));
        // glistening droplets off a leaping fish + extra golden aurora trail on the golden fish/treasure
        if (flyFish && flyFish.y > ICE_Y && !red) {
          flyDropT -= dt;
          if (flyDropT <= 0) {
            flyDropT = isLite() ? 0.11 : 0.055;
            burst(flyFish.x, flyFish.y, flyFish.z, 1, flyFish === gold ? AURORA_KINDS[(Math.random() * 3) | 0] : "splash");
          }
        }
        if ((gold.mode === "cross" || gold.mode === "lure") && Math.random() < dt * (red ? 5 : isLite() ? 9 : 16)) {
          burst(gold.x + U.rand(-0.35, 0.35), ICE_Y + U.rand(0.08, 0.42), gold.z + U.rand(-0.35, 0.35), 1, AURORA_KINDS[(Math.random() * 3) | 0]);
        }
        if (biteWin > 0 && phase === "bite") { biteWin -= dt; if (biteWin <= 0) biteTimeout(); }
        if (phase === "nibble" && nibbleFish) { nibbleT -= dt; if (nibbleT <= 0) bite(); }
        updatePop(dt);
        updateParticles(dt, t);
      });

      /* ===== round flow ===== */
      let phase = "intro", q = null, qAt = 0, chosen = null, nibbleFish = null, nibbleT = 0, biteWin = 0, firstPickMs = 0;
      let missed = 0, goNext = () => {};
      let goldKind = "trout", bonusCount = 0, goldTried = false, troutSeen = false, treasureSeen = false, goldCaught = false, treasureCaught = false, wrongCount = 0, roundDone = null, goldDone = null;
      const setPhase = (p) => { phase = p; st.phase = p; };
      const chips = () => ctx.chips([
        { id: "fish", icon: "🎣", value: `${Math.min(st.round, FISH_N)}/${FISH_N}` },
        { id: "bucket", icon: "🪣", value: st.caught },
        { id: "streak", icon: st.streak >= 3 ? "🔥" : "⭐", value: st.streak >= 2 ? `${st.streak}x` : String(st.streak), label: "streak" }
      ]);
      function actionsFor() {
        if (phase === "choose" && lineState === "up") ctx.actions([{ label: "🎣 Drop line", kind: "green", onClick: () => { if (phase === "choose" || phase === "gold") dropLine(); ctx.actions([]); } }]);
        else if (phase === "bite") ctx.actions([{ label: "Reel in!", kind: "green", onClick: () => reel() }]);
        else ctx.actions([]);
      }
      function onLineDown() {
        if (phase === "choose" && !chosen && st.round === 1) ctx.UI && ctx.UI.toast && ctx.UI.toast("Tap the fish with the right answer!");
        actionsFor();
      }
      function pick(o) {
        if (o === gold) {
          if (phase !== "gold" || gold.mode !== "cross") return;
          gold.mode = "lure"; sfx("boost"); if (lineState === "up") dropLine(); return;
        }
        if (phase !== "choose" && phase !== "lure" && phase !== "nibble") return;
        if (!o.ans || o === chosen || o.mode === "off") return;
        if (!firstPickMs) firstPickMs = Date.now() - qAt;
        if (chosen) { chosen.mode = "home"; setTag(chosen, chosen.ans.text, ""); }
        nibbleFish = null; chosen = o; o.mode = "lure"; setTag(o, o.ans.text, "chosen"); sfx("pop");
        setPhase("lure"); if (lineState === "up") dropLine(); actionsFor();
      }
      /* ----- keyboard: arrows or Tab move between fish, Enter / Space drops and reels, 1-4 pick ----- */
      const selectable = () => pool.filter((o) => o.ans && o.mode !== "off" && o.mode !== "away" && o.mode !== "held").sort((a, b) => a.num - b.num);
      function onKey(e) {
        if (!ctx.alive || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || E.paused) return;
        const k = e.key, enter = k === "Enter" || k === " ", step = k === "ArrowRight" || k === "ArrowDown" ? 1 : k === "ArrowLeft" || k === "ArrowUp" ? -1 : k === "Tab" ? (e.shiftKey ? -1 : 1) : 0;
        if (!enter && !step && !/^[1-4]$/.test(k)) return;
        const open = (id) => { const el = document.getElementById(id); return el && !el.hidden; };
        if (SD.Q.isOpen() || (SD.Whiteboard && SD.Whiteboard.isOpen && SD.Whiteboard.isOpen()) || open("confirm") || open("settings") || open("results")) return;
        const onButton = e.target && e.target.closest && e.target.closest("button, a, input, select, textarea");
        if (onButton && (enter || k === "Tab")) return;            // a focused button keeps its own keys
        if (!keys) { keys = true; pool.forEach(redraw); }
        const choosing = phase === "choose" || phase === "lure" || phase === "nibble";
        if (enter) {
          e.preventDefault(); if (e.repeat) return;
          if (phase === "bite") reel();
          else if (phase === "gold") pick(gold);
          else if (phase === "explain") goNext();
          else if (choosing && hi && hi !== chosen) pick(hi);
          else if (phase === "choose" && lineState === "up") { dropLine(); ctx.actions([]); }
          return;
        }
        if (!choosing) return;
        const list = selectable(); if (!list.length) return;
        if (step) {
          const at = list.indexOf(hi), to = at < 0 ? (step > 0 ? 0 : list.length - 1) : at + step;
          // Tab past the last fish goes on to the buttons, so the keyboard is never trapped in the pond
          if (k === "Tab" && (to < 0 || to >= list.length)) { highlight(null); return; }
          e.preventDefault(); if (onButton) e.target.blur();
          highlight(list[(to + list.length) % list.length]); sfx("tick");
        } else {
          const o = list.find((f) => f.num === +k);
          if (o) { e.preventDefault(); highlight(o); pick(o); }
        }
      }
      window.addEventListener("keydown", onKey);
      ctx.offKeys = () => window.removeEventListener("keydown", onKey);

      function onArrive(o) {
        if (o === gold) { reelGold(); return; }
        if (o !== chosen) return;
        nibbleFish = o; nibbleDur = young ? 0.65 : U.rand(0.65, 1.15); nibbleT = nibbleDur;
        if (lineState !== "down") { nibbleDur += 0.35; nibbleT = nibbleDur; }
        lastNibDip = -1; setPhase("nibble"); sfx("tick");
      }
      function bite() {
        if (lineState !== "down") { nibbleT = 0.3; return; }
        setPhase("bite"); st.bites = (st.bites || 0) + 1; biteWin = young ? 4.0 : 3.0; biteSpr.visible = true; sfx("bump"); sfx("splash"); ripple(HOLE.x, HOLE.z, 0xffe082); splashArc(HOLE.x, ICE_Y + 0.05, HOLE.z, KID.x, KID.z, 8); actionsFor();
      }
      function biteTimeout() {
        if (young || ++missed >= 2) { reel(); return; }      // two bites missed: it reels itself in
        biteSpr.visible = false; setPhase("nibble"); nibbleT = 1.2; actionsFor();
      }
      function flyTo(o, x1, y1, z1, dur, peakH, withReel) {
        const x0 = o.x, y0 = o.y, z0 = o.z, h0 = o.h; o.mode = "held";
        let nextTick = 0.08;
        return tween(dur, (k) => {
          o.x = x0 + (x1 - x0) * k; o.z = z0 + (z1 - z0) * k; o.y = y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * peakH;
          o.g.position.set(o.x, o.y, o.z);
          o.g.rotation.set(-Math.cos(k * Math.PI) * 0.85, h0 + k * 1.1, Math.sin(k * Math.PI * 4) * 0.14);
          if (withReel && ctx.alive && k >= nextTick && k < 0.9) {
            nextTick += 0.14;
            try { if (SD.A && SD.A.sfx && SD.A.sfx.reelTick) SD.A.sfx.reelTick(); } catch (e) {}
          }
        });
      }
      /** Right answer: the fish flies into the bucket, with coins. label = the answer to show ("" after the card). */
      async function landFish(o, label) {
        flyFish = o; o.tag.visible = false; pushIn();
        for (let i = 0; i < pool.length; i++) if (pool[i] !== o && pool[i].mode !== "off") { sendAway(pool[i]); pool[i].tag.visible = false; }
        await flyTo(o, BUCKET.x, 0.75, BUCKET.z, 1.15, 1.9, true);
        flyFish = null; lineState = "up"; hideFish(o); peekBody.geometry = bodyGeoFor(o.col); peekTail.geometry = tailGeoFor(o.col); peek.visible = true; peekBounceT = 0;
        st.streak++;
        if (st.streak > st.bestStreak) st.bestStreak = st.streak;
        const isChar = !TEST && (Math.random() < 0.25 || (st.round >= 4 && !st.charCaught));
        if (isChar) st.charCaught++;
        const species = isChar ? "Arctic Char" : SPECIES[o.i % SPECIES.length];
        if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.recordFishCatch === "function") {
          try { SD.KeepsakeBooks.recordFishCatch(species, { player: ctx.player, streak: st.streak, round: st.round }); } catch (e) {}
        }
        const gain = ctx.gain(), plus = ctx.money(gain);   // paid when the answer was recorded; the char is only a prettier fish
        burst(BUCKET.x, 0.9, BUCKET.z, isChar ? 34 : 26, "sparkle");
        if (isChar) burst(BUCKET.x, 1.0, BUCKET.z, 10, "auroraA");
        try {
          if (st.streak >= 2 && SD.A && SD.A.sfx && SD.A.sfx.combo) SD.A.sfx.combo(st.streak);
          if (isChar && SD.A && SD.A.sfx && SD.A.sfx.goldenFlake) SD.A.sfx.goldenFlake();
          else { if (st.streak < 2) sfx("ding"); sfx("sparkle"); }
        } catch (e) {}
        kid.react("cheer");
        if (kitPet) kitPet.celebrate("right_answer");
        triggerKidBounce(isChar || st.streak >= 3);
        st.caught++; st.coins += gain; chips(); coinPop(gain);
        const article = /^[aeiou]/i.test(species) ? "an" : "a";
        const msg = st.streak >= 3 && isChar ? `${st.streak}x Streak! Rare Arctic Char! ${plus}`
          : st.streak >= 3 ? `${st.streak}x Streak! ${species}! ${plus}`
          : st.streak === 2 ? `2x Streak! Caught ${article} ${species}!`
          : isChar ? `Rare Arctic Char! ${label ? label + " is right!" : "Great catch!"} ${plus}`
          : label ? `Yes! ${label} is right! (${species})` : `Yes! You caught ${article} ${species}!`;
        ctx.banner(msg, 2200);
        await ctx.wait(1.5);
        pushOut();
        await ctx.wait(0.7);
      }
      /** Wrong answer, funny version: an old boot comes up, flops at (fx, fz) and falls back in. */
      async function bootGag(fx, fz) {
        bootProxy.x = HOLE.x; bootProxy.y = FISH_Y; bootProxy.z = HOLE.z; bootProxy.h = 0;
        oldBoot.position.set(HOLE.x, FISH_Y, HOLE.z);
        oldBoot.visible = true; flyFish = bootProxy;
        await flyTo(bootProxy, fx, 0.2, fz, 0.8, 1.5, true);
        flyFish = null; lineState = "up"; sfx("splat"); kid.react("oops");
        await tween(1.0, (k) => {
          bootProxy.y = 0.2 + Math.abs(Math.sin(k * Math.PI * 2.5)) * 0.35 * (1 - k * 0.6);
          oldBoot.position.set(bootProxy.x, bootProxy.y, bootProxy.z);
          oldBoot.rotation.set(0, 0.4, Math.sin(k * Math.PI * 5) * 0.9);
        });
        sfx("bump");
        await flyTo(bootProxy, HOLE.x, FISH_Y, HOLE.z, 0.55, 0.85, false);
        oldBoot.visible = false;
      }
      /** No allowed skill has short answers for the fish tags: ask on the card, then fish out the result. */
      async function playCardRound(cq) {
        st.round++; chips(); chosen = null; nibbleFish = null; setPhase("card"); ctx.actions([]); highlight(null); pool.forEach((o) => { o.num = 0; });
        const ok = await ctx.askCard(cq);
        setPhase("reel");
        splashArc(HOLE.x, ICE_Y + 0.08, HOLE.z, BUCKET.x, BUCKET.z, 22); ripple(HOLE.x, HOLE.z);
        if (ok) {
          const o = U.pick(pool);
          startFish(o, null, [HOLE.x, HOLE.z]); o.x = HOLE.x; o.z = HOLE.z;   // straight up from the hole
          await landFish(o, "");
        } else {
          st.streak = 0; wrongCount++; chips();
          ctx.banner("Not quite. Haha, an old boot!", 0, true);
          await bootGag(HOLE.x + 1.15, HOLE.z + 0.35);
          sfx("splash"); burst(HOLE.x, ICE_Y + 0.1, HOLE.z, 14, "splash"); ripple(HOLE.x, HOLE.z);
          await ctx.wait(1.2);
        }
        ctx.banner("");
        return ok;
      }
      async function reel() {
        if (phase !== "bite" || !chosen) return;
        setPhase("reel"); biteWin = 0; biteSpr.visible = false; ctx.actions([]); nibbleFish = null;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
        const o = chosen, ok = !!o.ans.correct, ms = firstPickMs || Date.now() - qAt;
        q.picked = o.ans;
        try { ctx.Q.record(q, ok, ms); } catch (e) { console.error(e); }
        try { if (SD.A && SD.A.sfx && SD.A.sfx.splash) SD.A.sfx.splash(); } catch (e) {}
        splashArc(HOLE.x, ICE_Y + 0.08, HOLE.z, BUCKET.x, BUCKET.z, 24); ripple(HOLE.x, HOLE.z);
        if (ok) {
          await landFish(o, o.ans.text);
        } else {
          st.streak = 0; wrongCount++; chips(); setPhase("explain");
          const fx = HOLE.x + 1.15, fz = HOLE.z + 0.35;
          const useBoot = !TEST && (wrongCount % 2 === 1);
          // the right fish and the reason at once; the joke plays beside them
          const right = pool.find((f) => f.ans && f.ans.correct && f.mode !== "off");
          const rt = right ? right.ans.text : (q.answers.find((c) => c.correct) || {}).text;
          highlight(null);
          if (right) { setTag(right, right.ans.text, "right"); glow(right, true); }
          const ex = q.explain ? plain(q.explain) : "", exSay = q.explainSay ? plain(q.explainSay) : ex;
          ctx.banner(`${useBoot ? "Haha, an old boot! " : ""}The answer is ${rt}. ${ex}`, 0, `The answer is ${rt}. ${exSay}`);
          const next = waitNext();
          const joke = async () => {
            if (useBoot) { setTag(o, o.ans.text, "wrong"); sendAway(o); await bootGag(fx, fz); }
            else {
              flyFish = o;
              await flyTo(o, fx, 0.18, fz, 0.8, 1.6, true);
              flyFish = null; lineState = "up"; sfx("splat"); kid.react("oops");
              const h0 = o.h;
              await tween(1.2, (k) => { o.y = 0.18 + Math.abs(Math.sin(k * Math.PI * 3)) * 0.4 * (1 - k * 0.6); o.g.rotation.set(0, h0, Math.sin(k * Math.PI * 6) * 1.2); });
              sfx("bump");
              await flyTo(o, HOLE.x, FISH_Y, HOLE.z, 0.6, 0.9, false);
              setTag(o, o.ans.text, "wrong"); sendAway(o);
            }
            sfx("splash"); burst(HOLE.x, ICE_Y + 0.1, HOLE.z, 14, "splash"); ripple(HOLE.x, HOLE.z);
          };
          await Promise.all([joke(), next]);
          ctx.banner("");
          for (let i = 0; i < pool.length; i++) if (pool[i].mode !== "off") sendAway(pool[i]);
          await ctx.wait(0.8);
        }
        roundDone(ok);
      }
      /** The explanation stays until Next; the button wakes up after the core's wrong-answer pause. */
      function waitNext() {
        return new Promise((res) => {
          let ready = false;
          goNext = () => { if (!ready) return; ready = false; ctx.actions([]); res(); };
          ctx.actions([{ label: "Next ▶", kind: "green", onClick: () => goNext() }]);
          const b = document.querySelector("#actions button");
          if (b) { b.disabled = true; b.style.opacity = 0.55; }
          ctx.wait(ctx.wrongSecs()).then(() => { ready = true; if (b) { b.disabled = false; b.style.opacity = ""; if (keys) b.focus(); } });
        });
      }
      function sendAway(o) {
        const a = Math.atan2(o.z, o.x) + U.rand(-0.3, 0.3); o.tx = Math.cos(a) * (POND + 1); o.tz = Math.sin(a) * (POND + 1); o.mode = "away";
        if (o.tz > 2) o.tz = -POND;  // never swim out past the kid
      }

      /* ----- golden trout & sunken treasure bonus rounds ----- */
      function reelGold() {
        setPhase("goldreel"); flyFish = gold; gold.tag.visible = false; pushIn();
        try { if (SD.A && SD.A.sfx && SD.A.sfx.splash) SD.A.sfx.splash(); } catch (e) {}
        splashArc(HOLE.x, ICE_Y + 0.08, HOLE.z, BUCKET.x, BUCKET.z, 26); burst(HOLE.x, ICE_Y + 0.14, HOLE.z, 12, "auroraA"); ripple(HOLE.x, HOLE.z, 0xffe082);
        const isTreasure = goldKind === "treasure";
        flyTo(gold, BUCKET.x, 0.75, BUCKET.z, 1.2, 3.0, true).then(() => {
          flyFish = null; lineState = "up"; hideFish(gold);
          if (isTreasure) treasureCaught = true;
          else {
            goldCaught = true; peekBody.geometry = bodyGeoFor(GOLD); peekTail.geometry = tailGeoFor(GOLD); peek.visible = true; peekBounceT = 0;
            if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.recordFishCatch === "function") {
              try { SD.KeepsakeBooks.recordFishCatch("Golden Trout", { player: ctx.player, streak: st.streak, round: st.round, bonus: true }); } catch (e) {}
            }
          }
          burst(BUCKET.x, 1.0, BUCKET.z, 28, "sparkle");
          burst(BUCKET.x, 1.1, BUCKET.z, 10, "auroraA");
          burst(BUCKET.x, 1.1, BUCKET.z, 8, "auroraC");
          try { if (SD.A && SD.A.sfx && SD.A.sfx.goldenFlake) SD.A.sfx.goldenFlake(); } catch (e) {}
          sfx("cheer"); sfx("sparkle");
          if (kid.emote) kid.emote("cheer"); else kid.react("cheer");
          if (kitPet) kitPet.celebrate("streak");
          if (SD.A && SD.A.playVoiceClip && !(SD.A.isSpeaking && SD.A.isSpeaking())) SD.A.playVoiceClip("npc:fish_catch_" + U.randi(0, 3), "narrator", "");
          triggerKidBounce(true);
          ctx.pickup(isTreasure ? "treasure" : "trout");
          ctx.banner(isTreasure ? "Sunken Treasure! What a find!" : "Golden Trout! What a catch!", 2600, true);
          return ctx.wait(1.7);
        }).then(() => { pushOut(); return ctx.wait(0.7); }).then(() => goldDone && goldDone());
      }
      function onGoldEscaped() { if (phase === "gold") { ctx.banner("It slipped away. Maybe next time!", 2000); ctx.wait(1.6).then(() => goldDone && goldDone()); setPhase("goldgone"); } }
      async function goldRound(kind) {
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
        goldKind = kind === "treasure" ? "treasure" : "trout";
        bonusCount++; goldTried = true;
        if (goldKind === "treasure") treasureSeen = true; else troutSeen = true;
        setPhase("gold"); ctx.actions([]);
        const isTreasure = goldKind === "treasure";
        gold.body.visible = !isTreasure; gold.tail.visible = !isTreasure; chestMesh.visible = isTreasure;
        const fromLeft = Math.random() < 0.5;
        gold.ans = null; setTag(gold, isTreasure ? "TREASURE" : "BONUS", "gold");
        gold.x = fromLeft ? -POND + 0.6 : POND - 0.6; gold.z = -1.6; gold.y = FISH_Y; gold.h = fromLeft ? Math.PI / 2 : -Math.PI / 2;
        gold.tx = -gold.x; gold.tz = -1.0; gold.mode = "cross"; gold.underU.value = 1; gold.g.visible = true; gold.tag.visible = true; glow(gold, true);
        ctx.banner(isTreasure ? "Sunken Treasure! Tap it quick!" : "A Golden Trout! Tap it quick!", 0, true); sfx("jingle");
        await new Promise((r) => { goldDone = r; });
        goldDone = null;
      }

      /* ----- one question ----- */
      async function playRound() {
        const nq = ctx.nextQuestion();
        if (nq.card) return playCardRound(nq.q);
        q = nq;
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(q, "world");
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(q);
        let ans = q.answers.slice();
        if (ans.length > pool.length) { const c = ans.find((a) => a.correct); ans = [c].concat(U.shuffle(ans.filter((a) => a !== c)).slice(0, pool.length - 1)); U.shuffle(ans); }
        st.round++; chips(); chosen = null; nibbleFish = null; firstPickMs = 0; missed = 0; hi = null;
        ctx.banner(q.title, 0, q.speak || q.title);
        const homes = homesFor(ans.length);
        const order = U.shuffle(pool.slice());
        pool.forEach((o) => { o.ans = null; });          // a fish still swimming off keeps no old answer
        const byX = ans.map((a, i) => i).sort((i, j) => homes[i][0] - homes[j][0]);
        pool.forEach((o) => { o.num = 0; o.key = ""; });
        ans.forEach((a, i) => { const o = order[i]; o.num = byX.indexOf(i) + 1; setTag(o, a.text, ""); startFish(o, a, homes[i]); });
        setPhase("choose");
        if (SD.Whiteboard) SD.Whiteboard.setPick(q, ans, (i) => pick(order[i]));      // the workspace taps the fish
        if (SD.Q.speechParts && ctx.settings && ctx.settings.readChoices !== false && q.speakChoices !== false) { try { A.say(SD.Q.speechParts(q, true)); } catch (e) { /* speech optional */ } }
        qAt = Date.now(); actionsFor();
        const ok = await new Promise((r) => { roundDone = r; });
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null);
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(null);
        ctx.banner("");
        return ok;
      }

      ctx.onPointer((e) => {
        if (e.type !== "down") return;
        if (phase === "bite") { reel(); return; }
        const R = Math.max(70, window.innerHeight * 0.085);
        let best = null, bd = R;
        for (let i = 0; i < all.length; i++) {
          const o = all[i]; if (o.mode === "off" || o.mode === "away" || o.mode === "held") continue;
          // on its answer tag counts first; otherwise the nearest fish body or tag centre
          if (o.tag.visible && Math.abs(e.x - o.sx) < lay.tw / 2 && e.y < o.sy + 6 && e.y > o.sy - lay.th) { best = o; break; }
          for (let k = 0; k < 2; k++) {
            let sx, sy;
            if (k === 0) { toScr(o.x, o.y, o.z); sx = scr.x; sy = scr.y; } else { sx = o.sx; sy = o.sy - lay.th / 2; }
            const d = Math.hypot(sx - e.x, sy - e.y);
            if (d < bd) { bd = d; best = o; }
          }
        }
        if (best) pick(best);
        else if ((phase === "choose") && lineState === "up") { toScr(HOLE.x, ICE_Y, HOLE.z); const sx = scr.x, sy = scr.y; if (Math.hypot(sx - e.x, sy - e.y) < R * 1.2) { dropLine(); ctx.actions([]); } }
      });

      // Clean up transient/hidden session resources on exit; static backdrop in E.world stays visible behind results and is freed by E.clearWorld()
      const disposeMatOnly = (m) => { if (m && !(m.userData && m.userData.shared) && m.dispose) m.dispose(); };
      const disposeOwnTex = (t) => { if (t && t !== haloTex && !(t.userData && t.userData.shared) && t.dispose) t.dispose(); };
      const disposeNode = (obj) => {
        if (!obj) return;
        if (obj.parent) obj.parent.remove(obj);
        if (obj.geometry && !(obj.geometry.userData && obj.geometry.userData.shared) && obj.geometry.dispose) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (!m || (m.userData && m.userData.shared)) continue;
            disposeOwnTex(m.map);
            disposeMatOnly(m);
          }
        }
      };
      ctx.fishCleanup = () => {
        if (kitOn) SD.KitGames.disposeAll(kitHandles);
        tweens.length = 0;
        standUp();
        for (let i = 0; i < all.length; i++) {
          const o = all[i];
          disposeNode(o.tag);
          if (o.glow && o.glow.parent) o.glow.parent.remove(o.glow);
          if (o.glow) disposeMatOnly(o.glow.material);
          if (o.g && o.g.parent) o.g.parent.remove(o.g);
          disposeMatOnly(o.mat);
          if (o.tex) disposeOwnTex(o.tex);
        }
        if (oldBoot.parent) oldBoot.parent.remove(oldBoot);
        disposeMatOnly(oldBoot.material);
        disposeNode(biteSpr);
        disposeNode(line);
        disposeNode(pts);
        disposeNode(pop);
        for (let i = 0; i < ripples.length; i++) disposeNode(ripples[i].m);
        for (const k in popTex) { disposeOwnTex(popTex[k]); delete popTex[k]; }
      };

      if (TEST) {
        TEST.where = (which) => {
          const o = which === "gold" ? gold : pool.find((f) => f.ans && f.mode !== "off" && f.mode !== "away" && !!f.ans.correct === !!which);
          if (!o) return null;
          return { x: o.sx, y: o.sy - lay.th / 2 };
        };
        /** Screen rects {l, t, r, b, text} of every answer tag on screen, plus the banner bottom (layout checks). */
        TEST.tags = () => ({ bannerBottom: (() => { const b = document.getElementById("banner"); return b && b.classList.contains("show") ? Math.round(b.getBoundingClientRect().bottom) : 0; })(),
          tags: all.filter((o) => o.tag.visible).map((o) => ({ text: o.text, mode: o.mode, l: Math.round(o.sx - lay.tw / 2), r: Math.round(o.sx + lay.tw / 2), t: Math.round(o.sy - lay.th), b: Math.round(o.sy) })) });
      }

      /* ----- the session ----- */
      (async function session() {
        ctx.camera([0, 15, 21], [0, 0, -2.5], true); ctx.camera(CAM, LOOK);
        chips();
        ctx.banner("Ice fishing! Right answers catch fish.", 2600, true);
        await ctx.wait(3.0);
        for (let r = 0; r < FISH_N; r++) {
          const ok = await playRound();
          if (ok && r < FISH_N - 1) {
            if (TEST && TEST.gold) {
              if (!goldTried) await goldRound("trout");
            } else if (bonusCount === 0 && r >= 1 && (Math.random() < 0.35 || r === 3)) {
              await goldRound(Math.random() < 0.35 ? "treasure" : "trout");
            } else if (bonusCount === 1 && r >= 3 && Math.random() < 0.32) {
              await goldRound(troutSeen && !treasureSeen ? "treasure" : "trout");
            }
          }
        }
        setPhase("end"); ctx.actions([]); standUp(); kid.react("cheer"); sfx("cheer");
        ctx.banner(st.caught >= 4 ? "What a catch!" : "Nice fishing!", 1800);
        burst(BUCKET.x, 1.0, BUCKET.z, 30, "sparkle");
        await ctx.wait(1.8);
        for (let i = 0; i < all.length; i++) hideFish(all[i]);
        const lines = [`Fish caught: ${st.caught} of ${FISH_N}`];
        if (st.bestStreak >= 2) lines.push(`Best streak: ${st.bestStreak}x`);
        if (st.charCaught) lines.push(`Rare Arctic Char caught: ${st.charCaught}`);
        if (goldCaught) lines.push("You caught the Golden Trout!");
        if (treasureCaught) lines.push("You found Sunken Treasure!");
        ctx.finish({
          title: st.caught >= 5 ? "Master angler!" : st.caught >= 3 ? "What a catch!" : "Nice fishing!",
          lines,
          right: st.caught,
          total: FISH_N,
          score: st.caught * 10 + (st.bestStreak >= 3 ? st.bestStreak * 2 : 0) + (goldCaught ? 5 : 0) + (treasureCaught ? 6 : 0)
        });
      })();
    },
    exit(ctx) {
      if (ctx.offKeys) ctx.offKeys();
      document.body.classList.remove("sd-fishing");
      if (ctx.fishCleanup) { ctx.fishCleanup(); ctx.fishCleanup = null; }
      else if (ctx.restoreKid) ctx.restoreKid();
      if (window.SD_FISH_TEST) window.SD_FISH_TEST.where = null;
    }
  });
})(window.SD);
