/* D46 Waiting Mini-Game: Snowflake Catcher / Dodger (SD.WaitGame).
   Lightweight 2D-canvas single-input game with zero WebGL overhead, zero reading,
   zero coins/shared scores, no game over, and reduceMotion support.
   API: SD.WaitGame.mount(containerEl, { seed, mode:"catch"|"dodge", calm, reduceMotion, onFinish? })
        -> { stop(), score() } */
(function (root) {
  "use strict";

  var INK = "#1d2b4f";
  var GOLD = "#ffd23f";

  function makeRng(seed) {
    var a = (seed >>> 0) || 1337;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Pure simulation state (exported on SD.WaitGame._sim for Node tests). */
  function createSim(opts) {
    opts = opts || {};
    var rng = makeRng(opts.seed != null ? opts.seed : 4646);
    var mode = opts.mode === "dodge" ? "dodge" : "catch";
    var reduceMotion = !!opts.reduceMotion;
    var calm = !!opts.calm;
    return {
      mode: mode,
      calm: calm,
      reduceMotion: reduceMotion,
      rng: rng,
      playerX: 0.5,        // normalized [0..1]
      dir: 1,              // +1 right, -1 left (single input flips dir)
      speed: reduceMotion ? 0.34 : 0.48,
      wobbleT: 0,
      wobbleAmt: 0,
      caught: 0,
      dodged: 0,
      bounced: 0,
      spawnT: 0.25,
      elapsed: 0,
      items: [],           // { kind:"flake"|"puff", x, y, vy, r, spin, rot, sway, phase, alive }
      sparks: []           // { x, y, vx, vy, life, maxLife, color }
    };
  }

  function flipDirection(sim) {
    sim.dir = sim.dir >= 0 ? -1 : 1;
    return sim.dir;
  }

  function scoreOf(sim) {
    return sim.mode === "dodge" ? sim.dodged : sim.caught;
  }

  function spawnItem(sim) {
    var puffChance = sim.calm ? 0.18 : (sim.mode === "dodge" ? 0.58 : 0.32);
    var isPuff = sim.rng() < puffChance;
    var baseVy = isPuff ? (sim.reduceMotion ? 0.20 : 0.28) : (sim.reduceMotion ? 0.18 : 0.24);
    sim.items.push({
      kind: isPuff ? "puff" : "flake",
      x: 0.08 + sim.rng() * 0.84,
      y: -0.06,
      vy: baseVy + sim.rng() * (sim.reduceMotion ? 0.06 : 0.14),
      r: isPuff ? 0.052 + sim.rng() * 0.016 : 0.036 + sim.rng() * 0.012,
      spin: (sim.rng() < 0.5 ? -1 : 1) * (sim.reduceMotion ? 0.4 : 1.5 + sim.rng() * 1.8),
      rot: sim.rng() * Math.PI * 2,
      sway: (sim.reduceMotion ? 0.015 : 0.04) + sim.rng() * (sim.reduceMotion ? 0.01 : 0.03),
      phase: sim.rng() * Math.PI * 2,
      alive: true
    });
  }

  function burst(sim, x, y, color, count) {
    var n = sim.reduceMotion ? Math.min(4, count) : count;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + sim.rng() * 0.5;
      var sp = sim.reduceMotion ? 0.08 : 0.14 + sim.rng() * 0.16;
      sim.sparks.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (sim.reduceMotion ? 0.03 : 0.08),
        life: sim.reduceMotion ? 0.35 : 0.55,
        maxLife: sim.reduceMotion ? 0.35 : 0.55,
        color: color
      });
    }
  }

  function stepSim(sim, dt, input) {
    var events = [];
    dt = Math.max(0, Math.min(0.1, dt || 0));
    sim.elapsed += dt;
    input = input || {};

    if (input.flip) flipDirection(sim);
    if (input.targetX != null && isFinite(input.targetX)) {
      var tx = Math.max(0.08, Math.min(0.92, input.targetX));
      var diff = tx - sim.playerX;
      if (Math.abs(diff) > 0.01) sim.dir = diff > 0 ? 1 : -1;
      sim.playerX += diff * Math.min(1, dt * 10);
    } else {
      sim.playerX += sim.dir * sim.speed * dt;
      if (sim.playerX <= 0.08) { sim.playerX = 0.08; sim.dir = 1; }
      else if (sim.playerX >= 0.92) { sim.playerX = 0.92; sim.dir = -1; }
    }

    if (sim.wobbleT > 0) {
      sim.wobbleT = Math.max(0, sim.wobbleT - dt);
      sim.wobbleAmt = sim.wobbleT / 0.55;
    } else {
      sim.wobbleAmt = 0;
    }

    sim.spawnT -= dt;
    if (sim.spawnT <= 0 && sim.items.length < 18) {
      spawnItem(sim);
      sim.spawnT = (sim.calm ? 0.9 : 0.62) + sim.rng() * 0.38;
    }

    var py = 0.84, hitR = 0.068;
    for (var i = sim.items.length - 1; i >= 0; i--) {
      var it = sim.items[i];
      it.y += it.vy * dt;
      it.rot += it.spin * dt;
      var drawX = Math.max(0.05, Math.min(0.95, it.x + Math.sin(sim.elapsed * 2.2 + it.phase) * it.sway));
      var dx = drawX - sim.playerX, dy = it.y - py;
      if (it.alive && Math.hypot(dx, dy) < hitR + it.r * 0.85) {
        it.alive = false;
        if (it.kind === "flake") {
          sim.caught++;
          burst(sim, drawX, it.y, GOLD, 8);
          events.push({ t: "catch", x: drawX, y: it.y, score: scoreOf(sim) });
        } else {
          // Goofy comedic wobble bounce — never game over, never loses score!
          sim.bounced++;
          sim.wobbleT = 0.55;
          sim.dir = dx >= 0 ? -1 : 1;
          burst(sim, drawX, it.y, "#e8f3ff", 7);
          events.push({ t: "poof", x: drawX, y: it.y });
        }
        sim.items.splice(i, 1);
        continue;
      }
      if (it.y > 1.1) {
        if (it.kind === "puff" && sim.mode === "dodge") {
          sim.dodged++;
          events.push({ t: "dodge", score: scoreOf(sim) });
        }
        sim.items.splice(i, 1);
      }
    }

    for (var s = sim.sparks.length - 1; s >= 0; s--) {
      var sp = sim.sparks[s];
      sp.life -= dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 0.25 * dt;
      if (sp.life <= 0) sim.sparks.splice(s, 1);
    }

    return events;
  }

  function detectReduceMotion(opts) {
    if (opts && opts.reduceMotion != null) return !!opts.reduceMotion;
    if (root && root.SD && root.SD.Engine && root.SD.Engine.reduceMotion) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function drawStarFlake(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.44;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffbe0";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGoofyPuff(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = "#f4f9ff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    for (var i = 0; i <= 10; i++) {
      var a = (i / 10) * Math.PI * 2;
      var bump = r * (0.88 + 0.16 * Math.sin(a * 5));
      if (i === 0) ctx.moveTo(Math.cos(a) * bump, Math.sin(a) * bump);
      else ctx.lineTo(Math.cos(a) * bump, Math.sin(a) * bump);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Goofy rosy face (no reading required)
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-r * 0.26, -r * 0.12, r * 0.11, 0, Math.PI * 2);
    ctx.arc(r * 0.26, -r * 0.06, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff9fb0";
    ctx.beginPath();
    ctx.arc(-r * 0.42, r * 0.12, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.42, r * 0.12, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, r * 0.12, r * 0.16, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.restore();
  }

  function drawCatcher(ctx, x, y, r, dir, wob, reduceMotion) {
    ctx.save();
    ctx.translate(x, y);
    if (!reduceMotion && wob > 0) {
      var s = Math.sin(wob * Math.PI * 7) * wob;
      ctx.rotate(s * 0.34);
      ctx.scale(1 + Math.abs(s) * 0.22, 1 - Math.abs(s) * 0.18);
    } else {
      ctx.rotate(dir * 0.08);
    }
    // Cozy winter basket / sled tub catcher
    ctx.fillStyle = "#3f8fe0";
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(-r * 1.15, -r * 0.25);
    ctx.lineTo(r * 1.15, -r * 0.25);
    ctx.quadraticCurveTo(r * 1.0, r * 0.72, 0, r * 0.78);
    ctx.quadraticCurveTo(-r * 1.0, r * 0.72, -r * 1.15, -r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Fluffy white snow rim
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-r * 1.2, -r * 0.42, r * 2.4, r * 0.34, r * 0.17) : ctx.rect(-r * 1.2, -r * 0.42, r * 2.4, r * 0.34);
    ctx.fill();
    ctx.stroke();
    // Little gold star badge
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(0, r * 0.24, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Mount the lightweight 2D canvas waiting mini-game inside containerEl. */
  function mount(containerEl, opts) {
    if (!containerEl || typeof document === "undefined") {
      return { stop: function () {}, score: function () { return 0; } };
    }
    opts = opts || {};
    var sim = createSim({
      seed: opts.seed,
      mode: opts.mode,
      calm: opts.calm,
      reduceMotion: detectReduceMotion(opts)
    });

    var wrap = document.createElement("div");
    wrap.setAttribute("role", "application");
    wrap.setAttribute("aria-label", sim.mode === "dodge" ? "Snowflake Dodger" : "Snowflake Catcher");
    wrap.style.cssText = "position:relative;width:100%;height:100%;min-height:140px;overflow:hidden;border-radius:18px;touch-action:none;user-select:none;-webkit-user-select:none;background:linear-gradient(180deg,rgba(196,226,255,0.88) 0%,rgba(234,245,255,0.92) 100%);border:3px solid " + INK + ";box-shadow:0 6px 0 rgba(29,43,79,0.22);";

    var canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%;";
    wrap.appendChild(canvas);

    // Pure numeric + icon pill (zero reading)
    var badge = document.createElement("div");
    badge.setAttribute("aria-hidden", "true");
    badge.style.cssText = "position:absolute;top:10px;right:12px;padding:4px 12px;border-radius:999px;background:rgba(255,255,255,0.92);border:2.5px solid " + INK + ";font:800 18px/1.2 var(--display,system-ui,sans-serif);color:" + INK + ";pointer-events:none;";
    badge.textContent = (sim.mode === "dodge" ? "💨 " : "✨ ") + "0";
    wrap.appendChild(badge);

    containerEl.appendChild(wrap);

    var ctx = canvas.getContext ? canvas.getContext("2d") : null;
    var W = 320, H = 200, stopped = false, raf = 0, lastTs = 0, pendingFlip = false, targetX = null, dragging = false;

    function resize() {
      var rect = wrap.getBoundingClientRect ? wrap.getBoundingClientRect() : { width: 320, height: 200 };
      var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      W = Math.max(120, Math.round(rect.width || 320));
      H = Math.max(120, Math.round(rect.height || 200));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (ctx && ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    function playSound(kind) {
      if (opts.onEvent) { try { opts.onEvent(kind, scoreOf(sim)); } catch (e) {} }
      var A = root && root.SD && root.SD.Audio;
      if (!A || !A.sfx) return;
      try {
        if (kind === "catch" && A.sfx.ding) A.sfx.ding();
        else if (kind === "poof" && A.sfx.pop) A.sfx.pop();
      } catch (e) { /* audio optional */ }
    }

    function ptrNormX(e) {
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, width: W };
      return ((e.clientX - rect.left) / Math.max(1, rect.width));
    }

    function onPointerDown(e) {
      if (stopped) return;
      e.preventDefault();
      dragging = true;
      pendingFlip = true;
      targetX = null;
      if (e.pointerId != null && canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
      }
    }
    function onPointerMove(e) {
      if (!dragging || stopped) return;
      targetX = ptrNormX(e);
    }
    function onPointerUp() {
      dragging = false;
      targetX = null;
    }
    function onKeyDown(e) {
      if (stopped) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); pendingFlip = true; }
      else if (e.key === "ArrowLeft") { e.preventDefault(); sim.dir = -1; }
      else if (e.key === "ArrowRight") { e.preventDefault(); sim.dir = 1; }
    }

    wrap.addEventListener("pointerdown", onPointerDown);
    wrap.addEventListener("pointermove", onPointerMove);
    wrap.addEventListener("pointerup", onPointerUp);
    wrap.addEventListener("pointercancel", onPointerUp);
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("resize", resize);
    }

    function render() {
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      var unit = Math.min(W, H);
      // Soft rolling snow hills at bottom
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.quadraticCurveTo(W * 0.25, H * 0.80, W * 0.52, H * 0.88);
      ctx.quadraticCurveTo(W * 0.78, H * 0.94, W, H * 0.82);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      // Items
      for (var i = 0; i < sim.items.length; i++) {
        var it = sim.items[i];
        var drawX = Math.max(0.05, Math.min(0.95, it.x + Math.sin(sim.elapsed * 2.2 + it.phase) * it.sway));
        var sx = drawX * W, sy = it.y * H, sr = it.r * unit * 1.15;
        if (it.kind === "flake") drawStarFlake(ctx, sx, sy, sr, it.rot);
        else drawGoofyPuff(ctx, sx, sy, sr, it.rot);
      }

      // Catcher
      drawCatcher(ctx, sim.playerX * W, 0.84 * H, Math.max(16, unit * 0.085), sim.dir, sim.wobbleAmt, sim.reduceMotion);

      // Sparkles / poof dots
      for (var s = 0; s < sim.sparks.length; s++) {
        var sp = sim.sparks[s];
        var a = Math.max(0, sp.life / sp.maxLife);
        ctx.globalAlpha = a;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x * W, sp.y * H, (sim.reduceMotion ? 3 : 5) * a + 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function frame(ts) {
      if (stopped) return;
      var dt = lastTs ? (ts - lastTs) / 1000 : 1 / 60;
      lastTs = ts;
      var events = stepSim(sim, dt, { flip: pendingFlip, targetX: targetX });
      pendingFlip = false;
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        if (ev.t === "catch" || ev.t === "dodge") {
          badge.textContent = (sim.mode === "dodge" ? "💨 " : "✨ ") + scoreOf(sim);
          if (ev.t === "catch") playSound("catch");
        } else if (ev.t === "poof") {
          playSound("poof");
        }
      }
      render();
      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);

    function stop() {
      if (stopped) return;
      stopped = true;
      if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      wrap.removeEventListener("pointerdown", onPointerDown);
      wrap.removeEventListener("pointermove", onPointerMove);
      wrap.removeEventListener("pointerup", onPointerUp);
      wrap.removeEventListener("pointercancel", onPointerUp);
      if (typeof window !== "undefined") {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("resize", resize);
      }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (typeof opts.onFinish === "function") {
        try { opts.onFinish({ score: scoreOf(sim) }); } catch (e) {}
      }
    }

    return {
      stop: stop,
      score: function () { return scoreOf(sim); }
    };
  }

  var api = {
    mount: mount,
    _sim: {
      createSim: createSim,
      stepSim: stepSim,
      flipDirection: flipDirection,
      scoreOf: scoreOf
    }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.SD) root.SD.WaitGame = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
