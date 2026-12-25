/* Snow Day core: walkable Timber Resort Lodge interior (SD.Lodge).
   Separately loaded, Chromebook-lean (<125 draw calls) stylized luxury alpine lodge
   with a vaulted Grand Main Hall (river-stone fireplace, two-tier antler chandelier,
   holiday tree, cozy fireside lounge, 4 boutique stations, grand double chalet doors)
   and an open-archway Pet Parlor displaying all 12 live animated companion pets.

   Public API:
     SD.Lodge.enter(kid, opts)     opts: { player, onShop(tab), onExit(), squallWarmup? }
     SD.Lodge.exit()
     SD.Lodge.ROOM                 { x0, x1, z0, z1 }
     SD.Lodge.WALLS                { backZ, frontZ, leftX, rightX, partX, archZ0, archZ1, hMain, hParlor }
     SD.Lodge.STATIONS             [{ id, tab, name, icon, pos, stand, face, color }]
     SD.Lodge.go(id)               -> Promise<bool> walk to station and trigger its action
     SD.Lodge.jump()               -> bool
     SD.Lodge.refreshPlayer()      sync companion pet + saved variant if player.equip.pet changes
     SD.Lodge.lockCamera(locked)   yield follow camera while an external overlay frames the kid
     SD.Lodge.setCameraMode(m)
     SD.Lodge.cycleCamera()
     SD.Lodge.stats()              -> { calls, triangles }
     SD.Lodge.test                 { go(id), jump(), camera(m), cameraLook(pos, look), resetCamera(), walkTo(x, z), tap(x, z), state() } */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, A = SD.A;
  if (!E || !E.ok) return;

  const T3 = window.THREE;
  const TAU = Math.PI * 2;
  const WALK_SPEED = 4.4;

  /* ---------- Geometry Primitives & Shared Materials ---------- */
  const box = (w, h, d) => new T3.BoxGeometry(w, h, d);
  const ball = (r, a, b) => new T3.SphereGeometry(r, a || 8, b || 6);
  const dome = (r, a, b) => new T3.SphereGeometry(r, a || 10, b || 5, 0, TAU, 0, Math.PI / 2);
  const cyl = (r1, r2, h, n) => new T3.CylinderGeometry(r1, r2, h, n || 8);
  const cone = (r, h, n) => new T3.ConeGeometry(r, h, n || 8);
  const torus = (r, t, sr, st) => new T3.TorusGeometry(r, t, sr || 6, st || 14);

  const VM = () => E.vmat({ sparkle: false, rim: 0.9, fill: 0.16, wood: true });
  const VM_STONE = () => getMat("lodge.stoneMat", () => E.soft(new T3.MeshLambertMaterial({ vertexColors: true }), { sparkle: false, rim: 0.65, fill: 0.14, spec: 0.25, stone: true }));
  const VM_FABRIC = () => E.vmat({ sparkle: false, rim: 0.45, fill: 0.16, fabric: true });
  const VM_SNOW = () => E.vmat({ sparkle: true, rim: 0.7, fill: 0.12, ice: true, spec: 0.45 });
  const GLOW_MAT = () => {
    if (SD.Scenery && SD.Scenery.glowMat) return SD.Scenery.glowMat();
    return E.basic(0xffffff, { vertexColors: true });
  };
  const HALO_MAT = () => {
    if (SD.Scenery && SD.Scenery.haloMat) return SD.Scenery.haloMat();
    return E.basic(0xffd282, { transparent: true, opacity: 0.2, depthWrite: false });
  };

  /* Cached procedural textures (marked shared so E.dispose never frees cached assets). */
  const texCache = {};
  function getFrostTex() {
    if (texCache.frost) return texCache.frost;
    const t = E.canvasTex(256, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = "rgba(180,220,255,0.06)";
      g.fillRect(0, 0, w, h);
      const corner = (cx, cy, r) => {
        const gr = g.createRadialGradient(cx, cy, 4, cx, cy, r);
        gr.addColorStop(0, "rgba(244,250,255,0.82)");
        gr.addColorStop(0.55, "rgba(216,236,255,0.34)");
        gr.addColorStop(1, "rgba(216,236,255,0)");
        g.fillStyle = gr;
        g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
      };
      corner(0, 0, 74); corner(w, 0, 74); corner(0, h, 86); corner(w, h, 86);
      const sill = g.createLinearGradient(0, h - 38, 0, h);
      sill.addColorStop(0, "rgba(240,248,255,0)");
      sill.addColorStop(1, "rgba(245,250,255,0.82)");
      g.fillStyle = sill;
      g.fillRect(0, h - 38, w, 38);
      // delicate radial corner frost blooms & fine crystalline stipples (no hard streaks)
      [[10, 10, 1, 1], [w - 10, 10, -1, 1], [10, h - 14, 1, -1], [w - 10, h - 14, -1, -1]].forEach(([x, y, sx, sy]) => {
        const rg = g.createRadialGradient(x, y, 2, x, y, 52);
        rg.addColorStop(0, "rgba(248,252,255,0.52)");
        rg.addColorStop(0.45, "rgba(224,240,255,0.22)");
        rg.addColorStop(1, "rgba(216,236,255,0)");
        g.fillStyle = rg;
        g.beginPath(); g.arc(x, y, 52, 0, TAU); g.fill();
        g.fillStyle = "rgba(255,255,255,0.34)";
        for (let k = 0; k < 6; k++) {
          const a = (k / 5) * Math.PI * 0.48;
          const r = 14 + (k % 3) * 9;
          g.beginPath();
          g.arc(x + sx * Math.cos(a) * r, y + sy * Math.sin(a) * r, 1.4 + (k % 2) * 0.8, 0, TAU);
          g.fill();
        }
      });
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.frost = t);
  }

  function getMirrorTex() {
    if (texCache.mirror) return texCache.mirror;
    const t = E.canvasTex(128, 192, (g, w, h) => {
      // rich silvered alpine glass base with subtle warm lodge bounce at bottom
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, "#d4ecff");
      gr.addColorStop(0.42, "#9ec6ea");
      gr.addColorStop(0.75, "#b9d7ef");
      gr.addColorStop(1, "#a69e9c");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      // subtle warm hearth-amber floor reflection glow
      const warm = g.createRadialGradient(w * 0.5, h * 0.92, 6, w * 0.5, h * 0.92, w * 0.95);
      warm.addColorStop(0, "rgba(255, 206, 146, 0.34)");
      warm.addColorStop(0.6, "rgba(255, 222, 178, 0.14)");
      warm.addColorStop(1, "rgba(255, 222, 178, 0)");
      g.fillStyle = warm;
      g.fillRect(0, 0, w, h);
      // diagonal satin specular reflection sweeps
      g.save();
      g.fillStyle = "rgba(255,255,255,0.44)";
      g.beginPath(); g.moveTo(14, 0); g.lineTo(44, 0); g.lineTo(w, h * 0.62); g.lineTo(w, h * 0.80); g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,0.26)";
      g.beginPath(); g.moveTo(54, 0); g.lineTo(66, 0); g.lineTo(w, h * 0.42); g.lineTo(w, h * 0.50); g.closePath(); g.fill();
      g.fillStyle = "rgba(255,255,255,0.18)";
      g.beginPath(); g.moveTo(0, h * 0.48); g.lineTo(0, h * 0.60); g.lineTo(w * 0.56, h); g.lineTo(w * 0.40, h); g.closePath(); g.fill();
      // soft warm chandelier reflection glints
      [[w * 0.32, h * 0.24, 16], [w * 0.64, h * 0.32, 11]].forEach(([gx, gy, r]) => {
        const bg = g.createRadialGradient(gx, gy, 1, gx, gy, r);
        bg.addColorStop(0, "rgba(255, 248, 220, 0.58)");
        bg.addColorStop(1, "rgba(255, 248, 220, 0)");
        g.fillStyle = bg;
        g.beginPath(); g.arc(gx, gy, r, 0, TAU); g.fill();
      });
      // beveled glass inner edge sheen
      g.strokeStyle = "rgba(255,255,255,0.58)";
      g.lineWidth = 4;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.strokeStyle = "rgba(42,68,108,0.28)";
      g.lineWidth = 2;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.restore();
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.mirror = t);
  }

  function getPaintingTex() {
    if (texCache.painting) return texCache.painting;
    const t = E.canvasTex(256, 192, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h * 0.72);
      sky.addColorStop(0, "#142454");
      sky.addColorStop(0.45, "#2b528c");
      sky.addColorStop(1, "#f2b886");
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      // soft aurora ribbon in sky
      const aur = g.createLinearGradient(0, 18, w, 64);
      aur.addColorStop(0, "rgba(74, 240, 198, 0)");
      aur.addColorStop(0.35, "rgba(90, 245, 200, 0.45)");
      aur.addColorStop(0.7, "rgba(164, 128, 255, 0.35)");
      aur.addColorStop(1, "rgba(164, 128, 255, 0)");
      g.fillStyle = aur;
      g.beginPath();
      g.moveTo(0, 48); g.quadraticCurveTo(w * 0.35, 16, w * 0.68, 42);
      g.quadraticCurveTo(w * 0.85, 56, w, 26); g.lineTo(w, 66);
      g.quadraticCurveTo(w * 0.7, 82, w * 0.35, 56); g.quadraticCurveTo(w * 0.15, 42, 0, 70);
      g.closePath(); g.fill();
      // snow-capped alpine peaks
      g.fillStyle = "#5b77a8";
      g.beginPath(); g.moveTo(0, 134); g.lineTo(58, 62); g.lineTo(118, 124); g.lineTo(176, 48); g.lineTo(256, 128); g.lineTo(256, h); g.lineTo(0, h); g.closePath(); g.fill();
      g.fillStyle = "#e8f2ff";
      g.beginPath(); g.moveTo(58, 62); g.lineTo(38, 92); g.lineTo(54, 88); g.lineTo(66, 98); g.lineTo(84, 88); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(176, 48); g.lineTo(148, 86); g.lineTo(166, 82); g.lineTo(182, 92); g.lineTo(205, 82); g.closePath(); g.fill();
      // snow meadow & cozy cabin glow
      g.fillStyle = "#d9e8fa";
      g.beginPath(); g.moveTo(0, 128); g.quadraticCurveTo(w * 0.5, 114, w, 132); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
      // dark silhouette pines
      g.fillStyle = "#173c32";
      [[24, 140, 24], [44, 146, 18], [214, 142, 26], [234, 148, 20]].forEach(([px, py, ph]) => {
        g.beginPath(); g.moveTo(px, py - ph); g.lineTo(px - ph * 0.4, py); g.lineTo(px + ph * 0.4, py); g.closePath(); g.fill();
      });
      // warm glowing lodge cabin
      g.fillStyle = "#4b2a16";
      g.fillRect(114, 126, 26, 18);
      g.fillStyle = "#f2f7ff";
      g.beginPath(); g.moveTo(109, 127); g.lineTo(127, 113); g.lineTo(145, 127); g.closePath(); g.fill();
      g.fillStyle = "#ffd166";
      g.fillRect(121, 131, 10, 9);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.painting = t);
  }

  function getParlorPaintingTex() {
    if (texCache.parlorPainting) return texCache.parlorPainting;
    const t = E.canvasTex(256, 192, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h * 0.72);
      sky.addColorStop(0, "#18295c");
      sky.addColorStop(0.55, "#3a5f9e");
      sky.addColorStop(1, "#f0be96");
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      // twinkling stars
      g.fillStyle = "rgba(255,250,224,0.85)";
      [[30, 24], [72, 18], [118, 32], [174, 20], [218, 34], [200, 56]].forEach(([sx, sy]) => {
        g.beginPath(); g.arc(sx, sy, 1.7, 0, TAU); g.fill();
      });
      // snowy pine hills
      g.fillStyle = "#6c88b8";
      g.beginPath(); g.moveTo(0, 124); g.quadraticCurveTo(w * 0.3, 86, w * 0.6, 118); g.quadraticCurveTo(w * 0.85, 92, w, 122); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
      g.fillStyle = "#e6f1ff";
      g.beginPath(); g.moveTo(0, 130); g.quadraticCurveTo(w * 0.5, 112, w, 132); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
      // cozy snowy pet cabin
      g.fillStyle = "#6b3e22";
      g.fillRect(92, 100, 72, 42);
      g.fillStyle = "#f4f8ff";
      g.beginPath(); g.moveTo(82, 102); g.lineTo(128, 70); g.lineTo(174, 102); g.closePath(); g.fill();
      g.fillStyle = "#ffd166";
      g.fillRect(104, 112, 16, 15);
      g.fillRect(136, 112, 16, 15);
      g.fillStyle = "#3f2210";
      g.fillRect(122, 120, 12, 22);
      // dark snow-dusted pines
      g.fillStyle = "#1b4a3c";
      [[34, 136, 30], [56, 142, 22], [204, 138, 28], [228, 144, 22]].forEach(([px, py, ph]) => {
        g.beginPath(); g.moveTo(px, py - ph); g.lineTo(px - ph * 0.42, py); g.lineTo(px + ph * 0.42, py); g.closePath(); g.fill();
      });
      // frosted pawprints trail in foreground snow
      g.fillStyle = "rgba(74, 112, 164, 0.55)";
      [[64, 166], [92, 158], [122, 166], [154, 158], [186, 165]].forEach(([px, py]) => {
        g.beginPath(); g.ellipse(px, py, 5, 3.8, 0, 0, TAU); g.fill();
        [[-5, -5], [-1.5, -6.5], [2, -6.5], [5, -5]].forEach(([dx, dy]) => {
          g.beginPath(); g.arc(px + dx, py + dy, 1.8, 0, TAU); g.fill();
        });
      });
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.parlorPainting = t);
  }

  function getAoPadTex() {
    if (texCache.aoPad) return texCache.aoPad;
    const t = E.canvasTex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
      gr.addColorStop(0, "rgba(18, 8, 3, 0.95)");
      gr.addColorStop(0.52, "rgba(20, 9, 4, 0.56)");
      gr.addColorStop(1, "rgba(20, 9, 4, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.aoPad = t);
  }

  function getHearthGlowTex() {
    if (texCache.hearthGlow) return texCache.hearthGlow;
    const t = E.canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.44, 4, w * 0.5, h * 0.48, w * 0.5);
      gr.addColorStop(0.0, "rgba(255, 194, 96, 0.92)");
      gr.addColorStop(0.32, "rgba(255, 134, 42, 0.58)");
      gr.addColorStop(0.68, "rgba(232, 86, 18, 0.22)");
      gr.addColorStop(1.0, "rgba(180, 52, 8, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.hearthGlow = t);
  }

  function getWarmHaloTex() {
    if (texCache.warmHalo) return texCache.warmHalo;
    const t = E.canvasTex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w * 0.5, h * 0.5, 1, w * 0.5, h * 0.5, w * 0.5);
      gr.addColorStop(0.0, "rgba(255, 250, 224, 0.96)");
      gr.addColorStop(0.28, "rgba(255, 206, 108, 0.54)");
      gr.addColorStop(0.65, "rgba(255, 148, 44, 0.18)");
      gr.addColorStop(1.0, "rgba(255, 120, 24, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.warmHalo = t);
  }

  function getMoonWashTex() {
    if (texCache.moonWash) return texCache.moonWash;
    const t = E.canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      // crisp cool starry twilight-blue moonlit window floor shaft
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, "rgba(154, 206, 255, 0.0)");
      grad.addColorStop(0.12, "rgba(148, 204, 255, 0.74)");
      grad.addColorStop(0.52, "rgba(116, 176, 248, 0.44)");
      grad.addColorStop(0.86, "rgba(86, 146, 232, 0.15)");
      grad.addColorStop(1.0, "rgba(74, 126, 210, 0.0)");
      g.save();
      g.beginPath();
      g.moveTo(w * 0.12, 0);
      g.lineTo(w * 0.88, 0);
      g.lineTo(w * 0.99, h);
      g.lineTo(w * 0.01, h);
      g.closePath();
      g.clip();
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      // soft mullion shadow breaks across the moonlit wash
      g.globalCompositeOperation = "destination-out";
      [0.33, 0.50, 0.67].forEach((u) => {
        const mx = w * u;
        const mg = g.createLinearGradient(mx - 8, 0, mx + 8, 0);
        mg.addColorStop(0, "rgba(0,0,0,0)");
        mg.addColorStop(0.5, "rgba(0,0,0,0.46)");
        mg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = mg;
        g.fillRect(mx - 8, 0, 16, h);
      });
      // feather left & right edges smoothly
      const sideL = g.createLinearGradient(0, 0, w * 0.22, 0);
      sideL.addColorStop(0, "rgba(0,0,0,1)");
      sideL.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = sideL;
      g.fillRect(0, 0, w * 0.22, h);
      const sideR = g.createLinearGradient(w * 0.78, 0, w, 0);
      sideR.addColorStop(0, "rgba(0,0,0,0)");
      sideR.addColorStop(1, "rgba(0,0,0,1)");
      g.fillStyle = sideR;
      g.fillRect(w * 0.78, 0, w * 0.22, h);
      g.restore();
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.moonWash = t);
  }

  function getRideShadowTex() {
    if (texCache.rideShadow) return texCache.rideShadow;
    const t = E.canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const blob = (cx0, cy0, rx0, ry0, a0) => {
        g.save();
        g.translate(cx0, cy0);
        g.scale(1, ry0 / rx0);
        const gr = g.createRadialGradient(0, 0, rx0 * 0.14, 0, 0, rx0);
        gr.addColorStop(0, "rgba(18, 9, 4, " + a0 + ")");
        gr.addColorStop(0.55, "rgba(20, 10, 5, " + (a0 * 0.56).toFixed(2) + ")");
        gr.addColorStop(1, "rgba(20, 10, 5, 0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, rx0, 0, TAU);
        g.fill();
        g.restore();
      };
      // central rear track & hull contact shadow
      blob(w * 0.5, h * 0.42, w * 0.28, h * 0.28, 0.88);
      // grounded front twin ski runner contact shadows (bottom of canvas = local +z ski tips)
      blob(w * 0.26, h * 0.76, w * 0.13, h * 0.18, 0.86);
      blob(w * 0.74, h * 0.76, w * 0.13, h * 0.18, 0.86);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.rideShadow = t);
  }

  function getStationMatTex(hexColor) {
    const key = "stMat_" + hexColor;
    if (texCache[key]) return texCache[key];
    const hex = U.hex(hexColor || 0x1f3356);
    const t = E.canvasTex(128, 128, (g, w, h) => {
      const cx0 = w * 0.5, cy0 = h * 0.5;
      g.clearRect(0, 0, w, h);
      // braided oat-linen outer border
      g.fillStyle = "#dfd0b4";
      g.beginPath(); g.arc(cx0, cy0, 61, 0, TAU); g.fill();
      g.strokeStyle = "#8a6038";
      g.lineWidth = 3;
      g.stroke();
      // rich woven alpine medallion ring
      g.fillStyle = hex;
      g.beginPath(); g.arc(cx0, cy0, 53, 0, TAU); g.fill();
      // warm antique-gold braided inner stitch ring
      g.strokeStyle = "#e3b95a";
      g.setLineDash([5, 4]);
      g.lineWidth = 2.6;
      g.beginPath(); g.arc(cx0, cy0, 45, 0, TAU); g.stroke();
      g.setLineDash([]);
      // alpine-navy accent band
      g.strokeStyle = "#1f3356";
      g.lineWidth = 3.5;
      g.beginPath(); g.arc(cx0, cy0, 38, 0, TAU); g.stroke();
      // warm cream woven inner medallion
      g.fillStyle = "#f3ebd8";
      g.beginPath(); g.arc(cx0, cy0, 33, 0, TAU); g.fill();
      g.strokeStyle = "#c9962c";
      g.lineWidth = 2.5;
      g.stroke();
      // subtle alpine compass-star weave in center
      g.strokeStyle = "rgba(31, 51, 86, 0.32)";
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI * 0.25;
        g.beginPath();
        g.moveTo(cx0 - Math.cos(a) * 14, cy0 - Math.sin(a) * 14);
        g.lineTo(cx0 + Math.cos(a) * 14, cy0 + Math.sin(a) * 14);
        g.stroke();
      }
      g.fillStyle = hex;
      g.beginPath(); g.arc(cx0, cy0, 4.5, 0, TAU); g.fill();
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache[key] = t);
  }

  function getArchSignTex() {
    if (texCache.archSign) return texCache.archSign;
    const t = E.canvasTex(512, 160, (g, w, h) => {
      // carved warm timber plaque with brass border
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#5e361c");
      bg.addColorStop(0.5, "#744525");
      bg.addColorStop(1, "#4a2914");
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#e8bc58";
      g.lineWidth = 8;
      g.strokeRect(10, 10, w - 20, h - 20);
      g.strokeStyle = "#361c0c";
      g.lineWidth = 3;
      g.strokeRect(18, 18, w - 36, h - 36);
      g.fillStyle = "#fff5dc";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = '800 54px Sniglet, "Trebuchet MS", sans-serif';
      g.fillText("\uD83D\uDC3E Pet Parlor", w * 0.5, h * 0.53);
    });
    t.minFilter = T3.LinearFilter; t.generateMipmaps = false; t.userData = { shared: true };
    return (texCache.archSign = t);
  }

  function getMat(key, make) {
    if (!texCache[key]) {
      texCache[key] = make();
      texCache[key].userData.shared = true;
    }
    return texCache[key];
  }

  /* ---------- Room Dimensions, Walls & Station Definitions ---------- */
  const ROOM = { x0: -18.0, x1: 19.5, z0: -10.5, z1: 10.5 };
  const WALLS = {
    backZ: -11.2,
    frontZ: 11.2,
    leftX: -19.0,
    rightX: 20.5,
    partX: 8.0,
    archZ0: -3.2,
    archZ1: 3.6,
    hMain: 7.4,
    hParlor: 6.8
  };

  const faceToward = (from, to) => +Math.atan2(to[0] - from[0], to[2] - from[1]).toFixed(3);

  const STATIONS = [
    {
      id: "suits", tab: "gear", name: "Gear & Suits", icon: "\uD83D\uDC3B",
      color: 0x8f2832, pos: [-16.6, 1.4, -2.8], stand: [-13.4, -2.4],
      face: faceToward([-13.4, -2.4], [-16.6, 0, -2.8]),
      signPos: [-15.5, 3.32, -2.55], signRotY: 0.52
    },
    {
      id: "pets", tab: "pets", name: "Pet Parlor", icon: "\uD83D\uDC3E",
      color: 0x1f3356, pos: [14.2, 0.5, 0.5], stand: [14.2, 0.5],
      face: 0,
      signPos: null, signRotY: 0
    },
    {
      id: "emotes", tab: "emotes", name: "Emote Stage", icon: "\uD83E\uDE9E",
      color: 0xb87e24, pos: [-16.0, 1.3, 5.5], stand: [-12.8, 4.7],
      face: faceToward([-12.8, 4.7], [-16.0, 0, 5.5]),
      signPos: [-16.0, 3.55, 5.2], signRotY: 0.65
    },
    {
      id: "rides", tab: "rides", name: "Ride Showroom", icon: "\uD83C\uDFBF",
      color: 0x1e4a63, pos: [4.1, 1.4, -5.8], stand: [2.2, -3.0],
      face: faceToward([2.2, -3.0], [4.1, 0, -5.8]),
      signPos: [4.4, 3.72, -6.15], signRotY: -0.42
    },
    {
      id: "porch", tab: "porch", name: "Home & Porch", icon: "\uD83C\uDFE1",
      color: 0x235942, pos: [4.2, 1.2, 6.8], stand: [1.6, 5.4],
      face: faceToward([1.6, 5.4], [4.2, 0, 6.8]),
      signPos: [4.32, 3.88, 6.72], signRotY: -0.82
    },
    {
      id: "fireplace", tab: null, name: "Stone Fireplace", icon: "\uD83D\uDD25",
      color: 0xb85e24, pos: [-5.2, 1.3, -9.8], stand: [-5.2, -5.7],
      face: Math.PI,
      signPos: null, signRotY: 0
    },
    {
      id: "exit", tab: null, name: "Outside", icon: "\uD83D\uDEAA",
      color: 0x2b4a78, pos: [-5.2, 1.4, 10.9], stand: [-5.2, 9.2],
      face: 0,
      signPos: [-2.05, 2.25, 10.1], signRotY: 0
    }
  ];
  const STATION_BY_ID = {};
  STATIONS.forEach((st) => { STATION_BY_ID[st.id] = st; });

  /* All 12 Pet Parlor displays grouped into cozy furnishings */
  const PET_PARLOR_SPOTS = [
    { id: "penguin",  x: 11.0,  y: 0.12, z: -7.2, face: 0.35,  shadow: true },
    { id: "snowman",  x: 12.7,  y: 0.08, z: -8.3, face: 0.05,  shadow: true },
    { id: "yeti",     x: 14.3,  y: 0.10, z: -7.0, face: -0.35, shadow: true },
    { id: "owl",      x: 16.85, y: 1.22, z: -5.1, face: -0.45, shadow: false },
    { id: "cardinal", x: 18.15, y: 1.72, z: -5.5, face: -0.65, shadow: false, defaultVariant: "parrot" },
    { id: "cat",      x: 11.8,  y: 0.16, z: -2.2, face: 0.45,  shadow: false },
    { id: "fox",      x: 14.3,  y: 0.16, z: -2.6, face: 0.0,   shadow: false },
    { id: "bunny",    x: 16.6,  y: 0.16, z: -1.1, face: -0.45, shadow: false },
    { id: "bear",     x: 16.9,  y: 0.16, z: 2.2,  face: -0.65, shadow: false },
    { id: "reindeer", x: 14.4,  y: 0.16, z: 3.7,  face: -0.25, shadow: false },
    { id: "husky",    x: 12.4,  y: 0.24, z: 5.26, face: -0.35, shadow: false },
    { id: "dog",      x: 15.6,  y: 0.24, z: 5.26, face: -0.55, shadow: false }
  ];

  /* ---------- Walkable Grid & Lightweight A* ---------- */
  const CELL = 0.5, GX0 = -19.0, GZ0 = -11.5, NX = 80, NZ = 48, PAD = 0.42;
  const OBSTACLES = [
    // Partition wall wings (open archway at z in [-3.2..3.6])
    { x: 8.0, z: -7.4, hw: 0.35, hd: 4.0 },
    { x: 8.0, z: 7.6, hw: 0.35, hd: 3.8 },
    // Main Hall: fireplace hearth & wood stack
    { x: -5.2, z: -9.9, hw: 2.8, hd: 1.45 },
    // Fireside cozy lounge clusters (armchairs, knit poufs, side table)
    { x: -8.6, z: -5.6, r: 1.45 },
    { x: -1.8, z: -5.4, r: 1.35 },
    // NW Holiday Tree & gifts
    { x: -16.4, z: -8.8, r: 1.65 },
    // Main Hall shopping props
    { x: -16.6, z: -2.8, hw: 1.65, hd: 1.55 },   // Coat & Outfit Boutique alcove
    { x: -17.5, z: 1.2, hw: 0.95, hd: 1.55 },    // Hot Cocoa Hutch
    { x: -16.0, z: 5.5, r: 1.65 },               // Emote Stage & Mirror
    { x: 4.1, z: -5.8, hw: 2.25, hd: 1.55 },     // Ride Showroom platform + Snowmobile
    { x: 4.2, z: 6.8, hw: 1.75, hd: 1.25 },      // Porch & Home Showcase counter
    // Pet Parlor furnishings
    { x: 12.6, z: -7.6, hw: 2.35, hd: 1.45 },    // Icy Snow-Cushion Nook
    { x: 17.5, z: -5.4, r: 1.0 },                // Bird & Owl Perch Stand
    { x: 11.8, z: -2.2, r: 0.55 },               // Cat cushion
    { x: 14.3, z: -2.6, r: 0.6 },                // Fox bed
    { x: 16.6, z: -1.1, r: 0.55 },               // Bunny cushion
    { x: 16.9, z: 2.2, r: 0.6 },                 // Bear bed
    { x: 14.4, z: 3.7, r: 0.65 },                // Reindeer mat
    { x: 14.0, z: 5.45, hw: 2.6, hd: 1.05 },     // South Dog Corner raised tufted bench
    { x: 19.5, z: 4.6, hw: 0.55, hd: 1.15 }      // East wall Pet Treats & Toy Cubby Shelf
  ];

  const grid = new Uint8Array(NX * NZ);
  const ci = (x) => Math.floor((x - GX0) / CELL);
  const cj = (z) => Math.floor((z - GZ0) / CELL);
  const cx = (i) => GX0 + (i + 0.5) * CELL;
  const cz = (j) => GZ0 + (j + 0.5) * CELL;

  function isCellBlocked(x, z) {
    if (x < ROOM.x0 || x > ROOM.x1 || z < ROOM.z0 || z > ROOM.z1) return true;
    for (let k = 0; k < OBSTACLES.length; k++) {
      const o = OBSTACLES[k];
      if (o.r != null) {
        if (Math.hypot(x - o.x, z - o.z) < o.r + PAD) return true;
      } else if (Math.abs(x - o.x) < o.hw + PAD && Math.abs(z - o.z) < o.hd + PAD) {
        return true;
      }
    }
    return false;
  }

  let gridBuilt = false;
  function ensureGrid() {
    if (gridBuilt) return;
    gridBuilt = true;
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        grid[j * NX + i] = isCellBlocked(cx(i), cz(j)) ? 1 : 0;
      }
    }
  }

  const blocked = (x, z) => {
    ensureGrid();
    const i = ci(x), j = cj(z);
    return i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i] === 1;
  };

  function nearestFree(x, z) {
    ensureGrid();
    const cx0 = U.clamp(x, ROOM.x0, ROOM.x1), cz0 = U.clamp(z, ROOM.z0, ROOM.z1);
    if (!blocked(cx0, cz0)) return [cx0, cz0];
    const i0 = U.clamp(ci(cx0), 0, NX - 1), j0 = U.clamp(cj(cz0), 0, NZ - 1);
    let best = null, bd = 1e9;
    for (let r = 1; r < 40 && !best; r++) {
      for (let j = j0 - r; j <= j0 + r; j++) {
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (i < 0 || j < 0 || i >= NX || j >= NZ || grid[j * NX + i]) continue;
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
          const d = Math.hypot(cx(i) - cx0, cz(j) - cz0);
          if (d < bd) { bd = d; best = [cx(i), cz(j)]; }
        }
      }
    }
    return best || [-5.2, 2.0];
  }

  function los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.25);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (blocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  const gS = new Float32Array(NX * NZ), came = new Int32Array(NX * NZ), closed = new Uint8Array(NX * NZ);
  function findPath(x0, z0, x1, z1) {
    const a = nearestFree(x0, z0), b = nearestFree(x1, z1);
    if (los(a[0], a[1], b[0], b[1])) return [{ x: b[0], z: b[1] }];
    const s = cj(a[1]) * NX + ci(a[0]), t = cj(b[1]) * NX + ci(b[0]);
    const ti = t % NX, tj = (t - ti) / NX;
    gS.fill(Infinity); closed.fill(0); gS[s] = 0; came[s] = -1;
    const heap = [[0, s]];
    const push = (f, n) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          const tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp; i = m;
        }
      }
      return top;
    };
    let found = false;
    while (heap.length) {
      const c = pop()[1];
      if (closed[c]) continue;
      closed[c] = 1;
      if (c === t) { found = true; break; }
      const i = c % NX, j = (c - i) / NX;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const u = i + di, v = j + dj;
          if (u < 0 || v < 0 || u >= NX || v >= NZ) continue;
          const n = v * NX + u;
          if (grid[n] || closed[n]) continue;
          if (di && dj && (grid[j * NX + u] || grid[v * NX + i])) continue;
          const g = gS[c] + (di && dj ? 1.4142 : 1);
          if (g < gS[n]) {
            gS[n] = g; came[n] = c;
            const hx = Math.abs(u - ti), hz = Math.abs(v - tj);
            push(g + Math.max(hx, hz) + 0.4142 * Math.min(hx, hz), n);
          }
        }
      }
    }
    if (!found) return [{ x: a[0], z: a[1] }];
    const pts = [];
    for (let c = t; c !== -1; c = came[c]) {
      const i = c % NX;
      pts.push({ x: cx(i), z: cz((c - i) / NX) });
    }
    pts.reverse();
    pts[0] = { x: a[0], z: a[1] };
    pts[pts.length - 1] = { x: b[0], z: b[1] };
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !los(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  /* ---------- Cozy Luxury Alpine Chalet Builders ---------- */
  function appendFloorAndRugs(P, PF) {
    const fab = PF || P;
    const cxFloor = (WALLS.leftX + WALLS.rightX) * 0.5;
    const wFloor = WALLS.rightX - WALLS.leftX + 0.8;
    const dFloor = WALLS.frontZ - WALLS.backZ + 0.8;
    // dark walnut subfloor
    P.push({ g: box(wFloor, 0.24, dFloor), c: 0x4b2c17, p: [cxFloor, -0.13, 0] });

    // warm honeyed oak planks spanning the full 39.5 x 22.8 lodge
    const plankCols = [[0x925b30, 0xae7040], [0x9f6638, 0xba7c4a], [0x86522b, 0xa2683a], [0xa86d3e, 0xc38452]];
    const rows = 20, rowD = (dFloor - 0.6) / rows;
    for (let r = 0; r < rows; r++) {
      const z = WALLS.backZ + 0.3 + (r + 0.5) * rowD;
      const off = (r % 3) * 2.4 - 2.2;
      const splits = [WALLS.leftX, -11.0 + off * 0.5, -2.5 + off * 0.4, 7.9, 14.2 + off * 0.4, WALLS.rightX];
      for (let k = 0; k < splits.length - 1; k++) {
        const w = splits[k + 1] - splits[k] - 0.045;
        const xc = (splits[k] + splits[k + 1]) * 0.5;
        const col = plankCols[(r * 3 + k) % plankCols.length];
        P.push({ g: box(w, 0.04, rowD - 0.04), c: col[0], c2: col[1], p: [xc, -0.015, z] });
      }
    }

    // inlaid dark walnut & brass perimeter borders in Main Hall and Pet Parlor
    const addInlayRect = (x0, x1, z0, z1) => {
      const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5, w = x1 - x0, d = z1 - z0;
      P.push(
        { g: box(w, 0.014, 0.24), c: 0x3b2010, p: [mx, 0.004, z0] },
        { g: box(w, 0.014, 0.24), c: 0x3b2010, p: [mx, 0.004, z1] },
        { g: box(0.24, 0.014, d), c: 0x3b2010, p: [x0, 0.004, mz] },
        { g: box(0.24, 0.014, d), c: 0x3b2010, p: [x1, 0.004, mz] },
        { g: box(w - 0.32, 0.016, 0.06), c: 0xc99a42, p: [mx, 0.005, z0 + 0.16] },
        { g: box(w - 0.32, 0.016, 0.06), c: 0xc99a42, p: [mx, 0.005, z1 - 0.16] },
        { g: box(0.06, 0.016, d - 0.32), c: 0xc99a42, p: [x0 + 0.16, 0.005, mz] },
        { g: box(0.06, 0.016, d - 0.32), c: 0xc99a42, p: [x1 - 0.16, 0.005, mz] }
      );
    };
    addInlayRect(-17.4, 6.9, -9.9, 9.9);
    addInlayRect(9.1, 19.3, -9.9, 9.9);

    // cozy concentric woven alpine snowflake medallion in the Main Hall center floor
    const cmx = -5.2, cmz = 2.0;
    fab.push(
      { g: cyl(2.08, 2.12, 0.014, 32), c: 0xdfd0b4, c2: 0xf2e7d2, p: [cmx, 0.007, cmz] },
      { g: cyl(1.86, 1.88, 0.016, 30), c: 0x1f3356, c2: 0x2e4a7a, p: [cmx, 0.009, cmz] },
      { g: cyl(1.48, 1.50, 0.018, 28), c: 0xc9962c, c2: 0xe8be5a, p: [cmx, 0.011, cmz] },
      { g: cyl(1.24, 1.26, 0.020, 26), c: 0x8f2832, c2: 0xb53c48, p: [cmx, 0.012, cmz] },
      { g: cyl(0.76, 0.78, 0.022, 24), c: 0xf3ebd8, c2: 0xfffaf0, p: [cmx, 0.014, cmz] },
      { g: cyl(0.24, 0.26, 0.025, 18), c: 0xc9962c, c2: 0xffe07d, p: [cmx, 0.016, cmz] }
    );
    for (let i = 0; i < 6; i++) {
      const a = i * (Math.PI / 3);
      fab.push(
        { g: box(0.08, 0.012, 1.96), c: 0xf3ebd8, c2: 0xfffaf0, p: [cmx + Math.sin(a) * 0.56, 0.017, cmz + Math.cos(a) * 0.56], r: [0, a, 0] },
        { g: cyl(0.11, 0.11, 0.014, 12), c: 0xc9962c, c2: 0xffe07d, p: [cmx + Math.sin(a) * 1.56, 0.017, cmz + Math.cos(a) * 1.56] }
      );
    }

    // cohesive woven alpine burgundy, navy & oat-cream hearth rug in front of fireplace
    const rx = -5.2, rz = -5.55;
    fab.push(
      { g: cyl(3.45, 3.48, 0.018, 30), c: 0xdfd3be, c2: 0xf2e8d5, p: [rx, 0.009, rz], s: [1.14, 1, 0.84] },
      { g: cyl(3.18, 3.20, 0.022, 28), c: 0x76242c, c2: 0x963640, p: [rx, 0.012, rz], s: [1.14, 1, 0.84] },
      { g: cyl(2.74, 2.76, 0.024, 26), c: 0xc4953c, c2: 0xe3ba62, p: [rx, 0.014, rz], s: [1.14, 1, 0.84] },
      { g: cyl(2.58, 2.60, 0.026, 26), c: 0x1f3356, c2: 0x2e4876, p: [rx, 0.016, rz], s: [1.14, 1, 0.84] },
      { g: cyl(1.24, 1.26, 0.028, 22), c: 0x852b34, c2: 0xa6404a, p: [rx, 0.018, rz], s: [1.14, 1, 0.84] },
      { g: cyl(0.92, 0.94, 0.029, 20), c: 0xebe0cb, c2: 0xf9f2e4, p: [rx, 0.019, rz], s: [1.14, 1, 0.84] }
    );

    // welcoming braided exit doormat at front double doors (x = -5.2, z = 10.0)
    fab.push(
      { g: box(3.2, 0.025, 1.45), c: 0x7d4c2a, c2: 0xa66d40, p: [-5.2, 0.012, 10.0] },
      { g: box(2.75, 0.03, 1.08), c: 0x1f3356, c2: 0x2e4876, p: [-5.2, 0.016, 10.0] },
      { g: box(2.25, 0.032, 0.72), c: 0xe8dcc4, p: [-5.2, 0.018, 10.0] }
    );

    // cozy woven alpine navy, burgundy & cream entrance runner rug connecting front doors -> snowflake medallion -> hearth rug
    [
      [6.75, 5.0],
      [-1.5, 2.7]
    ].forEach(([rz0, len]) => {
      fab.push(
        { g: box(2.16, 0.022, len), c: 0xe2d5be, c2: 0xf4ead6, p: [-5.2, 0.011, rz0] },
        { g: box(1.82, 0.026, len - 0.24), c: 0x1f3356, c2: 0x2e4876, p: [-5.2, 0.014, rz0] },
        { g: box(1.36, 0.028, len - 0.48), c: 0x7a2832, c2: 0x9b3b46, p: [-5.2, 0.016, rz0] }
      );
      for (let z = rz0 - len * 0.5 + 0.55; z <= rz0 + len * 0.5 - 0.5; z += 0.85) {
        fab.push({ g: box(0.64, 0.03, 0.64), c: 0xc4953c, c2: 0xe3ba62, p: [-5.2, 0.018, z], r: [0, Math.PI / 4, 0] });
      }
    });

    // warm brass & walnut outer trim rings anchoring each station mat (Pet Parlor ring sits on the oval rug)
    STATIONS.forEach((stn) => {
      if (stn.id === "pets") return;
      P.push(
        { g: torus(1.24, 0.04, 6, 26), c: 0x4b2a16, c2: 0x764726, p: [stn.stand[0], 0.010, stn.stand[1]], r: [Math.PI / 2, 0, 0] },
        { g: torus(1.18, 0.024, 5, 26), c: 0xc9962c, c2: 0xffe07d, p: [stn.stand[0], 0.014, stn.stand[1]], r: [Math.PI / 2, 0, 0] }
      );
    });
  }

  function appendWallsAndCeiling(P, L, PS, HB) {
    const stn = PS || P;
    const H = WALLS.hMain, HP = WALLS.hParlor, RH = 3.6, RHP = 2.6;
    const logLo = [0x6e4021, 0x7d4926, 0x62371b];
    const logHi = [0x945931, 0xa8683a, 0x86502c];

    // stone wainscot baseboards along back, left, right, and partition wings
    const stoneSeg = (w, h, d, x, y, z) => {
      stn.push({ g: box(w, h, d), c: 0x566073, c2: 0x8792a6, ao: 0.35, p: [x, y, z] });
    };
    stoneSeg(39.5, 0.82, 0.52, 0.75, 0.41, WALLS.backZ);
    stoneSeg(0.52, 0.82, 22.4, WALLS.leftX, 0.41, 0);
    stoneSeg(0.52, 0.82, 22.4, WALLS.rightX, 0.41, 0);
    stoneSeg(0.46, 0.82, 8.0, WALLS.partX, 0.41, -7.2);
    stoneSeg(0.46, 0.82, 7.6, WALLS.partX, 0.41, 7.4);

    // heavy vertical corner & partition timber posts (full height on all 4 exterior corners)
    [
      [WALLS.leftX, WALLS.backZ, H + 0.2],
      [WALLS.partX, WALLS.backZ, H + 0.2],
      [WALLS.rightX, WALLS.backZ, HP + 0.2],
      [WALLS.leftX, WALLS.frontZ, H + 0.2],
      [WALLS.rightX, WALLS.frontZ, HP + 0.2]
    ].forEach(([x, z, h]) => {
      P.push({ g: box(0.62, h, 0.62), c: 0x4b2a16, c2: 0x764726, ao: 0.25, p: [x, h * 0.5, z] });
    });

    // chunky timber support columns on stacked-stone plinths flanking the Grand Hall & archway
    const addStonePlinthCol = (cx0, cz0, colH) => {
      stn.push(
        { g: box(0.96, 0.26, 0.96), c: 0x566073, c2: 0x8792a6, ao: 0.3, p: [cx0, 0.13, cz0] },
        { g: box(0.84, 0.34, 0.84), c: 0x677285, c2: 0x95a1b6, ao: 0.2, p: [cx0, 0.43, cz0] },
        { g: box(0.76, 0.3, 0.76), c: 0x5c6678, c2: 0x8a96ab, p: [cx0, 0.74, cz0] }
      );
      P.push(
        { g: box(0.9, 0.14, 0.9), c: 0x4b2a16, c2: 0x784826, p: [cx0, 0.94, cz0] },
        { g: box(0.52, Math.max(0.4, colH - 0.96), 0.52), c: 0x522e18, c2: 0x84522f, ao: 0.2, p: [cx0, 0.96 + Math.max(0.4, colH - 0.96) * 0.5, cz0] },
        { g: box(0.74, 0.2, 0.74), c: 0x4b2a16, c2: 0x784826, p: [cx0, colH - 0.1, cz0] }
      );
    };
    addStonePlinthCol(-9.6, -10.55, H);
    addStonePlinthCol(-0.8, -10.55, H);
    addStonePlinthCol(-9.6, 10.65, 2.95);
    addStonePlinthCol(-0.8, 10.65, 2.95);
    addStonePlinthCol(WALLS.partX, -3.45, 4.25);
    addStonePlinthCol(WALLS.partX, 3.85, 4.25);

    // back wall log courses built around:
    //   1. Main Hall West window: x in [-15.3, -9.9], y in [1.6, 5.6]
    //   2. Fireplace chimney:      x in [-7.5, -2.9],  y in [0.8, 3.0]
    //   3. Main Hall East window: x in [-0.5, +4.9],  y in [1.6, 5.6]
    //   4. Pet Parlor North window:x in [+11.8, +16.6], y in [1.8, 5.4]
    const addLogX = (x0, x1, y, z, idx, rad) => {
      const len = x1 - x0;
      if (len < 0.15) return;
      const r = rad || 0.275;
      P.push({
        g: cyl(r, r, len, 7),
        c: logLo[idx % 3], c2: logHi[idx % 3],
        p: [(x0 + x1) * 0.5, y, z], r: [0, 0, Math.PI / 2]
      });
    };
    const addLogZ = (x, z0, z1, y, idx, rad) => {
      const len = z1 - z0;
      if (len < 0.15) return;
      const r = rad || 0.275;
      P.push({
        g: cyl(r, r, len, 7),
        c: logLo[idx % 3], c2: logHi[idx % 3],
        p: [x, y, (z0 + z1) * 0.5], r: [Math.PI / 2, 0, 0]
      });
    };

    // recessed dark timber chinking core behind windowless wall & partition runs (eliminates log light leaks)
    const chinkCol = 0x3b2112;
    const chinkX = (x0, x1, y0, y1, z) => {
      P.push({ g: box(x1 - x0, y1 - y0, 0.18), c: chinkCol, p: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, z] });
    };
    const chinkZ = (x, z0, z1, y0, y1) => {
      P.push({ g: box(0.18, y1 - y0, z1 - z0), c: chinkCol, p: [x, (y0 + y1) * 0.5, (z0 + z1) * 0.5] });
    };
    // outer side walls & partition wings chinking
    chinkZ(WALLS.leftX, WALLS.backZ, WALLS.frontZ, 0.78, H);
    chinkZ(WALLS.rightX, WALLS.backZ, WALLS.frontZ, 0.78, HP);
    chinkZ(WALLS.partX, WALLS.backZ + 0.1, -3.62, 0.78, HP);
    chinkZ(WALLS.partX, -3.40, 3.78, 4.15, HP);
    chinkZ(WALLS.partX, 4.02, WALLS.frontZ - 0.16, 0.78, 2.08);
    // back wall windowless piers & top/bottom spandrels (windows stay 100% open)
    chinkX(WALLS.leftX, -15.3, 0.78, H, WALLS.backZ);
    chinkX(-9.9, -7.5, 0.78, H, WALLS.backZ);
    chinkX(-2.9, -0.5, 0.78, H, WALLS.backZ);
    chinkX(4.9, WALLS.partX, 0.78, H, WALLS.backZ);
    chinkX(-15.3, -9.9, 0.78, 1.6, WALLS.backZ);
    chinkX(-15.3, -9.9, 5.6, H, WALLS.backZ);
    chinkX(-0.5, 4.9, 0.78, 1.6, WALLS.backZ);
    chinkX(-0.5, 4.9, 5.6, H, WALLS.backZ);
    chinkX(WALLS.partX, 11.8, 0.78, HP, WALLS.backZ);
    chinkX(16.6, WALLS.rightX, 0.78, HP, WALLS.backZ);
    chinkX(11.8, 16.6, 0.78, 1.8, WALLS.backZ);
    chinkX(11.8, 16.6, 5.4, HP, WALLS.backZ);

    for (let i = 0; i < 14; i++) {
      const y = 1.04 + i * 0.48;
      if (y > H - 0.1) break;
      const inMainWin = y >= 1.6 && y <= 5.6;
      const inParlorWin = y >= 1.8 && y <= 5.4;
      const inHearth = y <= 2.9;

      // Main Hall back logs (-19.0 .. +8.0)
      if (!inMainWin) {
        if (inHearth) {
          addLogX(WALLS.leftX, -7.5, y, WALLS.backZ, i);
          addLogX(-2.9, WALLS.partX, y, WALLS.backZ, i + 1);
        } else {
          addLogX(WALLS.leftX, WALLS.partX, y, WALLS.backZ, i);
        }
      } else {
        addLogX(WALLS.leftX, -15.3, y, WALLS.backZ, i);
        if (inHearth) {
          addLogX(-9.9, -7.5, y, WALLS.backZ, i + 1);
          addLogX(-2.9, -0.5, y, WALLS.backZ, i + 2);
        } else {
          addLogX(-9.9, -0.5, y, WALLS.backZ, i + 1);
        }
        addLogX(4.9, WALLS.partX, y, WALLS.backZ, i);
      }

      // Pet Parlor back logs (+8.0 .. +20.5)
      if (y <= HP - 0.05) {
        if (!inParlorWin) {
          addLogX(WALLS.partX, WALLS.rightX, y, WALLS.backZ, i + 1);
        } else {
          addLogX(WALLS.partX, 11.8, y, WALLS.backZ, i + 1);
          addLogX(16.6, WALLS.rightX, y, WALLS.backZ, i + 2);
        }
      }
    }

    // back alpine gable triangles (Main Hall centered at -5.2; Pet Parlor centered at +14.25)
    const gMain = new T3.Shape();
    gMain.moveTo(-13.8, 0); gMain.lineTo(13.8, 0); gMain.lineTo(0, RH); gMain.closePath();
    P.push({ g: new T3.ExtrudeGeometry(gMain, { depth: 0.36, bevelEnabled: false }), c: 0x6f4122, c2: 0x9b6236, p: [-5.2, H - 0.1, WALLS.backZ - 0.18] });
    P.push({ g: box(27.6, 0.36, 0.46), c: 0x4b2a16, c2: 0x764726, p: [-5.2, H - 0.05, WALLS.backZ + 0.14] });

    const gParlor = new T3.Shape();
    gParlor.moveTo(-6.5, 0); gParlor.lineTo(6.5, 0); gParlor.lineTo(0, RHP); gParlor.closePath();
    P.push({ g: new T3.ExtrudeGeometry(gParlor, { depth: 0.34, bevelEnabled: false }), c: 0x6f4122, c2: 0x9b6236, p: [14.25, HP - 0.1, WALLS.backZ - 0.16] });
    P.push({ g: box(13.0, 0.32, 0.44), c: 0x4b2a16, c2: 0x764726, p: [14.25, HP - 0.05, WALLS.backZ + 0.14] });

    // panoramic chalet windows (Main Hall x = -12.6, +2.2; Pet Parlor x = +14.2)
    [
      [-12.6, 3.6, 5.4, 4.0],
      [2.2, 3.6, 5.4, 4.0],
      [14.2, 3.6, 4.8, 3.6]
    ].forEach(([wx, wy, ww, wh]) => {
      P.push(
        { g: box(ww + 0.38, 0.24, 0.58), c: 0x4b2a16, c2: 0x784826, p: [wx, wy - wh * 0.5 - 0.06, WALLS.backZ + 0.08] },
        { g: box(ww + 0.3, 0.2, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx, wy + wh * 0.5 + 0.05, WALLS.backZ + 0.05] },
        { g: box(0.24, wh + 0.22, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx - ww * 0.5 - 0.06, wy, WALLS.backZ + 0.05] },
        { g: box(0.24, wh + 0.22, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx + ww * 0.5 + 0.06, wy, WALLS.backZ + 0.05] },
        { g: box(0.12, wh, 0.24), c: 0x5b341b, c2: 0x875430, p: [wx, wy, WALLS.backZ + 0.04] },
        { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx - ww * 0.25, wy, WALLS.backZ + 0.04] },
        { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx + ww * 0.25, wy, WALLS.backZ + 0.04] },
        { g: box(ww, 0.12, 0.24), c: 0x5b341b, c2: 0x875430, p: [wx, wy + 0.55, WALLS.backZ + 0.04] },
        // snowy exterior windowsill puff
        { g: ball(0.45, 7, 4), c: 0xc2d8f2, c2: 0xf7fbff, p: [wx, wy - wh * 0.5 + 0.02, WALLS.backZ - 0.42], s: [ww + 0.15, 0.24, 0.45] }
      );
    });

    // outer side timber log walls built full height (H / HP) all the way to frontZ (no sky void peeks)
    [
      [WALLS.leftX, H],
      [WALLS.rightX, HP]
    ].forEach(([x, hMax]) => {
      for (let i = 0; i < 14; i++) {
        const y = 1.04 + i * 0.48;
        if (y > hMax - 0.05) break;
        addLogZ(x, WALLS.backZ, WALLS.frontZ, y, i);
      }
    });

    // Interior Partition Wall (x = 8.0) with wide open Timber Archway (z in [-3.2..3.6])
    const px = WALLS.partX;
    for (let i = 0; i < 14; i++) {
      const y = 1.04 + i * 0.48;
      if (y > HP - 0.05) break;
      // North wing (full height up to HP, trimmed 0.14u clear of archway post)
      addLogZ(px, WALLS.backZ, -3.58, y, i, 0.265);
      // Archway header above y = 4.15
      if (y >= 4.25) {
        addLogZ(px, -3.45, 3.85, y, i + 1, 0.265);
      }
      // South wing kept cutaway (y <= 1.98) so camera panning across archway stays completely unobstructed
      if (y <= 1.98) {
        addLogZ(px, 3.98, WALLS.frontZ - 0.14, y, i, 0.265);
      }
    }
    // Archway pillars, header beam, curved knee braces, cutaway cap rail & south cutaway post cap
    P.push(
      { g: box(0.48, 5.2, 0.48), c: 0x4b2a16, c2: 0x784826, ao: 0.25, p: [px, 2.6, -3.45] },
      { g: box(0.48, 4.5, 0.48), c: 0x4b2a16, c2: 0x784826, ao: 0.25, p: [px, 2.25, 3.85] },
      { g: box(0.54, 0.34, 7.9), c: 0x4b2a16, c2: 0x784826, p: [px, 4.15, 0.2] },
      { g: box(0.48, 0.16, 7.4), c: 0x4b2a16, c2: 0x764726, p: [px, 2.08, 7.55] },
      { g: box(0.60, 2.24, 0.56), c: 0x4b2a16, c2: 0x764726, ao: 0.25, p: [px, 1.12, WALLS.frontZ - 0.02] },
      // decorative timber arch knee-braces
      { g: box(0.28, 1.5, 0.28), c: 0x5c361d, c2: 0x875430, p: [px, 3.55, -2.75], r: [0.75, 0, 0] },
      { g: box(0.28, 1.5, 0.28), c: 0x5c361d, c2: 0x875430, p: [px, 3.55, 3.15], r: [-0.75, 0, 0] },
      // backing board for the carved "Pet Parlor" archway sign
      { g: box(0.18, 1.04, 3.1), c: 0x4b2a16, c2: 0x784826, p: [px, 4.78, 0.2] },
      // hanging warm iron lantern suspended under archway center
      { g: cyl(0.035, 0.035, 0.5, 6), c: 0x2c3447, p: [px, 3.76, 0.2] },
      { g: cone(0.2, 0.16, 6), c: 0x2c3447, p: [px, 3.5, 0.2] },
      { g: cyl(0.15, 0.12, 0.07, 6), c: 0x2c3447, p: [px, 3.16, 0.2] }
    );
    L.push({ g: cyl(0.13, 0.1, 0.26, 6), c: 0xffcf6a, c2: 0xfff5d4, p: [px, 3.33, 0.2] });
    if (HB) HB.push({ x: px, y: 3.33, z: 0.2, s: 0.76, c: 0xffcf6a, cross: true });

    // front cutaway wainscoting + clean right Pet Parlor corner timber trim post & wainscot cap rails
    [
      [-13.0, 11.6],
      [1.4, 9.2],
      [14.25, 12.1]
    ].forEach(([xc, w]) => {
      stn.push({ g: box(w, 0.36, 0.38), c: 0x566073, c2: 0x8792a6, p: [xc, 0.18, WALLS.frontZ] });
      P.push({ g: box(w, 0.16, 0.44), c: 0x5f381e, c2: 0x8d5832, p: [xc, 0.42, WALLS.frontZ] });
    });
    // East Pet Parlor timber wainscot cap rail + vertical corner timber trim post terminating the front-right wainscot
    P.push(
      { g: box(0.58, 0.14, 22.4), c: 0x5f381e, c2: 0x8d5832, p: [WALLS.rightX - 0.04, 0.86, 0] },
      { g: box(0.68, 1.15, 0.68), c: 0x4b2a16, c2: 0x784826, ao: 0.22, p: [WALLS.rightX - 0.08, 0.575, WALLS.frontZ - 0.02] },
      { g: box(0.76, 0.14, 0.76), c: 0x5f381e, c2: 0x8d5832, p: [WALLS.rightX - 0.08, 1.18, WALLS.frontZ - 0.02] }
    );
    const exX = -5.2, exZ = WALLS.frontZ;
    P.push({ g: box(4.1, 0.08, 0.72), c: 0x5f381e, c2: 0x8c5731, p: [exX, 0.04, exZ - 0.04] });
    [-1.85, 1.85].forEach((dx) => {
      const px0 = exX + dx;
      P.push(
        { g: box(0.36, 2.85, 0.4), c: 0x4b2a16, c2: 0x784826, ao: 0.25, p: [px0, 1.42, exZ - 0.04] },
        { g: box(0.48, 0.16, 0.5), c: 0x674023, c2: 0x945e35, p: [px0, 2.88, exZ - 0.04] },
        { g: box(0.08, 0.08, 0.46), c: 0x303a4f, p: [px0, 3.02, exZ - 0.25] },
        { g: cyl(0.12, 0.14, 0.24, 6), c: 0x303a4f, p: [px0, 3.06, exZ - 0.46] },
        { g: cone(0.24, 0.18, 4), c: 0x303a4f, p: [px0, 3.36, exZ - 0.46], r: [0, Math.PI / 4, 0] }
      );
      L.push({ g: cyl(0.15, 0.12, 0.26, 4), c: 0xffc666, c2: 0xfff3c8, p: [px0, 3.2, exZ - 0.46], r: [0, Math.PI / 4, 0] });
      if (HB) HB.push({ x: px0, y: 3.2, z: exZ - 0.46, s: 0.88, c: 0xffc666, cross: true });
    });
    // double oak chalet doors swung welcomingly outward (+z)
    [-1, 1].forEach((s) => {
      const hingeX = exX + s * 1.67, theta = 1.12;
      const dx = -s * Math.cos(theta), dz = Math.sin(theta), ry = s * theta;
      const px0 = hingeX + dx * 0.69, pz0 = exZ + dz * 0.69;
      P.push(
        { g: box(1.38, 2.68, 0.13), c: 0x673c20, c2: 0x945c34, p: [px0, 1.36, pz0], r: [0, ry, 0] },
        { g: box(0.84, 1.02, 0.16), c: 0x3e2210, p: [px0, 1.9, pz0], r: [0, ry, 0] },
        { g: ball(0.08, 6, 5), c: 0xffcf4a, p: [hingeX + dx * 1.12, 1.3, exZ + dz * 1.12] }
      );
      L.push({ g: box(0.68, 0.86, 0.18), c: 0xffcf7a, c2: 0xfff5d4, p: [px0, 1.9, pz0], r: [0, ry, 0] });
    });

    // wooden signposts / backing frames for interior station signs so nothing floats (exit post lives inside exitFloorSign)
    P.push(
      { g: box(0.18, 0.65, 0.12), c: 0x56321a, p: [-15.5, 2.58, -2.7] },
      { g: box(0.18, 0.65, 0.12), c: 0x56321a, p: [-16.0, 2.8, 5.35] },
      { g: box(0.18, 0.65, 0.12), c: 0x56321a, p: [4.4, 2.95, -6.28] },
      { g: box(0.18, 0.68, 0.12), c: 0x56321a, p: [4.42, 3.22, 6.62], r: [0, -0.82, 0] }
    );

    // Framed Winter Mountain Landscape Paintings on log walls (frames in P, art in paintMesh)
    [
      [-18.68, 3.55, 1.2, Math.PI / 2],
      [7.7, 3.65, -7.2, -Math.PI / 2],
      [20.18, 3.55, 0.6, -Math.PI / 2]
    ].forEach(([fx, fy, fz, fry]) => {
      P.push(
        { g: box(2.55, 1.9, 0.1), c: 0x4b2a16, c2: 0x7d4c2a, p: [fx, fy, fz], r: [0, fry, 0] },
        { g: box(2.3, 1.66, 0.12), c: 0xdca538, c2: 0xffe07d, p: [fx, fy, fz], r: [0, fry, 0] }
      );
    });

    // Vaulted Pitched Plank Roofs & Exposed Dark-Timber Ceiling Trusses (sealed to z = 12.0 behind camera cutaway)
    const roofZ0 = -11.3, roofZ1 = 12.0, roofD = roofZ1 - roofZ0, roofZC = (roofZ0 + roofZ1) * 0.5;
    // Main Hall Vaulted Gable (centered at x = -5.2, halfW = 13.8)
    const angM = Math.atan2(RH, 13.8), caM = Math.cos(angM), saM = Math.sin(angM), lenM = Math.hypot(RH, 13.8) + 0.5;
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [-5.2 + s * (d * caM + n * saM), H + RH - d * saM + n * caM, z];
      P.push({ g: box(lenM, 0.24, roofD), c: 0x5c361d, c2: 0x7b4a2a, p: at(lenM * 0.5 - 0.1, 0.18, roofZC), r: [0, 0, -s * angM] });
      for (let z = -10.5; z <= 11.5; z += 2.4) {
        P.push({ g: box(lenM - 0.2, 0.26, 0.24), c: 0x4a2915, c2: 0x744525, p: at(lenM * 0.5 - 0.1, -0.02, z), r: [0, 0, -s * angM] });
      }
    });
    P.push(
      { g: box(0.46, 0.48, roofD), c: 0x4a2915, c2: 0x744525, p: [-5.2, H + RH - 0.12, roofZC] },
      // Seal roof height transition seam above partition wall (HP = 6.8 to H = 7.4)
      { g: box(0.48, 0.92, roofD), c: 0x4b2a16, c2: 0x764726, p: [WALLS.partX, 7.1, roofZC] }
    );

    // Main Hall King-Post Ceiling Trusses
    [-7.8, -2.0, 3.8, 9.6].forEach((tz) => {
      P.push(
        { g: box(27.0, 0.36, 0.36), c: 0x4b2a16, c2: 0x784826, p: [-5.2, H - 0.08, tz] },
        { g: box(0.34, 3.2, 0.34), c: 0x4b2a16, c2: 0x784826, p: [-5.2, H + 1.55, tz] },
        { g: box(0.26, 3.8, 0.26), c: 0x56321a, c2: 0x7d4c2a, p: [-7.8, H + 1.1, tz], r: [0, 0, -0.95] },
        { g: box(0.26, 3.8, 0.26), c: 0x56321a, c2: 0x7d4c2a, p: [-2.6, H + 1.1, tz], r: [0, 0, 0.95] }
      );
    });

    // Pet Parlor Wing Vaulted Gable (centered at x = 14.25, halfW = 6.35)
    const angP = Math.atan2(RHP, 6.35), caP = Math.cos(angP), saP = Math.sin(angP), lenP = Math.hypot(RHP, 6.35) + 0.4;
    [-1, 1].forEach((s) => {
      const at = (d, n, z) => [14.25 + s * (d * caP + n * saP), HP + RHP - d * saP + n * caP, z];
      P.push({ g: box(lenP, 0.22, roofD), c: 0x5c361d, c2: 0x7b4a2a, p: at(lenP * 0.5 - 0.1, 0.16, roofZC), r: [0, 0, -s * angP] });
      for (let z = -10.5; z <= 11.5; z += 2.4) {
        P.push({ g: box(lenP - 0.15, 0.22, 0.22), c: 0x4a2915, c2: 0x744525, p: at(lenP * 0.5 - 0.1, -0.02, z), r: [0, 0, -s * angP] });
      }
    });
    P.push({ g: box(0.4, 0.42, roofD), c: 0x4a2915, c2: 0x744525, p: [14.25, HP + RHP - 0.1, roofZC] });
    [-7.8, -1.6, 3.8, 9.6].forEach((tz) => {
      P.push(
        { g: box(12.4, 0.3, 0.3), c: 0x4b2a16, c2: 0x784826, p: [14.25, HP - 0.08, tz] },
        { g: box(0.28, 2.2, 0.28), c: 0x4b2a16, c2: 0x784826, p: [14.25, HP + 1.05, tz] }
      );
    });

    // Grand Two-Tier Wrought-Iron, Brass & Antler Chandelier in Main Hall (lifted cleanly above chimney stone lines)
    const chX = -5.2, chZ = 1.2, chY1 = 6.32, chY2 = 7.02;
    P.push(
      { g: cyl(0.055, 0.055, 3.92, 6), c: 0x2c3447, p: [chX, 9.02, chZ] },
      { g: cyl(0.11, 0.11, 0.16, 8), c: 0xd4a030, c2: 0xffe07d, p: [chX, 7.36, chZ] },
      { g: cyl(0.14, 0.09, 0.20, 8), c: 0xd4a030, c2: 0xffe07d, p: [chX, chY1 - 0.15, chZ] },
      { g: torus(1.48, 0.065, 6, 20), c: 0x2c3447, c2: 0x424d66, p: [chX, chY1, chZ], r: [Math.PI / 2, 0, 0] },
      { g: torus(1.41, 0.032, 5, 20), c: 0xd4a030, c2: 0xffe07d, p: [chX, chY1 + 0.038, chZ], r: [Math.PI / 2, 0, 0] },
      { g: torus(0.84, 0.052, 6, 16), c: 0x2c3447, c2: 0x424d66, p: [chX, chY2, chZ], r: [Math.PI / 2, 0, 0] },
      { g: torus(0.78, 0.026, 5, 16), c: 0xd4a030, c2: 0xffe07d, p: [chX, chY2 + 0.032, chZ], r: [Math.PI / 2, 0, 0] }
    );
    // 6 lower-tier lanterns + brass radial spokes + sculpted alpine antlers
    for (let i = 0; i < 6; i++) {
      const a = i * (TAU / 6) + 0.26;
      const lx = chX + Math.cos(a) * 1.48, lz = chZ + Math.sin(a) * 1.48;
      const ax = chX + Math.cos(a + 0.52) * 1.34, az = chZ + Math.sin(a + 0.52) * 1.34;
      P.push(
        { g: cyl(0.024, 0.024, 1.46, 5), c: 0xd4a030, c2: 0xffe07d, p: [chX + Math.cos(a) * 0.73, chY1, chZ + Math.sin(a) * 0.73], r: [0, -a, Math.PI / 2] },
        { g: cyl(0.17, 0.13, 0.08, 6), c: 0xd4a030, c2: 0xffe07d, p: [lx, chY1 - 0.05, lz] },
        { g: cone(0.20, 0.13, 6), c: 0x2c3447, p: [lx, chY1 + 0.28, lz] },
        { g: ball(0.045, 5, 4), c: 0xd4a030, c2: 0xffe07d, p: [lx, chY1 + 0.36, lz] },
        // curved alpine antler beam + tines
        { g: cyl(0.03, 0.05, 0.68, 5), c: 0xd9ccb2, c2: 0xf7efe0, p: [ax, chY1 + 0.23, az], r: [Math.sin(a + 0.52) * 0.48, 0, -Math.cos(a + 0.52) * 0.48] },
        { g: cone(0.03, 0.24, 5), c: 0xe6dac4, c2: 0xfff8eb, p: [ax + Math.cos(a + 0.52) * 0.17, chY1 + 0.46, az + Math.sin(a + 0.52) * 0.17], r: [0, 0, 0.2] }
      );
      L.push({ g: cyl(0.12, 0.1, 0.26, 6), c: 0xffd275, c2: 0xfff5d4, p: [lx, chY1 + 0.1, lz] });
      if (HB) HB.push({ x: lx, y: chY1 + 0.1, z: lz, s: 0.86, c: 0xffd275, cross: true });
    }
    // 4 upper-tier lanterns + brass collars
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      const lx = chX + Math.cos(a) * 0.84, lz = chZ + Math.sin(a) * 0.84;
      P.push(
        { g: cyl(0.14, 0.11, 0.07, 6), c: 0xd4a030, c2: 0xffe07d, p: [lx, chY2 - 0.04, lz] },
        { g: cone(0.16, 0.11, 6), c: 0x2c3447, p: [lx, chY2 + 0.24, lz] },
        { g: ball(0.038, 5, 4), c: 0xd4a030, c2: 0xffe07d, p: [lx, chY2 + 0.31, lz] }
      );
      L.push({ g: cyl(0.1, 0.08, 0.22, 6), c: 0xffd275, c2: 0xfff5d4, p: [lx, chY2 + 0.08, lz] });
      if (HB) HB.push({ x: lx, y: chY2 + 0.08, z: lz, s: 0.72, c: 0xffd888, cross: true });
    }

    // Pet Parlor iron, brass & antler chandelier (x = 14.25, z = -1.6)
    const pchX = 14.25, pchZ = -1.6, pchY = 5.35;
    P.push(
      { g: cyl(0.045, 0.045, 1.45, 6), c: 0x2c3447, p: [pchX, 6.08, pchZ] },
      { g: torus(0.95, 0.06, 6, 16), c: 0x2c3447, c2: 0x424d66, p: [pchX, pchY, pchZ], r: [Math.PI / 2, 0, 0] },
      { g: torus(0.89, 0.025, 5, 16), c: 0xc9962c, c2: 0xffe07d, p: [pchX, pchY + 0.03, pchZ], r: [Math.PI / 2, 0, 0] }
    );
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      const lx = pchX + Math.cos(a) * 0.95, lz = pchZ + Math.sin(a) * 0.95;
      P.push(
        { g: cyl(0.14, 0.11, 0.07, 6), c: 0xc9962c, c2: 0xffe07d, p: [lx, pchY - 0.04, lz] },
        { g: cone(0.16, 0.11, 6), c: 0x2c3447, p: [lx, pchY + 0.24, lz] }
      );
      L.push({ g: cyl(0.1, 0.085, 0.22, 6), c: 0xffd275, c2: 0xfff5d4, p: [lx, pchY + 0.08, lz] });
      if (HB) HB.push({ x: lx, y: pchY + 0.08, z: lz, s: 0.74, c: 0xffd47a, cross: true });
    }

    // Cozy wall lantern sconces flanking panoramic windows
    [
      [-16.2, 3.6, WALLS.backZ + 0.4], [-9.0, 3.6, WALLS.backZ + 0.4],
      [-1.4, 3.6, WALLS.backZ + 0.4], [5.8, 3.6, WALLS.backZ + 0.4],
      [10.8, 3.6, WALLS.backZ + 0.4], [17.6, 3.6, WALLS.backZ + 0.4]
    ].forEach(([lx, ly, lz]) => {
      P.push(
        { g: box(0.12, 0.24, 0.18), c: 0x2c3447, p: [lx, ly, lz - 0.08] },
        { g: cone(0.18, 0.14, 4), c: 0x2c3447, p: [lx, ly + 0.2, lz], r: [0, Math.PI / 4, 0] }
      );
      L.push({ g: cyl(0.11, 0.09, 0.24, 4), c: 0xffcb68, c2: 0xfff4d0, p: [lx, ly + 0.02, lz], r: [0, Math.PI / 4, 0] });
      if (HB) HB.push({ x: lx, y: ly + 0.04, z: lz + 0.04, s: 1.38, c: 0xffbf66, cross: false });
    });
  }

  function appendFireplace(P, L, PS, HF) {
    const stn = PS || P;
    const fx = -5.2, fz = -9.95;
    const fg = SD.Assets && SD.Assets.getGeos && SD.Assets.getGeos("assets/models/hero_fireplace.glb");
    if (fg && fg.stone_hearth && fg.wood_mantel && fg.wreath_foliage && fg.iron_hardware && fg.ember_glow) {
      stn.push({ g: fg.stone_hearth, p: [fx, 0, fz] });
      P.push(
        { g: fg.wood_mantel, p: [fx, 0, fz] },
        { g: fg.wreath_foliage, p: [fx, 0, fz] },
        { g: fg.iron_hardware, p: [fx, 0, fz] }
      );
      L.push({ g: fg.ember_glow, p: [fx, 0, fz] });
      if (HF) {
        HF.push(
          { x: fx, y: 0.56, z: fz + 0.56, s: 1.55, sx: 1.15, sy: 0.68, c: 0xff8424, cross: false },
          { x: fx - 0.38, y: 0.42, z: fz + 0.58, s: 0.88, sx: 1.1, sy: 0.65, c: 0xff6b1c, cross: false },
          { x: fx + 0.36, y: 0.42, z: fz + 0.56, s: 0.88, sx: 1.1, sy: 0.65, c: 0xff6b1c, cross: false }
        );
        const my = 2.94, mz = fz + 0.66;
        [-2.05, -1.72, 1.72, 2.05].forEach((dx, ci0) => {
          const hC = ci0 % 2 === 0 ? 0.34 : 0.24;
          HF.push({ x: fx + dx, y: my + 0.36 + hC, z: mz + 0.06, s: 0.42, c: 0xffc658, cross: true });
        });
      }
      return;
    }
    // stepped river-stone hearth slab, soaring chimney breast & recessed soot-charred brick firebox
    stn.push(
      { g: box(5.2, 0.26, 1.9), c: 0x5c6678, c2: 0x8792a6, ao: 0.3, p: [fx, 0.13, fz + 0.48] },
      { g: box(4.7, 2.9, 1.24), c: 0x5c6678, c2: 0x8792a6, ao: 0.25, p: [fx, 1.45, fz - 0.36] },
      { g: box(3.5, 3.4, 1.3), c: 0x677285, c2: 0x939eb2, p: [fx, 4.55, fz - 0.34] },
      { g: box(2.4, 4.8, 1.1), c: 0x6f7a8d, c2: 0x9aa6ba, p: [fx, 8.6, fz - 0.42] },
      // soot-charred hearth brick firebox back wall, inner side cheeks & ash floor
      { g: box(2.78, 1.96, 0.14), c: 0x2b201c, c2: 0x42322b, p: [fx, 1.24, fz + 0.33] },
      { g: box(0.20, 1.96, 0.34), c: 0x2b201c, c2: 0x3e2e27, p: [fx - 1.38, 1.24, fz + 0.48] },
      { g: box(0.20, 1.96, 0.34), c: 0x2b201c, c2: 0x3e2e27, p: [fx + 1.38, 1.24, fz + 0.48] },
      { g: box(2.76, 0.04, 0.48), c: 0x241a16, c2: 0x352822, p: [fx, 0.27, fz + 0.48] }
    );
    const fireboxBrickCols = [0x2b201c, 0x352822, 0x42322b, 0x2f231e];
    for (let row = 0; row < 5; row++) {
      const y = 0.48 + row * 0.35;
      for (let col = 0; col < 5; col++) {
        const bx = (col - 2) * 0.48 + (row % 2 ? 0.11 : -0.11);
        stn.push({
          g: box(0.43, 0.29, 0.04),
          c: fireboxBrickCols[(row * 2 + col) % 4],
          c2: 0x4a3830,
          p: [fx + bx, y, fz + 0.405]
        });
      }
    }
    const stoneCols = [0x505b70, 0x626f86, 0x748199, 0x465064];
    for (let row = 0; row < 6; row++) {
      const y = 0.44 + row * 0.46;
      [-1.88, 1.88].forEach((sx, si) => {
        stn.push({
          g: box(1.0, 0.4, 0.28),
          c: stoneCols[(row + si) % 4], c2: 0xa2aec2,
          p: [fx + sx + ((row % 2) ? 0.06 : -0.06), y, fz + 0.58]
        });
      });
    }
    for (let i = -2; i <= 2; i++) {
      stn.push({
        g: box(0.76, 0.38, 0.28),
        c: stoneCols[Math.abs(i) % 4], c2: 0xa8b4c8,
        p: [fx + i * 0.82, 2.38, fz + 0.58]
      });
    }

    // stacked multi-tone river-stone masonry cladding & dark-timber corner framing on upper chimney breast (y = 3.0..9.5)
    for (let row = 0; row < 7; row++) {
      const y = 3.22 + row * 0.44;
      const nCols = 4, wSpan = 3.16, bw = wSpan / nCols - 0.05;
      for (let c0 = 0; c0 < nCols; c0++) {
        const jx = (row % 2 ? 0.08 : -0.08) + (c0 - (nCols - 1) * 0.5) * (wSpan / nCols);
        stn.push({
          g: box(bw, 0.37, 0.16),
          c: stoneCols[(row * 3 + c0) % 4], c2: 0xabb6ca,
          p: [fx + jx, y, fz + 0.34]
        });
      }
    }
    for (let row = 0; row < 7; row++) {
      const y = 6.52 + row * 0.45;
      const nCols = 3, wSpan = 2.08, bw = wSpan / nCols - 0.05;
      for (let c0 = 0; c0 < nCols; c0++) {
        const jx = (row % 2 ? 0.06 : -0.06) + (c0 - 1) * (wSpan / nCols);
        stn.push({
          g: box(bw, 0.38, 0.16),
          c: stoneCols[(row * 2 + c0 + 1) % 4], c2: 0xb0bbd0,
          p: [fx + jx, y, fz + 0.17]
        });
      }
    }
    // dark-timber corner framing posts & collar beam on upper chimney breast
    [-1.72, 1.72].forEach((dx) => {
      P.push({ g: box(0.24, 3.3, 0.32), c: 0x4b2a16, c2: 0x764726, p: [fx + dx, 4.62, fz + 0.24] });
    });
    [-1.18, 1.18].forEach((dx) => {
      P.push({ g: box(0.22, 3.6, 0.28), c: 0x4b2a16, c2: 0x764726, p: [fx + dx, 8.0, fz + 0.08] });
    });
    P.push({ g: box(3.75, 0.24, 0.48), c: 0x4b2a16, c2: 0x7d4c2a, p: [fx, 6.24, fz + 0.22] });

    // festive evergreen holiday wreath with red velvet bow & golden jingle bells centered over mantel (y = 4.35)
    const wy = 4.35, wz = fz + 0.44;
    P.push(
      { g: torus(0.62, 0.17, 7, 16), c: 0x1b5940, c2: 0x3b966a, p: [fx, wy, wz] },
      // red velvet bow at bottom center
      { g: ball(0.11, 7, 5), c: 0xd92838, c2: 0xff6270, p: [fx, wy - 0.56, wz + 0.14], s: [1.1, 0.9, 0.7] },
      { g: box(0.32, 0.18, 0.08), c: 0xc92030, c2: 0xf75262, p: [fx - 0.22, wy - 0.52, wz + 0.12], r: [0, 0, 0.35] },
      { g: box(0.32, 0.18, 0.08), c: 0xc92030, c2: 0xf75262, p: [fx + 0.22, wy - 0.52, wz + 0.12], r: [0, 0, -0.35] },
      { g: box(0.12, 0.38, 0.06), c: 0xb81c2c, c2: 0xe64555, p: [fx - 0.13, wy - 0.78, wz + 0.11], r: [0, 0, -0.22] },
      { g: box(0.12, 0.38, 0.06), c: 0xb81c2c, c2: 0xe64555, p: [fx + 0.13, wy - 0.78, wz + 0.11], r: [0, 0, 0.22] },
      // golden jingle bells
      { g: ball(0.085, 7, 5), c: 0xd99e26, c2: 0xffe47a, p: [fx - 0.16, wy - 0.68, wz + 0.17] },
      { g: ball(0.085, 7, 5), c: 0xd99e26, c2: 0xffe47a, p: [fx + 0.16, wy - 0.68, wz + 0.17] },
      { g: ball(0.095, 7, 5), c: 0xe8b428, c2: 0xfff099, p: [fx, wy + 0.52, wz + 0.14] }
    );
    for (let i = 0; i < 8; i++) {
      const a = i * (TAU / 8) + 0.2;
      const bx = fx + Math.cos(a) * 0.62, by = wy + Math.sin(a) * 0.62;
      P.push({ g: ball(0.052, 5, 4), c: 0xd9303e, p: [bx, by, wz + 0.16] });
      if (i % 2 === 0) L.push({ g: ball(0.045, 5, 4), c: 0xffdf72, p: [fx + Math.cos(a + 0.35) * 0.58, wy + Math.sin(a + 0.35) * 0.58, wz + 0.17] });
    }

    // charred dark firebox logs inside grate + glowing ember seams & bed (pale birch logs stay stacked beside hearth)
    [[-0.35, 0.45, 0], [0.35, -0.5, 0.12], [0, 1.5, -0.1]].forEach(([tilt, ry, off], i) => {
      P.push({ g: cyl(0.11, 0.13, 1.38, 7), c: 0x24130c, c2: 0x3b2216, p: [fx + off, 0.40 + i * 0.08, fz + 0.50], r: [Math.PI / 2 - tilt, ry, 0] });
    });
    L.push(
      { g: box(0.76, 0.035, 0.08), c: 0xb82806, c2: 0xff781c, p: [fx - 0.08, 0.34, fz + 0.55], r: [0, 0.38, 0] },
      { g: box(0.64, 0.035, 0.07), c: 0xc43008, c2: 0xff8c24, p: [fx + 0.14, 0.37, fz + 0.49], r: [0, -0.45, 0] }
    );
    // Stacked split birch logs cleanly left of hearth apron (hearth spans fx - 2.6 = -7.80)
    const logSpots = [
      [-3.32, 0.115], [-3.07, 0.115], [-2.82, 0.115],
      [-3.195, 0.315], [-2.945, 0.315]
    ];
    logSpots.forEach(([dx, by]) => {
      const bx = fx + dx;
      P.push(
        { g: cyl(0.112, 0.115, 0.76, 10), c: 0xd4cdc0, c2: 0xf4efe6, p: [bx, by, fz + 0.44], r: [Math.PI / 2, 0, 0] },
        { g: cyl(0.098, 0.100, 0.04, 10), c: 0xb88149, c2: 0xe2b478, p: [bx, by, fz + 0.835], r: [Math.PI / 2, 0, 0] }
      );
    });

    // low glowing ember bed inside firebox under charred logs (no symmetric eye-like balls)
    L.push(
      { g: dome(0.92, 10, 4), c: 0xb82808, c2: 0xff8c28, p: [fx, 0.29, fz + 0.50], s: [1.18, 0.16, 0.68] },
      { g: box(0.54, 0.04, 0.26), c: 0xd4380c, c2: 0xffa634, p: [fx - 0.32, 0.31, fz + 0.54], r: [0, 0.28, 0] },
      { g: box(0.48, 0.04, 0.24), c: 0xd4380c, c2: 0xffa634, p: [fx + 0.30, 0.31, fz + 0.52], r: [0, -0.32, 0] }
    );
    if (HF) {
      HF.push(
        { x: fx, y: 0.56, z: fz + 0.56, s: 1.55, sx: 1.15, sy: 0.68, c: 0xff8424, cross: false },
        { x: fx - 0.38, y: 0.42, z: fz + 0.58, s: 0.88, sx: 1.1, sy: 0.65, c: 0xff6b1c, cross: false },
        { x: fx + 0.36, y: 0.42, z: fz + 0.56, s: 0.88, sx: 1.1, sy: 0.65, c: 0xff6b1c, cross: false }
      );
    }

    // heavy carved timber mantel + snow globe, cocoa mugs, brass candlesticks & evergreen garland
    const my = 2.86, mz = fz + 0.66;
    P.push(
      { g: box(5.25, 0.24, 0.72), c: 0x4b2a16, c2: 0x7d4c2a, ao: 0.2, p: [fx, my, mz] },
      { g: box(0.34, 0.38, 0.44), c: 0x4b2a16, c2: 0x6e4122, p: [fx - 1.8, my - 0.25, mz] },
      { g: box(0.34, 0.38, 0.44), c: 0x4b2a16, c2: 0x6e4122, p: [fx + 1.8, my - 0.25, mz] }
    );
    // brass candlesticks on left & right ends of mantel
    [-2.05, -1.72, 1.72, 2.05].forEach((dx, ci0) => {
      const hC = ci0 % 2 === 0 ? 0.34 : 0.24;
      P.push(
        { g: cyl(0.08, 0.12, 0.08, 8), c: 0xc9962c, c2: 0xffe07d, p: [fx + dx, my + 0.16, mz + 0.05] },
        { g: cyl(0.035, 0.04, 0.14, 6), c: 0xd9a83c, p: [fx + dx, my + 0.26, mz + 0.05] },
        { g: cyl(0.032, 0.034, hC, 6), c: 0xf7f1e3, p: [fx + dx, my + 0.33 + hC * 0.5, mz + 0.05] }
      );
      L.push({ g: cone(0.028, 0.09, 5), c: 0xffa62e, c2: 0xfff8c8, p: [fx + dx, my + 0.38 + hC, mz + 0.05] });
      if (HF) HF.push({ x: fx + dx, y: my + 0.40 + hC, z: mz + 0.06, s: 0.42, c: 0xffc658, cross: true });
    });
    // snow globe & cocoa mugs on mantel center
    P.push(
      { g: cyl(0.18, 0.22, 0.14, 10), c: 0x1f6258, c2: 0x2f8a7b, p: [fx - 0.72, my + 0.19, mz + 0.06] },
      { g: cone(0.1, 0.22, 6), c: 0x2a7b58, p: [fx - 0.72, my + 0.36, mz + 0.06] },
      { g: ball(0.22, 10, 7), c: 0xe6f4ff, p: [fx - 0.72, my + 0.39, mz + 0.06] }
    );
    L.push({ g: ball(0.08, 6, 5), c: 0xffefad, p: [fx - 0.72, my + 0.49, mz + 0.08] });
    [[0.65, 0xd93a48], [1.08, 0x2ea8b8]].forEach(([mx, mc]) => {
      P.push(
        { g: cyl(0.11, 0.095, 0.22, 8), c: mc, p: [fx + mx, my + 0.23, mz + 0.06] },
        { g: ball(0.055, 5, 4), c: 0xffffff, p: [fx + mx, my + 0.34, mz + 0.06], s: [1.2, 0.65, 1.2] }
      );
    });
    // draped evergreen garland + berries + fairy lights
    const gCols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff];
    for (let i = -5; i <= 5; i++) {
      const gx = fx + i * 0.42, sag = Math.cos((i / 5) * Math.PI * 0.5) * 0.12;
      const gy = my - 0.04 - (0.14 - sag);
      P.push({ g: ball(0.16, 6, 4), c: 0x1d5b42, c2: 0x358860, p: [gx, gy, mz + 0.36], s: [1.3, 0.72, 0.72] });
      if (i % 2 === 0) P.push({ g: ball(0.045, 5, 4), c: 0xd93a48, p: [gx + 0.08, gy - 0.04, mz + 0.46] });
      L.push({ g: ball(0.048, 5, 4), c: gCols[(i + 5) % 4], p: [gx, gy - 0.08, mz + 0.46] });
    }
  }

  function appendFiresideLoungeAndTree(P, L, PF) {
    const fab = PF || P;
    // 1. Cozy leather armchairs + knit poufs + hot cocoa side table around the hearth rug
    const addArmchair = (cx0, cz0, ry) => {
      const c = Math.cos(ry), sn = Math.sin(ry);
      const pt = (lx, y, lz) => [cx0 + lx * c + lz * sn, y, cz0 - lx * sn + lz * c];
      P.push(
        // oak legs
        { g: cyl(0.06, 0.04, 0.22, 6), c: 0x4b2a16, p: pt(-0.48, 0.11, -0.42) },
        { g: cyl(0.06, 0.04, 0.22, 6), c: 0x4b2a16, p: pt(0.48, 0.11, -0.42) },
        { g: cyl(0.06, 0.04, 0.22, 6), c: 0x4b2a16, p: pt(-0.48, 0.11, 0.42) },
        { g: cyl(0.06, 0.04, 0.22, 6), c: 0x4b2a16, p: pt(0.48, 0.11, 0.42) }
      );
      fab.push(
        // rich cognac leather base & plush seat cushion
        { g: box(1.16, 0.34, 1.04), c: 0x733a1e, c2: 0x9e542e, ao: 0.22, p: pt(0, 0.38, 0), r: [0, ry, 0] },
        { g: ball(0.45, 9, 6), c: 0x8f4926, c2: 0xbf6e40, p: pt(0, 0.56, 0.06), s: [1.05, 0.34, 0.95], r: [0, ry, 0] },
        // tufted reclined backrest (pre-tilted in local chair space before yaw)
        { g: box(1.14, 0.90, 0.26).rotateX(-0.14), c: 0x7a3e20, c2: 0xa85b33, ao: 0.18, p: pt(0, 0.92, -0.38), r: [0, ry, 0] },
        // solid lower upholstered arm panels + properly yawed rolled armrests & rounded front endcaps
        { g: box(0.24, 0.34, 0.96), c: 0x6c351a, c2: 0x96502c, ao: 0.2, p: pt(-0.56, 0.50, 0.02), r: [0, ry, 0] },
        { g: box(0.24, 0.34, 0.96), c: 0x6c351a, c2: 0x96502c, ao: 0.2, p: pt(0.56, 0.50, 0.02), r: [0, ry, 0] },
        { g: cyl(0.15, 0.15, 0.98, 10).rotateX(Math.PI / 2), c: 0x7a3e20, c2: 0xa85b33, p: pt(-0.56, 0.68, 0.02), r: [0, ry, 0] },
        { g: cyl(0.15, 0.15, 0.98, 10).rotateX(Math.PI / 2), c: 0x7a3e20, c2: 0xa85b33, p: pt(0.56, 0.68, 0.02), r: [0, ry, 0] },
        { g: ball(0.15, 8, 6), c: 0x7a3e20, c2: 0xa85b33, p: pt(-0.56, 0.68, 0.51), s: [1.0, 1.0, 0.45], r: [0, ry, 0] },
        { g: ball(0.15, 8, 6), c: 0x7a3e20, c2: 0xa85b33, p: pt(0.56, 0.68, 0.51), s: [1.0, 1.0, 0.45], r: [0, ry, 0] },
        // cozy tartan throw pillow (pre-tilted in local space before yaw)
        { g: box(0.42, 0.36, 0.14).rotateZ(0.14).rotateX(-0.28), c: 0xb5323a, c2: 0xe3565e, p: pt(0.14, 0.82, -0.18), r: [0, ry + 0.18, 0] }
      );
    };
    addArmchair(-8.8, -6.2, 0.62);
    addArmchair(-1.5, -5.9, -0.68);

    // cable-knit poufs
    [
      [-7.45, -4.45, 0xe8dfd0, 0xfaf4eb],
      [-2.45, -4.35, 0x2a6650, 0x458f72]
    ].forEach(([px, pz, col, hi]) => {
      fab.push(
        { g: ball(0.46, 10, 6), c: col, c2: hi, ao: 0.2, p: [px, 0.24, pz], s: [1.1, 0.56, 1.1] },
        { g: torus(0.42, 0.06, 6, 14), c: hi, p: [px, 0.24, pz], r: [Math.PI / 2, 0, 0] }
      );
    });

    // hot cocoa oak side table beside left armchair
    const tx = -8.9, tz = -4.65;
    P.push(
      { g: cyl(0.44, 0.44, 0.07, 14), c: 0x6c4123, c2: 0x9b6236, p: [tx, 0.62, tz] },
      { g: cyl(0.08, 0.1, 0.58, 8), c: 0x4b2a16, p: [tx, 0.31, tz] },
      { g: cyl(0.28, 0.32, 0.06, 10), c: 0x4b2a16, p: [tx, 0.03, tz] },
      // two cocoa mugs + marshmallow puffs + cookie saucer
      { g: cyl(0.085, 0.075, 0.18, 8), c: 0xd93a48, p: [tx - 0.14, 0.74, tz - 0.08] },
      { g: ball(0.045, 5, 4), c: 0xffffff, p: [tx - 0.14, 0.83, tz - 0.08] },
      { g: cyl(0.085, 0.075, 0.18, 8), c: 0x2ea8b8, p: [tx + 0.16, 0.74, tz + 0.04] },
      { g: ball(0.045, 5, 4), c: 0xffffff, p: [tx + 0.16, 0.83, tz + 0.04] },
      { g: cyl(0.18, 0.14, 0.035, 10), c: 0xf4f8ff, p: [tx - 0.02, 0.67, tz + 0.2] },
      { g: ball(0.055, 5, 4), c: 0xc27b44, p: [tx - 0.02, 0.7, tz + 0.2], s: [1.2, 0.5, 1.2] }
    );

    // 2. Festive Indoor Holiday Tree in NW alcove (-16.4, -8.8)
    const hx = -16.4, hz = -8.8;
    fab.push({ g: cyl(1.38, 1.42, 0.04, 20), c: 0xa62e36, c2: 0xd64b54, p: [hx, 0.02, hz] });
    P.push({ g: cyl(0.22, 0.28, 0.85, 8), c: 0x4b2a16, c2: 0x764726, p: [hx, 0.42, hz] });
    const tiers = [
      [1.48, 1.45, 1.35],
      [1.2, 1.32, 2.25],
      [0.94, 1.2, 3.1],
      [0.68, 1.05, 3.88],
      [0.42, 0.88, 4.55]
    ];
    const ornCols = [0xe83b48, 0xffd147, 0x3ec4d6, 0x9b72f2, 0xf7fbff];
    const lightCols = [0xffe07a, 0xff6b72, 0x6ef3d6, 0x72c2ff];
    tiers.forEach(([r, h, y], ti) => {
      P.push({ g: cone(r, h, 10), c: 0x164a38, c2: 0x32825e, ao: 0.2, p: [hx, y, hz], r: [0, ti * 0.42, 0] });
      const count = Math.max(6, 10 - ti);
      for (let k = 0; k < count; k++) {
        const a = k * (TAU / count) + ti * 0.55;
        const ox = hx + Math.cos(a) * (r * 0.80), oz = hz + Math.sin(a) * (r * 0.80), oy = y - h * 0.25;
        if ((k + ti) % 2 === 0) {
          P.push({ g: ball(0.088, 6, 5), c: ornCols[(k + ti) % ornCols.length], p: [ox, oy, oz] });
        } else {
          L.push({ g: ball(0.068, 5, 4), c: lightCols[(k + ti) % lightCols.length], p: [ox, oy, oz] });
        }
        // mid-tier fairy lights & colorful baubles
        if (k % 2 === 0) {
          const a2 = a + 0.32;
          L.push({ g: ball(0.052, 5, 4), c: lightCols[(k + ti + 2) % lightCols.length], p: [hx + Math.cos(a2) * (r * 0.56), y + h * 0.04, hz + Math.sin(a2) * (r * 0.56)] });
        }
      }
      // spiraling golden & silver tinsel garland around each tier
      const tCount = Math.max(6, 12 - ti * 2);
      for (let k = 0; k < tCount; k++) {
        const u = k / tCount, a = u * TAU + ti * 1.1;
        const gr = r * (0.86 - u * 0.22), gy = (y - h * 0.34) + u * (h * 0.46);
        P.push({ g: ball(0.052, 5, 4), c: k % 2 === 0 ? 0xffd24c : 0xeef4fc, p: [hx + Math.cos(a) * gr, gy, hz + Math.sin(a) * gr], s: [1.3, 0.8, 1.3] });
      }
    });
    // golden tree-topper star
    L.push({ g: ball(0.2, 7, 5), c: 0xffdf66, c2: 0xfff8cc, p: [hx, 5.12, hz] });
    P.push(
      { g: cone(0.14, 0.36, 4), c: 0xffcf40, p: [hx, 5.14, hz] },
      { g: cone(0.14, 0.36, 4), c: 0xffcf40, p: [hx, 5.14, hz], r: [0, 0, Math.PI / 2] }
    );
    // wrapped gift boxes under tree
    [
      [hx - 0.72, 0.24, hz + 0.72, 0.46, 0.44, 0.46, 0xd93a48, 0xffd24c, 0.3],
      [hx + 0.65, 0.2, hz + 0.82, 0.42, 0.36, 0.42, 0x2c89c9, 0xf7fbff, -0.4],
      [hx + 0.1, 0.18, hz + 1.05, 0.36, 0.32, 0.36, 0x2f8a57, 0xffd24c, 0.15],
      [hx - 0.92, 0.18, hz - 0.1, 0.38, 0.34, 0.38, 0x8a5cf0, 0xffd24c, 0.7]
    ].forEach(([gx, gy, gz, w, h, d, bc, rc, ry]) => {
      P.push(
        { g: box(w, h, d), c: bc, p: [gx, gy, gz], r: [0, ry, 0] },
        { g: box(w + 0.03, h + 0.03, 0.08), c: rc, p: [gx, gy, gz], r: [0, ry, 0] },
        { g: box(0.08, h + 0.03, d + 0.03), c: rc, p: [gx, gy, gz], r: [0, ry, 0] }
      );
    });
  }

  function appendMainHallStations(P, L, PF) {
    const fab = PF || P;
    // 1. Coat & Outfit Boutique Alcove ("suits") at [-16.6, 0, -2.8]
    (function () {
      const x = -16.6, z = -2.8, ry = 1.25, c = Math.cos(ry), sn = Math.sin(ry);
      const pt = (lx, y, lz) => [x + lx * c + lz * sn, y, z - lx * sn + lz * c];
      [-1.15, 1.15].forEach((lx) => {
        P.push(
          { g: box(0.14, 2.25, 0.14), c: 0x5f381e, c2: 0x8d5832, p: pt(lx, 1.12, -0.25), r: [-0.14, ry, 0] },
          { g: box(0.14, 2.25, 0.14), c: 0x5f381e, c2: 0x8d5832, p: pt(lx, 1.12, 0.25), r: [0.14, ry, 0] }
        );
      });
      P.push(
        { g: cyl(0.055, 0.055, 2.6, 7), c: 0xc2935c, p: pt(0, 1.78, 0), r: [0, ry, Math.PI / 2] },
        { g: box(2.55, 0.1, 0.56), c: 0x764726, c2: 0xa67040, p: pt(0, 2.22, 0), r: [0, ry, 0] }
      );
      [
        [-0.78, 0xb82432, 0xf25866],
        [-0.26, 0x226e44, 0x46b376],
        [0.26, 0x2a6fc0, 0x62acf5],
        [0.78, 0xd49212, 0xffcc48]
      ].forEach(([lx, col, hiCol]) => {
        P.push(
          { g: torus(0.044, 0.011, 4, 8), c: 0xc89a38, c2: 0xffe07a, p: pt(lx, 1.78, 0), r: [0, ry + Math.PI / 2, 0] },
          { g: cyl(0.012, 0.014, 0.07, 5), c: 0xc89a38, p: pt(lx, 1.715, 0) },
          { g: box(0.18, 0.036, 0.038), c: 0x704122, c2: 0xa66d40, p: pt(lx - 0.085, 1.66, 0), r: [0, ry, 0.25] },
          { g: box(0.18, 0.036, 0.038), c: 0x704122, c2: 0xa66d40, p: pt(lx + 0.085, 1.66, 0), r: [0, ry, -0.25] },
          { g: box(0.072, 0.072, 0.03), c: 0xd99e26, c2: 0xffe478, p: pt(lx, 1.18, 0.132), r: [0, ry, 0] }
        );
        fab.push(
          { g: cyl(0.165, 0.235, 0.78, 10), c: col, c2: hiCol, ao: 0.22, p: pt(lx, 1.24, 0), s: [1.04, 1, 0.56], r: [0, ry, 0] },
          { g: cyl(0.238, 0.246, 0.08, 10), c: col, c2: hiCol, ao: 0.14, p: pt(lx, 0.87, 0), s: [1.04, 1, 0.57], r: [0, ry, 0] },
          { g: ball(0.145, 8, 5), c: 0xdce6f5, c2: 0xffffff, p: pt(lx, 1.63, 0.015), s: [1.28, 0.42, 0.84], r: [0, ry, 0] },
          { g: dome(0.135, 7, 4), c: col, c2: hiCol, p: pt(lx, 1.61, -0.075), s: [1.05, 0.82, 0.85], r: [0, ry, 0] },
          { g: box(0.044, 0.72, 0.03), c: hiCol, p: pt(lx, 1.23, 0.122), r: [0, ry, 0] },
          { g: cyl(0.20, 0.205, 0.065, 10), c: 0x452614, c2: 0x6b3e22, p: pt(lx, 1.18, 0), s: [1.06, 1, 0.59], r: [0, ry, 0] }
        );
        [-1, 1].forEach((s) => {
          fab.push(
            { g: cyl(0.052, 0.066, 0.52, 7), c: col, c2: hiCol, ao: 0.18, p: pt(lx + s * 0.175, 1.35, 0.01), r: [0, ry, s * 0.12] },
            { g: cyl(0.064, 0.068, 0.065, 7), c: 0xdce6f5, c2: 0xffffff, p: pt(lx + s * 0.205, 1.1, 0.01), r: [0, ry, s * 0.12] }
          );
        });
      });
      // winter hats on top shelf
      fab.push(
        { g: dome(0.24, 9, 5), c: 0x8a5cf0, p: pt(-0.62, 2.27, 0) },
        { g: ball(0.08, 6, 4), c: 0xf6f9ff, p: pt(-0.62, 2.52, 0) },
        { g: dome(0.24, 9, 5), c: 0xd93a48, p: pt(0.55, 2.27, 0) },
        { g: ball(0.08, 6, 4), c: 0xffcf4a, p: pt(0.55, 2.52, 0) }
      );
      // mannequin bust (nudged clear of rack/sign legs) + golden boutique dressing mirror
      const mx = x + 1.05, mz = z + 1.95;
      P.push(
        { g: cyl(0.32, 0.36, 0.08, 10), c: 0x5f381e, p: [mx, 0.04, mz] },
        { g: cyl(0.06, 0.07, 0.92, 6), c: 0x7a4a2a, p: [mx, 0.5, mz] },
        { g: ball(0.16, 8, 6), c: 0xd9b38c, p: [mx, 1.84, mz] },
        // golden boutique mirror frame beside rack
        { g: box(0.95, 2.0, 0.1), c: 0xdba528, c2: 0xffdf6b, p: [x + 0.45, 1.22, z - 1.45], r: [0, 0.65, 0] },
        { g: box(1.06, 0.12, 0.4), c: 0x4b2a16, p: [x + 0.45, 0.16, z - 1.45], r: [0, 0.65, 0] }
      );
      fab.push(
        { g: cyl(0.22, 0.26, 0.72, 10), c: 0x1f8a7a, c2: 0x35b39f, p: [mx, 1.26, mz] },
        { g: torus(0.18, 0.055, 6, 12), c: 0xd93a48, p: [mx, 1.63, mz], r: [Math.PI / 2, 0, 0] }
      );
    })();

    // 2. Warm Hot Cocoa & Cider Hutch along West Wall at [-17.5, 0, 1.2]
    (function () {
      const x = -17.5, z = 1.2;
      P.push(
        { g: box(1.25, 1.06, 2.75), c: 0x5f381e, c2: 0x8c5731, ao: 0.25, p: [x, 0.53, z] },
        { g: box(1.44, 0.14, 2.95), c: 0x9b6438, c2: 0xc58952, p: [x + 0.06, 1.12, z] },
        { g: cyl(0.26, 0.28, 0.54, 10), c: 0xb88628, c2: 0xebd16a, p: [x + 0.08, 1.46, z - 0.72] },
        { g: dome(0.24, 8, 4), c: 0xd8a83c, p: [x + 0.08, 1.73, z - 0.72] },
        { g: cyl(0.1, 0.085, 0.2, 8), c: 0xd93a48, p: [x + 0.22, 1.29, z - 0.15] },
        { g: cyl(0.1, 0.085, 0.2, 8), c: 0x3f8fe0, p: [x + 0.14, 1.29, z + 0.15] },
        { g: cyl(0.24, 0.18, 0.05, 10), c: 0xf4f8ff, p: [x + 0.14, 1.22, z + 0.62] },
        { g: ball(0.075, 6, 4), c: 0xc27b44, p: [x + 0.14, 1.27, z + 0.62], s: [1.2, 0.55, 1.2] },
        { g: cyl(0.13, 0.15, 0.08, 6), c: 0x2c3447, p: [x + 0.16, 1.23, z + 1.04] },
        { g: cone(0.16, 0.14, 4), c: 0x2c3447, p: [x + 0.16, 1.56, z + 1.04], r: [0, Math.PI / 4, 0] }
      );
      L.push({ g: cyl(0.11, 0.095, 0.22, 4), c: 0xffcd6c, c2: 0xfff5d4, p: [x + 0.16, 1.38, z + 1.04], r: [0, Math.PI / 4, 0] });
    })();

    // 3. Carved Gold-Trimmed Oak Mirror & Velvet Spotlight Podium ("emotes") at [-16.0, 0, 5.5]
    (function () {
      const sx = -16.0, sz = 5.5, ry = 0.85;
      P.push(
        { g: cyl(1.75, 1.88, 0.18, 22), c: 0x5c361d, c2: 0x8d5832, ao: 0.25, p: [sx + 0.35, 0.09, sz - 0.2] },
        { g: cyl(1.56, 1.58, 0.2, 20), c: 0x9b2e3d, c2: 0xc94256, p: [sx + 0.35, 0.1, sz - 0.2] },
        { g: torus(1.6, 0.04, 6, 22), c: 0xdba528, c2: 0xffe07d, p: [sx + 0.35, 0.19, sz - 0.2], r: [Math.PI / 2, 0, 0] }
      );
      const mx = sx - 0.38, mz = sz + 0.26;
      P.push(
        { g: box(1.5, 2.54, 0.15), c: 0x4b2a16, c2: 0x7d4c2a, p: [mx, 1.48, mz], r: [0, ry, 0] },
        { g: box(1.28, 2.32, 0.17), c: 0xdba528, c2: 0xffdf6b, p: [mx, 1.48, mz], r: [0, ry, 0] },
        { g: box(1.68, 0.16, 0.48), c: 0x4b2a16, c2: 0x7d4c2a, p: [mx, 0.2, mz], r: [0, ry, 0] }
      );
      [-0.85, 0.85].forEach((d) => {
        const fx = sx + 0.35 + Math.cos(ry) * d * 0.92, fz = sz - 0.2 - Math.sin(ry) * d * 0.92;
        P.push({ g: cyl(0.11, 0.13, 0.12, 8), c: 0x2c3447, p: [fx, 0.24, fz] });
        L.push({ g: ball(0.085, 6, 4), c: 0xffe07a, p: [fx, 0.31, fz] });
      });
    })();

    // 4. Expanded Ride Showroom Platform ("rides") at [4.1, 0, -5.8]
    //    (Candy-Red Snowmobile mesh added in buildScene via SD.Rides.build!)
    (function () {
      const x = 4.1, z = -5.8, ry = -0.45, c = Math.cos(ry), sn = Math.sin(ry);
      const pt = (lx, y, lz) => [x + lx * c + lz * sn, y, z - lx * sn + lz * c];
      // grand timber showroom platform + brass edge trim
      P.push(
        { g: box(4.35, 0.22, 3.05), c: 0x5c361d, c2: 0x8d5832, ao: 0.28, p: [x, 0.11, z], r: [0, ry, 0] },
        { g: box(4.42, 0.06, 3.12), c: 0xd4a030, c2: 0xffe07a, p: [x, 0.2, z], r: [0, ry, 0] },
        // timber ski & snowboard display rack along back of platform with dark-timber molding & vertical planks
        { g: box(3.0, 2.35, 0.16), c: 0x5c361d, c2: 0x8a542f, p: pt(0, 1.38, -1.08), r: [0, ry, 0] },
        { g: box(3.24, 0.14, 0.26), c: 0x3e2111, c2: 0x673a1f, p: pt(0, 2.58, -1.08), r: [0, ry, 0] },
        { g: box(3.16, 0.12, 0.24), c: 0x3e2111, c2: 0x673a1f, p: pt(0, 0.26, -1.08), r: [0, ry, 0] },
        { g: box(0.14, 2.38, 0.24), c: 0x3e2111, c2: 0x673a1f, p: pt(-1.48, 1.41, -1.08), r: [0, ry, 0] },
        { g: box(0.14, 2.38, 0.24), c: 0x3e2111, c2: 0x673a1f, p: pt(1.48, 1.41, -1.08), r: [0, ry, 0] },
        { g: box(2.85, 0.36, 0.56), c: 0x6c4123, c2: 0x9b6236, p: pt(0, 0.38, -0.78), r: [0, ry, 0] }
      );
      [-1.12, -0.56, 0, 0.56, 1.12].forEach((px0, pi) => {
        P.push({
          g: box(0.50, 2.20, 0.03),
          c: pi % 2 === 0 ? 0x6a3f22 : 0x5c361d,
          c2: pi % 2 === 0 ? 0x985f36 : 0x88522e,
          p: pt(px0, 1.41, -0.995),
          r: [0, ry, 0]
        });
      });
      [-0.84, -0.28, 0.28, 0.84].forEach((gx) => {
        P.push({ g: box(0.03, 2.20, 0.036), c: 0x381d0e, p: pt(gx, 1.41, -0.99), r: [0, ry, 0] });
      });
      // mounted skis + poles (on ?kit=1, sculpted Pixar skis & snowboard are mounted onto the rack in buildScene)
      const useKitRides = isKitRidesReady();
      [-0.92, -0.68].forEach((lx, idx) => {
        if (!useKitRides) {
          P.push({ g: box(0.14, 1.95, 0.045), c: 0x3f9a2c, c2: 0x74d63c, p: pt(lx, 1.56, -0.94), r: [0, ry, 0.12] });
          P.push({ g: cyl(0.022, 0.022, 1.45, 5), c: 0xff7a2f, p: pt(lx + 0.28, 1.45, -0.92), r: [0, ry, -0.06] });
        } else {
          P.push({ g: cyl(0.022, 0.022, 1.45, 5), c: 0xff7a2f, p: pt(idx === 0 ? -0.44 : -0.32, 1.45, -0.92), r: [0, ry, -0.05] });
        }
      });
      // mounted snowboard + skates on rack
      if (!useKitRides) {
        P.push(
          { g: box(0.42, 1.65, 0.055), c: 0x17b8c9, c2: 0x6be8f2, p: pt(0.28, 1.58, -0.94), r: [0, ry, -0.14] },
          { g: box(0.43, 0.2, 0.065), c: 0xffcf4a, p: pt(0.28, 1.58, -0.93), r: [0, ry, -0.14] }
        );
      }
      [-0.22, 0.22].forEach((dx) => {
        P.push(
          { g: box(0.14, 0.24, 0.24), c: 0x1d2b5e, c2: 0x3a4d9a, p: pt(0.95 + dx, 0.68, -0.76), r: [0, ry, 0] },
          { g: box(0.04, 0.08, 0.34), c: 0xdce6f5, c2: 0xffffff, p: pt(0.95 + dx, 0.54, -0.74), r: [0, ry, 0] }
        );
      });
    })();

    // 5. Architectural Porch & Lawn Showcase Counter ("porch") at [4.2, 0, 6.8]
    (function () {
      const x = 4.2, z = 6.8, ry = -0.82, c = Math.cos(ry), sn = Math.sin(ry);
      const pt = (lx, y, lz) => [x + lx * c + lz * sn, y, z - lx * sn + lz * c];
      P.push(
        { g: box(2.9, 0.94, 0.96), c: 0x623a1f, c2: 0x945d34, ao: 0.25, p: pt(0, 0.47, 0), r: [0, ry, 0] },
        { g: box(2.8, 1.68, 0.16), c: 0x56321a, c2: 0x824f2c, p: pt(0, 1.76, -0.38), r: [0, ry, 0] },
        // miniature chalet roof awning over display
        { g: box(1.75, 0.12, 0.85), c: 0x4b2a16, c2: 0x7d4c2a, p: pt(-0.74, 2.75, -0.15), r: [0, ry, 0.34] },
        { g: box(1.75, 0.12, 0.85), c: 0x4b2a16, c2: 0x7d4c2a, p: pt(0.74, 2.75, -0.15), r: [0, ry, -0.34] },
        // evergreen cottage wreath + red bow
        { g: torus(0.42, 0.13, 7, 14), c: 0x24644a, c2: 0x3f9c70, p: pt(-0.62, 1.78, -0.22), r: [0, ry, 0] },
        { g: ball(0.11, 6, 5), c: 0xe64555, p: pt(-0.62, 1.38, -0.15), s: [1.5, 0.8, 0.7] },
        // miniature mailbox
        { g: box(0.32, 0.34, 0.56), c: 0x3f8fe0, c2: 0x6ab4ff, p: pt(-0.72, 1.15, 0.1), r: [0, ry, 0] },
        { g: box(0.05, 0.24, 0.08), c: 0xd93a48, p: pt(-0.54, 1.27, 0.16), r: [0, ry, 0] },
        // brass porch lantern
        { g: cyl(0.14, 0.16, 0.08, 6), c: 0x2c3447, p: pt(0.12, 0.98, 0.12) },
        { g: cone(0.18, 0.14, 4), c: 0x2c3447, p: pt(0.12, 1.32, 0.12), r: [0, ry + Math.PI / 4, 0] },
        // cute mini snow-penguin lawn ornament
        { g: ball(0.22, 8, 6), c: 0xc2d8f2, c2: 0xf9fcff, p: pt(0.84, 1.15, 0.1) },
        { g: ball(0.16, 8, 6), c: 0xd6e6f8, c2: 0xffffff, p: pt(0.84, 1.45, 0.1) },
        { g: cone(0.045, 0.14, 6), c: 0xff8a3d, p: pt(0.84, 1.45, 0.26), r: [Math.PI / 2, 0, 0] }
      );
      L.push({ g: cyl(0.12, 0.1, 0.24, 4), c: 0xffd172, c2: 0xfff5d4, p: pt(0.12, 1.14, 0.12), r: [0, ry + Math.PI / 4, 0] });
      // rainbow bulb display along gable eaves
      const rbCols = [0xff4f64, 0xffa630, 0xffe44d, 0x4ae67a, 0x45b8ff, 0xb56bff];
      for (let i = 0; i < 6; i++) {
        const lx = -1.1 + i * 0.44;
        L.push({ g: ball(0.055, 5, 4), c: rbCols[i], p: pt(lx, 2.52 - Math.abs(lx) * 0.22, 0.24) });
      }
    })();
  }

  function appendPetParlorFurnishings(P, L, PB, PP, PS) {
    const bedDst = PB || P;
    const propDst = PP || P;
    const stn = PS || P;
    // 1. Woven Oval Pet Parlor Rug centered at [14.2, 0.01, 0.5] (cohesive alpine navy, burgundy & cream)
    const rx = 14.2, rz = 0.5;
    bedDst.push(
      { g: cyl(3.3, 3.34, 0.018, 28), c: 0xe2d6c0, c2: 0xf4ead6, p: [rx, 0.009, rz], s: [0.96, 1, 1.24] },
      { g: cyl(2.94, 2.98, 0.021, 26), c: 0x213860, c2: 0x335286, p: [rx, 0.012, rz], s: [0.96, 1, 1.24] },
      { g: cyl(2.38, 2.40, 0.024, 24), c: 0x6e2e42, c2: 0x8f4058, p: [rx, 0.015, rz], s: [0.96, 1, 1.24] },
      { g: cyl(1.48, 1.50, 0.027, 20), c: 0x3a6462, c2: 0x528582, p: [rx, 0.018, rz], s: [0.96, 1, 1.24] }
    );
    // Brass & walnut trim rings for Pet Parlor station mat centered atop the oval rug (hideable in Boutique)
    propDst.push(
      { g: torus(1.24, 0.04, 6, 26), c: 0x4b2a16, c2: 0x764726, p: [rx, 0.042, rz], r: [Math.PI / 2, 0, 0] },
      { g: torus(1.18, 0.024, 5, 26), c: 0xc9962c, c2: 0xffe07d, p: [rx, 0.046, rz], r: [Math.PI / 2, 0, 0] }
    );

    // 2. Icy Snow-Cushion Nook + frosted snow-stone border rim (penguin, snowman, yeti) at [12.6, 0, -7.6]
    P.push(
      { g: cyl(2.25, 2.38, 0.14, 22), c: 0xa4cbf0, c2: 0xeaf4ff, p: [12.6, 0.07, -7.6], s: [1.1, 1, 0.68] },
      { g: ball(0.62, 10, 5), c: 0x7ab8eb, c2: 0xdff2ff, p: [11.0, 0.07, -7.2], s: [1.0, 0.24, 1.0] },
      { g: ball(0.68, 10, 5), c: 0x8ec4f2, c2: 0xf2f8ff, p: [14.3, 0.07, -7.0], s: [1.05, 0.24, 1.05] }
    );
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.18;
      const sx = 12.6 + Math.cos(a) * 2.54;
      const sz = -7.6 + Math.sin(a) * 1.56;
      const sc = 0.22 + (i % 3) * 0.05;
      stn.push(
        { g: ball(sc, 7, 5), c: 0x5c697e, c2: 0x93a3ba, ao: 0.2, p: [sx, sc * 0.42, sz], s: [1.35, 0.56, 1.15], r: [0, a, 0] }
      );
      P.push(
        { g: dome(sc * 0.85, 7, 4), c: 0xd6e8fb, c2: 0xf8fbff, p: [sx, sc * 0.62, sz], s: [1.22, 0.44, 1.02], r: [0, a, 0] }
      );
    }

    // 3. Multi-Branch Wooden Bird & Owl Perch Stand (owl + cardinal) at [17.5, 0, -5.4]
    P.push(
      { g: cyl(0.55, 0.62, 0.12, 12), c: 0x56321a, c2: 0x824f2c, ao: 0.25, p: [17.5, 0.06, -5.4] },
      { g: cyl(0.09, 0.13, 2.05, 8), c: 0x5c361d, c2: 0x8d5832, p: [17.5, 1.05, -5.4] },
      // lower-left perch branch for Owl [16.85, 1.22, -5.1]
      { g: cyl(0.055, 0.065, 0.92, 7), c: 0x6b4022, c2: 0x9c6238, p: [17.12, 1.28, -5.24], r: [0.18, 0, 1.25] },
      { g: cyl(0.16, 0.16, 0.08, 10), c: 0x7d4c2a, c2: 0xa86c40, p: [16.85, 1.33, -5.1] },
      // upper-right perch branch for Cardinal [18.15, 1.72, -5.5]
      { g: cyl(0.05, 0.06, 0.88, 7), c: 0x6b4022, c2: 0x9c6238, p: [17.85, 1.84, -5.46], r: [-0.1, 0, -1.25] },
      { g: cyl(0.16, 0.16, 0.08, 10), c: 0x7d4c2a, c2: 0xa86c40, p: [18.15, 1.90, -5.5] },
      // little brass seed cup
      { g: cyl(0.09, 0.07, 0.09, 8), c: 0xd4a030, c2: 0xffe07a, p: [17.5, 2.12, -5.4] }
    );

    // 4. Plush Two-Tone Tufted Bolster Pillows on & around Oval Rug (stored in PB for clean Boutique backdrop hiding)
    const addBed = (bx, bz, col, hi, r, y0, inCol, inHi) => {
      const rad = r || 0.62, by = y0 || 0;
      bedDst.push(
        { g: cyl(rad, rad + 0.05, 0.14, 14), c: col, c2: hi, ao: 0.22, p: [bx, by + 0.07, bz] },
        // plush inner tufted pillow cushion
        { g: ball(rad * 0.74, 10, 5), c: inCol || 0xf4ead8, c2: inHi || 0xfffaf0, p: [bx, by + 0.11, bz], s: [1.0, 0.28, 1.0] },
        { g: ball(0.06, 5, 4), c: col, p: [bx, by + 0.16, bz], s: [1, 0.55, 1] },
        // plump two-tone bolster rim + corner seam tufts
        { g: torus(rad * 0.84, 0.11, 6, 16), c: col, c2: hi, p: [bx, by + 0.16, bz], r: [Math.PI / 2, 0, 0] }
      );
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.5 + Math.PI * 0.25;
        bedDst.push({ g: ball(0.045, 5, 4), c: 0xf7efe0, p: [bx + Math.cos(a) * rad * 0.84, by + 0.22, bz + Math.sin(a) * rad * 0.84], s: [1.1, 0.6, 1.1] });
      }
    };
    addBed(11.8, -2.2, 0x9b5de5, 0xc79aff, 0.56); // cat lavender bolster pillow
    addBed(14.3, -2.6, 0xd97228, 0xffa65c, 0.62); // fox warm amber bolster pillow
    addBed(16.6, -1.1, 0x2fb8a6, 0x6be8d8, 0.56); // bunny mint bolster pillow
    addBed(16.9, 2.2,  0x365c99, 0x6892d4, 0.64); // bear cozy navy bolster pillow
    // matching round red & forest-green plush bolster bed for Mini Rudolph / Reindeer
    addBed(14.4, 3.7, 0x9e2934, 0xd4424e, 0.64, 0, 0x225c42, 0x388764);

    // 5. South Dog Corner Raised Bench with Carved Turned Wooden Legs & Trim (husky, dog) at [14.0, 0, 5.42]
    const dbx = 14.0, dbz = 5.42;
    P.push(
      { g: box(5.0, 0.12, 1.96), c: 0x5c361d, c2: 0x8d5832, ao: 0.2, p: [dbx, 0.18, dbz] },
      // carved back & side trim rail (widened so bolster beds stay completely inside wooden trim)
      { g: box(5.06, 0.26, 0.14), c: 0x4b2a16, c2: 0x7d4c2a, p: [dbx, 0.34, dbz + 0.91] },
      { g: box(0.14, 0.22, 1.96), c: 0x4b2a16, c2: 0x7d4c2a, p: [dbx - 2.46, 0.32, dbz] },
      { g: box(0.14, 0.22, 1.96), c: 0x4b2a16, c2: 0x7d4c2a, p: [dbx + 2.46, 0.32, dbz] }
    );
    [[-2.28, -0.82], [2.28, -0.82], [-2.28, 0.82], [2.28, 0.82]].forEach(([lx, lz]) => {
      P.push(
        { g: cyl(0.08, 0.055, 0.14, 8), c: 0x4b2a16, c2: 0x764726, p: [dbx + lx, 0.07, dbz + lz] },
        { g: ball(0.095, 7, 5), c: 0x5c361d, c2: 0x8d5832, p: [dbx + lx, 0.11, dbz + lz], s: [1, 0.65, 1] }
      );
    });
    addBed(12.4, 5.26, 0x1fa2a8, 0x5fe0e6, 0.66, 0.24); // husky glacier bolster pillow
    addBed(15.6, 5.26, 0xc83e4d, 0xf26b7a, 0.66, 0.24); // dog berry bolster pillow

    // 6. Pet Treats & Toy Cubby Shelf against East Wall (x ~ 19.65, z = 4.6)
    (function () {
      const sx = 19.65, sz = 4.6;
      P.push(
        { g: box(0.66, 1.92, 0.12), c: 0x4b2a16, c2: 0x784826, ao: 0.2, p: [sx, 0.96, sz - 0.96] },
        { g: box(0.66, 1.92, 0.12), c: 0x4b2a16, c2: 0x784826, ao: 0.2, p: [sx, 0.96, sz + 0.96] },
        { g: box(0.10, 1.92, 2.02), c: 0x3b2010, p: [sx + 0.28, 0.96, sz] },
        { g: box(0.68, 0.10, 2.04), c: 0x5c361d, c2: 0x8d5832, p: [sx, 0.12, sz] },
        { g: box(0.66, 0.09, 2.00), c: 0x5c361d, c2: 0x8d5832, p: [sx, 0.72, sz] },
        { g: box(0.66, 0.09, 2.00), c: 0x5c361d, c2: 0x8d5832, p: [sx, 1.32, sz] },
        { g: box(0.72, 0.12, 2.12), c: 0x4b2a16, c2: 0x7d4c2a, p: [sx - 0.02, 1.94, sz] },
        // treat jars with brass lids on upper shelf
        { g: cyl(0.13, 0.13, 0.28, 8), c: 0xd9ecff, c2: 0xf7fbff, p: [sx - 0.05, 1.50, sz - 0.52] },
        { g: cyl(0.14, 0.14, 0.05, 8), c: 0xc9962c, c2: 0xffe07d, p: [sx - 0.05, 1.66, sz - 0.52] },
        { g: cyl(0.13, 0.13, 0.24, 8), c: 0xd9ecff, c2: 0xf7fbff, p: [sx - 0.05, 1.48, sz - 0.12] },
        { g: cyl(0.14, 0.14, 0.05, 8), c: 0xc9962c, c2: 0xffe07d, p: [sx - 0.05, 1.62, sz - 0.12] },
        // folded cozy pet blankets on middle shelf
        { g: box(0.46, 0.12, 0.62), c: 0xc83e4d, c2: 0xf26b7a, p: [sx - 0.04, 0.83, sz - 0.42] },
        { g: box(0.46, 0.12, 0.62), c: 0x2fb8a6, c2: 0x6be8d8, p: [sx - 0.04, 0.95, sz - 0.42] },
        // toy basket & colorful plush balls on bottom shelf
        { g: cyl(0.24, 0.20, 0.24, 10), c: 0x9b6236, c2: 0xc58952, p: [sx - 0.06, 0.29, sz + 0.44] },
        { g: ball(0.10, 6, 5), c: 0xffcf4a, p: [sx - 0.08, 0.42, sz + 0.36] },
        { g: ball(0.10, 6, 5), c: 0xff5a7a, p: [sx - 0.04, 0.42, sz + 0.54] },
        { g: ball(0.12, 7, 5), c: 0x3ec4d6, p: [sx - 0.06, 1.48, sz + 0.48] }
      );
    })();

    // 7. Brass Water & Treat Bowls, Yarn Ball, Toy Ball & Chew Bone (in propDst so Boutique hides cleanly)
    propDst.push(
      // brass water bowl (glossy cyan water inside) & treat bowl near entrance
      { g: cyl(0.24, 0.28, 0.12, 10), c: 0xc9962c, c2: 0xffe07a, p: [11.3, 0.06, 3.3] },
      { g: cyl(0.2, 0.2, 0.03, 10), c: 0x6ecbff, c2: 0xd4f2ff, p: [11.3, 0.11, 3.3] },
      { g: cyl(0.24, 0.28, 0.12, 10), c: 0xc9962c, c2: 0xffe07a, p: [12.1, 0.06, 3.7] },
      { g: dome(0.18, 8, 4), c: 0x6b3e20, p: [12.1, 0.1, 3.7], s: [1, 0.45, 1] },
      // bright coral yarn ball near Snow Kitty
      { g: ball(0.14, 8, 6), c: 0xff5a7a, c2: 0xff94aa, p: [12.45, 0.14, -1.65] },
      { g: cyl(0.022, 0.022, 0.45, 5), c: 0xff708d, p: [12.6, 0.03, -1.52], r: [Math.PI / 2, 0.6, 0] },
      // toy ball & chew bone tucked inward (-x / -z) clear of the bottom-right HUD Jump button
      { g: ball(0.16, 8, 6), c: 0xffcf4a, c2: 0xff8a3d, p: [11.1, 0.16, 4.45] },
      { g: cyl(0.045, 0.045, 0.34, 6), c: 0xf4ece0, p: [12.2, 0.06, 4.32], r: [Math.PI / 2, 0.4, 0] },
      { g: ball(0.068, 6, 5), c: 0xf4ece0, p: [12.06, 0.06, 4.24] },
      { g: ball(0.068, 6, 5), c: 0xf4ece0, p: [12.34, 0.06, 4.40] }
    );
  }

  function appendExteriorBackdrop(P, L) {
    // moonlit alpine twilight snow ridges & evergreen pines visible outside all 3 panoramic windows
    P.push(
      { g: dome(30, 18, 5), c: 0x3e5684, c2: 0x7c9bc9, p: [0, -1.8, -32.0], s: [1.6, 0.25, 0.72] },
      { g: dome(16, 12, 4), c: 0x3e5684, c2: 0x7c9bc9, p: [-14.0, -0.6, -22.0], s: [1.2, 0.24, 0.65] },
      { g: dome(16, 12, 4), c: 0x3e5684, c2: 0x7c9bc9, p: [11.5, -0.6, -21.5], s: [1.2, 0.24, 0.65] }
    );
    const pineAt = [
      [-16.4, -15.2, 1.25], [-12.6, -17.4, 1.4], [-9.2, -15.8, 1.15],
      [-1.2, -16.4, 1.3], [2.4, -17.8, 1.45], [5.8, -15.6, 1.15],
      [11.4, -16.2, 1.25], [14.8, -17.5, 1.4], [18.2, -15.4, 1.2]
    ];
    pineAt.forEach(([x, z, sc], i) => {
      P.push({ g: cyl(0.18 * sc, 0.28 * sc, 1.2 * sc, 6), c: 0x2d1c14, c2: 0x4b2f21, p: [x, 0.6 * sc, z] });
      [[1.55, 1.75, 1.4], [1.2, 1.45, 2.35], [0.82, 1.25, 3.25]].forEach(([r, h, y], ti) => {
        P.push(
          { g: cone(r * sc, h * sc, 7), c: 0x0d2622, c2: 0x214842, p: [x, y * sc, z], r: [0, i * 0.5 + ti * 0.6, 0] },
          { g: cone(r * 0.68 * sc, h * 0.55 * sc, 7), c: 0x3e5684, c2: 0x7c9bc9, p: [x, (y + h * 0.26) * sc, z], r: [0, i * 0.5 + ti * 0.6, 0] }
        );
      });
    });
    // distant warm tiny glowing alpine village cottage lights along twilight horizon (visible through all 3 windows)
    if (L) {
      [
        [-14.1, 3.35, -20.2, 0.13], [-13.6, 3.45, -20.6, 0.11], [-11.3, 3.40, -20.1, 0.14], [-10.7, 3.25, -19.8, 0.11],
        [0.5, 3.30, -20.8, 0.13], [1.1, 3.48, -21.2, 0.11], [3.6, 3.38, -20.5, 0.14], [4.2, 3.22, -20.0, 0.11],
        [12.7, 3.35, -20.0, 0.13], [13.3, 3.46, -20.4, 0.11], [15.6, 3.30, -19.9, 0.13], [16.1, 3.18, -19.6, 0.10]
      ].forEach(([vx, vy, vz, vr]) => {
        L.push({ g: ball(vr, 5, 4), c: 0xffb84d, c2: 0xfff0b0, p: [vx, vy, vz] });
      });
    }
  }

  function buildAoPads() {
    const quad = new T3.PlaneGeometry(1, 1);
    const parts = [];
    const addPad = (x, z, w, d, ry, y) => {
      parts.push({
        g: quad,
        p: [x, y || 0.008, z],
        r: [-Math.PI / 2, 0, ry || 0],
        s: [w, d || w, 1]
      });
    };
    // Fireplace hearth slab & stacked birch log pile
    addPad(-5.2, -9.47, 5.7, 2.35, 0, 0.007);
    addPad(-8.27, -9.51, 1.35, 1.15, 0, 0.007);
    // Fireside lounge armchairs, knit poufs & side table
    addPad(-8.8, -6.2, 2.15, 2.05, 0.62, 0.029);
    addPad(-1.5, -5.9, 2.15, 2.05, -0.68, 0.029);
    addPad(-7.45, -4.45, 1.44, 1.44, 0, 0.029);
    addPad(-2.45, -4.35, 1.44, 1.44, 0, 0.029);
    addPad(-8.9, -4.65, 1.24, 1.24, 0, 0.029);
    // Main Hall rugs & circular station mats contact AO
    addPad(-5.2, 2.0, 4.45, 4.45, 0, 0.003);
    addPad(-5.2, -5.55, 8.1, 6.0, 0, 0.005);
    addPad(14.2, 0.5, 6.7, 8.5, 0, 0.005);
    STATIONS.forEach((stn) => {
      addPad(stn.stand[0], stn.stand[1], 2.65, 2.65, 0, stn.id === "pets" ? 0.034 : 0.007);
    });
    // Tree skirt & wrapped presents (gift AO sits directly atop the tree skirt y=0.04)
    addPad(-16.4, -8.8, 3.6, 3.6, 0, 0.006);
    addPad(-17.12, -8.08, 0.96, 0.96, 0.3, 0.043);
    addPad(-15.75, -7.98, 0.90, 0.90, -0.4, 0.043);
    addPad(-16.3, -7.75, 0.82, 0.82, 0.15, 0.043);
    addPad(-17.32, -8.9, 0.84, 0.84, 0.7, 0.043);
    // Costume rack, mannequin, dressing mirror, cocoa hutch, emote stage & porch counter
    addPad(-16.6, -2.8, 2.75, 2.25, -1.25, 0.007);
    addPad(-15.55, -0.85, 1.08, 1.08, 0, 0.007);
    addPad(-16.15, -4.25, 1.42, 0.90, 0.65, 0.007);
    addPad(-17.5, 1.2, 1.75, 3.2, 0, 0.007);
    addPad(-15.65, 5.3, 4.15, 4.15, 0, 0.007);
    addPad(-16.38, 5.76, 1.95, 0.95, 0.85, 0.007);
    addPad(4.2, 6.8, 3.35, 1.45, -0.82, 0.007);
    // Snowmobile showroom plinth
    addPad(4.1, -5.8, 5.5, 4.1, -0.45, 0.007);
    // Pet Parlor beds, icy nook, perch, shelf, bowls, toys & floor pets
    addPad(11.8, -2.2, 1.72, 1.72, 0, 0.029);
    addPad(14.3, -2.6, 1.82, 1.82, 0, 0.029);
    addPad(16.6, -1.1, 1.72, 1.72, 0, 0.029);
    addPad(16.9, 2.2, 1.88, 1.88, 0, 0.029);
    addPad(14.4, 3.7, 1.76, 1.76, 0.35, 0.029);
    addPad(12.6, -7.6, 6.0, 4.1, 0, 0.006);
    addPad(11.0, -7.2, 0.86, 0.86, 0, 0.145);
    addPad(12.7, -8.3, 0.86, 0.86, 0, 0.145);
    addPad(14.3, -7.0, 0.96, 0.96, 0, 0.145);
    addPad(17.5, -5.4, 1.78, 1.78, 0, 0.007);
    addPad(19.65, 4.6, 1.10, 2.45, 0, 0.007);
    // South Dog Bench + individual turned wooden leg contact pads
    addPad(14.0, 5.42, 5.75, 2.65, 0, 0.007);
    [[-2.28, -0.82], [2.28, -0.82], [-2.28, 0.82], [2.28, 0.82]].forEach(([lx, lz]) => {
      addPad(14.0 + lx, 5.42 + lz, 0.56, 0.56, 0, 0.009);
    });
    addPad(11.3, 3.3, 0.88, 0.88, 0, 0.007);
    addPad(12.1, 3.7, 0.88, 0.88, 0, 0.007);
    addPad(12.45, -1.65, 0.54, 0.54, 0, 0.029);
    addPad(11.1, 4.45, 0.58, 0.58, 0, 0.007);
    addPad(12.2, 4.32, 0.68, 0.46, 0.4, 0.007);
    const geo = E.merge(parts);
    quad.dispose();
    const mat = getMat("lodge.aoPadMat", () => new T3.MeshBasicMaterial({
      map: getAoPadTex(), transparent: true, opacity: 0.56, depthWrite: false
    }));
    const mesh = new T3.Mesh(geo, mat);
    mesh.renderOrder = 1;
    return mesh;
  }

  /** Build a curved, tapered organic flame tongue geometry with UVs ready for E.merge. */
  function makeFlameTongueGeo(rad, h, bendX, bendZ, twist) {
    const nu = 10, nv = 9;
    const pos = [], nrm = [], uvs = [], idx = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const prof = v < 0.22 ? U.lerp(0.45, 1.0, Math.sin((v / 0.22) * Math.PI * 0.5)) : Math.pow(Math.max(0, 1 - (v - 0.22) / 0.78), 0.78);
      const cx0 = Math.sin(v * Math.PI * 1.15) * bendX;
      const cz0 = Math.sin(v * Math.PI) * bendZ;
      const y = v * h;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, ang = u * TAU;
        const ripple = 1 + 0.14 * Math.sin(ang * 3 + v * (twist || 4.0));
        const r = rad * prof * ripple;
        const x = cx0 + Math.cos(ang) * r;
        const z = cz0 + Math.sin(ang) * r * 0.78;
        pos.push(x, y, z);
        nrm.push(Math.cos(ang), 0.25, Math.sin(ang));
        uvs.push(u, v);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i, b = a + nu + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new T3.BufferGeometry();
    g.setAttribute("position", new T3.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T3.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new T3.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  }

  function buildFireplaceFlames() {
    const fx = -5.2, fz = -9.95;
    const basicMat = getMat("lodge.flameMat", () => new T3.MeshBasicMaterial({ vertexColors: true }));
    const flameShaderMat = E.fx ? getMat("lodge.flameShaderMat", () => new T3.ShaderMaterial({
      uniforms: { uTime: E.uTime, uMotion: { value: E.reduceMotion ? 0 : 1 } },
      transparent: true,
      blending: T3.AdditiveBlending,
      depthWrite: false,
      side: T3.DoubleSide,
      vertexShader: [
        "uniform float uTime;",
        "uniform float uMotion;",
        "attribute vec3 color;",
        "varying vec2 vUv;",
        "varying vec3 vCol;",
        "varying float vFres;",
        "void main(){",
        "  vUv = uv;",
        "  vCol = color;",
        "  float t = uTime * uMotion;",
        "  float sway = smoothstep(0.10, 1.0, uv.y);",
        "  vec3 p = position;",
        "  p.x += (sin(t * 6.2 + uv.y * 5.2 + position.x * 4.0) * 0.055 + cos(t * 9.6 + uv.y * 7.2) * 0.024) * sway;",
        "  p.z += cos(t * 5.4 + uv.y * 4.5 + position.z * 3.5) * 0.032 * sway;",
        "  p.y *= 1.0 + sin(t * 7.4 + position.x * 5.0) * 0.06 * sway;",
        "  vec3 vn = normalize(normalMatrix * normal);",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  vec3 vv = normalize(-mv.xyz);",
        "  vFres = pow(abs(dot(vn, vv)), 0.65);",
        "  gl_Position = projectionMatrix * mv;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform float uMotion;",
        "varying vec2 vUv;",
        "varying vec3 vCol;",
        "varying float vFres;",
        "float hash21(vec2 p){",
        "  p = fract(p * vec2(123.34, 456.21));",
        "  p += dot(p, p + 45.32);",
        "  return fract(p.x * p.y);",
        "}",
        "float vnoise(vec2 p){",
        "  vec2 i = floor(p);",
        "  vec2 f = fract(p);",
        "  f = f * f * (3.0 - 2.0 * f);",
        "  float a = hash21(i);",
        "  float b = hash21(i + vec2(1.0, 0.0));",
        "  float c = hash21(i + vec2(0.0, 1.0));",
        "  float d = hash21(i + vec2(1.0, 1.0));",
        "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);",
        "}",
        "float fbm(vec2 p){",
        "  float v = 0.0;",
        "  float a = 0.55;",
        "  for (int i = 0; i < 3; i++){",
        "    v += a * vnoise(p);",
        "    p = p * 2.15 + vec2(1.7, -2.3);",
        "    a *= 0.5;",
        "  }",
        "  return v;",
        "}",
        "void main(){",
        "  float t = uTime * uMotion;",
        "  float h = clamp(vUv.y, 0.0, 1.0);",
        "  vec2 suv = vec2(vUv.x * 4.0 + sin(h * 5.0 - t * 3.4) * 0.25, h * 3.2 - t * 2.4);",
        "  float n = fbm(suv);",
        "  float n2 = fbm(suv * 1.9 + vec2(-0.8, -t * 1.6));",
        "  float turb = mix(n, n2, 0.45);",
        "  float mask = smoothstep(0.0, 0.16, h) * (1.0 - smoothstep(0.45, 1.0, h + (0.42 - turb) * 0.42));",
        "  float alpha = clamp(mask * (0.62 + 0.55 * vFres) * (0.82 + 0.36 * turb), 0.0, 1.0);",
        "  if (alpha < 0.02) discard;",
        "  vec3 hotCore = vec3(1.0, 0.96, 0.78);",
        "  vec3 midAmber = vec3(1.0, 0.56, 0.14);",
        "  vec3 redTip = vec3(0.95, 0.18, 0.04);",
        "  float coreW = (1.0 - smoothstep(0.08, 0.62, h)) * smoothstep(0.28, 0.78, turb + (1.0 - h) * 0.35);",
        "  vec3 fireCol = mix(midAmber, redTip, smoothstep(0.35, 0.95, h + (0.45 - turb) * 0.25));",
        "  fireCol = mix(fireCol, hotCore, coreW);",
        "  fireCol = mix(fireCol, fireCol * vCol * 1.35, 0.35);",
        "  gl_FragColor = vec4(fireCol * (0.95 + 0.35 * coreW), alpha);",
        "}"
      ].join("\n")
    })) : basicMat;
    const grp = new T3.Group();
    grp.position.set(fx, 0.34, fz + 0.50);
    grp.scale.setScalar(1.24);

    const outerGeo = E.geo("lodge.flameOuterV2", () => E.merge([
      { g: makeFlameTongueGeo(0.28, 1.24, 0.14, 0.05, 4.5), c: 0xff3c10, c2: 0xffa62e, p: [0.02, 0.02, -0.02] },
      { g: makeFlameTongueGeo(0.22, 0.96, -0.16, 0.07, 5.2), c: 0xff4612, c2: 0xffb83a, p: [-0.26, 0.0, 0.06], r: [0.08, 0.2, 0.18] },
      { g: makeFlameTongueGeo(0.21, 0.90, 0.15, -0.04, 4.8), c: 0xff4612, c2: 0xffb83a, p: [0.27, 0.0, -0.03], r: [-0.06, -0.2, -0.16] }
    ]));
    const midGeo = E.geo("lodge.flameMidV2", () => E.merge([
      { g: makeFlameTongueGeo(0.21, 0.92, -0.10, 0.04, 5.4), c: 0xff6e18, c2: 0xffe066, p: [-0.05, 0.04, 0.05] },
      { g: makeFlameTongueGeo(0.16, 0.72, 0.11, 0.05, 4.9), c: 0xff7c20, c2: 0xffe87a, p: [0.16, 0.02, 0.07], r: [0.04, 0.15, -0.12] },
      { g: makeFlameTongueGeo(0.15, 0.68, -0.09, -0.03, 5.0), c: 0xff7c20, c2: 0xffe87a, p: [-0.18, 0.02, -0.02], r: [-0.04, -0.15, 0.14] }
    ]));
    const coreGeo = E.geo("lodge.flameCoreV2", () => E.merge([
      { g: makeFlameTongueGeo(0.14, 0.58, 0.05, 0.03, 4.0), c: 0xffb436, c2: 0xfff8c8, p: [0.01, 0.05, 0.09] },
      { g: makeFlameTongueGeo(0.10, 0.42, -0.05, 0.02, 4.4), c: 0xffc64a, c2: 0xfffbe0, p: [-0.09, 0.04, 0.11] }
    ]));
    const emberGeo = E.geo("lodge.flameEmbers", () => E.merge([
      { g: dome(0.56, 10, 4), c: 0x9e1c06, c2: 0xe65a14, p: [0, -0.04, 0.02], s: [1.32, 0.22, 0.82] },
      { g: box(0.42, 0.05, 0.22), c: 0x821404, c2: 0xd9480e, p: [-0.22, -0.01, 0.14], r: [0, 0.35, 0] },
      { g: box(0.38, 0.05, 0.20), c: 0x821404, c2: 0xd9480e, p: [0.24, -0.01, 0.10], r: [0, -0.4, 0] }
    ]));

    const outer = new T3.Mesh(outerGeo, flameShaderMat);
    const mid = new T3.Mesh(midGeo, flameShaderMat);
    const core = new T3.Mesh(coreGeo, flameShaderMat);
    const embers = new T3.Mesh(emberGeo, basicMat);
    outer.renderOrder = mid.renderOrder = core.renderOrder = 3;
    grp.add(embers, outer, mid, core);
    grp.userData.layers = { outer, mid, core, embers };
    grp.userData.flameShaderMat = E.fx ? flameShaderMat : null;
    return grp;
  }

  function buildFireplaceSparks() {
    const NP = 30, seeds = new Float32Array(NP), pos = new Float32Array(NP * 3);
    for (let i = 0; i < NP; i++) {
      seeds[i] = i / NP + U.rand(0, 0.032);
      pos[i * 3] = Math.sin(i * 2.1) * 0.36;
      pos[i * 3 + 1] = 0.62 + (i / NP) * 1.55;
      pos[i * 3 + 2] = Math.cos(i * 1.7) * 0.15;
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute("position", new T3.BufferAttribute(pos, 3));
    geo.setAttribute("seed", new T3.BufferAttribute(seeds, 1));
    const mat = E.fx ? getMat("lodge.sparkMat", () => new T3.ShaderMaterial({
      uniforms: { uTime: E.uTime, uScale: E.uPointScale, uMotion: { value: isMotionSuppressed() ? 0 : 1 } },
      transparent: true, blending: T3.AdditiveBlending, depthWrite: false,
      vertexShader: [
        "uniform float uTime; uniform float uScale; uniform float uMotion; attribute float seed; varying float vA; varying float vKind;",
        "void main(){",
        "  float sp = seed < 0.72 ? 0.36 : 0.17; float k = fract(uTime * uMotion * sp + seed * 4.1); vKind = seed < 0.72 ? 1.0 : 0.0;",
        "  vec3 p = vec3(sin(k * 6.8 + seed * 24.0) * 0.36 * (0.35 + k), 0.56 + k * 2.2, cos(k * 5.8 + seed * 19.0) * 0.18);",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
        "  float sz = vKind > 0.5 ? (0.08 * (1.0 - k * 0.5)) : (0.16 + k * 0.26);",
        "  gl_PointSize = min(40.0, sz * uScale / max(0.1, -mv.z));",
        "  vA = smoothstep(0.0, 0.14, k) * (1.0 - k) * (vKind > 0.5 ? 0.86 : 0.26);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying float vA; varying float vKind;",
        "void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.22, r) * vA;",
        "  vec3 c = vKind > 0.5 ? mix(vec3(1.0, 0.48, 0.12), vec3(1.0, 0.94, 0.52), 1.0 - r) : vec3(0.95, 0.90, 0.85);",
        "  gl_FragColor = vec4(c, a); }"
      ].join("\n")
    })) : getMat("lodge.sparkBasicMat", () => new T3.PointsMaterial({
      color: 0xffb84d, size: 0.055, transparent: true, opacity: 0.72, depthWrite: false
    }));
    const pts = new T3.Points(geo, mat);
    pts.position.set(-5.2, 0.3, -9.48);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    pts.userData.sparkShaderMat = E.fx ? mat : null;
    return pts;
  }

  function drawLodgeSignTex(g, emoji, title, accentColor) {
    const w = g.canvas.width, h = g.canvas.height;
    const acc = U.hex(accentColor || 0x1f3356);
    g.clearRect(0, 0, w, h);
    // carved warm honey-walnut plank plaque face (never plain flat white)
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#663e22");
    bg.addColorStop(0.5, "#512f17");
    bg.addColorStop(1, "#3c200e");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // subtle horizontal timber plank grain & bevel shading
    g.fillStyle = "rgba(255, 224, 178, 0.05)";
    for (let y = 18; y < h; y += 26) g.fillRect(14, y, w - 28, 3);
    g.fillStyle = "rgba(22, 10, 3, 0.16)";
    for (let y = 32; y < h; y += 38) g.fillRect(14, y, w - 28, 2);
    // carved recessed walnut inner bevel + antique-gold brass molding trim
    g.strokeStyle = "#2b1508";
    g.lineWidth = 12;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.strokeStyle = "#d9a940";
    g.lineWidth = 5;
    g.strokeRect(18, 18, w - 36, h - 36);
    g.strokeStyle = "#8a5e18";
    g.lineWidth = 2;
    g.strokeRect(24, 24, w - 48, h - 48);
    // rich woven header ribbon pill behind emoji
    g.fillStyle = acc;
    g.beginPath();
    if (g.roundRect) g.roundRect(w * 0.5 - 64, 34, 128, 106, 28);
    else g.rect(w * 0.5 - 64, 34, 128, 106);
    g.fill();
    g.strokeStyle = "#e8c060";
    g.lineWidth = 4;
    g.stroke();
    // emoji icon
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (emoji) {
      g.font = "72px 'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif";
      g.fillStyle = "#fff8eb";
      g.fillText(emoji, w * 0.5, 90);
    }
    // crisp warm-ivory carved lettering with espresso bevel shadow
    g.font = '900 58px Sniglet, "Fredoka", "Trebuchet MS", sans-serif';
    g.lineJoin = "round";
    g.fillStyle = "rgba(18, 8, 2, 0.65)";
    g.fillText(title || "", w * 0.5 + 2, (emoji ? h * 0.74 : h * 0.52) + 4, w - 64);
    g.lineWidth = 9;
    g.strokeStyle = "#241206";
    g.strokeText(title || "", w * 0.5, emoji ? h * 0.74 : h * 0.52, w - 64);
    g.fillStyle = "#fff4dc";
    g.fillText(title || "", w * 0.5, emoji ? h * 0.74 : h * 0.52, w - 64);
  }

  function makeLodgeSign(emoji, title, color, w, h) {
    const sw = w || 2.2, sh = h || 1.32;
    const grp = new T3.Group();
    const frameGeo = E.merge([
      { g: box(sw + 0.24, sh + 0.24, 0.09), c: 0x4b2a16, c2: 0x764726, ao: 0.15, p: [0, 0, -0.03] },
      { g: box(sw + 0.34, 0.10, 0.14), c: 0x3a1f0f, c2: 0x62371c, p: [0, sh * 0.5 + 0.11, -0.01] },
      { g: box(sw + 0.34, 0.10, 0.14), c: 0x3a1f0f, c2: 0x62371c, p: [0, -sh * 0.5 - 0.11, -0.01] },
      { g: box(0.10, sh + 0.18, 0.12), c: 0x432412, c2: 0x6d3f20, p: [-sw * 0.5 - 0.09, 0, -0.01] },
      { g: box(0.10, sh + 0.18, 0.12), c: 0x432412, c2: 0x6d3f20, p: [sw * 0.5 + 0.09, 0, -0.01] },
      { g: box(sw + 0.12, 0.036, 0.05), c: 0xc9962c, c2: 0xffe07d, p: [0, sh * 0.5 + 0.04, 0.025] },
      { g: box(sw + 0.12, 0.036, 0.05), c: 0xc9962c, c2: 0xffe07d, p: [0, -sh * 0.5 - 0.04, 0.025] },
      { g: ball(0.042, 5, 4), c: 0xc9962c, c2: 0xffe07d, p: [-sw * 0.5 - 0.07, sh * 0.5 + 0.05, 0.03] },
      { g: ball(0.042, 5, 4), c: 0xc9962c, c2: 0xffe07d, p: [sw * 0.5 + 0.07, sh * 0.5 + 0.05, 0.03] },
      { g: ball(0.042, 5, 4), c: 0xc9962c, c2: 0xffe07d, p: [-sw * 0.5 - 0.07, -sh * 0.5 - 0.05, 0.03] },
      { g: ball(0.042, 5, 4), c: 0xc9962c, c2: 0xffe07d, p: [sw * 0.5 + 0.07, -sh * 0.5 - 0.05, 0.03] }
    ]);
    grp.add(new T3.Mesh(frameGeo, VM()));
    const tex = E.canvasTex(512, 320, (g) => drawLodgeSignTex(g, emoji, title, color));
    tex.minFilter = T3.LinearFilter; tex.generateMipmaps = false;
    const face = new T3.Mesh(
      new T3.PlaneGeometry(sw, sh),
      new T3.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.022;
    grp.add(face);
    grp.userData.redraw = () => {
      drawLodgeSignTex(tex.sdCanvas.getContext("2d"), emoji, title, color);
      tex.needsUpdate = true;
    };
    return grp;
  }

  /* ---------- Pet Variant Helpers ---------- */
  function getSavedPetVariant(species) {
    if (!species || species === "none") return undefined;
    if (SD.save && typeof SD.save.petVariantOf === "function") {
      try { return SD.save.petVariantOf(species); } catch (e) { return undefined; }
    }
    return undefined;
  }

  function applyPetVariant(pet, variant) {
    if (!pet || typeof pet.setVariant !== "function" || variant === undefined) return;
    if (pet.variant !== variant) {
      try { pet.setVariant(variant); } catch (e) { /* ignore if unsupported */ }
    }
  }

  const PARLOR_SEED_STEP = 2.399963229728653;
  const PARLOR_LIFE_CTX = {
    ownerX: 0,
    ownerZ: 0,
    ownerFacing: 0,
    ownerSpeed: 0,
    ownerMoving: false,
    petX: 0,
    petZ: 0,
    cameraX: 0,
    cameraY: 2.0,
    cameraZ: 0
  };
  const HEARTH_TARGETS = {
    fireLight: null,
    hearthHalo: null,
    flickerHalos: null
  };

  function isCalmMode() {
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isMotionSuppressed() {
    return !!(E.reduceMotion || isCalmMode());
  }

  function isKitRidesReady() {
    return !!(SD.Kit && SD.Kit.enabled && SD.KitLandmarks && typeof SD.KitLandmarks.buildRide === "function");
  }

  function applyParlorPoseFallback(pet, pose) {
    if (!pet || !pose || pet.species === "none") return;
    pet.lifePose = pose;
    if (typeof pet.applyLifePose === "function") {
      if (!pet.act) pet.applyLifePose(pose);
    } else if (pet.body && !pet.act) {
      const rm = isMotionSuppressed() ? 0.25 : 1;
      const bY = typeof pose.bounceY === "number" && Number.isFinite(pose.bounceY) ? pose.bounceY : 0;
      const bPitch = typeof pose.bodyPitch === "number" && Number.isFinite(pose.bodyPitch) ? pose.bodyPitch : 0;
      const hYaw = typeof pose.headYaw === "number" && Number.isFinite(pose.headYaw) ? pose.headYaw : 0;
      const hPitch = typeof pose.headPitch === "number" && Number.isFinite(pose.headPitch) ? pose.headPitch : 0;
      const tZ = typeof pose.tiltZ === "number" && Number.isFinite(pose.tiltZ) ? pose.tiltZ : 0;
      const sY = typeof pose.spinY === "number" && Number.isFinite(pose.spinY) ? pose.spinY : 0;
      const scX = typeof pose.scaleX === "number" && Number.isFinite(pose.scaleX) ? pose.scaleX : 1;
      const scY = typeof pose.scaleY === "number" && Number.isFinite(pose.scaleY) ? pose.scaleY : 1;
      pet.body.position.y += bY * rm;
      pet.body.rotation.x += (bPitch + hPitch * 0.35) * rm;
      pet.body.rotation.y += (sY + hYaw * 0.55) * rm;
      pet.body.rotation.z += tZ * rm;
      const sxMul = U.clamp(1 + (scX - 1) * rm, 0.75, 1.3);
      const syMul = U.clamp(1 + (scY - 1) * rm, 0.75, 1.3);
      pet.body.scale.x *= sxMul;
      pet.body.scale.y *= syMul;
      pet.body.scale.z *= sxMul;
      pet._lifeAppliedOnBody = true;
    }
    if (pet._kitWorld && SD.KitWorld && typeof SD.KitWorld.applyPetPose === "function") {
      SD.KitWorld.applyPetPose(pet, pose);
    }
  }

  function tickParlorPet(entry, dt, camPos) {
    if (!entry || !entry.pet) return;
    const pet = entry.pet;
    const life = entry.life || pet.life || null;
    if (pet._lifeCtx && camPos) {
      pet._lifeCtx.cameraX = camPos.x;
      pet._lifeCtx.cameraY = camPos.y;
      pet._lifeCtx.cameraZ = camPos.z;
    }
    const prevT = life && typeof life._t === "number" ? life._t : -1;
    pet.update(dt);
    // Fallback driver if pet.update did not advance the attached SD.PetLife controller directly.
    if (life && typeof life.update === "function" && life._t === prevT) {
      PARLOR_LIFE_CTX.ownerX = pet.root.position.x;
      PARLOR_LIFE_CTX.ownerZ = pet.root.position.z;
      PARLOR_LIFE_CTX.ownerFacing = pet.facing || 0;
      PARLOR_LIFE_CTX.ownerSpeed = 0;
      PARLOR_LIFE_CTX.ownerMoving = false;
      PARLOR_LIFE_CTX.petX = pet.root.position.x;
      PARLOR_LIFE_CTX.petZ = pet.root.position.z;
      if (camPos) {
        PARLOR_LIFE_CTX.cameraX = camPos.x;
        PARLOR_LIFE_CTX.cameraY = camPos.y;
        PARLOR_LIFE_CTX.cameraZ = camPos.z;
      }
      const pose = life.update(dt, PARLOR_LIFE_CTX);
      applyParlorPoseFallback(pet, pose);
    }
    // Keep grounded parlor pets seated cleanly on parlorBedsMesh & parlorPropsMesh (never sink into cushions).
    if (pet.root) pet.root.position.y = entry.slotY;
    if (!entry.flying && pet.body && pet.body.position.y < -0.025) {
      pet.body.position.y = -0.025;
    }
  }

  function syncPreviewPets(s) {
    if (!SD.Pets || !SD.Pets.Pet) return;
    const root = s.root;
    if (!s.previewPets.length) {
      const suppressed = isMotionSuppressed();
      PET_PARLOR_SPOTS.forEach((slot, idx) => {
        if (SD.Pets.get && !SD.Pets.get(slot.id)) return;
        try {
          const savedVar = getSavedPetVariant(slot.id);
          const wantVar = savedVar !== undefined ? savedVar : slot.defaultVariant;
          const pet = new SD.Pets.Pet(slot.id, {
            parent: root,
            shadow: slot.shadow !== false,
            allowChirp: false,
            variant: wantVar
          });
          pet.allowChirp = false;
          pet.place(slot.x, slot.z, slot.face);
          if (slot.y) pet.root.position.y = slot.y;
          applyPetVariant(pet, wantVar);
          // Wire each parlor pet to an independent SD.PetLife controller with a staggered golden-angle seed
          // so all 12 pets perform their 36 animal-matched random idle quirks asynchronously.
          const seed = (idx + 1) * PARLOR_SEED_STEP;
          let lifeCtrl = null;
          if (SD.PetLife && typeof SD.PetLife.create === "function") {
            lifeCtrl = SD.PetLife.create({ species: slot.id, seed: seed });
            pet.life = lifeCtrl;
            if (!suppressed) {
              PARLOR_LIFE_CTX.ownerX = slot.x;
              PARLOR_LIFE_CTX.ownerZ = slot.z;
              PARLOR_LIFE_CTX.ownerFacing = slot.face;
              PARLOR_LIFE_CTX.ownerSpeed = 0;
              PARLOR_LIFE_CTX.ownerMoving = false;
              PARLOR_LIFE_CTX.petX = slot.x;
              PARLOR_LIFE_CTX.petZ = slot.z;
              PARLOR_LIFE_CTX.cameraX = 14.2;
              PARLOR_LIFE_CTX.cameraY = 2.6;
              PARLOR_LIFE_CTX.cameraZ = 8.5;
              const warmSteps = (idx + 1) * 19;
              for (let w = 0; w < warmSteps; w++) {
                lifeCtrl.update(0.05, PARLOR_LIFE_CTX);
              }
            }
            pet.lifePose = lifeCtrl.getPose();
          }
          pet.root.userData.stationId = "pets";
          s.hitTargets.push(pet.root);
          s.previewPets.push(pet);
          s.parlorLife.push({
            pet: pet,
            life: lifeCtrl,
            species: slot.id,
            seed: seed,
            slotY: slot.y || 0,
            flying: slot.id === "owl" || slot.id === "cardinal"
          });
        } catch (err) {
          console.error(err);
        }
      });
      return;
    }
    for (let i = 0; i < s.previewPets.length; i++) {
      const pt = s.previewPets[i];
      const savedVar = getSavedPetVariant(pt.species);
      if (savedVar !== undefined) applyPetVariant(pt, savedVar);
    }
  }

  /* ---------- Module State & Lifecycle ---------- */
  let st = null;
  let origStep = null;

  function bakeLodgeWarmthAndAo(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position || !geo.attributes.color) return geo;
    const pos = geo.attributes.position, col = geo.attributes.color;
    const furnBases = [
      [-5.2, -9.45, 3.1], [-8.8, -6.2, 1.35], [-1.5, -5.9, 1.35],
      [-16.4, -8.8, 1.85], [-16.6, -2.8, 1.6], [-17.5, 1.2, 1.5],
      [4.1, -5.8, 2.4], [4.2, 6.8, 1.75], [12.6, -7.6, 2.5], [14.0, 5.42, 2.6]
    ];
    const n = pos.count;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // 1. Amplified radial warm orange-amber hearth light bounce outward from [-5.2, -7.2]
      const hx = x + 5.2, hz = z + 7.2, hy = Math.max(0, y - 0.85);
      const backFade = z < -10.05 ? U.clamp(1 - (-10.05 - z) * 2.5, 0, 1) : 1;
      const hd = Math.hypot(hx, hz * 0.88, hy * 0.54);
      const hf = Math.max(0, 1 - hd / 11.8);
      const hearth = hf * hf * (3 - 2 * hf) * backFade;

      // Subtle cool starry-blue twilight bounce near the 3 panoramic windows (away from hearth)
      let winCool = 0;
      if (z > -11.3 && z < -4.2) {
        const dzw = Math.max(0, z + 10.8);
        const dwin = Math.min(Math.abs(x + 12.6), Math.abs(x - 2.2), Math.abs(x - 14.2));
        winCool = Math.max(0, 1 - dwin / 3.4) * Math.max(0, 1 - dzw / 6.2) * (1 - hearth * 0.85);
      }

      // Subtle overhead Main Hall chandelier warmth on high trusses/rafters
      const cd = Math.hypot(x + 5.2, (y - 6.3) * 1.15, z - 1.2);
      const cf = Math.max(0, 1 - cd / 9.2);
      const chand = cf * cf * (3 - 2 * cf) * U.clamp((y - 3.8) * 0.4, 0, 1);

      // 2. Wall-corner, baseboard, under-beam & furniture-base ambient occlusion
      let dWallX = Math.min(Math.max(0, x - WALLS.leftX), Math.max(0, WALLS.rightX - x));
      if (Math.abs(z) > 3.5) dWallX = Math.min(dWallX, Math.abs(x - WALLS.partX));
      const dWallZ = Math.min(Math.max(0, z - WALLS.backZ), Math.max(0, WALLS.frontZ - z));
      const cornerCrease = (1 - U.clamp(dWallX / 1.35, 0, 1)) * (1 - U.clamp(dWallZ / 1.35, 0, 1));
      const wallNear = Math.max(1 - U.clamp(dWallX / 0.95, 0, 1), 1 - U.clamp(dWallZ / 0.95, 0, 1));
      const baseCrease = wallNear * (1 - U.clamp(Math.max(0, y) / 0.72, 0, 1));
      const roofT = U.clamp((y - 6.2) / 3.8, 0, 1);
      const eaveNear = Math.max(0, 1 - dWallX / 2.2) * 0.55 + (1 - U.clamp(Math.abs(y - 7.3) / 1.2, 0, 1)) * 0.35;
      const beamAo = roofT * eaveNear;

      let furnAo = 0;
      if (y < 0.08 && y > -0.05) {
        for (let k = 0; k < furnBases.length; k++) {
          const fb = furnBases[k];
          const fd = Math.hypot(x - fb[0], z - fb[1]) / fb[2];
          if (fd < 1.0) {
            const w = (1 - fd) * (1 - fd);
            if (w > furnAo) furnAo = w;
          }
        }
      }
      const aoAmt = U.clamp(cornerCrease * 0.21 + baseCrease * 0.15 + beamAo * 0.15 + furnAo * 0.15, 0, 0.30);
      const aoR = 1 - aoAmt;
      const aoG = aoR * (1 - aoAmt * 0.08);
      const aoB = aoR * (1 - aoAmt * 0.18);

      col.setXYZ(
        i,
        U.clamp(col.getX(i) * aoR * (1 + hearth * 0.38 + chand * 0.15 - winCool * 0.08), 0.02, 1.0),
        U.clamp(col.getY(i) * aoG * (1 + hearth * 0.18 + chand * 0.09 + winCool * 0.02), 0.02, 1.0),
        U.clamp(col.getZ(i) * aoB * (1 - hearth * 0.12 + chand * 0.02 + winCool * 0.16), 0.02, 1.0)
      );
    }
    col.needsUpdate = true;
    return geo;
  }

  function buildHaloGeo(list) {
    const q = new T3.PlaneGeometry(1, 1);
    q.userData = { shared: true };
    const parts = [];
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      const sx = h.s * (h.sx || 1), sy = h.s * (h.sy || 1);
      parts.push({ g: q, c: h.c, p: [h.x, h.y, h.z], s: [sx, sy, 1] });
      if (h.cross) {
        parts.push({ g: q, c: h.c, p: [h.x, h.y, h.z], r: [0, Math.PI * 0.5, 0], s: [sx, sy, 1] });
      }
    }
    const geo = E.merge(parts);
    q.dispose();
    return geo;
  }

  function carveIntervals(x0, x1, holes) {
    let spans = [[x0, x1]];
    for (let h = 0; h < holes.length; h++) {
      const hx0 = holes[h][0], hx1 = holes[h][1], next = [];
      for (let i = 0; i < spans.length; i++) {
        const ax = spans[i][0], bx = spans[i][1];
        if (hx1 <= ax || hx0 >= bx) { next.push([ax, bx]); continue; }
        if (hx0 > ax) next.push([ax, hx0]);
        if (hx1 < bx) next.push([hx1, bx]);
      }
      spans = next;
    }
    return spans;
  }

  /** Cutaway South Front Wall & Exterior Winter Porch (shown in 1st Person / Close 3rd Person, hidden in Far 3rd Person). */
  function buildFrontWall(s) {
    const fw = new T3.Group();
    fw.name = "lodgeFrontWall";
    const FW = [], FWS = [], FWE = [], FWL = [], FWB = [];
    const H = WALLS.hMain, HP = WALLS.hParlor, RH = 3.6, RHP = 2.6, fz = WALLS.frontZ;
    const logLo = [0x6e4021, 0x7d4926, 0x62371b];
    const logHi = [0x945931, 0xa8683a, 0x86502c];
    const addFWLogX = (x0, x1, y, idx) => {
      const len = x1 - x0;
      if (len < 0.15) return;
      FW.push({ g: cyl(0.275, 0.275, len, 7), c: logLo[idx % 3], c2: logHi[idx % 3], p: [(x0 + x1) * 0.5, y, fz], r: [0, 0, Math.PI / 2] });
    };
    const chinkFW = (x0, x1, y0, y1) => {
      FW.push({ g: box(x1 - x0, y1 - y0, 0.18), c: 0x3b2112, p: [(x0 + x1) * 0.5, (y0 + y1) * 0.5, fz] });
    };

    // Stone wainscot upper band (y = 0.36..0.82) matching back/side stone height
    [[-19.0, -7.05], [-3.35, WALLS.partX], [WALLS.partX, WALLS.rightX]].forEach(([x0, x1]) => {
      FWS.push({ g: box(x1 - x0, 0.46, 0.52), c: 0x566073, c2: 0x8792a6, ao: 0.35, p: [(x0 + x1) * 0.5, 0.59, fz] });
    });

    // Full-height column & partition end-post extensions
    [-9.6, -0.8].forEach((cx0) => {
      FW.push(
        { g: box(0.52, H - 2.95, 0.52), c: 0x522e18, c2: 0x84522f, ao: 0.2, p: [cx0, 2.95 + (H - 2.95) * 0.5, 10.65] },
        { g: box(0.74, 0.2, 0.74), c: 0x4b2a16, c2: 0x784826, p: [cx0, H - 0.1, 10.65] }
      );
    });
    FW.push({ g: box(0.60, HP - 2.24, 0.56), c: 0x4b2a16, c2: 0x764726, ao: 0.25, p: [WALLS.partX, 2.24 + (HP - 2.24) * 0.5, fz - 0.02] });

    // Chinking cores around Main Hall openings (West win, doorway, transom, East win) & Pet Parlor South win
    chinkFW(WALLS.leftX, -16.0, 0.78, H);
    chinkFW(-11.2, -7.05, 0.78, H);
    chinkFW(-3.35, 0.8, 0.78, H);
    chinkFW(5.6, WALLS.partX, 0.78, H);
    chinkFW(-16.0, -11.2, 0.78, 1.8);
    chinkFW(-16.0, -11.2, 5.4, H);
    chinkFW(0.8, 5.6, 0.78, 1.8);
    chinkFW(0.8, 5.6, 5.4, H);
    chinkFW(-7.05, -3.35, 2.95, 4.65);
    chinkFW(-7.05, -3.35, 6.25, H);
    chinkFW(-7.05, -7.0, 4.65, 6.25);
    chinkFW(-3.4, -3.35, 4.65, 6.25);
    chinkFW(WALLS.partX, 11.85, 0.78, HP);
    chinkFW(16.65, WALLS.rightX, 0.78, HP);
    chinkFW(11.85, 16.65, 0.78, 1.8);
    chinkFW(11.85, 16.65, 5.4, HP);

    // Horizontal log courses cleanly carved around doorway, transom & panoramic windows
    for (let i = 0; i < 14; i++) {
      const y = 1.04 + i * 0.48;
      if (y > H - 0.1) break;
      const holesMain = [];
      if (y < 2.95) holesMain.push([-7.05, -3.35]);
      if (y >= 1.8 && y <= 5.4) holesMain.push([-16.0, -11.2], [0.8, 5.6]);
      if (y >= 4.65 && y <= 6.25) holesMain.push([-7.0, -3.4]);
      carveIntervals(WALLS.leftX, WALLS.partX, holesMain).forEach(([ax, bx], k) => addFWLogX(ax, bx, y, i + k));
      if (y <= HP - 0.05) {
        const holesParlor = y >= 1.8 && y <= 5.4 ? [[11.85, 16.65]] : [];
        carveIntervals(WALLS.partX, WALLS.rightX, holesParlor).forEach(([ax, bx], k) => addFWLogX(ax, bx, y, i + 1 + k));
      }
    }

    // Front alpine gable triangles & tie-beams sealing both roofs at z = frontZ
    const gMain = new T3.Shape();
    gMain.moveTo(-13.8, 0); gMain.lineTo(13.8, 0); gMain.lineTo(0, RH); gMain.closePath();
    FW.push(
      { g: new T3.ExtrudeGeometry(gMain, { depth: 0.36, bevelEnabled: false }), c: 0x6f4122, c2: 0x9b6236, p: [-5.2, H - 0.1, fz - 0.18] },
      { g: box(27.6, 0.36, 0.46), c: 0x4b2a16, c2: 0x764726, p: [-5.2, H - 0.05, fz - 0.14] }
    );
    const gParlor = new T3.Shape();
    gParlor.moveTo(-6.5, 0); gParlor.lineTo(6.5, 0); gParlor.lineTo(0, RHP); gParlor.closePath();
    FW.push(
      { g: new T3.ExtrudeGeometry(gParlor, { depth: 0.34, bevelEnabled: false }), c: 0x6f4122, c2: 0x9b6236, p: [14.25, HP - 0.1, fz - 0.16] },
      { g: box(13.0, 0.32, 0.44), c: 0x4b2a16, c2: 0x764726, p: [14.25, HP - 0.05, fz - 0.14] }
    );

    // Panoramic front windows + over-door transom frames, mullions & exterior (+Z) snowy sills
    const winSpecs = [
      [-13.6, 3.6, 4.8, 3.6, true],
      [3.2, 3.6, 4.8, 3.6, true],
      [14.25, 3.6, 4.8, 3.6, true],
      [-5.2, 5.45, 3.6, 1.6, false]
    ];
    winSpecs.forEach(([wx, wy, ww, wh, isPan]) => {
      FW.push(
        { g: box(ww + 0.38, 0.24, 0.58), c: 0x4b2a16, c2: 0x784826, p: [wx, wy - wh * 0.5 - 0.06, fz - 0.08] },
        { g: box(ww + 0.3, 0.2, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx, wy + wh * 0.5 + 0.05, fz - 0.05] },
        { g: box(0.24, wh + 0.22, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx - ww * 0.5 - 0.06, wy, fz - 0.05] },
        { g: box(0.24, wh + 0.22, 0.48), c: 0x4b2a16, c2: 0x784826, p: [wx + ww * 0.5 + 0.06, wy, fz - 0.05] }
      );
      if (isPan) {
        FW.push(
          { g: box(0.12, wh, 0.24), c: 0x5b341b, c2: 0x875430, p: [wx, wy, fz - 0.04] },
          { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx - ww * 0.25, wy, fz - 0.04] },
          { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx + ww * 0.25, wy, fz - 0.04] },
          { g: box(ww, 0.12, 0.24), c: 0x5b341b, c2: 0x875430, p: [wx, wy + 0.55, fz - 0.04] }
        );
      } else {
        FW.push(
          { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx - ww * 0.18, wy, fz - 0.04] },
          { g: box(0.1, wh, 0.22), c: 0x5b341b, c2: 0x875430, p: [wx + ww * 0.18, wy, fz - 0.04] }
        );
      }
      FWE.push({ g: ball(0.45, 7, 4), c: 0xc2d8f2, c2: 0xf7fbff, p: [wx, wy - wh * 0.5 + 0.02, fz + 0.42], s: [ww + 0.15, 0.24, 0.45] });
    });

    // Grand doorway timber lintel & knee braces
    FW.push(
      { g: box(4.2, 0.28, 0.56), c: 0x4b2a16, c2: 0x784826, ao: 0.2, p: [-5.2, 2.96, fz - 0.04] },
      { g: box(0.24, 1.05, 0.24), c: 0x5c361d, c2: 0x875430, p: [-5.2 - 1.45, 2.62, fz - 0.04], r: [0, 0, -0.75] },
      { g: box(0.24, 1.05, 0.24), c: 0x5c361d, c2: 0x875430, p: [-5.2 + 1.45, 2.62, fz - 0.04], r: [0, 0, 0.75] }
    );

    // Warm interior wall sconces flanking doorway piers
    [-8.3, -2.1].forEach((sx) => {
      FW.push(
        { g: box(0.18, 0.42, 0.08), c: 0x2c3447, p: [sx, 3.22, fz - 0.22] },
        { g: box(0.08, 0.08, 0.24), c: 0x2c3447, p: [sx, 3.06, fz - 0.34] },
        { g: cone(0.17, 0.14, 6), c: 0x2c3447, p: [sx, 3.36, fz - 0.42] }
      );
      FWL.push({ g: cyl(0.11, 0.09, 0.22, 6), c: 0xffc666, c2: 0xfff3c8, p: [sx, 3.20, fz - 0.42] });
      FWB.push({ x: sx, y: 3.20, z: fz - 0.42, s: 0.76, c: 0xffc666, cross: false });
    });

    // Festive alpine evergreen wreath + crimson bow + warm berries high in Main Hall gable (bow/berries on -Z interior face)
    FW.push(
      { g: torus(0.58, 0.14, 7, 16), c: 0x164a32, c2: 0x2a7652, p: [-5.2, 8.35, fz - 0.26] },
      { g: box(0.22, 0.18, 0.12), c: 0xc92e3b, c2: 0xf25260, p: [-5.2, 8.93, fz - 0.42] },
      { g: box(0.32, 0.12, 0.08), c: 0xc92e3b, c2: 0xf25260, p: [-5.40, 8.98, fz - 0.43], r: [0, 0, -0.35] },
      { g: box(0.32, 0.12, 0.08), c: 0xc92e3b, c2: 0xf25260, p: [-5.00, 8.98, fz - 0.43], r: [0, 0, 0.35] },
      { g: box(0.12, 0.36, 0.06), c: 0xa6222d, c2: 0xd93a48, p: [-5.30, 8.70, fz - 0.42], r: [0, 0, -0.18] },
      { g: box(0.12, 0.36, 0.06), c: 0xa6222d, c2: 0xd93a48, p: [-5.10, 8.70, fz - 0.42], r: [0, 0, 0.18] }
    );
    for (let bi = 0; bi < 8; bi++) {
      const ba = bi * (TAU / 8) + 0.38;
      FWL.push({ g: ball(0.055, 5, 4), c: 0xffd275, c2: 0xfff5d4, p: [-5.2 + Math.cos(ba) * 0.56, 8.35 + Math.sin(ba) * 0.56, fz - 0.40] });
    }

    // South exterior winter porch deck, step, rails, twilight snow hills & evergreen pines (visible out the doors & front windows)
    FW.push(
      { g: box(9.0, 0.16, 3.6), c: 0x62391f, c2: 0x8f5933, p: [-5.2, -0.06, 13.0] },
      { g: box(4.6, 0.12, 0.72), c: 0x573119, c2: 0x824e2b, p: [-5.2, -0.18, 15.05] },
      { g: box(0.28, 3.2, 0.28), c: 0x4b2a16, c2: 0x764726, p: [-9.2, 1.54, 14.45] },
      { g: box(0.28, 3.2, 0.28), c: 0x4b2a16, c2: 0x764726, p: [-1.2, 1.54, 14.45] },
      { g: box(0.24, 1.15, 0.24), c: 0x4b2a16, c2: 0x764726, p: [-7.25, 0.54, 14.45] },
      { g: box(0.24, 1.15, 0.24), c: 0x4b2a16, c2: 0x764726, p: [-3.15, 0.54, 14.45] },
      { g: box(2.15, 0.12, 0.16), c: 0x5f381e, c2: 0x8d5832, p: [-8.22, 0.96, 14.45] },
      { g: box(2.15, 0.12, 0.16), c: 0x5f381e, c2: 0x8d5832, p: [-2.18, 0.96, 14.45] }
    );
    FWE.push(
      { g: box(46.0, 0.22, 18.0), c: 0x5c79a8, c2: 0x99b8e2, p: [0, -0.34, 21.5] },
      { g: dome(30, 18, 5), c: 0x3e5684, c2: 0x7c9bc9, p: [0, -1.8, 42.0], s: [1.6, 0.25, 0.65] },
      { g: dome(16, 12, 4), c: 0x3e5684, c2: 0x7c9bc9, p: [-14.0, -0.6, 28.0], s: [1.2, 0.24, 0.55] },
      { g: dome(16, 12, 4), c: 0x3e5684, c2: 0x7c9bc9, p: [11.5, -0.6, 27.5], s: [1.2, 0.24, 0.55] }
    );
    [
      [-15.8, 16.8, 1.25], [-12.4, 18.4, 1.4], [-8.8, 16.8, 1.15],
      [-6.4, 18.4, 1.15], [-3.6, 18.0, 1.20],
      [-1.6, 17.0, 1.3], [2.4, 18.6, 1.45], [5.8, 16.4, 1.15],
      [11.6, 16.8, 1.25], [15.2, 18.2, 1.4], [18.0, 16.4, 1.2]
    ].forEach(([x, z, sc], i) => {
      FWE.push({ g: cyl(0.24 * sc, 0.34 * sc, 1.4 * sc, 6), c: 0x2d1c14, c2: 0x4b2f21, p: [x, 0.6 * sc - 0.32, z] });
      [[1.55, 1.75, 1.4], [1.2, 1.45, 2.35], [0.82, 1.25, 3.25]].forEach(([r, h, y], ti) => {
        FWE.push(
          { g: cone(r * sc, h * sc, 7), c: 0x0d2622, c2: 0x214842, p: [x, y * sc - 0.32, z], r: [0, i * 0.5 + ti * 0.6, 0] },
          { g: cone(r * 0.68 * sc, h * 0.55 * sc, 7), c: 0x3e5684, c2: 0x7c9bc9, p: [x, (y + h * 0.26) * sc - 0.32, z], r: [0, i * 0.5 + ti * 0.6, 0] }
        );
      });
    });
    [
      [-14.2, 3.35, 23.4, 0.13], [-13.4, 3.45, 23.8, 0.11], [-11.4, 3.38, 23.2, 0.14],
      [-5.2, 2.25, 24.5, 0.13], [-4.5, 2.35, 24.8, 0.11],
      [1.8, 3.32, 23.8, 0.13], [3.5, 3.44, 24.0, 0.14], [4.6, 3.24, 23.2, 0.11],
      [12.8, 3.35, 23.2, 0.13], [14.6, 3.44, 23.6, 0.13], [16.0, 3.20, 22.8, 0.10]
    ].forEach(([vx, vy, vz, vr]) => {
      FWL.push({ g: ball(vr, 5, 4), c: 0xffb84d, c2: 0xfff0b0, p: [vx, vy, vz] });
    });

    fw.add(E.mesh(bakeLodgeWarmthAndAo(E.merge(FW)), VM()));
    if (FWS.length) fw.add(E.mesh(bakeLodgeWarmthAndAo(E.merge(FWS)), VM_STONE()));
    if (FWE.length) fw.add(E.mesh(E.merge(FWE), VM_SNOW()));
    if (FWL.length) fw.add(E.mesh(E.merge(FWL), GLOW_MAT()));
    if (FWB.length) {
      const fwbMat = new T3.MeshBasicMaterial({
        map: getWarmHaloTex(), vertexColors: true, transparent: true, opacity: 0.42,
        blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide
      });
      const fwbMesh = new T3.Mesh(buildHaloGeo(FWB), fwbMat);
      fwbMesh.renderOrder = 3;
      fw.add(fwbMesh);
    }

    // Frost-trimmed glass panes across front windows + over-door transom (facing inward -Z)
    const fwWinGeo = E.merge([
      { g: new T3.PlaneGeometry(4.72, 3.52), p: [-13.6, 3.6, fz - 0.06], r: [0, Math.PI, 0] },
      { g: new T3.PlaneGeometry(4.72, 3.52), p: [3.2, 3.6, fz - 0.06], r: [0, Math.PI, 0] },
      { g: new T3.PlaneGeometry(4.72, 3.52), p: [14.25, 3.6, fz - 0.06], r: [0, Math.PI, 0] },
      { g: new T3.PlaneGeometry(3.52, 1.52), p: [-5.2, 5.45, fz - 0.06], r: [0, Math.PI, 0] }
    ]);
    const fwWinMat = getMat("lodge.winMat", () => new T3.MeshBasicMaterial({
      map: getFrostTex(), transparent: true, opacity: 0.9, depthWrite: false
    }));
    const fwWinMesh = new T3.Mesh(fwWinGeo, fwWinMat);
    fwWinMesh.renderOrder = 2;
    fw.add(fwWinMesh);

    // Carved "Outside" sign mounted cleanly above doorway lintel
    const doorSign = makeLodgeSign("\uD83D\uDEAA", "Outside", 0x2b4a78, 2.3, 1.05);
    doorSign.position.set(-5.2, 3.78, fz - 0.34);
    doorSign.rotation.y = Math.PI;
    doorSign.userData.stationId = "exit";
    fw.add(doorSign);
    s.hitTargets.push(doorSign);
    s.signs.push(doorSign);

    return fw;
  }

  function syncFrontWall(s, panelOpen) {
    if (!s || !s.frontWall) return;
    const camZ = E.camera ? E.camera.position.z : camP[2];
    const showFront = !panelOpen && camZ < WALLS.frontZ - 0.35;
    s.frontWall.visible = showFront;
    if (s.exitFloorSign) s.exitFloorSign.visible = !showFront;
  }

  function buildScene(s) {
    const root = s.root;
    const P = [], PS = [], PF = [], PB = [], PP = [], L = [], PE = [], HB = [], HF = [];

    appendFloorAndRugs(P, PF);
    appendWallsAndCeiling(P, L, PS, HB);
    appendFireplace(P, L, PS, HF);
    appendFiresideLoungeAndTree(P, L, PF);
    appendMainHallStations(P, L, PF);
    appendPetParlorFurnishings(P, L, PB, PP, PS);
    appendExteriorBackdrop(PE, L);

    // 1. Static room & timber furniture (1 draw call, { wood: true }, vertex-baked hearth warmth & AO)
    root.add(E.mesh(bakeLodgeWarmthAndAo(E.merge(P)), VM()));

    // 1a. River-stone hearth, masonry, plinths & baseboards (1 draw call, { stone: true }, vertex-baked warmth & AO)
    if (PS.length) {
      root.add(E.mesh(bakeLodgeWarmthAndAo(E.merge(PS)), VM_STONE()));
    }

    // 1b. Main Hall woven alpine rugs, fireside upholstery, knit poufs & apparel (1 draw call, { fabric: true })
    if (PF.length) {
      root.add(E.mesh(bakeLodgeWarmthAndAo(E.merge(PF)), VM_FABRIC()));
    }

    // 1c. Pet Parlor plush bolster beds, tartan mat & oval rug (1 draw call, { fabric: true }, hideable in Boutique)
    if (PB.length) {
      s.parlorBedsMesh = E.mesh(bakeLodgeWarmthAndAo(E.merge(PB)), VM_FABRIC());
      root.add(s.parlorBedsMesh);
    }

    // 1d. Pet Parlor food/water bowls & loose toys (1 draw call, hideable in Boutique)
    if (PP.length) {
      s.parlorPropsMesh = E.mesh(E.merge(PP), VM());
      root.add(s.parlorPropsMesh);
    }

    // 2. Exterior snow pines & snowbank (1 draw call)
    root.add(E.mesh(E.merge(PE), VM_SNOW()));

    // 3. Merged warm glowing bulbs, lanterns, candlesticks & embers (1 draw call)
    root.add(E.mesh(E.merge(L), GLOW_MAT()));

    // Cool starry twilight-blue panoramic window fill/rim light (0 extra draw calls)
    const winRim = new T3.DirectionalLight(0x7eb8ff, 0.62);
    winRim.position.set(-4.0, 5.2, -13.0);
    root.add(winRim);

    // Stronger cool starry twilight-blue diagonal moonlit floor washes from all 3 panoramic windows (1 draw call)
    const moonWashGeo = E.merge([
      { g: new T3.PlaneGeometry(5.6, 6.4), p: [-11.8, 0.023, -7.6], r: [-Math.PI / 2, 0, -0.22] },
      { g: new T3.PlaneGeometry(5.6, 6.2), p: [3.0, 0.023, -7.7], r: [-Math.PI / 2, 0, -0.22] },
      { g: new T3.PlaneGeometry(4.8, 5.2), p: [14.9, 0.023, -8.3], r: [-Math.PI / 2, 0, -0.22] }
    ]);
    const moonWashMat = getMat("lodge.moonWashMatV2", () => new T3.MeshBasicMaterial({
      map: getMoonWashTex(), color: 0x8cc2ff, transparent: true, opacity: 0.66, depthWrite: false
    }));
    const moonWashMesh = new T3.Mesh(moonWashGeo, moonWashMat);
    moonWashMesh.renderOrder = 2;
    root.add(moonWashMesh);

    // Warm flickering fireplace & chandelier point lights for cozy hearth warmth
    const fireLight = new T3.PointLight(0xff8a36, 3.1, 19.5, 1.45);
    fireLight.position.set(-5.2, 1.35, -8.8);
    root.add(fireLight);
    s.fireLight = fireLight;

    const chandLight = new T3.PointLight(0xffcf7a, 1.45, 22, 1.4);
    chandLight.position.set(-5.2, 6.12, 1.2);
    root.add(chandLight);

    // Subtle warm Boutique key/fill light (active only while Boutique/cameraLocked frames the player)
    const boutiqueKeyLight = new T3.PointLight(0xffe4c2, 0, 14, 1.35);
    boutiqueKeyLight.position.set(-5.2, 3.0, 3.0);
    root.add(boutiqueKeyLight);
    s.boutiqueKeyLight = boutiqueKeyLight;

    // Grounded soft contact AO shadow pads under furniture, tree, plinth & pet beds (1 draw call)
    root.add(buildAoPads());

    // 4. Translucent frost-trimmed panoramic window glass across all 3 windows (1 draw call)
    const winGeo = E.merge([
      { g: new T3.PlaneGeometry(5.32, 3.92), p: [-12.6, 3.6, WALLS.backZ + 0.06] },
      { g: new T3.PlaneGeometry(5.32, 3.92), p: [2.2, 3.6, WALLS.backZ + 0.06] },
      { g: new T3.PlaneGeometry(4.72, 3.52), p: [14.2, 3.6, WALLS.backZ + 0.06] }
    ]);
    const winMat = getMat("lodge.winMat", () => new T3.MeshBasicMaterial({
      map: getFrostTex(), transparent: true, opacity: 0.9, depthWrite: false
    }));
    const winMesh = new T3.Mesh(winGeo, winMat);
    winMesh.renderOrder = 2;
    root.add(winMesh);

    // 5. Framed winter landscape paintings: Main Hall (1 draw call) + distinct Pet Parlor painting (1 draw call)
    const paintGeo = E.merge([
      { g: new T3.PlaneGeometry(2.14, 1.5), p: [-18.61, 3.55, 1.2], r: [0, Math.PI / 2, 0] },
      { g: new T3.PlaneGeometry(2.14, 1.5), p: [7.63, 3.65, -7.2], r: [0, -Math.PI / 2, 0] }
    ]);
    const paintMat = getMat("lodge.paintMat", () => new T3.MeshBasicMaterial({ map: getPaintingTex() }));
    root.add(new T3.Mesh(paintGeo, paintMat));

    const parlorPaintMat = getMat("lodge.parlorPaintMat", () => new T3.MeshBasicMaterial({ map: getParlorPaintingTex() }));
    const parlorPaint = new T3.Mesh(new T3.PlaneGeometry(2.14, 1.5), parlorPaintMat);
    parlorPaint.position.set(20.11, 3.55, 0.6);
    parlorPaint.rotation.y = -Math.PI / 2;
    root.add(parlorPaint);

    // 7. Carved "Pet Parlor" archway sign facing Main Hall (1 draw call)
    const archMat = getMat("lodge.archSignMat", () => new T3.MeshBasicMaterial({ map: getArchSignTex() }));
    const archSign = new T3.Mesh(new T3.PlaneGeometry(2.96, 0.92), archMat);
    archSign.position.set(WALLS.partX - 0.11, 4.78, 0.2);
    archSign.rotation.y = -Math.PI / 2;
    archSign.userData.stationId = "pets";
    root.add(archSign);
    s.hitTargets.push(archSign);

    // 8. Shimmering Emote Mirror & Boutique Dressing Mirror glass (2 draw calls)
    const mirMat = getMat("lodge.mirMat", () => new T3.MeshBasicMaterial({ map: getMirrorTex() }));
    const mirMesh = new T3.Mesh(new T3.PlaneGeometry(1.16, 2.16), mirMat);
    mirMesh.position.set(-16.38, 1.48, 5.76);
    mirMesh.rotation.y = 0.85;
    mirMesh.position.x += Math.sin(0.85) * 0.092;
    mirMesh.position.z += Math.cos(0.85) * 0.092;
    mirMesh.userData.stationId = "emotes";
    root.add(mirMesh);
    s.hitTargets.push(mirMesh);

    const bMirMesh = new T3.Mesh(new T3.PlaneGeometry(0.82, 1.84), mirMat);
    bMirMesh.position.set(-16.15 + Math.sin(0.65) * 0.06, 1.22, -4.25 + Math.cos(0.65) * 0.06);
    bMirMesh.rotation.y = 0.65;
    bMirMesh.userData.stationId = "suits";
    root.add(bMirMesh);
    s.hitTargets.push(bMirMesh);

    // 9. Ride Showroom Display (Pilot /: Candy-Red Snowmobile; ?kit=1: Sculpted Pixar Rides via SD.KitLandmarks.buildRide)
    (function () {
      const ridesGroup = new T3.Group();
      ridesGroup.name = "lodgeRideDisplays";
      ridesGroup.userData.stationId = "rides";

      const addLegacySnowmobile = () => {
        if (!SD.Rides || typeof SD.Rides.build !== "function") return false;
        try {
          const mob = SD.Rides.build("snowmobile", { paint: "gold" });
          if (mob && Array.isArray(mob.root)) {
            const mobGroup = new T3.Group();
            mobGroup.position.set(3.90, 0.225, -5.36);
            mobGroup.rotation.y = -1.04;
            mobGroup.scale.setScalar(0.84);
            mob.root.forEach((m) => {
              if (m && m.userData && m.userData.kitRide) s.kitRideDisplays.push(m);
              mobGroup.add(m);
            });
            mobGroup.userData.stationId = "rides";
            ridesGroup.add(mobGroup);
            return true;
          }
        } catch (e) {
          console.error(e);
        }
        return false;
      };

      const addKitRide = (kind, opts, pos, rot, sc, order) => {
        try {
          const built = SD.KitLandmarks.buildRide(kind, opts);
          if (!built || !Array.isArray(built.root) || !built.root.length) return false;
          const wrap = new T3.Group();
          wrap.name = "lodgeKitRide_" + kind;
          wrap.position.set(pos[0], pos[1], pos[2]);
          if (order) wrap.rotation.order = order;
          wrap.rotation.set(rot[0], rot[1], rot[2]);
          wrap.scale.setScalar(sc);
          built.root.forEach((m) => {
            if (m && m.userData && m.userData.kitRide) s.kitRideDisplays.push(m);
            wrap.add(m);
          });
          wrap.userData.stationId = "rides";
          ridesGroup.add(wrap);
          return true;
        } catch (e) {
          console.error(e);
          return false;
        }
      };

      if (isKitRidesReady()) {
        // Platform local space aligned with appendMainHallStations ([4.1, 0, -5.8], ry = -0.45)
        const px = 4.1, pz = -5.8, pry = -0.45, pc = Math.cos(pry), psn = Math.sin(pry);
        const rpt = (lx, y, lz) => [px + lx * pc + lz * psn, y, pz - lx * psn + lz * pc];

        // Hero sculpted Pixar snowmobile (fallback-safe to legacy snowmobile if asset unavailable)
        if (!addKitRide("snowmobile", { paint: "gold" }, rpt(-0.56, 0.225, 0.36), [0, -0.98, 0], 0.80)) {
          addLegacySnowmobile();
        }
        // Sculpted Pixar wooden winter sled on right side of showroom deck
        addKitRide("sled", {}, rpt(1.24, 0.225, 0.44), [0, -0.70, 0], 0.72);
        // Sculpted Pixar skis & snowboard mounted upright against the timber showroom rack
        addKitRide("skis", {}, rpt(-0.92, 1.34, -0.84), [-Math.PI / 2 + 0.12, pry + Math.PI, 0.06], 0.86, "YXZ");
        addKitRide("snowboard", {}, rpt(0.26, 1.44, -0.84), [-Math.PI / 2 + 0.12, pry + Math.PI, -0.08], 0.82, "YXZ");
      } else {
        addLegacySnowmobile();
      }

      if (ridesGroup.children.length) {
        root.add(ridesGroup);
        s.hitTargets.push(ridesGroup);
        s.displaySnowmobile = ridesGroup;
      }
    })();

    // 10. Animated fireplace flames, rising sparks, additive orange-amber hearth light pool & chandelier bloom aura
    s.flames = buildFireplaceFlames();
    root.add(s.flames);
    s.sparks = buildFireplaceSparks();
    root.add(s.sparks);
    const hearthMat = new T3.MeshBasicMaterial({
      map: getHearthGlowTex(), color: 0xff9238, transparent: true, opacity: 0.36,
      blending: T3.AdditiveBlending, depthWrite: false
    });
    const hearthHalo = new T3.Mesh(new T3.PlaneGeometry(8.2, 5.8), hearthMat);
    hearthHalo.rotation.x = -Math.PI / 2;
    hearthHalo.position.set(-5.2, 0.03, -6.9);
    hearthHalo.renderOrder = 3;
    root.add(hearthHalo);
    s.hearthHalo = hearthHalo;

    const shopRideShadowMat = new T3.MeshBasicMaterial({
      map: getRideShadowTex(), color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false
    });
    const shopRideShadow = new T3.Mesh(new T3.PlaneGeometry(1.38, 2.48), shopRideShadowMat);
    shopRideShadow.rotation.order = "YXZ";
    shopRideShadow.rotation.set(-Math.PI / 2, 0, 0);
    shopRideShadow.position.set(0, 0.018, 0);
    shopRideShadow.renderOrder = 2;
    shopRideShadow.visible = false;
    root.add(shopRideShadow);
    s.shopRideShadow = shopRideShadow;

    const chandHalo = new T3.Mesh(new T3.PlaneGeometry(5.6, 5.6), HALO_MAT());
    chandHalo.position.set(-5.2, 6.65, 1.2);
    chandHalo.renderOrder = 3;
    root.add(chandHalo);
    s.chandHalo = chandHalo;

    // Batched cozy additive glow sprites on chandelier bulbs, wall sconces, lanterns, mantel candles & hearth embers (2 draw calls)
    if (HB.length) {
      const bulbMat = new T3.MeshBasicMaterial({
        map: getWarmHaloTex(), vertexColors: true, transparent: true, opacity: 0.42,
        blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide
      });
      const bulbHalos = new T3.Mesh(buildHaloGeo(HB), bulbMat);
      bulbHalos.renderOrder = 3;
      root.add(bulbHalos);
      s.bulbHalos = bulbHalos;
    }
    if (HF.length) {
      const flickerMat = new T3.MeshBasicMaterial({
        map: getWarmHaloTex(), vertexColors: true, transparent: true, opacity: 0.46,
        blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide
      });
      const flickerHalos = new T3.Mesh(buildHaloGeo(HF), flickerMat);
      flickerHalos.renderOrder = 3;
      root.add(flickerHalos);
      s.flickerHalos = flickerHalos;
    }

    // 11. Grounded woven alpine station mats, invisible generous prop hit proxies & carved timber boutique signs
    const matGeo = E.geo("lodge.stationMat", () => new T3.CircleGeometry(1.16, 28));
    const hitBoxGeo = E.geo("lodge.hitProxy", () => box(1, 1, 1));
    const hitMat = getMat("lodge.hitMat", () => new T3.MeshBasicMaterial({ visible: false }));

    STATIONS.forEach((station, idx) => {
      const mat = E.mat(0xffffff, {
        map: getStationMatTex(station.color), transparent: true, opacity: 0.94,
        depthWrite: false, fabric: true, rim: 0.25, fill: 0.14, sparkle: false
      });
      const ring = new T3.Mesh(matGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(station.stand[0], station.id === "pets" ? 0.036 : 0.012, station.stand[1]);
      ring.renderOrder = 1;
      ring.userData.stationId = station.id;
      root.add(ring);
      s.hitTargets.push(ring);

      const proxy = new T3.Mesh(hitBoxGeo, hitMat);
      if (station.id === "pets") {
        proxy.position.set(station.pos[0], 0.16, station.pos[2]);
        proxy.scale.set(5.4, 0.32, 6.2);
      } else {
        proxy.position.set(station.pos[0], station.pos[1], station.pos[2]);
        proxy.scale.set(
          station.id === "fireplace" ? 4.8 : station.id === "rides" ? 4.4 : 3.2,
          2.8,
          station.id === "fireplace" ? 2.4 : station.id === "rides" ? 3.2 : 3.0
        );
      }
      proxy.userData.stationId = station.id;
      root.add(proxy);
      s.hitTargets.push(proxy);

      let sign = null;
      if (station.signPos) {
        sign = makeLodgeSign(station.icon, station.name, station.color, 2.2, 1.32);
        sign.position.set(station.signPos[0], station.signPos[1], station.signPos[2]);
        sign.rotation.y = station.signRotY || 0;
        if (station.id === "exit") {
          const postMesh = new T3.Mesh(
            E.merge([{ g: cyl(0.08, 0.1, 1.7, 7), c: 0x56321a, c2: 0x824f2c, ao: 0.25, p: [0, -1.40, 0.05] }]),
            VM()
          );
          sign.add(postMesh);
          s.exitFloorSign = sign;
        }
        sign.userData.stationId = station.id;
        root.add(sign);
        s.hitTargets.push(sign);
        s.signs.push(sign);
        if (station.id === "rides") s.ridesSign = sign;
      }

      s.stationVis.push({ station, ring, mat, sign, ph: idx * 1.15 });
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (st !== s) return;
        s.signs.forEach((sg) => {
          if (sg.userData && sg.userData.redraw) sg.userData.redraw();
        });
      });
    }

    // 12. Tap destination ring marker on floor (1 draw call)
    s.mark = new T3.Mesh(
      E.geo("lodge.mark", () => new T3.RingGeometry(0.36, 0.54, 24)),
      new T3.MeshBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: 0, depthWrite: false })
    );
    s.mark.rotation.x = -Math.PI / 2;
    s.mark.position.set(0, 0.05, 0);
    s.mark.renderOrder = 2;
    s.mark.visible = false;
    root.add(s.mark);

    // 13. Cutaway South Front Wall & Exterior Winter Porch (auto-toggled by camera Z)
    s.frontWall = buildFrontWall(s);
    root.add(s.frontWall);

    // 14. Pet Parlor: ALL 12 live animated companion pets
    syncPreviewPets(s);
  }

  /* ---------- Player Pet Sync ---------- */
  function syncPlayerPet(s, reactOnChange) {
    if (!SD.Pets || !SD.Pets.Pet) return;
    const want = (s.player && s.player.equip && s.player.equip.pet) || null;
    const valid = want && want !== "none" && (!SD.Pets.get || SD.Pets.get(want)) ? want : null;
    if (!valid) {
      if (s.playerPet) s.playerPet.setSpecies("none");
      return;
    }
    const savedVar = getSavedPetVariant(valid);
    const gender = (SD.save && typeof SD.save.petGenderOf === "function") ? SD.save.petGenderOf(valid) : "girl";
    if (!s.playerPet) {
      try {
        s.playerPet = new SD.Pets.Pet(valid, { parent: s.root, shadow: true, variant: savedVar, gender });
        s.playerPet.setSpecies(valid, savedVar, gender);
        const p = s.kid.root.position;
        const spot = nearestFree(p.x + 1.0, p.z + 0.5);
        s.playerPet.place(spot[0], spot[1], s.kid.facing);
        if (reactOnChange) s.playerPet.react("hop", true);
      } catch (err) {
        console.error(err);
        s.playerPet = null;
      }
      return;
    }
    if (s.playerPet.species !== valid) {
      s.playerPet.setSpecies(valid, savedVar, gender);
      if (reactOnChange) s.playerPet.react("hop", true);
    } else if (savedVar !== undefined || (gender && s.playerPet.gender !== gender)) {
      s.playerPet.setSpecies(valid, savedVar, gender);
    }
  }

  /* ---------- Camera Framing ---------- */
  let camModePref = 0;
  const CAM_LABELS = ["Far 3rd Person", "Close 3rd Person", "1st Person"];
  const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
  function syncLodgeBody(s, panelOpen) {
    if (!s || !s.kid || !s.kid.body) return;
    const fp = s.camMode === 2 && !panelOpen && !s.cameraLocked;
    s.kid.body.visible = !fp;
  }
  function computeCamera(s, posOut, lookOut) {
    const kidPos = s && s.kid ? s.kid.root.position : s;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const narrowPad = aspect < 1.25 ? (1.25 - aspect) * 2.8 : 0;
    const kx = U.clamp(kidPos.x, ROOM.x0, ROOM.x1);
    const kz = U.clamp(kidPos.z, ROOM.z0, ROOM.z1);
    if (s && s.kid && (s.camMode === 1 || s.camMode === 2)) {
      const f = s.yaw != null ? s.yaw : (s.kid.facing || 0), fx = Math.sin(f), fz = Math.cos(f);
      if (s.camMode === 2) {
        const pitch = U.clamp(s.camPitch || 0, -0.55, 0.85);
        const eyeY = kidPos.y + 2.02;
        const horiz = Math.cos(pitch) * 10;
        posOut[0] = U.clamp(kidPos.x + fx * 0.2, WALLS.leftX + 0.7, WALLS.rightX - 0.7);
        posOut[1] = eyeY;
        posOut[2] = U.clamp(kidPos.z + fz * 0.2, WALLS.backZ + 0.7, WALLS.frontZ - 0.7);
        lookOut[0] = kidPos.x + fx * horiz;
        lookOut[1] = eyeY + Math.sin(pitch) * 10 - 0.14 * Math.max(0, 1 - Math.abs(pitch) * 2);
        lookOut[2] = kidPos.z + fz * horiz;
        return;
      }
      const pitch = U.clamp(s.camPitch || 0, -0.25, 0.72);
      let camY = 3.15 + kidPos.y * 0.35;
      if (pitch > 0) camY = Math.max(1.15, camY - Math.min(1.85, pitch * 2.1));
      else if (pitch < 0) camY += -pitch * 1.6;
      posOut[0] = U.clamp(kidPos.x - fx * 5.2, WALLS.leftX + 0.8, WALLS.rightX - 0.8);
      posOut[1] = camY;
      posOut[2] = U.clamp(kidPos.z - fz * 5.2, WALLS.backZ + 0.8, WALLS.frontZ - 0.8);
      lookOut[0] = kidPos.x + fx * 3.4;
      const span = Math.hypot(posOut[0] - lookOut[0], posOut[2] - (kidPos.z + fz * 3.4));
      lookOut[1] = 1.85 + kidPos.y * 0.25 + Math.tan(pitch) * Math.min(span, 8.6);
      lookOut[2] = kidPos.z + fz * 3.4;
      return;
    }
    const pitch = U.clamp((s && s.camPitch) || 0, -0.22, 0.55);
    posOut[0] = U.clamp(kx * 0.78 - 0.9, -13.0, 14.5);
    posOut[1] = U.clamp(7.4 + narrowPad * 0.4 - pitch * 4.5, 3.6, 9.2);
    posOut[2] = Math.max(15.2, kz * 0.42 + 16.6 + narrowPad * 1.15);
    lookOut[0] = U.clamp(kx * 0.92 - 0.35, -15.5, 16.5);
    lookOut[1] = 1.95 + Math.tan(pitch) * 11.0;
    lookOut[2] = kz * 0.48 - 2.4;
  }

  /* ---------- Walking & Station Triggering ---------- */
  function stopWalk(s) {
    if (s.goRes) {
      const r = s.goRes;
      s.goRes = null;
      r(false);
    }
    s.path = null;
    s.onArrive = null;
    s.activeStation = null;
    s.kid.goal = null;
    s.markT = 0;
  }

  function walkToPoint(s, x, z, onArrive) {
    if (s.goRes) {
      const r = s.goRes;
      s.goRes = null;
      r(false);
    }
    const p = s.kid.root.position;
    s.path = findPath(p.x, p.z, x, z);
    s.onArrive = onArrive || null;
    s.kid.goal = null;
    s.steer = false;
    const end = s.path[s.path.length - 1];
    s.mark.position.set(end.x, 0.05, end.z);
    s.markT = 1.1;
    return end;
  }

  function triggerSquallWarmup(s) {
    if (s.warmed || !s.opts.squallWarmup) return;
    s.warmed = true;
    const sw = s.opts.squallWarmup;
    if (typeof sw === "function") {
      try { sw(s.kid, s); } catch (e) { console.error(e); }
    } else if (sw && typeof sw === "object" && typeof sw.onWarmup === "function") {
      try { sw.onWarmup(s.kid, s); } catch (e) { console.error(e); }
    }
  }

  function triggerStation(s, station) {
    if (s.armed) s.armed[station.id] = false;
    keys.l = keys.r = keys.u = keys.d = false;
    s.steer = false;
    s.press = null;
    s.kid.goal = null;
    s.kid.faceTo(station.face);
    s.activeStation = null;
    s.lastStation = station.id;
    if (station.id === "fireplace") {
      s.kid.react("cheer");
      if (A && A.sfx) {
        if (A.sfx.emote) A.sfx.emote("cheer");
        else if (A.sfx.pop) A.sfx.pop();
      }
      triggerSquallWarmup(s);
      if (SD.UI && SD.UI.toast) SD.UI.toast("Warm & cozy by the crackling fire!");
      if (A && A.say) A.say("Warm and cozy by the crackling fire!");
      return;
    }
    if (station.id === "exit") {
      s.kid.react("hop");
      if (A && A.sfx && A.sfx.lodgeDoor) A.sfx.lodgeDoor();
      if (typeof s.opts.onExit === "function") s.opts.onExit();
      return;
    }
    if (station.id === "pets") {
      s.previewPets.forEach((p) => p.react("hop", false));
    }
    s.kid.react("hop");
    if (A && A.sfx) {
      if (A.sfx.pop) A.sfx.pop();
      else if (A.sfx.tap) A.sfx.tap();
    }
    if (typeof s.opts.onShop === "function") s.opts.onShop(station.tab, station);
  }

  function promptStation(s, stn) {
    if (!s || st !== s || !stn) return;
    const lew = U.$("lodgeEmoteWheel"); if (lew) lew.hidden = true;
    clearKeys();
    s.press = null; s.steer = false;
    stopWalk(s);
    if (stn.id === "fireplace" || !SD.UI || !SD.UI.confirm) {
      triggerStation(s, stn);
      return;
    }
    s.busy = true;
    const head = stn.id === "exit" ? "Leave Winter Lodge?" : stn.name;
    const text = stn.id === "exit" ? "Do you want to go back outside to town?" : `Do you want to enter ${stn.name}?`;
    const pic = `<span style="font-size:2.2rem;line-height:1">${stn.icon || "🏔️"}</span>`;
    SD.UI.confirm(head, text, "Yes", { no: "No", kind: "green", pic }).then((yes) => {
      if (st === s) s.busy = false;
      if (yes && st === s) triggerStation(s, stn);
    });
  }

  function go(id, opts) {
    const s = st;
    const station = STATION_BY_ID[id] || (id === "gear" ? STATION_BY_ID.suits : null);
    if (!s || !station) return Promise.resolve(false);
    const ask = !!(opts && opts.ask);
    return new Promise((res) => {
      const p = s.kid.root.position;
      const dist = Math.hypot(p.x - station.stand[0], p.z - station.stand[1]);
      if (dist < 0.25) {
        stopWalk(s);
        s.activeStation = station.id;
        s.armed[station.id] = false;
        if (ask) promptStation(s, station);
        else triggerStation(s, station);
        res(true);
        return;
      }
      walkToPoint(s, station.stand[0], station.stand[1], () => {
        s.goRes = null;
        if (st !== s) { res(false); return; }
        s.armed[station.id] = false;
        if (ask) promptStation(s, station);
        else triggerStation(s, station);
        res(true);
      });
      s.activeStation = station.id;
      s.goRes = res;
    });
  }

  /* ---------- Pointer & Keyboard Input ---------- */
  function findStationHit(obj) {
    let o = obj;
    while (o) {
      if (o.userData && o.userData.stationId) return o.userData.stationId;
      o = o.parent;
    }
    return null;
  }
  function findPetHit(s, obj) {
    let o = obj;
    while (o) {
      if (s.playerPet && o === s.playerPet.root) return s.playerPet;
      for (let i = 0; i < s.previewPets.length; i++) {
        if (o === s.previewPets[i].root) return s.previewPets[i];
      }
      o = o.parent;
    }
    return null;
  }

  const isSnowAngel = (s) => !!(s && s.kid && s.kid.act && s.kid.act.type === "snowangel");
  function handlePointer(s, e) {
    if (st !== s || s.busy) return;
    if (e.type === "down") {
      const ew = U.$("emoteWheel");
      if (ew) ew.hidden = true;
      const lew = U.$("lodgeEmoteWheel");
      if (lew) lew.hidden = true;
      if (isSnowAngel(s)) { s.press = null; s.steer = false; return; }

      const petRoots = [];
      if (s.playerPet && s.playerPet.species !== "none") petRoots.push(s.playerPet.root);
      for (let i = 0; i < s.previewPets.length; i++) {
        if (s.previewPets[i].species !== "none") petRoots.push(s.previewPets[i].root);
      }
      const petHit = petRoots.length ? e.hit(petRoots) : null;
      if (petHit) {
        const pet = findPetHit(s, petHit.object);
        if (pet) {
          if (typeof pet.poke === "function") pet.poke();
          else pet.react("hop", true);
          if (SD.Ach && SD.Ach.track) {
            try {
              SD.Ach.track("pet", { species: pet.species });
              if (pet.species === "reindeer") SD.Ach.track("pet_rudolph", { species: "reindeer" });
            } catch (err) {}
          }
          syncPlayerPet(s, false);
          s.press = null;
          return;
        }
      }

      const visTargets = s.hitTargets.filter((obj) => {
        for (let o = obj; o; o = o.parent) if (!o.visible) return false;
        return true;
      });
      const hit = e.hit(visTargets);
      if (hit) {
        const sid = findStationHit(hit.object);
        if (sid && STATION_BY_ID[sid]) {
          if (A && A.sfx && A.sfx.tap) A.sfx.tap();
          go(sid, { ask: true });
          s.press = null;
          return;
        }
      }

      const g = e.ground(0);
      if (!g) return;

      for (let i = 0; i < STATIONS.length; i++) {
        const stn = STATIONS[i];
        if (Math.hypot(g.x - stn.stand[0], g.z - stn.stand[1]) < 1.25 ||
            Math.hypot(g.x - stn.pos[0], g.z - stn.pos[2]) < 1.4) {
          if (A && A.sfx && A.sfx.tap) A.sfx.tap();
          go(stn.id, { ask: true });
          s.press = null;
          return;
        }
      }

      const free = nearestFree(g.x, g.z);
      if (A && A.sfx && A.sfx.tap) A.sfx.tap();
      s.activeStation = null;
      walkToPoint(s, free[0], free[1]);
      s.press = { x: e.x, y: e.y, x0: e.x, y0: e.y, t: 0, steer: false };
    } else if (e.type === "move") {
      if (isSnowAngel(s)) { s.press = null; s.steer = false; return; }
      if (s.press) { s.press.x = e.x; s.press.y = e.y; }
    } else if (e.type === "up") {
      if (s.press && s.press.steer) stopWalk(s);
      s.press = null;
      s.steer = false;
    }
  }

  const MODAL_IDS = ["create", "settings", "accessModal", "roamModal", "townMap", "confirm", "audioHub", "mathBoard"];
  function hasOpenModal() {
    for (let i = 0; i < MODAL_IDS.length; i++) {
      const el = U.$(MODAL_IDS[i]);
      if (el && !el.hidden) return true;
    }
    const qc = U.$("qCard");
    return !!(qc && qc.classList.contains("open"));
  }
  const keys = { l: false, r: false, u: false, d: false, pu: false, pd: false };
  const clearKeys = () => { keys.l = keys.r = keys.u = keys.d = keys.pu = keys.pd = false; };
  const KEY_MAP = {
    ArrowLeft: "l", a: "l", A: "l",
    ArrowRight: "r", d: "r", D: "r",
    ArrowUp: "u", w: "u", W: "u",
    ArrowDown: "d", s: "d", S: "d",
    q: "pu", Q: "pu",
    e: "pd", E: "pd"
  };
  const keySlot = (e) => (e.code === "KeyQ" ? "pu" : e.code === "KeyE" ? "pd" : KEY_MAP[e.key]);
  function onKeyDown(e) {
    if ((e.code === "Space" || e.key === " ") && st && !st.busy && !st.cameraLocked && !isSnowAngel(st)) {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (hasOpenModal()) return;
      if (SD.Access && (SD.Access.is("switchScan") || SD.Access.is("blind"))) return;
      e.preventDefault();
      Lodge.jump();
      return;
    }
    if ((e.code === "KeyR" || e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !e.altKey && st && !st.busy && !st.cameraLocked) {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (hasOpenModal()) return;
      if (SD.Access && SD.Access.is("blind")) return;
      if (SD.Voice && SD.Voice.isListening && SD.Voice.isListening()) return;
      e.preventDefault();
      Lodge.cycleCamera();
      return;
    }
    const k = keySlot(e);
    if (!k || !st || st.busy || st.cameraLocked || isSnowAngel(st) || hasOpenModal()) return;
    const createEl = U.$("create");
    if (createEl && !createEl.hidden) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    keys[k] = true;
  }
  function onKeyUp(e) {
    const k = keySlot(e);
    if (k) keys[k] = false;
  }

  /* ---------- Frame Update ---------- */
  const camP = [-5.0, 7.4, 19.0], camL = [-5.1, 1.95, 0.5];
  const ndc = new T3.Vector2(), ray = new T3.Raycaster(), floorPlane = new T3.Plane(new T3.Vector3(0, 1, 0), 0), hitV = new T3.Vector3();
  function advancePath(s) {
    if (!s || st !== s || !s.path) return;
    const p = s.kid.root.position;
    while (s.path.length) {
      const next = s.path.shift();
      if (Math.hypot(next.x - p.x, next.z - p.z) > 0.04) {
        s.kid.goal = { x: next.x, z: next.z, r: () => advancePath(s) };
        return;
      }
    }
    const f = s.onArrive;
    s.path = null;
    s.onArrive = null;
    s.markT = 0;
    if (f) f();
  }

  const NOOP = function () {};
  function update(s, dt, t) {
    const kid = s.kid, p = kid.root.position, prevX = p.x, prevZ = p.z;
    let sx = 0, sz = 0, steering = false;

    const createEl = U.$("create");
    const panelOpen = !!(createEl && !createEl.hidden);
    if (isSnowAngel(s)) {
      s.press = null; s.steer = false; s.path = null; s.onArrive = null; s.activeStation = null; kid.goal = null; s.jumpBuf = 0;
      clearKeys();
    } else if (!s.busy && !s.cameraLocked && !panelOpen) {
      if (!hasOpenModal()) {
        const pitchDir = (keys.pu ? 1 : 0) - (keys.pd ? 1 : 0);
        if (pitchDir) s.camPitch = U.clamp((s.camPitch || 0) + pitchDir * dt * 1.15, -0.55, 0.85);
      }
      if (s.press) {
        s.press.t += dt;
        if (!s.press.steer && (s.press.t > 0.32 || Math.hypot(s.press.x - s.press.x0, s.press.y - s.press.y0) > 18)) {
          s.press.steer = true;
          s.path = null; s.onArrive = null; s.activeStation = null; s.markT = 0;
        }
        if (s.press.steer) {
          ndc.set(s.press.x / window.innerWidth * 2 - 1, -(s.press.y / window.innerHeight) * 2 + 1);
          ray.setFromCamera(ndc, E.camera);
          if (ray.ray.intersectPlane(floorPlane, hitV)) {
            const dx = hitV.x - p.x, dz = hitV.z - p.z, d = Math.hypot(dx, dz);
            if (d > 0.55) { sx = dx / d; sz = dz / d; }
            steering = true;
          }
        }
      }
      const kx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
      const kz = (keys.u ? 1 : 0) - (keys.d ? 1 : 0);
      if (kx || kz) {
        if (s.camMode === 2) {
          if (kx) {
            s.yaw -= kx * dt * 2.3;
            kid.facing = kid.faceTarget = s.yaw;
          }
          if (kz) {
            const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
            sx = fx * kz; sz = fz * kz;
          }
        } else if (s.camMode === 1) {
          const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), n = Math.hypot(kx, kz);
          sx = (fx * kz - fz * kx) / n; sz = (fz * kz + fx * kx) / n;
        } else {
          const n = Math.hypot(kx, kz);
          sx = kx / n; sz = -kz / n;
        }
        steering = true;
        if (s.path) { s.path = null; s.onArrive = null; s.activeStation = null; s.markT = 0; }
      }
    }

    if (steering) {
      s.steer = true;
      let gx = 0, gz = 0;
      if (sx || sz) {
        if (!blocked(p.x + sx * 0.55, p.z + sz * 0.55)) { gx = sx; gz = sz; }
        else if (Math.abs(sx) > 0.25 && !blocked(p.x + Math.sign(sx) * 0.55, p.z)) gx = Math.sign(sx);
        else if (Math.abs(sz) > 0.25 && !blocked(p.x, p.z + Math.sign(sz) * 0.55)) gz = Math.sign(sz);
      }
      if (gx || gz) {
        if (!kid.goal) kid.goal = { x: 0, z: 0, r: NOOP };
        kid.goal.x = p.x + gx * 1.4;
        kid.goal.z = p.z + gz * 1.4;
      } else {
        kid.goal = null;
      }
    } else if (s.steer) {
      s.steer = false;
      kid.goal = null;
    } else if (s.path && !kid.goal) {
      advancePath(s);
    }

    if (blocked(p.x, p.z) && !s.path) {
      const free = nearestFree(p.x, p.z);
      p.x = free[0]; p.z = free[1];
    }

    // jumping physics
    if (s.grounded && s.jumpY <= 0.02) s.coyote = 0.12;
    else s.coyote = Math.max(0, s.coyote - dt);
    s.jumpBuf = Math.max(0, s.jumpBuf - dt);
    if (s.jumpBuf > 0 && s.coyote > 0) {
      s.jumpVy = 7.4;
      s.jumpBuf = 0;
      s.coyote = 0;
      s.grounded = false;
      if (A && A.sfx && A.sfx.jump) A.sfx.jump();
    }
    if (!s.grounded || s.jumpY > 0) {
      s.jumpVy -= 21.0 * dt;
      s.jumpY += s.jumpVy * dt;
      if (s.jumpY <= 0) {
        s.jumpY = 0;
        s.jumpVy = 0;
        s.grounded = true;
        s.landSquash = 1.0;
        if (A && A.sfx && A.sfx.land) A.sfx.land("wood");
      }
    }
    s.landSquash = Math.max(0, s.landSquash - dt * 6.5);
    p.y = s.jumpY;
    kid.airY = s.jumpY;
    kid.airVy = s.jumpVy;
    kid.landSquash = s.landSquash;

    // walk-into-circle confirmation for Lodge stations & exit (fireplace stays instant)
    if (!s.busy && !panelOpen && !s.cameraLocked && s.frameCount > 3) {
      for (let i = 0; i < STATIONS.length; i++) {
        const stn = STATIONS[i];
        const d = Math.hypot(p.x - stn.stand[0], p.z - stn.stand[1]);
        if (d > 2.4) {
          s.armed[stn.id] = true;
        } else if (d < 1.25 && s.armed[stn.id] && (!s.activeStation || s.activeStation === stn.id)) {
          s.armed[stn.id] = false;
          promptStation(s, stn);
          break;
        }
      }
    }

    if (s.frameCount > 0 && kid.t === s.prevKidT && dt > 0 && !E.paused) {
      kid.update(dt);
    }
    if (s.camMode === 2 && !s.cameraLocked && !panelOpen && !s.busy) {
      kid.facing = kid.faceTarget = s.yaw;
      kid.root.rotation.y = kid.facing;
    } else if (s.camMode === 1 && !s.cameraLocked && !panelOpen) {
      const moved = Math.hypot(p.x - prevX, p.z - prevZ);
      if (moved > 0.005) {
        const h = Math.atan2(p.x - prevX, p.z - prevZ), d = angDiff(h, s.yaw), ad = Math.abs(d);
        s.yaw += d * Math.min(1, dt * (ad > 2.3 ? 0.25 : ad < 0.2 ? 0.6 : 1.25) * (E.reduceMotion ? 0.6 : 1));
      }
    } else if (!s.cameraLocked && !panelOpen) {
      s.yaw = kid.facing || 0;
    }
    if (s.shopTab === "rides") {
      if (kid.rideG) kid.rideG.position.y = 0;
      if (kid.shadow) kid.shadow.visible = false;
    } else if (kid.shadow) {
      kid.shadow.visible = true;
    }
    if (s.shopRideShadow) {
      s.shopRideShadow.visible = s.shopTab === "rides";
      if (s.shopRideShadow.visible) {
        const rf = kid.facing || 0;
        s.shopRideShadow.position.set(p.x + Math.sin(rf) * 0.10, 0.018, p.z + Math.cos(rf) * 0.10);
        s.shopRideShadow.rotation.y = rf;
      }
    }
    s.prevKidT = kid.t;
    s.frameCount++;

    // dynamic pet sync & follow across expanded room (with clean Boutique preview placement)
    syncPlayerPet(s, true);
    const isMoving = !!(s.path && s.path.length) || !!kid.goal || s.steer;
    if (s.playerPet && s.playerPet.species !== "none") {
      if (s.shopTab === "rides") {
        s.playerPet.root.visible = false;
      } else if (s.shopTab === "pets") {
        s.playerPet.root.visible = true;
        positionShopPet(s);
        s.playerPet.update(dt);
      } else {
        s.playerPet.root.visible = true;
        s.playerPet.follow(p.x, p.z, kid.facing, dt, isMoving, kid.speed);
        const pp = s.playerPet.root.position;
        pp.x = U.clamp(pp.x, ROOM.x0 - 0.3, ROOM.x1 + 0.3);
        pp.z = U.clamp(pp.z, ROOM.z0 - 0.3, ROOM.z1 + 0.3);
      }
    }
    const camPos = E.camera ? E.camera.position : null;
    for (let i = 0; i < s.parlorLife.length; i++) {
      tickParlorPet(s.parlorLife[i], dt, camPos);
    }
    if (!s.visitedRudolph && Math.hypot(p.x - 14.4, p.z - 3.7) < 2.2) {
      s.visitedRudolph = true;
      if (SD.Ach && SD.Ach.track) try { SD.Ach.track("pet_rudolph", { species: "reindeer" }); } catch (err) {}
    }

    // animated shader-driven / layered organic fireplace flames, rising sparks, flickering hearth light & chandelier bloom aura
    const calmOn = isCalmMode();
    const steady = !!(E.reduceMotion || calmOn);
    if (s.cozy && s.cozy.controller) {
      const cc = s.cozy.controller;
      if (typeof cc.isReduceMotion === "function" && cc.isReduceMotion() !== !!E.reduceMotion && typeof cc.setReduceMotion === "function") {
        cc.setReduceMotion(!!E.reduceMotion);
      }
      if (typeof cc.isCalm === "function" && cc.isCalm() !== calmOn && typeof cc.setCalm === "function") {
        cc.setCalm(calmOn);
      }
    }
    if (s.flames) {
      const fsm = s.flames.userData && s.flames.userData.flameShaderMat;
      if (fsm && fsm.uniforms && fsm.uniforms.uMotion) fsm.uniforms.uMotion.value = steady ? 0 : 1;
      const L = s.flames.userData && s.flames.userData.layers;
      if (L) {
        if (!steady) {
          const mul = fsm ? 0.45 : 1.0;
          L.outer.scale.set(1 + mul * (-0.05 + 0.08 * Math.sin(t * 7.2)), 1 + mul * (-0.08 + 0.16 * Math.sin(t * 10.6 + 0.8)), 1 + mul * (-0.05 + 0.08 * Math.cos(t * 6.4)));
          L.outer.rotation.z = Math.sin(t * 5.2) * 0.06 * mul;
          L.outer.rotation.y = Math.cos(t * 3.8) * 0.08 * mul;
          L.mid.scale.set(1 + mul * (-0.06 + 0.09 * Math.cos(t * 9.4 + 1.4)), 1 + mul * (-0.10 + 0.18 * Math.sin(t * 13.3 + 2.1)), 1 + mul * (-0.06 + 0.09 * Math.sin(t * 8.1)));
          L.mid.rotation.z = Math.cos(t * 6.8 + 0.5) * 0.07 * mul;
          L.mid.rotation.y = Math.sin(t * 4.5) * 0.09 * mul;
          L.core.scale.set(1 + mul * (-0.07 + 0.10 * Math.sin(t * 12.1)), 1 + mul * (-0.12 + 0.20 * Math.cos(t * 15.4 + 0.4)), 1);
          L.core.rotation.z = Math.sin(t * 8.5 + 1.2) * 0.06 * mul;
          L.embers.scale.setScalar(1 + 0.035 * Math.sin(t * 5.6));
        } else {
          L.outer.scale.setScalar(1); L.outer.rotation.set(0, 0, 0);
          L.mid.scale.setScalar(1); L.mid.rotation.set(0, 0, 0);
          L.core.scale.setScalar(1); L.core.rotation.set(0, 0, 0);
          L.embers.scale.setScalar(1);
        }
      } else if (!steady) {
        s.flames.scale.set(
          1.24 * (0.95 + 0.09 * Math.sin(t * 9.5)),
          1.24 * (0.90 + 0.16 * Math.sin(t * 13.1 + 1.1)),
          1.24 * (0.95 + 0.09 * Math.cos(t * 8.1))
        );
        s.flames.rotation.y = Math.sin(t * 4.4) * 0.16;
      } else {
        s.flames.scale.setScalar(1.24);
      }
    }
    if (s.sparks && s.sparks.userData && s.sparks.userData.sparkShaderMat && s.sparks.userData.sparkShaderMat.uniforms.uMotion) {
      s.sparks.userData.sparkShaderMat.uniforms.uMotion.value = steady ? 0 : 1;
    }
    let cozySample = null;
    if (s.cozy) {
      const cozyInt = s.cozy.frame(dt, t, p.x, p.z);
      if (s.cozy.controller && typeof s.cozy.controller.sampleFire === "function") {
        cozySample = s.cozy.controller.sampleFire(t);
      }
      if (cozySample && SD.LodgeCozy && typeof SD.LodgeCozy.applyHearth === "function") {
        HEARTH_TARGETS.fireLight = s.fireLight;
        HEARTH_TARGETS.hearthHalo = s.hearthHalo;
        HEARTH_TARGETS.flickerHalos = s.flickerHalos;
        SD.LodgeCozy.applyHearth(HEARTH_TARGETS, cozySample);
      } else if (s.fireLight) {
        s.fireLight.intensity = cozyInt;
      }
    } else {
      if (s.fireLight) {
        s.fireLight.intensity = steady ? 3.1 : 3.1 + 0.28 * Math.sin(t * 7.8) + 0.16 * Math.cos(t * 13.1);
      }
      if (s.hearthHalo) {
        s.hearthHalo.material.opacity = steady ? 0.36 : 0.34 + 0.05 * Math.sin(t * 7.8) + 0.03 * Math.cos(t * 12.3);
      }
      if (s.flickerHalos) {
        s.flickerHalos.material.opacity = steady ? 0.45 : 0.42 + 0.07 * Math.sin(t * 7.8) + 0.04 * Math.cos(t * 13.1);
      }
    }
    if (s.chandHalo) {
      s.chandHalo.material.opacity = steady ? 0.22 : 0.20 + 0.04 * Math.sin(t * 2.1);
    }
    if (s.bulbHalos) {
      s.bulbHalos.material.opacity = steady ? 0.40 : 0.39 + 0.04 * Math.sin(t * 2.4);
    }

    // woven station mats subtle active state (no harsh pulsing scale)
    for (let i = 0; i < s.stationVis.length; i++) {
      const sv = s.stationVis[i];
      const active = s.activeStation === sv.station.id;
      sv.mat.opacity = active ? 1.0 : 0.92;
      sv.ring.scale.setScalar(active ? 1.05 : 1.0);
    }
    if (s.markT > 0) {
      s.markT -= dt;
      s.mark.visible = true;
      s.mark.material.opacity = U.clamp(s.markT * 1.4, 0, 0.85);
      if (!E.reduceMotion) s.mark.scale.setScalar(1 + 0.16 * Math.sin(t * 6.5));
      if (!s.path && s.markT < 0.65) s.markT = Math.min(s.markT, 0.25);
    } else if (s.mark.visible) {
      s.mark.visible = false;
    }

    // smooth chalet follow camera & Boutique key light
    syncLodgeBody(s, panelOpen);
    syncBoutiqueKeyLight(s, panelOpen);
    if (!s.cameraLocked && !panelOpen) {
      computeCamera(s, camP, camL);
      E.setCamera(camP, camL, s.camMode === 2);
    }
    syncFrontWall(s, panelOpen);
  }

  function syncBoutiqueKeyLight(s, panelOpen) {
    if (!s || !s.boutiqueKeyLight || !s.kid) return;
    if (panelOpen || s.shopTab) {
      const p = s.kid.root.position;
      const theta = p.x > 3.5 ? 0.42 : p.x < -3.5 ? -0.22 : 0;
      const th = s.shopTab === "rides" ? -0.18 : theta;
      const lx = Math.sin(th), lz = -Math.cos(th), rx = -lz, rz = lx;
      s.boutiqueKeyLight.position.set(p.x - lx * 3.0 - rx * 1.4, 3.0, p.z - lz * 3.0 - rz * 1.4);
      s.boutiqueKeyLight.intensity = 1.05;
    } else {
      s.boutiqueKeyLight.intensity = 0;
    }
  }

  function syncShopBackdrop(s) {
    if (!s) return;
    const hideParlor = s.shopTab === "pets" || s.shopTab === "rides";
    const hideRides = s.shopTab === "rides";
    if (s.previewPets && s.previewPets.length) {
      for (let i = 0; i < s.previewPets.length; i++) {
        const pt = s.previewPets[i];
        if (pt && pt.root) pt.root.visible = !hideParlor;
      }
    }
    if (s.parlorBedsMesh) s.parlorBedsMesh.visible = !hideParlor;
    if (s.parlorPropsMesh) s.parlorPropsMesh.visible = !hideParlor;
    if (s.stationVis && s.stationVis.length) {
      for (let i = 0; i < s.stationVis.length; i++) {
        const sv = s.stationVis[i];
        if (sv && sv.station && sv.station.id === "pets" && sv.ring) {
          sv.ring.position.y = hideParlor ? 0.012 : 0.036;
        }
      }
    }
    if (s.displaySnowmobile) s.displaySnowmobile.visible = !hideRides;
    if (s.ridesSign) s.ridesSign.visible = !hideRides;
    if (s.kid && s.kid.shadow) s.kid.shadow.visible = !hideRides;
    if (s.shopRideShadow) {
      s.shopRideShadow.visible = hideRides;
      if (hideRides && s.kid) {
        const kp = s.kid.root.position, rf = s.kid.facing || 0;
        s.shopRideShadow.position.set(kp.x + Math.sin(rf) * 0.10, 0.018, kp.z + Math.cos(rf) * 0.10);
        s.shopRideShadow.rotation.y = rf;
        if (s.kid.rideG) s.kid.rideG.position.y = 0;
      }
    }
  }

  function syncShopPreviewPets(s) {
    syncShopBackdrop(s);
  }

  function positionShopPet(s) {
    if (!s) return;
    syncShopBackdrop(s);
    if (!s.playerPet || s.playerPet.species === "none" || !s.kid) return;
    const p = s.kid.root.position;
    const theta = p.x > 3.5 ? 0.42 : p.x < -3.5 ? -0.22 : 0;
    const cx = -Math.sin(theta), cz = Math.cos(theta);
    const rx = cz, rz = -cx;
    const px = U.clamp(p.x + rx * 0.78 + cx * 0.58, ROOM.x0, ROOM.x1);
    const pz = U.clamp(p.z + rz * 0.78 + cz * 0.58, ROOM.z0, ROOM.z1);
    s.playerPet.place(px, pz, Math.atan2(cx, cz));
  }

  /* ---------- Public API ---------- */
  const Lodge = {
    ROOM,
    WALLS,
    STATIONS,

    enter(kid, opts) {
      opts = opts || {};
      Lodge.exit();

      const prevTodOn = E.cycleTimeOfDay ? E.cycleTimeOfDay() : false;
      const prevTodT = E.getTimeOfDay ? E.getTimeOfDay() : 0;
      const prevSun = E.sun ? {
        castShadow: E.sun.castShadow,
        intensity: E.sun.intensity,
        color: E.sun.color.getHex(),
        pos: E.sun.position.toArray()
      } : null;

      E.clearWorld();
      E.indoor = true;
      if (E.cycleTimeOfDay) E.cycleTimeOfDay(false);
      if (E.setTimeOfDay) E.setTimeOfDay(0.78);
      E.env({
        fogNear: 32,
        fogFar: 82,
        hemiSky: 0xd8e7ff,
        hemiGround: 0x623922,
        hemi: 0.52,
        sunColor: 0x88b4ef,
        sun: 0.06,
        sunPos: [0, 8, -14],
        glow: 0,
        plain: {
          hemiSky: 0xe6f0ff,
          hemiGround: 0x6f432c,
          hemi: 0.58,
          sunColor: 0x9ac0ff,
          sun: 0.10
        }
      });
      if (E.sun) {
        E.sun.castShadow = false;
        E.sun.intensity = 0.06;
        E.sun.color.setHex(0x88b4ef);
        E.sun.position.set(0, 8, -14);
      }

      // Keep snowfall strictly outside behind the panoramic back windows
      E.snowAt(0, -45);
      if (E.setWeather) {
        E.setWeather(opts.squallWarmup ? "squall" : "normal", opts.squallWarmup ? 0.6 : 0, true);
      }

      const root = new T3.Group();
      root.name = "lodgeWorld";
      E.world.add(root);

      const armed = {};
      STATIONS.forEach((stn) => { armed[stn.id] = stn.id !== "exit"; });

      const s = st = {
        kid,
        opts,
        player: opts.player || (SD.save && SD.save.player) || null,
        root,
        hitTargets: [],
        signs: [],
        stationVis: [],
        previewPets: [],
        parlorLife: [],
        kitRideDisplays: [],
        playerPet: null,
        flames: null,
        sparks: null,
        fireLight: null,
        hearthHalo: null,
        chandHalo: null,
        bulbHalos: null,
        flickerHalos: null,
        shopRideShadow: null,
        boutiqueKeyLight: null,
        frontWall: null,
        exitFloorSign: null,
        parlorBedsMesh: null,
        parlorPropsMesh: null,
        displaySnowmobile: null,
        ridesSign: null,
        shopTab: null,
        prevTodOn,
        prevTodT,
        prevSun,
        mark: null,
        markT: 0,
        path: null,
        onArrive: null,
        goRes: null,
        activeStation: null,
        lastStation: null,
        armed,
        jumpY: 0,
        jumpVy: 0,
        coyote: 0,
        jumpBuf: 0,
        landSquash: 0,
        grounded: true,
        steer: false,
        press: null,
        busy: false,
        warmed: false,
        cameraLocked: false,
        kidSpeed: kid.speed,
        prevOnEmote: kid.onEmote,
        camMode: camModePref,
        camPitch: 0,
        yaw: Math.PI,
        prevKidT: kid.t,
        frameCount: 0,
        upd: null
      };

      // Spawn inside Grand Double Oak Doors facing the stone hearth
      kid.poseHook = null;
      kid.shivering = false;
      kid.airY = 0;
      kid.airVy = 0;
      kid.landSquash = 0;
      kid.goal = null;
      kid.speed = WALK_SPEED;
      if (typeof kid.setRide === "function") {
        try { kid.setRide(null); } catch (e) { console.error(e); }
      }
      kid.root.visible = true;
      kid.place(-5.2, 6.6, Math.PI);

      if (A && A.sfx && typeof A.sfx.step === "function") {
        origStep = A.sfx.step;
        A.sfx.step = function (arg) {
          if (st === s && typeof arg === "number") return origStep("wood");
          return origStep.apply(A.sfx, arguments);
        };
      }

      kid.onEmote = function (name, k) {
        if (name === "snowangel") {
          stopWalk(s); s.steer = false; s.press = null;
          clearKeys();
        }
        if (s.playerPet && s.playerPet.species !== "none") s.playerPet.react(name, true);
        s.previewPets.forEach((pt) => pt.react(name, false));
        if (SD.Ach && SD.Ach.track) try { SD.Ach.track("emote", { name }); } catch (err) {}
        if (typeof s.prevOnEmote === "function") s.prevOnEmote(name, k);
      };

      buildScene(s);
      syncPlayerPet(s, false);
      Lodge.refreshEmotes(opts.player);

      s.prevCamSpeed = E.camSpeed;
      E.camSpeed = 4.5;
      syncLodgeBody(s, false);
      computeCamera(s, camP, camL);
      E.setCamera(camP, camL, true);
      syncFrontWall(s, false);

      if (A && A.sfx && A.sfx.lodgeDoor) A.sfx.lodgeDoor();
      if (A && A.ambient) A.ambient("fireplace", 0.65);

      if (opts.squallWarmup && SD.UI && SD.UI.toast) {
        SD.UI.toast("Cozy inside! Warm up by the fireplace!");
      }

      E.pointerHandler = (e) => handlePointer(s, e);
      if (window.addEventListener) {
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
      }
      s.upd = E.onUpdate((dt, t) => update(s, dt, t));
      s.cozy = SD.AAA && SD.AAA.lodgeEnter ? SD.AAA.lodgeEnter(s.root) : null;   // SD.LodgeCozy fire + cocoa steam

      return s;
    },

    exit() {
      const s = st;
      if (!s) return;
      st = null;
      const lew = U.$("lodgeEmoteWheel"); if (lew) lew.hidden = true;

      E.indoor = false;
      if (s.prevSun && E.sun) {
        E.sun.castShadow = s.prevSun.castShadow;
        E.sun.intensity = s.prevSun.intensity;
        E.sun.color.setHex(s.prevSun.color);
        if (Array.isArray(s.prevSun.pos)) E.sun.position.fromArray(s.prevSun.pos);
      }
      if (s.prevTodT != null && E.setTimeOfDay) E.setTimeOfDay(s.prevTodT);
      if (E.cycleTimeOfDay) E.cycleTimeOfDay(!!s.prevTodOn);

      stopWalk(s);
      E.offUpdate(s.upd);
      E.pointerHandler = null;
      if (window.removeEventListener) {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
      }
      clearKeys();

      if (origStep && A && A.sfx) {
        A.sfx.step = origStep;
        origStep = null;
      }
      if (A && A.ambient) A.ambient(null);

      if (s.kid) {
        s.kid.speed = s.kidSpeed;
        s.kid.goal = null;
        s.kid.shivering = false;
        s.kid.airY = 0;
        s.kid.airVy = 0;
        s.kid.landSquash = 0;
        if (s.kid.body) s.kid.body.visible = true;
        if (s.kid.shadow) s.kid.shadow.visible = true;
        s.kid.onEmote = s.prevOnEmote;
        s.kid.root.position.y = 0;
      }
      if (s.prevCamSpeed != null) E.camSpeed = s.prevCamSpeed;

      if (s.playerPet) {
        try { s.playerPet.dispose(); } catch (e) { console.error(e); }
        s.playerPet = null;
      }
      s.previewPets.forEach((pt) => {
        try { pt.dispose(); } catch (e) { console.error(e); }
      });
      s.previewPets.length = 0;
      if (s.parlorLife) s.parlorLife.length = 0;

      // Release sculpted Pixar kit ride displays BEFORE E.dispose(s.root) so shared kit geometries stay intact.
      if (s.kitRideDisplays && s.kitRideDisplays.length) {
        for (let i = 0; i < s.kitRideDisplays.length; i++) {
          const holder = s.kitRideDisplays[i];
          try {
            if (SD.KitLandmarks && typeof SD.KitLandmarks.releaseObject === "function") {
              SD.KitLandmarks.releaseObject(holder);
            } else if (holder && holder.parent) {
              holder.parent.remove(holder);
            }
          } catch (e) {
            console.error(e);
          }
        }
        s.kitRideDisplays.length = 0;
      }

      HEARTH_TARGETS.fireLight = null;
      HEARTH_TARGETS.hearthHalo = null;
      HEARTH_TARGETS.flickerHalos = null;

      if (s.cozy) { s.cozy.dispose(); s.cozy = null; }
      if (s.root && s.root.parent) E.dispose(s.root);
    },

    go,
    jump() {
      const s = st;
      const createEl = U.$("create");
      const panelOpen = !!(createEl && !createEl.hidden);
      if (!s || s.busy || panelOpen || s.cameraLocked || isSnowAngel(s)) return false;
      s.jumpBuf = 0.14;
      return true;
    },
    refreshPlayer() {
      if (!st) return;
      syncPlayerPet(st, true);
      syncPreviewPets(st);
      if (st.shopTab === "pets") positionShopPet(st);
      Lodge.refreshEmotes(st.opts && st.opts.player);
    },
    emote(name) {
      const s = st;
      if (!s || s.busy || s.cameraLocked) return false;
      const panelOpen = !!(U.$("create") && !U.$("create").hidden);
      if (panelOpen) return false;
      const k = s.kid; if (!k) return false;
      stopWalk(s);
      s.press = null; s.steer = false;
      clearKeys();
      if (s.camMode !== 2) {
        k.faceTo(Math.atan2(E.camera.position.x - k.root.position.x, E.camera.position.z - k.root.position.z));
      }
      const ok = typeof k.emote === "function" && k.emote(name);
      if (!ok) {
        const fb = name === "spin" ? "spin" : (name === "backflip" || name === "waddle") ? "hop" : (name === "juggle" || name === "robot") ? "dance" : (name === "cheer" || name === "hop" || name === "wave" ? name : "wave");
        k.react(fb);
        if (typeof k.onEmote === "function") k.onEmote(name, k);
      }
      if (A && A.sfx && A.sfx.emote) A.sfx.emote(name);
      else if (A && A.sfx && name === "cheer" && A.sfx.cheer) A.sfx.cheer();
      else if (A && A.sfx && A.sfx.pop) A.sfx.pop();
      if (SD.Ach && SD.Ach.track) try { SD.Ach.track("emote", { name }); } catch (err) {}
      if (s.playerPet && s.playerPet.species !== "none" && (name === "cheer" || name === "dance" || name === "hop")) {
        s.playerPet.react("hop", false);
      }
      return true;
    },
    refreshEmotes(player) {
      const w = U.$("lodgeEmoteWheel");
      if (!w) return;
      w.innerHTML = "";
      const p = player || (st && st.opts && st.opts.player) || (SD.save && SD.save.player);
      const owned = p && Array.isArray(p.owned) ? p.owned : [];
      const fallbackList = (SD.Kid && SD.Kid.EMOTE_LIST ? SD.Kid.EMOTE_LIST : [
        { id: "wave", name: "Wave", icon: "👋", shop: false },
        { id: "cheer", name: "Cheer", icon: "🙌", shop: false },
        { id: "clap", name: "Clap", icon: "👏", shop: false },
        { id: "dance", name: "Dance", icon: "💃", shop: false },
        { id: "thumbsup", name: "Thumbs up", icon: "👍", shop: false },
        { id: "hop", name: "Hop", icon: "🐇", shop: false },
        { id: "snowangel", name: "Snow angel", icon: "❄️", shop: false }
      ]).map((e) => ({ id: e.id, icon: e.icon, label: e.name, shop: !!e.shop, secretReward: !!e.secretReward, price: e.price || 0, locked: false }));
      const source = SD.Town && Array.isArray(SD.Town.emotes) ? SD.Town.emotes : fallbackList;
      const list = source.filter((em) => em.secretReward ? owned.includes("emote:" + em.id) : (!em.shop || owned.includes("emote:" + em.id)));
      w.dataset.n = list.length;
      list.forEach((em) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "emote" + (em.locked ? " locked" : "");
        b.dataset.emote = em.id;
        b.innerHTML = '<span aria-hidden="true">' + em.icon + "</span>" + U.esc(em.label);
        b.onclick = () => {
          w.hidden = true;
          Lodge.emote(em.id);
        };
        w.appendChild(b);
      });
    },
    setShopTab(tab) {
      const s = st;
      if (!s) return;
      s.shopTab = tab || null;
      syncShopBackdrop(s);
      syncBoutiqueKeyLight(s, true);
      if (s.playerPet && s.playerPet.species !== "none") {
        if (s.shopTab === "rides") {
          s.playerPet.root.visible = false;
        } else if (s.shopTab === "pets") {
          s.playerPet.root.visible = true;
          positionShopPet(s);
        } else {
          s.playerPet.root.visible = true;
        }
      }
    },
    lockCamera(locked) {
      if (st) {
        st.cameraLocked = !!locked;
        if (!locked) {
          st.shopTab = null;
          syncShopBackdrop(st);
          if (st.playerPet && st.playerPet.species !== "none") st.playerPet.root.visible = true;
        }
        if (locked) { clearKeys(); stopWalk(st); }
        syncLodgeBody(st, false);
        const createEl = U.$("create");
        syncBoutiqueKeyLight(st, !!(createEl && !createEl.hidden));
      }
    },
    setCameraMode(m) {
      const prev = st ? st.camMode : camModePref;
      const next = ((Math.round(+m) || 0) % 3 + 3) % 3;
      camModePref = next;
      if (!st) return camModePref;
      if (next === 1 || next === 2) {
        if (prev === 0 || st.yaw == null) st.yaw = st.kid ? (st.kid.facing || Math.PI) : Math.PI;
      }
      st.camMode = next;
      st.camPitch = 0;
      st.cameraLocked = false;
      syncLodgeBody(st, false);
      if (SD.UI && SD.UI.toast) SD.UI.toast("\uD83C\uDFA5 Camera: " + CAM_LABELS[next]);
      computeCamera(st, camP, camL);
      E.setCamera(camP, camL, true);
      syncFrontWall(st, false);
      return next;
    },
    cycleCamera() { return Lodge.setCameraMode(((st ? st.camMode : camModePref) + 1) % 3); },
    stats() {
      const r = E.renderer && E.renderer.info ? E.renderer.info.render : { calls: 0, triangles: 0 };
      return { calls: r.calls, triangles: r.triangles };
    },

    test: {
      go,
      jump() { return Lodge.jump(); },
      camera(m) { return Lodge.setCameraMode(m); },
      cameraLook(pos, look) {
        const s = st;
        if (!s || !Array.isArray(pos) || !Array.isArray(look)) return false;
        s.cameraLocked = true;
        if (s.kid && s.kid.body) s.kid.body.visible = true;
        E.setCamera(pos, look, true);
        syncFrontWall(s, false);
        return true;
      },
      resetCamera() {
        const s = st;
        if (!s) return false;
        s.cameraLocked = false;
        syncLodgeBody(s, false);
        computeCamera(s, camP, camL);
        E.setCamera(camP, camL, true);
        syncFrontWall(s, false);
        return true;
      },
      walkTo(x, z) {
        const s = st;
        if (!s) return Promise.resolve(false);
        return new Promise((res) => {
          const free = nearestFree(x, z);
          const p = s.kid.root.position;
          if (Math.hypot(p.x - free[0], p.z - free[1]) < 0.25) {
            stopWalk(s);
            res(true);
            return;
          }
          walkToPoint(s, free[0], free[1], () => {
            s.goRes = null;
            res(st === s);
          });
          s.activeStation = null;
          s.goRes = res;
        });
      },
      tap(x, z) {
        const s = st;
        if (!s) return false;
        const free = nearestFree(x, z);
        s.activeStation = null;
        walkToPoint(s, free[0], free[1]);
        return true;
      },
      state() {
        const s = st;
        if (!s) return null;
        const p = s.kid.root.position;
        const r = E.renderer && E.renderer.info ? E.renderer.info.render : { calls: 0, triangles: 0 };
        return {
          active: true,
          x: +p.x.toFixed(2),
          z: +p.z.toFixed(2),
          y: +p.y.toFixed(2),
          jumpY: +s.jumpY.toFixed(2),
          camMode: s.camMode,
          camPitch: +(s.camPitch || 0).toFixed(3),
          frontWallVisible: !!(s.frontWall && s.frontWall.visible),
          yaw: s.yaw != null ? +s.yaw.toFixed(3) : null,
          cameraLocked: !!s.cameraLocked,
          facing: +s.kid.facing.toFixed(2),
          walking: !!(s.path && s.path.length) || !!s.kid.goal,
          station: s.activeStation,
          lastStation: s.lastStation,
          pet: s.playerPet ? s.playerPet.species : null,
          previewPets: s.previewPets.map((pt) => pt.species),
          petCount: s.previewPets.length,
          parlorLifeCount: s.parlorLife ? s.parlorLife.filter((e) => !!e.life).length : 0,
          parlorStates: s.parlorLife ? s.parlorLife.map((e) => (e.life && typeof e.life.getState === "function") ? e.life.getState() : "") : [],
          parlorQuirks: s.previewPets.map((pt) => (pt.lifePose && pt.lifePose.quirkName) || ""),
          kitRides: s.kitRideDisplays ? s.kitRideDisplays.length : 0,
          room: Object.assign({}, ROOM),
          calls: r.calls,
          triangles: r.triangles,
          stations: STATIONS.map((x) => x.id)
        };
      }
    }
  };

  if (U.$("lodgeEmoteBtn")) {
    U.$("lodgeEmoteBtn").onclick = () => {
      if (!st || st.busy || st.cameraLocked) return;
      if (A && A.sfx && A.sfx.tap) A.sfx.tap();
      const w = U.$("lodgeEmoteWheel");
      if (!w) return;
      if (w.hidden) Lodge.refreshEmotes(st.opts && st.opts.player);
      w.hidden = !w.hidden;
    };
  }

  SD.Lodge = Lodge;
})(window.SD);
