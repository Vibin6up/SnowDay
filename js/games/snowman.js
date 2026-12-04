/* Mini-game: Snowman Workshop.  Spec: DESIGN.md, "Game 2: Snowman Workshop" (+ DESIGN_v2 "Game 2").
   Question pattern: UNLOCKS. 2 free decoration picks + 1 per right answer in one question break.
   Flow: roll snowballs (drag; they grow, spin and leave a track) -> stack 2-5 on the stand ("too big!" hint)
   -> "Ready to decorate" -> question break -> decorate from the tray -> photo moment -> results.
   Coins: 1 per decoration placed (up to 6) + 1 per right answer.
   Test hook (harmless): set window.SD_SNOWMAN_TEST = {} before starting; it gets .phase, .ball(), .stand(), .at(x,z). */
(function (SD) {
  "use strict";
  /** Example snowman from a list of ball sizes (kept for other code that wants a quick snowman). */
  function snowman(ctx, radii) {
    const THREE = ctx.THREE, E = ctx.E, g = new THREE.Group(), ball = E.geo("sm.ball", () => new THREE.SphereGeometry(1, 18, 14));
    let y = 0;
    radii.forEach((r, i) => { y += r * (i ? 0.85 : 1); const b = E.mesh(ball, E.mat(0xf8fbff), 0, y, 0); b.scale.setScalar(r); g.add(b); y += r * 0.85; });
    return g;
  }

  /* ---------- layout ---------- */
  const STAND = { x: 4.6, z: -1.3 }, STAND_R = 1.5, STAND_TOP = 0.36, ZONE = STAND_R + 0.75;
  const FIELD = { x0: -10, x1: 9.5, z0: -5.2, z1: 4.6 };
  const TRACK = { x0: -12, z0: -8, w: 24, d: 16, cw: 512, ch: 342 };
  const R0 = 0.32, RMAX = 1.25, MIN_STACK = 0.45, GROW = 0.024, SPEED = 6.5, MAX_BALLS = 5, QCOUNT = 4, COIN_CAP = 6;
  const SPAWNS = [[-3.4, 1.2], [-1.2, 2.6], [-4.8, -1.4], [-2.2, -2.4], [0.4, 1.0]];

  /* ---------- tray ---------- */
  const svg = (inner, vb) => `<svg viewBox="${vb || "0 0 48 48"}" aria-hidden="true">${inner}</svg>`;
  const ICON = {
    eyes: svg('<circle cx="15" cy="24" r="8" fill="#232838"/><circle cx="33" cy="24" r="8" fill="#232838"/><circle cx="17.5" cy="21" r="2.6" fill="#fff"/><circle cx="35.5" cy="21" r="2.6" fill="#fff"/>'),
    mouth: svg([[8, 20], [14, 27], [21, 31], [28, 31], [35, 27], [41, 20]].map(([x, y]) => `<circle cx="${x - 0.5}" cy="${y}" r="3.6" fill="#232838"/>`).join("")),
    btnCoal: svg('<circle cx="24" cy="10" r="5.5" fill="#232838"/><circle cx="24" cy="24" r="5.5" fill="#232838"/><circle cx="24" cy="38" r="5.5" fill="#232838"/>'),
    btnRainbow: svg('<circle cx="24" cy="10" r="5.5" fill="#d93a48"/><circle cx="24" cy="24" r="5.5" fill="#ffcf4a"/><circle cx="24" cy="38" r="5.5" fill="#3f8fe0"/>'),
    btnStar: svg('<path d="M24 3l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L24 31.7l-11.2 5.9 2.1-12.5-9.1-8.9 12.6-1.8z" fill="#ffc83a" stroke="#b47a10" stroke-width="2.5" stroke-linejoin="round"/>'),
    sticks: svg('<path d="M6 40L40 10M30 19l2-11M33 16l9 1M18 30l-7-6" stroke="#7a4a2e" stroke-width="4.5" stroke-linecap="round" fill="none"/>'),
    beanie: svg('<path d="M8 33C8 19 15 11 24 11s16 8 16 22z" fill="#2bb3a3"/><path d="M11 22h26M9 28h30" stroke="#fff" stroke-width="3.5"/><rect x="6" y="31" width="36" height="9" rx="4.5" fill="#1f8f83"/><circle cx="24" cy="9" r="6" fill="#fff" stroke="#d6e4f2" stroke-width="2"/>'),
    muffs: svg('<path d="M10 28C10 12 38 12 38 28" stroke="#6b7a99" stroke-width="4.5" fill="none"/><ellipse cx="10" cy="30" rx="7" ry="9" fill="#ff8fb8"/><ellipse cx="38" cy="30" rx="7" ry="9" fill="#ff8fb8"/><ellipse cx="8" cy="27" rx="2.5" ry="3.5" fill="#ffd0e2"/><ellipse cx="36" cy="27" rx="2.5" ry="3.5" fill="#ffd0e2"/>'),
    scarf: (c, c2) => svg(`<path d="M8 16c8 6 24 6 32 0v8c-8 6-24 6-32 0z" fill="${c}"/><path d="M28 22h9l-3 20h-9z" fill="${c}"/><path d="M14 18.6v8M22 20v8M30 19.6v8M26 30h9.5M25.4 35h9.6" stroke="${c2}" stroke-width="3"/>`)
  };
  const emo = (e) => `<span class="ic">${e}</span>`;
  const SCARF = { red: [0xd93a48, "#d93a48"], blue: [0x3f8fe0, "#3f8fe0"], green: [0x2f9a5f, "#2f9a5f"] };
  const CATS = [
    { k: "eyes", label: "Eyes", opts: [{ s: "coal", name: "Coal eyes", icon: ICON.eyes }] },
    { k: "nose", label: "Nose", opts: [{ s: "carrot", name: "Carrot nose", icon: emo("🥕") }] },
    { k: "mouth", label: "Mouth", opts: [{ s: "smile", name: "Coal smile", icon: ICON.mouth }] },
    { k: "buttons", label: "Buttons", opts: [{ s: "coal", name: "Coal buttons", icon: ICON.btnCoal }, { s: "rainbow", name: "Rainbow buttons", icon: ICON.btnRainbow }, { s: "star", name: "Gold star buttons", icon: ICON.btnStar }] },
    { k: "arms", label: "Arms", opts: [{ s: "sticks", name: "Stick arms", icon: ICON.sticks }] },
    { k: "hat", label: "Hat", opts: [{ s: "top", name: "Top hat", icon: emo("🎩") }, { s: "beanie", name: "Beanie", icon: ICON.beanie }, { s: "crown", name: "Crown", icon: emo("👑") }] },
    { k: "scarf", label: "Scarf", opts: [{ s: "red", name: "Red scarf", icon: ICON.scarf("#d93a48", "#fff") }, { s: "blue", name: "Blue scarf", icon: ICON.scarf("#3f8fe0", "#fff") }, { s: "green", name: "Green scarf", icon: ICON.scarf("#2f9a5f", "#ffe7a3") }] },
    { k: "muffs", label: "Earmuffs", opts: [{ s: "pink", name: "Earmuffs", icon: ICON.muffs }] }
  ];
  const NAMES = {
    crown: ["King Frosty", "Queen Flurry", "Princess Sparkle", "Prince Snowflake"],
    top: ["Mr. Frosty", "Sir Snowball", "Professor Chill", "Lord Flurry"],
    beanie: ["Frosty Jr.", "Captain Chill", "Snowy McFlake", "Little Flurry"],
    none: ["Mr. Frosty", "Snowy", "Chilly Willy", "Flurry the Snowman"]
  };

  const CSS = `
#smLayer{position:fixed;inset:0;pointer-events:none;z-index:23}
#smLayer .sm-hint{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:2px;transform:translate(-50%,8%);opacity:0;transition:opacity .25s;font-size:58px;filter:drop-shadow(0 4px 0 rgba(29,43,79,.3))}
#smLayer .sm-hint.show{opacity:1}
#smLayer .sm-hint span{display:block;animation:smPoke 1.1s ease-in-out infinite}
#smLayer .sm-hint b{font-family:var(--display,sans-serif);font-size:clamp(20px,1.6vw,26px);background:var(--sun,#ffcf4a);border:4px solid var(--ink,#1d2b4f);border-radius:999px;padding:4px 18px;box-shadow:0 4px 0 var(--ink,#1d2b4f);white-space:nowrap}
#smLayer .sm-tray{position:absolute;left:16px;top:calc(env(safe-area-inset-top,0px) + 100px);bottom:18px;width:clamp(300px,30vw,440px);pointer-events:auto;display:flex;flex-direction:column;gap:clamp(4px,.75vh,9px);padding:12px 12px 14px;background:var(--paper,#fff);border:4px solid var(--ink,#1d2b4f);border-radius:28px;box-shadow:0 6px 0 var(--ink,#1d2b4f),var(--soft),var(--hi);transform:translateX(-120%);transition:transform .5s cubic-bezier(.3,1.35,.5,1)}
#smLayer .sm-tray.open{transform:none}
#smLayer .sm-picks{display:flex;align-items:center;gap:10px;padding:4px 12px;border-radius:18px;background:#fff3bf;border:3px solid var(--ink,#1d2b4f);font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(20px,1.65vw,30px);line-height:1.1;flex:none}
#smLayer .sm-picks .n{min-width:1.5em;height:1.5em;padding:0 .3em;border-radius:999px;background:var(--red,#d93a48);color:#fff;display:grid;place-items:center;font-size:1.1em;box-shadow:0 3px 0 #8f1f2b}
#smLayer .sm-picks .t{white-space:nowrap}
#smLayer .sm-picks .dots{margin-left:auto;letter-spacing:0;color:#e0a810;font-size:.62em;white-space:nowrap}
#smLayer .sm-picks .dots i{font-style:normal;color:#c9d6e8}
#smLayer .sm-picks.bump{animation:smBump .35s ease-out}
#smLayer .sm-tip.note{color:#b8202f;animation:smBump .35s ease-out}
#smLayer .sm-tip{font-size:clamp(14px,1.05vw,18px);font-weight:700;color:var(--ink-2,#4a5b85);text-align:center;flex:none;margin:-2px 0 -1px}
#smLayer .sm-row{font-size:clamp(15px,1.15vw,22px);display:grid;grid-template-columns:5.3em repeat(3,minmax(0,1fr));grid-template-rows:minmax(0,1fr);align-items:center;gap:8px;flex:1 1 0;min-height:0}
#smLayer .sm-lbl{font-family:var(--display,sans-serif);font-weight:800;font-size:1em;line-height:1;white-space:nowrap}
#smLayer .sm-opt{width:100%;height:auto;align-self:stretch;min-height:0;max-height:92px;padding:0;border:4px solid var(--ink,#1d2b4f);border-radius:18px;background:#fff;box-shadow:0 4px 0 var(--ink,#1d2b4f),var(--hi);display:grid;place-items:center;position:relative;transition:transform .12s}
#smLayer .sm-opt:active{transform:translateY(3px)}
#smLayer .sm-opt svg{width:clamp(34px,min(3.9vw,7vh),66px);height:clamp(34px,min(3.9vw,7vh),66px)}
#smLayer .sm-opt .ic{font-size:clamp(26px,min(2.6vw,4.6vh),44px);line-height:1}
#smLayer .sm-opt.on{background:#d3f2df;border-color:#217a49;box-shadow:0 4px 0 #217a49,var(--hi)}
#smLayer .sm-opt.on::after{content:"✓";position:absolute;right:-10px;top:-10px;width:28px;height:28px;border-radius:50%;background:#2f9a5f;color:#fff;font:900 16px/22px sans-serif;text-align:center;border:3px solid #fff;box-shadow:0 2px 0 rgba(29,43,79,.35)}
#smLayer .sm-row.locked .sm-opt{opacity:.38;filter:saturate(.4)}
#smLayer .sm-opt.shake{animation:smShake .4s}
#smLayer .sm-flash{position:absolute;inset:0;background:#fff;opacity:0}
#smLayer .sm-flash.go{animation:smFlash .8s ease-out}
#smLayer .sm-photo{position:absolute;inset:0;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(18px,3vh,34px);background:radial-gradient(circle at 50% 45%,rgba(255,236,160,.28),rgba(29,43,79,.5) 75%);opacity:0;transition:opacity .35s}
#smLayer .sm-photo.show{opacity:1}
#smLayer .sm-pol{position:relative;background:#fffdf7;padding:16px 16px 0;border-radius:6px;box-shadow:0 18px 40px rgba(20,30,62,.45);transform:rotate(-3deg) scale(.5);transition:transform .7s cubic-bezier(.3,1.5,.5,1)}
#smLayer .sm-photo.show .sm-pol{transform:rotate(-3deg) scale(1)}
#smLayer .sm-pol::before{content:"";position:absolute;left:50%;top:-16px;width:130px;height:34px;transform:translateX(-50%) rotate(3deg);background:rgba(255,231,140,.85);box-shadow:0 2px 4px rgba(0,0,0,.15)}
#smLayer .sm-pol img{display:block;width:min(48vh,440px);height:min(48vh,440px);object-fit:cover;background:#cfe4fb}
#smLayer .sm-cap{font-family:var(--display,sans-serif);font-weight:800;font-size:clamp(30px,3.1vw,50px);text-align:center;padding:8px 0 0;color:var(--ink,#1d2b4f);line-height:1.1}
#smLayer .sm-by{text-align:center;font-weight:700;color:var(--ink-2,#4a5b85);padding:4px 0 14px;font-size:clamp(15px,1.25vw,20px)}
@keyframes smPoke{0%,100%{transform:translateY(0)}50%{transform:translateY(14px)}}
@keyframes smBump{0%{transform:scale(1.12)}100%{transform:scale(1)}}
@keyframes smShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
@keyframes smFlash{0%{opacity:0}6%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion: reduce){#smLayer .sm-hint span,#smLayer .sm-picks.bump,#smLayer .sm-opt.shake{animation:none}#smLayer .sm-tray,#smLayer .sm-pol{transition:none}}
`;
  function injectCss() {
    if (document.getElementById("smCss")) return;
    const s = document.createElement("style"); s.id = "smCss"; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ---------- geometry ---------- */
  function geoKit(THREE, E, U) {
    const ball = (r, w, h) => new THREE.SphereGeometry(r, w || 10, h || 8);
    const cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 12);
    const cone = (r, h, n) => new THREE.ConeGeometry(r, h, n || 10);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const m4 = () => new THREE.Matrix4(), mx = new THREE.Matrix4();
    /** Matrix that puts local +z along the outward normal of a ball at (az, el), at distance out*r from center c. */
    function orient(c, r, az, el, out, s) {
      const ce = Math.cos(el), m = m4().makeRotationY(az).multiply(mx.makeRotationX(-el));
      if (s) m.scale(s.isVector3 ? s : new THREE.Vector3(s[0], s[1], s[2]));
      m.setPosition(Math.sin(az) * ce * r * out, c + Math.sin(el) * r * out, Math.cos(az) * ce * r * out);
      return m;
    }
    const COAL = 0x262b3b, COAL2 = 0x4a5268;
    const coal = (r) => ({ g: ball(r, 8, 6), c: COAL, c2: COAL2 });
    const G = {
      /** Lumpy snowball: patchy vertex colors so you can see it roll. */
      ball: () => E.geo("smw.ball", () => {
        const g = new THREE.SphereGeometry(1, 22, 16), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.028 * Math.sin(x * 6.3 + z * 2.9) * Math.sin(y * 5.1 + 1.3) + 0.018 * Math.sin(z * 8.7 - x * 3.1 + y * 2.2);
          p.setXYZ(i, x * k, y * k, z * k);
        }
        g.computeVertexNormals();
        const blue = new THREE.Color(0xd2e2f6);
        return E.merge([{ g, c: 0xffffff, f(c, x, y, z) { const n = Math.sin(x * 4.6 + y * 1.9) * Math.sin(y * 4.1 - z * 3.3) * Math.sin(z * 5.2 + x * 1.7); c.lerp(blue, U.clamp((n - 0.05) * 4, 0, 0.85)); } }]);
      }),
      stand: () => E.geo("smw.stand", () => {
        const P = [{ g: cyl(STAND_R + 0.12, STAND_R + 0.2, 0.18, 28), c: 0x5f3d24, c2: 0x7d5230, p: [0, 0.09, 0] },
          { g: cyl(STAND_R, STAND_R + 0.05, 0.18, 28), c: 0x9a6a3e, c2: 0xc08a52, p: [0, 0.27, 0], f(c, x) { if (Math.abs(((x + 3) * 2.2) % 1) < 0.08) c.multiplyScalar(0.78); } }];
        for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, rr = STAND_R + 0.12; P.push({ g: new THREE.SphereGeometry(0.34, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: 0xc8dbf2, c2: 0xffffff, p: [Math.sin(a) * rr, 0, Math.cos(a) * rr], s: [1.3, 0.5, 1] }); }
        return E.merge(P);
      }),
      bench: () => E.geo("smw.bench", () => {
        const P = [{ g: box(3.0, 0.16, 1.3), c: 0x9a6a3e, c2: 0xc08a52, p: [0, 1.0, 0] }, { g: box(2.7, 0.1, 0.12), c: 0x7d5230, p: [0, 0.3, 0.45] }];
        [[-1.35, -0.5], [1.35, -0.5], [-1.35, 0.5], [1.35, 0.5]].forEach(([x, z]) => P.push({ g: box(0.14, 1.0, 0.14), c: 0x5f3d24, c2: 0x8d5c36, p: [x, 0.5, z] }));
        P.push({ g: box(3.0, 0.08, 0.3), c: 0xd6e6f8, c2: 0xffffff, p: [0, 1.12, -0.52] });
        // coal pile, carrots, top hat, folded scarf, sticks
        for (let i = 0; i < 9; i++) P.push(Object.assign(coal(0.09), { p: [-1.05 + (i % 3) * 0.16 + (i > 5 ? 0.08 : 0), 1.14 + (i > 5 ? 0.12 : 0), -0.1 + Math.floor(i / 3) * 0.12 - (i > 5 ? 0.24 : 0)] }));
        [[-0.45, 0.25, 0.4], [-0.32, 0.1, 0.1]].forEach(([x, z, r]) => P.push({ g: cone(0.08, 0.5, 8), c: 0xff7a2a, c2: 0xffa14d, p: [x, 1.16, z], r: [Math.PI / 2, r, 0] }));
        P.push({ g: cyl(0.42, 0.42, 0.05, 16), c: 0x262b3b, p: [0.35, 1.11, -0.15] }, { g: cyl(0.27, 0.29, 0.44, 16), c: 0x262b3b, c2: 0x3a4157, p: [0.35, 1.35, -0.15] }, { g: cyl(0.295, 0.295, 0.09, 16), c: 0xd93a48, p: [0.35, 1.18, -0.15] });
        P.push({ g: box(0.6, 0.14, 0.45), c: 0x3f8fe0, p: [1.0, 1.15, 0.2], f(c, x) { if (Math.abs(x) % 0.2 < 0.05) c.setRGB(1, 1, 1); } });
        P.push({ g: cyl(0.025, 0.035, 1.0, 5), c: 0x6b4426, p: [0.55, 1.12, 0.45], r: [0, 0, Math.PI / 2 - 0.1] }, { g: cyl(0.025, 0.035, 0.9, 5), c: 0x7a4a2e, p: [0.6, 1.15, 0.38], r: [0.1, 0.3, Math.PI / 2] });
        return E.merge(P);
      }),
      eyes: () => E.geo("smw.eyes", () => { const P = []; [-1, 1].forEach((s) => { P.push(Object.assign(coal(0.155), { m: orient(0, 1, s * 0.37, 0.24, 0.95) }), { g: ball(0.05, 6, 4), c: 0xffffff, m: orient(0, 1, s * 0.37 + 0.05, 0.31, 1.07) }); }); return E.merge(P); }),
      nose: () => E.geo("smw.nose", () => {
        const P = [{ g: cone(0.15, 0.8, 10), c: 0xff7a2a, c2: 0xffa14d, p: [0, -0.02, 1.3], r: [Math.PI / 2 + 0.12, 0, 0] }];
        [0.2, 0.42].forEach((d) => P.push({ g: new THREE.TorusGeometry(0.15 * (1 - d * 1.1) - 0.01, 0.016, 4, 10), c: 0xd85a18, p: [0, -0.02 - 0.1 * d, 0.92 + d], r: [0.12, 0, 0] }));
        return E.merge(P);
      }),
      mouth: () => E.geo("smw.mouth", () => { const P = []; for (let i = 0; i < 7; i++) { const t = (i - 3) / 3; P.push(Object.assign(coal(0.075), { m: orient(0, 1, t * 0.46, -0.22 - 0.13 * (1 - t * t), 0.96) })); } return E.merge(P); }),
      top: () => E.geo("smw.top", () => E.merge([{ g: cyl(0.66, 0.66, 0.07, 22), c: 0x262b3b, c2: 0x323a52, p: [0, 0.02, 0] }, { g: cyl(0.42, 0.45, 0.78, 22), c: 0x262b3b, c2: 0x3d4561, p: [0, 0.42, 0] }, { g: cyl(0.455, 0.46, 0.16, 22), c: 0xd93a48, p: [0, 0.14, 0] },
        { g: ball(0.07, 7, 5), c: 0xe2323f, p: [0.3, 0.2, 0.35] }, { g: ball(0.07, 7, 5), c: 0xe2323f, p: [0.39, 0.16, 0.27] }, { g: ball(0.15, 6, 3), c: 0x2f9a5f, p: [0.22, 0.2, 0.42], s: [1, 0.35, 0.6], r: [0, 0.5, 0.5] }, { g: ball(0.15, 6, 3), c: 0x2f9a5f, p: [0.45, 0.2, 0.2], s: [1, 0.35, 0.6], r: [0, -0.9, -0.4] }])),
      beanie: () => E.geo("smw.beanie", () => {
        const teal = new THREE.Color(0x2bb3a3), white = new THREE.Color(0xffffff);
        return E.merge([{ g: new THREE.SphereGeometry(1.05, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.36), c: 0x2bb3a3, f(c, x, y) { if (Math.floor(y * 9) % 2) c.copy(white).lerp(teal, 0.12); } },
          { g: new THREE.TorusGeometry(0.97, 0.14, 8, 26), c: 0x1f8f83, c2: 0x25a596, p: [0, 0.48, 0], r: [Math.PI / 2, 0, 0], f(c, x, y) { if (Math.abs(Math.sin(Math.atan2(y, x) * 26)) > 0.75) c.multiplyScalar(0.85); } },
          { g: ball(0.24, 10, 8), c: 0xeaf2fc, c2: 0xffffff, p: [0, 1.12, 0] }]);
      }),
      crown: () => E.geo("smw.crown", () => {
        const gold = 0xf5b72e, gold2 = 0xffe48a, P = [{ g: cyl(0.5, 0.47, 0.3, 18), c: gold, c2: gold2, p: [0, 0.12, 0] }, { g: cyl(0.52, 0.52, 0.06, 18), c: 0xe0a020, p: [0, -0.01, 0] }];
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; P.push({ g: cone(0.12, 0.34, 6), c: gold, c2: gold2, p: [Math.sin(a) * 0.46, 0.43, Math.cos(a) * 0.46] }, { g: ball(0.06, 6, 5), c: 0xfff3c4, p: [Math.sin(a) * 0.46, 0.62, Math.cos(a) * 0.46] }); }
        [[0, 0xe2323f], [0.7, 0x3f8fe0], [-0.7, 0x2f9a5f]].forEach(([a, c]) => P.push({ g: ball(0.075, 8, 6), c, p: [Math.sin(a) * 0.5, 0.13, Math.cos(a) * 0.5], s: [1, 1, 0.6], r: [0, a, 0] }));
        return E.merge(P);
      }),
      muffs: () => E.geo("smw.muffs", () => {
        const pink = new THREE.Color(0xff8fb8), lite = new THREE.Color(0xffc6dc), P = [{ g: new THREE.TorusGeometry(1.07, 0.065, 6, 22, Math.PI), c: 0x6b7a99, c2: 0x8e9cba, r: [-0.6, 0, 0] }];
        [-1, 1].forEach((s) => P.push({ g: ball(0.32, 12, 10), c: 0xff8fb8, p: [s * 1.0, 0, 0], s: [0.55, 1, 1], f(c, x, y, z) { c.lerp(lite, U.clamp(0.5 + 0.5 * Math.sin(x * 40 + y * 31) * Math.sin(z * 37), 0, 1) * 0.6); } }));
        return E.merge(P);
      }),
      /** Buttons on one or two body balls (relative to the first ball's center). */
      buttons(style, list) {
        const P = [], rain = [0xd93a48, 0xffcf4a, 0x3f8fe0, 0x2f9a5f, 0xff8fb8];
        list.forEach((b, bi) => [0.42, 0.1, -0.22].forEach((el, i) => {
          const s = U.clamp(b.r * 0.11, 0.06, 0.13), c = b.y - list[0].y;
          if (style === "star") { const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + Math.PI / 2, rr = k % 2 ? 0.45 : 1; if (k) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
            P.push({ g: new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false }), c: 0xf5b72e, c2: 0xffe48a, m: orient(c, b.r, 0, el, 0.97, [s * 1.25, s * 1.25, s]) }); }
          else P.push({ g: ball(1, 10, 8), c: style === "coal" ? COAL : rain[(bi * 3 + i) % rain.length], c2: style === "coal" ? COAL2 : null, m: orient(c, b.r, 0, el, 0.98, [s, s, s * 0.55]) });
        }));
        return E.merge(P);
      },
      /** Stick arms on a body ball (relative to its center). */
      arms(b) {
        const P = [], L = U.clamp(0.8 + b.r * 0.55, 1.0, 1.55);
        [-1, 1].forEach((s) => {
          const up = s > 0 ? 0.5 : 0.32, dx = s * Math.cos(up), dy = Math.sin(up), x0 = s * b.r * 0.82, y0 = b.r * 0.3;
          const stick = (x, y, ddx, ddy, len, w) => P.push({ g: cyl(w * 0.7, w, len, 5), c: 0x6b4426, c2: 0x8d5c36, p: [x + ddx * len / 2, y + ddy * len / 2, 0], r: [0, 0, Math.atan2(-ddx, ddy)] });
          stick(x0, y0, dx, dy, L, 0.05);
          const ex = x0 + dx * L, ey = y0 + dy * L;
          [[0.65, 0.3], [-0.55, 0.26]].forEach(([da, len]) => { const a = Math.atan2(dy, dx) + da; stick(ex - dx * 0.04, ey - dy * 0.04, Math.cos(a), Math.sin(a), len, 0.028); });
          const a2 = Math.atan2(dy, dx) + 0.75 * s; stick(x0 + dx * L * 0.55, y0 + dy * L * 0.55, Math.cos(a2), Math.sin(a2), 0.24, 0.026);
        });
        return E.merge(P);
      },
      /** Scarf around the neck (relative to the neck point). */
      scarf(color, H, B) {
        // ring sits where head and body meet (outside both), tails lie flat on the body to the right of the buttons
        const R = H.r, base = new THREE.Color(color), stripe = new THREE.Color(0xffffff).lerp(base, 0.1), tube = R * 0.2, yr = H.y - R * 0.62;
        const hc = Math.sqrt(Math.max(0, R * R - (yr - H.y) * (yr - H.y))), bc = Math.sqrt(Math.max(0, B.r * B.r - (yr - B.y) * (yr - B.y))), rr = Math.max(hc, bc) + tube * 0.3;
        const strip = (c, v) => (Math.floor(v) % 3 === 1 ? c.copy(stripe) : c);
        const P = [{ g: new THREE.TorusGeometry(rr, tube, 8, 28), c: color, r: [Math.PI / 2, 0, 0], s: [1, 1, 0.85], f(c, x, y) { const a = Math.atan2(y, x); if (Math.abs(Math.sin(a * 9)) > 0.86) c.multiplyScalar(0.84); } }];
        const tl = R * 0.9 + 0.3, tw = Math.max(0.2, R * 0.36), cB = B.y - yr, elR = Math.asin(U.clamp((yr - B.y) / B.r, -1, 1)), az = 0.5;
        const elM = elR - (tl / 2 + tube * 0.4) / B.r, elE = elR - (tl + tube * 0.4) / B.r;
        P.push({ g: box(tw, tl, 0.07), c: color, m: orient(cB, B.r, az, elM, 1.0, [1, 1, 1]).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.05)), f: (c, x, y) => strip(c, (y + tl) * 6) });
        for (let k = 0; k < 4; k++) P.push({ g: box(tw * 0.16, 0.13, 0.05), c: color, m: orient(cB, B.r, az + (k - 1.5) * tw * 0.27 / B.r, elE - 0.06 / B.r, 1.0, [1, 1, 1]).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.05)) });
        return E.merge(P);
      }
    };
    G.box = box; G.cyl = cyl;
    return G;
  }

  /* ---------- sparkles + snow puffs: one Points object, ring buffer ---------- */
  function makeFx(THREE, E, U) {
    const N = 96, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), al = new Float32Array(N), sz = new Float32Array(N), vel = new Float32Array(N * 3), age = new Float32Array(N), life = new Float32Array(N), grav = new Float32Array(N), size0 = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(pos, 3), aC = new THREE.BufferAttribute(col, 3), aA = new THREE.BufferAttribute(al, 1), aS = new THREE.BufferAttribute(sz, 1);
    [aP, aC, aA, aS].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("position", aP); geo.setAttribute("aC", aC); geo.setAttribute("aA", aA); geo.setAttribute("aS", aS);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: E.uPointScale }, transparent: true, depthWrite: false,
      vertexShader: "uniform float uScale; attribute vec3 aC; attribute float aA; attribute float aS; varying vec3 vC; varying float vA; varying float vK;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(180.0, abs(aS) * uScale / max(0.1, -mv.z)); vC = aC; vA = aA; vK = aS > 0.0 ? 1.0 : 0.0; }",
      fragmentShader: "varying vec3 vC; varying float vA; varying float vK;\nvoid main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a;\n if (vK > 0.5) { float core = 1.0 - smoothstep(0.0, 0.42, r); float cr = max(0.0, 1.0 - abs(d.x) * 10.0) * (1.0 - smoothstep(0.1, 1.0, abs(d.y) * 2.0)) + max(0.0, 1.0 - abs(d.y) * 10.0) * (1.0 - smoothstep(0.1, 1.0, abs(d.x) * 2.0)); a = clamp(core + cr, 0.0, 1.0); }\n else { a = (1.0 - smoothstep(0.3, 1.0, r)) * 0.92; }\n a *= vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }"
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 6;
    let next = 0, live = 0; const c = new THREE.Color(), c2 = new THREE.Color();
    /** kind "spark" (stars that float up) or "puff" (snow that falls). */
    function burst(x, y, z, n, color, kind, spread) {
      const sp = kind === "spark"; c.set(color); c2.set(sp ? 0xffffff : 0xdbe8f8);
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % N;
        const a = U.rand(0, Math.PI * 2), u = U.rand(-0.2, 1), sp2 = (spread || 1) * U.rand(0.5, 1.2) * (sp ? 2.0 : 2.6);
        pos[i * 3] = x + U.rand(-0.1, 0.1); pos[i * 3 + 1] = y + U.rand(-0.1, 0.1); pos[i * 3 + 2] = z + U.rand(-0.1, 0.1);
        vel[i * 3] = Math.cos(a) * sp2 * Math.sqrt(1 - u * u); vel[i * 3 + 1] = u * sp2 + (sp ? 0.8 : 1.4); vel[i * 3 + 2] = Math.sin(a) * sp2 * Math.sqrt(1 - u * u);
        const m = k % 3 === 0 ? c2 : c; col[i * 3] = m.r; col[i * 3 + 1] = m.g; col[i * 3 + 2] = m.b;
        age[i] = 0; life[i] = U.rand(0.55, 1.0) * (sp ? 1.1 : 0.9); grav[i] = sp ? -1.2 : 6.5; size0[i] = (sp ? U.rand(0.22, 0.4) : -U.rand(0.35, 0.6)) * (spread || 1);
      }
      live = N;
    }
    function update(dt) {
      if (!live || !dt) return;
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (age[i] >= life[i]) { if (al[i]) { al[i] = 0; sz[i] = 0; } continue; }
        age[i] += dt; n++;
        const k = age[i] / life[i], drag = 1 - Math.min(0.9, dt * 2.2);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag - grav[i] * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        al[i] = k < 0.1 ? k * 10 : 1 - (k - 0.1) / 0.9; sz[i] = size0[i] * (size0[i] > 0 ? 1 + Math.sin(k * 9) * 0.25 : 1 + k * 0.8);
      }
      live = n; aP.needsUpdate = aC.needsUpdate = aA.needsUpdate = aS.needsUpdate = true;
    }
    return { pts, burst, update };
  }

  /* ---------- the game ---------- */
  async function run(ctx) {
    const E = ctx.E, THREE = ctx.THREE, U = ctx.U, A = ctx.A, S = ctx.Scenery, kid = ctx.kid, UI = ctx.UI;
    const T = window.SD_SNOWMAN_TEST || null;
    const sfx = (n) => { try { (A.sfx[n] || A.sfx.tap)(); } catch (e) { /* audio is optional */ } };
    const say = (t) => { try { if (A.say && t) A.say(t, true); } catch (e) { /* optional */ } };
    const G = geoKit(THREE, E, U), fx = makeFx(THREE, E, U);
    let phase = "intro";
    const setPhase = (p) => { phase = p; if (T) T.phase = p; };

    /* ----- HTML layer ----- */
    injectCss();
    const layer = document.createElement("div"); layer.id = "smLayer";
    layer.innerHTML = `<div class="sm-hint"><span>👆</span><b>Drag me!</b></div><div class="sm-tray"></div><div class="sm-flash"></div>`;
    document.body.appendChild(layer);
    const hintEl = layer.querySelector(".sm-hint"), trayEl = layer.querySelector(".sm-tray"), flashEl = layer.querySelector(".sm-flash");
    const kidSpeed = kid.speed;
    ctx.snowman = { cleanup() { layer.remove(); kid.speed = kidSpeed; kid.goal = null; } };

    /* ----- world ----- */
    ctx.add(S.ground(80)); ctx.add(S.mountains());
    const trees = [];
    for (let i = 0; i < 26; i++) { const a = -1.75 + i * 0.135 + U.rand(-0.04, 0.04), r = U.rand(16, 23); trees.push([Math.sin(a) * r * 1.15, -Math.cos(a) * r * 0.85 - 1, U.rand(0.95, 1.5)]); }
    [[-14, 3, 1.1], [15, 2.5, 1.2], [-17, 6, 1.3], [17.5, 6.5, 1.0], [-12.5, -6, 1.0], [13.5, -7, 1.15]].forEach((t) => trees.push(t));
    ctx.add(S.forest(trees));
    ctx.add(S.drifts([[-11, -6.5, 2.6, 0.7, 1.4], [-6.5, -7.2, 2.0, 0.55, 1.1], [7.5, -6.8, 2.4, 0.6, 1.2], [11.5, -3.5, 1.8, 0.5, 1.4], [-12, 0.5, 1.6, 0.45, 2.2], [11.8, 3.5, 1.5, 0.4, 1.3], [-9, 6, 2.2, 0.35, 1.0], [1.5, -7.6, 1.8, 0.5, 1.0]]));
    const fence = S.fence(7.5); fence.position.set(-5.5, 0, -6.2); ctx.add(fence);
    const fence2 = S.fence(5); fence2.position.set(10.3, 0, -4.9); fence2.rotation.y = -0.5; ctx.add(fence2);
    const lamp = S.lamp(); lamp.position.set(-9.6, 0, -4.4); ctx.add(lamp);
    const sign = S.signpost("☃️", "Snowman Workshop", 0xffffff); sign.position.set(0.6, 0, -6.6); sign.scale.setScalar(0.85); ctx.add(sign);
    const bush = S.bush(1.1); bush.position.set(-11.2, 0, -2.6); ctx.add(bush);
    const rock = S.rock(0.9); rock.position.set(9.6, 0, 2.6); ctx.add(rock);
    const sled = S.sled(); sled.position.set(-10.6, 0, 3.0); sled.rotation.y = 0.9; ctx.add(sled);
    const birds = S.birds(3); birds.position.set(-2, 8, -16); ctx.add(birds);
    const stand = E.mesh(G.stand(), E.vmat({ sparkle: true })); stand.position.set(STAND.x, 0, STAND.z); ctx.add(stand);
    const bench = E.mesh(G.bench(), E.vmat({ sparkle: false })); bench.position.set(8.4, 0, -3.3); bench.rotation.y = -0.45; ctx.add(bench);
    ctx.add(S.shadows([[STAND.x, STAND.z, STAND_R + 0.7], [8.4, -3.3, 2.0, 1.2], [-10.6, 3.0, 1.0, 0.7]]));
    // drop zone ring (pulses while a ball is ready to stack)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb21e, transparent: true, opacity: 0, depthWrite: false });
    const ring = E.mesh(new THREE.RingGeometry(STAND_R + 0.35, STAND_R + 0.6, 48), ringMat, STAND.x, 0.03, STAND.z); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; ctx.add(ring);
    // the trampled track: a canvas texture we paint into
    const trackCv = document.createElement("canvas"); trackCv.width = TRACK.cw; trackCv.height = TRACK.ch;
    const tg = trackCv.getContext("2d");
    const stamp = document.createElement("canvas"); stamp.width = stamp.height = 64;
    (function () { const g = stamp.getContext("2d"), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, "rgba(140,168,212,.9)"); r.addColorStop(0.72, "rgba(140,168,212,.85)"); r.addColorStop(1, "rgba(150,178,220,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })();
    const trackTex = new THREE.CanvasTexture(trackCv); trackTex.minFilter = THREE.LinearFilter; trackTex.generateMipmaps = false;
    const track = E.mesh(new THREE.PlaneGeometry(TRACK.w, TRACK.d), new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, opacity: 0.85 }), TRACK.x0 + TRACK.w / 2, 0.012, TRACK.z0 + TRACK.d / 2);
    track.rotation.x = -Math.PI / 2; track.renderOrder = 1; ctx.add(track);
    let trackDirty = false, trackT = 0;
    function paint(x, z, r) {
      const px = (x - TRACK.x0) / TRACK.w * TRACK.cw, py = (z - TRACK.z0) / TRACK.d * TRACK.ch, w = r * 1.25 / TRACK.w * TRACK.cw;
      tg.globalAlpha = 0.3; tg.drawImage(stamp, px - w / 2, py - w / 2, w, w); trackDirty = true;
    }
    ctx.add(fx.pts);
    const sm = new THREE.Group(); sm.position.set(STAND.x, 0, STAND.z); ctx.add(sm);   // the snowman being built

    /* ----- balls ----- */
    const ballGeo = G.ball(), ballMat = E.vmat({ sparkle: true });
    const balls = [];       // stacked: { holder, mesh, r, y }
    let cur = null;         // rolling: { holder, mesh, r, ... }
    const ballShadow = E.blobShadow(1); ctx.add(ballShadow); ballShadow.visible = false;
    const target = new THREE.Vector3(), dirS = new THREE.Vector3(0, 0, -1), axis = new THREE.Vector3(), q = new THREE.Quaternion(), tmpV = new THREE.Vector3();
    const kg = { x: 0, z: 0, r() {} };       // reused walk goal for the kid (no per-frame allocation)
    let dragging = false, spawnI = 0;
    function newBall(x, z, r) {
      const holder = new THREE.Group(), mesh = E.mesh(ballGeo, ballMat); mesh.scale.setScalar(r); mesh.rotation.set(U.rand(0, 6), U.rand(0, 6), 0);
      holder.add(mesh); holder.position.set(x, r * 0.95, z); ctx.add(holder);
      return { holder, mesh, r, busy: false, dist: 0, crunch: 0, paintAcc: 0, said: false, tooBig: false, stackOnArrive: false, moving: false };
    }

    /* ----- tiny tween system (driven by ctx.every, so it stops when the game ends) ----- */
    const tweens = [];
    function tween(dur, fn) { return new Promise((res) => tweens.push({ t: 0, dur, fn, res })); }
    const easeBack = (k) => { const s = 1.9, x = k - 1; return 1 + (s + 1) * x * x * x + s * x * x; };

    /* ----- HUD helpers ----- */
    const ballChip = () => { ctx.chips(null); ctx.chips([{ id: "balls", icon: "☃️", value: `${balls.length}/${MAX_BALLS}`, label: "snowballs" }]); };
    function rollActions() {
      if (phase !== "roll") return;
      const list = [];
      if (cur && cur.tooBig && balls.length) list.push({ label: "🤏 Squish it smaller", kind: "white", onClick: squish });
      else if (cur && !cur.busy && cur.r >= MIN_STACK) list.push({ label: "⬆️ Stack it", kind: "white", onClick: () => tryStack() });
      if (balls.length >= 2) list.push({ label: "✨ Ready to decorate", kind: "green", onClick: () => endRoll() });
      ctx.actions(list);
    }

    /* ----- camera ----- */
    function stackTop() { const t = balls[balls.length - 1]; return t ? t.y + t.r : STAND_TOP; }
    function rollCam(snap) { const h = Math.max(0, stackTop() - 2.5); ctx.camera([-0.4, 9.4 + h * 0.35, 14.2 + h * 0.4], [0.2, 0.2 + h * 0.4, -0.7], snap); }
    /** Frame the snowman. shiftFrac moves it right (room for the tray), mul zooms out, upFrac moves it up the screen. */
    function snowmanCam(shiftFrac, mul, upFrac) {
      const tn = Math.tan(21 * Math.PI / 180), top = stackTop() + 0.9, mid = (top + STAND_TOP) / 2, dist = Math.max(7.5, (top + 0.8) / (2 * tn) * 1.08 + 1.5) * (mul || 1);
      const vh = 2 * dist * tn, vw = vh * window.innerWidth / window.innerHeight, sx = -vw * (shiftFrac || 0), sy = -vh * (upFrac || 0);
      ctx.camera([STAND.x + sx, mid + dist * 0.28 + sy, STAND.z + dist], [STAND.x + sx, mid + sy, STAND.z], false);
    }

    /* ----- roll ----- */
    let endRollRes = null;
    function spawn() {
      const [x, z] = SPAWNS[spawnI++ % SPAWNS.length];
      cur = newBall(x, z, R0); target.set(x, 0, z);
      cur.mesh.scale.setScalar(0.01);
      const b = cur; b.busy = true;
      tween(0.4, (k) => b.mesh.scale.setScalar(R0 * Math.max(0.01, easeBack(k)))).then(() => { b.busy = false; rollActions(); });
      fx.burst(x, 0.3, z, 12, 0xffffff, "puff", 0.7); sfx("pop");
      ballShadow.visible = true;
    }
    function clampField(v) { v.x = U.clamp(v.x, FIELD.x0, FIELD.x1); v.z = U.clamp(v.z, FIELD.z0, FIELD.z1); return v; }
    const inZone = (x, z) => Math.hypot(x - STAND.x, z - STAND.z) < ZONE;
    ctx.onPointer((e) => {
      if (phase !== "roll" || !cur) return;
      if (e.type === "down") { const g = e.ground(0); if (!g) return; dragging = true; if (!cur.busy) { target.copy(clampField(g)); cur.stackOnArrive = false; } hintEl.classList.remove("show"); }
      else if (e.type === "move" && dragging && !cur.busy) { const g = e.ground(0); if (g) target.copy(clampField(g)); }
      else if (e.type === "up" && dragging) {
        dragging = false; if (cur.busy) return;
        const p = cur.holder.position;
        if (inZone(p.x, p.z)) tryStack(); else if (inZone(target.x, target.z)) cur.stackOnArrive = true;
      }
    });
    function rollStep(dt) {
      const b = cur, p = b.holder.position, dx = target.x - p.x, dz = target.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.02) { if (b.moving) { b.moving = false; if (b.stackOnArrive) { b.stackOnArrive = false; tryStack(); } } return; }
      b.moving = true;
      const step = Math.min(d, Math.min(SPEED, 1.5 + d * 4) * dt), mx = dx / d * step, mz = dz / d * step;
      p.x += mx; p.z += mz;
      // don't roll through the snowman: nudge around the stand unless we're dropping it there
      if (balls.length && !b.stackOnArrive && !dragging) { const ox = p.x - STAND.x, oz = p.z - STAND.z, od = Math.hypot(ox, oz), min = STAND_R + b.r * 0.8; if (od < min && od > 0.001) { p.x = STAND.x + ox / od * min; p.z = STAND.z + oz / od * min; } }
      axis.set(mz, 0, -mx).normalize(); q.setFromAxisAngle(axis, step / b.r); b.mesh.quaternion.premultiply(q);
      if (b.r < RMAX) {
        const was = b.r; b.r = Math.min(RMAX, b.r + step * GROW); b.mesh.scale.setScalar(b.r); p.y = b.r * 0.95;
        if (was < MIN_STACK && b.r >= MIN_STACK) rollActions();
        if (b.r >= RMAX) { fx.burst(p.x, p.y + b.r, p.z, 10, 0xffe48a, "spark"); sfx("ding"); ctx.banner("That’s as big as it gets!", 2200); }
      }
      if (!b.said) sizeHint(b);
      b.paintAcc += step; if (b.paintAcc > 0.09) { b.paintAcc = 0; paint(p.x, p.z, b.r); }
      b.crunch += step; if (b.crunch > 1.15) { b.crunch = 0; sfx("crunch"); }
      // the kid walks behind the ball, pushing it
      dirS.x += (mx / step - dirS.x) * Math.min(1, dt * 7); dirS.z += (mz / step - dirS.z) * Math.min(1, dt * 7); dirS.y = 0; dirS.normalize();
      kg.x = U.clamp(p.x - dirS.x * (b.r + 0.55), FIELD.x0 - 1, FIELD.x1 + 1); kg.z = U.clamp(p.z - dirS.z * (b.r + 0.55), FIELD.z0 - 1, FIELD.z1 + 1.5); kid.goal = kg;
    }
    function sizeHint(b) {
      const below = balls[balls.length - 1];
      if (!below && b.r >= 0.95) { b.said = true; ctx.banner("Great big bottom ball! Drag it to the stand.", 3200, true); }
      else if (below && b.r >= Math.max(MIN_STACK, below.r * 0.72) && b.r <= below.r) { b.said = true; ctx.banner("Perfect size! Drag it to the stand.", 3000, true); }
    }
    async function tryStack() {
      const b = cur; if (!b || b.busy || phase !== "roll") return;
      if (b.r < MIN_STACK) { ctx.banner("Roll it a little bigger first!", 2400, true); kid.react("oops"); return; }
      const below = balls[balls.length - 1];
      if (below && b.r > below.r * 0.96) return tooBig(b);   // same size or bigger: a column, not a snowman
      b.busy = true; ctx.actions([]); hintEl.classList.remove("show");
      const p = b.holder.position, x0 = p.x, z0 = p.z, y0 = p.y;
      const y1 = below ? below.y + below.r * 0.78 + b.r * 0.8 : STAND_TOP + b.r * 0.9, x1 = STAND.x, z1 = STAND.z, lift = 1.1 + Math.max(0, y1 - y0) * 0.35;
      kid.speed = 5; kid.walkTo(STAND.x - STAND_R - 1.7, STAND.z + 1.2).then(() => kid.faceTo(Math.atan2(STAND.x - kid.root.position.x, STAND.z - kid.root.position.z)));
      sfx("whoosh");
      await tween(0.6, (k) => { const e = k * k * (3 - 2 * k); p.set(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e + Math.sin(Math.PI * k) * lift, z0 + (z1 - z0) * e); b.mesh.rotation.x += 0.08; });
      sm.add(b.holder); b.holder.position.set(0, y1, 0); ballShadow.visible = false;
      const ball = { holder: b.holder, mesh: b.mesh, r: b.r, y: y1 }; balls.push(ball); cur = null;
      sfx("bump"); sfx("crunch"); fx.burst(STAND.x, y1 - b.r * 0.85, STAND.z + 0.2, 16, 0xffffff, "puff", 0.6 + b.r * 0.5);
      kid.react(balls.length === 1 ? "cheer" : "hop");
      ballChip();
      const others = balls.slice(0, -1);
      tween(0.65, (k) => {
        const s = 1 - 0.24 * Math.exp(-4.5 * k) * Math.cos(k * 13), w = 1 / Math.sqrt(s);
        ball.holder.scale.set(w, s, w); ball.holder.position.y = ball.y - ball.r * (1 - s);
        others.forEach((o, i) => { const s2 = 1 - 0.07 * (i + 1) / others.length * Math.exp(-4.5 * k) * Math.cos(k * 13), w2 = 1 / Math.sqrt(s2); o.holder.scale.set(w2, s2, w2); });
      }).then(() => { balls.forEach((o) => { o.holder.scale.set(1, 1, 1); o.holder.position.y = o.y; }); });
      rollCam(false);
      const n = balls.length;
      if (n >= MAX_BALLS) { await ctx.wait(0.8); ctx.banner("Five snowballs! What a tall snowman!", 2600, true); await ctx.wait(1.2); endRoll(); return; }
      ctx.banner(n === 1 ? "Now roll a smaller one for on top!" : n === 2 ? "A snowman! Add more, or tap Ready to decorate." : `${n} snowballs! Keep going, or decorate.`, 3200, true);
      await ctx.wait(0.8); if (phase !== "roll") return; kid.speed = 7.5; spawn();
    }
    async function tooBig(b) {
      b.tooBig = true; b.busy = true; b.stackOnArrive = false;
      ctx.banner("Too big! Roll a smaller ball for on top, or squish this one.", 3800, true); sfx("bump"); kid.react("oops");
      const p = b.holder.position, ox = p.x - STAND.x, oz = p.z - STAND.z, od = Math.hypot(ox, oz) || 1, x0 = p.x, z0 = p.z;
      const x1 = U.clamp(STAND.x + ox / od * (ZONE + b.r + 0.8), FIELD.x0, FIELD.x1), z1 = U.clamp(STAND.z + oz / od * (ZONE + b.r + 0.8), FIELD.z0, FIELD.z1);
      await tween(0.5, (k) => { const e = 1 - (1 - k) * (1 - k); p.x = x0 + (x1 - x0) * e; p.z = z0 + (z1 - z0) * e; p.y = b.r * 0.95 + Math.sin(Math.PI * k) * 0.4; });
      target.set(p.x, 0, p.z); b.busy = false; rollActions();
    }
    async function squish() {
      const b = cur, below = balls[balls.length - 1]; if (!b || b.busy || !below) return;
      b.busy = true; ctx.actions([]); sfx("crunch");
      const r0 = b.r, r1 = Math.max(MIN_STACK, below.r * 0.8), p = b.holder.position;
      fx.burst(p.x, p.y, p.z, 18, 0xffffff, "puff", 0.9);
      await tween(0.5, (k) => { const r = r0 + (r1 - r0) * k, s = 1 - Math.sin(Math.PI * k) * 0.3, w = 1 / Math.sqrt(s); b.r = r; b.mesh.scale.setScalar(r); b.holder.scale.set(w, s, w); p.y = r * 0.95 * s; });
      b.holder.scale.set(1, 1, 1); b.tooBig = false; b.said = true; b.busy = false;
      ctx.banner("Now it fits! Drag it to the stand.", 2600, true); rollActions();
    }
    function endRoll() {
      if (phase !== "roll" || balls.length < 2) return;
      setPhase("ready"); ctx.actions([]); dragging = false;
      if (cur) { const b = cur, p = b.holder.position; cur = null; fx.burst(p.x, p.y, p.z, 20, 0xffffff, "puff", 1 + b.r * 0.5); sfx("whoosh"); ballShadow.visible = false; tween(0.3, (k) => b.holder.scale.setScalar(Math.max(0.01, 1 - k))).then(() => E.dispose(b.holder)); }
      if (endRollRes) endRollRes();
    }

    /* ----- per-frame ----- */
    const scr = new THREE.Vector3(); let ringT = 0;
    ctx.every((dt) => {
      for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(k); if (k >= 1) { tweens.splice(i, 1); tw.res(); } }
      fx.update(dt);
      if (phase === "roll" && cur) {
        if (!cur.busy) rollStep(dt);
        const p = cur.holder.position; ballShadow.position.set(p.x, 0.02, p.z); ballShadow.scale.setScalar(cur.r * 0.95);
        if (!cur.moving && !kid.goal && !cur.busy) { const kp = kid.root.position; kid.faceTo(Math.atan2(p.x - kp.x, p.z - kp.z)); }
        if (hintEl.classList.contains("show")) { scr.set(p.x, p.y + cur.r * 0.2, p.z).project(E.camera); hintEl.style.left = ((scr.x + 1) / 2 * window.innerWidth).toFixed(0) + "px"; hintEl.style.top = ((1 - scr.y) / 2 * window.innerHeight).toFixed(0) + "px"; }
        ringT += dt;
        const ready = cur.r >= MIN_STACK && !cur.tooBig, near = inZone(p.x, p.z) || (dragging && inZone(target.x, target.z));
        ringMat.opacity = ready ? (near ? 1 : 0.6 + 0.3 * Math.sin(ringT * 4)) : 0;
      } else if (ringMat.opacity) ringMat.opacity = Math.max(0, ringMat.opacity - dt * 2);
      trackT += dt; if (trackDirty && trackT > 0.09) { trackDirty = false; trackT = 0; trackTex.needsUpdate = true; }
    });

    /* ----- test hook ----- */
    const toScr = (x, y, z) => { tmpV.set(x, y, z).project(E.camera); return { x: Math.round((tmpV.x + 1) / 2 * window.innerWidth), y: Math.round((1 - tmpV.y) / 2 * window.innerHeight) }; };
    if (T) Object.assign(T, {
      phase, at: (x, z) => toScr(x, 0, z), stand: () => toScr(STAND.x, 0.3, STAND.z),
      ball: () => (cur ? toScr(cur.holder.position.x, cur.holder.position.y, cur.holder.position.z) : null),
      grow: (r) => { if (cur) { cur.r = r; cur.mesh.scale.setScalar(r); cur.holder.position.y = r * 0.95; rollActions(); } },
      info: () => ({ phase, balls: balls.map((b) => +b.r.toFixed(2)), cur: cur ? +cur.r.toFixed(2) : 0, calls: E.renderer.info.render.calls, tris: E.renderer.info.render.triangles })
    });

    /* ===== 1. intro + rolling ===== */
    kid.speed = 7.5; kid.place(-5.6, 2.8, 2.4);
    rollCam(true);
    ballChip();
    await ctx.wait(0.5);
    setPhase("roll"); spawn();
    ctx.banner("Drag the snowball to roll it! It gets bigger as it rolls.", 4200, true);
    await ctx.wait(0.45); hintEl.classList.add("show");
    await new Promise((r) => { endRollRes = r; });

    /* ===== 2. question break ===== */
    kid.speed = 3.4; hintEl.classList.remove("show"); ringMat.opacity = 0;
    kid.walkTo(STAND.x + STAND_R + 1.2, STAND.z + 0.4).then(() => { if (ctx.alive) kid.faceTo(-0.7); });
    snowmanCam(0, 1.9, 0.26);
    ctx.banner("Answer questions to unlock decorations!", 0, "Answer questions to unlock more decorations! You already have 2 free picks.");
    await ctx.wait(2.6);
    ctx.banner("");
    setPhase("ask");
    const qr = await ctx.ask({ count: QCOUNT });
    const correct = qr.correct || 0, total = qr.total || QCOUNT, picksTotal = 2 + correct;

    /* ===== 3. decorate ===== */
    setPhase("decorate");
    const head = balls[balls.length - 1], body = balls[balls.length - 2];
    const placed = {}, meshes = {};
    let picksLeft = T && T.picks ? T.picks : picksTotal;
    const used = () => Object.keys(placed).length;
    ctx.chips(null);
    const pickChip = () => ctx.chips([{ id: "picks", icon: "✨", value: picksLeft, label: picksLeft === 1 ? "pick left" : "picks left" }]);
    pickChip();
    trayEl.innerHTML = `<div class="sm-picks"><span class="n"></span><span class="t"></span><span class="dots"></span></div><div class="sm-tip">Tap to add. Tap again to take it off.</div>` +
      CATS.map((c) => `<div class="sm-row" data-cat="${c.k}"><span class="sm-lbl">${c.label}</span>${c.opts.map((o) => `<button class="sm-opt" data-k="${c.k}" data-s="${o.s}" aria-label="${o.name}" title="${o.name}">${o.icon}</button>`).join("")}</div>`).join("");
    const picksEl = trayEl.querySelector(".sm-picks");
    function renderTray(bump) {
      picksEl.querySelector(".n").textContent = picksLeft;
      picksEl.querySelector(".t").textContent = picksLeft === 1 ? "pick left" : "picks left";
      picksEl.querySelector(".dots").innerHTML = "★".repeat(picksLeft) + `<i>${"★".repeat(used())}</i>`;
      if (bump) { picksEl.classList.remove("bump"); void picksEl.offsetWidth; picksEl.classList.add("bump"); }
      trayEl.querySelectorAll(".sm-opt").forEach((b) => b.classList.toggle("on", placed[b.dataset.k] === b.dataset.s));
      trayEl.querySelectorAll(".sm-row").forEach((r) => r.classList.toggle("locked", !picksLeft && !placed[r.dataset.cat]));
      pickChip();
    }
    const tipEl = trayEl.querySelector(".sm-tip"), TIP = tipEl.textContent; let tipT = 0;
    function note(t) { tipEl.textContent = t; tipEl.classList.remove("note"); void tipEl.offsetWidth; tipEl.classList.add("note"); say(t); clearTimeout(tipT); tipT = setTimeout(() => { tipEl.textContent = TIP; tipEl.classList.remove("note"); }, 3600); }
    renderTray(false);
    trayEl.addEventListener("click", (e) => { const b = e.target.closest(".sm-opt"); if (b && phase === "decorate") choose(b.dataset.k, b.dataset.s, b); });

    /** Build a decoration mesh, placed and scaled on the snowman. Returns { mesh, s0, wx, wy, wz } (world spot for sparkles). */
    function buildDeco(k, s) {
      const H = head, B = body; let geo, pos, s0 = 1, rotZ = 0, mat = E.vmat({ sparkle: false });
      if (k === "eyes") { geo = G.eyes(); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "nose") { geo = G.nose(); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "mouth") { geo = G.mouth(); pos = [0, H.y, 0]; s0 = H.r; }
      else if (k === "muffs") { geo = G.muffs(); pos = [0, H.y + H.r * 0.05, 0]; s0 = H.r; mat = E.vmat({ sparkle: false }); }
      else if (k === "hat") {
        if (s === "beanie") { geo = G.beanie(); pos = [0, H.y, 0]; s0 = H.r; rotZ = 0.08; }
        else { geo = s === "crown" ? G.crown() : G.top(); pos = [0, H.y + H.r * 0.8, 0]; s0 = H.r * (s === "crown" ? 1.12 : 1.2); rotZ = 0.12; }
      }
      else if (k === "buttons") { const list = balls.length >= 4 ? [B, balls[balls.length - 3]] : [B]; geo = G.buttons(s, list); pos = [0, B.y, 0]; }
      else if (k === "arms") { geo = G.arms(B); pos = [0, B.y, 0]; }
      else if (k === "scarf") { geo = G.scarf(SCARF[s][0], H, B); pos = [0, H.y - H.r * 0.62, 0]; }
      const mesh = E.mesh(geo, mat, pos[0], pos[1], pos[2]); mesh.rotation.z = rotZ; mesh.scale.setScalar(0.001); sm.add(mesh);
      const wy = k === "hat" ? pos[1] + H.r * 0.5 : k === "buttons" || k === "arms" ? B.y + B.r * 0.3 : pos[1];
      return { mesh, s0, wx: STAND.x, wy, wz: STAND.z + (k === "arms" ? 0 : (k === "buttons" ? B.r : H.r) * 0.9) };
    }
    function removeDeco(k) {
      const d = meshes[k]; if (!d) return; delete meshes[k];
      tween(0.22, (t) => d.mesh.scale.setScalar(Math.max(0.001, d.s0 * (1 - t)))).then(() => E.dispose(d.mesh));
    }
    function choose(k, s, btn) {
      const opt = CATS.find((c) => c.k === k).opts.find((o) => o.s === s);
      if (placed[k] === s) {      // take it off, get the pick back
        delete placed[k]; picksLeft++; removeDeco(k); sfx("whoosh"); renderTray(true); return;
      }
      if (!placed[k]) {
        if (picksLeft <= 0) { btn.classList.remove("shake"); void btn.offsetWidth; btn.classList.add("shake"); sfx("wrong"); note("No picks left! Tap one you used to take it off."); return; }
        picksLeft--;
      } else removeDeco(k);        // swapping a style in the same group is free
      placed[k] = s;
      const d = buildDeco(k, s); meshes[k] = d;
      tween(0.38, (t) => d.mesh.scale.setScalar(Math.max(0.001, d.s0 * easeBack(t))));
      sfx("pop"); setTimeout(() => sfx("sparkle"), 120);
      fx.burst(d.wx, d.wy, d.wz, 16, k === "hat" && s === "crown" ? 0xffd34a : 0xffe48a, "spark", 0.9);
      say(opt.name);
      if (Math.random() < 0.6) kid.react("hop");
      renderTray(true);
      if (!picksLeft) note("All picks used! Take a photo when you’re ready. 📸");
    }

    await ctx.wait(0.4);
    snowmanCam(0.13);
    kid.walkTo(STAND.x + STAND_R + 1.2, STAND.z + 0.4).then(() => { if (ctx.alive) kid.faceTo(-0.7); });
    trayEl.classList.add("open");
    const pickMsg = correct ? `${correct} right! ${picksTotal} picks!` : `${picksTotal} picks. Let’s decorate!`;
    ctx.banner(pickMsg, 3600, `${correct ? `You got ${correct} right, so you` : "You"} get ${picksTotal} decoration picks. Tap the tray to decorate!`);
    if (correct >= 2) { sfx("cheer"); kid.react("cheer"); }
    await new Promise((res) => {
      ctx.actions([{ label: "📸 Take a photo", kind: "green", onClick: () => { if (!used()) { note("Pick a decoration first!"); return; } res(); } }]);
    });

    /* ===== 4. photo moment ===== */
    setPhase("photo"); ctx.actions([]); trayEl.classList.remove("open"); ctx.banner("Say cheese!", 2200, true);
    const hatS = placed.hat || "none", name = U.pick(NAMES[hatS] || NAMES.none);
    kid.speed = 3.4; kid.walkTo(STAND.x + STAND_R + 0.6, STAND.z + 1.0).then(() => { if (ctx.alive) kid.faceTo(0); });
    const top = stackTop() + 0.9, mid = (top + STAND_TOP) / 2 + 0.1, dist = Math.max(7.8, (top + 1) / (2 * Math.tan(21 * Math.PI / 180)) * 1.12 + 1.2);
    const cx = STAND.x + 0.7, cpos = [0, 0, 0], clook = [cx, mid, STAND.z];
    const orbit = (a, dd) => { cpos[0] = cx + Math.sin(a) * dd; cpos[1] = mid + dd * 0.22; cpos[2] = STAND.z + Math.cos(a) * dd; ctx.camera(cpos, clook, true); };
    const a0 = -2.4, dur = E.reduceMotion ? 0.6 : 3.4;
    await tween(dur, (k) => { const e = k * k * (3 - 2 * k); orbit(a0 * (1 - e), dist * (1.15 - 0.15 * e)); if (k > 0.3 && k < 0.32) sfx("whoosh"); });
    kid.faceTo(0); kid.react("cheer"); sfx("cheer");
    await ctx.wait(0.45);
    // snap: render once and copy the canvas right away (works without preserveDrawingBuffer)
    let photo = "";
    try {
      E.renderer.render(E.scene, E.camera);
      const src = E.renderer.domElement, side = Math.round(Math.min(src.width, src.height) * 0.8), c2 = document.createElement("canvas"); c2.width = c2.height = 440;
      c2.getContext("2d").drawImage(src, Math.round((src.width - side) / 2), Math.round((src.height - side) / 2 - src.height * 0.02), side, side, 0, 0, 440, 440);
      photo = c2.toDataURL("image/jpeg", 0.86);
    } catch (e) { photo = ""; }
    flashEl.classList.remove("go"); void flashEl.offsetWidth; flashEl.classList.add("go"); sfx("ding"); sfx("sparkle");
    await ctx.wait(0.7);
    const pname = (ctx.player && ctx.player.name) || "you";
    const nDeco = used(), decoCoins = Math.min(COIN_CAP, nDeco);
    const photoEl = document.createElement("div"); photoEl.className = "sm-photo";
    photoEl.innerHTML = `<div class="sm-pol">${photo ? `<img alt="Photo of your snowman" src="${photo}">` : `<img alt="">`}<div class="sm-cap">${U.esc(name)}</div><div class="sm-by">built by ${U.esc(pname)} · ${balls.length} snowballs</div></div><button class="btn green">Yay! 🎉</button>`;
    layer.appendChild(photoEl); void photoEl.offsetWidth; photoEl.classList.add("show");
    ctx.chips(null);
    say(`Meet ${name}!`); sfx("jingle");
    await new Promise((res) => { photoEl.querySelector("button").onclick = () => { sfx("tap"); res(); }; });
    photoEl.remove();
    setPhase("done");
    ctx.finish({
      title: `${name} is ready!`,
      lines: [`You built a snowman with ${balls.length} snowballs.`, `${nDeco} decoration${nDeco === 1 ? "" : "s"}: +${decoCoins} coin${decoCoins === 1 ? "" : "s"}`, `${correct} of ${total} answers right: +${correct} coin${correct === 1 ? "" : "s"}`],
      coins: decoCoins + correct, score: decoCoins + correct
    });
  }

  SD.Games.register({
    id: "snowman", name: "Snowman Workshop", icon: "☃️", color: 0xffffff, status: "ready",
    blurb: "Roll the snow, stack it up, and dress your snowman!",
    snowman,
    enter(ctx) { return run(ctx); },
    exit(ctx) { if (ctx.snowman) { ctx.snowman.cleanup(); ctx.snowman = null; } }
  });
})(window.SD);
