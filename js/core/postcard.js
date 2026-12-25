/* Snow Day: local-only Winter Postcard photo mode compositor (Wave 4 #14).
   Pure client-side Canvas2D compositor over a captured WebGL frame.
   - Zero uploads, zero network requests, zero PII, zero free-text inputs.
   - Closed whitelists for frames, stamps, greetings, and character poses.
   - Accessible keyboard, 1-switch, and touch selector helper (>=44px targets, Escape closes, reduceMotion safe).
   Exposed on window.SD.Postcard. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const FRAMES = Object.freeze([
    "snow_border",
    "cocoa_cozy",
    "aurora_glow",
    "holiday_pine",
    "clean_card"
  ]);

  const STAMPS = Object.freeze([
    "snowflake",
    "star",
    "mitten",
    "snowman",
    "cocoa",
    "heart",
    "sparkle",
    "bell"
  ]);

  const GREETINGS = Object.freeze([
    "Happy Snow Day!",
    "Stay Cozy!",
    "Winter Pals!",
    "Best Fort Ever!"
  ]);

  const POSES = Object.freeze([
    "wave",
    "jump",
    "cheer",
    "cozy",
    "peace"
  ]);

  const TABS = Object.freeze(["frame", "stamps", "greeting", "pose"]);
  const ALLOWED_EXPORT_MIMES = Object.freeze(["image/png", "image/jpeg", "image/webp"]);
  const EXPORT_EXT = Object.freeze({
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp"
  });

  const FRAME_SET = new Set(FRAMES);
  const STAMP_SET = new Set(STAMPS);
  const GREETING_SET = new Set(GREETINGS);
  const POSE_SET = new Set(POSES);
  const TAB_SET = new Set(TABS);

  const DEFAULT_FRAME = "snow_border";
  const DEFAULT_GREETING = "Happy Snow Day!";
  const DEFAULT_POSE = "wave";
  const MAX_STAMPS = 12;
  const MIN_TARGET_PX = 44;
  const MIN_SCALE = 0.5;
  const MAX_SCALE = 2.0;

  const FRAME_DEFS = Object.freeze({
    snow_border: Object.freeze({ label: "Snow Border", outer: "#eaf6ff", inner: "#7eb8e5", accent: "#ffffff", insetRatio: 0.055 }),
    cocoa_cozy: Object.freeze({ label: "Cocoa Cozy", outer: "#6d4630", inner: "#f5e4c8", accent: "#d9a066", insetRatio: 0.06 }),
    aurora_glow: Object.freeze({ label: "Aurora Glow", outer: "#15364d", inner: "#5ef2c8", accent: "#9e8cff", insetRatio: 0.055 }),
    holiday_pine: Object.freeze({ label: "Holiday Pine", outer: "#1f5438", inner: "#e8f5e9", accent: "#d44b4b", insetRatio: 0.06 }),
    clean_card: Object.freeze({ label: "Clean Card", outer: "#fffdf7", inner: "#cbd8e6", accent: "#4a7aa8", insetRatio: 0.045 })
  });

  const STAMP_DEFS = Object.freeze({
    snowflake: Object.freeze({ label: "Snowflake", icon: "❄", bg: "#e6f5ff", stroke: "#3b82b6", fg: "#1f5e8c" }),
    star: Object.freeze({ label: "Star", icon: "★", bg: "#fff6cc", stroke: "#c98b00", fg: "#f4b400" }),
    mitten: Object.freeze({ label: "Mitten", icon: "🧤", bg: "#ffe8ea", stroke: "#a83649", fg: "#e0566b" }),
    snowman: Object.freeze({ label: "Snowman", icon: "⛄", bg: "#f0f9ff", stroke: "#3d6b8e", fg: "#ffffff" }),
    cocoa: Object.freeze({ label: "Cocoa", icon: "☕", bg: "#f7ece2", stroke: "#6d4630", fg: "#8f5c41" }),
    heart: Object.freeze({ label: "Heart", icon: "❤", bg: "#ffe6ee", stroke: "#b03258", fg: "#e84a76" }),
    sparkle: Object.freeze({ label: "Sparkle", icon: "✦", bg: "#f2edff", stroke: "#5c42b8", fg: "#8f74f2" }),
    bell: Object.freeze({ label: "Bell", icon: "🔔", bg: "#fff3d6", stroke: "#b07b16", fg: "#e6b02e" })
  });

  const POSE_DEFS = Object.freeze({
    wave: Object.freeze({ label: "Wave", icon: "👋" }),
    jump: Object.freeze({ label: "Jump", icon: "⬆" }),
    cheer: Object.freeze({ label: "Cheer", icon: "🙌" }),
    cozy: Object.freeze({ label: "Cozy", icon: "🧣" }),
    peace: Object.freeze({ label: "Peace", icon: "✌" })
  });

  const CSS = `
#sdPostcard{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,30,48,.72)}
#sdPostcard[hidden]{display:none}
.pc-card{width:min(760px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;padding:16px;border:3px solid #1b2f45;border-radius:20px;background:#fffdf8;color:#1b2f45;box-shadow:0 12px 32px rgba(10,24,40,.35);overflow:hidden}
.pc-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.pc-head h2{margin:0;font-size:22px;line-height:1.2}
.pc-tabs{display:flex;flex-wrap:wrap;gap:8px}
.pc-btn{min-width:44px;min-height:44px;padding:8px 14px;border:2px solid #1b2f45;border-radius:14px;background:#f0f6fc;color:#1b2f45;font:600 15px/1.1 system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;touch-action:manipulation;transition:transform .12s ease,background-color .12s ease}
.pc-btn:focus-visible{outline:3px solid #f4a300;outline-offset:2px}
.pc-btn[aria-pressed="true"],.pc-btn[aria-selected="true"]{background:#ffdc69;border-color:#1b2f45}
.pc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;overflow-y:auto;padding:2px}
.pc-tray{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:14px}
.pc-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:10px}
.pc-btn-primary{background:#2d9e66;color:#ffffff;border-color:#175c3a}
.pc-btn-close{background:#fff1f1;border-color:#8a2c2c;color:#6e1d1d}
.pc-reduce-motion .pc-btn{transition:none}
@media (prefers-reduced-motion:reduce){.pc-btn{transition:none}}
`;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function finiteOr(v, fallback) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function isAllowedFrame(id) {
    return typeof id === "string" && FRAME_SET.has(id);
  }

  function isAllowedStamp(id) {
    return typeof id === "string" && STAMP_SET.has(id);
  }

  function isAllowedGreeting(id) {
    return typeof id === "string" && GREETING_SET.has(id);
  }

  function isAllowedPose(id) {
    return typeof id === "string" && POSE_SET.has(id);
  }

  function normalizeDim(v, fallback) {
    const n = finiteOr(v, fallback);
    return n > 0 ? n : fallback;
  }

  function frameInset(frameId, width, height) {
    const def = isAllowedFrame(frameId) ? FRAME_DEFS[frameId] : FRAME_DEFS[DEFAULT_FRAME];
    return Math.max(8, Math.round(Math.min(width, height) * def.insetRatio));
  }

  function baseStampRadius(width, height) {
    return clamp(Math.round(Math.min(width, height) * 0.055), 16, 48);
  }

  function normalizeRotation(rad) {
    let r = finiteOr(rad, 0);
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return clamp(r, -Math.PI, Math.PI);
  }

  /** Clamp a whitelisted stamp strictly inside card bounds (accounting for frame inset and scale).
      Returns null when the stamp id is not in the closed STAMPS whitelist. */
  function stampTransform(stamp, cardWidth, cardHeight, inset) {
    if (!stamp || typeof stamp !== "object" || !isAllowedStamp(stamp.id)) return null;
    const w = normalizeDim(cardWidth, 800);
    const h = normalizeDim(cardHeight, 600);
    const pad = typeof inset === "number" && Number.isFinite(inset) && inset >= 0
      ? Math.min(inset, Math.min(w, h) * 0.45)
      : frameInset(DEFAULT_FRAME, w, h);
    const scale = clamp(finiteOr(stamp.scale, 1), MIN_SCALE, MAX_SCALE);
    const radius = baseStampRadius(w, h) * scale;
    const minX = pad + radius;
    const maxX = w - pad - radius;
    const minY = pad + radius;
    const maxY = h - pad - radius;
    const x = minX <= maxX ? clamp(finiteOr(stamp.x, w * 0.5), minX, maxX) : w * 0.5;
    const y = minY <= maxY ? clamp(finiteOr(stamp.y, h * 0.5), minY, maxY) : h * 0.5;
    const rotation = normalizeRotation(stamp.rotation);
    return { id: stamp.id, x, y, scale, rotation, radius };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rad);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawCornerCircle(ctx, x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawFrame(ctx, frameId, w, h, inset) {
    const def = FRAME_DEFS[frameId];
    const t = inset;
    ctx.save();

    // Outer frame border strips
    ctx.fillStyle = def.outer;
    if (frameId === "aurora_glow" && typeof ctx.createLinearGradient === "function") {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#15364d");
      grad.addColorStop(0.5, "#1f6e78");
      grad.addColorStop(1, "#3d2f6b");
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, w, t);
    ctx.fillRect(0, h - t, w, t);
    ctx.fillRect(0, t, t, Math.max(0, h - t * 2));
    ctx.fillRect(w - t, t, t, Math.max(0, h - t * 2));

    // Inner accent hairline
    roundRectPath(ctx, t, t, Math.max(0, w - t * 2), Math.max(0, h - t * 2), Math.max(6, t * 0.45));
    ctx.strokeStyle = def.inner;
    ctx.lineWidth = Math.max(2, Math.round(t * 0.14));
    ctx.stroke();

    // Frame-specific procedural corner ornaments
    const dotR = Math.max(4, Math.round(t * 0.24));
    const corners = [
      [t * 0.55, t * 0.55],
      [w - t * 0.55, t * 0.55],
      [t * 0.55, h - t * 0.55],
      [w - t * 0.55, h - t * 0.55]
    ];

    if (frameId === "snow_border") {
      for (let i = 0; i < corners.length; i++) {
        drawCornerCircle(ctx, corners[i][0], corners[i][1], dotR * 1.15, def.accent);
      }
      const puffR = Math.max(5, t * 0.34);
      const step = Math.max(28, Math.round(w / 14));
      for (let x = t + step * 0.5; x < w - t; x += step) {
        drawCornerCircle(ctx, x, t * 0.9, puffR * 0.55, "rgba(255,255,255,0.75)");
      }
    } else if (frameId === "cocoa_cozy") {
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = Math.max(1.5, t * 0.08);
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([8, 6]);
      roundRectPath(ctx, t * 0.45, t * 0.45, Math.max(0, w - t * 0.9), Math.max(0, h - t * 0.9), Math.max(8, t * 0.5));
      ctx.stroke();
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
      for (let i = 0; i < corners.length; i++) {
        drawCornerCircle(ctx, corners[i][0], corners[i][1], dotR * 0.85, def.inner);
      }
    } else if (frameId === "aurora_glow") {
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = Math.max(2, t * 0.12);
      ctx.beginPath();
      ctx.moveTo(t * 0.35, t * 0.5);
      ctx.quadraticCurveTo(w * 0.5, t * 0.1, w - t * 0.35, t * 0.5);
      ctx.stroke();
      for (let i = 0; i < corners.length; i++) {
        drawCornerCircle(ctx, corners[i][0], corners[i][1], dotR * 0.75, i % 2 === 0 ? def.inner : def.accent);
      }
    } else if (frameId === "holiday_pine") {
      for (let i = 0; i < corners.length; i++) {
        const cx = corners[i][0], cy = corners[i][1];
        drawCornerCircle(ctx, cx, cy, dotR * 0.9, def.accent);
        drawCornerCircle(ctx, cx + (cx < w * 0.5 ? dotR : -dotR), cy, dotR * 0.55, def.accent);
      }
    } else {
      // clean_card: subtle corner ticks
      for (let i = 0; i < corners.length; i++) {
        drawCornerCircle(ctx, corners[i][0], corners[i][1], Math.max(2.5, dotR * 0.45), def.accent);
      }
    }

    ctx.restore();
  }

  function drawStarShape(ctx, spikes, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (Math.PI * i) / spikes - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawStampIcon(ctx, id, r) {
    const def = STAMP_DEFS[id];
    const ir = r * 0.58;
    ctx.fillStyle = def.fg;
    ctx.strokeStyle = def.stroke;
    ctx.lineWidth = Math.max(1.5, r * 0.08);

    if (id === "snowflake") {
      ctx.strokeStyle = def.fg;
      ctx.lineWidth = Math.max(2, r * 0.1);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * i) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * ir, Math.sin(a) * ir);
        ctx.stroke();
      }
      drawCornerCircle(ctx, 0, 0, r * 0.14, def.fg);
    } else if (id === "star") {
      drawStarShape(ctx, 5, ir, ir * 0.46);
      ctx.fill();
      ctx.stroke();
    } else if (id === "sparkle") {
      drawStarShape(ctx, 4, ir * 1.05, ir * 0.28);
      ctx.fill();
      ctx.stroke();
    } else if (id === "heart") {
      ctx.beginPath();
      ctx.moveTo(0, ir * 0.72);
      ctx.bezierCurveTo(-ir * 1.1, ir * 0.05, -ir * 0.95, -ir * 0.9, 0, -ir * 0.28);
      ctx.bezierCurveTo(ir * 0.95, -ir * 0.9, ir * 1.1, ir * 0.05, 0, ir * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === "snowman") {
      drawCornerCircle(ctx, 0, ir * 0.34, ir * 0.46, "#ffffff");
      ctx.stroke();
      drawCornerCircle(ctx, 0, -ir * 0.28, ir * 0.32, "#ffffff");
      ctx.stroke();
      drawCornerCircle(ctx, -ir * 0.11, -ir * 0.33, Math.max(1.2, r * 0.05), "#1b2f45");
      drawCornerCircle(ctx, ir * 0.11, -ir * 0.33, Math.max(1.2, r * 0.05), "#1b2f45");
    } else if (id === "mitten") {
      roundRectPath(ctx, -ir * 0.45, -ir * 0.55, ir * 0.9, ir * 1.0, ir * 0.42);
      ctx.fill();
      ctx.stroke();
      drawCornerCircle(ctx, ir * 0.48, -ir * 0.02, ir * 0.24, def.fg);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-ir * 0.46, ir * 0.34, ir * 0.92, ir * 0.24);
    } else if (id === "cocoa") {
      roundRectPath(ctx, -ir * 0.48, -ir * 0.28, ir * 0.88, ir * 0.82, ir * 0.16);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ir * 0.44, ir * 0.12, ir * 0.22, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      drawCornerCircle(ctx, -ir * 0.15, -ir * 0.34, ir * 0.14, "#ffffff");
      drawCornerCircle(ctx, ir * 0.12, -ir * 0.34, ir * 0.12, "#ffffff");
    } else if (id === "bell") {
      ctx.beginPath();
      ctx.arc(0, -ir * 0.08, ir * 0.48, Math.PI, 0);
      ctx.lineTo(ir * 0.62, ir * 0.44);
      ctx.lineTo(-ir * 0.62, ir * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawCornerCircle(ctx, 0, ir * 0.56, ir * 0.16, def.stroke);
    }
  }

  function drawStamp(ctx, stamp, baseR) {
    const def = STAMP_DEFS[stamp.id];
    ctx.save();
    ctx.translate(stamp.x, stamp.y);
    ctx.rotate(stamp.rotation);
    ctx.scale(stamp.scale, stamp.scale);

    // Sticker backing disc
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.fillStyle = def.bg;
    ctx.fill();
    ctx.strokeStyle = def.stroke;
    ctx.lineWidth = Math.max(2, baseR * 0.1);
    ctx.stroke();

    drawStampIcon(ctx, stamp.id, baseR);
    ctx.restore();
  }

  function drawGreeting(ctx, greeting, w, h, inset) {
    if (!isAllowedGreeting(greeting)) return;
    ctx.save();
    const fontSize = clamp(Math.round(Math.min(w, h) * 0.045), 14, 34);
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const measured = typeof ctx.measureText === "function" ? ctx.measureText(greeting).width : greeting.length * fontSize * 0.56;
    const padX = Math.round(fontSize * 0.85);
    const pillH = Math.round(fontSize * 1.75);
    const maxW = Math.max(40, w - inset * 2 - 12);
    const pillW = clamp(Math.round(measured + padX * 2), Math.min(maxW, 80), maxW);
    const px = (w - pillW) * 0.5;
    const py = clamp(h - inset - pillH - Math.round(fontSize * 0.45), inset + 4, Math.max(inset + 4, h - inset - pillH));

    roundRectPath(ctx, px, py, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = "rgba(255, 253, 245, 0.94)";
    ctx.fill();
    ctx.strokeStyle = "#1b2f45";
    ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.1));
    ctx.stroke();

    ctx.fillStyle = "#1b2f45";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(greeting, w * 0.5, py + pillH * 0.5);
    ctx.restore();
  }

  /** Pure local Canvas2D compositor over a captured WebGL frame. Never touches the network. */
  function compose(canvas, opts) {
    if (!canvas || typeof canvas.getContext !== "function") {
      return { ok: false, reason: "invalid-canvas", layers: [] };
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { ok: false, reason: "no-2d-context", layers: [] };
    }

    const input = opts && typeof opts === "object" ? opts : {};
    const w = normalizeDim(canvas.width, 800);
    const h = normalizeDim(canvas.height, 600);

    const rejected = { frame: false, greeting: false, pose: false, stamps: 0 };

    let frame = DEFAULT_FRAME;
    if (input.frame !== undefined && input.frame !== null) {
      if (isAllowedFrame(input.frame)) frame = input.frame;
      else rejected.frame = true;
    }

    let greeting = null;
    if (input.greeting !== undefined && input.greeting !== null && input.greeting !== "") {
      if (isAllowedGreeting(input.greeting)) greeting = input.greeting;
      else rejected.greeting = true;
    }

    let pose = null;
    if (input.pose !== undefined && input.pose !== null) {
      if (isAllowedPose(input.pose)) pose = input.pose;
      else rejected.pose = true;
    }

    const inset = frameInset(frame, w, h);
    const baseR = baseStampRadius(w, h);
    const clampedStamps = [];
    if (Array.isArray(input.stamps)) {
      for (let i = 0; i < input.stamps.length; i++) {
        if (clampedStamps.length >= MAX_STAMPS) {
          rejected.stamps += 1;
          continue;
        }
        const tx = stampTransform(input.stamps[i], w, h, inset);
        if (!tx) rejected.stamps += 1;
        else clampedStamps.push(tx);
      }
    }

    const layers = [];

    // 1. Optional captured WebGL frame blit
    if (input.sourceCanvas && input.sourceCanvas !== canvas && typeof ctx.drawImage === "function") {
      if (typeof ctx.clearRect === "function") ctx.clearRect(0, 0, w, h);
      ctx.drawImage(input.sourceCanvas, 0, 0, w, h);
      layers.push("source");
    }

    // 2. Closed preset frame overlay
    drawFrame(ctx, frame, w, h, inset);
    layers.push("frame");

    // 3. Closed whitelisted stamp stickers (clamped inside card bounds)
    if (clampedStamps.length > 0) {
      for (let i = 0; i < clampedStamps.length; i++) {
        drawStamp(ctx, clampedStamps[i], baseR);
      }
      layers.push("stamps");
    }

    // 4. Closed playful greeting badge (zero free text)
    if (greeting !== null) {
      drawGreeting(ctx, greeting, w, h, inset);
      layers.push("greeting");
    }

    return {
      ok: true,
      width: w,
      height: h,
      frame,
      pose,
      greeting,
      stamps: clampedStamps,
      rejected,
      layers
    };
  }

  /** Export composed canvas to a local raster data URL. Zero uploads, zero network. */
  function exportDataUrl(canvas, opts) {
    if (!canvas || typeof canvas.toDataURL !== "function") return "";
    const input = opts && typeof opts === "object" ? opts : {};
    const mime = ALLOWED_EXPORT_MIMES.includes(input.type) ? input.type : "image/png";
    if (mime === "image/png") return String(canvas.toDataURL(mime) || "");
    const quality = clamp(finiteOr(input.quality, 0.92), 0.5, 1.0);
    return String(canvas.toDataURL(mime, quality) || "");
  }

  /** Trigger a strictly local file download (no network, fixed safe filename). */
  function downloadLocal(canvas, opts) {
    const input = opts && typeof opts === "object" ? opts : {};
    const mime = ALLOWED_EXPORT_MIMES.includes(input.type) ? input.type : "image/png";
    const url = exportDataUrl(canvas, { type: mime, quality: input.quality });
    if (!url || typeof document === "undefined" || !document.createElement) return false;
    const link = document.createElement("a");
    link.download = `snow-day-postcard.${EXPORT_EXT[mime]}`;
    link.href = url;
    if (typeof link.click === "function") {
      link.click();
      return true;
    }
    return false;
  }

  function detectReduceMotion(explicit) {
    if (typeof explicit === "boolean") return explicit;
    if (SD.E && SD.E.reduceMotion) return true;
    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    try {
      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        return !!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  /** Headless accessible UI state machine for keyboard, 1-switch, and touch selection. */
  function createUIState(initial) {
    const init = initial && typeof initial === "object" ? initial : {};
    const state = {
      open: !!init.open,
      frame: isAllowedFrame(init.frame) ? init.frame : DEFAULT_FRAME,
      greeting: init.greeting === null || init.greeting === ""
        ? null
        : (isAllowedGreeting(init.greeting) ? init.greeting : DEFAULT_GREETING),
      pose: isAllowedPose(init.pose) ? init.pose : DEFAULT_POSE,
      stamps: [],
      activeTab: typeof init.activeTab === "string" && TAB_SET.has(init.activeTab) ? init.activeTab : "frame",
      focusIndex: 0,
      reduceMotion: detectReduceMotion(init.reduceMotion),
      minTargetPx: Math.max(MIN_TARGET_PX, finiteOr(init.minTargetPx, MIN_TARGET_PX)),
      cardWidth: normalizeDim(init.cardWidth, 800),
      cardHeight: normalizeDim(init.cardHeight, 600)
    };

    if (Array.isArray(init.stamps)) {
      const inset = frameInset(state.frame, state.cardWidth, state.cardHeight);
      for (let i = 0; i < init.stamps.length && state.stamps.length < MAX_STAMPS; i++) {
        const tx = stampTransform(init.stamps[i], state.cardWidth, state.cardHeight, inset);
        if (tx) state.stamps.push(tx);
      }
    }

    function currentItems() {
      if (state.activeTab === "frame") {
        return FRAMES.map((id) => ({ kind: "frame", id, label: FRAME_DEFS[id].label, selected: state.frame === id }));
      }
      if (state.activeTab === "stamps") {
        return STAMPS.map((id) => ({ kind: "stamp", id, label: STAMP_DEFS[id].label, selected: false }));
      }
      if (state.activeTab === "greeting") {
        return [{ kind: "greeting", id: null, label: "No Badge", selected: state.greeting === null }].concat(
          GREETINGS.map((g) => ({ kind: "greeting", id: g, label: g, selected: state.greeting === g }))
        );
      }
      return POSES.map((id) => ({ kind: "pose", id, label: POSE_DEFS[id].label, selected: state.pose === id }));
    }

    function clampFocus() {
      const len = currentItems().length;
      if (len === 0) state.focusIndex = 0;
      else state.focusIndex = ((state.focusIndex % len) + len) % len;
    }

    function reclampStamps() {
      const inset = frameInset(state.frame, state.cardWidth, state.cardHeight);
      state.stamps = state.stamps
        .map((s) => stampTransform(s, state.cardWidth, state.cardHeight, inset))
        .filter(Boolean);
    }

    function api() {
      return {
        getState() {
          return {
            open: state.open,
            frame: state.frame,
            greeting: state.greeting,
            pose: state.pose,
            stamps: state.stamps.map((s) => Object.assign({}, s)),
            activeTab: state.activeTab,
            focusIndex: state.focusIndex,
            reduceMotion: state.reduceMotion,
            minTargetPx: state.minTargetPx,
            cardWidth: state.cardWidth,
            cardHeight: state.cardHeight
          };
        },
        open() {
          state.open = true;
          clampFocus();
          return true;
        },
        close() {
          if (!state.open) return false;
          state.open = false;
          return true;
        },
        setReduceMotion(val) {
          state.reduceMotion = !!val;
          return state.reduceMotion;
        },
        motionDurationMs(normalMs) {
          const ms = Math.max(0, finiteOr(normalMs, 0));
          return state.reduceMotion ? 0 : ms;
        },
        setTab(tab) {
          if (typeof tab !== "string" || !TAB_SET.has(tab)) return false;
          state.activeTab = tab;
          state.focusIndex = 0;
          return true;
        },
        setFrame(id) {
          if (!isAllowedFrame(id)) return false;
          state.frame = id;
          reclampStamps();
          return true;
        },
        setGreeting(id) {
          if (id === null || id === "") {
            state.greeting = null;
            return true;
          }
          if (!isAllowedGreeting(id)) return false;
          state.greeting = id;
          return true;
        },
        setPose(id) {
          if (!isAllowedPose(id)) return false;
          state.pose = id;
          return true;
        },
        addStamp(stamp) {
          if (state.stamps.length >= MAX_STAMPS) return null;
          const inset = frameInset(state.frame, state.cardWidth, state.cardHeight);
          const candidate = stamp && typeof stamp === "object"
            ? stamp
            : { id: stamp, x: state.cardWidth * 0.5, y: state.cardHeight * 0.5 };
          const tx = stampTransform(candidate, state.cardWidth, state.cardHeight, inset);
          if (!tx) return null;
          state.stamps.push(tx);
          return Object.assign({}, tx);
        },
        moveStamp(index, dx, dy) {
          if (!Number.isInteger(index) || index < 0 || index >= state.stamps.length) return null;
          const cur = state.stamps[index];
          const inset = frameInset(state.frame, state.cardWidth, state.cardHeight);
          const moved = stampTransform(
            { id: cur.id, x: cur.x + finiteOr(dx, 0), y: cur.y + finiteOr(dy, 0), scale: cur.scale, rotation: cur.rotation },
            state.cardWidth,
            state.cardHeight,
            inset
          );
          if (!moved) return null;
          state.stamps[index] = moved;
          return Object.assign({}, moved);
        },
        removeStamp(index) {
          if (!Number.isInteger(index) || index < 0 || index >= state.stamps.length) return false;
          state.stamps.splice(index, 1);
          return true;
        },
        clearStamps() {
          state.stamps = [];
        },
        getItems: currentItems,
        selectItem(index) {
          const items = currentItems();
          if (!Number.isInteger(index) || index < 0 || index >= items.length) return null;
          state.focusIndex = index;
          const item = items[index];
          if (item.kind === "frame") {
            apiObj.setFrame(item.id);
            return { action: "select", kind: "frame", id: item.id };
          }
          if (item.kind === "stamp") {
            const offset = (state.stamps.length % 5 - 2) * 32;
            const added = apiObj.addStamp({ id: item.id, x: state.cardWidth * 0.5 + offset, y: state.cardHeight * 0.45 });
            return { action: "select", kind: "stamp", id: item.id, stamp: added };
          }
          if (item.kind === "greeting") {
            apiObj.setGreeting(item.id);
            return { action: "select", kind: "greeting", id: item.id };
          }
          apiObj.setPose(item.id);
          return { action: "select", kind: "pose", id: item.id };
        },
        handleKey(ev) {
          if (!state.open || !ev || ev.ctrlKey || ev.metaKey || ev.altKey) {
            return { handled: false, action: "none" };
          }
          const key = ev.key;
          if (key === "Escape") {
            state.open = false;
            return { handled: true, action: "close" };
          }
          const items = currentItems();
          const len = items.length;
          if (key === "ArrowRight" || key === "ArrowDown" || (key === "Tab" && !ev.shiftKey)) {
            if (len > 0) state.focusIndex = (state.focusIndex + 1) % len;
            return { handled: true, action: "focus", focusIndex: state.focusIndex };
          }
          if (key === "ArrowLeft" || key === "ArrowUp" || (key === "Tab" && ev.shiftKey)) {
            if (len > 0) state.focusIndex = (state.focusIndex - 1 + len) % len;
            return { handled: true, action: "focus", focusIndex: state.focusIndex };
          }
          if (key === "Enter" || key === " ") {
            if (len === 0) return { handled: true, action: "none" };
            const res = apiObj.selectItem(state.focusIndex);
            return Object.assign({ handled: true }, res);
          }
          return { handled: false, action: "none" };
        },
        scanItems() {
          return currentItems().map((item, idx) => ({
            kind: item.kind,
            id: item.id,
            label: item.label,
            index: idx,
            minTargetPx: state.minTargetPx
          }));
        },
        toComposeOptions() {
          return {
            frame: state.frame,
            greeting: state.greeting,
            pose: state.pose,
            stamps: state.stamps.map((s) => Object.assign({}, s))
          };
        }
      };
    }

    const apiObj = api();
    return apiObj;
  }

  /** Accessible DOM selector helper wrapping createUIState (zero free-text inputs, >=44px targets). */
  function createUI(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const ctrl = createUIState(cfg);
    let root = null;
    let prevFocus = null;
    let keyListener = null;

    function notifyChange() {
      if (typeof cfg.onChange === "function") cfg.onChange(ctrl.getState());
    }

    function announce(msg) {
      if (SD.Access && typeof SD.Access.announce === "function") SD.Access.announce(msg);
    }

    function injectStyles() {
      if (typeof document === "undefined" || !document.head || document.getElementById("sdPostcardStyle")) return;
      const st = document.createElement("style");
      st.id = "sdPostcardStyle";
      st.textContent = CSS;
      document.head.appendChild(st);
    }

    function applyButtonSize(btn) {
      const sz = `${ctrl.getState().minTargetPx}px`;
      btn.style.minWidth = sz;
      btn.style.minHeight = sz;
      btn.setAttribute("data-min-target", String(ctrl.getState().minTargetPx));
    }

    function stopScanIfAny() {
      if (SD.Access && typeof SD.Access.stopScan === "function") SD.Access.stopScan();
    }

    function startScanIfNeeded() {
      if (!root || root.hidden || !SD.Access || typeof SD.Access.is !== "function" || !SD.Access.is("switchScan")) return;
      if (typeof SD.Access.startScan !== "function") return;
      const btns = Array.from(root.querySelectorAll("button"));
      SD.Access.startScan(btns, (b) => {
        b.click();
        if (root && !root.hidden && typeof SD.Access.isScanning === "function" && !SD.Access.isScanning()) {
          startScanIfNeeded();
        }
      });
    }

    function render() {
      if (!root) return;
      const snap = ctrl.getState();
      root.hidden = !snap.open;
      root.classList.toggle("pc-reduce-motion", snap.reduceMotion);

      const tabRow = root.querySelector(".pc-tabs");
      tabRow.innerHTML = "";
      TABS.forEach((tab) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pc-btn";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(snap.activeTab === tab));
        b.textContent = tab.charAt(0).toUpperCase() + tab.slice(1);
        applyButtonSize(b);
        b.onclick = () => {
          ctrl.setTab(tab);
          render();
          notifyChange();
          startScanIfNeeded();
        };
        tabRow.appendChild(b);
      });

      const grid = root.querySelector(".pc-grid");
      grid.innerHTML = "";
      ctrl.getItems().forEach((item, idx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pc-btn";
        b.setAttribute("aria-pressed", String(!!item.selected));
        b.setAttribute("aria-label", item.kind === "stamp" ? `Add ${item.label} stamp` : item.label);
        if (item.kind === "stamp") b.textContent = `${STAMP_DEFS[item.id].icon} ${item.label}`;
        else if (item.kind === "pose") b.textContent = `${POSE_DEFS[item.id].icon} ${item.label}`;
        else b.textContent = item.label;
        applyButtonSize(b);
        b.onclick = () => {
          ctrl.selectItem(idx);
          if (item.kind === "pose" && typeof cfg.onPose === "function") cfg.onPose(item.id);
          announce(item.kind === "stamp" ? `Added ${item.label} stamp` : item.label);
          render();
          notifyChange();
        };
        grid.appendChild(b);
      });

      const tray = root.querySelector(".pc-tray");
      tray.innerHTML = "";
      if (snap.stamps.length > 0) {
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "pc-btn";
        clearBtn.textContent = `Clear Stamps (${snap.stamps.length})`;
        applyButtonSize(clearBtn);
        clearBtn.onclick = () => {
          ctrl.clearStamps();
          announce("Cleared stamps");
          render();
          notifyChange();
        };
        tray.appendChild(clearBtn);
      }

      const buttons = Array.from(grid.querySelectorAll("button"));
      if (snap.open && buttons[snap.focusIndex]) {
        buttons[snap.focusIndex].focus({ preventScroll: true });
      }
    }

    function ensureDom() {
      if (root || typeof document === "undefined" || !document.body) return;
      injectStyles();
      root = document.createElement("section");
      root.id = "sdPostcard";
      root.hidden = true;
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
      root.setAttribute("aria-labelledby", "sdPostcardTitle");

      const card = document.createElement("div");
      card.className = "pc-card";

      const head = document.createElement("div");
      head.className = "pc-head";
      const h2 = document.createElement("h2");
      h2.id = "sdPostcardTitle";
      h2.textContent = "Winter Postcard";
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "pc-btn pc-btn-close";
      closeBtn.setAttribute("aria-label", "Close postcard editor");
      closeBtn.textContent = "Close";
      applyButtonSize(closeBtn);
      closeBtn.onclick = () => close();
      head.appendChild(h2);
      head.appendChild(closeBtn);

      const tabs = document.createElement("div");
      tabs.className = "pc-tabs";
      tabs.setAttribute("role", "tablist");
      tabs.setAttribute("aria-label", "Postcard options");

      const grid = document.createElement("div");
      grid.className = "pc-grid";

      const tray = document.createElement("div");
      tray.className = "pc-tray";

      const foot = document.createElement("div");
      foot.className = "pc-foot";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "pc-btn pc-btn-primary";
      saveBtn.textContent = "Save Postcard";
      applyButtonSize(saveBtn);
      saveBtn.onclick = () => {
        if (typeof cfg.onExport === "function") cfg.onExport(ctrl.toComposeOptions());
      };
      foot.appendChild(saveBtn);

      card.appendChild(head);
      card.appendChild(tabs);
      card.appendChild(grid);
      card.appendChild(tray);
      card.appendChild(foot);
      root.appendChild(card);
      document.body.appendChild(root);

      keyListener = (e) => {
        if (!ctrl.getState().open) return;
        const res = ctrl.handleKey(e);
        if (!res.handled) return;
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        if (res.action === "close") {
          finishClose();
        } else {
          if (res.action === "select" && res.kind === "pose" && typeof cfg.onPose === "function") {
            cfg.onPose(res.id);
          }
          render();
          notifyChange();
        }
      };
      window.addEventListener("keydown", keyListener, true);
    }

    function finishClose() {
      stopScanIfAny();
      if (root) root.hidden = true;
      if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === "function") {
        prevFocus.focus({ preventScroll: true });
      }
      prevFocus = null;
      if (typeof cfg.onClose === "function") cfg.onClose();
      notifyChange();
    }

    function open() {
      ensureDom();
      if (typeof document !== "undefined") prevFocus = document.activeElement;
      ctrl.open();
      render();
      announce("Winter Postcard editor opened. Press Escape to close.");
      startScanIfNeeded();
      notifyChange();
    }

    function close() {
      if (!ctrl.close()) return;
      finishClose();
    }

    function destroy() {
      stopScanIfAny();
      if (keyListener && typeof window !== "undefined") {
        window.removeEventListener("keydown", keyListener, true);
      }
      keyListener = null;
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null;
      prevFocus = null;
    }

    return {
      state: ctrl,
      open,
      close,
      destroy,
      getState: () => ctrl.getState(),
      isOpen: () => ctrl.getState().open
    };
  }

  SD.Postcard = Object.freeze({
    FRAMES,
    STAMPS,
    GREETINGS,
    POSES,
    TABS,
    FRAME_DEFS,
    STAMP_DEFS,
    POSE_DEFS,
    MAX_STAMPS,
    MIN_TARGET_PX,
    isAllowedFrame,
    isAllowedStamp,
    isAllowedGreeting,
    isAllowedPose,
    stampTransform,
    compose,
    exportDataUrl,
    downloadLocal,
    createUIState,
    createUI
  });
})(window.SD);
